/*
 * MooreStudio - Main Application Bootstrap & Orchestrator
 */

window.addEventListener('pointerdown', e => {
  if (e.pointerType === 'pen' && !appState.hasPen) {
    appState.hasPen = true;
    if (!appState.tabletMode && isTabletDevice()) {
      appState.tabletMode = true;
      syncTabletModeUI();
    }
  }
}, { capture: true, passive: true });

const btnTabletMode = document.getElementById('btn-tablet-mode');
if (btnTabletMode) {
  btnTabletMode.addEventListener('click', () => {
    appState.tabletMode = !appState.tabletMode;
    appState.tabletModeOverride = appState.tabletMode;
    syncTabletModeUI();
    showToast(appState.tabletMode
      ? 'Modo Tablet activado: dedos desplazan lienzo, lápiz usa herramientas'
      : 'Modo Tablet desactivado: dedos editan herramientas'
    );
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  // Initialize module UI listeners and bindings
  if (typeof initHistoryUI === 'function') initHistoryUI();
  if (typeof initColorPickerButtons === 'function') initColorPickerButtons();
  if (typeof initInspectorListeners === 'function') initInspectorListeners();
  if (typeof initAlphabetUI === 'function') initAlphabetUI();
  if (typeof initExportUI === 'function') initExportUI();
  if (typeof initModalsUI === 'function') initModalsUI();
  if (typeof initShortcutsUI === 'function') initShortcutsUI();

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
    openDraft(latestId, true);
  } else {
    loadSampleMooreMachine();
  }

  window.__mooreReady = true;
  window.dispatchEvent(new CustomEvent('moore:ready'));
});
