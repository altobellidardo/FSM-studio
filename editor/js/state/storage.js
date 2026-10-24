/*
 * MooreStudio - IndexedDB Storage & BroadcastChannel Sync
 */
import { renderProjectModal } from '../ui/modals.js';
import { appState } from './model.js';

export let drafts = { currentId: null, items: {} };
let saveTimer = null;

const DB_NAME = 'MooreStudioDB';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';
let dbInstance = null;
let broadcastChannel = null;

try {
  if ('BroadcastChannel' in window) {
    broadcastChannel = new BroadcastChannel('moore_studio_channel');
    broadcastChannel.onmessage = ev => {
      if (ev.data && ev.data.type === 'DRAFTS_UPDATED') {
        loadDraftsFromIDB(false);
      }
    };
  }
} catch {}

export function latestDraftId() {
  const ids = Object.keys(drafts.items);
  if (ids.length === 0) return null;
  return ids.sort((a, b) => (drafts.items[b].updated || 0) - (drafts.items[a].updated || 0))[0];
}

export function initIndexedDB() {
  return new Promise(resolve => {
    try {
      if (!('indexedDB' in window) || !window.indexedDB) {
        dbInstance = null;
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = e => {
        dbInstance = e.target.result;
        resolve(dbInstance);
      };
      req.onerror = () => {
        dbInstance = null;
        resolve(null);
      };
      req.onblocked = () => {
        dbInstance = null;
        resolve(null);
      };
    } catch {
      dbInstance = null;
      resolve(null);
    }
  });
}

export async function migrateLocalStorageToIDB() {
  try {
    const v2 = localStorage.getItem('moore_studio_drafts_v2');
    if (v2) {
      const parsed = JSON.parse(v2);
      if (parsed && parsed.items) {
        for (const id of Object.keys(parsed.items)) {
          await saveDraftToIDB(parsed.items[id]);
        }
      }
    }
  } catch {}
}

function saveDraftToIDB(draft) {
  return new Promise(resolve => {
    if (!dbInstance) {
      try {
        drafts.items[draft.id] = draft;
        localStorage.setItem('moore_studio_drafts_v2', JSON.stringify(drafts));
      } catch {}
      resolve();
      return;
    }
    try {
      const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(draft);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      try {
        drafts.items[draft.id] = draft;
        localStorage.setItem('moore_studio_drafts_v2', JSON.stringify(drafts));
      } catch (_) {}
      resolve();
    }
  });
}

export function deleteDraftFromIDB(id) {
  return new Promise(resolve => {
    if (!dbInstance) {
      delete drafts.items[id];
      try {
        localStorage.setItem('moore_studio_drafts_v2', JSON.stringify(drafts));
      } catch {}
      resolve();
      return;
    }
    try {
      const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      delete drafts.items[id];
      try {
        localStorage.setItem('moore_studio_drafts_v2', JSON.stringify(drafts));
      } catch (_) {}
      resolve();
    }
  });
}

export function loadDraftsFromIDB(renderUI = true) {
  return new Promise(resolve => {
    if (!dbInstance) {
      loadDraftsStoreFallback();
      if (renderUI && typeof renderProjectModal === 'function') renderProjectModal();
      resolve(drafts);
      return;
    }
    try {
      const tx = dbInstance.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = {};
        (req.result || []).forEach(d => {
          items[d.id] = d;
        });
        drafts.items = items;
        if (!drafts.currentId || !drafts.items[drafts.currentId]) {
          drafts.currentId = latestDraftId();
        }
        if (renderUI && typeof renderProjectModal === 'function') renderProjectModal();
        resolve(drafts);
      };
      req.onerror = () => {
        loadDraftsStoreFallback();
        if (renderUI && typeof renderProjectModal === 'function') renderProjectModal();
        resolve(drafts);
      };
    } catch {
      loadDraftsStoreFallback();
      if (renderUI && typeof renderProjectModal === 'function') renderProjectModal();
      resolve(drafts);
    }
  });
}

function loadDraftsStoreFallback() {
  try {
    const d = JSON.parse(localStorage.getItem('moore_studio_drafts_v2'));
    if (d && d.items) drafts = d;
  } catch {}
}

function setDraftDot(saved) {
  const dot = document.getElementById('draft-dot');
  if (dot) dot.className = 'w-2 h-2 rounded-full ' + (saved ? 'bg-emerald-500' : 'bg-amber-400');
}

export async function persistDrafts() {
  const cur = drafts.items[drafts.currentId];
  if (cur) {
    await saveDraftToIDB(cur);
    setDraftDot(true);
    if (broadcastChannel) {
      broadcastChannel.postMessage({ type: 'DRAFTS_UPDATED', id: drafts.currentId });
    }
  }
}

export function autoSaveToStorage() {
  setDraftDot(false);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDraft, 500);
}

export function flushDraft() {
  clearTimeout(saveTimer);
  const d = drafts.items[drafts.currentId];
  if (!d) return;
  d.states = appState.states;
  d.transitions = appState.transitions;
  d.annotations = appState.annotations;
  d.savedViews = appState.savedViews;
  d.alphabet = appState.alphabet;
  d.view = appState.view;
  d.updated = Date.now();
  persistDrafts();
}
window.addEventListener('pagehide', flushDraft);
