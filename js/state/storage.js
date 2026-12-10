/*
 * FSM-studio - IndexedDB Storage & BroadcastChannel Sync
 */
import { appState } from './model.js';
import { waitForTransaction } from './idb-transaction.js';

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
let renderProjectList = null;

export function setProjectListRenderer(renderer) {
  if (typeof renderer !== 'function') throw new TypeError('Project list renderer must be a function.');
  renderProjectList = renderer;
}

export function reportStorageError(message, error) {
  console.error(message, error);
  window.dispatchEvent(new CustomEvent('fsm-studio:storage-error', { detail: { message, error } }));
}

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
      waitForTransaction(transaction, 'Could not read saved projects.').then(() => resolve(records), reject);
    } catch (error) {
      reject(error);
    }
  });
}

function writeDraftRecords(database, records) {
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  const store = transaction.objectStore(STORE_NAME);
  records.forEach(record => {
    store.put(record);
  });
  return waitForTransaction(transaction, 'Could not migrate saved projects.');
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
            reportStorageError('Could not migrate projects from the previous product database.', error);
            database.close();
            dbInstance = null;
            resolve(null);
          });
      };
      req.onerror = () => {
        reportStorageError('Could not open the project database.', req.error);
        dbInstance = null;
        resolve(null);
      };
      req.onblocked = () => {
        reportStorageError('Opening the project database is blocked by another tab.', req.error);
        dbInstance = null;
        resolve(null);
      };
    } catch (error) {
      reportStorageError('Could not initialize the project database.', error);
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
  } catch (error) {
    reportStorageError('Could not migrate browser-saved projects into IndexedDB.', error);
  }
}

async function saveDraftToIDB(draft) {
  if (!dbInstance) {
    drafts.items[draft.id] = draft;
    localStorage.setItem('fsm_studio_drafts_v2', JSON.stringify(drafts));
    return;
  }
  const transaction = dbInstance.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).put(draft);
  await waitForTransaction(transaction, 'Could not save the project.');
}

export async function deleteDraftFromIDB(id) {
  if (!dbInstance) {
    delete drafts.items[id];
    localStorage.setItem('fsm_studio_drafts_v2', JSON.stringify(drafts));
    return;
  }
  const transaction = dbInstance.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).delete(id);
  await waitForTransaction(transaction, 'Could not delete the project.');
}

export async function loadDraftsFromIDB(renderUI = true) {
  if (!dbInstance) {
    loadDraftsStoreFallback();
    if (renderUI) {
      if (!renderProjectList) throw new Error('Project list renderer has not been initialized.');
      renderProjectList();
    }
    return drafts;
  }
  try {
    const transaction = dbInstance.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).getAll();
    let records = [];
    request.onsuccess = () => {
      records = Array.isArray(request.result) ? request.result : [];
    };
    await waitForTransaction(transaction, 'Could not load saved projects.');
    const items = {};
    records.forEach(draft => {
      items[draft.id] = draft;
    });
    drafts.items = items;
    if (!drafts.currentId || !drafts.items[drafts.currentId]) {
      drafts.currentId = latestDraftId();
    }
  } catch (error) {
    reportStorageError('Could not load saved projects from IndexedDB; trying browser storage.', error);
    loadDraftsStoreFallback();
  }
  if (renderUI) {
    if (!renderProjectList) throw new Error('Project list renderer has not been initialized.');
    renderProjectList();
  }
  return drafts;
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
    try {
      await saveDraftToIDB(cur);
    } catch (error) {
      setDraftDot(false);
      throw error;
    }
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
  persistDrafts().catch(error => {
    reportStorageError('Could not save the current project.', error);
  });
}
window.addEventListener('pagehide', flushDraft);
