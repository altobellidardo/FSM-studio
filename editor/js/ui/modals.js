/*
 * MooreStudio - Modal Dialogs, Presentation Mode, Search & Table Tools
 */
import * as core from '../core/index.js';
import { escapeHtml } from '../core/sanitize.js';
import { computeTransitionGeometry, geometryCache, getCollapsedGroupPillBounds, isPointInsideBox, screenToWorld, snapValue, svg, worldToScreen } from '../diagram/geometry.js';
import { scheduleRender, updateViewportTransform } from '../diagram/renderer.js';
import { historyStack, pushHistoryStep } from '../state/history.js';
import { appState, normalizeProjectData, rebuildStateMap, stateMap, uid } from '../state/model.js';
import { autoSaveToStorage, deleteDraftFromIDB, drafts, flushDraft, latestDraftId, persistDrafts } from '../state/storage.js';
import { renderAlphabetUI } from './alphabet.js';
import { showToast } from './dom.js';
import { clearSelection, selectAnnotation, selectState, selectTransition } from './inspector.js';

/* ------------------------------------------------------------------ */
/* 1. Label and Annotation Inline Editors                             */
/* ------------------------------------------------------------------ */
const labelEditor = document.getElementById('label-editor');
let editingTransId = null;
let editingAnnId = null;
let editingAnnField = null; // 'text' | 'title'

export function openLabelEditor(transId) {
  const tr = appState.transitions.find(t => t.id === transId);
  if (!tr || !labelEditor) return;
  editingTransId = transId;
  const geom = computeTransitionGeometry(tr);
  if (!geom) return;

  const screenPt = worldToScreen(geom.labelX, geom.labelY);
  labelEditor.style.left = `${screenPt.x}px`;
  labelEditor.style.top = `${screenPt.y}px`;
  labelEditor.style.width = '';
  labelEditor.value = tr.label || '';
  labelEditor.style.display = 'block';
  labelEditor.focus();
  labelEditor.select();
}

export function openAnnotationInlineEditor(annId) {
  const ann = appState.annotations.find(a => a.id === annId);
  if (!ann || !labelEditor) return;
  closeLabelEditor(true);
  editingAnnId = annId;
  editingAnnField = 'text';

  const screenPt = worldToScreen(ann.x + (ann.width || 180) / 2, ann.y + (ann.height || 120) / 2);
  labelEditor.style.left = `${screenPt.x}px`;
  labelEditor.style.top = `${screenPt.y}px`;
  labelEditor.style.width = '';
  labelEditor.value = ann.text || '';
  labelEditor.style.display = 'block';
  labelEditor.focus();
  labelEditor.select();
}

export function openGroupTitleInlineEditor(annId) {
  const ann = appState.annotations.find(a => a.id === annId);
  if (!ann || !labelEditor) return;
  closeLabelEditor(true);
  editingAnnId = annId;
  editingAnnField = 'title';

  const screenPt = worldToScreen(ann.x + 120, ann.y + 16);
  labelEditor.style.left = `${screenPt.x}px`;
  labelEditor.style.top = `${screenPt.y}px`;
  labelEditor.style.width = `${Math.max(140, Math.min(320, ((ann.width || 240) - 36) * appState.view.scale))}px`;
  labelEditor.value = ann.title || '';
  labelEditor.style.display = 'block';
  labelEditor.focus();
  labelEditor.select();
}

function closeLabelEditor(save = true) {
  if (!labelEditor || labelEditor.style.display === 'none') return;
  if (save) {
    if (editingTransId) {
      const tr = appState.transitions.find(t => t.id === editingTransId);
      if (tr) {
        tr.label = labelEditor.value.trim();
        geometryCache.clear();
        pushHistoryStep('Editar etiqueta');
        scheduleRender();
      }
    } else if (editingAnnId) {
      const ann = appState.annotations.find(a => a.id === editingAnnId);
      if (ann) {
        const val = labelEditor.value.trim();
        if (editingAnnField === 'title') {
          ann.title = val || 'Subdiagrama';
          pushHistoryStep('Editar título subdiagrama');
        } else {
          ann.text = val;
          pushHistoryStep('Editar texto anotación');
        }
        scheduleRender();
      }
    }
  }
  labelEditor.style.display = 'none';
  editingTransId = null;
  editingAnnId = null;
  editingAnnField = null;
}

if (labelEditor) {
  labelEditor.addEventListener('keydown', e => {
    if (e.key === 'Enter') closeLabelEditor(true);
    if (e.key === 'Escape') closeLabelEditor(false);
  });
  labelEditor.addEventListener('blur', () => closeLabelEditor(true));
}

/* ------------------------------------------------------------------ */
/* 2. Annotations & Subdiagram Logic                                  */
/* ------------------------------------------------------------------ */
export function insertAnnotationAt(type, x, y) {
  const boxX = typeof x === 'number' ? x : 200;
  const boxY = typeof y === 'number' ? y : 200;
  const ann = {
    id: uid('ann'),
    type,
    x: boxX,
    y: boxY,
    width: type === 'group-box' ? 280 : type === 'sticky' ? 180 : 120,
    height: type === 'group-box' ? 200 : type === 'sticky' ? 130 : 80,
    title: `Subdiagrama ${appState.annotations.filter(a => a.type === 'group-box').length + 1}`,
    text: type === 'text' ? 'Σ = {0, 1}' : 'Nota nueva...',
    fill: type === 'sticky' ? '#FEF9C3' : type === 'group-box' ? 'rgba(99, 102, 241, 0.05)' : '#FFFFFF',
    stroke: type === 'sticky' ? '#FACC15' : type === 'group-box' ? '#6366F1' : '#64748B',
    strokeWidth: 1.5,
    dashed: type === 'group-box',
    fontSize: type === 'text' ? 18 : 13,
    shapeType: 'rect',
    collapsed: false,
    memberIds: type === 'group-box'
      ? appState.states.filter(s => isPointInsideBox(s.x, s.y, { x: boxX, y: boxY, width: 280, height: 200 })).map(s => s.id)
      : []
  };
  appState.annotations.push(ann);
  selectAnnotation(ann.id);
  pushHistoryStep(`Insertar ${type}`);
  scheduleRender();
}

export function toggleGroupFold(annId) {
  const ann = appState.annotations.find(a => a.id === annId);
  if (!ann || ann.type !== 'group-box') return;
  ann.collapsed = !ann.collapsed;
  geometryCache.clear();
  pushHistoryStep(ann.collapsed ? `Plegar ${ann.title}` : `Desplegar ${ann.title}`);
  scheduleRender();
}

export function createGroupWithSelection() {
  if (appState.selIds.size === 0) return;
  const states = appState.states.filter(s => appState.selIds.has(s.id));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  states.forEach(s => {
    const sr = s.r || 38;
    minX = Math.min(minX, s.x - sr);
    maxX = Math.max(maxX, s.x + sr);
    minY = Math.min(minY, s.y - sr);
    maxY = Math.max(maxY, s.y + sr);
  });
  const pad = 40;
  const newBox = {
    id: uid('ann'),
    type: 'group-box',
    x: Math.round(minX - pad),
    y: Math.round(minY - pad),
    width: Math.round(Math.max(200, (maxX - minX) + pad * 2)),
    height: Math.round(Math.max(150, (maxY - minY) + pad * 2)),
    title: `Subdiagrama (${states.length} estados)`,
    text: '',
    fill: 'rgba(99, 102, 241, 0.05)',
    stroke: '#6366F1',
    strokeWidth: 1.8,
    dashed: true,
    fontSize: 13,
    collapsed: false,
    memberIds: states.map(s => s.id)
  };
  appState.annotations.push(newBox);
  selectAnnotation(newBox.id);
  pushHistoryStep(`Agrupar ${states.length} estados`);
  scheduleRender();
  showToast('Subdiagrama creado con selección');
}

/* ------------------------------------------------------------------ */
/* 3. Diagram Utilities & Connections                                 */
/* ------------------------------------------------------------------ */
export function handleConnectStateTap(stId) {
  if (!appState.connectOriginId) {
    appState.connectOriginId = stId;
    scheduleRender();
    showToast('Seleccioná el estado destino');
  } else {
    const from = appState.connectOriginId;
    const to = stId;
    appState.connectOriginId = null;
    const newTrans = {
      id: uid('tr'),
      from,
      to,
      label: '1',
      cxOffset: 0,
      cyOffset: 0,
      loopAngle: -Math.PI / 2,
      loopDist: 96,
      labelDx: 0,
      labelDy: 0,
      labelSize: appState.defaultLabelSize,
      color: '#1E293B',
      strokeWidth: 2.5,
      dashed: false
    };
    appState.transitions.push(newTrans);
    selectTransition(newTrans.id);
    pushHistoryStep(`Conectar ${stateMap.get(from)?.name || 'origen'} → ${stateMap.get(to)?.name || 'destino'}`);
    scheduleRender();
  }
}

export function createNewStateAt(x, y) {
  const count = appState.states.length;
  const s = {
    id: uid('st'),
    name: `q${count}`,
    output: '0',
    x,
    y,
    r: appState.defaultRadius,
    format: appState.defaultFormat,
    isInitial: count === 0,
    initialDir: 'left',
    isFinal: false,
    fill: '#FFFFFF',
    stroke: '#1E293B',
    textColor: '#0F172A'
  };
  appState.states.push(s);
  rebuildStateMap();
  return s;
}

export function fitDiagramToScreen() {
  if (appState.states.length === 0 && appState.annotations.length === 0) {
    appState.view = { x: 0, y: 0, scale: 1 };
    updateViewportTransform();
    return;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  appState.states.forEach(s => {
    const sr = s.r || 38;
    minX = Math.min(minX, s.x - sr);
    maxX = Math.max(maxX, s.x + sr);
    minY = Math.min(minY, s.y - sr);
    maxY = Math.max(maxY, s.y + sr);
  });
  appState.annotations.forEach(a => {
    const bounds = a.collapsed ? getCollapsedGroupPillBounds(a) : { w: a.width || 180, h: a.height || 120 };
    minX = Math.min(minX, a.x);
    maxX = Math.max(maxX, a.x + bounds.w);
    minY = Math.min(minY, a.y);
    maxY = Math.max(maxY, a.y + bounds.h);
  });
  const pad = 80;
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const sceneW = maxX - minX;
  const sceneH = maxY - minY;

  const rect = svg ? svg.getBoundingClientRect() : { width: 800, height: 600 };
  const scale = Math.min(2.5, Math.max(0.25, Math.min(rect.width / sceneW, rect.height / sceneH)));
  appState.view.scale = scale;
  appState.view.x = rect.width / 2 - (minX + sceneW / 2) * scale;
  appState.view.y = rect.height / 2 - (minY + sceneH / 2) * scale;
  updateViewportTransform();
}

export function loadSampleMooreMachine() {
  createDraft('Detector 101 (Moore)', [
    { id: 's0', name: 'q0', output: '0', x: 220, y: 300, r: 38, format: 'split', isInitial: true, initialDir: 'left', isFinal: false, fill: '#FFFFFF', stroke: '#1E293B', textColor: '#0F172A' },
    { id: 's1', name: 'q1', output: '0', x: 420, y: 300, r: 38, format: 'split', isInitial: false, isFinal: false, fill: '#FFFFFF', stroke: '#1E293B', textColor: '#0F172A' },
    { id: 's2', name: 'q2', output: '0', x: 620, y: 300, r: 38, format: 'split', isInitial: false, isFinal: false, fill: '#FFFFFF', stroke: '#1E293B', textColor: '#0F172A' },
    { id: 's3', name: 'q3', output: '1', x: 820, y: 300, r: 42, format: 'split', isInitial: false, isFinal: true, fill: '#F0FDF4', stroke: '#16A34A', textColor: '#14532D' }
  ], [
    { id: 't0', from: 's0', to: 's0', label: '0', cxOffset: 0, cyOffset: 0, loopAngle: -Math.PI / 2, loopDist: 96, labelDx: 0, labelDy: 0, labelSize: 13.5, color: '#1E293B', strokeWidth: 2.5, dashed: false },
    { id: 't1', from: 's0', to: 's1', label: '1', cxOffset: 0, cyOffset: -20, loopAngle: 0, loopDist: 96, labelDx: 0, labelDy: 0, labelSize: 13.5, color: '#1E293B', strokeWidth: 2.5, dashed: false },
    { id: 't2', from: 's1', to: 's1', label: '1', cxOffset: 0, cyOffset: 0, loopAngle: -Math.PI / 2, loopDist: 96, labelDx: 0, labelDy: 0, labelSize: 13.5, color: '#1E293B', strokeWidth: 2.5, dashed: false },
    { id: 't3', from: 's1', to: 's2', label: '0', cxOffset: 0, cyOffset: -20, loopAngle: 0, loopDist: 96, labelDx: 0, labelDy: 0, labelSize: 13.5, color: '#1E293B', strokeWidth: 2.5, dashed: false },
    { id: 't4', from: 's2', to: 's0', label: '0', cxOffset: 0, cyOffset: 70, loopAngle: 0, loopDist: 96, labelDx: 0, labelDy: 0, labelSize: 13.5, color: '#1E293B', strokeWidth: 2.5, dashed: false },
    { id: 't5', from: 's2', to: 's3', label: '1', cxOffset: 0, cyOffset: -20, loopAngle: 0, loopDist: 96, labelDx: 0, labelDy: 0, labelSize: 13.5, color: '#16A34A', strokeWidth: 2.8, dashed: false },
    { id: 't6', from: 's3', to: 's2', label: '0', cxOffset: 0, cyOffset: 60, loopAngle: 0, loopDist: 96, labelDx: 0, labelDy: 0, labelSize: 13.5, color: '#1E293B', strokeWidth: 2.5, dashed: false },
    { id: 't7', from: 's3', to: 's1', label: '1', cxOffset: 0, cyOffset: -90, loopAngle: 0, loopDist: 96, labelDx: 0, labelDy: 0, labelSize: 13.5, color: '#1E293B', strokeWidth: 2.5, dashed: false }
  ], [
    { id: 'a0', type: 'group-box', x: 160, y: 160, width: 740, height: 260, title: 'Detector de Secuencia "101"', text: '', fill: 'rgba(99, 102, 241, 0.04)', stroke: '#6366F1', strokeWidth: 1.8, dashed: true, collapsed: false, memberIds: ['s0', 's1', 's2', 's3'] },
    { id: 'a1', type: 'sticky', x: 160, y: 460, width: 260, height: 90, title: '', text: 'La salida λ vale 1 únicamente cuando el autómata alcanza el estado q3 (reconocimiento completo de 101).', fill: '#FEF9C3', stroke: '#FACC15', strokeWidth: 1.5, fontSize: 11, collapsed: false }
  ], [
    { id: 'v0', name: 'Vista General Completa', x: 0, y: 0, scale: 1, collapsedGroups: [] },
    { id: 'v1', name: 'Enfoque en Estado Final', x: -350, y: -100, scale: 1.4, collapsedGroups: [] }
  ], ['0', '1']);
}

/* ------------------------------------------------------------------ */
/* 4. Presentation Mode & Saved Views                                 */
/* ------------------------------------------------------------------ */
let presentationAnimationId = null;
let presentationIdleTimer = null;
const PRESENTATION_IDLE_MS = 2500;

function isPresentationFullscreen() {
  return !!document.fullscreenElement;
}

function updateFullscreenButton() {
  const btn = document.getElementById('btn-pres-fullscreen');
  const icon = document.getElementById('pres-fullscreen-icon');
  if (btn) btn.title = isPresentationFullscreen() ? 'Salir de pantalla completa (F)' : 'Pantalla completa (F)';
  if (icon) {
    icon.setAttribute('data-lucide', isPresentationFullscreen() ? 'minimize' : 'expand');
    if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
  }
}

export async function togglePresentationFullscreen() {
  try {
    if (isPresentationFullscreen()) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    showToast('El navegador no permitió entrar en pantalla completa');
  }
  updateFullscreenButton();
}

function armPresentationIdle() {
  if (!appState.presentationActive) return;
  const dialogOpen = ['views-modal', 'confirm-modal'].some(id => {
    const el = document.getElementById(id);
    return !!el && !el.classList.contains('hidden');
  });
  if (dialogOpen) {
    releasePresentationIdle();
    return;
  }
  document.body.classList.remove('pres-idle');
  clearTimeout(presentationIdleTimer);
  presentationIdleTimer = setTimeout(() => {
    if (appState.presentationActive) document.body.classList.add('pres-idle');
  }, PRESENTATION_IDLE_MS);
}

function releasePresentationIdle() {
  clearTimeout(presentationIdleTimer);
  presentationIdleTimer = null;
  document.body.classList.remove('pres-idle');
}

function clampPresentationIndex() {
  const total = appState.savedViews.length;
  if (total === 0) {
    appState.presentationIndex = 0;
    return;
  }
  appState.presentationIndex = Math.min(Math.max(appState.presentationIndex, 0), total - 1);
}

export function currentPresentationView() {
  clampPresentationIndex();
  return appState.savedViews[appState.presentationIndex] || null;
}

export function updatePresentationChrome() {
  clampPresentationIndex();
  const total = appState.savedViews.length;
  const index = appState.presentationIndex;
  const current = appState.savedViews[index];

  const counter = document.getElementById('pres-counter');
  if (counter) counter.textContent = total ? `${index + 1} / ${total}` : '— / —';

  const title = document.getElementById('pres-view-title');
  if (title) {
    const showTitle = appState.presentationActive && !!current;
    title.textContent = showTitle ? current.name : '';
    title.classList.toggle('hidden', !showTitle);
  }

  const navIds = ['btn-pres-prev', 'btn-pres-next', 'btn-pres-delete'];
  navIds.forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = total === 0;
  });
  const deleteBtn = document.getElementById('btn-pres-delete');
  if (deleteBtn) {
    deleteBtn.title = current ? `Eliminar "${current.name}" (D)` : 'No hay vistas guardadas para eliminar';
  }

  updatePresentationViewsDropdown();
}

export function openPresentationMode() {
  appState.presentationActive = true;
  document.body.classList.add('presentation-mode');
  clampPresentationIndex();
  if (appState.savedViews.length > 0) {
    applySavedView(appState.savedViews[appState.presentationIndex], true);
  }
  updatePresentationChrome();
  armPresentationIdle();
  showToast('Modo Presentación activo (←/→ vistas · F pantalla completa · Esc para salir)');
}

export function exitPresentationMode() {
  appState.presentationActive = false;
  document.body.classList.remove('presentation-mode');
  releasePresentationIdle();
  const title = document.getElementById('pres-view-title');
  if (title) {
    title.textContent = '';
    title.classList.add('hidden');
  }
  if (isPresentationFullscreen()) {
    document.exitFullscreen().catch(() => { });
  }
  updatePresentationChrome();
  scheduleRender();
}

export function goToPresentationIndex(index, animate = true) {
  const total = appState.savedViews.length;
  if (total === 0) return;
  appState.presentationIndex = ((index % total) + total) % total;
  const view = appState.savedViews[appState.presentationIndex];
  applySavedView(view, animate);
  updatePresentationChrome();
}

function updatePresentationViewsDropdown() {
  const sel = document.getElementById('pres-views-select');
  if (!sel) return;
  sel.innerHTML = '';
  if (appState.savedViews.length === 0) {
    sel.innerHTML = '<option value="">Vista general</option>';
    return;
  }
  appState.savedViews.forEach((v, i) => {
    const opt = document.createElement('option');
    opt.value = v.id;
    opt.textContent = `${i + 1}. ${v.name}`;
    sel.appendChild(opt);
  });
  sel.value = appState.savedViews[appState.presentationIndex]?.id || '';
}

export function deleteSavedView(id) {
  const index = appState.savedViews.findIndex(v => v.id === id);
  if (index === -1) return;
  const view = appState.savedViews[index];

  releasePresentationIdle();
  openConfirmModal('Eliminar vista', `¿Eliminar la vista "${view.name}"? Esta acción no se puede deshacer.`, () => {
    const removedAt = appState.savedViews.findIndex(v => v.id === id);
    if (removedAt === -1) return;
    appState.savedViews.splice(removedAt, 1);
    if (appState.presentationIndex > removedAt) appState.presentationIndex--;
    clampPresentationIndex();

    if (appState.presentationActive) {
      const next = appState.savedViews[appState.presentationIndex];
      if (next) applySavedView(next, true);
      else scheduleRender();
    }

    renderSavedViewsList();
    updatePresentationChrome();
    autoSaveToStorage();
    showToast(`Vista eliminada: ${view.name}`);
  });
}

export function renameSavedView(id, name) {
  const view = appState.savedViews.find(v => v.id === id);
  if (!view) return;
  const raw = name === undefined ? prompt('Nuevo nombre para la vista:', view.name) : name;
  if (raw === null || raw === undefined) return; // prompt cancelled
  const nextName = String(raw).trim();
  if (!nextName || nextName === view.name) return;
  view.name = nextName;
  renderSavedViewsList();
  updatePresentationChrome();
  autoSaveToStorage();
  showToast(`Vista renombrada: ${view.name}`);
}

export function moveSavedView(id, delta) {
  const from = appState.savedViews.findIndex(v => v.id === id);
  const to = from + delta;
  if (from === -1 || to < 0 || to >= appState.savedViews.length) return;

  const activeId = appState.savedViews[appState.presentationIndex]?.id;
  const [moved] = appState.savedViews.splice(from, 1);
  appState.savedViews.splice(to, 0, moved);

  const activeIndex = appState.savedViews.findIndex(v => v.id === activeId);
  if (activeIndex !== -1) appState.presentationIndex = activeIndex;

  renderSavedViewsList();
  updatePresentationChrome();
  autoSaveToStorage();
}

function smoothCameraTransition(targetView, duration = 650) {
  if (presentationAnimationId) cancelAnimationFrame(presentationAnimationId);
  const startX = appState.view.x;
  const startY = appState.view.y;
  const startScale = appState.view.scale;
  const startTime = performance.now();

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  }

  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const ease = easeInOutCubic(progress);

    appState.view.x = startX + (targetView.x - startX) * ease;
    appState.view.y = startY + (targetView.y - startY) * ease;
    appState.view.scale = startScale + (targetView.scale - startScale) * ease;
    updateViewportTransform();

    if (progress < 1) {
      presentationAnimationId = requestAnimationFrame(step);
    } else {
      presentationAnimationId = null;
    }
  }
  presentationAnimationId = requestAnimationFrame(step);
}

function applySavedView(view, animate = true) {
  if (!view) return;
  if (Array.isArray(view.collapsedGroups)) {
    appState.annotations.forEach(a => {
      if (a.type === 'group-box') {
        a.collapsed = view.collapsedGroups.includes(a.id);
      }
    });
    geometryCache.clear();
  }
  if (animate) {
    smoothCameraTransition(view);
  } else {
    appState.view.x = view.x;
    appState.view.y = view.y;
    appState.view.scale = view.scale;
    updateViewportTransform();
  }
  updatePresentationChrome();
  scheduleRender();
}

export function saveCurrentView(name) {
  const view = {
    id: uid('view'),
    name: name || `Vista ${appState.savedViews.length + 1}`,
    x: appState.view.x,
    y: appState.view.y,
    scale: appState.view.scale,
    collapsedGroups: appState.annotations.filter(a => a.type === 'group-box' && a.collapsed).map(a => a.id)
  };
  appState.savedViews.push(view);
  appState.presentationIndex = appState.savedViews.length - 1;
  updatePresentationChrome();
  if (document.getElementById('saved-views-list')) renderSavedViewsList();
  showToast(`Vista guardada: ${view.name}`);
  autoSaveToStorage();
}

const viewsModal = document.getElementById('views-modal');
function openViewsModal() {
  if (!viewsModal) return;
  releasePresentationIdle();
  renderSavedViewsList();
  viewsModal.classList.remove('hidden');
  viewsModal.classList.add('flex');
}
export function closeViewsModal() {
  if (!viewsModal) return;
  viewsModal.classList.add('hidden');
  viewsModal.classList.remove('flex');
  if (appState.presentationActive) armPresentationIdle();
}

function renderSavedViewsList() {
  const list = document.getElementById('saved-views-list');
  if (!list) return;
  if (appState.savedViews.length === 0) {
    list.innerHTML = '<div class="text-xs text-slate-400 py-3 text-center">No hay vistas guardadas todavía. Ajustá el zoom y guardá tu primera vista.</div>';
    return;
  }
  const total = appState.savedViews.length;
  const activeId = appState.savedViews[appState.presentationIndex]?.id;
  list.innerHTML = appState.savedViews.map((v, i) => {
    const isActive = v.id === activeId;
    return `
    <div class="flex items-center justify-between gap-2 p-2 rounded-xl border text-xs ${isActive
        ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30'
        : 'border-slate-200 dark:border-slate-800'}">
      <div class="flex items-center gap-2 min-w-0">
        <span class="font-bold text-slate-400">${i + 1}.</span>
        <span class="font-semibold text-slate-700 dark:text-slate-200 truncate">${escapeHtml(v.name)}</span>
      </div>
      <div class="flex items-center gap-0.5 shrink-0">
        <button data-move-view="${v.id}" data-move-dir="-1" title="Subir" class="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent" ${i === 0 ? 'disabled' : ''}><i data-lucide="chevron-up" class="w-3.5 h-3.5"></i></button>
        <button data-move-view="${v.id}" data-move-dir="1" title="Bajar" class="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent" ${i === total - 1 ? 'disabled' : ''}><i data-lucide="chevron-down" class="w-3.5 h-3.5"></i></button>
        <button data-rename-view="${v.id}" title="Renombrar" class="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
        <button data-apply-view="${v.id}" class="px-2 py-1 ml-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 font-semibold text-[11px]">Ver</button>
        <button data-del-view="${v.id}" title="Eliminar" class="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
      </div>
    </div>
  `;
  }).join('');
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

/* ------------------------------------------------------------------ */
/* 5. Search & Rename Modal                                           */
/* ------------------------------------------------------------------ */
const searchModal = document.getElementById('search-modal');

export function openSearchModal() {
  if (!searchModal) return;
  searchModal.classList.remove('hidden');
  searchModal.classList.add('flex');
  renderSearchResults('');
  const inp = document.getElementById('inp-search-filter');
  if (inp) inp.focus();
}
export function closeSearchModal() {
  if (!searchModal) return;
  searchModal.classList.add('hidden');
  searchModal.classList.remove('flex');
}

export function renderSearchResults(filter) {
  const list = document.getElementById('search-results-list');
  if (!list) return;
  const filtered = appState.states.filter(s => (s.name || '').toLowerCase().includes(filter) || String(s.output || '').toLowerCase().includes(filter));
  if (filtered.length === 0) {
    list.innerHTML = '<div class="text-xs text-slate-400 py-4 text-center">No se encontraron estados coincidentes</div>';
    return;
  }
  list.innerHTML = filtered.map(s => `
    <div data-st-id="${s.id}" class="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
      <input type="text" class="st-name-edit w-24 px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-800 dark:text-slate-100" value="${escapeHtml(s.name)}" />
      <input type="text" class="st-out-edit w-16 px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100" value="${escapeHtml(s.output)}" />
      <button data-act="focus-state" class="px-2.5 py-1 text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 rounded-lg ml-auto">Centrar</button>
    </div>
  `).join('');
}

/* ------------------------------------------------------------------ */
/* 6. Moore Table Modal & Exports                                     */
/* ------------------------------------------------------------------ */
const tableModal = document.getElementById('table-modal');

export function openTableModal() {
  if (!tableModal) return;
  tableModal.classList.remove('hidden');
  tableModal.classList.add('flex');
  renderMooreTable();
}
export function closeTableModal() {
  if (!tableModal) return;
  tableModal.classList.add('hidden');
  tableModal.classList.remove('flex');
}

/**
 * Σ handling for tables: the declared alphabet wins, legacy projects derive it
 * from the labels. Both paths come from the shared MooreCore parser.
 */
function alphabetSymbols() {
  const api = core;
  if (typeof api.alphabetOf === 'function') {
    return api.alphabetOf({ alphabet: appState.alphabet, transitions: appState.transitions });
  }
  return [];
}

function transitionSymbols(transition) {
  const api = core;
  if (typeof api.expandSymbols === 'function') return api.expandSymbols(transition && transition.label);
  return String((transition && transition.label) || '')
    .split(/[,/]/)
    .map(part => part.trim())
    .filter(Boolean);
}

export function renderMooreTable() {
  const content = document.getElementById('table-modal-content');
  if (!content) return;
  if (appState.states.length === 0) {
    content.innerHTML = '<div class="text-xs text-slate-400 py-6 text-center">El diagrama no tiene estados para tabular</div>';
    return;
  }
  const inputs = alphabetSymbols();
  if (inputs.length === 0) inputs.push('0', '1');

  let html = `<table class="w-full text-xs border-collapse border border-slate-200 dark:border-slate-800">
    <thead class="bg-slate-50 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200">
      <tr>
        <th class="p-2 border border-slate-200 dark:border-slate-700">Estado Actual (q)</th>
        <th class="p-2 border border-slate-200 dark:border-slate-700">Salida Moore (λ)</th>
        ${inputs.map(inp => `<th class="p-2 border border-slate-200 dark:border-slate-700">Próx. Estado (X=${escapeHtml(inp)})</th>`).join('')}
      </tr>
    </thead>
    <tbody>`;

  appState.states.forEach(s => {
    html += `<tr class="hover:bg-slate-50/50">
      <td class="p-2 border border-slate-200 dark:border-slate-700 font-mono font-bold">${escapeHtml(s.name)}</td>
      <td class="p-2 border border-slate-200 dark:border-slate-700 font-mono text-center">${escapeHtml(s.output)}</td>
      ${inputs.map(inp => {
        const matchTrans = appState.transitions.filter(t => {
          if (t.from !== s.id) return false;
          return transitionSymbols(t).includes(inp);
        });
        const targetNames = matchTrans.map(t => stateMap.get(t.to)?.name || '?').join(', ') || '—';
        return `<td class="p-2 border border-slate-200 dark:border-slate-700 font-mono text-center">${escapeHtml(targetNames)}</td>`;
      }).join('')}
    </tr>`;
  });
  html += '</tbody></table>';
  content.innerHTML = html;
}

/* ------------------------------------------------------------------ */
/* 7. Drafts & Project Modal                                          */
/* ------------------------------------------------------------------ */
const projectModal = document.getElementById('project-modal');
const draftList = document.getElementById('draft-list');

export function openDraft(id, fit) {
  if (id !== drafts.currentId) flushDraft();
  const d = drafts.items[id];
  if (!d) return;
  drafts.currentId = id;
  const norm = normalizeProjectData(d.states, d.transitions, d.annotations, d.savedViews, d.alphabet);
  appState.states = norm.states;
  appState.transitions = norm.transitions;
  appState.annotations = norm.annotations;
  appState.savedViews = norm.savedViews;
  appState.alphabet = norm.alphabet;
  appState.view = d.view || { x: 0, y: 0, scale: 1 };
  rebuildStateMap();
  geometryCache.clear();
  historyStack.steps = [];
  historyStack.currentIndex = -1;
  const nameEl = document.getElementById('draft-name');
  if (nameEl) nameEl.textContent = d.name;
  clearSelection();
  pushHistoryStep('Abrir borrador');
  scheduleRender();
  if (typeof renderAlphabetUI === 'function') renderAlphabetUI();
  if (fit) fitDiagramToScreen();
  persistDrafts();
}

export function createDraft(name, states, transitions, annotations, savedViews, alphabet) {
  flushDraft();
  const id = uid('dr');
  const norm = normalizeProjectData(states, transitions, annotations, savedViews, alphabet);
  drafts.items[id] = {
    id,
    name: name || `Borrador ${Object.keys(drafts.items).length + 1}`,
    updated: Date.now(),
    states: norm.states,
    transitions: norm.transitions,
    annotations: norm.annotations,
    savedViews: norm.savedViews,
    alphabet: norm.alphabet,
    view: { x: 0, y: 0, scale: 1 }
  };
  openDraft(id, true);
}

function deleteDraft(id) {
  deleteDraftFromIDB(id);
  delete drafts.items[id];
  if (id === drafts.currentId) {
    const next = latestDraftId();
    if (next) openDraft(next, false);
    else createDraft('Diagrama nuevo', [], [], [], []);
  }
  persistDrafts();
  renderProjectModal();
}

export function renderProjectModal() {
  if (!draftList) return;
  const ids = Object.keys(drafts.items).sort((a, b) => (drafts.items[b].updated || 0) - (drafts.items[a].updated || 0));
  draftList.innerHTML = ids.map(id => {
    const d = drafts.items[id], cur = id === drafts.currentId;
    const when = new Date(d.updated || Date.now()).toLocaleString('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    return `<div data-id="${id}" class="flex items-center gap-2 p-2 rounded-xl border ${cur ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40' : 'border-slate-200 dark:border-slate-800'}">
      <input type="text" class="dr-name flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none" value="${escapeHtml(d.name)}" />
      <span class="text-[11px] text-slate-400 whitespace-nowrap">${when}</span>
      ${cur ? '<span class="px-2 py-1 text-[11px] font-bold text-indigo-600">Actual</span>' : '<button data-act="open" class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-600 text-white">Abrir</button>'}
      <button data-act="del" class="p-1 text-rose-600 hover:bg-rose-50 rounded-lg"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
    </div>`;
  }).join('');
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function openProject() { flushDraft(); renderProjectModal(); if (projectModal) { projectModal.classList.remove('hidden'); projectModal.classList.add('flex'); } }
export function closeProject() { if (projectModal) { projectModal.classList.add('hidden'); projectModal.classList.remove('flex'); } }

let confirmCallback = null;
export function openConfirmModal(title, msg, onOk) {
  const elTitle = document.getElementById('confirm-title');
  const elMsg = document.getElementById('confirm-msg');
  if (elTitle) elTitle.textContent = title;
  if (elMsg) elMsg.textContent = msg;
  confirmCallback = onOk;
  const m = document.getElementById('confirm-modal');
  if (m) {
    m.classList.remove('hidden');
    m.classList.add('flex');
  }
}
export function closeConfirmModal() {
  const m = document.getElementById('confirm-modal');
  if (m) {
    m.classList.add('hidden');
    m.classList.remove('flex');
  }
  confirmCallback = null;
  if (appState.presentationActive) armPresentationIdle();
}

/* ------------------------------------------------------------------ */
/* 8. Event Listener Registrations                                    */
/* ------------------------------------------------------------------ */
export function initModalsUI() {
  const btnOpenSearch = document.getElementById('btn-open-search');
  if (btnOpenSearch) btnOpenSearch.addEventListener('click', openSearchModal);

  const btnCloseSearch = document.getElementById('search-modal-close');
  if (btnCloseSearch) btnCloseSearch.addEventListener('click', closeSearchModal);

  const inpSearchFilter = document.getElementById('inp-search-filter');
  if (inpSearchFilter) {
    inpSearchFilter.addEventListener('input', e => {
      renderSearchResults(e.target.value.trim().toLowerCase());
    });
  }

  const searchResultsList = document.getElementById('search-results-list');
  if (searchResultsList) {
    searchResultsList.addEventListener('click', e => {
      const btn = e.target.closest('[data-act="focus-state"]');
      if (btn) {
        const id = btn.closest('[data-st-id]').dataset.stId;
        const st = stateMap.get(id);
        if (st) {
          appState.view.x = window.innerWidth / 2 - st.x * appState.view.scale;
          appState.view.y = window.innerHeight / 2 - st.y * appState.view.scale;
          updateViewportTransform();
          selectState(st.id);
          closeSearchModal();
        }
      }
    });

    searchResultsList.addEventListener('change', e => {
      const id = e.target.closest('[data-st-id]').dataset.stId;
      const st = stateMap.get(id);
      if (!st) return;
      if (e.target.classList.contains('st-name-edit')) st.name = e.target.value.trim();
      if (e.target.classList.contains('st-out-edit')) st.output = e.target.value.trim();
      pushHistoryStep('Editar estado desde búsqueda');
      scheduleRender();
    });
  }

  const btnOpenTable = document.getElementById('btn-open-table');
  if (btnOpenTable) btnOpenTable.addEventListener('click', openTableModal);

  const btnCloseTable = document.getElementById('table-modal-close');
  if (btnCloseTable) btnCloseTable.addEventListener('click', closeTableModal);

  const btnProject = document.getElementById('btn-project');
  if (btnProject) btnProject.addEventListener('click', openProject);

  const btnCloseProject = document.getElementById('project-close');
  if (btnCloseProject) btnCloseProject.addEventListener('click', closeProject);

  if (draftList) {
    draftList.addEventListener('click', e => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const id = btn.closest('[data-id]').dataset.id;
      if (btn.dataset.act === 'open') { openDraft(id, false); closeProject(); }
      else openConfirmModal('¿Eliminar este borrador?', 'Se borrará permanentemente de este navegador.', () => deleteDraft(id));
    });
  }

  const btnNewBlank = document.getElementById('btn-new-blank');
  if (btnNewBlank) {
    btnNewBlank.addEventListener('click', () => {
      createDraft('Diagrama en blanco', [], [], [], []);
      closeProject();
      showToast('Nuevo diagrama en blanco listo');
    });
  }

  const btnNewSample = document.getElementById('btn-new-sample');
  if (btnNewSample) {
    btnNewSample.addEventListener('click', () => {
      loadSampleMooreMachine();
      closeProject();
      showToast('Ejemplo de Moore cargado');
    });
  }

  const btnConfirmCancel = document.getElementById('confirm-cancel');
  if (btnConfirmCancel) btnConfirmCancel.addEventListener('click', closeConfirmModal);

  const btnConfirmOk = document.getElementById('confirm-ok');
  if (btnConfirmOk) {
    btnConfirmOk.addEventListener('click', () => {
      if (confirmCallback) confirmCallback();
      closeConfirmModal();
    });
  }

  const btnPresMode = document.getElementById('btn-presentation-mode');
  if (btnPresMode) {
    btnPresMode.addEventListener('click', () => {
      if (appState.savedViews.length === 0) {
        openViewsModal();
      } else {
        openPresentationMode();
      }
    });
  }

  const btnPresExit = document.getElementById('btn-pres-exit');
  if (btnPresExit) btnPresExit.addEventListener('click', exitPresentationMode);

  const btnPresNext = document.getElementById('btn-pres-next');
  if (btnPresNext) {
    btnPresNext.addEventListener('click', () => {
      goToPresentationIndex(appState.presentationIndex + 1);
    });
  }

  const btnPresPrev = document.getElementById('btn-pres-prev');
  if (btnPresPrev) {
    btnPresPrev.addEventListener('click', () => {
      goToPresentationIndex(appState.presentationIndex - 1);
    });
  }

  const btnPresDelete = document.getElementById('btn-pres-delete');
  if (btnPresDelete) {
    btnPresDelete.addEventListener('click', () => {
      const view = currentPresentationView();
      if (view) deleteSavedView(view.id);
    });
  }

  const btnPresManage = document.getElementById('btn-pres-manage');
  if (btnPresManage) btnPresManage.addEventListener('click', openViewsModal);

  const btnPresFullscreen = document.getElementById('btn-pres-fullscreen');
  if (btnPresFullscreen) btnPresFullscreen.addEventListener('click', togglePresentationFullscreen);

  document.addEventListener('fullscreenchange', () => {
    updateFullscreenButton();
    if (appState.presentationActive) armPresentationIdle();
  });

  const presViewsSelect = document.getElementById('pres-views-select');
  if (presViewsSelect) {
    presViewsSelect.addEventListener('change', (e) => {
      const id = e.target.value;
      const idx = appState.savedViews.findIndex(v => v.id === id);
      if (idx !== -1) goToPresentationIndex(idx);
    });
  }

  const btnPresSaveView = document.getElementById('btn-pres-save-view');
  if (btnPresSaveView) {
    btnPresSaveView.addEventListener('click', () => {
      const name = prompt('Nombre para esta vista de cámara:');
      if (name && name.trim()) saveCurrentView(name.trim());
    });
  }

  const btnPresFit = document.getElementById('btn-pres-fit');
  if (btnPresFit) {
    btnPresFit.addEventListener('click', () => {
      fitDiagramToScreen();
      armPresentationIdle();
    });
  }

  // Keep the controller visible while the pointer is over it, and auto-hide it
  // again after a short idle period so it does not cover the diagram.
  const presentationBar = document.getElementById('presentation-bar');
  if (presentationBar) {
    presentationBar.addEventListener('pointerenter', releasePresentationIdle);
    presentationBar.addEventListener('pointerleave', armPresentationIdle);
    presentationBar.addEventListener('focusin', releasePresentationIdle);
  }
  document.addEventListener('pointermove', () => {
    if (appState.presentationActive) armPresentationIdle();
  }, { passive: true });
  document.addEventListener('pointerdown', () => {
    if (appState.presentationActive) armPresentationIdle();
  }, { passive: true });
  document.addEventListener('keydown', () => {
    if (appState.presentationActive) armPresentationIdle();
  });

  const btnViewsClose = document.getElementById('views-modal-close');
  if (btnViewsClose) btnViewsClose.addEventListener('click', closeViewsModal);

  const btnSaveCurrentView = document.getElementById('btn-save-current-view');
  if (btnSaveCurrentView) {
    btnSaveCurrentView.addEventListener('click', () => {
      const inp = document.getElementById('inp-new-view-name');
      if (inp) {
        saveCurrentView(inp.value.trim());
        inp.value = '';
      }
      renderSavedViewsList();
    });
  }

  const btnLaunchPres = document.getElementById('btn-launch-presentation');
  if (btnLaunchPres) {
    btnLaunchPres.addEventListener('click', () => {
      closeViewsModal();
      openPresentationMode();
    });
  }

  const savedViewsList = document.getElementById('saved-views-list');
  if (savedViewsList) {
    savedViewsList.addEventListener('click', (e) => {
      const applyBtn = e.target.closest('[data-apply-view]');
      if (applyBtn) {
        const id = applyBtn.dataset.applyView;
        const idx = appState.savedViews.findIndex(item => item.id === id);
        if (idx !== -1) goToPresentationIndex(idx);
        return;
      }
      const delBtn = e.target.closest('[data-del-view]');
      if (delBtn) {
        deleteSavedView(delBtn.dataset.delView);
        return;
      }
      const renameBtn = e.target.closest('[data-rename-view]');
      if (renameBtn) {
        renameSavedView(renameBtn.dataset.renameView);
        return;
      }
      const moveBtn = e.target.closest('[data-move-view]');
      if (moveBtn) {
        moveSavedView(moveBtn.dataset.moveView, Number(moveBtn.dataset.moveDir) || 0);
      }
    });
  }

  const btnBatchRenumber = document.getElementById('btn-batch-renumber');
  if (btnBatchRenumber) {
    btnBatchRenumber.addEventListener('click', () => {
      if (!appState.states.length) return;
      const prefix = document.getElementById('batch-prefix')?.value.trim() || 'q';
      const startIdx = Number(document.getElementById('batch-start')?.value) || 0;
      const order = document.getElementById('batch-order')?.value;

      const list = [...appState.states];
      if (order === 'pos') {
        list.sort((a, b) => (Math.abs(a.x - b.x) > 40 ? a.x - b.x : a.y - b.y));
      }
      list.forEach((s, idx) => {
        s.name = `${prefix}${startIdx + idx}`;
      });
      pushHistoryStep('Renumerar estados');
      scheduleRender();
      renderSearchResults('');
      showToast('Estados renumerados correctamente');
    });
  }

  document.querySelectorAll('[data-tbl-exp]').forEach(btn => {
    btn.addEventListener('click', () => {
      const fmt = btn.dataset.tblExp;
      if (!appState.states.length) {
        showToast('No hay estados para exportar');
        return;
      }

      const alphabet = alphabetSymbols();
      if (!alphabet.length) alphabet.push('0', '1');

      const rows = appState.states.map(s => {
        const nextCols = alphabet.map(inp => {
          const tr = appState.transitions.find(t => {
            if (t.from !== s.id) return false;
            return transitionSymbols(t).includes(inp);
          });
          if (!tr) return '-';
          const target = appState.states.find(st => st.id === tr.to);
          return target ? target.name : '-';
        });
        const prefix = s.isInitial ? '→ ' : '';
        const suffix = s.isFinal ? ' *' : '';
        return {
          name: s.name,
          displayName: prefix + s.name + suffix,
          output: s.output !== undefined && s.output !== null && s.output !== '' ? s.output : '-',
          next: nextCols
        };
      });

      if (fmt === 'csv') {
        const headers = ['Estado Actual', ...alphabet.map(s => `Entrada ${s}`), 'Salida (Moore)'];
        const csvLines = [
          headers.map(h => `"${String(h).replace(/"/g, '""')}"`).join(','),
          ...rows.map(r => [r.displayName, ...r.next, r.output].map(c => `"${String(c).replace(/"/g, '""')}"`).join(','))
        ];
        const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `tabla_moore_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('Tabla exportada como CSV (Excel)');
      } else if (fmt === 'md') {
        const headers = ['Estado (Q)', ...alphabet.map(s => `δ(q, ${s})`), 'Salida (λ)'];
        const sep = headers.map(() => '---');
        const lines = [
          `| ${headers.join(' | ')} |`,
          `| ${sep.join(' | ')} |`,
          ...rows.map(r => `| ${[r.displayName, ...r.next, r.output].join(' | ')} |`)
        ];
        navigator.clipboard?.writeText(lines.join('\n')).then(
          () => showToast('Tabla Markdown copiada al portapapeles'),
          () => showToast('No se pudo copiar al portapapeles')
        );
      } else if (fmt === 'latex') {
        const BS = '\\';
        const cols = 'l' + 'c'.repeat(alphabet.length) + 'c';
        const headers = ['Estado $Q$', ...alphabet.map(s => `$${BS}delta(q, ${s})$`), `Salida $${BS}lambda$`];
        const body = rows.map(r => {
          const stClean = r.displayName.replace('→', `$${BS}rightarrow$`).replace(/\*/g, `$^*$`);
          return stClean + ' & ' + [...r.next, r.output].join(' & ') + ` ${BS}${BS}`;
        }).join('\n  ');
        const tex = [`${BS}begin{tabular}{|${cols.split('').join('|')}|}`, `${BS}hline`, headers.join(' & ') + ` ${BS}${BS}`, `${BS}hline`, body, `${BS}hline`, `${BS}end{tabular}`].join('\n  ');
        navigator.clipboard?.writeText(tex).then(
          () => showToast('Código LaTeX copiado al portapapeles'),
          () => showToast('No se pudo copiar al portapapeles')
        );
      } else if (fmt === 'png') {
        const cols = ['Estado (Q)', ...alphabet.map(s => `Entrada ${s}`), 'Salida (λ)'];
        const colW = 130, rowH = 42, pad = 24;
        const width = cols.length * colW + pad * 2;
        const height = (rows.length + 1) * rowH + pad * 2;
        const cvs = document.createElement('canvas');
        cvs.width = width * 2; cvs.height = height * 2;
        const ctx = cvs.getContext('2d');
        ctx.scale(2, 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(pad, pad, width - pad * 2, rowH);
        ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 1;
        ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
        ctx.font = 'bold 12px Inter, sans-serif'; ctx.fillStyle = '#0F172A'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        cols.forEach((col, idx) => {
          ctx.fillText(col, pad + idx * colW + colW / 2, pad + rowH / 2);
        });
        rows.forEach((r, rIdx) => {
          const y = pad + (rIdx + 1) * rowH;
          ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(width - pad, y); ctx.stroke();
          const cells = [r.displayName, ...r.next, r.output];
          cells.forEach((val, cIdx) => {
            ctx.font = cIdx === 0 ? 'bold 12px "JetBrains Mono", monospace' : '12px "JetBrains Mono", monospace';
            ctx.fillStyle = '#334155';
            ctx.fillText(val, pad + cIdx * colW + colW / 2, y + rowH / 2);
          });
        });
        const a = document.createElement('a');
        a.download = `tabla_moore_${new Date().toISOString().slice(0, 10)}.png`;
        a.href = cvs.toDataURL('image/png');
        a.click();
        showToast('Tabla exportada como Imagen PNG');
      }
    });
  });

  const btnAnnMenu = document.getElementById('btn-annotation-menu');
  const annDropdown = document.getElementById('annotation-dropdown');
  if (btnAnnMenu && annDropdown) {
    btnAnnMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      annDropdown.classList.toggle('hidden');
    });
    const closeAnnotationDropdown = () => annDropdown.classList.add('hidden');
    annDropdown.querySelectorAll('[data-add-ann]').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.addAnn;
        closeAnnotationDropdown();
        const center = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
        insertAnnotationAt(type, snapValue(center.x), snapValue(center.y));
      });
    });
    document.addEventListener('click', (e) => {
      if (!btnAnnMenu.contains(e.target) && !annDropdown.contains(e.target)) closeAnnotationDropdown();
    });
  }
}
