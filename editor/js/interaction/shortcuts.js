/*
 * MooreStudio - Keyboard Shortcuts, Clipboard, Modes & Global Hotkeys
 */
import { geometryCache, svg } from '../diagram/geometry.js';
import { updateSmartGuidesBtn } from '../diagram/guides.js';
import { applyGridMode, scheduleRender, updateViewportTransform } from '../diagram/renderer.js';
import { pushHistoryStep, redo, renderHistoryTimeline, undo } from '../state/history.js';
import { appState, rebuildStateMap, uid } from '../state/model.js';
import { autoSaveToStorage } from '../state/storage.js';
import { closeColorPicker } from '../ui/color-picker.js';
import { showToast } from '../ui/dom.js';
import { closeExportPreview } from '../ui/export.js';
import { clearSelection, deleteSelectedElements, selectAllStates } from '../ui/inspector.js';
import {
  closeConfirmModal,
  closeProject,
  closeSearchModal,
  closeTableModal,
  closeViewsModal,
  currentPresentationView,
  deleteSavedView,
  exitPresentationMode,
  fitDiagramToScreen,
  goToPresentationIndex,
  openPresentationMode,
  openSearchModal,
  togglePresentationFullscreen
} from '../ui/modals.js';
import { closeContextMenu } from './context-menu.js';

let clipboardData = null;
let pasteCount = 0;

function copySelection() {
  const states = appState.states.filter(s => appState.selIds.has(s.id));
  const anns = appState.annotations.filter(a => appState.selAnnIds.has(a.id));
  if (!states.length && !anns.length) {
    showToast('Nada seleccionado para copiar');
    return;
  }
  const ids = new Set(states.map(s => s.id));
  const trans = appState.transitions.filter(t => ids.has(t.from) && ids.has(t.to));
  clipboardData = JSON.parse(JSON.stringify({ states, transitions: trans, annotations: anns }));
  pasteCount = 0;
  showToast(`Copiado: ${states.length} estado(s), ${trans.length} flecha(s)`);
}

function pasteClipboard() {
  if (!clipboardData || (!clipboardData.states.length && !clipboardData.annotations.length)) {
    showToast('El portapapeles está vacío');
    return;
  }
  pasteCount++;
  const off = appState.gridSize * 2 * pasteCount;
  const idMap = new Map();
  const copy = JSON.parse(JSON.stringify(clipboardData));
  const newStates = copy.states.map(st => {
    const nid = uid('st');
    idMap.set(st.id, nid);
    return { ...st, id: nid, x: st.x + off, y: st.y + off, isInitial: false };
  });
  const newTrans = copy.transitions.map(t => ({ ...t, id: uid('tr'), from: idMap.get(t.from), to: idMap.get(t.to) }));
  const newAnns = copy.annotations.map(a => {
    const cloned = { ...a, id: uid('ann'), x: a.x + off, y: a.y + off };
    if (cloned.type === 'group-box') {
      cloned.memberIds = (Array.isArray(a.memberIds) ? a.memberIds : []).map(id => idMap.get(id)).filter(Boolean);
    }
    return cloned;
  });
  appState.states.push(...newStates);
  appState.transitions.push(...newTrans);
  appState.annotations.push(...newAnns);
  rebuildStateMap();
  geometryCache.clear();
  appState.selIds = new Set(newStates.map(s => s.id));
  appState.selTransIds.clear();
  appState.selAnnIds = new Set(newAnns.map(a => a.id));
  appState.selectedStateId = appState.selIds.size === 1 && !newAnns.length ? newStates[0].id : null;
  appState.selectedTransId = null;
  appState.selectedAnnId = appState.selAnnIds.size === 1 && !newStates.length ? newAnns[0].id : null;
  pushHistoryStep('Pegar selección');
  scheduleRender();
  showToast('Pegado');
}

export function setMode(newMode) {
  appState.mode = newMode;
  document.querySelectorAll('.mode-btn').forEach(btn => {
    const isCurrent = btn.dataset.mode === newMode;
    btn.classList.toggle('on', isCurrent);
    btn.classList.toggle('bg-indigo-600', isCurrent);
    btn.classList.toggle('text-white', isCurrent);
    btn.classList.toggle('shadow-md', isCurrent);
  });
}

const btnMultiToggle = document.getElementById('btn-multi');
function syncMultiBtn() {
  if (!btnMultiToggle) return;
  btnMultiToggle.classList.toggle('on', !!appState.multi);
  btnMultiToggle.classList.toggle('bg-indigo-600', !!appState.multi);
  btnMultiToggle.classList.toggle('text-white', !!appState.multi);
  btnMultiToggle.classList.toggle('shadow-md', !!appState.multi);
}

function zoomAtScreenPoint(factor, clientX, clientY) {
  if (!svg) return;
  const rect = svg.getBoundingClientRect();
  const px = clientX - rect.left,
    py = clientY - rect.top;
  const v = appState.view;
  const next = Math.min(3.5, Math.max(0.2, v.scale * factor));
  if (next === v.scale) return;
  const wx = (px - v.x) / v.scale,
    wy = (py - v.y) / v.scale;
  v.scale = next;
  v.x = px - wx * next;
  v.y = py - wy * next;
  updateViewportTransform();
  autoSaveToStorage();
}

function zoomAtCenter(factor) {
  if (!svg) return;
  const rect = svg.getBoundingClientRect();
  zoomAtScreenPoint(factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
}

export function initShortcutsUI() {
  const btnCopy = document.getElementById('btn-copy');
  if (btnCopy) btnCopy.addEventListener('click', copySelection);

  const btnPaste = document.getElementById('btn-paste');
  if (btnPaste) btnPaste.addEventListener('click', pasteClipboard);

  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  if (btnMultiToggle) {
    btnMultiToggle.addEventListener('click', () => {
      appState.multi = !appState.multi;
      if (appState.multi && appState.mode !== 'select') setMode('select');
      syncMultiBtn();
      showToast(
        appState.multi ? 'Selección múltiple activada: marcá estados o flechas' : 'Selección múltiple desactivada'
      );
    });
  }

  const btnSnap = document.getElementById('btn-snap');
  if (btnSnap) {
    btnSnap.addEventListener('click', () => {
      appState.snapToGrid = !appState.snapToGrid;
      btnSnap.classList.toggle('opacity-50', !appState.snapToGrid);
      btnSnap.title = appState.snapToGrid ? 'Imantar a la grilla (Activo)' : 'Imantar a la grilla (Inactivo)';
      showToast(appState.snapToGrid ? 'Imantado a grilla activado' : 'Imantado a grilla desactivado');
    });
  }

  const btnGridCycle = document.getElementById('btn-grid-cycle');
  if (btnGridCycle) {
    btnGridCycle.addEventListener('click', () => {
      if (appState.gridMode === 'lines') appState.gridMode = 'dots';
      else if (appState.gridMode === 'dots') appState.gridMode = 'none';
      else appState.gridMode = 'lines';
      applyGridMode();
      showToast(
        `Grilla: ${appState.gridMode === 'lines' ? 'Líneas' : appState.gridMode === 'dots' ? 'Puntos' : 'Sin grilla'}`
      );
    });
  }

  const btnSmartGuides = document.getElementById('btn-smart-guides');
  if (btnSmartGuides) {
    btnSmartGuides.addEventListener('click', () => {
      appState.smartGuides = !appState.smartGuides;
      updateSmartGuidesBtn();
      showToast(appState.smartGuides ? 'Guías inteligentes activadas' : 'Guías inteligentes desactivadas');
    });
  }

  const btnTheme = document.getElementById('btn-theme');
  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      const isDarkTheme = document.documentElement.classList.toggle('dark');
      try {
        localStorage.setItem('moore_studio_theme', isDarkTheme ? 'dark' : 'light');
      } catch {}
      renderHistoryTimeline();
      scheduleRender();
    });
  }

  const btnZoomIn = document.getElementById('btn-zoom-in');
  if (btnZoomIn) btnZoomIn.addEventListener('click', () => zoomAtCenter(1.25));

  const btnZoomOut = document.getElementById('btn-zoom-out');
  if (btnZoomOut) btnZoomOut.addEventListener('click', () => zoomAtCenter(1 / 1.25));

  const btnZoomReset = document.getElementById('btn-zoom-reset');
  if (btnZoomReset) {
    btnZoomReset.addEventListener('click', () => {
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      zoomAtScreenPoint(1 / appState.view.scale, rect.left + rect.width / 2, rect.top + rect.height / 2);
    });
  }

  const btnZoomFit = document.getElementById('btn-zoom-fit');
  if (btnZoomFit) btnZoomFit.addEventListener('click', fitDiagramToScreen);

  if (svg) {
    svg.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          zoomAtScreenPoint(Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
        } else if (e.shiftKey && !e.deltaX) {
          appState.view.x -= e.deltaY;
          updateViewportTransform();
        } else {
          appState.view.x -= e.deltaX;
          appState.view.y -= e.deltaY;
          updateViewportTransform();
        }
      },
      { passive: false }
    );
  }

  document.addEventListener('keydown', e => {
    const isInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
    if (isInput) return;

    const modalOpen = id => {
      const modal = document.getElementById(id);
      return !!modal && !modal.classList.contains('hidden');
    };

    if (e.key === 'F5') {
      e.preventDefault();
      if (appState.presentationActive) exitPresentationMode();
      else openPresentationMode();
      return;
    }

    if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      // While presenting, P must not exit by accident (it is easy to hit while
      // naming a view). Esc or the Salir button close the presentation.
      if (!appState.presentationActive) openPresentationMode();
      return;
    }

    if (e.key === 'Escape') {
      if (modalOpen('confirm-modal')) {
        closeConfirmModal();
        return;
      }
      if (modalOpen('views-modal') && typeof closeViewsModal === 'function') {
        closeViewsModal();
        return;
      }
      if (appState.presentationActive) {
        exitPresentationMode();
        return;
      }
      clearSelection();
      if (typeof closeContextMenu === 'function') closeContextMenu();
      if (typeof closeSearchModal === 'function') closeSearchModal();
      if (typeof closeTableModal === 'function') closeTableModal();
      if (typeof closeProject === 'function') closeProject();
      if (typeof closeColorPicker === 'function') closeColorPicker();
      if (typeof closeExportPreview === 'function') closeExportPreview();
      return;
    }

    if (appState.presentationActive) {
      // Dialogs own the keyboard while they are open.
      if (modalOpen('confirm-modal') || modalOpen('views-modal')) return;

      const onSelect = document.activeElement?.tagName === 'SELECT';
      if (onSelect && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === ' ')) return;

      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        goToPresentationIndex(appState.presentationIndex + 1);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPresentationIndex(appState.presentationIndex - 1);
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        goToPresentationIndex(0);
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        goToPresentationIndex(appState.savedViews.length - 1);
        return;
      }
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        togglePresentationFullscreen();
        return;
      }
      if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const view = currentPresentationView();
        if (view) deleteSavedView(view.id);
        return;
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      if (typeof openSearchModal === 'function') openSearchModal();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      copySelection();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      copySelection();
      deleteSelectedElements();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      pasteClipboard();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      selectAllStates();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
      e.preventDefault();
      zoomAtCenter(1.25);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '-') {
      e.preventDefault();
      zoomAtCenter(1 / 1.25);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '0') {
      e.preventDefault();
      fitDiagramToScreen();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelectedElements();
    }
  });
}
