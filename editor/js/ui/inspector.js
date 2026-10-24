/*
 * MooreStudio - Selection & Inspector Panel Bindings
 */
import * as core from '../core/index.js';
import { geometryCache, getGroupMemberStates, isPointInsideBox } from '../diagram/geometry.js';
import { renderAll, scheduleRender } from '../diagram/renderer.js';
import { pushHistoryStep } from '../state/history.js';
import { appState, rebuildStateMap, stateMap } from '../state/model.js';
import { renderTransitionAlphabetPalette } from './alphabet.js';
import { cpSet } from './color-picker.js';
import { showToast } from './dom.js';
import { createGroupWithSelection, openConfirmModal, toggleGroupFold } from './modals.js';

const inspectorPanel = document.getElementById('inspector-panel');
const inspState = document.getElementById('insp-state');
const inspTrans = document.getElementById('insp-trans');
const inspAnn = document.getElementById('insp-ann');
const inspMulti = document.getElementById('insp-multi');

export function selectState(id) {
  appState.selIds.clear();
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selIds.add(id);
  appState.selectedStateId = id;
  appState.selectedTransId = null;
  appState.selectedAnnId = null;
  scheduleRender();
}

export function toggleState(id) {
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  if (appState.selIds.has(id)) appState.selIds.delete(id);
  else appState.selIds.add(id);
  appState.selectedStateId = appState.selIds.size === 1 ? Array.from(appState.selIds)[0] : null;
  scheduleRender();
}

export function selectTransition(id) {
  appState.selIds.clear();
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selTransIds.add(id);
  appState.selectedTransId = id;
  appState.selectedStateId = null;
  appState.selectedAnnId = null;
  scheduleRender();
}

export function toggleTransition(id) {
  appState.selIds.clear();
  appState.selAnnIds.clear();
  if (appState.selTransIds.has(id)) appState.selTransIds.delete(id);
  else appState.selTransIds.add(id);
  appState.selectedTransId = appState.selTransIds.size === 1 ? Array.from(appState.selTransIds)[0] : null;
  scheduleRender();
}

export function selectAnnotation(id) {
  appState.selIds.clear();
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selAnnIds.add(id);
  appState.selectedAnnId = id;
  appState.selectedStateId = null;
  appState.selectedTransId = null;
  scheduleRender();
}

export function toggleAnnotation(id) {
  appState.selIds.clear();
  appState.selTransIds.clear();
  if (appState.selAnnIds.has(id)) appState.selAnnIds.delete(id);
  else appState.selAnnIds.add(id);
  appState.selectedAnnId = appState.selAnnIds.size === 1 ? Array.from(appState.selAnnIds)[0] : null;
  scheduleRender();
}

export function clearSelection() {
  appState.selIds.clear();
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selectedStateId = null;
  appState.selectedTransId = null;
  appState.selectedAnnId = null;
  scheduleRender();
}

export function deleteSelectedElements() {
  const nS = appState.selIds.size, nT = appState.selTransIds.size, nA = appState.selAnnIds.size;
  if (nS + nT + nA === 0) return;
  if (nS) {
    const deletedStateIds = new Set(appState.selIds);
    appState.states = appState.states.filter(s => !appState.selIds.has(s.id));
    appState.transitions = appState.transitions.filter(t => !appState.selIds.has(t.from) && !appState.selIds.has(t.to));
    appState.annotations.forEach(a => {
      if (a.type === 'group-box' && Array.isArray(a.memberIds)) {
        a.memberIds = a.memberIds.filter(id => !deletedStateIds.has(id));
      }
    });
    rebuildStateMap();
  }
  if (nT) appState.transitions = appState.transitions.filter(t => !appState.selTransIds.has(t.id));
  if (nA) appState.annotations = appState.annotations.filter(a => !appState.selAnnIds.has(a.id));
  geometryCache.clear();
  clearSelection();
  const parts = [];
  if (nS) parts.push(`${nS} estado(s)`);
  if (nT) parts.push(`${nT} flecha(s)`);
  if (nA) parts.push(`${nA} anotación(es)`);
  pushHistoryStep(`Eliminar ${parts.join(', ')}`);
  scheduleRender();
}

export function selectAllStates() {
  if (!appState.states.length) return;
  appState.selIds = new Set(appState.states.map(s => s.id));
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selectedStateId = appState.selIds.size === 1 ? appState.states[0].id : null;
  appState.selectedTransId = null;
  appState.selectedAnnId = null;
  scheduleRender();
}

export function syncInspectorUI() {
  if (!inspectorPanel || !inspState || !inspTrans || !inspAnn || !inspMulti) return;
  inspState.classList.add('hidden');
  inspTrans.classList.add('hidden');
  inspAnn.classList.add('hidden');
  inspMulti.classList.add('hidden');
  if (typeof renderTransitionAlphabetPalette === 'function') renderTransitionAlphabetPalette();

  const totalSelected = appState.selIds.size + appState.selTransIds.size + appState.selAnnIds.size;

  if (totalSelected === 0) {
    inspectorPanel.classList.add('hidden');
    return;
  }

  inspectorPanel.classList.remove('hidden');

  if (totalSelected > 1) {
    inspMulti.classList.remove('hidden');
    const nS = appState.selIds.size;
    const nT = appState.selTransIds.size;
    const nA = appState.selAnnIds.size;

    const parts = [];
    if (nS) parts.push(`${nS} estado${nS === 1 ? '' : 's'}`);
    if (nT) parts.push(`${nT} flecha${nT === 1 ? '' : 's'}`);
    if (nA) parts.push(nA === 1 ? '1 anotación' : `${nA} anotaciones`);

    const lblCount = document.getElementById('lbl-multi-count');
    const kindSummary = document.getElementById('multi-kind-summary');
    if (lblCount) lblCount.textContent = `${totalSelected} Elementos Seleccionados`;
    if (kindSummary) kindSummary.textContent = parts.join(' · ');

    const elStateTools = document.getElementById('multi-state-tools');
    const elStateBatch = document.getElementById('multi-state-batch');
    const elTransBatch = document.getElementById('multi-trans-batch');
    const elAnnBatch = document.getElementById('multi-ann-batch');
    const elAnnNote = document.getElementById('multi-ann-note');
    const elGroupCta = document.getElementById('multi-group-cta');

    if (elStateTools) elStateTools.classList.toggle('hidden', nS === 0);
    if (elStateBatch) elStateBatch.classList.toggle('hidden', nS === 0);
    if (elTransBatch) elTransBatch.classList.toggle('hidden', nT === 0);
    if (elAnnBatch) elAnnBatch.classList.toggle('hidden', nA === 0);
    if (elAnnNote) elAnnNote.classList.toggle('hidden', nA === 0);
    if (elGroupCta) elGroupCta.classList.toggle('hidden', nS === 0);

    const setMixedInput = (input, mixed, placeholder) => {
      if (!input) return;
      if (!input.dataset.basePlaceholder) {
        input.dataset.basePlaceholder = input.getAttribute('placeholder') || '';
      }
      input.dataset.mixed = mixed ? 'true' : 'false';
      input.placeholder = mixed ? (placeholder || 'Valores mixtos — escribí para aplicar') : input.dataset.basePlaceholder;
      input.title = mixed ? 'La selección tiene valores distintos. Al escribir se aplican a todos.' : '';
    };
    const uniqueCount = values => new Set(values).size;

    const selectedStateList = appState.states.filter(s => appState.selIds.has(s.id));
    if (selectedStateList.length) {
      const outputs = selectedStateList.map(s => s.output !== undefined && s.output !== null ? String(s.output) : '');
      const mixedOutput = uniqueCount(outputs) > 1;
      const outputInput = document.getElementById('batch-output-val');
      if (outputInput && document.activeElement !== outputInput) outputInput.value = mixedOutput ? '' : outputs[0];
      setMixedInput(outputInput, mixedOutput, 'Valores mixtos — escribí para aplicar');

      const radii = selectedStateList.map(s => s.r || 38);
      const mixedRadius = uniqueCount(radii) > 1;
      const radiusRange = document.getElementById('batch-radius-rng');
      const radiusNumber = document.getElementById('batch-radius-num');
      if (radiusRange && document.activeElement !== radiusRange) radiusRange.value = radii[0];
      if (radiusNumber && document.activeElement !== radiusNumber) radiusNumber.value = mixedRadius ? '' : radii[0];
      if (radiusRange) radiusRange.title = mixedRadius ? 'La selección tiene radios distintos; el slider parte del primero.' : '';
      setMixedInput(radiusNumber, mixedRadius, 'mixto');

      const fills = selectedStateList.map(s => s.fill || '#FFFFFF');
      const strokes = selectedStateList.map(s => s.stroke || '#1E293B');
      const textColors = selectedStateList.map(s => s.textColor || '#0F172A');
      cpSet('batch-col-fill', fills[0]);
      cpSet('batch-col-stroke', strokes[0]);
      cpSet('batch-col-text', textColors[0]);

      const formats = selectedStateList.map(s => s.format || 'split');
      const mixedFormat = uniqueCount(formats) > 1;
      const setFmtState = (btn, active) => {
        if (!btn) return;
        btn.classList.toggle('bg-indigo-600', active);
        btn.classList.toggle('text-white', active);
        btn.classList.toggle('border-indigo-600', active);
        btn.classList.toggle('bg-slate-50', !active);
        btn.classList.toggle('dark:bg-slate-800', !active);
        btn.classList.toggle('text-slate-700', !active);
        btn.classList.toggle('dark:text-slate-200', !active);
        btn.classList.toggle('border-slate-200', !active);
        btn.classList.toggle('dark:border-slate-700', !active);
      };
      const splitBtn = document.getElementById('batch-fmt-split');
      const inlineBtn = document.getElementById('batch-fmt-inline');
      setFmtState(splitBtn, !mixedFormat && formats[0] === 'split');
      setFmtState(inlineBtn, !mixedFormat && formats[0] === 'inline');
    }

    const selectedTransList = appState.transitions.filter(t => appState.selTransIds.has(t.id));
    if (selectedTransList.length) {
      const labels = selectedTransList.map(t => t.label !== undefined && t.label !== null ? String(t.label) : '');
      const mixedLabel = uniqueCount(labels) > 1;
      const labelInput = document.getElementById('batch-trans-label');
      if (labelInput && document.activeElement !== labelInput) labelInput.value = mixedLabel ? '' : labels[0];
      setMixedInput(labelInput, mixedLabel, 'Valores mixtos — escribí para aplicar');

      const widths = selectedTransList.map(t => t.strokeWidth || 2.5);
      const mixedWidth = uniqueCount(widths) > 1;
      const widthRng = document.getElementById('batch-trans-width-rng');
      const widthNum = document.getElementById('batch-trans-width-num');
      if (widthRng && document.activeElement !== widthRng) widthRng.value = widths[0];
      if (widthNum && document.activeElement !== widthNum) widthNum.value = mixedWidth ? '' : widths[0];
      setMixedInput(widthNum, mixedWidth, 'mixto');

      const sizes = selectedTransList.map(t => t.labelSize || 13.5);
      const mixedSize = uniqueCount(sizes) > 1;
      const sizeRng = document.getElementById('batch-trans-size-rng');
      const sizeNum = document.getElementById('batch-trans-size-num');
      if (sizeRng && document.activeElement !== sizeRng) sizeRng.value = sizes[0];
      if (sizeNum && document.activeElement !== sizeNum) sizeNum.value = mixedSize ? '' : sizes[0];
      setMixedInput(sizeNum, mixedSize, 'mixto');

      const dashedValues = selectedTransList.map(t => !!t.dashed);
      const mixedDashed = uniqueCount(dashedValues) > 1;
      const dashedBox = document.getElementById('batch-trans-dashed');
      if (dashedBox) {
        dashedBox.indeterminate = mixedDashed;
        dashedBox.checked = mixedDashed ? false : dashedValues[0];
      }

      const portalValues = selectedTransList.map(t => !!t.isPortal);
      const mixedPortal = uniqueCount(portalValues) > 1;
      const portalBox = document.getElementById('batch-trans-portal');
      if (portalBox) {
        portalBox.indeterminate = mixedPortal;
        portalBox.checked = mixedPortal ? false : portalValues[0];
      }

      const colors = selectedTransList.map(t => t.color || '#1E293B');
      cpSet('batch-col-trans', colors[0]);
    }

    const selectedAnnList = appState.annotations.filter(a => appState.selAnnIds.has(a.id));
    if (selectedAnnList.length) {
      const fills = selectedAnnList.map(a => a.fill || '#FEF9C3');
      const strokes = selectedAnnList.map(a => a.stroke || '#FACC15');
      cpSet('batch-ann-fill', fills[0]);
      cpSet('batch-ann-stroke', strokes[0]);

      const sizes = selectedAnnList.map(a => a.fontSize || 14);
      const mixedSize = uniqueCount(sizes) > 1;
      const annRng = document.getElementById('batch-ann-size-rng');
      const annNum = document.getElementById('batch-ann-size-num');
      if (annRng && document.activeElement !== annRng) annRng.value = sizes[0];
      if (annNum && document.activeElement !== annNum) annNum.value = mixedSize ? '' : sizes[0];
      setMixedInput(annNum, mixedSize, 'mixto');
    }
    return;
  }

  // Single State Inspector
  if (appState.selectedStateId) {
    const st = stateMap.get(appState.selectedStateId);
    if (!st) return;
    inspState.classList.remove('hidden');
    document.getElementById('inp-state-name').value = st.name || '';
    document.getElementById('inp-state-output').value = st.output !== undefined ? st.output : '';
    syncBinaryToDecimalInput();
    document.getElementById('chk-state-initial').checked = !!st.isInitial;
    document.getElementById('sel-initial-dir').value = st.initialDir || 'left';
    document.getElementById('box-initial-dir').classList.toggle('hidden', !st.isInitial);
    document.getElementById('chk-state-final').checked = !!st.isFinal;

    const curRadius = st.r || 38;
    document.getElementById('rng-state-radius').value = curRadius;
    document.getElementById('num-state-radius').value = curRadius;

    const isSplit = (st.format || 'split') === 'split';
    document.getElementById('btn-fmt-split').className = isSplit
      ? 'px-2 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white shadow-sm border border-indigo-600 transition'
      : 'px-2 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 transition';
    document.getElementById('btn-fmt-inline').className = !isSplit
      ? 'px-2 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white shadow-sm border border-indigo-600 transition'
      : 'px-2 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 transition';

    cpSet('col-state-fill', st.fill || '#FFFFFF');
    cpSet('col-state-stroke', st.stroke || '#1E293B');
    cpSet('col-state-text', st.textColor || '#0F172A');
    return;
  }

  // Single Transition Inspector
  if (appState.selectedTransId) {
    const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
    if (!tr) return;
    inspTrans.classList.remove('hidden');
    document.getElementById('inp-trans-label').value = tr.label || '';
    if (typeof renderTransitionAlphabetPalette === 'function') renderTransitionAlphabetPalette();

    const curWidth = tr.strokeWidth || 2.5;
    document.getElementById('rng-trans-width').value = curWidth;
    document.getElementById('inp-trans-width').value = curWidth;

    const curLabelSize = tr.labelSize || 13.5;
    document.getElementById('rng-trans-labelsize').value = curLabelSize;
    document.getElementById('inp-trans-labelsize').value = curLabelSize;

    document.getElementById('chk-trans-dashed').checked = !!tr.dashed;
    const chkPortal = document.getElementById('chk-trans-portal');
    if (chkPortal) chkPortal.checked = !!tr.isPortal;
    cpSet('col-trans-color', tr.color || '#1E293B');
    return;
  }

  // Single Annotation Inspector
  if (appState.selectedAnnId) {
    const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
    if (!ann) return;
    inspAnn.classList.remove('hidden');
    document.getElementById('ann-type-title').textContent = ann.type.toUpperCase();
    document.getElementById('inp-ann-title').value = ann.title || '';
    document.getElementById('inp-ann-text').value = ann.text || '';
    document.getElementById('sel-ann-shape').value = ann.shapeType || 'rect';

    const curFontSize = ann.fontSize || 14;
    document.getElementById('rng-ann-fontsize').value = curFontSize;
    document.getElementById('num-ann-fontsize').value = curFontSize;

    cpSet('col-ann-fill', ann.fill || '#FFFFFF');
    cpSet('col-ann-stroke', ann.stroke || '#6366F1');

    document.getElementById('ann-field-title-box').classList.toggle('hidden', ann.type !== 'group-box');
    document.getElementById('ann-field-text-box').classList.toggle('hidden', ann.type === 'group-box');
    document.getElementById('ann-field-shape-box').classList.toggle('hidden', ann.type !== 'shape');
    document.getElementById('ann-field-group-actions').classList.toggle('hidden', ann.type !== 'group-box');

    const isGroupBox = ann.type === 'group-box';
    const isText = ann.type === 'text';
    const hideFill = isGroupBox || isText;
    document.getElementById('ann-field-fill-box').classList.toggle('hidden', hideFill);
    document.getElementById('ann-field-stroke-box').style.gridColumn = hideFill ? '1 / -1' : '';
    document.getElementById('ann-stroke-label').textContent = isText ? 'Color del texto' : 'Borde / Trazo';
  }
}

function syncDecimalToBinaryOutput(triggerHistory = false) {
  const decInput = document.getElementById('inp-state-output-dec');
  const bitsInput = document.getElementById('inp-state-output-bits');
  const outputInput = document.getElementById('inp-state-output');
  const st = stateMap.get(appState.selectedStateId);
  if (!st || !decInput || !bitsInput || !outputInput) return;

  const result = core.decimalToBinary(decInput.value, bitsInput.value);
  if (!result) return;

  bitsInput.value = result.bits;
  outputInput.value = result.binary;
  st.output = result.binary;
  scheduleRender();
  if (triggerHistory) pushHistoryStep('Cambiar salida de Moore (binario)');
}

function syncBinaryToDecimalInput() {
  const decInput = document.getElementById('inp-state-output-dec');
  const bitsInput = document.getElementById('inp-state-output-bits');
  const outputInput = document.getElementById('inp-state-output');
  if (!decInput || !bitsInput || !outputInput) return;

  const result = core.binaryToDecimal(outputInput.value);
  decInput.value = result ? result.decimal : '';
  if (result) bitsInput.value = result.bits;
}

export function initInspectorListeners() {
  const btnFmtSplit = document.getElementById('btn-fmt-split');
  if (btnFmtSplit) {
    btnFmtSplit.addEventListener('click', () => {
      const st = stateMap.get(appState.selectedStateId);
      if (!st) return;
      st.format = 'split';
      appState.defaultFormat = 'split';
      syncInspectorUI();
      pushHistoryStep('Formato clásico (split)');
      scheduleRender();
    });
  }

  const btnFmtInline = document.getElementById('btn-fmt-inline');
  if (btnFmtInline) {
    btnFmtInline.addEventListener('click', () => {
      const st = stateMap.get(appState.selectedStateId);
      if (!st) return;
      st.format = 'inline';
      appState.defaultFormat = 'inline';
      syncInspectorUI();
      pushHistoryStep('Formato en línea (inline)');
      scheduleRender();
    });
  }

  const rngRadius = document.getElementById('rng-state-radius');
  const numRadius = document.getElementById('num-state-radius');
  if (rngRadius && numRadius) {
    rngRadius.addEventListener('input', e => {
      const val = parseInt(e.target.value, 10);
      numRadius.value = val;
      const st = stateMap.get(appState.selectedStateId);
      if (st) { st.r = val; geometryCache.clear(); scheduleRender(); }
    });
    rngRadius.addEventListener('change', () => pushHistoryStep('Cambiar radio de estado'));

    numRadius.addEventListener('input', e => {
      let val = parseInt(e.target.value, 10);
      if (isNaN(val)) return;
      val = Math.min(95, Math.max(26, val));
      rngRadius.value = val;
      const st = stateMap.get(appState.selectedStateId);
      if (st) { st.r = val; geometryCache.clear(); scheduleRender(); }
    });
    numRadius.addEventListener('change', () => pushHistoryStep('Cambiar radio de estado'));
  }

  const rngTransSize = document.getElementById('rng-trans-labelsize');
  const inpTransSize = document.getElementById('inp-trans-labelsize');
  if (rngTransSize && inpTransSize) {
    rngTransSize.addEventListener('input', e => {
      const val = parseFloat(e.target.value);
      inpTransSize.value = val;
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.labelSize = val; appState.defaultLabelSize = val; geometryCache.clear(); scheduleRender(); }
    });
    rngTransSize.addEventListener('change', () => pushHistoryStep('Cambiar tamaño etiqueta'));

    inpTransSize.addEventListener('input', e => {
      let val = parseFloat(e.target.value);
      if (isNaN(val)) return;
      val = Math.min(32, Math.max(10, val));
      rngTransSize.value = val;
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.labelSize = val; appState.defaultLabelSize = val; geometryCache.clear(); scheduleRender(); }
    });
    inpTransSize.addEventListener('change', () => pushHistoryStep('Cambiar tamaño etiqueta'));
  }

  const btnTransLabelSizeAll = document.getElementById('btn-trans-labelsize-all');
  if (btnTransLabelSizeAll) {
    btnTransLabelSizeAll.addEventListener('click', () => {
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (!tr) return;
      const targetSize = tr.labelSize || 13.5;
      appState.transitions.forEach(t => {
        t.labelSize = targetSize;
      });
      appState.defaultLabelSize = targetSize;
      geometryCache.clear();
      scheduleRender();
      pushHistoryStep(`Igualar tamaño de etiqueta (${targetSize}px) a todas las flechas`);
      showToast(`Tamaño de etiqueta (${targetSize}px) aplicado a todas las flechas`);
    });
  }

  const rngAnnSize = document.getElementById('rng-ann-fontsize');
  const numAnnSize = document.getElementById('num-ann-fontsize');
  if (rngAnnSize && numAnnSize) {
    rngAnnSize.addEventListener('input', e => {
      const val = parseInt(e.target.value, 10);
      numAnnSize.value = val;
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.fontSize = val; scheduleRender(); }
    });
    rngAnnSize.addEventListener('change', () => pushHistoryStep('Cambiar fuente anotación'));

    numAnnSize.addEventListener('input', e => {
      let val = parseInt(e.target.value, 10);
      if (isNaN(val)) return;
      val = Math.min(48, Math.max(10, val));
      rngAnnSize.value = val;
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.fontSize = val; scheduleRender(); }
    });
    numAnnSize.addEventListener('change', () => pushHistoryStep('Cambiar fuente anotación'));
  }

  const inpStateName = document.getElementById('inp-state-name');
  if (inpStateName) {
    inpStateName.addEventListener('input', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) { st.name = e.target.value; scheduleRender(); }
    });
    inpStateName.addEventListener('change', () => pushHistoryStep('Renombrar estado'));
  }

  const inpStateOutput = document.getElementById('inp-state-output');
  if (inpStateOutput) {
    inpStateOutput.addEventListener('input', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) {
        st.output = e.target.value;
        syncBinaryToDecimalInput();
        scheduleRender();
      }
    });
    inpStateOutput.addEventListener('change', () => pushHistoryStep('Cambiar salida de Moore'));
  }

  const inpDec = document.getElementById('inp-state-output-dec');
  const inpBits = document.getElementById('inp-state-output-bits');
  if (inpDec) {
    inpDec.addEventListener('input', () => syncDecimalToBinaryOutput(false));
    inpDec.addEventListener('change', () => syncDecimalToBinaryOutput(true));
  }
  if (inpBits) {
    inpBits.addEventListener('input', () => syncDecimalToBinaryOutput(false));
    inpBits.addEventListener('change', () => syncDecimalToBinaryOutput(true));
  }

  const chkInitial = document.getElementById('chk-state-initial');
  if (chkInitial) {
    chkInitial.addEventListener('change', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) {
        st.isInitial = e.target.checked;
        const boxDir = document.getElementById('box-initial-dir');
        if (boxDir) boxDir.classList.toggle('hidden', !st.isInitial);
        pushHistoryStep(st.isInitial ? 'Marcar como inicial' : 'Desmarcar inicial');
        scheduleRender();
      }
    });
  }

  const selInitialDir = document.getElementById('sel-initial-dir');
  if (selInitialDir) {
    selInitialDir.addEventListener('change', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) {
        st.initialDir = e.target.value;
        pushHistoryStep('Cambiar dirección flecha inicial');
        scheduleRender();
      }
    });
  }

  const chkFinal = document.getElementById('chk-state-final');
  if (chkFinal) {
    chkFinal.addEventListener('change', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) {
        st.isFinal = e.target.checked;
        pushHistoryStep(st.isFinal ? 'Marcar aceptación' : 'Desmarcar aceptación');
        scheduleRender();
      }
    });
  }

  const inpTransLabel = document.getElementById('inp-trans-label');
  if (inpTransLabel) {
    inpTransLabel.addEventListener('input', e => {
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.label = e.target.value; geometryCache.clear(); scheduleRender(); }
    });
    inpTransLabel.addEventListener('change', () => pushHistoryStep('Cambiar condición flecha'));
  }

  const rngTransWidth = document.getElementById('rng-trans-width');
  const inpTransWidth = document.getElementById('inp-trans-width');
  if (rngTransWidth && inpTransWidth) {
    rngTransWidth.addEventListener('input', e => {
      const val = parseFloat(e.target.value);
      inpTransWidth.value = val;
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.strokeWidth = val; geometryCache.clear(); scheduleRender(); }
    });
    rngTransWidth.addEventListener('change', () => pushHistoryStep('Cambiar grosor flecha'));

    inpTransWidth.addEventListener('input', e => {
      let val = parseFloat(e.target.value);
      if (isNaN(val)) return;
      val = Math.min(8, Math.max(1, val));
      rngTransWidth.value = val;
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.strokeWidth = val; geometryCache.clear(); scheduleRender(); }
    });
    inpTransWidth.addEventListener('change', () => pushHistoryStep('Cambiar grosor flecha'));
  }

  const btnTransWidthAll = document.getElementById('btn-trans-width-all');
  if (btnTransWidthAll) {
    btnTransWidthAll.addEventListener('click', () => {
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (!tr) return;
      const targetWidth = tr.strokeWidth || 2.5;
      appState.transitions.forEach(t => {
        t.strokeWidth = targetWidth;
      });
      geometryCache.clear();
      scheduleRender();
      pushHistoryStep(`Igualar grosor (${targetWidth}px) a todas las flechas`);
      showToast(`Grosor de trazo (${targetWidth}px) aplicado a todas las flechas`);
    });
  }

  const chkTransDashed = document.getElementById('chk-trans-dashed');
  if (chkTransDashed) {
    chkTransDashed.addEventListener('change', e => {
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) {
        tr.dashed = e.target.checked;
        pushHistoryStep('Alternar línea punteada');
        scheduleRender();
      }
    });
  }

  const chkTransPortal = document.getElementById('chk-trans-portal');
  if (chkTransPortal) {
    chkTransPortal.addEventListener('change', e => {
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) {
        tr.isPortal = e.target.checked;
        if (typeof geometryCache !== 'undefined' && geometryCache.clear) geometryCache.clear();
        pushHistoryStep('Alternar conector portal');
        scheduleRender();
      }
    });
  }

  const inpAnnTitle = document.getElementById('inp-ann-title');
  if (inpAnnTitle) {
    inpAnnTitle.addEventListener('input', e => {
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.title = e.target.value; scheduleRender(); }
    });
    inpAnnTitle.addEventListener('change', () => pushHistoryStep('Cambiar título subdiagrama'));
  }

  const inpAnnText = document.getElementById('inp-ann-text');
  if (inpAnnText) {
    inpAnnText.addEventListener('input', e => {
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.text = e.target.value; scheduleRender(); }
    });
    inpAnnText.addEventListener('change', () => pushHistoryStep('Cambiar texto anotación'));
  }

  const selAnnShape = document.getElementById('sel-ann-shape');
  if (selAnnShape) {
    selAnnShape.addEventListener('change', e => {
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.shapeType = e.target.value; pushHistoryStep('Cambiar forma geométrica'); scheduleRender(); }
    });
  }

  const btnToggleFold = document.getElementById('btn-toggle-group-collapse');
  if (btnToggleFold) {
    btnToggleFold.addEventListener('click', () => {
      if (appState.selectedAnnId && typeof toggleGroupFold === 'function') {
        toggleGroupFold(appState.selectedAnnId);
      }
    });
  }

  const btnDelState = document.getElementById('btn-delete-state');
  if (btnDelState) btnDelState.addEventListener('click', deleteSelectedElements);

  const btnDelTrans = document.getElementById('btn-delete-trans');
  if (btnDelTrans) btnDelTrans.addEventListener('click', deleteSelectedElements);

  const btnDelAnn = document.getElementById('btn-delete-ann');
  if (btnDelAnn) btnDelAnn.addEventListener('click', deleteSelectedElements);

  const btnDelMulti = document.getElementById('btn-delete-multi');
  if (btnDelMulti) btnDelMulti.addEventListener('click', deleteSelectedElements);

  const btnGroupSel = document.getElementById('btn-group-selection');
  if (btnGroupSel) {
    btnGroupSel.addEventListener('click', () => {
      if (typeof createGroupWithSelection === 'function') createGroupWithSelection();
    });
  }

  const btnRefreshMembers = document.getElementById('btn-refresh-group-members');
  if (btnRefreshMembers) {
    btnRefreshMembers.addEventListener('click', () => {
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (!ann || ann.type !== 'group-box') return;
      const currentIds = new Set(getGroupMemberStates(ann).map(s => s.id));
      const proposedIds = appState.states.filter(s => isPointInsideBox(s.x, s.y, ann)).map(s => s.id);
      const added = proposedIds.filter(id => !currentIds.has(id));
      const removed = Array.from(currentIds).filter(id => !proposedIds.includes(id));
      if (added.length === 0 && removed.length === 0) {
        showToast('Los miembros del subdiagrama ya están actualizados');
        return;
      }
      const nameOf = id => stateMap.get(id)?.name || id;
      const shortList = ids => {
        const names = ids.slice(0, 6).map(nameOf).join(', ');
        return ids.length > 6 ? `${names} y ${ids.length - 6} más` : names;
      };
      const parts = [];
      if (added.length) parts.push(`Se agregarán ${added.length}: ${shortList(added)}.`);
      if (removed.length) parts.push(`Se quitarán ${removed.length}: ${shortList(removed)}.`);
      if (typeof openConfirmModal === 'function') {
        openConfirmModal('Actualizar miembros del subdiagrama', parts.join(' '), () => {
          ann.memberIds = proposedIds;
          pushHistoryStep('Actualizar miembros del subdiagrama');
          scheduleRender();
          showToast(`${ann.memberIds.length} estados actualizados como miembros`);
        });
      }
    });
  }

  const selectedStates = () => appState.states.filter(s => appState.selIds.has(s.id));
  const selectedTransitions = () => appState.transitions.filter(t => appState.selTransIds.has(t.id));

  function bindLiveText(inputId, getSelected, setValue, historyLabel) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.addEventListener('input', () => {
      const selected = getSelected();
      if (!selected.length) return;
      selected.forEach(el => { setValue(el, input.value); });
      input.dataset.mixed = 'false';
      input.title = '';
      scheduleRender();
    });
    input.addEventListener('change', () => {
      const selected = getSelected();
      if (!selected.length) return;
      pushHistoryStep(`${historyLabel}: "${input.value}" (${selected.length})`);
    });
  }

  function bindLiveNumeric(rngId, numId, min, max, getSelected, setValue, historyLabel) {
    const rng = document.getElementById(rngId);
    const num = document.getElementById(numId);
    if (!rng || !num) return;

    const apply = raw => {
      let v = parseFloat(raw);
      if (isNaN(v)) return;
      v = Math.min(max, Math.max(min, v));
      const selected = getSelected();
      if (!selected.length) return;
      selected.forEach(el => { setValue(el, v); });
      rng.title = '';
      num.dataset.mixed = 'false';
      num.title = '';
      geometryCache.clear();
      scheduleRender();
    };

    rng.addEventListener('input', e => {
      num.value = e.target.value;
      apply(e.target.value);
    });

    num.addEventListener('input', e => {
      const v = parseFloat(e.target.value);
      if (isNaN(v) || v < min || v > max) return;
      rng.value = v;
      apply(v);
    });

    const commit = () => {
      let v = parseFloat(num.value);
      if (isNaN(v)) return;
      v = Math.min(max, Math.max(min, v));
      rng.value = v;
      num.value = v;
      apply(v);
      const selected = getSelected();
      if (selected.length) pushHistoryStep(`${historyLabel}: ${v} (${selected.length})`);
    };

    rng.addEventListener('change', commit);
    num.addEventListener('change', commit);
  }

  bindLiveText('batch-output-val', selectedStates, (s, v) => { s.output = v; }, 'Salida en lote');
  bindLiveText('batch-trans-label', selectedTransitions, (t, v) => { t.label = v; }, 'Condición en lote');

  bindLiveNumeric('batch-radius-rng', 'batch-radius-num', 26, 95, selectedStates, (s, v) => { s.r = v; }, 'Radio en lote');
  bindLiveNumeric('batch-trans-width-rng', 'batch-trans-width-num', 1, 8, selectedTransitions, (t, v) => { t.strokeWidth = v; }, 'Grosor en lote');
  bindLiveNumeric('batch-trans-size-rng', 'batch-trans-size-num', 10, 32, selectedTransitions, (t, v) => { t.labelSize = v; }, 'Tamaño de etiqueta en lote');

  const batchTransDashed = document.getElementById('batch-trans-dashed');
  if (batchTransDashed) {
    batchTransDashed.addEventListener('change', () => {
      const selected = selectedTransitions();
      if (!selected.length) return;
      selected.forEach(t => { t.dashed = batchTransDashed.checked; });
      batchTransDashed.indeterminate = false;
      batchTransDashed.title = '';
      pushHistoryStep(batchTransDashed.checked ? 'Línea punteada en lote' : 'Línea sólida en lote');
      scheduleRender();
    });
  }

  const batchTransPortal = document.getElementById('batch-trans-portal');
  if (batchTransPortal) {
    batchTransPortal.addEventListener('change', () => {
      const selected = selectedTransitions();
      if (!selected.length) return;
      selected.forEach(t => { t.isPortal = batchTransPortal.checked; });
      batchTransPortal.indeterminate = false;
      batchTransPortal.title = '';
      if (typeof geometryCache !== 'undefined' && geometryCache.clear) geometryCache.clear();
      pushHistoryStep(batchTransPortal.checked ? 'Conector portal en lote' : 'Flecha normal en lote');
      scheduleRender();
    });
  }

  const btnBatchFmtSplit = document.getElementById('batch-fmt-split');
  if (btnBatchFmtSplit) {
    btnBatchFmtSplit.addEventListener('click', () => {
      const selected = appState.states.filter(s => appState.selIds.has(s.id));
      if (!selected.length) { showToast('Seleccioná al menos un estado'); return; }
      selected.forEach(s => { s.format = 'split'; });
      pushHistoryStep('Formato clásico en lote');
      syncInspectorUI();
      scheduleRender();
      showToast(`Formato clásico aplicado a ${selected.length} estados`);
    });
  }

  const btnBatchFmtInline = document.getElementById('batch-fmt-inline');
  if (btnBatchFmtInline) {
    btnBatchFmtInline.addEventListener('click', () => {
      const selected = appState.states.filter(s => appState.selIds.has(s.id));
      if (!selected.length) { showToast('Seleccioná al menos un estado'); return; }
      selected.forEach(s => { s.format = 'inline'; });
      pushHistoryStep('Formato en línea en lote');
      syncInspectorUI();
      scheduleRender();
      showToast(`Formato en línea aplicado a ${selected.length} estados`);
    });
  }

  document.querySelectorAll('[data-align]').forEach(btn => {
    btn.addEventListener('click', () => {
      const alignType = btn.dataset.align;
      const selected = appState.states.filter(s => appState.selIds.has(s.id));
      if (selected.length < 2) return;

      const minX = Math.min(...selected.map(s => s.x));
      const maxX = Math.max(...selected.map(s => s.x));
      const minY = Math.min(...selected.map(s => s.y));
      const maxY = Math.max(...selected.map(s => s.y));

      if (alignType === 'left') selected.forEach(s => { s.x = minX; });
      if (alignType === 'right') selected.forEach(s => { s.x = maxX; });
      if (alignType === 'hcenter') { const mid = (minX + maxX) / 2; selected.forEach(s => { s.x = mid; }); }
      if (alignType === 'top') selected.forEach(s => { s.y = minY; });
      if (alignType === 'bottom') selected.forEach(s => { s.y = maxY; });
      if (alignType === 'vcenter') { const mid = (minY + maxY) / 2; selected.forEach(s => { s.y = mid; }); }

      geometryCache.clear();
      pushHistoryStep(`Alinear estados (${alignType})`);
      scheduleRender();
    });
  });

  document.querySelectorAll('[data-dist]').forEach(btn => {
    btn.addEventListener('click', () => {
      const axis = btn.dataset.dist === 'horiz' ? 'x' : 'y';
      const sel = appState.states.filter(s => appState.selIds.has(s.id)).sort((a, b) => a[axis] - b[axis]);
      if (sel.length < 3) { showToast('Seleccioná al menos 3 estados para distribuir'); return; }
      const first = sel[0][axis], last = sel[sel.length - 1][axis];
      const step = (last - first) / (sel.length - 1);
      sel.forEach((s, i) => { s[axis] = Math.round(first + step * i); });
      geometryCache.clear();
      pushHistoryStep(axis === 'x' ? 'Distribuir horizontal' : 'Distribuir vertical');
      scheduleRender();
    });
  });

  const btnResetCurve = document.getElementById('btn-reset-curve');
  if (btnResetCurve) {
    btnResetCurve.addEventListener('click', () => {
      const targets = appState.transitions.filter(t => appState.selTransIds.has(t.id));
      if (!targets.length) return;
      targets.forEach(tr => {
        tr.cxOffset = 0;
        tr.cyOffset = 0;
        tr.labelDx = 0;
        tr.labelDy = 0;
        tr.loopAngle = -Math.PI / 2;
        const source = appState.states.find(s => s.id === tr.from);
        tr.loopDist = (source?.r || 38) + 58;
      });
      geometryCache.clear();
      pushHistoryStep('Enderezar curvas');
      renderAll();
      showToast('Curvas enderezadas');
    });
  }

  const btnReverseTrans = document.getElementById('btn-reverse-trans');
  if (btnReverseTrans) {
    btnReverseTrans.addEventListener('click', () => {
      const targets = appState.transitions.filter(t => appState.selTransIds.has(t.id) && t.from !== t.to);
      if (!targets.length) return;
      targets.forEach(tr => {
        const tmp = tr.from;
        tr.from = tr.to;
        tr.to = tmp;
      });
      geometryCache.clear();
      pushHistoryStep('Invertir flecha');
      renderAll();
      showToast('Sentido de flecha invertido');
    });
  }
}
