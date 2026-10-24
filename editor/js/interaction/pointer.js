/*
 * MooreStudio - Multi-Touch, Mouse & Pointer Interaction Engine (Atomic & RAF)
 */
import {
  computeTransitionGeometry,
  geometryCache,
  getCollapsedGroupPillBounds,
  getGroupMemberStates,
  isPointInsideBox,
  screenToWorld,
  snapValue,
  svg,
  tempConnectionLayer
} from '../diagram/geometry.js';
import { computeSmartGuides, renderSmartGuides, setActiveGuides } from '../diagram/guides.js';
import { scheduleRender, updateViewportTransform } from '../diagram/renderer.js';
import {
  abortHistoryTransaction,
  beginHistoryTransaction,
  commitHistoryTransaction,
  pushHistoryStep
} from '../state/history.js';
import { appState, stateMap } from '../state/model.js';
import { applyEyedropperHex, closeColorPicker, stopCanvasEyedropper } from '../ui/color-picker.js';
import {
  clearSelection,
  selectAnnotation,
  selectState,
  selectTransition,
  toggleAnnotation,
  toggleState,
  toggleTransition
} from '../ui/inspector.js';
import {
  createNewStateAt,
  handleConnectStateTap,
  openAnnotationInlineEditor,
  openGroupTitleInlineEditor,
  openLabelEditor,
  toggleGroupFold
} from '../ui/modals.js';
import { closeContextMenu, openContextMenu } from './context-menu.js';

const DRAG_THRESHOLD_PX = 5;
const DRAG_THRESHOLD_ACTIONS = new Set([
  'move-state',
  'move-ann',
  'resize-state',
  'resize-ann',
  'resize-label',
  'label-drag',
  'curve-handle',
  'marquee'
]);

export function isTabletDevice() {
  if (appState.tabletModeOverride !== undefined) return appState.tabletModeOverride;
  const hasTouch = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || 'ontouchstart' in window;
  if (!hasTouch) return false;
  const ua = typeof navigator !== 'undefined' && navigator.userAgent ? navigator.userAgent : '';
  const isIPad =
    /iPad/i.test(ua) ||
    (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroidTablet = /Android/i.test(ua) && !/Mobile/i.test(ua);
  const isTabletUA = /Tablet|Silk|PlayBook/i.test(ua);
  const minDim = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight);
  const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return isIPad || isAndroidTablet || isTabletUA || (hasTouch && isCoarse && minDim >= 600);
}

export function syncTabletModeUI() {
  const btn = document.getElementById('btn-tablet-mode');
  const sep = document.getElementById('sep-tablet-mode');
  const hasTouch = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || 'ontouchstart' in window;
  if (!btn) return;
  if (hasTouch || appState.tabletModeOverride !== undefined || appState.tabletMode) {
    btn.classList.remove('hidden');
    if (sep) sep.classList.remove('hidden');
  }
  btn.classList.toggle('bg-indigo-50', !!appState.tabletMode);
  btn.classList.toggle('dark:bg-indigo-950/50', !!appState.tabletMode);
  btn.classList.toggle('text-indigo-600', !!appState.tabletMode);
  btn.classList.toggle('dark:text-indigo-400', !!appState.tabletMode);
  btn.title = appState.tabletMode
    ? 'Modo Tablet ACTIVO: con dedos solo desplazás el lienzo, el lápiz usa las herramientas'
    : 'Modo Tablet INACTIVO: clic para activar';
}

const activePointers = new Map();
const gestureState = {
  isPinching: false,
  initialPinchDist: 0,
  initialScale: 1,
  initialMidWorld: { x: 0, y: 0 },
  dragAction: null,
  dragTargetId: null,
  dragOffsetX: 0,
  dragOffsetY: 0,
  startClientX: 0,
  startClientY: 0,
  hasMoved: false,
  rightClickStart: null,
  group: null,
  anchor: null,
  pendingSingle: null,
  pendingSingleTrans: null,
  pendingSingleAnn: null,
  marquee: null,
  lastTap: { id: null, t: 0 },
  lastTitleTap: { id: null, t: 0 }
};

function getTwoPointerMetrics() {
  const pts = Array.from(activePointers.values());
  const p1 = pts[0],
    p2 = pts[1];
  const dist = Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY);
  const midX = (p1.clientX + p2.clientX) / 2;
  const midY = (p1.clientY + p2.clientY) / 2;
  return { dist, midX, midY };
}

function dragThresholdPassed(e) {
  return Math.hypot(e.clientX - gestureState.startClientX, e.clientY - gestureState.startClientY) >= DRAG_THRESHOLD_PX;
}

function onPointerDown(e) {
  if (typeof closeContextMenu === 'function') closeContextMenu();
  const exportDropdown = document.getElementById('export-dropdown');
  if (exportDropdown) exportDropdown.classList.add('hidden');
  const annDropdown = document.getElementById('annotation-dropdown');
  if (annDropdown) annDropdown.classList.add('hidden');
  if (typeof closeColorPicker === 'function') closeColorPicker();

  if (e.pointerType === 'touch') e.preventDefault();
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) ae.blur();

  if (appState.tabletMode && e.pointerType === 'touch') {
    if (svg) svg.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    if (activePointers.size === 2) {
      gestureState.isPinching = true;
      gestureState.dragAction = null;
      const { dist, midX, midY } = getTwoPointerMetrics();
      gestureState.initialPinchDist = Math.max(20, dist);
      gestureState.initialScale = appState.view.scale;
      gestureState.initialMidWorld = screenToWorld(midX, midY);
      return;
    }

    if (activePointers.size > 2) return;

    gestureState.startClientX = e.clientX;
    gestureState.startClientY = e.clientY;
    gestureState.hasMoved = false;
    gestureState.group = null;
    gestureState.pendingSingle = null;
    gestureState.pendingSingleTrans = null;
    gestureState.pendingSingleAnn = null;
    gestureState.marquee = null;
    gestureState.dragAction = 'pan';
    gestureState.dragOffsetX = e.clientX - appState.view.x;
    gestureState.dragOffsetY = e.clientY - appState.view.y;
    return;
  }

  const worldPt = screenToWorld(e.clientX, e.clientY);
  const targetEl = e.target;
  const handleType = targetEl.dataset?.handleType;
  const annAction = targetEl.dataset?.annAction;
  const stateId = targetEl.dataset?.stateId || targetEl.closest('[data-state-id]')?.dataset?.stateId;
  const transId = targetEl.dataset?.transId || targetEl.closest('[data-trans-id]')?.dataset?.transId;
  const annId = targetEl.dataset?.annId || targetEl.closest('[data-ann-id]')?.dataset?.annId;

  if (annAction === 'toggle-fold' && annId) {
    e.stopPropagation();
    if (typeof toggleGroupFold === 'function') toggleGroupFold(annId);
    return;
  }

  if (annAction === 'edit-title' && annId) {
    const now = Date.now();
    const prev = gestureState.lastTitleTap || { id: null, t: 0 };
    const dbl = prev.id === annId && now - prev.t < 400;
    gestureState.lastTitleTap = { id: annId, t: now };
    if (dbl) {
      e.preventDefault();
      e.stopPropagation();
      gestureState.lastTitleTap = { id: null, t: 0 };
      setTimeout(() => {
        if (typeof openGroupTitleInlineEditor === 'function') openGroupTitleInlineEditor(annId);
      }, 30);
      return;
    }
  }

  if (appState.eyedropperActive) {
    if (stateId) {
      const st = stateMap.get(stateId);
      if (st && typeof applyEyedropperHex === 'function') applyEyedropperHex(st.fill || '#FFFFFF');
    } else if (transId) {
      const tr = appState.transitions.find(t => t.id === transId);
      if (tr && typeof applyEyedropperHex === 'function') applyEyedropperHex(tr.color || '#1E293B');
    } else if (annId) {
      const an = appState.annotations.find(a => a.id === annId);
      if (an && typeof applyEyedropperHex === 'function') applyEyedropperHex(an.stroke || '#6366F1');
    }
    if (typeof stopCanvasEyedropper === 'function') stopCanvasEyedropper();
    return;
  }

  if (e.button === 2) {
    if (svg) svg.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    gestureState.dragAction = 'right-pan';
    gestureState.dragOffsetX = e.clientX - appState.view.x;
    gestureState.dragOffsetY = e.clientY - appState.view.y;
    gestureState.hasMoved = false;
    gestureState.rightClickStart = {
      clientX: e.clientX,
      clientY: e.clientY,
      worldX: worldPt.x,
      worldY: worldPt.y,
      stateId,
      transId,
      annId
    };
    return;
  }

  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;

  if (svg) svg.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

  if (activePointers.size === 2) {
    gestureState.isPinching = true;
    gestureState.dragAction = null;
    const { dist, midX, midY } = getTwoPointerMetrics();
    gestureState.initialPinchDist = Math.max(20, dist);
    gestureState.initialScale = appState.view.scale;
    gestureState.initialMidWorld = screenToWorld(midX, midY);
    return;
  }

  if (activePointers.size > 2) return;

  gestureState.startClientX = e.clientX;
  gestureState.startClientY = e.clientY;
  gestureState.hasMoved = false;
  gestureState.group = null;
  gestureState.pendingSingle = null;
  gestureState.pendingSingleTrans = null;
  gestureState.pendingSingleAnn = null;
  gestureState.marquee = null;

  if (e.button === 1 || appState.mode === 'pan') {
    gestureState.dragAction = 'pan';
    gestureState.dragOffsetX = e.clientX - appState.view.x;
    gestureState.dragOffsetY = e.clientY - appState.view.y;
    return;
  }

  if (handleType === 'curve') {
    beginHistoryTransaction('Curvar flecha');
    gestureState.dragAction = 'curve-handle';
    gestureState.dragTargetId = targetEl.dataset.transId;
    return;
  }
  if (handleType === 'resize-label') {
    beginHistoryTransaction('Redimensionar etiqueta');
    gestureState.dragAction = 'resize-label';
    gestureState.dragTargetId = targetEl.dataset.transId;
    return;
  }
  if (handleType === 'resize-state') {
    beginHistoryTransaction('Redimensionar estado');
    gestureState.dragAction = 'resize-state';
    gestureState.dragTargetId = targetEl.dataset.stateId;
    return;
  }
  if (handleType === 'resize-ann') {
    beginHistoryTransaction('Redimensionar anotación');
    gestureState.dragAction = 'resize-ann';
    gestureState.dragTargetId = targetEl.dataset.annId;
    return;
  }

  if (appState.mode === 'add-state') {
    if (stateId) {
      selectState(stateId);
      const st = stateMap.get(stateId);
      beginHistoryTransaction(`Mover ${st.name}`);
      gestureState.dragAction = 'move-state';
      gestureState.dragTargetId = stateId;
      gestureState.dragOffsetX = worldPt.x - st.x;
      gestureState.dragOffsetY = worldPt.y - st.y;
      return;
    }
    const newState = createNewStateAt(snapValue(worldPt.x), snapValue(worldPt.y));
    selectState(newState.id);
    pushHistoryStep(`Crear estado ${newState.name}`);
    beginHistoryTransaction(`Mover ${newState.name}`);
    gestureState.dragAction = 'move-state';
    gestureState.dragTargetId = newState.id;
    gestureState.dragOffsetX = 0;
    gestureState.dragOffsetY = 0;
    scheduleRender();
    return;
  }

  if (appState.mode === 'connect') {
    if (stateId) {
      handleConnectStateTap(stateId);
    } else if (transId) {
      selectTransition(transId);
    } else {
      appState.connectOriginId = null;
      if (tempConnectionLayer) tempConnectionLayer.innerHTML = '';
      scheduleRender();
    }
    return;
  }

  const additive = e.shiftKey || e.ctrlKey || e.metaKey || appState.multi;

  if (stateId) {
    if (additive) {
      toggleState(stateId);
      if (!appState.selIds.has(stateId)) return;
    } else if (!appState.selIds.has(stateId)) {
      selectState(stateId);
    } else if (appState.selIds.size > 1) {
      gestureState.pendingSingle = stateId;
    }
    const st = stateMap.get(stateId);
    beginHistoryTransaction(`Mover ${st.name}`);
    gestureState.dragAction = 'move-state';
    gestureState.dragTargetId = stateId;
    gestureState.dragOffsetX = worldPt.x - st.x;
    gestureState.dragOffsetY = worldPt.y - st.y;
    gestureState.group = appState.states.filter(s => appState.selIds.has(s.id)).map(s => ({ s, x: s.x, y: s.y }));
    gestureState.anchor = { x: st.x, y: st.y };
  } else if (transId) {
    const now = Date.now();
    const dbl = gestureState.lastTap.id === transId && now - gestureState.lastTap.t < 350;
    gestureState.lastTap = { id: transId, t: now };

    if (additive) {
      toggleTransition(transId);
      return;
    } else if (!appState.selTransIds.has(transId)) {
      selectTransition(transId);
    } else if (appState.selTransIds.size > 1) {
      gestureState.pendingSingleTrans = transId;
    }

    if (dbl) {
      setTimeout(() => {
        if (typeof openLabelEditor === 'function') openLabelEditor(transId);
      }, 30);
      return;
    }
    const tr = appState.transitions.find(t => t.id === transId);
    if (targetEl.dataset?.label && tr) {
      beginHistoryTransaction('Mover etiqueta');
      gestureState.dragAction = 'label-drag';
      gestureState.dragTargetId = transId;
      gestureState.dragOffsetX = worldPt.x - (tr.labelDx || 0);
      gestureState.dragOffsetY = worldPt.y - (tr.labelDy || 0);
    } else {
      beginHistoryTransaction('Curvar flecha');
      gestureState.dragAction = 'curve-handle';
      gestureState.dragTargetId = transId;
    }
  } else if (annId) {
    const ann = appState.annotations.find(a => a.id === annId);
    if (additive) {
      toggleAnnotation(annId);
      if (!appState.selAnnIds.has(annId)) return;
    } else if (!appState.selAnnIds.has(annId)) {
      selectAnnotation(annId);
    } else if (appState.selAnnIds.size > 1) {
      gestureState.pendingSingleAnn = annId;
    }

    const now = Date.now();
    const dbl = gestureState.lastTap.id === annId && now - gestureState.lastTap.t < 350;
    gestureState.lastTap = { id: annId, t: now };

    if (dbl && ann && (ann.type === 'sticky' || ann.type === 'text')) {
      setTimeout(() => {
        if (typeof openAnnotationInlineEditor === 'function') openAnnotationInlineEditor(annId);
      }, 30);
      return;
    }

    if (ann) {
      beginHistoryTransaction(`Mover ${ann.title || ann.type}`);
      gestureState.dragAction = 'move-ann';
      gestureState.dragTargetId = annId;
      gestureState.dragOffsetX = worldPt.x - ann.x;
      gestureState.dragOffsetY = worldPt.y - ann.y;
      gestureState.anchor = { x: ann.x, y: ann.y };

      if (ann.type === 'group-box') {
        const containedStates = getGroupMemberStates(ann).map(s => ({ item: s, x: s.x, y: s.y, isState: true }));
        const containedAnns = appState.annotations
          .filter(a => a.id !== ann.id && isPointInsideBox(a.x, a.y, ann))
          .map(a => ({ item: a, x: a.x, y: a.y, isState: false }));
        gestureState.group = [...containedStates, ...containedAnns];
      }
    }
  } else if (additive) {
    gestureState.dragAction = 'marquee';
    gestureState.marquee = {
      x0: worldPt.x,
      y0: worldPt.y,
      baseStates: new Set(appState.selIds),
      baseTrans: new Set(appState.selTransIds),
      baseAnn: new Set(appState.selAnnIds),
      rect: null
    };
  } else {
    clearSelection();
    gestureState.dragAction = 'pan';
    gestureState.dragOffsetX = e.clientX - appState.view.x;
    gestureState.dragOffsetY = e.clientY - appState.view.y;
  }
}

function onPointerMove(e) {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

  if (gestureState.isPinching && activePointers.size === 2) {
    const { dist, midX, midY } = getTwoPointerMetrics();
    const scaleFactor = dist / gestureState.initialPinchDist;
    const newScale = Math.min(3.5, Math.max(0.2, gestureState.initialScale * scaleFactor));
    const rect = svg.getBoundingClientRect();
    const sx = midX - rect.left,
      sy = midY - rect.top;

    appState.view.scale = newScale;
    appState.view.x = sx - gestureState.initialMidWorld.x * newScale;
    appState.view.y = sy - gestureState.initialMidWorld.y * newScale;
    updateViewportTransform();
    return;
  }

  if (!gestureState.dragAction) return;

  if (!gestureState.hasMoved && DRAG_THRESHOLD_ACTIONS.has(gestureState.dragAction) && !dragThresholdPassed(e)) {
    return;
  }

  if (gestureState.dragAction === 'right-pan') {
    const rc = gestureState.rightClickStart;
    if (rc && Math.hypot(e.clientX - rc.clientX, e.clientY - rc.clientY) > 5) {
      gestureState.hasMoved = true;
    }
    if (gestureState.hasMoved) {
      appState.view.x = e.clientX - gestureState.dragOffsetX;
      appState.view.y = e.clientY - gestureState.dragOffsetY;
      updateViewportTransform();
    }
    return;
  }

  const worldPt = screenToWorld(e.clientX, e.clientY);

  if (gestureState.dragAction === 'pan') {
    appState.view.x = e.clientX - gestureState.dragOffsetX;
    appState.view.y = e.clientY - gestureState.dragOffsetY;
    updateViewportTransform();
    return;
  }

  if (gestureState.dragAction === 'move-state') {
    const st = stateMap.get(gestureState.dragTargetId);
    if (!st) return;
    let nx = worldPt.x - gestureState.dragOffsetX;
    let ny = worldPt.y - gestureState.dragOffsetY;

    const sr = st.r || 38;
    const { snappedX, snappedY, guides } = computeSmartGuides(st.id, nx, ny, sr, sr);
    setActiveGuides(guides);

    nx = snapValue(snappedX);
    ny = snapValue(snappedY);

    if (gestureState.group && gestureState.group.length > 1) {
      const ddx = nx - gestureState.anchor.x,
        ddy = ny - gestureState.anchor.y;
      gestureState.group.forEach(o => {
        o.s.x = o.x + ddx;
        o.s.y = o.y + ddy;
      });
    } else {
      st.x = nx;
      st.y = ny;
    }
    gestureState.hasMoved = true;
    geometryCache.clear();
    scheduleRender();
    return;
  }

  if (gestureState.dragAction === 'move-ann') {
    const ann = appState.annotations.find(a => a.id === gestureState.dragTargetId);
    if (!ann) return;
    let nx = worldPt.x - gestureState.dragOffsetX;
    let ny = worldPt.y - gestureState.dragOffsetY;

    const bounds = ann.collapsed ? getCollapsedGroupPillBounds(ann) : { w: ann.width || 180, h: ann.height || 120 };
    const aw = bounds.w;
    const ah = bounds.h;
    const { snappedX, snappedY, guides } = computeSmartGuides(ann.id, nx + aw / 2, ny + ah / 2, aw / 2, ah / 2);
    setActiveGuides(guides);

    nx = snapValue(snappedX - aw / 2);
    ny = snapValue(snappedY - ah / 2);

    const ddx = nx - gestureState.anchor.x;
    const ddy = ny - gestureState.anchor.y;
    ann.x = nx;
    ann.y = ny;

    if (gestureState.group && gestureState.group.length > 0) {
      gestureState.group.forEach(o => {
        o.item.x = o.x + ddx;
        o.item.y = o.y + ddy;
      });
    }

    gestureState.hasMoved = true;
    geometryCache.clear();
    scheduleRender();
    return;
  }

  if (gestureState.dragAction === 'resize-state') {
    const st = stateMap.get(gestureState.dragTargetId);
    if (!st) return;
    const dist = Math.hypot(worldPt.x - st.x, worldPt.y - st.y);
    st.r = Math.round(Math.min(95, Math.max(26, dist)));
    gestureState.hasMoved = true;
    geometryCache.clear();
    scheduleRender();
    return;
  }

  if (gestureState.dragAction === 'resize-ann') {
    const ann = appState.annotations.find(a => a.id === gestureState.dragTargetId);
    if (!ann) return;
    const nw = Math.max(60, snapValue(worldPt.x - ann.x));
    const nh = Math.max(40, snapValue(worldPt.y - ann.y));
    ann.width = nw;
    ann.height = nh;
    gestureState.hasMoved = true;
    scheduleRender();
    return;
  }

  if (gestureState.dragAction === 'resize-label') {
    const tr = appState.transitions.find(t => t.id === gestureState.dragTargetId);
    if (!tr) return;
    const geom = computeTransitionGeometry(tr);
    if (!geom) return;
    const dy = Math.abs(worldPt.y - geom.labelY) * 2;
    const dx = Math.abs(worldPt.x - geom.labelX) * 2;
    const estimatedFromH = dy / 1.65;
    const estimatedFromW = dx / Math.max(1.75, String(tr.label || '1').length * 0.66 + 1.05);
    const newSize = Math.round(Math.min(32, Math.max(10, Math.max(estimatedFromH, estimatedFromW))) * 2) / 2;
    tr.labelSize = newSize;
    appState.defaultLabelSize = newSize;
    gestureState.hasMoved = true;
    geometryCache.clear();
    scheduleRender();
    return;
  }

  if (gestureState.dragAction === 'label-drag') {
    const tr = appState.transitions.find(t => t.id === gestureState.dragTargetId);
    if (!tr) return;
    tr.labelDx = Math.round(worldPt.x - gestureState.dragOffsetX);
    tr.labelDy = Math.round(worldPt.y - gestureState.dragOffsetY);
    gestureState.hasMoved = true;
    geometryCache.clear();
    scheduleRender();
    return;
  }

  if (gestureState.dragAction === 'curve-handle') {
    const tr = appState.transitions.find(t => t.id === gestureState.dragTargetId);
    if (!tr) return;
    const source = stateMap.get(tr.from);
    const target = stateMap.get(tr.to);
    if (!source || !target) return;

    if (tr.isPortal && source.id !== target.id) {
      const dx = worldPt.x - source.x;
      const dy = worldPt.y - source.y;
      tr.portalAngle = Math.atan2(dy, dx);
      tr.portalDist = Math.round(Math.min(220, Math.max(18, Math.hypot(dx, dy) - (source.r || 32))));
    } else if (source.id === target.id) {
      const dx = worldPt.x - source.x;
      const dy = worldPt.y - source.y;
      tr.loopAngle = Math.atan2(dy, dx);
      tr.loopDist = Math.min(180, Math.max(source.r + 32, Math.hypot(dx, dy)));
    } else {
      const midX = (source.x + target.x) / 2;
      const midY = (source.y + target.y) / 2;
      tr.cxOffset = Math.round(worldPt.x - midX);
      tr.cyOffset = Math.round(worldPt.y - midY);
    }
    gestureState.hasMoved = true;
    geometryCache.clear();
    scheduleRender();
    return;
  }

  if (gestureState.dragAction === 'marquee') {
    const m = gestureState.marquee;
    m.rect = { x0: m.x0, y0: m.y0, x1: worldPt.x, y1: worldPt.y };
    const minX = Math.min(m.x0, worldPt.x);
    const minY = Math.min(m.y0, worldPt.y);
    const width = Math.abs(worldPt.x - m.x0);
    const height = Math.abs(worldPt.y - m.y0);
    if (tempConnectionLayer) {
      tempConnectionLayer.innerHTML = `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="rgba(99,102,241,0.12)" stroke="#6366F1" stroke-width="1.5" stroke-dasharray="5,4" />`;
    }
    return;
  }
}

function onPointerUp(e) {
  activePointers.delete(e.pointerId);
  setActiveGuides([]);
  renderSmartGuides();

  if (activePointers.size < 2) {
    gestureState.isPinching = false;
  }

  if (gestureState.dragAction === 'right-pan') {
    if (!gestureState.hasMoved && gestureState.rightClickStart) {
      openContextMenu(gestureState.rightClickStart);
    }
    gestureState.dragAction = null;
    return;
  }

  if (gestureState.hasMoved) {
    commitHistoryTransaction();
  } else {
    abortHistoryTransaction();
    if (gestureState.pendingSingle) {
      selectState(gestureState.pendingSingle);
    } else if (gestureState.pendingSingleTrans) {
      selectTransition(gestureState.pendingSingleTrans);
    } else if (gestureState.pendingSingleAnn) {
      selectAnnotation(gestureState.pendingSingleAnn);
    }
  }

  if (gestureState.dragAction === 'marquee' && gestureState.marquee) {
    if (tempConnectionLayer) tempConnectionLayer.innerHTML = '';
    const m = gestureState.marquee;
    if (!m.rect) {
      gestureState.dragAction = null;
      gestureState.marquee = null;
      gestureState.pendingSingle = null;
      gestureState.pendingSingleTrans = null;
      gestureState.pendingSingleAnn = null;
      return;
    }
    const minX = Math.min(m.x0, m.rect.x1);
    const maxX = Math.max(m.x0, m.rect.x1);
    const minY = Math.min(m.y0, m.rect.y1);
    const maxY = Math.max(m.y0, m.rect.y1);

    appState.selIds = new Set(m.baseStates);
    appState.states.forEach(s => {
      if (s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY) {
        appState.selIds.add(s.id);
      }
    });

    if (appState.selIds.size > 0) {
      appState.selTransIds.clear();
      appState.selAnnIds.clear();
      appState.selectedStateId = appState.selIds.size === 1 ? Array.from(appState.selIds)[0] : null;
    }
    scheduleRender();
  }

  gestureState.dragAction = null;
  gestureState.group = null;
  gestureState.pendingSingle = null;
  gestureState.pendingSingleTrans = null;
  gestureState.pendingSingleAnn = null;
  gestureState.marquee = null;
}

if (svg) {
  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerup', onPointerUp);
  svg.addEventListener('pointercancel', onPointerUp);
}
