/*
 * FSM-studio - Atomic Transactions & History Engine
 */
import { escapeHtml } from '../core/sanitize.js';
import { showToast } from '../ui/dom.js';
import { appState, normalizeProjectData, rebuildStateMap, stateMap, uid } from './model.js';
import { autoSaveToStorage } from './storage.js';

export const historyStack = {
  steps: [],
  currentIndex: -1,
  maxSize: 45
};

let activeTransaction = null;
let uiHandlers = null;

export function setHistoryUIHandlers(handlers) {
  if (
    !handlers ||
    typeof handlers.clearSelection !== 'function' ||
    typeof handlers.renderDiagram !== 'function' ||
    typeof handlers.renderAlphabet !== 'function'
  ) {
    throw new TypeError('History UI handlers must provide selection, diagram, and alphabet renderers.');
  }
  uiHandlers = handlers;
}

export function beginHistoryTransaction(actionName) {
  if (activeTransaction) return;
  activeTransaction = {
    name: actionName,
    snapshotBefore: takeStateSnapshot()
  };
}

export function commitHistoryTransaction(actionNameOverride) {
  if (!activeTransaction) return;
  const snapAfter = takeStateSnapshot();
  if (snapAfter === activeTransaction.snapshotBefore) {
    activeTransaction = null;
    return;
  }
  const name = actionNameOverride || activeTransaction.name || 'Modificación';
  pushHistoryStep(name, snapAfter);
  activeTransaction = null;
}

export function abortHistoryTransaction() {
  activeTransaction = null;
}

function takeStateSnapshot() {
  return JSON.stringify({
    states: appState.states,
    transitions: appState.transitions,
    annotations: appState.annotations,
    alphabet: appState.alphabet
  });
}

function generateMiniSvgThumb() {
  if (appState.states.length === 0 && appState.annotations.length === 0) {
    return '<svg viewBox="0 0 80 50" class="w-full h-full bg-slate-50 dark:bg-slate-800 rounded"><text x="40" y="27" text-anchor="middle" font-size="8" fill="#94a3b8">Vacío</text></svg>';
  }
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  appState.states.forEach(s => {
    minX = Math.min(minX, s.x - (s.r || 38));
    maxX = Math.max(maxX, s.x + (s.r || 38));
    minY = Math.min(minY, s.y - (s.r || 38));
    maxY = Math.max(maxY, s.y + (s.r || 38));
  });
  appState.annotations.forEach(a => {
    minX = Math.min(minX, a.x);
    maxX = Math.max(maxX, a.x + (a.width || 120));
    minY = Math.min(minY, a.y);
    maxY = Math.max(maxY, a.y + (a.height || 80));
  });
  const pad = 25;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;
  const w = Math.max(10, maxX - minX);
  const h = Math.max(10, maxY - minY);

  const svgParts = [
    `<svg viewBox="${minX} ${minY} ${w} ${h}" class="w-full h-full bg-slate-50 dark:bg-slate-800 rounded">`
  ];
  appState.annotations.forEach(a => {
    if (a.type === 'group-box') {
      svgParts.push(
        `<rect x="${a.x}" y="${a.y}" width="${a.width}" height="${a.height}" fill="rgba(99,102,241,0.12)" stroke="#6366F1" stroke-width="2" rx="6" />`
      );
    }
  });
  appState.transitions.forEach(t => {
    const s1 = stateMap.get(t.from);
    const s2 = stateMap.get(t.to);
    if (s1 && s2) {
      svgParts.push(`<line x1="${s1.x}" y1="${s1.y}" x2="${s2.x}" y2="${s2.y}" stroke="#64748B" stroke-width="2" />`);
    }
  });
  appState.states.forEach(s => {
    svgParts.push(
      `<circle cx="${s.x}" cy="${s.y}" r="${s.r || 38}" fill="#FFFFFF" stroke="#4F46E5" stroke-width="3" />`
    );
  });
  svgParts.push('</svg>');
  return svgParts.join('');
}

export function pushHistoryStep(actionName, explicitSnapshot) {
  const snap = explicitSnapshot || takeStateSnapshot();
  if (historyStack.currentIndex < historyStack.steps.length - 1) {
    historyStack.steps = historyStack.steps.slice(0, historyStack.currentIndex + 1);
  }
  if (historyStack.steps.length > 0 && historyStack.steps[historyStack.steps.length - 1].snapshot === snap) {
    return;
  }

  const step = {
    id: uid('hist'),
    name: actionName,
    timestamp: Date.now(),
    snapshot: snap,
    svgThumb: generateMiniSvgThumb()
  };

  historyStack.steps.push(step);
  if (historyStack.steps.length > historyStack.maxSize) {
    historyStack.steps.shift();
  }
  historyStack.currentIndex = historyStack.steps.length - 1;

  updateUndoRedoButtons();
  renderHistoryTimeline();
  autoSaveToStorage();
}

function jumpToHistoryIndex(index, isUndoRedoMode = null) {
  if (index < 0 || index >= historyStack.steps.length) return;
  historyStack.currentIndex = index;
  const step = historyStack.steps[index];
  const parsed = JSON.parse(step.snapshot);
  const norm = normalizeProjectData(
    parsed.states,
    parsed.transitions,
    parsed.annotations,
    appState.savedViews,
    parsed.alphabet
  );
  appState.states = norm.states;
  appState.transitions = norm.transitions;
  appState.annotations = norm.annotations;
  appState.alphabet = norm.alphabet;
  rebuildStateMap();
  if (!uiHandlers) throw new Error('History UI handlers have not been initialized.');
  uiHandlers.clearSelection();
  uiHandlers.renderDiagram();
  uiHandlers.renderAlphabet();
  updateUndoRedoButtons();
  renderHistoryTimeline();
  autoSaveToStorage();

  if (isUndoRedoMode === 'undo') {
    showToast(`Deshecho: ${step.name}`);
  } else if (isUndoRedoMode === 'redo') {
    showToast(`Rehecho: ${step.name}`);
  } else {
    showToast(`Historial: ${step.name}`);
  }
}

export function undo() {
  if (historyStack.currentIndex <= 0) return;
  jumpToHistoryIndex(historyStack.currentIndex - 1, 'undo');
}

export function redo() {
  if (historyStack.currentIndex >= historyStack.steps.length - 1) return;
  jumpToHistoryIndex(historyStack.currentIndex + 1, 'redo');
}

function updateUndoRedoButtons() {
  const canUndo = historyStack.currentIndex > 0;
  const canRedo = historyStack.currentIndex < historyStack.steps.length - 1;
  const btnUndo = document.getElementById('btn-undo');
  const btnRedo = document.getElementById('btn-redo');
  if (!btnUndo || !btnRedo) return;

  btnUndo.disabled = !canUndo;
  btnRedo.disabled = !canRedo;

  const undoAction = canUndo ? historyStack.steps[historyStack.currentIndex].name : '';
  const redoAction = canRedo ? historyStack.steps[historyStack.currentIndex + 1].name : '';

  btnUndo.title = canUndo ? `Deshacer: ${undoAction} (Ctrl+Z)` : 'Deshacer (Ctrl+Z)';
  btnRedo.title = canRedo ? `Rehacer: ${redoAction} (Ctrl+Y)` : 'Rehacer (Ctrl+Y)';
}

function toggleHistoryDrawer() {
  const historyDrawer = document.getElementById('history-drawer');
  if (!historyDrawer) return;
  appState.historyDrawerOpen = !appState.historyDrawerOpen;
  historyDrawer.classList.toggle('closed', !appState.historyDrawerOpen);
  if (appState.historyDrawerOpen) renderHistoryTimeline();
}

export function renderHistoryTimeline() {
  const historyTrack = document.getElementById('history-timeline-track');
  const stepCount = document.getElementById('history-step-count');
  if (!appState.historyDrawerOpen || !historyTrack) return;
  if (stepCount) stepCount.textContent = `${historyStack.steps.length} pasos`;
  historyTrack.innerHTML = historyStack.steps
    .map((st, i) => {
      const isCurrent = i === historyStack.currentIndex;
      const timeStr = new Date(st.timestamp).toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      return `
      <div data-hist-idx="${i}" class="shrink-0 w-36 p-2 rounded-xl border transition-all cursor-pointer ${
        isCurrent
          ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 shadow-md ring-2 ring-indigo-500'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
      }">
        <div class="h-16 w-full rounded overflow-hidden mb-1.5 border border-slate-100 dark:border-slate-800 pointer-events-none">
          ${st.svgThumb}
        </div>
        <div class="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(st.name)}</div>
        <div class="text-[9px] text-slate-400 mt-0.5">${timeStr} ${isCurrent ? '• Actual' : ''}</div>
      </div>
    `;
    })
    .join('');
}

export function initHistoryUI() {
  const btnUndo = document.getElementById('btn-undo');
  if (btnUndo) btnUndo.addEventListener('click', undo);

  const btnRedo = document.getElementById('btn-redo');
  if (btnRedo) btnRedo.addEventListener('click', redo);

  const btnTimeline = document.getElementById('btn-history-timeline');
  if (btnTimeline) btnTimeline.addEventListener('click', toggleHistoryDrawer);

  const btnCloseDrawer = document.getElementById('btn-close-history-drawer');
  if (btnCloseDrawer) btnCloseDrawer.addEventListener('click', toggleHistoryDrawer);

  const historyTrack = document.getElementById('history-timeline-track');
  if (historyTrack) {
    historyTrack.addEventListener('click', e => {
      const card = e.target.closest('[data-hist-idx]');
      if (card) {
        const idx = parseInt(card.dataset.histIdx, 10);
        jumpToHistoryIndex(idx);
      }
    });
  }
}
