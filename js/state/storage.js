/*
 * FSM-studio - IndexedDB Storage & BroadcastChannel Sync
 */
import { renderProjectModal } from '../ui/modals.js';
import { appState } from './model.js';

export let drafts = { currentId: null, items: {} };
let saveTimer = null;

const DB_NAME = 'FSM-studioDB';
const LEGACY_DB_NAME = 'MooreStudioDB';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';
const LOCAL_STORAGE_KEY_MIGRATIONS = [
  ['moore_studio_drafts_v2', 'fsm_studio_drafts_v2'],
  ['moore_studio_fav_colors', 'fsm_studio_fav_colors'],
  ['moore_studio_recent_colors', 'fsm_studio_recent_colors'],
  ['moore_studio_theme', 'fsm_studio_theme']
];
let dbInstance = null;
let broadcastChannel = null;

try {
  if ('BroadcastChannel' in window) {
    broadcastChannel = new BroadcastChannel('fsm_studio_channel');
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

export function migrateLegacyLocalStorage() {
  for (const [legacyKey, currentKey] of LOCAL_STORAGE_KEY_MIGRATIONS) {
    try {
      if (localStorage.getItem(currentKey) === null) {
        const legacyValue = localStorage.getItem(legacyKey);
        if (legacyValue !== null) localStorage.setItem(currentKey, legacyValue);
      }
      if (localStorage.getItem(currentKey) !== null) localStorage.removeItem(legacyKey);
    } catch (error) {
      console.error(`Could not migrate local storage key "${legacyKey}".`, error);
    }
  }
}

function openLegacyDatabase() {
  return new Promise((resolve, reject) => {
    let missing = false;
    try {
      const request = indexedDB.open(LEGACY_DB_NAME);
      request.onupgradeneeded = event => {
        if (event.oldVersion === 0) {
          missing = true;
          request.transaction.abort();
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.close();
          resolve(null);
          return;
        }
        resolve(database);
      };
      request.onerror = () => {
        if (missing) resolve(null);
        else reject(request.error || new Error('Could not open the previous project database.'));
      };
      request.onblocked = () => reject(new Error('Opening the previous project database is blocked.'));
    } catch (error) {
      reject(error);
    }
  });
}

function readDraftRecords(database) {
  return new Promise((resolve, reject) => {
    try {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      const request = transaction.objectStore(STORE_NAME).getAll();
      let records = [];
      request.onsuccess = () => {
        records = Array.isArray(request.result) ? request.result : [];
      };
      transaction.oncomplete = () => resolve(records);
      transaction.onerror = () => reject(transaction.error || new Error('Could not read saved projects.'));
      transaction.onabort = () => reject(transaction.error || new Error('Reading saved projects was aborted.'));
    } catch (error) {
      reject(error);
    }
  });
}

function writeDraftRecords(database, records) {
  return new Promise((resolve, reject) => {
    try {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      records.forEach(record => {
        store.put(record);
      });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Could not migrate saved projects.'));
      transaction.onabort = () => reject(transaction.error || new Error('Migrating saved projects was aborted.'));
    } catch (error) {
      reject(error);
    }
  });
}

function deleteLegacyDatabase() {
  return new Promise(resolve => {
    const request = indexedDB.deleteDatabase(LEGACY_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => {
      console.warn('The previous project database could not be removed.', request.error);
      resolve();
    };
    request.onblocked = () => {
      console.warn('The previous project database is still open in another tab.');
      resolve();
    };
  });
}

export async function migrateLegacyDatabase(database = dbInstance) {
  if (!database) return;
  const legacyDatabase = await openLegacyDatabase();
  if (!legacyDatabase) return;
  try {
    const [legacyDrafts, currentDrafts] = await Promise.all([
      readDraftRecords(legacyDatabase),
      readDraftRecords(database)
    ]);
    const existingIds = new Set(currentDrafts.map(draft => draft.id));
    const missingDrafts = legacyDrafts.filter(draft => !existingIds.has(draft.id));
    if (missingDrafts.length) await writeDraftRecords(database, missingDrafts);
  } finally {
    legacyDatabase.close();
  }
  await deleteLegacyDatabase();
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
        const database = e.target.result;
        migrateLegacyDatabase(database)
          .then(() => {
            dbInstance = database;
            resolve(dbInstance);
          })
          .catch(error => {
            console.error('Could not migrate projects from the previous product database.', error);
            database.close();
            dbInstance = null;
            resolve(null);
          });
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
    const v2 = localStorage.getItem('fsm_studio_drafts_v2');
    if (v2) {
      const parsed = JSON.parse(v2);
      if (parsed?.items) {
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
        localStorage.setItem('fsm_studio_drafts_v2', JSON.stringify(drafts));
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
        localStorage.setItem('fsm_studio_drafts_v2', JSON.stringify(drafts));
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
        localStorage.setItem('fsm_studio_drafts_v2', JSON.stringify(drafts));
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
        localStorage.setItem('fsm_studio_drafts_v2', JSON.stringify(drafts));
      } catch (_) {}
      resolve();
    }
  });
}

export function loadDraftsFromIDB(renderUI = true) {
  return new Promise(resolve => {
    if (!dbInstance) {
      loadDraftsStoreFallback();
      if (renderUI) renderProjectModal();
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
        if (renderUI) renderProjectModal();
        resolve(drafts);
      };
      req.onerror = () => {
        loadDraftsStoreFallback();
        if (renderUI) renderProjectModal();
        resolve(drafts);
      };
    } catch {
      loadDraftsStoreFallback();
      if (renderUI) renderProjectModal();
      resolve(drafts);
    }
  });
}

function loadDraftsStoreFallback() {
  try {
    const d = JSON.parse(localStorage.getItem('fsm_studio_drafts_v2'));
    if (d?.items) drafts = d;
  } catch {}
}

function setDraftDot(saved) {
  const dot = document.getElementById('draft-dot');
  if (dot) dot.className = `w-2 h-2 rounded-full ${saved ? 'bg-emerald-500' : 'bg-amber-400'}`;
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
