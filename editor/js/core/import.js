/*
 * MooreStudio project import pipeline.
 * Parses an exported .moore.json, repairs identifiers, drops dangling references
 * and clamps every field to the ranges used by the editor.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MooreCore = Object.assign(root.MooreCore || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  // Required in CommonJS tests; skipped in the browser bundle.
  if (typeof require === 'function') {
    try { require('./schema.js'); } catch (error) { /* browser or bundled */ }
    try { require('./sanitize.js'); } catch (error) { /* browser or bundled */ }
    try { require('./symbols.js'); } catch (error) { /* browser or bundled */ }
  }

  const C = root.MooreCore || {};
  const {
    LIMITS, cleanText, cleanId, cleanColor, cleanBoolean, clamp, isPlainObject,
    normalizeAlphabet, symbolsInUse, sortSymbols,
    SCHEMA_VERSION = 1
  } = C;

  const CURRENT_SCHEMA_VERSION = Number.isInteger(SCHEMA_VERSION) ? SCHEMA_VERSION : 1;

  const VALID_ANN_TYPES = ['group-box', 'sticky', 'text', 'shape'];
  const VALID_SHAPES = ['rect', 'ellipse', 'diamond'];
  const VALID_DIRS = ['left', 'top', 'right', 'bottom'];
  const MAX_WARNINGS = 60;
  const BOUND = 1000000;

  function pushWarning(warnings, message) {
    if (warnings.length < MAX_WARNINGS) warnings.push(message);
  }

  function uniqueId(base, used) {
    let id = base;
    let counter = 2;
    while (used.has(id)) {
      const suffix = '_' + counter++;
      id = base.slice(0, LIMITS.id - suffix.length) + suffix;
    }
    used.add(id);
    return id;
  }

  function arrayField(raw, key, errors, warnings, required) {
    const value = raw[key];
    if (value === undefined || value === null) {
      if (required) errors.push(`El archivo no contiene el arreglo "${key}".`);
      else pushWarning(warnings, `No se encontró "${key}"; se importa vacío.`);
      return [];
    }
    if (!Array.isArray(value)) {
      errors.push(`El campo "${key}" debe ser un arreglo.`);
      return [];
    }
    if (value.length > LIMITS[key]) {
      pushWarning(warnings, `"${key}" supera el límite de ${LIMITS[key]} elementos; se importan los primeros.`);
      return value.slice(0, LIMITS[key]);
    }
    return value;
  }

  function parseProjectFile(text) {
    const errors = [];
    const warnings = [];
    const rawText = String(text === undefined || text === null ? '' : text);
    const byteLength = typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(rawText).length
      : rawText.length;

    if (byteLength > LIMITS.fileBytes) {
      return {
        ok: false,
        errors: [`El archivo supera el límite de ${Math.round(LIMITS.fileBytes / 1024 / 1024)} MB.`],
        warnings,
        data: null,
        stats: null
      };
    }

    let raw;
    try {
      raw = JSON.parse(rawText);
    } catch (error) {
      return {
        ok: false,
        errors: ['El archivo no es JSON válido: ' + (error && error.message ? error.message : 'error de sintaxis')],
        warnings,
        data: null,
        stats: null
      };
    }

    if (!isPlainObject(raw)) {
      return {
        ok: false,
        errors: ['El archivo debe contener un objeto JSON de proyecto.'],
        warnings,
        data: null,
        stats: null
      };
    }

    if (raw.app && raw.app !== 'MooreStudio') {
      pushWarning(warnings, `El archivo declara la aplicación "${cleanText(raw.app, 80)}"; se intentará importar igual.`);
    }
    if (raw.version && String(raw.version) !== '4.0') {
      pushWarning(warnings, `Proyecto generado con la versión ${cleanText(raw.version, 20)}; se aplicará normalización.`);
    }

    let schemaVersion = 0;
    if (raw.schemaVersion !== undefined && raw.schemaVersion !== null) {
      const candidate = Number(raw.schemaVersion);
      if (!Number.isInteger(candidate) || candidate < 0) {
        pushWarning(warnings, 'El campo "schemaVersion" no es válido; se tratará como formato legado.');
      } else if (candidate > CURRENT_SCHEMA_VERSION) {
        return {
          ok: false,
          errors: [
            `El archivo usa schemaVersion ${candidate}, pero este editor solo soporta hasta ` +
            `schemaVersion ${CURRENT_SCHEMA_VERSION}. Actualizá MooreStudio para abrirlo.`
          ],
          warnings,
          data: null,
          stats: null
        };
      } else {
        schemaVersion = candidate;
      }
    }

    if (schemaVersion === 0) {
      pushWarning(warnings, 'Proyecto sin schemaVersion: se aplica la migración de formato legado.');
    } else if (schemaVersion < CURRENT_SCHEMA_VERSION) {
      pushWarning(warnings, `Proyecto migrado del esquema ${schemaVersion} al ${CURRENT_SCHEMA_VERSION}.`);
    }

    // Field-level normalization below is the actual legacy -> current migration.
    const project = raw;

    const rawStates = arrayField(project, 'states', errors, warnings, true);
    const rawTransitions = arrayField(project, 'transitions', errors, warnings, false);
    const rawAnnotations = arrayField(project, 'annotations', errors, warnings, false);
    const rawViews = arrayField(project, 'savedViews', errors, warnings, false);

    if (errors.length) {
      return { ok: false, errors, warnings, data: null, stats: null };
    }

    /* ---------------- States ---------------- */
    const stateIdMap = new Map();
    const usedStateIds = new Set();
    const states = [];

    rawStates.forEach((entry, index) => {
      if (!isPlainObject(entry)) {
        pushWarning(warnings, `Estado #${index + 1} ignorado: no es un objeto.`);
        return;
      }

      const oldId = entry.id === undefined || entry.id === null ? `st_${index}` : String(entry.id);
      let id = uniqueId(cleanId(oldId, `st_${index}`), usedStateIds);
      if (id !== oldId) {
        pushWarning(warnings, `ID de estado "${cleanText(oldId, 40)}" normalizado a "${id}".`);
      }
      if (stateIdMap.has(oldId)) {
        pushWarning(warnings, `ID de estado duplicado "${cleanText(oldId, 40)}"; las flechas apuntan a la primera aparición.`);
      } else {
        stateIdMap.set(oldId, id);
      }

      const format = entry.format === 'inline' ? 'inline' : 'split';
      const initialDir = VALID_DIRS.includes(entry.initialDir) ? entry.initialDir : 'left';

      states.push({
        id,
        name: cleanText(entry.name !== undefined ? entry.name : `q${index}`, LIMITS.name) || `q${index}`,
        output: cleanText(entry.output !== undefined ? entry.output : '0', LIMITS.output),
        x: clamp(entry.x, -BOUND, BOUND, 200 + index * 120),
        y: clamp(entry.y, -BOUND, BOUND, 250),
        r: clamp(entry.r, 26, 95, 38),
        format,
        isInitial: cleanBoolean(entry.isInitial, false),
        initialDir,
        isFinal: cleanBoolean(entry.isFinal, false),
        fill: cleanColor(entry.fill, '#FFFFFF'),
        stroke: cleanColor(entry.stroke, '#1E293B'),
        textColor: cleanColor(entry.textColor, '#0F172A')
      });
    });

    /* ---------------- Transitions ---------------- */
    const usedTransitionIds = new Set();
    const transitions = [];
    let droppedTransitions = 0;

    rawTransitions.forEach((entry, index) => {
      if (!isPlainObject(entry)) {
        droppedTransitions++;
        return;
      }
      const from = stateIdMap.get(String(entry.from));
      const to = stateIdMap.get(String(entry.to));
      if (!from || !to) {
        droppedTransitions++;
        return;
      }

      const oldId = entry.id === undefined || entry.id === null ? `tr_${index}` : String(entry.id);
      const id = uniqueId(cleanId(oldId, `tr_${index}`), usedTransitionIds);
      if (id !== oldId) {
        pushWarning(warnings, `ID de flecha "${cleanText(oldId, 40)}" normalizado a "${id}".`);
      }

      transitions.push({
        id,
        from,
        to,
        label: cleanText(entry.label, LIMITS.label),
        cxOffset: clamp(entry.cxOffset, -BOUND, BOUND, 0),
        cyOffset: clamp(entry.cyOffset, -BOUND, BOUND, 0),
        loopAngle: clamp(entry.loopAngle, -Math.PI * 2, Math.PI * 2, -Math.PI / 2),
        loopDist: clamp(entry.loopDist, 0, 5000, 96),
        labelDx: clamp(entry.labelDx, -BOUND, BOUND, 0),
        labelDy: clamp(entry.labelDy, -BOUND, BOUND, 0),
        labelSize: clamp(entry.labelSize, 10, 32, 13.5),
        color: cleanColor(entry.color, '#1E293B'),
        strokeWidth: clamp(entry.strokeWidth, 0.5, 20, 2.5),
        dashed: cleanBoolean(entry.dashed, false),
        isPortal: cleanBoolean(entry.isPortal, false),
        portalAngle: typeof entry.portalAngle === 'number' ? clamp(entry.portalAngle, -Math.PI * 2, Math.PI * 2, 0) : null,
        portalDist: typeof entry.portalDist === 'number' ? clamp(entry.portalDist, 10, 500, 32) : null
      });
    });

    if (droppedTransitions > 0) {
      pushWarning(warnings, `${droppedTransitions} flecha(s) descartada(s) por apuntar a estados inexistentes.`);
    }

    /* ---------------- Alphabet (Σ) ---------------- */
    // schemaVersion 2 declares the alphabet. Older files derive it from the
    // labels, which is exactly the legacy behaviour, but now it is stored.
    const declaredAlphabet = Array.isArray(raw.alphabet) ? raw.alphabet : null;
    let alphabet = [];

    if (declaredAlphabet) {
      const normalized = normalizeAlphabet(declaredAlphabet, { maxSymbols: LIMITS.alphabet });
      alphabet = normalized.symbols;
      if (normalized.dropped > 0) {
        pushWarning(warnings, `${normalized.dropped} símbolo(s) del alfabeto descartado(s) por estar vacíos, repetidos o exceder el límite de ${LIMITS.alphabet}.`);
      }
    } else {
      alphabet = sortSymbols(symbolsInUse({ transitions: transitions }));
      // Legacy files are already covered by the schema migration warning; only
      // flag the missing field when the file claims to be on schema 2+.
      if (alphabet.length && schemaVersion >= 2) {
        pushWarning(warnings, `El archivo no declara alfabeto Σ: se derivó de las etiquetas (${alphabet.length} símbolos).`);
      }
    }

    const declaredSet = new Set(alphabet);
    const outside = sortSymbols(symbolsInUse({ transitions: transitions }).filter(symbol => !declaredSet.has(symbol)));
    if (outside.length) {
      pushWarning(warnings, `${outside.length} símbolo(s) usado(s) en etiquetas pero fuera de Σ: ${outside.slice(0, 8).join(', ')}${outside.length > 8 ? '…' : ''}.`);
    }

    /* ---------------- Annotations ---------------- */
    const annIdMap = new Map();
    const usedAnnIds = new Set();
    const annotations = [];
    let droppedMembers = 0;

    rawAnnotations.forEach((entry, index) => {
      if (!isPlainObject(entry)) {
        pushWarning(warnings, `Anotación #${index + 1} ignorada: no es un objeto.`);
        return;
      }

      const type = VALID_ANN_TYPES.includes(entry.type) ? entry.type : 'sticky';
      const oldId = entry.id === undefined || entry.id === null ? `ann_${index}` : String(entry.id);
      const id = uniqueId(cleanId(oldId, `ann_${index}`), usedAnnIds);
      if (id !== oldId) {
        pushWarning(warnings, `ID de anotación "${cleanText(oldId, 40)}" normalizado a "${id}".`);
      }
      if (!annIdMap.has(oldId)) annIdMap.set(oldId, id);

      const defaultFill = type === 'sticky' ? '#FEF9C3' : type === 'group-box' ? 'rgba(99, 102, 241, 0.05)' : '#FFFFFF';
      const defaultStroke = type === 'sticky' ? '#FACC15' : type === 'group-box' ? '#6366F1' : '#64748B';

      let memberIds = [];
      if (type === 'group-box' && Array.isArray(entry.memberIds)) {
        const seen = new Set();
        entry.memberIds.forEach(member => {
          const mapped = stateIdMap.get(String(member));
          if (!mapped) {
            droppedMembers++;
            return;
          }
          if (!seen.has(mapped)) {
            seen.add(mapped);
            memberIds.push(mapped);
          }
        });
      }

      annotations.push({
        id,
        type,
        x: clamp(entry.x, -BOUND, BOUND, 100),
        y: clamp(entry.y, -BOUND, BOUND, 100),
        width: clamp(entry.width, 40, 20000, type === 'group-box' ? 280 : type === 'sticky' ? 180 : 120),
        height: clamp(entry.height, 20, 20000, type === 'group-box' ? 200 : type === 'sticky' ? 130 : 80),
        title: cleanText(entry.title !== undefined ? entry.title : (type === 'group-box' ? `Grupo ${index + 1}` : ''), LIMITS.title),
        text: cleanText(entry.text, LIMITS.text),
        fill: cleanColor(entry.fill, defaultFill),
        stroke: cleanColor(entry.stroke, defaultStroke),
        strokeWidth: clamp(entry.strokeWidth, 0.5, 20, type === 'group-box' ? 1.8 : 1.5),
        dashed: cleanBoolean(entry.dashed, type === 'group-box'),
        fontSize: clamp(entry.fontSize, 10, 48, type === 'text' ? 18 : 13),
        shapeType: VALID_SHAPES.includes(entry.shapeType) ? entry.shapeType : 'rect',
        collapsed: cleanBoolean(entry.collapsed, false),
        memberIds
      });
    });

    if (droppedMembers > 0) {
      pushWarning(warnings, `${droppedMembers} referencia(s) a estados inexistentes quitadas de subdiagramas.`);
    }

    /* ---------------- Saved views ---------------- */
    const usedViewIds = new Set();
    const savedViews = [];

    rawViews.forEach((entry, index) => {
      if (!isPlainObject(entry)) return;
      const oldId = entry.id === undefined || entry.id === null ? `view_${index}` : String(entry.id);
      const id = uniqueId(cleanId(oldId, `view_${index}`), usedViewIds);
      const collapsedGroups = Array.isArray(entry.collapsedGroups)
        ? entry.collapsedGroups.map(groupId => annIdMap.get(String(groupId))).filter(Boolean)
        : [];
      savedViews.push({
        id,
        name: cleanText(entry.name !== undefined ? entry.name : `Vista ${index + 1}`, LIMITS.viewName) || `Vista ${index + 1}`,
        x: clamp(entry.x, -BOUND, BOUND, 0),
        y: clamp(entry.y, -BOUND, BOUND, 0),
        scale: clamp(entry.scale, 0.1, 10, 1),
        collapsedGroups
      });
    });

    return {
      ok: true,
      errors,
      warnings,
      data: { states, transitions, annotations, savedViews, alphabet },
      stats: {
        states: states.length,
        transitions: transitions.length,
        annotations: annotations.length,
        savedViews: savedViews.length,
        alphabet: alphabet.length,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        migratedFrom: schemaVersion < CURRENT_SCHEMA_VERSION ? schemaVersion : null,
        droppedTransitions,
        droppedMembers
      }
    };
  }

  return { parseProjectFile };
});
