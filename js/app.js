/*
 * FSM-studio - Main Application Bootstrap & Orchestrator
 */
import { updateSmartGuidesBtn } from './diagram/guides.js';
import { applyGridMode, renderAll, setInspectorSyncHandler } from './diagram/renderer.js';
import { isTabletDevice, syncTabletModeUI } from './interaction/pointer.js';
import { initShortcutsUI } from './interaction/shortcuts.js';
import { initHistoryUI, setHistoryUIHandlers } from './state/history.js';
import { appState } from './state/model.js';
import {
  drafts,
  initIndexedDB,
  latestDraftId,
  loadDraftsFromIDB,
  migrateLegacyLocalStorage,
  migrateLocalStorageToIDB,
  setProjectListRenderer
} from './state/storage.js';
import { initAlphabetUI, renderAlphabetUI } from './ui/alphabet.js';
import { initColorPickerButtons } from './ui/color-picker.js';
import { showToast } from './ui/dom.js';
import { initExportUI } from './ui/export.js';
import { clearSelection, initInspectorListeners, setInspectorModalActions, syncInspectorUI } from './ui/inspector.js';
import * as modals from './ui/modals.js';

setInspectorSyncHandler(syncInspectorUI);
setHistoryUIHandlers({ clearSelection, renderDiagram: renderAll, renderAlphabet: renderAlphabetUI });
setInspectorModalActions({
  createGroupWithSelection: modals.createGroupWithSelection,
  openConfirmModal: modals.openConfirmModal,
  toggleGroupFold: modals.toggleGroupFold
});
setProjectListRenderer(modals.renderProjectModal);

window.addEventListener('fsm-studio:storage-error', () => {
  showToast('No se pudieron guardar o cargar los proyectos en este navegador');
});

window.addEventListener(
  'pointerdown',
  e => {
    if (e.pointerType === 'pen' && !appState.hasPen) {
      appState.hasPen = true;
      if (!appState.tabletMode && isTabletDevice()) {
        appState.tabletMode = true;
        syncTabletModeUI();
      }
    }
  },
  { capture: true, passive: true }
);

const btnTabletMode = document.getElementById('btn-tablet-mode');
if (btnTabletMode) {
  btnTabletMode.addEventListener('click', () => {
    appState.tabletMode = !appState.tabletMode;
    appState.tabletModeOverride = appState.tabletMode;
    syncTabletModeUI();
    showToast(
      appState.tabletMode
        ? 'Modo Tablet activado: dedos desplazan lienzo, lápiz usa herramientas'
        : 'Modo Tablet desactivado: dedos editan herramientas'
    );
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  migrateLegacyLocalStorage();

  // Initialize module UI listeners and bindings. Every init function is
  // declared by a module loaded before this file, so a missing one is a
  // load-order bug: fail loudly instead of silently leaving the UI dead.
  initHistoryUI();
  initColorPickerButtons();
  initInspectorListeners();
  initAlphabetUI();
  initExportUI();
  modals.initModalsUI();
  initShortcutsUI();

  // Initial state setup
  appState.tabletMode = isTabletDevice();
  syncTabletModeUI();
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
  updateSmartGuidesBtn();
  applyGridMode();

  // Storage initialization
  await initIndexedDB();
  await migrateLocalStorageToIDB();
  await loadDraftsFromIDB(false);

  const latestId = latestDraftId();
  if (latestId && drafts.items[latestId]) {
    modals.openDraft(latestId, true);
  } else {
    modals.loadSampleMooreMachine();
  }

  window.__fsmStudioReady = true;
  window.dispatchEvent(new CustomEvent('fsm-studio:ready'));
});
