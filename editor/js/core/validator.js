/*
 * Moore machine structural validator.
 * Pure function: never mutates the project, never touches the DOM.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MooreCore = Object.assign(root.MooreCore || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  // Required in CommonJS tests; skipped in the browser bundle.
  if (typeof require === 'function') {
    try { require('./symbols.js'); } catch (error) { /* browser or bundled */ }
  }

  const C = root.MooreCore || {};
  const { expandSymbols, normalizeAlphabet, sortSymbols, symbolsInUse } = C;

  function stringsOf(value) {
    return expandSymbols(value);
  }

  function labelOf(state, index) {
    const name = String(state && state.name !== undefined && state.name !== null ? state.name : '').trim();
    return name || `q${index}`;
  }

  function validateMoore(project) {
    const states = Array.isArray(project && project.states) ? project.states : [];
    const transitions = Array.isArray(project && project.transitions) ? project.transitions : [];
    const annotations = Array.isArray(project && project.annotations) ? project.annotations : [];

    const errors = [];
    const warnings = [];
    const stateMap = new Map();
    const stateNames = new Map();

    states.forEach((state, index) => {
      const id = String(state && state.id);
      if (stateMap.has(id)) {
        errors.push({
          severity: 'error',
          code: 'duplicate-state-id',
          message: `ID de estado duplicado: "${id}".`,
          stateId: id
        });
      } else {
        stateMap.set(id, state);
        stateNames.set(id, labelOf(state, index));
      }
      if (!String(state && state.output !== undefined && state.output !== null ? state.output : '').trim()) {
        warnings.push({
          severity: 'warning',
          code: 'missing-output',
          message: `El estado ${labelOf(state, index)} no tiene salida λ.`,
          stateId: id
        });
      }
    });

    if (!states.length) {
      errors.push({
        severity: 'error',
        code: 'no-states',
        message: 'El diagrama no tiene estados.'
      });
    }

    const transitionIds = new Set();
    const alphabetSet = new Set();
    const outgoing = new Map();
    let emptyLabels = 0;

    transitions.forEach((transition, index) => {
      const id = String(transition && transition.id);
      if (transitionIds.has(id)) {
        errors.push({
          severity: 'error',
          code: 'duplicate-transition-id',
          message: `ID de flecha duplicado: "${id}".`,
          transitionId: id
        });
      }
      transitionIds.add(id);

      const from = String(transition && transition.from);
      const to = String(transition && transition.to);
      if (!stateMap.has(from) || !stateMap.has(to)) {
        errors.push({
          severity: 'error',
          code: 'dangling-transition',
          message: `La flecha #${index + 1} apunta a un estado inexistente (${from} → ${to}).`,
          transitionId: id
        });
        return;
      }

      const symbols = stringsOf(transition.label);
      if (!symbols.length) emptyLabels++;
      if (!outgoing.has(from)) outgoing.set(from, []);
      outgoing.get(from).push({ transition, symbols, to });

      symbols.forEach(symbol => alphabetSet.add(symbol));
    });

    if (emptyLabels > 0) {
      warnings.push({
        severity: 'warning',
        code: 'empty-transition-label',
        message: `${emptyLabels} flecha(s) no tienen condición de entrada.`
      });
    }

    // Σ is authoritative when declared (schemaVersion 2). Legacy projects
    // without it keep deriving the alphabet from the labels.
    const declaredAlphabet = project && Array.isArray(project.alphabet)
      ? normalizeAlphabet(project.alphabet).symbols
      : [];
    const alphabet = declaredAlphabet.length ? declaredAlphabet : sortSymbols(Array.from(alphabetSet));
    const declaredSet = new Set(alphabet);

    const outside = sortSymbols(symbolsInUse(project).filter(symbol => !declaredSet.has(symbol)));
    if (outside.length) {
      const shown = outside.slice(0, 8).join(', ') + (outside.length > 8 ? '…' : '');
      warnings.push({
        severity: 'warning',
        code: 'symbol-outside-alphabet',
        message: `${outside.length} símbolo(s) usado(s) en flechas no pertenecen a Σ: ${shown}.`
      });
    }
    const initialStates = states.filter(state => state && state.isInitial);
    if (initialStates.length === 0) {
      errors.push({
        severity: 'error',
        code: 'missing-initial',
        message: 'No hay estado inicial. Marcá exactamente uno.'
      });
    } else if (initialStates.length > 1) {
      errors.push({
        severity: 'error',
        code: 'multiple-initial',
        message: `Hay ${initialStates.length} estados iniciales; la máquina de Moore debe tener exactamente uno.`
      });
    }

    if (states.length && transitions.length === 0) {
      warnings.push({
        severity: 'warning',
        code: 'no-transitions',
        message: 'El diagrama no tiene flechas: no puede ejecutarse ninguna entrada.'
      });
    }

    let incomplete = 0;
    states.forEach((state, index) => {
      const from = String(state.id);
      const list = outgoing.get(from) || [];
      alphabet.forEach(symbol => {
        const targets = new Set();
        list.forEach(edge => {
          if (edge.symbols.includes(symbol)) targets.add(edge.to);
        });
        if (targets.size === 0) {
          incomplete++;
          if (warnings.length < 80) {
            warnings.push({
              severity: 'warning',
              code: 'incomplete-state',
              message: `El estado ${labelOf(state, index)} no tiene transición para "${symbol}".`,
              stateId: from
            });
          }
        } else if (targets.size > 1) {
          const names = Array.from(targets).map(id => stateNames.get(id) || id).join(', ');
          errors.push({
            severity: 'error',
            code: 'nondeterministic',
            message: `El estado ${labelOf(state, index)} es no determinista para "${symbol}": ${names}.`,
            stateId: from
          });
        }
      });

      const seen = new Map();
      list.forEach(edge => {
        edge.symbols.forEach(symbol => {
          const key = symbol + '\u0000' + edge.to;
          const previous = seen.get(key);
          if (previous) {
            warnings.push({
              severity: 'warning',
              code: 'duplicate-transition',
              message: `La flecha ${previous} y ${idOf(edge.transition)} repiten ${labelOf(state, index)} --${symbol}--> ${stateNames.get(edge.to) || edge.to}.`,
              stateId: from,
              transitionId: idOf(edge.transition)
            });
          } else {
            seen.set(key, idOf(edge.transition));
          }
        });
      });
    });

    const reachable = new Set();
    if (initialStates.length === 1) {
      const queue = [String(initialStates[0].id)];
      while (queue.length) {
        const current = queue.shift();
        if (reachable.has(current)) continue;
        reachable.add(current);
        const list = outgoing.get(current) || [];
        list.forEach(edge => {
          if (!reachable.has(edge.to)) queue.push(edge.to);
        });
      }
      states.forEach((state, index) => {
        if (!reachable.has(String(state.id))) {
          warnings.push({
            severity: 'warning',
            code: 'unreachable-state',
            message: `El estado ${labelOf(state, index)} es inalcanzable desde el inicial.`,
            stateId: String(state.id)
          });
        }
      });
    }

    let orphanMembers = 0;
    annotations.forEach(annotation => {
      if (!annotation || annotation.type !== 'group-box' || !Array.isArray(annotation.memberIds)) return;
      annotation.memberIds.forEach(memberId => {
        if (!stateMap.has(String(memberId))) orphanMembers++;
      });
    });
    if (orphanMembers > 0) {
      warnings.push({
        severity: 'warning',
        code: 'orphan-members',
        message: `${orphanMembers} referencia(s) a estados inexistentes en subdiagramas.`
      });
    }

    return {
      ok: errors.length === 0,
      errors,
      warnings,
      stats: {
        states: states.length,
        transitions: transitions.length,
        annotations: annotations.length,
        alphabet,
        alphabetDeclared: declaredAlphabet.length > 0,
        initialStates: initialStates.length,
        reachable: reachable.size,
        finals: states.filter(state => state && state.isFinal).length,
        incompletePairs: incomplete
      }
    };
  }

  function idOf(value) {
    return value && value.id !== undefined ? String(value.id) : '?';
  }

  return { validateMoore };
});
