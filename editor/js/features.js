/*
 * MooreStudio UI features that live outside the original editor core:
 * - safe JSON import (file picker + drag & drop)
 * - structural validator and word simulator
 * - annotation batch editing
 * - Ctrl+S and relative save status
 *
 * Loaded as a classic script after app.js so it can use the editor's
 * existing globals without turning the whole app into an ES module.
 */
(function () {
  'use strict';

  const core = window.MooreCore || {};
  const $ = id => document.getElementById(id);

  let lastSimulation = null;
  let highlightActive = false;
  let dragDepth = 0;

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function toast(message) {
    try {
      if (typeof showToast === 'function') showToast(message);
      else console.log(message);
    } catch (error) {
      console.log(message);
    }
  }

  function showModal(modal) {
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function hideModal(modal) {
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function relativeTime(timestamp) {
    const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (seconds < 5) return 'Guardado ahora';
    if (seconds < 60) return `Guardado hace ${seconds} s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `Guardado hace ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Guardado hace ${hours} h`;
    return 'Guardado hace más de un día';
  }

  function currentDraft() {
    try {
      return drafts && drafts.items ? drafts.items[drafts.currentId] : null;
    } catch (error) {
      return null;
    }
  }

  function selectedAnnotations() {
    try {
      return appState.annotations.filter(annotation => appState.selAnnIds.has(annotation.id));
    } catch (error) {
      return [];
    }
  }

  /* ------------------------------------------------------------------ */
  /* Save status + Ctrl+S                                                */
  /* ------------------------------------------------------------------ */

  function updateSaveStatus() {
    const label = $('save-status');
    const dot = $('draft-dot');
    if (!label) return;
    const draft = currentDraft();
    if (!draft) {
      label.textContent = '';
      return;
    }
    if (dot && dot.classList.contains('bg-amber-400')) {
      label.textContent = 'Guardando…';
      label.title = 'Hay cambios pendientes de guardado automático';
      return;
    }
    label.textContent = relativeTime(draft.updated || Date.now());
    label.title = `Último guardado: ${new Date(draft.updated || Date.now()).toLocaleString('es-AR')}`;
  }

  async function saveNow() {
    const draft = currentDraft();
    if (!draft) {
      toast('No hay un borrador activo para guardar');
      return false;
    }
    try {
      if (typeof flushDraft === 'function') flushDraft();
      if (typeof persistDrafts === 'function') await persistDrafts();
      updateSaveStatus();
      toast('Proyecto guardado en este navegador');
      return true;
    } catch (error) {
      console.error(error);
      toast('No se pudo guardar el proyecto');
      return false;
    }
  }

  function bindKeyboard() {
    document.addEventListener('keydown', event => {
      const key = String(event.key || '').toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 's') {
        event.preventDefault();
        event.stopPropagation();
        saveNow();
        return;
      }
      if (key === 'escape') {
        if (!$('simulator-modal').classList.contains('hidden')) closeSimulator();
        else if (!$('validator-modal').classList.contains('hidden')) closeValidator();
      }
    }, true);
  }

  /* ------------------------------------------------------------------ */
  /* Validation reporting                                                */
  /* ------------------------------------------------------------------ */

  function findingRow(finding) {
    const row = document.createElement('div');
    row.className = 'flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-relaxed ' +
      (finding.severity === 'error'
        ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
        : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300');
    row.dataset.findingCode = finding.code || '';

    const mark = document.createElement('span');
    mark.className = 'mt-0.5 font-bold shrink-0';
    mark.textContent = finding.severity === 'error' ? '✕' : '!';
    row.appendChild(mark);

    const text = document.createElement('div');
    text.className = 'flex-1 min-w-0';
    text.textContent = finding.message || String(finding);
    row.appendChild(text);

    if (finding.stateId) {
      const focus = document.createElement('button');
      focus.type = 'button';
      focus.className = 'shrink-0 px-2 py-0.5 rounded-lg border border-current/30 font-semibold hover:bg-white/50 dark:hover:bg-slate-900/50 transition';
      focus.textContent = 'Centrar';
      focus.addEventListener('click', () => {
        closeValidator();
        centerState(finding.stateId);
      });
      row.appendChild(focus);
    }

    return row;
  }

  function renderReport(findings, stats, summary) {
    const body = $('validator-body');
    if (!body) return;
    body.innerHTML = '';

    if (summary) {
      const box = document.createElement('div');
      box.className = 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300';
      const title = document.createElement('div');
      title.className = 'font-bold text-slate-800 dark:text-slate-100 mb-1';
      title.textContent = summary.title;
      box.appendChild(title);
      if (summary.detail) {
        const detail = document.createElement('div');
        detail.textContent = summary.detail;
        box.appendChild(detail);
      }
      if (stats) {
        const line = document.createElement('div');
        line.className = 'mt-1 font-mono text-[10px] text-slate-500 dark:text-slate-400';
        line.textContent = `Estados: ${stats.states ?? 0} · Flechas: ${stats.transitions ?? 0} · Anotaciones: ${stats.annotations ?? 0}`;
        box.appendChild(line);
      }
      body.appendChild(box);
    }

    if (!findings.length) {
      const clean = document.createElement('div');
      clean.className = 'rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-3 text-xs text-emerald-700 dark:text-emerald-300';
      clean.textContent = 'Sin observaciones: la máquina cumple las comprobaciones estructurales.';
      body.appendChild(clean);
      return;
    }

    const errors = findings.filter(finding => finding.severity === 'error');
    const warnings = findings.filter(finding => finding.severity !== 'error');

    if (errors.length) {
      const title = document.createElement('div');
      title.className = 'text-[10px] font-bold uppercase tracking-wider text-rose-500';
      title.textContent = `Errores (${errors.length})`;
      body.appendChild(title);
      errors.forEach(finding => body.appendChild(findingRow(finding)));
    }
    if (warnings.length) {
      const title = document.createElement('div');
      title.className = 'text-[10px] font-bold uppercase tracking-wider text-amber-500 pt-1';
      title.textContent = `Advertencias (${warnings.length})`;
      body.appendChild(title);
      warnings.forEach(finding => body.appendChild(findingRow(finding)));
    }
  }

  function openValidator() {
    const report = core.validateMoore(appState);
    $('validator-title').textContent = 'Validación de Moore';
    $('validator-rerun').classList.remove('hidden');
    const summary = report.ok
      ? { title: 'Máquina válida', detail: report.warnings.length ? 'No hay errores estructurales, pero conviene revisar las advertencias.' : 'Todas las comprobaciones pasaron.' }
      : { title: 'La máquina tiene errores', detail: 'Corregí los errores para poder simularla de forma determinista.' };
    renderReport([...report.errors, ...report.warnings], report.stats, summary);
    showModal($('validator-modal'));
    return report;
  }

  function closeValidator() {
    hideModal($('validator-modal'));
  }

  function openImportReport(result, fileName) {
    const findings = [
      ...(result.errors || []).map(message => ({ severity: 'error', code: 'import-error', message })),
      ...(result.warnings || []).map(message => ({ severity: 'warning', code: 'import-warning', message }))
    ];
    $('validator-title').textContent = result.ok ? `Importación: ${fileName}` : 'Importación rechazada';
    $('validator-rerun').classList.add('hidden');
    const summary = result.ok
      ? {
          title: 'Archivo importado con ajustes de seguridad',
          detail: 'Se normalizaron identificadores, colores, tamaños y referencias antes de abrir el borrador.'
        }
      : {
          title: 'El archivo no se importó',
          detail: 'Revisá los errores y volvé a intentar con un proyecto exportado por MooreStudio.'
        };
    renderReport(findings, result.stats, summary);
    showModal($('validator-modal'));
  }

  /* ------------------------------------------------------------------ */
  /* Simulator                                                          */
  /* ------------------------------------------------------------------ */

  function closeSimulator() {
    hideModal($('simulator-modal'));
  }

  function appendChipRow(container, label, values, chipClass) {
    const wrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5';
    title.textContent = label;
    wrap.appendChild(title);

    const row = document.createElement('div');
    row.className = 'flex flex-wrap items-center gap-1.5';
    values.forEach((value, index) => {
      if (index) {
        const arrow = document.createElement('span');
        arrow.className = 'text-slate-400 text-xs';
        arrow.textContent = '→';
        row.appendChild(arrow);
      }
      const chip = document.createElement('span');
      chip.className = 'inline-flex items-center rounded-lg border px-2 py-1 text-xs font-mono font-semibold ' + chipClass;
      chip.textContent = value === '' ? 'ε' : value;
      row.appendChild(chip);
    });
    wrap.appendChild(row);
    container.appendChild(wrap);
  }

  function renderSimulator(report) {
    const body = $('simulator-body');
    if (!body) return;
    body.innerHTML = '';

    if (!report) {
      const empty = document.createElement('div');
      empty.className = 'text-xs text-slate-400 text-center py-6';
      empty.textContent = 'Ingresá una palabra y presioná Simular.';
      body.appendChild(empty);
      return;
    }

    if (!report.ok) {
      const error = document.createElement('div');
      error.className = 'rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-3 text-xs leading-relaxed text-rose-700 dark:text-rose-300';
      error.textContent = report.message || 'La simulación no pudo completarse.';
      body.appendChild(error);
    }

    if (report.stateNames && report.stateNames.length) {
      appendChipRow(
        body,
        'Recorrido de estados',
        report.stateNames,
        'border-indigo-200 dark:border-indigo-900/60 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300'
      );
      appendChipRow(
        body,
        'Salida λ (incluye el estado inicial)',
        report.outputs || [],
        'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
      );
    }

    if (report.ok && report.steps && report.steps.length) {
      const wrap = document.createElement('div');
      wrap.className = 'overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800';
      const table = document.createElement('table');
      table.className = 'w-full text-xs border-collapse';
      table.innerHTML = '<thead class="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300"><tr>' +
        '<th class="p-2 text-left">#</th><th class="p-2 text-left">Desde</th><th class="p-2 text-left">Entrada</th>' +
        '<th class="p-2 text-left">Hasta</th><th class="p-2 text-left">Salida</th></tr></thead>';
      const tbody = document.createElement('tbody');
      report.steps.forEach(step => {
        const row = document.createElement('tr');
        row.className = 'border-t border-slate-100 dark:border-slate-800';
        [String(step.index + 1), step.fromName, step.symbol, step.toName, step.output === '' ? 'ε' : step.output]
          .forEach(value => {
            const cell = document.createElement('td');
            cell.className = 'p-2 font-mono text-slate-700 dark:text-slate-200';
            cell.textContent = value;
            row.appendChild(cell);
          });
        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      body.appendChild(wrap);
    } else if (report.ok) {
      const empty = document.createElement('div');
      empty.className = 'rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-500 dark:text-slate-400';
      empty.textContent = 'Palabra vacía: la salida es la del estado inicial.';
      body.appendChild(empty);
    }

    const highlight = $('sim-highlight');
    if (highlight) {
      highlight.disabled = !(report.ok && report.stateIds && report.stateIds.length);
      highlight.textContent = highlightActive ? 'Quitar resaltado' : 'Resaltar recorrido';
    }
  }

  function runSimulation() {
    const wordInput = $('sim-word');
    const word = wordInput ? wordInput.value : '';
    if (highlightActive) clearSimHighlight();
    lastSimulation = core.simulateMoore(appState, word);
    renderSimulator(lastSimulation);
    return lastSimulation;
  }

  function openSimulator() {
    renderSimulator(lastSimulation);
    showModal($('simulator-modal'));
    setTimeout(() => {
      const input = $('sim-word');
      if (input) input.focus();
    }, 30);
    return lastSimulation;
  }

  function applySimHighlight() {
    if (!lastSimulation || !lastSimulation.ok) return false;
    appState.simHighlight = {
      stateIds: new Set(lastSimulation.stateIds),
      transIds: new Set(lastSimulation.transIds)
    };
    highlightActive = true;
    if (typeof renderAll === 'function') renderAll();
    renderSimulator(lastSimulation);
    return true;
  }

  function clearSimHighlight() {
    appState.simHighlight = null;
    highlightActive = false;
    if (typeof renderAll === 'function') renderAll();
    renderSimulator(lastSimulation);
  }

  function toggleSimHighlight() {
    if (highlightActive) clearSimHighlight();
    else applySimHighlight();
  }

  /* ------------------------------------------------------------------ */
  /* Import + drag & drop                                               */
  /* ------------------------------------------------------------------ */

  function importText(text, fileName) {
    const result = core.parseProjectFile(text);
    const cleanName = String(fileName || 'Proyecto importado')
      .replace(/\.(moore\.)?json$/i, '')
      .replace(/[\\/:*?"<>|]/g, ' ')
      .trim()
      .slice(0, 80) || 'Proyecto importado';

    if (!result.ok) {
      openImportReport(result, cleanName);
      toast('Importación rechazada: ' + (result.errors && result.errors[0] ? result.errors[0] : 'archivo inválido'));
      return result;
    }

    createDraft(cleanName, result.data.states, result.data.transitions, result.data.annotations, result.data.savedViews);
    const stats = result.stats;
    const summary = `${stats.states} estados, ${stats.transitions} flechas, ${stats.annotations} anotaciones`;
    if (result.warnings.length) {
      openImportReport(result, cleanName);
      toast(`Importado con ${result.warnings.length} ajuste(s): ${summary}`);
    } else {
      toast(`Importado: ${summary}`);
    }
    return result;
  }

  async function importFile(file) {
    if (!file) return null;
    if (!/\.json$/i.test(file.name)) {
      toast('Solo se pueden importar archivos .json');
      return null;
    }
    if (file.size > core.LIMITS.fileBytes) {
      const result = {
        ok: false,
        errors: [`El archivo supera el límite de ${Math.round(core.LIMITS.fileBytes / 1024 / 1024)} MB.`],
        warnings: [],
        data: null,
        stats: null
      };
      openImportReport(result, file.name);
      return result;
    }
    try {
      const text = await file.text();
      return importText(text, file.name);
    } catch (error) {
      console.error(error);
      toast('No se pudo leer el archivo');
      return null;
    }
  }

  function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    const file = files.find(candidate => /\.json$/i.test(candidate.name));
    if (!file) {
      toast('Soltá un archivo .moore.json');
      return null;
    }
    return importFile(file);
  }

  function hasFiles(event) {
    return !!(event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files'));
  }

  function bindImport() {
    const input = $('file-load-json');
    if (input) {
      input.addEventListener('change', async event => {
        const file = event.target.files && event.target.files[0];
        await importFile(file);
        event.target.value = '';
      });
    }

    const overlay = $('drop-overlay');
    window.addEventListener('dragenter', event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth++;
      if (overlay) {
        overlay.classList.remove('hidden');
        overlay.classList.add('flex');
      }
    });
    window.addEventListener('dragover', event => {
      if (hasFiles(event)) event.preventDefault();
    });
    window.addEventListener('dragleave', event => {
      if (!hasFiles(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 && overlay) {
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
      }
    });
    window.addEventListener('drop', event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth = 0;
      if (overlay) {
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
      }
      handleFiles(event.dataTransfer.files);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Annotation batch editing                                            */
  /* ------------------------------------------------------------------ */

  function setAnnotationFontSize(value) {
    const annotations = selectedAnnotations();
    if (!annotations.length) return;
    const size = Math.min(48, Math.max(10, Math.round(value)));
    annotations.forEach(annotation => { annotation.fontSize = size; });
    const number = $('batch-ann-size-num');
    if (number) {
      number.dataset.mixed = 'false';
      number.title = '';
    }
    const range = $('batch-ann-size-rng');
    if (range) range.title = '';
    scheduleRender();
  }

  function bindAnnotationBatch() {
    try {
      cpBind('batch-ann-fill', hex => {
        selectedAnnotations().forEach(annotation => { annotation.fill = hex; });
        scheduleRender();
      }, 'Color de fondo de anotaciones en lote');
      cpBind('batch-ann-stroke', hex => {
        selectedAnnotations().forEach(annotation => { annotation.stroke = hex; });
        scheduleRender();
      }, 'Color de borde de anotaciones en lote');
    } catch (error) {
      console.warn('No se pudieron enlazar los colores de anotaciones', error);
    }

    const range = $('batch-ann-size-rng');
    const number = $('batch-ann-size-num');
    if (range) {
      range.addEventListener('input', event => {
        if (number) number.value = event.target.value;
        setAnnotationFontSize(parseFloat(event.target.value));
      });
      range.addEventListener('change', () => {
        const annotations = selectedAnnotations();
        if (annotations.length) pushHistoryStep(`Tamaño de letra en lote (${annotations.length})`);
      });
    }
    if (number) {
      number.addEventListener('input', event => {
        const value = parseFloat(event.target.value);
        if (!Number.isFinite(value) || value < 10 || value > 48) return;
        if (range) range.value = value;
        setAnnotationFontSize(value);
      });
      number.addEventListener('change', () => {
        const annotations = selectedAnnotations();
        if (annotations.length) pushHistoryStep(`Tamaño de letra en lote (${annotations.length})`);
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Center a state from a report                                        */
  /* ------------------------------------------------------------------ */

  function centerState(stateId) {
    const state = stateMap.get(stateId);
    if (!state) return;
    const svgEl = $('main-svg');
    const rect = svgEl ? svgEl.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
    appState.view.x = rect.width / 2 - state.x * appState.view.scale;
    appState.view.y = rect.height / 2 - state.y * appState.view.scale;
    updateViewportTransform();
    selectState(stateId);
    scheduleRender();
  }

  /* ------------------------------------------------------------------ */
  /* Wiring                                                             */
  /* ------------------------------------------------------------------ */

  function bindButtons() {
    const validatorButton = $('btn-open-validator');
    if (validatorButton) validatorButton.addEventListener('click', openValidator);

    const simulatorButton = $('btn-open-simulator');
    if (simulatorButton) simulatorButton.addEventListener('click', openSimulator);

    if ($('validator-close')) $('validator-close').addEventListener('click', closeValidator);
    if ($('validator-done')) $('validator-done').addEventListener('click', closeValidator);
    if ($('validator-rerun')) $('validator-rerun').addEventListener('click', openValidator);

    if ($('simulator-close')) $('simulator-close').addEventListener('click', closeSimulator);
    if ($('simulator-done')) $('simulator-done').addEventListener('click', closeSimulator);
    if ($('sim-run')) $('sim-run').addEventListener('click', runSimulation);
    if ($('sim-word')) {
      $('sim-word').addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          runSimulation();
        }
      });
    }
    if ($('sim-highlight')) $('sim-highlight').addEventListener('click', toggleSimHighlight);

    const validatorModal = $('validator-modal');
    if (validatorModal) {
      validatorModal.addEventListener('click', event => {
        if (event.target === validatorModal) closeValidator();
      });
    }
    const simulatorModal = $('simulator-modal');
    if (simulatorModal) {
      simulatorModal.addEventListener('click', event => {
        if (event.target === simulatorModal) closeSimulator();
      });
    }
  }

  function onReady(callback) {
    if (window.__mooreReady) callback();
    else window.addEventListener('moore:ready', callback, { once: true });
  }

  bindButtons();
  bindImport();
  bindAnnotationBatch();
  bindKeyboard();

  window.setInterval(updateSaveStatus, 4000);
  onReady(() => {
    updateSaveStatus();
    if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
  });

  window.MooreFeatures = {
    importText,
    importFile,
    handleFiles,
    openValidator,
    closeValidator,
    openSimulator,
    closeSimulator,
    runSimulation,
    toggleSimHighlight,
    clearSimHighlight,
    saveNow,
    updateSaveStatus,
    getLastSimulation: () => lastSimulation,
    getAppState: () => appState,
    setTabletMode: (val) => {
      if (typeof appState !== 'undefined') {
        appState.tabletMode = !!val;
        appState.tabletModeOverride = !!val;
        if (typeof syncTabletModeUI === 'function') syncTabletModeUI();
      }
    },
    isTabletMode: () => (typeof appState !== 'undefined' ? !!appState.tabletMode : false)
  };

  // Small, explicitly opt-in surface used by the Edge E2E suite. It is only
  // created when the page is opened with ?e2e=1, so production builds keep
  // their editor internals private.
  if (location.search.includes('e2e=1')) {
    window.__MooreTest = {
      selectState,
      selectTransition,
      toggleState,
      toggleAnnotation,
      selectAnnotation,
      syncInspectorUI,
      cpHandlers,
      openSearchModal,
      renderSearchResults,
      openTableModal,
      closeTableModal,
      openExportPreview,
      closeExportPreview,
      buildExportSvgClone,
      calculateDiagramBounds
    };
  }
})();
