    /********************************************************************
     * 1. COLOR SWATCH PALETTES & FAVORITES STORAGE
     ********************************************************************/
    const FILL_SWATCHES = [
      '#FFFFFF', '#F8FAFC', '#EFF6FF', '#EEF2FF', '#F0FDF4',
      '#FEFCE8', '#FFF7ED', '#FEF2F2', '#FDF4FF', '#F0FDFA'
    ];
    const STROKE_AND_ARROW_SWATCHES = [
      '#0F172A', '#334155', '#2563EB', '#4F46E5', '#7C3AED',
      '#DB2777', '#DC2626', '#EA580C', '#16A34A', '#0D9488'
    ];
    const FAV_COLORS_KEY = 'moore_studio_fav_colors';

    function getFavoriteColors() {
      try {
        const list = JSON.parse(localStorage.getItem(FAV_COLORS_KEY));
        return Array.isArray(list) ? list : [];
      } catch (e) {
        return [];
      }
    }

    function saveFavoriteColors(list) {
      try {
        localStorage.setItem(FAV_COLORS_KEY, JSON.stringify(list));
      } catch (e) {}
    }

    // Local fallback keeps app.js usable even if the core scripts fail to load.
    const escapeHtml = (window.MooreCore && window.MooreCore.escapeHtml)
      ? window.MooreCore.escapeHtml
      : value => String(value === undefined || value === null ? '' : value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');

    /********************************************************************
     * 2. APPLICATION STATE & RETROCOMPATIBLE NORMALIZATION
     ********************************************************************/
    const appState = {
      mode: 'select', // 'select' | 'add-state' | 'connect' | 'pan'
      snapToGrid: true,
      gridSize: 25,
      gridMode: 'lines', // 'lines' | 'dots' | 'none'
      smartGuides: true,
      defaultFormat: 'split',
      defaultRadius: 38,
      defaultLabelSize: 13.5,
      view: {
        x: 0,
        y: 0,
        scale: 1
      },
      selectedStateId: null,
      selectedTransId: null,
      selectedAnnId: null,
      selIds: new Set(),
      selTransIds: new Set(),
      selAnnIds: new Set(),
      multi: false,
      connectOriginId: null,
      eyedropperActive: false,
      minimapVisible: true,
      historyDrawerOpen: false,
      presentationActive: false,
      presentationIndex: 0,
      tabletMode: false,
      tabletModeOverride: undefined,
      hasPen: false,
      states: [],
      transitions: [],
      annotations: [],
      savedViews: []
    };

    const stateMap = new Map();
    function rebuildStateMap() {
      stateMap.clear();
      appState.states.forEach(s => stateMap.set(s.id, s));
    }

    function normalizeProjectData(states = [], transitions = [], annotations = [], savedViews = []) {
      const normStates = (states || []).map((s, idx) => ({
        id: s.id || uid('st'),
        name: s.name !== undefined ? String(s.name) : `q${idx}`,
        output: s.output !== undefined ? String(s.output) : '0',
        x: typeof s.x === 'number' ? s.x : 200 + idx * 120,
        y: typeof s.y === 'number' ? s.y : 250,
        r: typeof s.r === 'number' ? Math.min(95, Math.max(26, s.r)) : 38,
        format: s.format === 'inline' ? 'inline' : 'split',
        isInitial: !!s.isInitial,
        initialDir: ['left', 'top', 'right', 'bottom'].includes(s.initialDir) ? s.initialDir : 'left',
        isFinal: !!s.isFinal,
        fill: s.fill || '#FFFFFF',
        stroke: s.stroke || '#1E293B',
        textColor: s.textColor || '#0F172A'
      }));

      const normTransitions = (transitions || []).map(t => ({
        id: t.id || uid('tr'),
        from: t.from,
        to: t.to,
        label: t.label !== undefined ? String(t.label) : '',
        cxOffset: typeof t.cxOffset === 'number' ? t.cxOffset : 0,
        cyOffset: typeof t.cyOffset === 'number' ? t.cyOffset : 0,
        loopAngle: typeof t.loopAngle === 'number' ? t.loopAngle : -Math.PI / 2,
        loopDist: typeof t.loopDist === 'number' ? t.loopDist : 96,
        labelDx: typeof t.labelDx === 'number' ? t.labelDx : 0,
        labelDy: typeof t.labelDy === 'number' ? t.labelDy : 0,
        labelSize: typeof t.labelSize === 'number' ? Math.min(32, Math.max(10, t.labelSize)) : 13.5,
        color: t.color || '#1E293B',
        strokeWidth: typeof t.strokeWidth === 'number' ? t.strokeWidth : 2.5,
        dashed: !!t.dashed
      }));

      const normAnnotations = (annotations || []).map((a, idx) => ({
        id: a.id || uid('ann'),
        type: ['group-box', 'sticky', 'text', 'shape'].includes(a.type) ? a.type : 'sticky',
        x: typeof a.x === 'number' ? a.x : 100,
        y: typeof a.y === 'number' ? a.y : 100,
        width: typeof a.width === 'number' ? Math.max(60, a.width) : 220,
        height: typeof a.height === 'number' ? Math.max(40, a.height) : 160,
        title: a.title !== undefined ? String(a.title) : `Grupo ${idx + 1}`,
        text: a.text !== undefined ? String(a.text) : '',
        fill: a.fill || (a.type === 'sticky' ? '#FEF9C3' : a.type === 'group-box' ? 'rgba(99, 102, 241, 0.05)' : '#FFFFFF'),
        stroke: a.stroke || (a.type === 'sticky' ? '#FACC15' : a.type === 'group-box' ? '#6366F1' : '#64748B'),
        strokeWidth: typeof a.strokeWidth === 'number' ? a.strokeWidth : 1.5,
        dashed: a.dashed !== undefined ? !!a.dashed : (a.type === 'group-box'),
        fontSize: typeof a.fontSize === 'number' ? a.fontSize : 14,
        shapeType: ['rect', 'ellipse', 'diamond'].includes(a.shapeType) ? a.shapeType : 'rect',
        collapsed: !!a.collapsed,
        memberIds: Array.isArray(a.memberIds) ? a.memberIds : []
      }));

      const normSavedViews = (savedViews || []).map((v, idx) => ({
        id: v.id || uid('view'),
        name: v.name !== undefined ? String(v.name) : `Vista ${idx + 1}`,
        x: typeof v.x === 'number' ? v.x : 0,
        y: typeof v.y === 'number' ? v.y : 0,
        scale: typeof v.scale === 'number' ? v.scale : 1,
        collapsedGroups: Array.isArray(v.collapsedGroups) ? v.collapsedGroups : []
      }));

      return {
        states: normStates,
        transitions: normTransitions,
        annotations: normAnnotations,
        savedViews: normSavedViews
      };
    }

    /********************************************************************
     * 2b. INDEXEDDB STORAGE (MooreStudioDB) & BROADCASTCHANNEL SYNC
     ********************************************************************/
    let drafts = { currentId: null, items: {} };
    let saveTimer = null;

    const DB_NAME = 'MooreStudioDB';
    const DB_VERSION = 1;
    const STORE_NAME = 'drafts';
    let dbInstance = null;
    let broadcastChannel = null;

    try {
      if ('BroadcastChannel' in window) {
        broadcastChannel = new BroadcastChannel('moore_studio_channel');
        broadcastChannel.onmessage = (ev) => {
          if (ev.data && ev.data.type === 'DRAFTS_UPDATED') {
            loadDraftsFromIDB(false);
          }
        };
      }
    } catch(e) {}

    function initIndexedDB() {
      return new Promise((resolve) => {
        // Any failure (missing API, blocked store, SecurityError in private mode)
        // must degrade gracefully to the synchronous localStorage fallback.
        try {
          if (!('indexedDB' in window) || !window.indexedDB) {
            dbInstance = null;
            resolve(null);
            return;
          }
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
          };
          req.onsuccess = (e) => {
            dbInstance = e.target.result;
            resolve(dbInstance);
          };
          req.onerror = () => { dbInstance = null; resolve(null); };
          req.onblocked = () => { dbInstance = null; resolve(null); };
        } catch (err) {
          dbInstance = null;
          resolve(null);
        }
      });
    }

    async function migrateLocalStorageToIDB() {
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
      } catch (e) {}
    }

    function saveDraftToIDB(draft) {
      return new Promise((resolve) => {
        if (!dbInstance) {
          try {
            drafts.items[draft.id] = draft;
            localStorage.setItem('moore_studio_drafts_v2', JSON.stringify(drafts));
          } catch(e) {}
          resolve();
          return;
        }
        try {
          const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          store.put(draft);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (e) {
          try {
            drafts.items[draft.id] = draft;
            localStorage.setItem('moore_studio_drafts_v2', JSON.stringify(drafts));
          } catch (_) {}
          resolve();
        }
      });
    }

    function deleteDraftFromIDB(id) {
      return new Promise((resolve) => {
        if (!dbInstance) {
          delete drafts.items[id];
          try { localStorage.setItem('moore_studio_drafts_v2', JSON.stringify(drafts)); } catch(e) {}
          resolve();
          return;
        }
        try {
          const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          store.delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (e) {
          delete drafts.items[id];
          try { localStorage.setItem('moore_studio_drafts_v2', JSON.stringify(drafts)); } catch (_) {}
          resolve();
        }
      });
    }

    function loadDraftsFromIDB(renderUI = true) {
      return new Promise((resolve) => {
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
            (req.result || []).forEach(d => { items[d.id] = d; });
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
        } catch (e) {
          loadDraftsStoreFallback();
          if (renderUI) renderProjectModal();
          resolve(drafts);
        }
      });
    }

    function loadDraftsStoreFallback() {
      try {
        const d = JSON.parse(localStorage.getItem('moore_studio_drafts_v2'));
        if (d && d.items) drafts = d;
      } catch (e) {}
    }

    function setDraftDot(saved) {
      const dot = document.getElementById('draft-dot');
      if (dot) dot.className = 'w-2 h-2 rounded-full ' + (saved ? 'bg-emerald-500' : 'bg-amber-400');
    }

    async function persistDrafts() {
      const cur = drafts.items[drafts.currentId];
      if (cur) {
        await saveDraftToIDB(cur);
        setDraftDot(true);
        if (broadcastChannel) {
          broadcastChannel.postMessage({ type: 'DRAFTS_UPDATED', id: drafts.currentId });
        }
      }
    }

    function autoSaveToStorage() {
      setDraftDot(false);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(flushDraft, 500);
    }

    function flushDraft() {
      clearTimeout(saveTimer);
      const d = drafts.items[drafts.currentId];
      if (!d) return;
      d.states = appState.states;
      d.transitions = appState.transitions;
      d.annotations = appState.annotations;
      d.savedViews = appState.savedViews;
      d.view = appState.view;
      d.updated = Date.now();
      persistDrafts();
    }
    window.addEventListener('pagehide', flushDraft);

    /********************************************************************
     * 2c. ATOMIC TRANSACTIONS & VISUAL DELTA HISTORY ENGINE
     ********************************************************************/
    const historyStack = {
      steps: [],
      currentIndex: -1,
      maxSize: 45
    };

    let activeTransaction = null;

    function beginHistoryTransaction(actionName) {
      if (activeTransaction) return;
      activeTransaction = {
        name: actionName,
        snapshotBefore: takeStateSnapshot()
      };
    }

    function commitHistoryTransaction(actionNameOverride) {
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

    function abortHistoryTransaction() {
      activeTransaction = null;
    }

    function takeStateSnapshot() {
      return JSON.stringify({
        states: appState.states,
        transitions: appState.transitions,
        annotations: appState.annotations
      });
    }

    function generateMiniSvgThumb() {
      if (appState.states.length === 0 && appState.annotations.length === 0) {
        return '<svg viewBox="0 0 80 50" class="w-full h-full bg-slate-50 dark:bg-slate-800 rounded"><text x="40" y="27" text-anchor="middle" font-size="8" fill="#94a3b8">Vacío</text></svg>';
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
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
      minX -= pad; minY -= pad; maxX += pad; maxY += pad;
      const w = Math.max(10, maxX - minX);
      const h = Math.max(10, maxY - minY);

      let svgParts = [`<svg viewBox="${minX} ${minY} ${w} ${h}" class="w-full h-full bg-slate-50 dark:bg-slate-800 rounded">`];
      appState.annotations.forEach(a => {
        if (a.type === 'group-box') {
          svgParts.push(`<rect x="${a.x}" y="${a.y}" width="${a.width}" height="${a.height}" fill="rgba(99,102,241,0.12)" stroke="#6366F1" stroke-width="2" rx="6" />`);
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
        svgParts.push(`<circle cx="${s.x}" cy="${s.y}" r="${s.r || 38}" fill="#FFFFFF" stroke="#4F46E5" stroke-width="3" />`);
      });
      svgParts.push('</svg>');
      return svgParts.join('');
    }

    function pushHistoryStep(actionName, explicitSnapshot) {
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
      const norm = normalizeProjectData(parsed.states, parsed.transitions, parsed.annotations, appState.savedViews);
      appState.states = norm.states;
      appState.transitions = norm.transitions;
      appState.annotations = norm.annotations;
      rebuildStateMap();
      clearSelection();
      renderAll();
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

    function undo() {
      if (historyStack.currentIndex <= 0) return;
      jumpToHistoryIndex(historyStack.currentIndex - 1, 'undo');
    }

    function redo() {
      if (historyStack.currentIndex >= historyStack.steps.length - 1) return;
      jumpToHistoryIndex(historyStack.currentIndex + 1, 'redo');
    }

    function updateUndoRedoButtons() {
      const canUndo = historyStack.currentIndex > 0;
      const canRedo = historyStack.currentIndex < historyStack.steps.length - 1;
      const btnUndo = document.getElementById('btn-undo');
      const btnRedo = document.getElementById('btn-redo');

      btnUndo.disabled = !canUndo;
      btnRedo.disabled = !canRedo;

      const undoAction = canUndo ? historyStack.steps[historyStack.currentIndex].name : '';
      const redoAction = canRedo ? historyStack.steps[historyStack.currentIndex + 1].name : '';

      btnUndo.title = canUndo ? `Deshacer: ${undoAction} (Ctrl+Z)` : 'Deshacer (Ctrl+Z)';
      btnRedo.title = canRedo ? `Rehacer: ${redoAction} (Ctrl+Y)` : 'Rehacer (Ctrl+Y)';
    }

    /********************************************************************
     * 3. DOM ELEMENTS & INITIALIZATION
     ********************************************************************/
    const svg = document.getElementById('main-svg');
    const viewport = document.getElementById('viewport');
    const gridTransformLayer = document.getElementById('grid-transform-layer');
    const infiniteGridRect = document.getElementById('infinite-grid-rect');
    const annotationsBackLayer = document.getElementById('annotations-back-layer');
    const transitionsLayer = document.getElementById('transitions-layer');
    const tempConnectionLayer = document.getElementById('temp-connection-layer');
    const statesLayer = document.getElementById('states-layer');
    const annotationsFrontLayer = document.getElementById('annotations-front-layer');
    const handlesLayer = document.getElementById('handles-layer');
    const smartGuidesLayer = document.getElementById('smart-guides-layer');
    const svgDefs = document.getElementById('svg-defs');

    function showToast(msg) {
      const toast = document.getElementById('toast');
      document.getElementById('toast-msg').textContent = msg;
      toast.classList.remove('opacity-0');
      toast.classList.add('opacity-100');
      clearTimeout(window.__toastTimer);
      window.__toastTimer = setTimeout(() => {
        toast.classList.remove('opacity-100');
        toast.classList.add('opacity-0');
      }, 2200);
    }

    /********************************************************************
     * 4. COORDINATE CONVERSIONS & MATH HELPERS
     ********************************************************************/
    function screenToWorld(clientX, clientY) {
      const rect = svg.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: (sx - appState.view.x) / appState.view.scale,
        y: (sy - appState.view.y) / appState.view.scale
      };
    }

    function snapValue(val) {
      if (!appState.snapToGrid) return Math.round(val);
      return Math.round(val / appState.gridSize) * appState.gridSize;
    }

    function uid(prefix = 'id') {
      return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
    }

    function ensureArrowMarker(color) {
      const cleanHex = color.replace(/[^a-zA-Z0-9]/g, '');
      const markerId = `arrow_${cleanHex}`;
      if (!document.getElementById(markerId)) {
        const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
        marker.setAttribute('id', markerId);
        marker.setAttribute('viewBox', '0 0 12 12');
        marker.setAttribute('refX', '9.5');
        marker.setAttribute('refY', '6');
        marker.setAttribute('markerWidth', '7');
        marker.setAttribute('markerHeight', '7');
        marker.setAttribute('orient', 'auto-start-reverse');

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M 1 1.5 L 10.5 6 L 1 10.5 L 3.2 6 Z');
        path.setAttribute('fill', color);
        marker.appendChild(path);
        svgDefs.appendChild(marker);
      }
      return `url(#${markerId})`;
    }

    /********************************************************************
     * 4b. COLOR HELPERS & DARK-MODE INK MAPPING
     ********************************************************************/
    let exporting = false;
    const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
    function hexToRgb(hex) {
      let s = String(hex || '#000000').replace('#', '');
      if (s.length === 3) s = s.split('').map(c => c + c).join('');
      const n = parseInt(s, 16) || 0;
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function rgbToHex(r, g, b) {
      return '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
    }
    function lum(c) { return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }
    function mixHex(a, b, t) { const A = hexToRgb(a), B = hexToRgb(b); return rgbToHex(...A.map((v, i) => v + (B[i] - v) * t)); }
    function isDark() { return !exporting && document.documentElement.classList.contains('dark'); }
    function ink(c) {
      if (!isDark() || !HEX_RE.test(c)) return c;
      const rgb = hexToRgb(c);
      if (lum(rgb) > 0.45) return c;
      return (Math.max(...rgb) - Math.min(...rgb)) < 45 ? '#E2E8F0' : mixHex(c, '#FFFFFF', 0.55);
    }
    function fillInk(c) {
      if (!isDark() || !HEX_RE.test(c)) return c;
      return lum(hexToRgb(c)) > 0.45 ? mixHex(c, '#0F172A', 0.82) : c;
    }

    /********************************************************************
     * 4c. SMART GUIDES CALCULATION & ALIGNMENT SNAPPING
     ********************************************************************/
    let activeGuides = [];

    function computeSmartGuides(targetId, currentX, currentY, halfW, halfH) {
      if (!appState.smartGuides) return { snappedX: currentX, snappedY: currentY, guides: [] };
      const threshold = 6;
      let snappedX = currentX;
      let snappedY = currentY;
      const guides = [];

      const xTargets = [];
      const yTargets = [];

      appState.states.forEach(s => {
        if (s.id === targetId || isStateInCollapsedGroup(s.id)) return;
        const sr = s.r || 38;
        xTargets.push({ val: s.x, min: s.y - sr, max: s.y + sr });
        xTargets.push({ val: s.x - sr, min: s.y - sr, max: s.y + sr });
        xTargets.push({ val: s.x + sr, min: s.y - sr, max: s.y + sr });

        yTargets.push({ val: s.y, min: s.x - sr, max: s.x + sr });
        yTargets.push({ val: s.y - sr, min: s.x - sr, max: s.x + sr });
        yTargets.push({ val: s.y + sr, min: s.x - sr, max: s.x + sr });
      });

      appState.annotations.forEach(a => {
        if (a.id === targetId) return;
        const bounds = a.collapsed ? getCollapsedGroupPillBounds(a) : { w: a.width || 200, h: a.height || 140, cx: a.x + (a.width||200)/2, cy: a.y + (a.height||140)/2 };
        const aw = bounds.w;
        const ah = bounds.h;
        const acx = bounds.cx;
        const acy = bounds.cy;

        xTargets.push({ val: a.x, min: a.y, max: a.y + ah });
        xTargets.push({ val: acx, min: a.y, max: a.y + ah });
        xTargets.push({ val: a.x + aw, min: a.y, max: a.y + ah });

        yTargets.push({ val: a.y, min: a.x, max: a.x + aw });
        yTargets.push({ val: acy, min: a.x, max: a.x + aw });
        yTargets.push({ val: a.y + ah, min: a.x, max: a.x + aw });
      });

      const testX = [
        { val: currentX, offset: 0 },
        { val: currentX - halfW, offset: -halfW },
        { val: currentX + halfW, offset: halfW }
      ];

      for (const t of testX) {
        for (const target of xTargets) {
          if (Math.abs(t.val - target.val) <= threshold) {
            snappedX = target.val - t.offset;
            guides.push({
              type: 'v',
              pos: target.val,
              from: Math.min(currentY - halfH, target.min) - 20,
              to: Math.max(currentY + halfH, target.max) + 20
            });
            break;
          }
        }
        if (guides.some(g => g.type === 'v')) break;
      }

      const testY = [
        { val: currentY, offset: 0 },
        { val: currentY - halfH, offset: -halfH },
        { val: currentY + halfH, offset: halfH }
      ];

      for (const t of testY) {
        for (const target of yTargets) {
          if (Math.abs(t.val - target.val) <= threshold) {
            snappedY = target.val - t.offset;
            guides.push({
              type: 'h',
              pos: target.val,
              from: Math.min(currentX - halfW, target.min) - 20,
              to: Math.max(currentX + halfW, target.max) + 20
            });
            break;
          }
        }
        if (guides.some(g => g.type === 'h')) break;
      }

      return { snappedX, snappedY, guides };
    }

    /********************************************************************
     * 5. GEOMETRY CACHE & DYNAMIC COLLAPSED GROUP BOX SIZING
     ********************************************************************/
    const geometryCache = new Map();
    const GEOM_CACHE_MAX = 4000;
    const _geomSet = geometryCache.set.bind(geometryCache);
    geometryCache.set = (k, v) => {
      if (geometryCache.size >= GEOM_CACHE_MAX) geometryCache.clear();
      return _geomSet(k, v);
    };

    function isPointInsideBox(px, py, box) {
      const w = box.width || 220;
      const h = box.height || 160;
      return px >= box.x && px <= box.x + w && py >= box.y && py <= box.y + h;
    }

    function isStateMemberOfGroup(stateId, group) {
      if (!group || group.type !== 'group-box') return false;
      if (Array.isArray(group.memberIds) && group.memberIds.length > 0) {
        return group.memberIds.includes(stateId);
      }
      const st = stateMap.get(stateId);
      return st ? isPointInsideBox(st.x, st.y, group) : false;
    }

    function getGroupMemberStates(group) {
      if (!group || group.type !== 'group-box') return [];
      if (Array.isArray(group.memberIds) && group.memberIds.length > 0) {
        return appState.states.filter(s => group.memberIds.includes(s.id));
      }
      return appState.states.filter(s => isPointInsideBox(s.x, s.y, group));
    }

    function getContainingCollapsedGroup(stateId) {
      const st = stateMap.get(stateId);
      if (!st) return null;
      for (const ann of appState.annotations) {
        if (ann.type === 'group-box' && ann.collapsed) {
          if (isStateMemberOfGroup(stateId, ann)) {
            return ann;
          }
        }
      }
      return null;
    }

    function isStateInCollapsedGroup(stateId) {
      return getContainingCollapsedGroup(stateId) !== null;
    }

    function getCollapsedGroupPillBounds(group) {
      const containedCount = getGroupMemberStates(group).length;
      const labelText = `📦 ${group.title || 'Subdiagrama'} (${containedCount})`;
      const fs = Math.min(48, Math.max(10, group.fontSize || 12));
      const w = Math.max(180, Math.round(labelText.length * fs * 0.66 + 48));
      const h = Math.max(42, Math.round(fs * 1.7 + 14));
      return {
        cx: group.x + w / 2,
        cy: group.y + h / 2,
        w,
        h,
        r: h / 2
      };
    }

    function computeTransitionGeometry(t) {
      const gSourceGroup = getContainingCollapsedGroup(t.from);
      const gTargetGroup = getContainingCollapsedGroup(t.to);

      if (gSourceGroup && gTargetGroup && gSourceGroup.id === gTargetGroup.id) {
        return null;
      }

      const rawSource = stateMap.get(t.from);
      const rawTarget = stateMap.get(t.to);
      if (!rawSource || !rawTarget) return null;

      const source = gSourceGroup ? {
        id: gSourceGroup.id,
        x: getCollapsedGroupPillBounds(gSourceGroup).cx,
        y: getCollapsedGroupPillBounds(gSourceGroup).cy,
        r: 25,
        isGroup: true
      } : rawSource;

      const target = gTargetGroup ? {
        id: gTargetGroup.id,
        x: getCollapsedGroupPillBounds(gTargetGroup).cx,
        y: getCollapsedGroupPillBounds(gTargetGroup).cy,
        r: 25,
        isGroup: true
      } : rawTarget;

      const cacheKey = `${t.id}_${source.x}_${source.y}_${source.r}_${target.x}_${target.y}_${target.r}_${t.cxOffset}_${t.cyOffset}_${t.loopAngle}_${t.loopDist}_${t.labelDx}_${t.labelDy}_${t.labelSize}`;
      if (geometryCache.has(cacheKey)) {
        return geometryCache.get(cacheKey);
      }

      const fontSize = typeof t.labelSize === 'number' ? t.labelSize : 13.5;
      const labelStr = t.label !== undefined ? String(t.label) : '';
      const charW = fontSize * 0.66;
      const pillWidth = Math.max(fontSize * 1.75, labelStr.length * charW + fontSize * 1.05);
      const pillHeight = Math.max(20, fontSize * 1.65);

      if (source.id === target.id) {
        const theta = typeof t.loopAngle === 'number' ? t.loopAngle : -Math.PI / 2;
        const d = typeof t.loopDist === 'number' ? t.loopDist : 96;
        const r = source.r || 38;

        const alpha = 0.52;
        const t1 = theta - alpha;
        const t2 = theta + alpha;

        const sx = source.x + r * Math.cos(t1);
        const sy = source.y + r * Math.sin(t1);
        const ex = source.x + r * Math.cos(t2);
        const ey = source.y + r * Math.sin(t2);

        const apexX = source.x + d * Math.cos(theta);
        const apexY = source.y + d * Math.sin(theta);

        const spread = d * 0.42;
        const normalX = -Math.sin(theta);
        const normalY = Math.cos(theta);

        const c1x = apexX - normalX * spread;
        const c1y = apexY - normalY * spread;
        const c2x = apexX + normalX * spread;
        const c2y = apexY + normalY * spread;

        const pathData = `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${ex} ${ey}`;
        const labelX = apexX + (t.labelDx || 0);
        const labelY = apexY + (t.labelDy || 0);

        const geom = {
          sx, sy, ex, ey,
          handleX: apexX,
          handleY: apexY,
          c1x, c1y, c2x, c2y,
          labelX, labelY,
          pillWidth, pillHeight, fontSize,
          pathData, isLoop: true
        };
        geometryCache.set(cacheKey, geom);
        return geom;
      }

      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const midX = (source.x + target.x) / 2;
      const midY = (source.y + target.y) / 2;

      const cx = midX + (t.cxOffset || 0);
      const cy = midY + (t.cyOffset || 0);

      const sAngle = Math.atan2(cy - source.y, cx - source.x);
      const sx = source.x + (source.r || 38) * Math.cos(sAngle);
      const sy = source.y + (source.r || 38) * Math.sin(sAngle);

      const tAngle = Math.atan2(cy - target.y, cx - target.x);
      const ex = target.x + (target.r || 38) * Math.cos(tAngle);
      const ey = target.y + (target.r || 38) * Math.sin(tAngle);

      const pathData = `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`;

      const curveMidX = 0.25 * sx + 0.5 * cx + 0.25 * ex;
      const curveMidY = 0.25 * sy + 0.5 * cy + 0.25 * ey;

      const labelX = curveMidX + (t.labelDx || 0);
      const labelY = curveMidY + (t.labelDy || 0);

      const geom = {
        sx, sy, ex, ey,
        handleX: cx,
        handleY: cy,
        labelX, labelY,
        pillWidth, pillHeight, fontSize,
        pathData, isLoop: false
      };
      geometryCache.set(cacheKey, geom);
      return geom;
    }


    /********************************************************************
     * 6. RAF-BASED INCREMENTAL SVG RENDERING ENGINE
     ********************************************************************/
    let renderScheduled = false;

    function scheduleRender() {
      if (renderScheduled) return;
      renderScheduled = true;
      requestAnimationFrame(() => {
        renderScheduled = false;
        renderAll();
      });
    }

    function updateViewportTransform() {
      const { x, y, scale } = appState.view;
      viewport.setAttribute('transform', `translate(${x}, ${y}) scale(${scale})`);
      gridTransformLayer.setAttribute('transform', `translate(${x}, ${y}) scale(${scale})`);
      document.getElementById('btn-zoom-reset').textContent = `${Math.round(scale * 100)}%`;
      renderMinimap();
    }

    function applyGridMode() {
      if (appState.gridMode === 'lines') {
        infiniteGridRect.setAttribute('fill', 'url(#major-grid)');
        infiniteGridRect.style.display = 'block';
        document.getElementById('icon-grid-cycle').setAttribute('data-lucide', 'grid');
        document.getElementById('btn-grid-cycle').title = 'Estilo de grilla: Líneas (clic para cambiar a Puntos)';
      } else if (appState.gridMode === 'dots') {
        infiniteGridRect.setAttribute('fill', 'url(#dots-grid)');
        infiniteGridRect.style.display = 'block';
        document.getElementById('icon-grid-cycle').setAttribute('data-lucide', 'circle-dot');
        document.getElementById('btn-grid-cycle').title = 'Estilo de grilla: Puntos (clic para ocultar)';
      } else {
        infiniteGridRect.style.display = 'none';
        document.getElementById('icon-grid-cycle').setAttribute('data-lucide', 'grid-2x2-x');
        document.getElementById('btn-grid-cycle').title = 'Estilo de grilla: Sin grilla (clic para Líneas)';
      }
      lucide.createIcons();
    }

    function renderAll() {
      updateViewportTransform();
      renderAnnotations();
      renderTransitions();
      renderStates();
      renderHandles();
      renderSmartGuides();
      syncInspectorUI();
    }

    function renderSmartGuides() {
      smartGuidesLayer.innerHTML = '';
      if (!appState.smartGuides || activeGuides.length === 0) return;

      activeGuides.forEach(g => {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        if (g.type === 'v') {
          line.setAttribute('x1', g.pos);
          line.setAttribute('y1', g.from);
          line.setAttribute('x2', g.pos);
          line.setAttribute('y2', g.to);
        } else {
          line.setAttribute('x1', g.from);
          line.setAttribute('y1', g.pos);
          line.setAttribute('x2', g.to);
          line.setAttribute('y2', g.pos);
        }
        line.setAttribute('class', 'smart-guide-line');
        smartGuidesLayer.appendChild(line);
      });
    }

    function renderAnnotations() {
      annotationsBackLayer.innerHTML = '';
      annotationsFrontLayer.innerHTML = '';

      appState.annotations.forEach(ann => {
        const isSelected = !exporting && appState.selAnnIds.has(ann.id);
        const strokeColor = ink(ann.stroke || '#6366F1');
        const fillColor = fillInk(ann.fill || '#FFFFFF');
        const targetLayer = (ann.type === 'sticky' || ann.type === 'text') ? annotationsFrontLayer : annotationsBackLayer;

        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.dataset.annId = ann.id;
        g.setAttribute('class', 'cursor-pointer');

        if (ann.type === 'group-box') {
          if (ann.collapsed) {
            // Dynamic width based on label text length
            const bounds = getCollapsedGroupPillBounds(ann);
            const pillW = bounds.w;
            const pillH = bounds.h;
            const containedCount = getGroupMemberStates(ann).length;
            const groupFontSize = Math.min(48, Math.max(10, ann.fontSize || 12));

            if (isSelected) {
              const halo = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
              halo.setAttribute('x', ann.x - 3);
              halo.setAttribute('y', ann.y - 3);
              halo.setAttribute('width', pillW + 6);
              halo.setAttribute('height', pillH + 6);
              halo.setAttribute('rx', '14');
              halo.setAttribute('fill', 'none');
              halo.setAttribute('stroke', '#6366F1');
              halo.setAttribute('stroke-width', '2.5');
              halo.setAttribute('stroke-opacity', '0.4');
              g.appendChild(halo);
            }

            const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            rect.setAttribute('x', ann.x);
            rect.setAttribute('y', ann.y);
            rect.setAttribute('width', pillW);
            rect.setAttribute('height', pillH);
            rect.setAttribute('rx', '12');
            rect.setAttribute('fill', isDark() ? '#1E293B' : '#EEF2FF');
            rect.setAttribute('stroke', strokeColor);
            rect.setAttribute('stroke-width', '2');
            rect.dataset.annId = ann.id;
            g.appendChild(rect);

            // Expand [+] Button
            const btnExpand = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            btnExpand.setAttribute('x', ann.x + 18);
            btnExpand.setAttribute('y', ann.y + pillH / 2);
            btnExpand.setAttribute('text-anchor', 'middle');
            btnExpand.setAttribute('dominant-baseline', 'central');
            btnExpand.setAttribute('font-size', '15');
            btnExpand.setAttribute('font-weight', 'bold');
            btnExpand.setAttribute('fill', strokeColor);
            btnExpand.setAttribute('class', 'cursor-pointer hover:opacity-80 select-none');
            btnExpand.textContent = '[+]';
            btnExpand.dataset.annAction = 'toggle-fold';
            btnExpand.dataset.annId = ann.id;
            g.appendChild(btnExpand);

            // Group Title + State count with dynamic length support
            const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            text.setAttribute('x', ann.x + 36);
            text.setAttribute('y', ann.y + pillH / 2);
            text.setAttribute('dominant-baseline', 'central');
            text.setAttribute('font-size', groupFontSize);
            text.setAttribute('font-weight', '600');
            text.setAttribute('fill', ink('#1E293B'));
            text.setAttribute('class', 'cursor-pointer');
            text.textContent = `📦 ${ann.title} (${containedCount})`;
            text.dataset.annAction = 'edit-title';
            text.dataset.annId = ann.id;
            g.appendChild(text);

          } else {
            // Unfolded Subdiagram Box
            const w = ann.width || 240;
            const h = ann.height || 180;
            const groupFontSize = Math.min(48, Math.max(10, ann.fontSize || 12));
            const headerH = Math.max(32, Math.round(groupFontSize * 1.7 + 8));

            if (isSelected) {
              const halo = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
              halo.setAttribute('x', ann.x - 3);
              halo.setAttribute('y', ann.y - 3);
              halo.setAttribute('width', w + 6);
              halo.setAttribute('height', h + 6);
              halo.setAttribute('rx', '12');
              halo.setAttribute('fill', 'none');
              halo.setAttribute('stroke', '#6366F1');
              halo.setAttribute('stroke-width', '2');
              halo.setAttribute('stroke-opacity', '0.4');
              g.appendChild(halo);
            }

            const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            rect.setAttribute('x', ann.x);
            rect.setAttribute('y', ann.y);
            rect.setAttribute('width', w);
            rect.setAttribute('height', h);
            rect.setAttribute('rx', '10');
            rect.setAttribute('fill', isDark() ? 'rgba(30, 41, 59, 0.45)' : (ann.fill || 'rgba(99, 102, 241, 0.05)'));
            rect.setAttribute('stroke', strokeColor);
            rect.setAttribute('stroke-width', ann.strokeWidth || 1.8);
            if (ann.dashed) rect.setAttribute('stroke-dasharray', '6, 4');
            rect.dataset.annId = ann.id;
            g.appendChild(rect);

            // Group Header Banner with dynamic tint from stroke
            const tintSource = HEX_RE.test(ann.stroke || '') ? ann.stroke : '#6366F1';
            const rgbHeader = hexToRgb(tintSource);
            const tintLum = (0.2126 * rgbHeader[0] + 0.7152 * rgbHeader[1] + 0.0722 * rgbHeader[2]) / 255;
            const headerInk = tintLum > 0.72 ? ink('#1E293B') : ink(tintSource);
            const headerFill = isDark()
              ? `rgba(${Math.round(rgbHeader[0]*0.25+20)}, ${Math.round(rgbHeader[1]*0.25+26)}, ${Math.round(rgbHeader[2]*0.25+40)}, 0.85)`
              : `rgba(${rgbHeader[0]}, ${rgbHeader[1]}, ${rgbHeader[2]}, 0.12)`;

            const headerRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            headerRect.setAttribute('x', ann.x);
            headerRect.setAttribute('y', ann.y);
            headerRect.setAttribute('width', w);
            headerRect.setAttribute('height', headerH);
            headerRect.setAttribute('rx', '10');
            headerRect.setAttribute('fill', headerFill);
            headerRect.dataset.annId = ann.id;
            g.appendChild(headerRect);

            // Collapse [-] Button
            const btnCollapse = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            btnCollapse.setAttribute('x', ann.x + 16);
            btnCollapse.setAttribute('y', ann.y + headerH / 2);
            btnCollapse.setAttribute('text-anchor', 'middle');
            btnCollapse.setAttribute('dominant-baseline', 'central');
            btnCollapse.setAttribute('font-size', '15');
            btnCollapse.setAttribute('font-weight', 'bold');
            btnCollapse.setAttribute('fill', strokeColor);
            btnCollapse.setAttribute('class', 'cursor-pointer hover:opacity-80 select-none');
            btnCollapse.textContent = '[-]';
            btnCollapse.dataset.annAction = 'toggle-fold';
            btnCollapse.dataset.annId = ann.id;
            g.appendChild(btnCollapse);

            // Header Title (Double-click or click to edit)
            const headerTitle = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            headerTitle.setAttribute('x', ann.x + 34);
            headerTitle.setAttribute('y', ann.y + headerH / 2);
            headerTitle.setAttribute('dominant-baseline', 'central');
            headerTitle.setAttribute('font-size', groupFontSize);
            headerTitle.setAttribute('font-weight', '700');
            headerTitle.setAttribute('fill', headerInk);
            headerTitle.setAttribute('class', 'cursor-pointer');
            headerTitle.textContent = ann.title || 'Subdiagrama';
            headerTitle.dataset.annAction = 'edit-title';
            headerTitle.dataset.annId = ann.id;
            g.appendChild(headerTitle);

            // Member Count Badge on right of header
            const memberCount = getGroupMemberStates(ann).length;
            const badgeW = Math.max(22, String(memberCount).length * 8 + 12);
            const badgeX = ann.x + w - badgeW - 10;
            const badgeY = ann.y + (headerH - 18) / 2;

            const badgeBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            badgeBg.setAttribute('x', badgeX);
            badgeBg.setAttribute('y', badgeY);
            badgeBg.setAttribute('width', badgeW);
            badgeBg.setAttribute('height', 18);
            badgeBg.setAttribute('rx', 9);
            badgeBg.setAttribute('fill', isDark() ? '#1E293B' : '#FFFFFF');
            badgeBg.setAttribute('stroke', strokeColor);
            badgeBg.setAttribute('stroke-width', '1');
            g.appendChild(badgeBg);

            const badgeTxt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            badgeTxt.setAttribute('x', badgeX + badgeW / 2);
            badgeTxt.setAttribute('y', badgeY + 9);
            badgeTxt.setAttribute('text-anchor', 'middle');
            badgeTxt.setAttribute('dominant-baseline', 'central');
            badgeTxt.setAttribute('font-size', '10');
            badgeTxt.setAttribute('font-weight', '700');
            badgeTxt.setAttribute('fill', headerInk);
            badgeTxt.textContent = `${memberCount}`;
            g.appendChild(badgeTxt);
          }

        } else if (ann.type === 'sticky') {
          const w = ann.width || 180;
          const h = ann.height || 130;

          if (isSelected) {
            const halo = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            halo.setAttribute('x', ann.x - 3);
            halo.setAttribute('y', ann.y - 3);
            halo.setAttribute('width', w + 6);
            halo.setAttribute('height', h + 6);
            halo.setAttribute('rx', '10');
            halo.setAttribute('fill', 'none');
            halo.setAttribute('stroke', '#6366F1');
            halo.setAttribute('stroke-width', '2');
            halo.setAttribute('stroke-opacity', '0.4');
            g.appendChild(halo);
          }

          const card = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          card.setAttribute('x', ann.x);
          card.setAttribute('y', ann.y);
          card.setAttribute('width', w);
          card.setAttribute('height', h);
          card.setAttribute('rx', '8');
          card.setAttribute('fill', isDark() ? '#1E293B' : (ann.fill || '#FEF9C3'));
          card.setAttribute('stroke', isDark() ? '#334155' : (ann.stroke || '#FACC15'));
          card.setAttribute('stroke-width', '1.5');
          card.setAttribute('class', 'sticky-card');
          card.dataset.annId = ann.id;
          g.appendChild(card);

          const lines = String(ann.text || 'Doble clic para editar').split('\n');
          lines.slice(0, 7).forEach((line, i) => {
            const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            t.setAttribute('x', ann.x + 12);
            t.setAttribute('y', ann.y + 20 + i * 18);
            t.setAttribute('font-size', ann.fontSize || '12');
            t.setAttribute('font-family', "'Inter', sans-serif");
            t.setAttribute('fill', ink('#1E293B'));
            t.textContent = line;
            t.dataset.annId = ann.id;
            g.appendChild(t);
          });

        } else if (ann.type === 'text') {
          const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          t.setAttribute('x', ann.x);
          t.setAttribute('y', ann.y);
          t.setAttribute('font-size', ann.fontSize || '18');
          t.setAttribute('font-weight', '600');
          t.setAttribute('font-family', "'JetBrains Mono', monospace");
          t.setAttribute('fill', ink(ann.stroke || '#0F172A'));
          t.textContent = ann.text || 'Texto Libre';
          t.dataset.annId = ann.id;
          g.appendChild(t);

          if (isSelected) {
            const bbox = { x: ann.x - 4, y: ann.y - (ann.fontSize || 18), w: Math.max(40, (ann.text || '').length * 10), h: (ann.fontSize || 18) + 8 };
            const halo = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            halo.setAttribute('x', bbox.x);
            halo.setAttribute('y', bbox.y);
            halo.setAttribute('width', bbox.w);
            halo.setAttribute('height', bbox.h);
            halo.setAttribute('rx', '4');
            halo.setAttribute('fill', 'none');
            halo.setAttribute('stroke', '#6366F1');
            halo.setAttribute('stroke-width', '1.5');
            halo.setAttribute('stroke-dasharray', '3,3');
            g.appendChild(halo);
          }

        } else if (ann.type === 'shape') {
          const w = ann.width || 120;
          const h = ann.height || 80;

          if (isSelected) {
            const halo = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            halo.setAttribute('x', ann.x - 3);
            halo.setAttribute('y', ann.y - 3);
            halo.setAttribute('width', w + 6);
            halo.setAttribute('height', h + 6);
            halo.setAttribute('rx', '6');
            halo.setAttribute('fill', 'none');
            halo.setAttribute('stroke', '#6366F1');
            halo.setAttribute('stroke-width', '2');
            halo.setAttribute('stroke-opacity', '0.4');
            g.appendChild(halo);
          }

          if (ann.shapeType === 'ellipse') {
            const el = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
            el.setAttribute('cx', ann.x + w / 2);
            el.setAttribute('cy', ann.y + h / 2);
            el.setAttribute('rx', w / 2);
            el.setAttribute('ry', h / 2);
            el.setAttribute('fill', fillColor);
            el.setAttribute('stroke', strokeColor);
            el.setAttribute('stroke-width', ann.strokeWidth || 2);
            el.dataset.annId = ann.id;
            g.appendChild(el);
          } else if (ann.shapeType === 'diamond') {
            const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
            const pts = `${ann.x + w / 2},${ann.y} ${ann.x + w},${ann.y + h / 2} ${ann.x + w / 2},${ann.y + h} ${ann.x},${ann.y + h / 2}`;
            poly.setAttribute('points', pts);
            poly.setAttribute('fill', fillColor);
            poly.setAttribute('stroke', strokeColor);
            poly.setAttribute('stroke-width', ann.strokeWidth || 2);
            poly.dataset.annId = ann.id;
            g.appendChild(poly);
          } else {
            const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            rect.setAttribute('x', ann.x);
            rect.setAttribute('y', ann.y);
            rect.setAttribute('width', w);
            rect.setAttribute('height', h);
            rect.setAttribute('rx', '6');
            rect.setAttribute('fill', fillColor);
            rect.setAttribute('stroke', strokeColor);
            rect.setAttribute('stroke-width', ann.strokeWidth || 2);
            rect.dataset.annId = ann.id;
            g.appendChild(rect);
          }

          if (ann.text) {
            const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            t.setAttribute('x', ann.x + w / 2);
            t.setAttribute('y', ann.y + h / 2);
            t.setAttribute('text-anchor', 'middle');
            t.setAttribute('dominant-baseline', 'central');
            t.setAttribute('font-size', ann.fontSize || '13');
            t.setAttribute('font-family', "'Inter', sans-serif");
            t.setAttribute('font-weight', '600');
            t.setAttribute('fill', strokeColor);
            t.textContent = ann.text;
            t.dataset.annId = ann.id;
            g.appendChild(t);
          }
        }

        targetLayer.appendChild(g);
      });
    }

    function renderTransitions() {
      transitionsLayer.innerHTML = '';

      appState.transitions.forEach(t => {
        const geom = computeTransitionGeometry(t);
        if (!geom) return;

        const isSelected = !exporting && appState.selTransIds.has(t.id);
        const color = ink(t.color || '#1E293B');
        const strokeWidth = t.strokeWidth || 2.5;
        const markerUrl = ensureArrowMarker(color);

        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'cursor-pointer');
        g.dataset.transId = t.id;
        if (appState.simHighlight && appState.simHighlight.transIds && appState.simHighlight.transIds.has(t.id)) {
          g.classList.add('sim-path');
        }

        if (isSelected) {
          const halo = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          halo.setAttribute('d', geom.pathData);
          halo.setAttribute('fill', 'none');
          halo.setAttribute('stroke', '#6366F1');
          halo.setAttribute('stroke-width', strokeWidth + 8);
          halo.setAttribute('stroke-opacity', '0.24');
          halo.setAttribute('stroke-linecap', 'round');
          g.appendChild(halo);
        }

        const hitPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        hitPath.setAttribute('d', geom.pathData);
        hitPath.setAttribute('fill', 'none');
        hitPath.setAttribute('stroke', 'transparent');
        hitPath.setAttribute('stroke-width', '28');
        hitPath.dataset.transId = t.id;
        g.appendChild(hitPath);

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', geom.pathData);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', color);
        path.setAttribute('stroke-width', strokeWidth);
        path.setAttribute('stroke-linecap', 'round');
        if (t.dashed) path.setAttribute('stroke-dasharray', '7,5');
        path.setAttribute('marker-end', markerUrl);
        path.dataset.transId = t.id;
        g.appendChild(path);

        if (t.label !== undefined && String(t.label).trim() !== '') {
          const labelStr = String(t.label);
          const { pillWidth, pillHeight, fontSize } = geom;

          const pill = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          pill.setAttribute('x', geom.labelX - pillWidth / 2);
          pill.setAttribute('y', geom.labelY - pillHeight / 2);
          pill.setAttribute('width', pillWidth);
          pill.setAttribute('height', pillHeight);
          pill.setAttribute('rx', Math.min(10, pillHeight * 0.28));
          pill.setAttribute('fill', isDark() ? '#0B1120' : '#FFFFFF');
          pill.setAttribute('fill-opacity', '0.92');
          if (isSelected) {
            pill.setAttribute('stroke', '#6366F1');
            pill.setAttribute('stroke-width', '1.8');
          } else {
            pill.setAttribute('stroke', isDark() ? '#334155' : '#E2E8F0');
            pill.setAttribute('stroke-width', '1');
          }
          pill.dataset.transId = t.id;
          pill.dataset.label = '1';
          g.appendChild(pill);

          const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          text.setAttribute('x', geom.labelX);
          text.setAttribute('y', geom.labelY);
          text.setAttribute('text-anchor', 'middle');
          text.setAttribute('dominant-baseline', 'central');
          text.setAttribute('fill', color);
          text.setAttribute('font-family', "'JetBrains Mono', monospace");
          text.setAttribute('font-size', fontSize);
          text.setAttribute('font-weight', '600');
          text.textContent = labelStr;
          text.dataset.transId = t.id;
          text.dataset.label = '1';
          g.appendChild(text);
        }

        transitionsLayer.appendChild(g);
      });
    }

    function renderStates() {
      statesLayer.innerHTML = '';

      appState.states.forEach(s => {
        if (isStateInCollapsedGroup(s.id)) return;

        const isSelected = !exporting && appState.selIds.has(s.id);
        const isConnectSource = appState.connectOriginId === s.id;
        const r = s.r || 38;
        const fill = fillInk(s.fill || '#FFFFFF');
        const stroke = ink(s.stroke || '#1E293B');
        const textColor = ink(s.textColor || '#0F172A');
        const format = s.format || 'split';

        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('transform', `translate(${s.x}, ${s.y})`);
        g.setAttribute('class', 'cursor-pointer');
        g.dataset.stateId = s.id;
        if (appState.simHighlight && appState.simHighlight.stateIds && appState.simHighlight.stateIds.has(s.id)) {
          g.classList.add('sim-path');
        }

        if (s.isInitial) {
          const dir = s.initialDir || 'left';
          const arrowLen = 44;
          let x1 = -(r + arrowLen), y1 = 0, x2 = -(r + 3), y2 = 0;
          if (dir === 'top') { x1 = 0; y1 = -(r + arrowLen); x2 = 0; y2 = -(r + 3); }
          if (dir === 'right') { x1 = r + arrowLen; y1 = 0; x2 = r + 3; y2 = 0; }
          if (dir === 'bottom') { x1 = 0; y1 = r + arrowLen; x2 = 0; y2 = r + 3; }

          const initMarker = ensureArrowMarker(stroke);
          const initLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          initLine.setAttribute('x1', x1);
          initLine.setAttribute('y1', y1);
          initLine.setAttribute('x2', x2);
          initLine.setAttribute('y2', y2);
          initLine.setAttribute('stroke', stroke);
          initLine.setAttribute('stroke-width', '2.5');
          initLine.setAttribute('stroke-linecap', 'round');
          initLine.setAttribute('marker-end', initMarker);
          g.appendChild(initLine);
        }

        if (!exporting && (isSelected || isConnectSource)) {
          const halo = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          halo.setAttribute('r', r + 6);
          halo.setAttribute('fill', 'none');
          halo.setAttribute('stroke', isConnectSource ? '#F59E0B' : '#6366F1');
          halo.setAttribute('stroke-width', '3.5');
          halo.setAttribute('stroke-dasharray', isConnectSource ? '6,4' : 'none');
          if (isConnectSource) halo.classList.add('connecting-source');
          g.appendChild(halo);
        }

        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('r', r);
        circle.setAttribute('fill', fill);
        circle.setAttribute('stroke', stroke);
        circle.setAttribute('stroke-width', '2.5');
        circle.dataset.stateId = s.id;
        g.appendChild(circle);

        const effectiveInnerR = s.isFinal ? Math.max(16, r - 6) : r;
        if (s.isFinal) {
          const innerCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          innerCircle.setAttribute('r', effectiveInnerR);
          innerCircle.setAttribute('fill', 'none');
          innerCircle.setAttribute('stroke', stroke);
          innerCircle.setAttribute('stroke-width', '2');
          innerCircle.dataset.stateId = s.id;
          g.appendChild(innerCircle);
        }

        const fontSize = Math.max(12, Math.min(22, Math.round(r * 0.36)));

        if (format === 'split') {
          const divLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          divLine.setAttribute('x1', -effectiveInnerR);
          divLine.setAttribute('y1', 0);
          divLine.setAttribute('x2', effectiveInnerR);
          divLine.setAttribute('y2', 0);
          divLine.setAttribute('stroke', stroke);
          divLine.setAttribute('stroke-width', '1.8');
          divLine.dataset.stateId = s.id;
          g.appendChild(divLine);

          const topText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          topText.setAttribute('x', 0);
          topText.setAttribute('y', -effectiveInnerR * 0.42);
          topText.setAttribute('text-anchor', 'middle');
          topText.setAttribute('dominant-baseline', 'central');
          topText.setAttribute('fill', textColor);
          topText.setAttribute('font-family', "'JetBrains Mono', monospace");
          topText.setAttribute('font-size', fontSize);
          topText.setAttribute('font-weight', '700');
          topText.textContent = s.name || '';
          topText.dataset.stateId = s.id;
          g.appendChild(topText);

          const botText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          botText.setAttribute('x', 0);
          botText.setAttribute('y', effectiveInnerR * 0.44);
          botText.setAttribute('text-anchor', 'middle');
          botText.setAttribute('dominant-baseline', 'central');
          botText.setAttribute('fill', textColor);
          botText.setAttribute('font-family', "'JetBrains Mono', monospace");
          botText.setAttribute('font-size', Math.max(11, fontSize - 1));
          botText.setAttribute('font-weight', '600');
          botText.textContent = s.output !== undefined ? s.output : '';
          botText.dataset.stateId = s.id;
          g.appendChild(botText);
        } else {
          const combined = (s.output !== undefined && String(s.output).trim() !== '')
            ? `${s.name} / ${s.output}`
            : `${s.name}`;

          const centerText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          centerText.setAttribute('x', 0);
          centerText.setAttribute('y', 0);
          centerText.setAttribute('text-anchor', 'middle');
          centerText.setAttribute('dominant-baseline', 'central');
          centerText.setAttribute('fill', textColor);
          centerText.setAttribute('font-family', "'JetBrains Mono', monospace");
          centerText.setAttribute('font-size', fontSize);
          centerText.setAttribute('font-weight', '700');
          centerText.textContent = combined;
          centerText.dataset.stateId = s.id;
          g.appendChild(centerText);
        }

        statesLayer.appendChild(g);
      });
    }

    function renderHandles() {
      handlesLayer.innerHTML = '';
      if (exporting) return;

      if (appState.selectedTransId && appState.selTransIds.size === 1) {
        const t = appState.transitions.find(tr => tr.id === appState.selectedTransId);
        if (t) {
          const geom = computeTransitionGeometry(t);
          if (geom) {
            const guide = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            guide.setAttribute('d', `M ${geom.sx} ${geom.sy} L ${geom.handleX} ${geom.handleY} L ${geom.ex} ${geom.ey}`);
            guide.setAttribute('fill', 'none');
            guide.setAttribute('stroke', '#6366F1');
            guide.setAttribute('stroke-width', '1.5');
            guide.setAttribute('stroke-dasharray', '4,4');
            guide.setAttribute('stroke-opacity', '0.65');
            handlesLayer.appendChild(guide);

            const hitCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            hitCircle.setAttribute('cx', geom.handleX);
            hitCircle.setAttribute('cy', geom.handleY);
            hitCircle.setAttribute('r', '20');
            hitCircle.setAttribute('fill', 'transparent');
            hitCircle.setAttribute('class', 'cursor-grab active:cursor-grabbing');
            hitCircle.dataset.handleType = 'curve';
            hitCircle.dataset.transId = t.id;
            handlesLayer.appendChild(hitCircle);

            const knob = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            knob.setAttribute('cx', geom.handleX);
            knob.setAttribute('cy', geom.handleY);
            knob.setAttribute('r', '8.5');
            knob.setAttribute('fill', '#6366F1');
            knob.setAttribute('stroke', '#FFFFFF');
            knob.setAttribute('stroke-width', '2.5');
            knob.dataset.handleType = 'curve';
            knob.dataset.transId = t.id;
            handlesLayer.appendChild(knob);

            if (t.label !== undefined && String(t.label).trim() !== '') {
              const rzX = geom.labelX + geom.pillWidth / 2;
              const rzY = geom.labelY + geom.pillHeight / 2;

              const rzHit = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
              rzHit.setAttribute('cx', rzX);
              rzHit.setAttribute('cy', rzY);
              rzHit.setAttribute('r', '15');
              rzHit.setAttribute('fill', 'transparent');
              rzHit.setAttribute('class', 'cursor-nwse-resize');
              rzHit.dataset.handleType = 'resize-label';
              rzHit.dataset.transId = t.id;
              handlesLayer.appendChild(rzHit);

              const rzKnob = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
              rzKnob.setAttribute('cx', rzX);
              rzKnob.setAttribute('cy', rzY);
              rzKnob.setAttribute('r', '5.5');
              rzKnob.setAttribute('fill', '#10B981');
              rzKnob.setAttribute('stroke', '#FFFFFF');
              rzKnob.setAttribute('stroke-width', '2');
              rzKnob.dataset.handleType = 'resize-label';
              rzKnob.dataset.transId = t.id;
              handlesLayer.appendChild(rzKnob);
            }
          }
        }
      }

      if (appState.selectedStateId && appState.selIds.size === 1) {
        const s = stateMap.get(appState.selectedStateId);
        if (s && !isStateInCollapsedGroup(s.id)) {
          const r = s.r || 38;
          const hx = s.x + r * Math.cos(Math.PI / 4);
          const hy = s.y + r * Math.sin(Math.PI / 4);

          const rHit = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          rHit.setAttribute('cx', hx);
          rHit.setAttribute('cy', hy);
          rHit.setAttribute('r', '16');
          rHit.setAttribute('fill', 'transparent');
          rHit.setAttribute('class', 'cursor-nwse-resize');
          rHit.dataset.handleType = 'resize-state';
          rHit.dataset.stateId = s.id;
          handlesLayer.appendChild(rHit);

          const rKnob = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          rKnob.setAttribute('cx', hx);
          rKnob.setAttribute('cy', hy);
          rKnob.setAttribute('r', '7');
          rKnob.setAttribute('fill', '#6366F1');
          rKnob.setAttribute('stroke', '#FFFFFF');
          rKnob.setAttribute('stroke-width', '2');
          rKnob.dataset.handleType = 'resize-state';
          rKnob.dataset.stateId = s.id;
          handlesLayer.appendChild(rKnob);
        }
      }

      if (appState.selectedAnnId && appState.selAnnIds.size === 1) {
        const a = appState.annotations.find(ann => ann.id === appState.selectedAnnId);
        if (a && !a.collapsed && a.type !== 'text') {
          const w = a.width || 180;
          const h = a.height || 120;
          const cx = a.x + w;
          const cy = a.y + h;

          const rHit = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          rHit.setAttribute('cx', cx);
          rHit.setAttribute('cy', cy);
          rHit.setAttribute('r', '16');
          rHit.setAttribute('fill', 'transparent');
          rHit.setAttribute('class', 'cursor-nwse-resize');
          rHit.dataset.handleType = 'resize-ann';
          rHit.dataset.annId = a.id;
          handlesLayer.appendChild(rHit);

          const rKnob = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          rKnob.setAttribute('cx', cx);
          rKnob.setAttribute('cy', cy);
          rKnob.setAttribute('r', '7');
          rKnob.setAttribute('fill', '#EC4899');
          rKnob.setAttribute('stroke', '#FFFFFF');
          rKnob.setAttribute('stroke-width', '2');
          rKnob.dataset.handleType = 'resize-ann';
          rKnob.dataset.annId = a.id;
          handlesLayer.appendChild(rKnob);
        }
      }
    }

    /********************************************************************
     * 6b. MINIMAP RENDERING & NAVIGATION
     ********************************************************************/
    const minimapPanel = document.getElementById('minimap-panel');
    const minimapSvg = document.getElementById('minimap-svg');
    const minimapContent = document.getElementById('minimap-content');
    const minimapViewportRect = document.getElementById('minimap-viewport-rect');
    let minimapTransform = { scale: 0.1, offsetX: 0, offsetY: 0 };

    function renderMinimap() {
      if (!appState.minimapVisible || minimapPanel.classList.contains('hidden')) return;
      minimapContent.innerHTML = '';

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

      if (!isFinite(minX)) { minX = 0; maxX = 1000; minY = 0; maxY = 800; }
      const padding = 180;
      minX -= padding; minY -= padding; maxX += padding; maxY += padding;
      const sceneW = Math.max(100, maxX - minX);
      const sceneH = Math.max(100, maxY - minY);

      const mapW = minimapSvg.clientWidth || 220;
      const mapH = minimapSvg.clientHeight || 120;
      const scale = Math.min(mapW / sceneW, mapH / sceneH);
      minimapTransform = { scale, offsetX: minX, offsetY: minY, minX, minY, sceneW, sceneH };

      appState.annotations.forEach(a => {
        const bounds = a.collapsed ? getCollapsedGroupPillBounds(a) : { w: a.width || 180, h: a.height || 120 };
        const rx = (a.x - minX) * scale;
        const ry = (a.y - minY) * scale;
        const rw = bounds.w * scale;
        const rh = bounds.h * scale;
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', rx);
        rect.setAttribute('y', ry);
        rect.setAttribute('width', rw);
        rect.setAttribute('height', rh);
        rect.setAttribute('fill', 'rgba(99, 102, 241, 0.15)');
        rect.setAttribute('stroke', '#6366F1');
        rect.setAttribute('stroke-width', '1');
        minimapContent.appendChild(rect);
      });

      appState.states.forEach(s => {
        if (isStateInCollapsedGroup(s.id)) return;
        const cx = (s.x - minX) * scale;
        const cy = (s.y - minY) * scale;
        const cr = Math.max(2, (s.r || 38) * scale);
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', cx);
        circle.setAttribute('cy', cy);
        circle.setAttribute('r', cr);
        circle.setAttribute('fill', '#6366F1');
        minimapContent.appendChild(circle);
      });

      const rect = svg.getBoundingClientRect();
      const leftTop = screenToWorld(rect.left, rect.top);
      const rightBottom = screenToWorld(rect.right, rect.bottom);
      const vx = (leftTop.x - minX) * scale;
      const vy = (leftTop.y - minY) * scale;
      const vw = (rightBottom.x - leftTop.x) * scale;
      const vh = (rightBottom.y - leftTop.y) * scale;

      minimapViewportRect.setAttribute('x', vx);
      minimapViewportRect.setAttribute('y', vy);
      minimapViewportRect.setAttribute('width', Math.max(8, vw));
      minimapViewportRect.setAttribute('height', Math.max(8, vh));
    }


    /********************************************************************
     * 7. MULTI-TOUCH, MOUSE & POINTER INTERACTION ENGINE (ATOMIC & RAF)
     ********************************************************************/
    const DRAG_THRESHOLD_PX = 5;
    const DRAG_THRESHOLD_ACTIONS = new Set([
      'move-state', 'move-ann', 'resize-state', 'resize-ann', 'resize-label',
      'label-drag', 'curve-handle', 'marquee'
    ]);

    function isTabletDevice() {
      if (appState.tabletModeOverride !== undefined) return appState.tabletModeOverride;
      const hasTouch = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || ('ontouchstart' in window);
      if (!hasTouch) return false;
      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
      const isIPad = /iPad/i.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isAndroidTablet = /Android/i.test(ua) && !/Mobile/i.test(ua);
      const isTabletUA = /Tablet|Silk|PlayBook/i.test(ua);
      const minDim = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight);
      const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      return isIPad || isAndroidTablet || isTabletUA || (hasTouch && isCoarse && minDim >= 600);
    }

    function syncTabletModeUI() {
      const btn = document.getElementById('btn-tablet-mode');
      const sep = document.getElementById('sep-tablet-mode');
      const hasTouch = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || ('ontouchstart' in window);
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
    let gestureState = {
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

    svg.addEventListener('contextmenu', e => e.preventDefault());
    document.getElementById('context-menu').addEventListener('contextmenu', e => e.preventDefault());

    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('pointermove', onPointerMove);
    svg.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('pointercancel', onPointerUp);

    function getTwoPointerMetrics() {
      const pts = Array.from(activePointers.values());
      const p1 = pts[0], p2 = pts[1];
      const dist = Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY);
      const midX = (p1.clientX + p2.clientX) / 2;
      const midY = (p1.clientY + p2.clientY) / 2;
      return { dist, midX, midY };
    }

    function dragThresholdPassed(e) {
      return Math.hypot(
        e.clientX - gestureState.startClientX,
        e.clientY - gestureState.startClientY
      ) >= DRAG_THRESHOLD_PX;
    }

    function onPointerDown(e) {
      closeContextMenu();
      closeExportDropdown();
      closeAnnotationDropdown();
      closeColorPicker();

      if (e.pointerType === 'touch') e.preventDefault();
      const ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) ae.blur();

      if (appState.tabletMode && e.pointerType === 'touch') {
        svg.setPointerCapture(e.pointerId);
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
        toggleGroupFold(annId);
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
          setTimeout(() => openGroupTitleInlineEditor(annId), 30);
          return;
        }
      }

      if (appState.eyedropperActive) {
        if (stateId) {
          const st = stateMap.get(stateId);
          if (st) applyEyedropperHex(st.fill || '#FFFFFF');
        } else if (transId) {
          const tr = appState.transitions.find(t => t.id === transId);
          if (tr) applyEyedropperHex(tr.color || '#1E293B');
        } else if (annId) {
          const an = appState.annotations.find(a => a.id === annId);
          if (an) applyEyedropperHex(an.stroke || '#6366F1');
        }
        stopCanvasEyedropper();
        return;
      }

      if (e.button === 2) {
        svg.setPointerCapture(e.pointerId);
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

      svg.setPointerCapture(e.pointerId);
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
          tempConnectionLayer.innerHTML = '';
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
          setTimeout(() => openLabelEditor(transId), 30);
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

        if (dbl && (ann.type === 'sticky' || ann.type === 'text')) {
          setTimeout(() => openAnnotationInlineEditor(annId), 30);
          return;
        }

        beginHistoryTransaction(`Mover ${ann.title || ann.type}`);
        gestureState.dragAction = 'move-ann';
        gestureState.dragTargetId = annId;
        gestureState.dragOffsetX = worldPt.x - ann.x;
        gestureState.dragOffsetY = worldPt.y - ann.y;
        gestureState.anchor = { x: ann.x, y: ann.y };

        if (ann.type === 'group-box') {
          // Explicit members travel with the box, even while collapsed
          const containedStates = getGroupMemberStates(ann).map(s => ({ item: s, x: s.x, y: s.y, isState: true }));
          const containedAnns = appState.annotations.filter(a => a.id !== ann.id && isPointInsideBox(a.x, a.y, ann)).map(a => ({ item: a, x: a.x, y: a.y, isState: false }));
          gestureState.group = [...containedStates, ...containedAnns];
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
        const sx = midX - rect.left, sy = midY - rect.top;

        appState.view.scale = newScale;
        appState.view.x = sx - gestureState.initialMidWorld.x * newScale;
        appState.view.y = sy - gestureState.initialMidWorld.y * newScale;
        updateViewportTransform();
        return;
      }

      if (!gestureState.dragAction) return;

      if (!gestureState.hasMoved &&
          DRAG_THRESHOLD_ACTIONS.has(gestureState.dragAction) &&
          !dragThresholdPassed(e)) {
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
        activeGuides = guides;

        nx = snapValue(snappedX);
        ny = snapValue(snappedY);

        if (gestureState.group && gestureState.group.length > 1) {
          const ddx = nx - gestureState.anchor.x, ddy = ny - gestureState.anchor.y;
          gestureState.group.forEach(o => { o.s.x = o.x + ddx; o.s.y = o.y + ddy; });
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
        activeGuides = guides;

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

        if (source.id === target.id) {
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
        tempConnectionLayer.innerHTML = `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="rgba(99,102,241,0.12)" stroke="#6366F1" stroke-width="1.5" stroke-dasharray="5,4" />`;
        return;
      }
    }

    function onPointerUp(e) {
      activePointers.delete(e.pointerId);
      activeGuides = [];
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
        tempConnectionLayer.innerHTML = '';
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


    /********************************************************************
     * 7b. CUSTOM CONTEXT MENU (PC RIGHT-CLICK)
     ********************************************************************/
    const contextMenu = document.getElementById('context-menu');

    function openContextMenu({ clientX, clientY, worldX, worldY, stateId, transId, annId }) {
      contextMenu.innerHTML = '';
      const items = [];

      if (stateId) {
        selectState(stateId);
        const st = stateMap.get(stateId);
        items.push({
          label: `Estado ${st.name}`,
          icon: 'circle-dot',
          disabled: true,
          header: true
        });
        items.push({
          label: st.isInitial ? 'Quitar Estado Inicial' : 'Hacer Estado Inicial',
          icon: 'play',
          action: () => {
            st.isInitial = !st.isInitial;
            pushHistoryStep(st.isInitial ? 'Marcar como inicial' : 'Desmarcar inicial');
            scheduleRender();
          }
        });
        items.push({
          label: st.isFinal ? 'Quitar Estado de Aceptación' : 'Hacer Estado de Aceptación',
          icon: 'check-circle-2',
          action: () => {
            st.isFinal = !st.isFinal;
            pushHistoryStep(st.isFinal ? 'Marcar aceptación' : 'Desmarcar aceptación');
            scheduleRender();
          }
        });
        items.push({
          label: 'Conectar Flecha desde aquí',
          icon: 'git-commit-horizontal',
          action: () => {
            setMode('connect');
            handleConnectStateTap(stateId);
          }
        });
        items.push({
          label: 'Eliminar Estado',
          icon: 'trash-2',
          danger: true,
          action: () => deleteSelectedElements()
        });

      } else if (transId) {
        selectTransition(transId);
        items.push({
          label: 'Editar Condición de Entrada',
          icon: 'edit-3',
          action: () => openLabelEditor(transId)
        });
        items.push({
          label: 'Alternar Línea Punteada',
          icon: 'more-horizontal',
          action: () => {
            const tr = appState.transitions.find(t => t.id === transId);
            if (tr) {
              tr.dashed = !tr.dashed;
              pushHistoryStep('Alternar línea punteada');
              scheduleRender();
            }
          }
        });
        items.push({
          label: 'Eliminar Flecha',
          icon: 'trash-2',
          danger: true,
          action: () => deleteSelectedElements()
        });

      } else if (annId) {
        selectAnnotation(annId);
        const ann = appState.annotations.find(a => a.id === annId);
        if (ann.type === 'group-box') {
          items.push({
            label: ann.collapsed ? 'Desplegar Subdiagrama' : 'Plegar Subdiagrama',
            icon: ann.collapsed ? 'maximize-2' : 'minimize-2',
            action: () => toggleGroupFold(annId)
          });
        }
        items.push({
          label: 'Eliminar Anotación',
          icon: 'trash-2',
          danger: true,
          action: () => deleteSelectedElements()
        });

      } else {
        items.push({
          label: 'Nuevo Estado Aquí',
          icon: 'plus-circle',
          action: () => {
            const s = createNewStateAt(snapValue(worldX), snapValue(worldY));
            selectState(s.id);
            pushHistoryStep(`Crear estado ${s.name}`);
            scheduleRender();
          }
        });
        items.push({
          label: 'Insertar Subdiagrama Plegable',
          icon: 'folder-archive',
          action: () => insertAnnotationAt('group-box', snapValue(worldX), snapValue(worldY))
        });
        items.push({
          label: 'Insertar Nota Adhesiva',
          icon: 'sticky-note',
          action: () => insertAnnotationAt('sticky', snapValue(worldX), snapValue(worldY))
        });
        items.push({
          label: 'Insertar Texto Libre',
          icon: 'type',
          action: () => insertAnnotationAt('text', snapValue(worldX), snapValue(worldY))
        });
        items.push({
          label: 'Encuadrar Diagrama',
          icon: 'maximize',
          action: () => fitDiagramToScreen()
        });
      }

      items.forEach(it => {
        if (it.header) {
          const div = document.createElement('div');
          div.className = 'px-3 py-1.5 font-bold text-[10px] uppercase text-slate-400 tracking-wider';
          div.textContent = it.label;
          contextMenu.appendChild(div);
          return;
        }
        const btn = document.createElement('button');
        btn.className = `w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left transition ${
          it.danger ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`;
        btn.innerHTML = `<i data-lucide="${escapeHtml(it.icon)}" class="w-4 h-4 shrink-0"></i><span>${escapeHtml(it.label)}</span>`;
        btn.addEventListener('click', () => {
          closeContextMenu();
          it.action();
        });
        contextMenu.appendChild(btn);
      });

      contextMenu.style.left = `${Math.min(window.innerWidth - 220, clientX)}px`;
      contextMenu.style.top = `${Math.min(window.innerHeight - 250, clientY)}px`;
      contextMenu.classList.remove('hidden');
      lucide.createIcons();
    }

    function closeContextMenu() {
      contextMenu.classList.add('hidden');
    }

    /********************************************************************
     * 8. ANNOTATIONS & SUBDIAGRAM COLLAPSIBLE LOGIC
     ********************************************************************/
    function insertAnnotationAt(type, x, y) {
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

    function toggleGroupFold(annId) {
      const ann = appState.annotations.find(a => a.id === annId);
      if (!ann || ann.type !== 'group-box') return;
      ann.collapsed = !ann.collapsed;
      geometryCache.clear();
      pushHistoryStep(ann.collapsed ? `Plegar ${ann.title}` : `Desplegar ${ann.title}`);
      scheduleRender();
    }

    function createGroupWithSelection() {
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

    let editingAnnId = null;
    let editingAnnField = null; // 'text' | 'title'

    function openAnnotationInlineEditor(annId) {
      const ann = appState.annotations.find(a => a.id === annId);
      if (!ann) return;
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

    function openGroupTitleInlineEditor(annId) {
      const ann = appState.annotations.find(a => a.id === annId);
      if (!ann) return;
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

    /********************************************************************
     * 9. SELECTION & INSPECTOR PANEL BINDINGS
     ********************************************************************/
    const inspectorPanel = document.getElementById('inspector-panel');
    const inspState = document.getElementById('insp-state');
    const inspTrans = document.getElementById('insp-trans');
    const inspAnn = document.getElementById('insp-ann');
    const inspMulti = document.getElementById('insp-multi');

    function selectState(id) {
      appState.selIds.clear();
      appState.selTransIds.clear();
      appState.selAnnIds.clear();
      appState.selIds.add(id);
      appState.selectedStateId = id;
      appState.selectedTransId = null;
      appState.selectedAnnId = null;
      scheduleRender();
    }

    function toggleState(id) {
      appState.selTransIds.clear();
      appState.selAnnIds.clear();
      if (appState.selIds.has(id)) appState.selIds.delete(id);
      else appState.selIds.add(id);
      appState.selectedStateId = appState.selIds.size === 1 ? Array.from(appState.selIds)[0] : null;
      scheduleRender();
    }

    function selectTransition(id) {
      appState.selIds.clear();
      appState.selTransIds.clear();
      appState.selAnnIds.clear();
      appState.selTransIds.add(id);
      appState.selectedTransId = id;
      appState.selectedStateId = null;
      appState.selectedAnnId = null;
      scheduleRender();
    }

    function toggleTransition(id) {
      appState.selIds.clear();
      appState.selAnnIds.clear();
      if (appState.selTransIds.has(id)) appState.selTransIds.delete(id);
      else appState.selTransIds.add(id);
      appState.selectedTransId = appState.selTransIds.size === 1 ? Array.from(appState.selTransIds)[0] : null;
      scheduleRender();
    }

    function selectAnnotation(id) {
      appState.selIds.clear();
      appState.selTransIds.clear();
      appState.selAnnIds.clear();
      appState.selAnnIds.add(id);
      appState.selectedAnnId = id;
      appState.selectedStateId = null;
      appState.selectedTransId = null;
      scheduleRender();
    }

    function toggleAnnotation(id) {
      appState.selIds.clear();
      appState.selTransIds.clear();
      if (appState.selAnnIds.has(id)) appState.selAnnIds.delete(id);
      else appState.selAnnIds.add(id);
      appState.selectedAnnId = appState.selAnnIds.size === 1 ? Array.from(appState.selAnnIds)[0] : null;
      scheduleRender();
    }

    function clearSelection() {
      appState.selIds.clear();
      appState.selTransIds.clear();
      appState.selAnnIds.clear();
      appState.selectedStateId = null;
      appState.selectedTransId = null;
      appState.selectedAnnId = null;
      scheduleRender();
    }

    function deleteSelectedElements() {
      const nS = appState.selIds.size, nT = appState.selTransIds.size, nA = appState.selAnnIds.size;
      if (nS + nT + nA === 0) return;
      if (nS) {
        const deletedStateIds = new Set(appState.selIds);
        appState.states = appState.states.filter(s => !appState.selIds.has(s.id));
        appState.transitions = appState.transitions.filter(t => !appState.selIds.has(t.from) && !appState.selIds.has(t.to));
        // Keep explicit subdiagram membership in sync after deletions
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

    function selectAllStates() {
      if (!appState.states.length) return;
      appState.selIds = new Set(appState.states.map(s => s.id));
      appState.selTransIds.clear();
      appState.selAnnIds.clear();
      appState.selectedStateId = appState.selIds.size === 1 ? appState.states[0].id : null;
      appState.selectedTransId = null;
      appState.selectedAnnId = null;
      scheduleRender();
    }

    /* ---------- Copiar / Pegar ---------- */
    let clipboardData = null;
    let pasteCount = 0;
    function copySelection() {
      const states = appState.states.filter(s => appState.selIds.has(s.id));
      const anns = appState.annotations.filter(a => appState.selAnnIds.has(a.id));
      if (!states.length && !anns.length) { showToast('Nada seleccionado para copiar'); return; }
      const ids = new Set(states.map(s => s.id));
      const trans = appState.transitions.filter(t => ids.has(t.from) && ids.has(t.to));
      clipboardData = JSON.parse(JSON.stringify({ states, transitions: trans, annotations: anns }));
      pasteCount = 0;
      showToast(`Copiado: ${states.length} estado(s), ${trans.length} flecha(s)`);
    }
    function pasteClipboard() {
      if (!clipboardData || (!clipboardData.states.length && !clipboardData.annotations.length)) {
        showToast('El portapapeles está vacío'); return;
      }
      pasteCount++;
      const off = appState.gridSize * 2 * pasteCount;
      const idMap = new Map();
      const copy = JSON.parse(JSON.stringify(clipboardData));
      const newStates = copy.states.map(st => {
        const nid = uid('st'); idMap.set(st.id, nid);
        return { ...st, id: nid, x: st.x + off, y: st.y + off, isInitial: false };
      });
      const newTrans = copy.transitions.map(t => ({ ...t, id: uid('tr'), from: idMap.get(t.from), to: idMap.get(t.to) }));
      const newAnns = copy.annotations.map(a => {
        const cloned = { ...a, id: uid('ann'), x: a.x + off, y: a.y + off };
        if (cloned.type === 'group-box') {
          // Remap members to the cloned states, dropping references to states outside the clipboard
          cloned.memberIds = (Array.isArray(a.memberIds) ? a.memberIds : [])
            .map(id => idMap.get(id))
            .filter(Boolean);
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
    document.getElementById('btn-copy').addEventListener('click', copySelection);
    document.getElementById('btn-paste').addEventListener('click', pasteClipboard);

    /* ---------- Distribuir ---------- */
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

    function syncInspectorUI() {
      inspState.classList.add('hidden');
      inspTrans.classList.add('hidden');
      inspAnn.classList.add('hidden');
      inspMulti.classList.add('hidden');

      const totalSelected = appState.selIds.size + appState.selTransIds.size + appState.selAnnIds.size;

      // COMPLETELY HIDE INSPECTOR PANEL WHEN NOTHING IS SELECTED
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

        document.getElementById('lbl-multi-count').textContent = `${totalSelected} Elementos Seleccionados`;
        document.getElementById('multi-kind-summary').textContent = parts.join(' \u00b7 ');

        // Only expose the controls that make sense for the selected element types
        document.getElementById('multi-state-tools').classList.toggle('hidden', nS === 0);
        document.getElementById('multi-state-batch').classList.toggle('hidden', nS === 0);
        document.getElementById('multi-trans-batch').classList.toggle('hidden', nT === 0);
        document.getElementById('multi-ann-batch').classList.toggle('hidden', nA === 0);
        document.getElementById('multi-ann-note').classList.toggle('hidden', nA === 0);
        document.getElementById('multi-group-cta').classList.toggle('hidden', nS === 0);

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
          if (document.activeElement !== outputInput) outputInput.value = mixedOutput ? '' : outputs[0];
          setMixedInput(outputInput, mixedOutput, 'Valores mixtos — escribí para aplicar');

          const radii = selectedStateList.map(s => s.r || 38);
          const mixedRadius = uniqueCount(radii) > 1;
          const radiusRange = document.getElementById('batch-radius-rng');
          const radiusNumber = document.getElementById('batch-radius-num');
          if (document.activeElement !== radiusRange) radiusRange.value = radii[0];
          if (document.activeElement !== radiusNumber) radiusNumber.value = mixedRadius ? '' : radii[0];
          radiusRange.title = mixedRadius ? 'La selección tiene radios distintos; el slider parte del primero.' : '';
          setMixedInput(radiusNumber, mixedRadius, 'mixto');

          const fills = selectedStateList.map(s => s.fill || '#FFFFFF');
          const strokes = selectedStateList.map(s => s.stroke || '#1E293B');
          const textColors = selectedStateList.map(s => s.textColor || '#0F172A');
          cpSet('batch-col-fill', fills[0]);
          cpSet('batch-col-stroke', strokes[0]);
          cpSet('batch-col-text', textColors[0]);
          document.getElementById('batch-col-fill').title = uniqueCount(fills) > 1 ? 'La selección tiene fondos distintos; se muestra el primero.' : '';
          document.getElementById('batch-col-stroke').title = uniqueCount(strokes) > 1 ? 'La selección tiene bordes distintos; se muestra el primero.' : '';
          document.getElementById('batch-col-text').title = uniqueCount(textColors) > 1 ? 'La selección tiene colores de texto distintos; se muestra el primero.' : '';

          const formats = selectedStateList.map(s => s.format || 'split');
          const mixedFormat = uniqueCount(formats) > 1;
          const setFmtState = (btn, active) => {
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
          splitBtn.title = mixedFormat ? 'La selección mezcla formatos. Elegí uno para aplicar a todos.' : '';
          inlineBtn.title = splitBtn.title;
        }

        const selectedTransList = appState.transitions.filter(t => appState.selTransIds.has(t.id));
        if (selectedTransList.length) {
          const labels = selectedTransList.map(t => t.label !== undefined && t.label !== null ? String(t.label) : '');
          const mixedLabel = uniqueCount(labels) > 1;
          const labelInput = document.getElementById('batch-trans-label');
          if (document.activeElement !== labelInput) labelInput.value = mixedLabel ? '' : labels[0];
          setMixedInput(labelInput, mixedLabel, 'Valores mixtos — escribí para aplicar');

          const widths = selectedTransList.map(t => t.strokeWidth || 2.5);
          const mixedWidth = uniqueCount(widths) > 1;
          const widthRng = document.getElementById('batch-trans-width-rng');
          const widthNum = document.getElementById('batch-trans-width-num');
          if (document.activeElement !== widthRng) widthRng.value = widths[0];
          if (document.activeElement !== widthNum) widthNum.value = mixedWidth ? '' : widths[0];
          widthRng.title = mixedWidth ? 'La selección tiene grosores distintos; el slider parte del primero.' : '';
          setMixedInput(widthNum, mixedWidth, 'mixto');

          const sizes = selectedTransList.map(t => t.labelSize || 13.5);
          const mixedSize = uniqueCount(sizes) > 1;
          const sizeRng = document.getElementById('batch-trans-size-rng');
          const sizeNum = document.getElementById('batch-trans-size-num');
          if (document.activeElement !== sizeRng) sizeRng.value = sizes[0];
          if (document.activeElement !== sizeNum) sizeNum.value = mixedSize ? '' : sizes[0];
          sizeRng.title = mixedSize ? 'La selección tiene tamaños distintos; el slider parte del primero.' : '';
          setMixedInput(sizeNum, mixedSize, 'mixto');

          const dashedValues = selectedTransList.map(t => !!t.dashed);
          const mixedDashed = uniqueCount(dashedValues) > 1;
          const dashedBox = document.getElementById('batch-trans-dashed');
          dashedBox.indeterminate = mixedDashed;
          dashedBox.checked = mixedDashed ? false : dashedValues[0];
          dashedBox.title = mixedDashed ? 'La selección mezcla líneas punteadas y continuas.' : '';

          const colors = selectedTransList.map(t => t.color || '#1E293B');
          cpSet('batch-col-trans', colors[0]);
          document.getElementById('batch-col-trans').title = uniqueCount(colors) > 1 ? 'La selección tiene colores distintos; se muestra el primero.' : '';
        }

        const selectedAnnList = appState.annotations.filter(a => appState.selAnnIds.has(a.id));
        if (selectedAnnList.length) {
          const fills = selectedAnnList.map(a => a.fill || '#FEF9C3');
          const strokes = selectedAnnList.map(a => a.stroke || '#FACC15');
          cpSet('batch-ann-fill', fills[0]);
          cpSet('batch-ann-stroke', strokes[0]);
          document.getElementById('batch-ann-fill').title = uniqueCount(fills) > 1 ? 'La selección tiene fondos distintos; se muestra el primero.' : '';
          document.getElementById('batch-ann-stroke').title = uniqueCount(strokes) > 1 ? 'La selección tiene bordes distintos; se muestra el primero.' : '';

          const sizes = selectedAnnList.map(a => a.fontSize || 14);
          const mixedSize = uniqueCount(sizes) > 1;
          const annRng = document.getElementById('batch-ann-size-rng');
          const annNum = document.getElementById('batch-ann-size-num');
          if (document.activeElement !== annRng) annRng.value = sizes[0];
          if (document.activeElement !== annNum) annNum.value = mixedSize ? '' : sizes[0];
          annRng.title = mixedSize ? 'La selección tiene tamaños distintos; el slider parte del primero.' : '';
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

        // Visual format toggle styling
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

        const curWidth = tr.strokeWidth || 2.5;
        document.getElementById('rng-trans-width').value = curWidth;
        document.getElementById('inp-trans-width').value = curWidth;

        const curLabelSize = tr.labelSize || 13.5;
        document.getElementById('rng-trans-labelsize').value = curLabelSize;
        document.getElementById('inp-trans-labelsize').value = curLabelSize;

        document.getElementById('chk-trans-dashed').checked = !!tr.dashed;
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

    // Bind Format Switch Buttons
    document.getElementById('btn-fmt-split').addEventListener('click', () => {
      const st = stateMap.get(appState.selectedStateId);
      if (!st) return;
      st.format = 'split';
      appState.defaultFormat = 'split';
      syncInspectorUI();
      pushHistoryStep('Formato clásico (split)');
      scheduleRender();
    });

    document.getElementById('btn-fmt-inline').addEventListener('click', () => {
      const st = stateMap.get(appState.selectedStateId);
      if (!st) return;
      st.format = 'inline';
      appState.defaultFormat = 'inline';
      syncInspectorUI();
      pushHistoryStep('Formato en línea (inline)');
      scheduleRender();
    });

    // Bi-directional Slider & Manual Input Sync
    // 1. State Radius
    document.getElementById('rng-state-radius').addEventListener('input', e => {
      const val = parseInt(e.target.value, 10);
      document.getElementById('num-state-radius').value = val;
      const st = stateMap.get(appState.selectedStateId);
      if (st) { st.r = val; geometryCache.clear(); scheduleRender(); }
    });
    document.getElementById('rng-state-radius').addEventListener('change', () => pushHistoryStep('Cambiar radio de estado'));

    document.getElementById('num-state-radius').addEventListener('input', e => {
      let val = parseInt(e.target.value, 10);
      if (isNaN(val)) return;
      val = Math.min(95, Math.max(26, val));
      document.getElementById('rng-state-radius').value = val;
      const st = stateMap.get(appState.selectedStateId);
      if (st) { st.r = val; geometryCache.clear(); scheduleRender(); }
    });
    document.getElementById('num-state-radius').addEventListener('change', () => pushHistoryStep('Cambiar radio de estado'));

    // 2. Transition Label Size
    document.getElementById('rng-trans-labelsize').addEventListener('input', e => {
      const val = parseFloat(e.target.value);
      document.getElementById('inp-trans-labelsize').value = val;
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.labelSize = val; appState.defaultLabelSize = val; geometryCache.clear(); scheduleRender(); }
    });
    document.getElementById('rng-trans-labelsize').addEventListener('change', () => pushHistoryStep('Cambiar tamaño etiqueta'));

    document.getElementById('inp-trans-labelsize').addEventListener('input', e => {
      let val = parseFloat(e.target.value);
      if (isNaN(val)) return;
      val = Math.min(32, Math.max(10, val));
      document.getElementById('rng-trans-labelsize').value = val;
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.labelSize = val; appState.defaultLabelSize = val; geometryCache.clear(); scheduleRender(); }
    });
    document.getElementById('inp-trans-labelsize').addEventListener('change', () => pushHistoryStep('Cambiar tamaño etiqueta'));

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

    // 3. Annotation Font Size
    document.getElementById('rng-ann-fontsize').addEventListener('input', e => {
      const val = parseInt(e.target.value, 10);
      document.getElementById('num-ann-fontsize').value = val;
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.fontSize = val; scheduleRender(); }
    });
    document.getElementById('rng-ann-fontsize').addEventListener('change', () => pushHistoryStep('Cambiar fuente anotación'));

    document.getElementById('num-ann-fontsize').addEventListener('input', e => {
      let val = parseInt(e.target.value, 10);
      if (isNaN(val)) return;
      val = Math.min(48, Math.max(10, val));
      document.getElementById('rng-ann-fontsize').value = val;
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.fontSize = val; scheduleRender(); }
    });
    document.getElementById('num-ann-fontsize').addEventListener('change', () => pushHistoryStep('Cambiar fuente anotación'));

    document.getElementById('inp-state-name').addEventListener('input', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) { st.name = e.target.value; scheduleRender(); }
    });
    document.getElementById('inp-state-name').addEventListener('change', () => pushHistoryStep('Renombrar estado'));

    function syncDecimalToBinaryOutput(triggerHistory = false) {
      const decInput = document.getElementById('inp-state-output-dec');
      const bitsInput = document.getElementById('inp-state-output-bits');
      const outputInput = document.getElementById('inp-state-output');
      const st = stateMap.get(appState.selectedStateId);
      if (!st || !decInput || !bitsInput || !outputInput) return;

      const rawDec = decInput.value.trim();
      if (rawDec === '') return;

      const decVal = parseInt(rawDec, 10);
      if (isNaN(decVal) || decVal < 0) return;

      let bits = parseInt(bitsInput.value, 10);
      if (isNaN(bits) || bits < 1) bits = 1;
      if (bits > 32) bits = 32;

      let bin = (decVal >>> 0).toString(2);
      if (bin.length < bits) {
        bin = bin.padStart(bits, '0');
      } else if (bin.length > bits) {
        bits = bin.length;
        bitsInput.value = bits;
      }
      outputInput.value = bin;
      st.output = bin;
      scheduleRender();
      if (triggerHistory) pushHistoryStep('Cambiar salida de Moore (binario)');
    }

    function syncBinaryToDecimalInput() {
      const decInput = document.getElementById('inp-state-output-dec');
      const bitsInput = document.getElementById('inp-state-output-bits');
      const outputInput = document.getElementById('inp-state-output');
      if (!decInput || !bitsInput || !outputInput) return;

      const val = outputInput.value.trim();
      if (/^[01]+$/.test(val)) {
        decInput.value = parseInt(val, 2);
        bitsInput.value = Math.max(1, Math.min(32, val.length));
      } else {
        decInput.value = '';
      }
    }

    document.getElementById('inp-state-output').addEventListener('input', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) {
        st.output = e.target.value;
        syncBinaryToDecimalInput();
        scheduleRender();
      }
    });
    document.getElementById('inp-state-output').addEventListener('change', () => pushHistoryStep('Cambiar salida de Moore'));

    document.getElementById('inp-state-output-dec').addEventListener('input', () => syncDecimalToBinaryOutput(false));
    document.getElementById('inp-state-output-dec').addEventListener('change', () => syncDecimalToBinaryOutput(true));
    document.getElementById('inp-state-output-bits').addEventListener('input', () => syncDecimalToBinaryOutput(false));
    document.getElementById('inp-state-output-bits').addEventListener('change', () => syncDecimalToBinaryOutput(true));

    document.getElementById('chk-state-initial').addEventListener('change', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) {
        st.isInitial = e.target.checked;
        document.getElementById('box-initial-dir').classList.toggle('hidden', !st.isInitial);
        pushHistoryStep(st.isInitial ? 'Marcar como inicial' : 'Desmarcar inicial');
        scheduleRender();
      }
    });

    document.getElementById('sel-initial-dir').addEventListener('change', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) {
        st.initialDir = e.target.value;
        pushHistoryStep('Cambiar dirección flecha inicial');
        scheduleRender();
      }
    });

    document.getElementById('chk-state-final').addEventListener('change', e => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) {
        st.isFinal = e.target.checked;
        pushHistoryStep(st.isFinal ? 'Marcar aceptación' : 'Desmarcar aceptación');
        scheduleRender();
      }
    });

    document.getElementById('inp-trans-label').addEventListener('input', e => {
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.label = e.target.value; geometryCache.clear(); scheduleRender(); }
    });
    document.getElementById('inp-trans-label').addEventListener('change', () => pushHistoryStep('Cambiar condición flecha'));

    document.getElementById('rng-trans-width').addEventListener('input', e => {
      const val = parseFloat(e.target.value);
      document.getElementById('inp-trans-width').value = val;
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.strokeWidth = val; geometryCache.clear(); scheduleRender(); }
    });
    document.getElementById('rng-trans-width').addEventListener('change', () => pushHistoryStep('Cambiar grosor flecha'));

    document.getElementById('inp-trans-width').addEventListener('input', e => {
      let val = parseFloat(e.target.value);
      if (isNaN(val)) return;
      val = Math.min(8, Math.max(1, val));
      document.getElementById('rng-trans-width').value = val;
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.strokeWidth = val; geometryCache.clear(); scheduleRender(); }
    });
    document.getElementById('inp-trans-width').addEventListener('change', () => pushHistoryStep('Cambiar grosor flecha'));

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

    document.getElementById('chk-trans-dashed').addEventListener('change', e => {
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) {
        tr.dashed = e.target.checked;
        pushHistoryStep('Alternar línea punteada');
        scheduleRender();
      }
    });

    document.getElementById('inp-ann-title').addEventListener('input', e => {
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.title = e.target.value; scheduleRender(); }
    });
    document.getElementById('inp-ann-title').addEventListener('change', () => pushHistoryStep('Cambiar título subdiagrama'));

    document.getElementById('inp-ann-text').addEventListener('input', e => {
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.text = e.target.value; scheduleRender(); }
    });
    document.getElementById('inp-ann-text').addEventListener('change', () => pushHistoryStep('Cambiar texto anotación'));

    document.getElementById('sel-ann-shape').addEventListener('change', e => {
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.shapeType = e.target.value; pushHistoryStep('Cambiar forma geométrica'); scheduleRender(); }
    });

    document.getElementById('btn-toggle-group-collapse').addEventListener('click', () => {
      if (appState.selectedAnnId) toggleGroupFold(appState.selectedAnnId);
    });

    document.getElementById('btn-delete-state').addEventListener('click', deleteSelectedElements);
    document.getElementById('btn-delete-trans').addEventListener('click', deleteSelectedElements);
    document.getElementById('btn-delete-ann').addEventListener('click', deleteSelectedElements);
    document.getElementById('btn-delete-multi').addEventListener('click', deleteSelectedElements);
    document.getElementById('btn-group-selection').addEventListener('click', createGroupWithSelection);

    // Refresh Subdiagram Members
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
        openConfirmModal('Actualizar miembros del subdiagrama', parts.join(' '), () => {
          ann.memberIds = proposedIds;
          pushHistoryStep('Actualizar miembros del subdiagrama');
          scheduleRender();
          showToast(`${ann.memberIds.length} estados actualizados como miembros`);
        });
      });
    }

    // Batch Edit Controls (live: every change applies immediately, no Apply button)
    const selectedStates = () => appState.states.filter(s => appState.selIds.has(s.id));
    const selectedTransitions = () => appState.transitions.filter(t => appState.selTransIds.has(t.id));

    function bindLiveText(inputId, getSelected, setValue, historyLabel) {
      const input = document.getElementById(inputId);
      if (!input) return;
      input.addEventListener('input', () => {
        const selected = getSelected();
        if (!selected.length) return;
        selected.forEach(el => setValue(el, input.value));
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
        selected.forEach(el => setValue(el, v));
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
        if (isNaN(v) || v < min || v > max) return; // let the user finish typing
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

    const btnBatchFmtSplit = document.getElementById('batch-fmt-split');
    const btnBatchFmtInline = document.getElementById('batch-fmt-inline');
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

        let minX = Math.min(...selected.map(s => s.x));
        let maxX = Math.max(...selected.map(s => s.x));
        let minY = Math.min(...selected.map(s => s.y));
        let maxY = Math.max(...selected.map(s => s.y));

        if (alignType === 'left') selected.forEach(s => s.x = minX);
        if (alignType === 'right') selected.forEach(s => s.x = maxX);
        if (alignType === 'hcenter') { const mid = (minX + maxX) / 2; selected.forEach(s => s.x = mid); }
        if (alignType === 'top') selected.forEach(s => s.y = minY);
        if (alignType === 'bottom') selected.forEach(s => s.y = maxY);
        if (alignType === 'vcenter') { const mid = (minY + maxY) / 2; selected.forEach(s => s.y = mid); }

        geometryCache.clear();
        pushHistoryStep(`Alinear estados (${alignType})`);
        scheduleRender();
      });
    });

    /********************************************************************
     * 9b. FULL CUSTOM COLOR PICKER (HSV PAD, HUE BAR, FAVORITES & EYEDROPPER)
     ********************************************************************/
    let cp = null;
    const cpHandlers = {};
    const cpHistoryNames = {};
    const cpEl = document.getElementById('cp');
    const cpSv = document.getElementById('cp-sv');
    const cpH = document.getElementById('cp-h');
    const cpHex = document.getElementById('cp-hex');
    const cpEyedropper = document.getElementById('cp-eyedropper');
    const cpFavToggle = document.getElementById('cp-fav-toggle');

    function rgbToHsv(r, g, b) {
      r /= 255; g /= 255; b /= 255;
      const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
      let hh = 0;
      if (d) { hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; if (hh < 0) hh += 360; }
      return [hh, mx ? d / mx : 0, mx];
    }
    function hsvToHex(hh, s, v) {
      const f = n => { const k = (n + hh / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; };
      return rgbToHex(f(5), f(3), f(1));
    }
    function cpSet(id, hex) {
      const b = document.getElementById(id);
      if (!b) return;
      b.dataset.cp = hex;
      b.style.backgroundColor = hex;
    }
    function cpBind(id, onInput, historyName) {
      cpHandlers[id] = onInput;
      if (historyName) cpHistoryNames[id] = historyName;
      document.getElementById(id).addEventListener('click', (e) => {
        e.stopPropagation();
        openColorPicker(id);
      });
    }
    function getRecents() {
      try { return JSON.parse(localStorage.getItem('moore_studio_recent_colors')) || []; } catch (e) { return []; }
    }
    function cpSwatches(container, colors) {
      container.innerHTML = '';
      colors.forEach(hex => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'w-6 h-6 rounded-lg border border-slate-300 dark:border-slate-700 shadow-sm transition transform active:scale-90 hover:scale-110';
        b.style.backgroundColor = hex;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!cp) return;
          const [a, s, v] = rgbToHsv(...hexToRgb(hex));
          cp.h = a; cp.s = s; cp.v = v;
          cpApply();
        });
        container.appendChild(b);
      });
    }
    function cpRenderFavorites() {
      const favs = getFavoriteColors();
      const favContainer = document.getElementById('cp-favs');
      const emptyLbl = document.getElementById('cp-fav-empty');
      emptyLbl.style.display = favs.length ? 'none' : 'inline';
      cpSwatches(favContainer, favs);

      if (cp) {
        const currentHex = hsvToHex(cp.h, cp.s, cp.v).toUpperCase();
        const isFav = favs.includes(currentHex);
        cpFavToggle.className = isFav
          ? 'p-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-amber-500 transition'
          : 'p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition';
      }
    }
    function cpRender() {
      if (!cp) return;
      const hex = hsvToHex(cp.h, cp.s, cp.v);
      cpSv.style.background = `linear-gradient(to top,#000,rgba(0,0,0,0)),linear-gradient(to right,#fff,hsl(${cp.h},100%,50%))`;
      const k = document.getElementById('cp-svk'), hk = document.getElementById('cp-hk');
      k.style.left = (cp.s * 100) + '%'; k.style.top = ((1 - cp.v) * 100) + '%';
      hk.style.left = (cp.h / 360 * 100) + '%';
      document.getElementById('cp-prev').style.backgroundColor = hex;
      if (document.activeElement !== cpHex) cpHex.value = hex;
      cpRenderFavorites();
    }
    function cpApply() {
      if (!cp) return;
      cp.changed = true;
      const hex = hsvToHex(cp.h, cp.s, cp.v);
      cpSet(cp.id, hex);
      if (cpHandlers[cp.id]) cpHandlers[cp.id](hex);
      cpRender();
    }
    function cpDrag(el, fn) {
      let activePointerId = null;

      const update = e => {
        if (activePointerId !== null && e.pointerId !== activePointerId) return;
        e.preventDefault();
        fn(e);
      };

      const end = e => {
        if (activePointerId !== null && e.pointerId !== activePointerId) return;
        activePointerId = null;
        el.removeEventListener('pointermove', update);
        el.removeEventListener('pointerup', end);
        el.removeEventListener('pointercancel', end);
        el.removeEventListener('lostpointercapture', end);
        try {
          if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
        } catch (error) { /* capture already released */ }
      };

      el.addEventListener('pointerdown', e => {
        if (activePointerId !== null) return;
        e.stopPropagation();
        e.preventDefault();
        activePointerId = e.pointerId;
        try { el.setPointerCapture(e.pointerId); } catch (error) { /* fallback to element events */ }
        update(e);
        el.addEventListener('pointermove', update, { passive: false });
        el.addEventListener('pointerup', end);
        el.addEventListener('pointercancel', end);
        el.addEventListener('lostpointercapture', end);
      });
    }
    const clamp01 = v => (v >= 0 ? Math.min(1, v) : 0);
    cpDrag(cpSv, e => {
      if (!cp) return;
      const r = cpSv.getBoundingClientRect();
      cp.s = clamp01((e.clientX - r.left) / r.width);
      cp.v = 1 - clamp01((e.clientY - r.top) / r.height);
      cpApply();
    });
    cpDrag(cpH, e => {
      if (!cp) return;
      const r = cpH.getBoundingClientRect();
      cp.h = clamp01((e.clientX - r.left) / r.width) * 359.99;
      cpApply();
    });
    cpHex.addEventListener('input', () => {
      if (!cp) return;
      const v = cpHex.value.trim();
      if (/^#?[0-9a-f]{6}$/i.test(v)) {
        const [a, s, b] = rgbToHsv(...hexToRgb(v.startsWith('#') ? v : '#' + v));
        cp.h = a; cp.s = s; cp.v = b;
        cpApply();
      }
    });
    cpHex.addEventListener('keydown', e => { if (e.key === 'Enter') closeColorPicker(); e.stopPropagation(); });

    cpFavToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!cp) return;
      const hex = hsvToHex(cp.h, cp.s, cp.v).toUpperCase();
      let favs = getFavoriteColors();
      if (favs.includes(hex)) {
        favs = favs.filter(c => c !== hex);
        showToast('Color quitado de favoritos');
      } else {
        favs = [hex, ...favs].slice(0, 18);
        showToast('Color guardado en favoritos');
      }
      saveFavoriteColors(favs);
      cpRenderFavorites();
    });

    function openColorPicker(id) {
      if (cp && cp.id === id) { closeColorPicker(); return; }
      closeColorPicker();
      const b = document.getElementById(id);
      if (!b) return;
      const initialHex = b.dataset.cp || '#FFFFFF';
      const [a, s, v] = rgbToHsv(...hexToRgb(initialHex));
      cp = { id, h: a, s, v, changed: false, historyName: cpHistoryNames[id] || 'Cambiar color' };
      cpSwatches(document.getElementById('cp-recent'), getRecents());
      cpSwatches(document.getElementById('cp-pal'), [...STROKE_AND_ARROW_SWATCHES, ...FILL_SWATCHES]);
      cpRenderFavorites();
      cpEl.classList.remove('hidden');

      const r = b.getBoundingClientRect();
      let left = r.left - cpEl.offsetWidth - 12;
      if (left < 8) left = Math.min(r.right + 12, window.innerWidth - cpEl.offsetWidth - 8);
      cpEl.style.left = left + 'px';
      cpEl.style.top = Math.max(8, Math.min(r.top - 40, window.innerHeight - cpEl.offsetHeight - 8)) + 'px';
      cpRender();
    }

    function closeColorPicker() {
      if (!cp) return;
      stopCanvasEyedropper();
      if (cp.changed) {
        pushHistoryStep(cp.historyName || 'Cambiar color');
        const hex = hsvToHex(cp.h, cp.s, cp.v);
        try { localStorage.setItem('moore_studio_recent_colors', JSON.stringify([hex, ...getRecents().filter(c => c !== hex)].slice(0, 8))); } catch (e) {}
      }
      cp = null;
      cpEl.classList.add('hidden');
    }

    document.addEventListener('pointerdown', e => {
      if (appState.eyedropperActive) return;
      if (cp && !cpEl.contains(e.target) && !e.target.closest('.cp-btn')) closeColorPicker();
    }, true);

    function startCanvasEyedropper() {
      appState.eyedropperActive = true;
      document.body.classList.add('eyedropper-active');
      const banner = document.getElementById('eyedropper-banner');
      banner.classList.remove('hidden');
      banner.classList.add('flex');
    }

    function stopCanvasEyedropper() {
      appState.eyedropperActive = false;
      document.body.classList.remove('eyedropper-active');
      const banner = document.getElementById('eyedropper-banner');
      banner.classList.add('hidden');
      banner.classList.remove('flex');
    }

    document.getElementById('btn-cancel-eyedropper').addEventListener('click', stopCanvasEyedropper);

    cpEyedropper.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!cp) return;
      if (window.EyeDropper) {
        try {
          const eyeDropper = new window.EyeDropper();
          const result = await eyeDropper.open();
          if (result && result.sRGBHex) {
            applyEyedropperHex(result.sRGBHex);
          }
        } catch (err) {}
      } else {
        startCanvasEyedropper();
      }
    });

    function applyEyedropperHex(hex) {
      stopCanvasEyedropper();
      if (!cp || !HEX_RE.test(hex)) return;
      const [a, s, v] = rgbToHsv(...hexToRgb(hex));
      cp.h = a; cp.s = s; cp.v = v;
      cpApply();
      showToast(`Color ${hex.toUpperCase()} aplicado`);
    }

    // Bind color buttons to live model updates
    cpBind('col-state-fill', hex => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) { st.fill = hex; scheduleRender(); }
    });
    cpBind('col-state-stroke', hex => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) { st.stroke = hex; scheduleRender(); }
    });
    cpBind('col-state-text', hex => {
      const st = stateMap.get(appState.selectedStateId);
      if (st) { st.textColor = hex; scheduleRender(); }
    });
    cpBind('col-trans-color', hex => {
      const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
      if (tr) { tr.color = hex; scheduleRender(); }
    });
    cpBind('col-ann-fill', hex => {
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann && ann.type !== 'group-box' && ann.type !== 'text') { ann.fill = hex; scheduleRender(); }
    });
    cpBind('col-ann-stroke', hex => {
      const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
      if (ann) { ann.stroke = hex; scheduleRender(); }
    });

    // Bind batch color pickers
    cpBind('batch-col-fill', hex => {
      const selected = appState.states.filter(s => appState.selIds.has(s.id));
      selected.forEach(s => { s.fill = hex; });
      scheduleRender();
    }, 'Color de fondo en lote');
    cpBind('batch-col-stroke', hex => {
      const selected = appState.states.filter(s => appState.selIds.has(s.id));
      selected.forEach(s => { s.stroke = hex; });
      scheduleRender();
    }, 'Color de borde en lote');
    cpBind('batch-col-text', hex => {
      const selected = appState.states.filter(s => appState.selIds.has(s.id));
      selected.forEach(s => { s.textColor = hex; });
      scheduleRender();
    }, 'Color de texto en lote');
    cpBind('batch-col-trans', hex => {
      const selected = appState.transitions.filter(t => appState.selTransIds.has(t.id));
      selected.forEach(t => { t.color = hex; });
      scheduleRender();
    }, 'Color de flecha en lote');

    // Paint every color button from its markup default so no swatch starts blank
    document.querySelectorAll('.cp-btn[data-cp]').forEach(btn => {
      if (btn.id) cpSet(btn.id, btn.dataset.cp);
    });

    /********************************************************************
     * 10. PRESENTATION MODE ENGINE (SAVED VIEWS & LIVE ZOOM/FOLD)
     ********************************************************************/
    let presentationAnimationId = null;

    function openPresentationMode() {
      appState.presentationActive = true;
      document.body.classList.add('presentation-mode');
      updatePresentationViewsDropdown();
      if (appState.savedViews.length > 0) {
        appState.presentationIndex = 0;
        applySavedView(appState.savedViews[0], true);
      }
      showToast('Modo Presentación activo (F5/P o Esc para salir)');
    }

    function exitPresentationMode() {
      appState.presentationActive = false;
      document.body.classList.remove('presentation-mode');
      scheduleRender();
    }

    function updatePresentationViewsDropdown() {
      const sel = document.getElementById('pres-views-select');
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

    function smoothCameraTransition(targetView, duration = 650) {
      if (presentationAnimationId) cancelAnimationFrame(presentationAnimationId);
      const startX = appState.view.x;
      const startY = appState.view.y;
      const startScale = appState.view.scale;
      const startTime = performance.now();

      function easeInOutCubic(t) {
        return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
      scheduleRender();
    }

    function saveCurrentView(name) {
      const view = {
        id: uid('view'),
        name: name || `Vista ${appState.savedViews.length + 1}`,
        x: appState.view.x,
        y: appState.view.y,
        scale: appState.view.scale,
        collapsedGroups: appState.annotations.filter(a => a.type === 'group-box' && a.collapsed).map(a => a.id)
      };
      appState.savedViews.push(view);
      updatePresentationViewsDropdown();
      showToast(`Vista guardada: ${view.name}`);
      autoSaveToStorage();
    }

    document.getElementById('btn-presentation-mode').addEventListener('click', () => {
      if (appState.savedViews.length === 0) {
        openViewsModal();
      } else {
        openPresentationMode();
      }
    });
    document.getElementById('btn-pres-exit').addEventListener('click', exitPresentationMode);

    document.getElementById('btn-pres-next').addEventListener('click', () => {
      if (appState.savedViews.length === 0) return;
      appState.presentationIndex = (appState.presentationIndex + 1) % appState.savedViews.length;
      applySavedView(appState.savedViews[appState.presentationIndex], true);
      document.getElementById('pres-views-select').value = appState.savedViews[appState.presentationIndex].id;
    });

    document.getElementById('btn-pres-prev').addEventListener('click', () => {
      if (appState.savedViews.length === 0) return;
      appState.presentationIndex = (appState.presentationIndex - 1 + appState.savedViews.length) % appState.savedViews.length;
      applySavedView(appState.savedViews[appState.presentationIndex], true);
      document.getElementById('pres-views-select').value = appState.savedViews[appState.presentationIndex].id;
    });

    document.getElementById('pres-views-select').addEventListener('change', (e) => {
      const id = e.target.value;
      const idx = appState.savedViews.findIndex(v => v.id === id);
      if (idx !== -1) {
        appState.presentationIndex = idx;
        applySavedView(appState.savedViews[idx], true);
      }
    });

    document.getElementById('btn-pres-save-view').addEventListener('click', () => {
      const name = prompt('Nombre para esta vista de cámara:');
      if (name) saveCurrentView(name.trim());
    });
    document.getElementById('btn-pres-fit').addEventListener('click', fitDiagramToScreen);

    const viewsModal = document.getElementById('views-modal');
    function openViewsModal() {
      renderSavedViewsList();
      viewsModal.classList.remove('hidden');
      viewsModal.classList.add('flex');
    }
    function closeViewsModal() {
      viewsModal.classList.add('hidden');
      viewsModal.classList.remove('flex');
    }
    document.getElementById('views-modal-close').addEventListener('click', closeViewsModal);

    function renderSavedViewsList() {
      const list = document.getElementById('saved-views-list');
      if (appState.savedViews.length === 0) {
        list.innerHTML = '<div class="text-xs text-slate-400 py-3 text-center">No hay vistas guardadas todavía. Ajustá el zoom y guardá tu primera vista.</div>';
        return;
      }
      list.innerHTML = appState.savedViews.map((v, i) => `
        <div class="flex items-center justify-between p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
          <div class="flex items-center gap-2">
            <span class="font-bold text-slate-400">${i + 1}.</span>
            <span class="font-semibold text-slate-700 dark:text-slate-200">${escapeHtml(v.name)}</span>
          </div>
          <div class="flex items-center gap-1">
            <button data-apply-view="${v.id}" class="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 font-semibold text-[11px]">Ver</button>
            <button data-del-view="${v.id}" class="p-1 text-rose-500 hover:bg-rose-50 rounded-lg"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
          </div>
        </div>
      `).join('');
      lucide.createIcons();
    }

    document.getElementById('btn-save-current-view').addEventListener('click', () => {
      const inp = document.getElementById('inp-new-view-name');
      saveCurrentView(inp.value.trim());
      inp.value = '';
      renderSavedViewsList();
    });

    document.getElementById('btn-launch-presentation').addEventListener('click', () => {
      closeViewsModal();
      openPresentationMode();
    });

    document.getElementById('saved-views-list').addEventListener('click', (e) => {
      const applyBtn = e.target.closest('[data-apply-view]');
      if (applyBtn) {
        const id = applyBtn.dataset.applyView;
        const v = appState.savedViews.find(item => item.id === id);
        if (v) applySavedView(v, true);
        return;
      }
      const delBtn = e.target.closest('[data-del-view]');
      if (delBtn) {
        const id = delBtn.dataset.delView;
        appState.savedViews = appState.savedViews.filter(item => item.id !== id);
        renderSavedViewsList();
        updatePresentationViewsDropdown();
        autoSaveToStorage();
      }
    });

    /********************************************************************
     * 11. VISUAL HISTORY (TIMELINE) DRAWER
     ********************************************************************/
    const historyDrawer = document.getElementById('history-drawer');
    const historyTrack = document.getElementById('history-timeline-track');

    function toggleHistoryDrawer() {
      appState.historyDrawerOpen = !appState.historyDrawerOpen;
      historyDrawer.classList.toggle('closed', !appState.historyDrawerOpen);
      if (appState.historyDrawerOpen) renderHistoryTimeline();
    }

    function renderHistoryTimeline() {
      if (!appState.historyDrawerOpen) return;
      document.getElementById('history-step-count').textContent = `${historyStack.steps.length} pasos`;
      historyTrack.innerHTML = historyStack.steps.map((st, i) => {
        const isCurrent = i === historyStack.currentIndex;
        const timeStr = new Date(st.timestamp).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        return `
          <div data-hist-idx="${i}" class="shrink-0 w-36 p-2 rounded-xl border transition-all cursor-pointer ${
            isCurrent ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 shadow-md ring-2 ring-indigo-500' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
          }">
            <div class="h-16 w-full rounded overflow-hidden mb-1.5 border border-slate-100 dark:border-slate-800 pointer-events-none">
              ${st.svgThumb}
            </div>
            <div class="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(st.name)}</div>
            <div class="text-[9px] text-slate-400 mt-0.5">${timeStr} ${isCurrent ? '• Actual' : ''}</div>
          </div>
        `;
      }).join('');
    }

    document.getElementById('btn-history-timeline').addEventListener('click', toggleHistoryDrawer);
    document.getElementById('btn-close-history-drawer').addEventListener('click', toggleHistoryDrawer);
    historyTrack.addEventListener('click', (e) => {
      const card = e.target.closest('[data-hist-idx]');
      if (card) {
        const idx = parseInt(card.dataset.histIdx, 10);
        jumpToHistoryIndex(idx);
      }
    });

    /********************************************************************
     * 11b. MINIMAP INTERACTION HANDLERS & RESIZING
     ********************************************************************/
    let isDraggingMinimap = false;
    function panFromMinimapEvent(e) {
      const rect = minimapSvg.getBoundingClientRect();
      const rx = (e.clientX - rect.left) / rect.width;
      const ry = (e.clientY - rect.top) / rect.height;
      const worldX = minimapTransform.minX + rx * minimapTransform.sceneW;
      const worldY = minimapTransform.minY + ry * minimapTransform.sceneH;
      const mainRect = svg.getBoundingClientRect();
      appState.view.x = mainRect.width / 2 - worldX * appState.view.scale;
      appState.view.y = mainRect.height / 2 - worldY * appState.view.scale;
      updateViewportTransform();
    }

    minimapSvg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      isDraggingMinimap = true;
      minimapSvg.setPointerCapture(e.pointerId);
      panFromMinimapEvent(e);
    });
    minimapSvg.addEventListener('pointermove', (e) => {
      if (!isDraggingMinimap) return;
      panFromMinimapEvent(e);
    });
    minimapSvg.addEventListener('pointerup', () => {
      isDraggingMinimap = false;
    });

    const minimapResizeHandle = document.getElementById('minimap-resize-handle');
    let minimapResizeState = null;
    minimapResizeHandle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      minimapResizeHandle.setPointerCapture(e.pointerId);
      minimapResizeState = {
        startX: e.clientX,
        startY: e.clientY,
        startW: minimapPanel.offsetWidth,
        startH: minimapPanel.offsetHeight
      };
    });
    minimapResizeHandle.addEventListener('pointermove', (e) => {
      if (!minimapResizeState) return;
      const newW = Math.min(440, Math.max(150, minimapResizeState.startW + (e.clientX - minimapResizeState.startX)));
      const newH = Math.min(340, Math.max(110, minimapResizeState.startH - (e.clientY - minimapResizeState.startY)));
      minimapPanel.style.width = `${Math.round(newW)}px`;
      minimapPanel.style.height = `${Math.round(newH)}px`;
      renderMinimap();
    });
    minimapResizeHandle.addEventListener('pointerup', () => {
      minimapResizeState = null;
    });

    function setMinimapVisibility(visible) {
      appState.minimapVisible = visible;
      minimapPanel.classList.toggle('hidden', !visible);
      renderMinimap();
      showToast(visible ? 'Minimapa visible' : 'Minimapa oculto');
    }

    document.getElementById('btn-hide-minimap').addEventListener('click', () => setMinimapVisibility(false));
    document.getElementById('btn-toggle-minimap-btn').addEventListener('click', () => setMinimapVisibility(!appState.minimapVisible));

    /********************************************************************
     * 12. 100% NATIVE VECTOR PDF EXPORT & UNIFIED EXPORT ENGINE
     ********************************************************************/
    const btnExportMenu = document.getElementById('btn-export-menu');
    const exportDropdown = document.getElementById('export-dropdown');

    btnExportMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      exportDropdown.classList.toggle('hidden');
    });
    function closeExportDropdown() { exportDropdown.classList.add('hidden'); }
    document.addEventListener('click', (e) => {
      if (!btnExportMenu.contains(e.target) && !exportDropdown.contains(e.target)) closeExportDropdown();
    });

    exportDropdown.querySelectorAll('[data-exp]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const fmt = btn.dataset.exp;
        closeExportDropdown();

        if (fmt === 'json') {
          const dataStr = window.MooreCore.serializeProjectText({
            states: appState.states,
            transitions: appState.transitions,
            annotations: appState.annotations,
            savedViews: appState.savedViews
          }, { pretty: true });

          const blob = new Blob([dataStr], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `diagrama_moore_${new Date().toISOString().slice(0, 10)}.moore.json`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          showToast('Proyecto guardado (.moore.json)');
          return;
        }

        openExportPreview(fmt);
      });
    });

    let currentExportFmt = 'png-white';
    let exportPreviewBlobUrl = null;
    const exportPreviewModal = document.getElementById('export-preview-modal');

    function calculateDiagramBounds() {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

      // 1. States + Initial Arrow
      appState.states.forEach(s => {
        if (isStateInCollapsedGroup && isStateInCollapsedGroup(s.id)) return;
        const r = s.r || 38;
        minX = Math.min(minX, s.x - r);
        maxX = Math.max(maxX, s.x + r);
        minY = Math.min(minY, s.y - r);
        maxY = Math.max(maxY, s.y + r);

        if (s.isInitial) {
          const dir = s.initialDir || 'left';
          if (dir === 'left') minX = Math.min(minX, s.x - r - 65);
          else if (dir === 'right') maxX = Math.max(maxX, s.x + r + 65);
          else if (dir === 'top') minY = Math.min(minY, s.y - r - 65);
          else if (dir === 'bottom') maxY = Math.max(maxY, s.y + r + 65);
        }
      });

      // 2. Transitions (endpoints, control peaks, self-loops, and label pills)
      appState.transitions.forEach(t => {
        const geom = computeTransitionGeometry(t);
        if (!geom) return;

        minX = Math.min(minX, geom.sx, geom.ex, geom.handleX);
        maxX = Math.max(maxX, geom.sx, geom.ex, geom.handleX);
        minY = Math.min(minY, geom.sy, geom.ey, geom.handleY);
        maxY = Math.max(maxY, geom.sy, geom.ey, geom.handleY);

        if (geom.isLoop) {
          minX = Math.min(minX, geom.c1x, geom.c2x);
          maxX = Math.max(maxX, geom.c1x, geom.c2x);
          minY = Math.min(minY, geom.c1y, geom.c2y);
          maxY = Math.max(maxY, geom.c1y, geom.c2y);
        }

        if (t.label) {
          const pw = (geom.pillWidth || 30) / 2 + 8;
          const ph = (geom.pillHeight || 20) / 2 + 8;
          minX = Math.min(minX, geom.labelX - pw);
          maxX = Math.max(maxX, geom.labelX + pw);
          minY = Math.min(minY, geom.labelY - ph);
          maxY = Math.max(maxY, geom.labelY + ph);
        }
      });

      // 3. Annotations (boxes, stickies, text, shapes)
      appState.annotations.forEach(a => {
        const bounds = a.collapsed ? getCollapsedGroupPillBounds(a) : { w: a.width || 180, h: a.height || 120 };
        minX = Math.min(minX, a.x);
        maxX = Math.max(maxX, a.x + bounds.w);
        minY = Math.min(minY, a.y);
        maxY = Math.max(maxY, a.y + bounds.h);
      });

      if (!isFinite(minX) || !isFinite(minY)) {
        minX = 0; minY = 0; maxX = 400; maxY = 300;
      }

      const pad = 40;
      minX -= pad;
      minY -= pad;
      maxX += pad;
      maxY += pad;

      const width = Math.max(20, Math.ceil(maxX - minX));
      const height = Math.max(20, Math.ceil(maxY - minY));

      return { minX, minY, maxX, maxY, width, height };
    }

    function buildExportSvgClone({ transparent = false } = {}) {
      const bounds = calculateDiagramBounds();
      const { minX, minY, width, height } = bounds;

      // Render clean unselected state without handles or interactive halos
      const wasExporting = exporting;
      exporting = true;
      renderAll();

      const backAnnClone = document.getElementById('annotations-back-layer').cloneNode(true);
      const transClone = document.getElementById('transitions-layer').cloneNode(true);
      const statesClone = document.getElementById('states-layer').cloneNode(true);
      const frontAnnClone = document.getElementById('annotations-front-layer').cloneNode(true);

      exporting = wasExporting;
      renderAll();

      const bgRect = transparent ? '' : `<rect width="100%" height="100%" fill="#FFFFFF" />`;

      const svgString = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <style>
    text { font-family: 'JetBrains Mono', 'Inter', monospace, sans-serif; }
  </style>
  ${svgDefs.outerHTML}
  ${bgRect}
  <g transform="translate(${-minX}, ${-minY})">
    ${backAnnClone.outerHTML}
    ${transClone.outerHTML}
    ${statesClone.outerHTML}
    ${frontAnnClone.outerHTML}
  </g>
</svg>`;

      return { svgString, width, height, minX, minY };
    }

    function renderDiagramToCanvas(scale = 2, transparent = false) {
      return new Promise((resolve, reject) => {
        const { svgString, width, height } = buildExportSvgClone({ transparent });
        const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(width * scale);
          canvas.height = Math.round(height * scale);
          const ctx = canvas.getContext('2d');
          if (!transparent) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          } else {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          resolve({ canvas, width, height, svgString });
        };
        img.onerror = (err) => {
          URL.revokeObjectURL(url);
          reject(err);
        };
        img.src = url;
      });
    }

    async function downloadPng(transparent = false) {
      showToast(transparent ? 'Generando PNG transparente...' : 'Generando PNG...');
      const { canvas } = await renderDiagramToCanvas(2.5, transparent);
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `mef_moore_${transparent ? 'transparente_' : ''}${new Date().toISOString().slice(0, 10)}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('PNG exportado correctamente');
    }

    function downloadSvg() {
      const { svgString } = buildExportSvgClone({ transparent: false });
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mef_moore_${new Date().toISOString().slice(0, 10)}.svg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('SVG vectorial exportado');
    }

    async function downloadPdf() {
      showToast('Generando PDF...');
      const { canvas, width, height } = await renderDiagramToCanvas(3, false);
      const { jsPDF } = window.jspdf;
      const orientation = width >= height ? 'landscape' : 'portrait';
      const doc = new jsPDF({ orientation, unit: 'pt', format: [width, height] });
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height);
      doc.save(`mef_moore_${new Date().toISOString().slice(0, 10)}.pdf`);
      showToast('PDF guardado correctamente');
    }

    function updateExportPreview() {
      const isTrans = currentExportFmt === 'png-trans';
      const previewBg = document.getElementById('export-preview-bg');
      const previewImg = document.getElementById('export-preview-img');
      const previewDims = document.getElementById('export-preview-dims');
      const previewFmtBadge = document.getElementById('export-preview-fmt-badge');
      const downloadLabel = document.getElementById('export-download-label');

      if (previewBg) previewBg.classList.toggle('hidden', !isTrans);
      if (previewImg) previewImg.style.background = isTrans ? 'transparent' : '#FFFFFF';

      if (previewFmtBadge) {
        const labels = {
          'png-white': 'PNG Blanco',
          'png-trans': 'PNG Transparente',
          'svg': 'SVG Vector',
          'pdf': 'PDF Documento'
        };
        previewFmtBadge.textContent = labels[currentExportFmt] || currentExportFmt.toUpperCase();
      }

      if (downloadLabel) {
        const btnLabels = {
          'png-white': 'Descargar PNG',
          'png-trans': 'Descargar PNG Transparente',
          'svg': 'Descargar SVG',
          'pdf': 'Descargar PDF'
        };
        downloadLabel.textContent = btnLabels[currentExportFmt] || 'Descargar';
      }

      document.querySelectorAll('[data-exp-fmt]').forEach(b => {
        const active = b.dataset.expFmt === currentExportFmt;
        b.classList.toggle('bg-indigo-600', active);
        b.classList.toggle('text-white', active);
        b.classList.toggle('border-indigo-600', active);
        b.classList.toggle('bg-slate-100', !active);
        b.classList.toggle('dark:bg-slate-800', !active);
        b.classList.toggle('text-slate-700', !active);
        b.classList.toggle('dark:text-slate-200', !active);
        b.classList.toggle('border-slate-200', !active);
        b.classList.toggle('dark:border-slate-700', !active);
      });

      try {
        const { svgString, width, height } = buildExportSvgClone({ transparent: isTrans });
        if (previewDims) previewDims.textContent = `${width} × ${height} px`;

        if (exportPreviewBlobUrl) URL.revokeObjectURL(exportPreviewBlobUrl);
        const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
        exportPreviewBlobUrl = URL.createObjectURL(blob);
        if (previewImg) previewImg.src = exportPreviewBlobUrl;
      } catch (err) {
        console.error('Error generando vista previa:', err);
      }
    }

    function openExportPreview(fmt = 'png-white') {
      if (appState.states.length === 0 && appState.annotations.length === 0) {
        showToast('El lienzo está vacío');
        return;
      }
      currentExportFmt = fmt;
      if (exportPreviewModal) {
        exportPreviewModal.classList.remove('hidden');
        exportPreviewModal.classList.add('flex');
      }
      updateExportPreview();
    }

    function closeExportPreview() {
      if (exportPreviewModal) {
        exportPreviewModal.classList.add('hidden');
        exportPreviewModal.classList.remove('flex');
      }
      if (exportPreviewBlobUrl) {
        URL.revokeObjectURL(exportPreviewBlobUrl);
        exportPreviewBlobUrl = null;
      }
    }

    const btnExportCancel = document.getElementById('btn-export-cancel');
    if (btnExportCancel) btnExportCancel.addEventListener('click', closeExportPreview);

    const btnExportClose = document.getElementById('export-preview-close');
    if (btnExportClose) btnExportClose.addEventListener('click', closeExportPreview);

    if (exportPreviewModal) {
      exportPreviewModal.addEventListener('click', e => {
        if (e.target === exportPreviewModal) closeExportPreview();
      });
    }

    document.querySelectorAll('[data-exp-fmt]').forEach(btn => {
      btn.addEventListener('click', () => {
        currentExportFmt = btn.dataset.expFmt;
        updateExportPreview();
      });
    });

    const btnExportDownload = document.getElementById('btn-export-download');
    if (btnExportDownload) {
      btnExportDownload.addEventListener('click', async () => {
        closeExportPreview();
        try {
          if (currentExportFmt === 'png-white') {
            await downloadPng(false);
          } else if (currentExportFmt === 'png-trans') {
            await downloadPng(true);
          } else if (currentExportFmt === 'svg') {
            downloadSvg();
          } else if (currentExportFmt === 'pdf') {
            await downloadPdf();
          }
        } catch (err) {
          console.error(err);
          showToast('Error durante la exportación');
        }
      });
    }

    /********************************************************************
     * 13. SEARCH & RENAME MODAL + MOORE TRANSITION TABLE MODAL
     ********************************************************************/
    const searchModal = document.getElementById('search-modal');
    const tableModal = document.getElementById('table-modal');

    document.getElementById('btn-open-search').addEventListener('click', openSearchModal);
    document.getElementById('search-modal-close').addEventListener('click', closeSearchModal);

    function openSearchModal() {
      searchModal.classList.remove('hidden');
      searchModal.classList.add('flex');
      renderSearchResults('');
      document.getElementById('inp-search-filter').focus();
    }
    function closeSearchModal() {
      searchModal.classList.add('hidden');
      searchModal.classList.remove('flex');
    }

    document.getElementById('inp-search-filter').addEventListener('input', e => {
      renderSearchResults(e.target.value.trim().toLowerCase());
    });

    function renderSearchResults(filter) {
      const list = document.getElementById('search-results-list');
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

    document.getElementById('search-results-list').addEventListener('click', e => {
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

    document.getElementById('search-results-list').addEventListener('change', e => {
      const id = e.target.closest('[data-st-id]').dataset.stId;
      const st = stateMap.get(id);
      if (!st) return;
      if (e.target.classList.contains('st-name-edit')) st.name = e.target.value.trim();
      if (e.target.classList.contains('st-out-edit')) st.output = e.target.value.trim();
      pushHistoryStep('Editar estado desde búsqueda');
      scheduleRender();
    });

    document.getElementById('btn-open-table').addEventListener('click', openTableModal);
    document.getElementById('table-modal-close').addEventListener('click', closeTableModal);

    function openTableModal() {
      tableModal.classList.remove('hidden');
      tableModal.classList.add('flex');
      renderMooreTable();
    }
    function closeTableModal() {
      tableModal.classList.add('hidden');
      tableModal.classList.remove('flex');
    }

    function renderMooreTable() {
      const content = document.getElementById('table-modal-content');
      if (appState.states.length === 0) {
        content.innerHTML = '<div class="text-xs text-slate-400 py-6 text-center">El diagrama no tiene estados para tabular</div>';
        return;
      }
      const alphabet = new Set();
      appState.transitions.forEach(t => {
        if (t.label) {
          String(t.label).split(/[,/]/).forEach(item => {
            const trimmed = item.trim();
            if (trimmed) alphabet.add(trimmed);
          });
        }
      });
      const inputs = Array.from(alphabet).sort();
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
              return String(t.label || '').split(/[,/]/).map(item => item.trim()).includes(inp);
            });
            const targetNames = matchTrans.map(t => stateMap.get(t.to)?.name || '?').join(', ') || '—';
            return `<td class="p-2 border border-slate-200 dark:border-slate-700 font-mono text-center">${escapeHtml(targetNames)}</td>`;
          }).join('')}
        </tr>`;
      });
      html += '</tbody></table>';
      content.innerHTML = html;
    }

    /********************************************************************
     * 14. DRAFTS UI, CLIPBOARD, LABEL EDITOR & MODALS
     ********************************************************************/
    function latestDraftId() {
      const keys = Object.keys(drafts.items);
      return keys.sort((a, b) => (drafts.items[b].updated || 0) - (drafts.items[a].updated || 0))[0];
    }

    function openDraft(id, fit) {
      if (id !== drafts.currentId) flushDraft();
      const d = drafts.items[id];
      if (!d) return;
      drafts.currentId = id;
      const norm = normalizeProjectData(d.states, d.transitions, d.annotations, d.savedViews);
      appState.states = norm.states;
      appState.transitions = norm.transitions;
      appState.annotations = norm.annotations;
      appState.savedViews = norm.savedViews;
      appState.view = d.view || { x: 0, y: 0, scale: 1 };
      rebuildStateMap();
      geometryCache.clear();
      historyStack.steps = [];
      historyStack.currentIndex = -1;
      document.getElementById('draft-name').textContent = d.name;
      clearSelection();
      pushHistoryStep('Abrir borrador');
      scheduleRender();
      if (fit) fitDiagramToScreen();
      persistDrafts();
    }

    function createDraft(name, states, transitions, annotations, savedViews) {
      flushDraft();
      const id = uid('dr');
      const norm = normalizeProjectData(states, transitions, annotations, savedViews);
      drafts.items[id] = {
        id,
        name: name || `Borrador ${Object.keys(drafts.items).length + 1}`,
        updated: Date.now(),
        states: norm.states,
        transitions: norm.transitions,
        annotations: norm.annotations,
        savedViews: norm.savedViews,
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

    const projectModal = document.getElementById('project-modal');
    const draftList = document.getElementById('draft-list');
    function renderProjectModal() {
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
      lucide.createIcons();
    }

    function openProject() { flushDraft(); renderProjectModal(); projectModal.classList.remove('hidden'); projectModal.classList.add('flex'); }
    function closeProject() { projectModal.classList.add('hidden'); projectModal.classList.remove('flex'); }
    document.getElementById('btn-project').addEventListener('click', openProject);
    document.getElementById('project-close').addEventListener('click', closeProject);

    draftList.addEventListener('click', e => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const id = btn.closest('[data-id]').dataset.id;
      if (btn.dataset.act === 'open') { openDraft(id, false); closeProject(); }
      else openConfirmModal('¿Eliminar este borrador?', 'Se borrará permanentemente de este navegador.', () => deleteDraft(id));
    });

    document.getElementById('btn-new-blank').addEventListener('click', () => {
      createDraft('Diagrama en blanco', [], [], [], []);
      closeProject();
      showToast('Nuevo diagrama en blanco listo');
    });

    document.getElementById('btn-new-sample').addEventListener('click', () => {
      loadSampleMooreMachine();
      closeProject();
      showToast('Ejemplo de Moore cargado');
    });

    let confirmCallback = null;
    function openConfirmModal(title, msg, onOk) {
      document.getElementById('confirm-title').textContent = title;
      document.getElementById('confirm-msg').textContent = msg;
      confirmCallback = onOk;
      const m = document.getElementById('confirm-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
    }
    function closeConfirmModal() {
      const m = document.getElementById('confirm-modal');
      m.classList.add('hidden');
      m.classList.remove('flex');
      confirmCallback = null;
    }
    document.getElementById('confirm-cancel').addEventListener('click', closeConfirmModal);
    document.getElementById('confirm-ok').addEventListener('click', () => {
      if (confirmCallback) confirmCallback();
      closeConfirmModal();
    });

    const labelEditor = document.getElementById('label-editor');
    let editingTransId = null;
    function openLabelEditor(transId) {
      const tr = appState.transitions.find(t => t.id === transId);
      if (!tr) return;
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

    function closeLabelEditor(save = true) {
      if (labelEditor.style.display === 'none') return;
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

    labelEditor.addEventListener('keydown', e => {
      if (e.key === 'Enter') closeLabelEditor(true);
      if (e.key === 'Escape') closeLabelEditor(false);
    });
    labelEditor.addEventListener('blur', () => closeLabelEditor(true));

    function worldToScreen(wx, wy) {
      const rect = svg.getBoundingClientRect();
      return {
        x: rect.left + appState.view.x + wx * appState.view.scale,
        y: rect.top + appState.view.y + wy * appState.view.scale
      };
    }

    function handleConnectStateTap(stId) {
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

    function createNewStateAt(x, y) {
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

    function fitDiagramToScreen() {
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

      const rect = svg.getBoundingClientRect();
      const scale = Math.min(2.5, Math.max(0.25, Math.min(rect.width / sceneW, rect.height / sceneH)));
      appState.view.scale = scale;
      appState.view.x = rect.width / 2 - (minX + sceneW / 2) * scale;
      appState.view.y = rect.height / 2 - (minY + sceneH / 2) * scale;
      updateViewportTransform();
    }

    function setMode(newMode) {
      appState.mode = newMode;
      document.querySelectorAll('.mode-btn').forEach(btn => {
        const isCurrent = btn.dataset.mode === newMode;
        btn.classList.toggle('on', isCurrent);
        btn.classList.toggle('bg-indigo-600', isCurrent);
        btn.classList.toggle('text-white', isCurrent);
        btn.classList.toggle('shadow-md', isCurrent);
      });
    }

    // Attach click to all mode buttons
    document.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });

    // Multi-Selection Toggle Button
    const btnMultiToggle = document.getElementById('btn-multi');
    function syncMultiBtn() {
      if (!btnMultiToggle) return;
      btnMultiToggle.classList.toggle('on', !!appState.multi);
      btnMultiToggle.classList.toggle('bg-indigo-600', !!appState.multi);
      btnMultiToggle.classList.toggle('text-white', !!appState.multi);
      btnMultiToggle.classList.toggle('shadow-md', !!appState.multi);
    }
    if (btnMultiToggle) {
      btnMultiToggle.addEventListener('click', () => {
        appState.multi = !appState.multi;
        if (appState.multi && appState.mode !== 'select') setMode('select');
        syncMultiBtn();
        showToast(appState.multi ? 'Selección múltiple activada: marcá estados o flechas' : 'Selección múltiple desactivada');
      });
    }

    const btnAnnMenu = document.getElementById('btn-annotation-menu');
    const annDropdown = document.getElementById('annotation-dropdown');
    btnAnnMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      annDropdown.classList.toggle('hidden');
    });
    function closeAnnotationDropdown() { annDropdown.classList.add('hidden'); }
    annDropdown.querySelectorAll('[data-add-ann]').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.addAnn;
        closeAnnotationDropdown();
        const center = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
        insertAnnotationAt(type, snapValue(center.x), snapValue(center.y));
      });
    });

    document.getElementById('btn-theme').addEventListener('click', () => {
      const isDarkTheme = document.documentElement.classList.toggle('dark');
      try { localStorage.setItem('moore_studio_theme', isDarkTheme ? 'dark' : 'light'); } catch (e) {}
      renderHistoryTimeline();
      scheduleRender();
    });

    function updateSmartGuidesBtn() {
      const btn = document.getElementById('btn-smart-guides');
      if (appState.smartGuides) {
        btn.className = 'flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-pink-50 dark:bg-pink-950/40 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800 transition active:scale-95';
        btn.title = 'Guías inteligentes (Activas)';
      } else {
        btn.className = 'flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent transition active:scale-95';
        btn.title = 'Guías inteligentes (Desactivadas)';
      }
    }

    document.getElementById('btn-smart-guides').addEventListener('click', () => {
      appState.smartGuides = !appState.smartGuides;
      updateSmartGuidesBtn();
      showToast(appState.smartGuides ? 'Guías inteligentes activadas' : 'Guías inteligentes desactivadas');
    });

    document.getElementById('btn-snap').addEventListener('click', () => {
      appState.snapToGrid = !appState.snapToGrid;
      const btn = document.getElementById('btn-snap');
      btn.classList.toggle('opacity-50', !appState.snapToGrid);
      btn.title = appState.snapToGrid ? 'Imantar a la grilla (Activo)' : 'Imantar a la grilla (Inactivo)';
      showToast(appState.snapToGrid ? 'Imantado a grilla activado' : 'Imantado a grilla desactivado');
    });

    document.getElementById('btn-grid-cycle').addEventListener('click', () => {
      if (appState.gridMode === 'lines') appState.gridMode = 'dots';
      else if (appState.gridMode === 'dots') appState.gridMode = 'none';
      else appState.gridMode = 'lines';
      applyGridMode();
      showToast(`Grilla: ${appState.gridMode === 'lines' ? 'Líneas' : appState.gridMode === 'dots' ? 'Puntos' : 'Sin grilla'}`);
    });

    function zoomAtScreenPoint(factor, clientX, clientY) {
      const rect = svg.getBoundingClientRect();
      const px = clientX - rect.left, py = clientY - rect.top;
      const v = appState.view;
      const next = Math.min(3.5, Math.max(0.2, v.scale * factor));
      if (next === v.scale) return;
      const wx = (px - v.x) / v.scale, wy = (py - v.y) / v.scale;
      v.scale = next;
      v.x = px - wx * next;
      v.y = py - wy * next;
      updateViewportTransform();
      autoSaveToStorage();
    }
    function zoomAtCenter(factor) {
      const rect = svg.getBoundingClientRect();
      zoomAtScreenPoint(factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
    }
    document.getElementById('btn-zoom-in').addEventListener('click', () => zoomAtCenter(1.25));
    document.getElementById('btn-zoom-out').addEventListener('click', () => zoomAtCenter(1 / 1.25));
    document.getElementById('btn-zoom-reset').addEventListener('click', () => {
      const rect = svg.getBoundingClientRect();
      zoomAtScreenPoint(1 / appState.view.scale, rect.left + rect.width / 2, rect.top + rect.height / 2);
    });
    // Rueda: Ctrl/⌘ + rueda (o pellizco en trackpad) = zoom; rueda normal = desplazar
    svg.addEventListener('wheel', (e) => {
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
    }, { passive: false });
    document.getElementById('btn-zoom-fit').addEventListener('click', fitDiagramToScreen);
    document.getElementById('btn-undo').addEventListener('click', undo);
    document.getElementById('btn-redo').addEventListener('click', redo);

    document.addEventListener('keydown', (e) => {
      const isInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
      if (isInput) return;

      if (e.key === 'F5' || (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        e.preventDefault();
        if (appState.presentationActive) exitPresentationMode();
        else openPresentationMode();
        return;
      }

      if (e.key === 'Escape') {
        if (appState.presentationActive) { exitPresentationMode(); return; }
        clearSelection();
        closeContextMenu();
        closeSearchModal();
        closeTableModal();
        closeProject();
        closeViewsModal();
        closeColorPicker();
        closeExportPreview();
        return;
      }

      if (appState.presentationActive) {
        if (e.key === 'ArrowRight' || e.key === ' ') {
          document.getElementById('btn-pres-next').click();
        } else if (e.key === 'ArrowLeft') {
          document.getElementById('btn-pres-prev').click();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openSearchModal();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); copySelection(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') { e.preventDefault(); copySelection(); deleteSelectedElements(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteClipboard(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAllStates();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) { e.preventDefault(); zoomAtCenter(1.25); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); zoomAtCenter(1 / 1.25); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); fitDiagramToScreen(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelectedElements();
      }
    });

    function loadSampleMooreMachine() {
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
      ]);
    }

    /********************************************************************
     * 15. BOOTSTRAP APPLICATION ON LOAD
     ********************************************************************/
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
      appState.tabletMode = isTabletDevice();
      syncTabletModeUI();
      lucide.createIcons();
      updateSmartGuidesBtn();
      applyGridMode();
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
  




        // Reset curve and reverse direction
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

        // Batch Renumbering
    const btnBatchRenumber = document.getElementById('btn-batch-renumber');
    if (btnBatchRenumber) {
      btnBatchRenumber.addEventListener('click', () => {
        if (!appState.states.length) return;
        const prefix = document.getElementById('batch-prefix').value.trim() || 'q';
        const startIdx = Number(document.getElementById('batch-start').value) || 0;
        const order = document.getElementById('batch-order').value;

        const list = [...appState.states];
        if (order === 'pos') {
          list.sort((a, b) => (Math.abs(a.x - b.x) > 40 ? a.x - b.x : a.y - b.y));
        }
        list.forEach((s, idx) => {
          s.name = `${prefix}${startIdx + idx}`;
        });
        pushHistoryStep('Renumerar estados');
        renderAll();
        renderSearchResults('');
        showToast('Estados renumerados correctamente');
      });
    }
        // Table Export Handlers (CSV, MD, LaTeX, PNG)
    document.querySelectorAll('[data-tbl-exp]').forEach(btn => {
      btn.addEventListener('click', () => {
        const fmt = btn.dataset.tblExp;
        if (!appState.states.length) {
          showToast('No hay estados para exportar');
          return;
        }

        const alphabetSet = new Set();
        appState.transitions.forEach(t => {
          if (t.label) {
            String(t.label).split(/[,/]/).forEach(item => {
              const trimmed = item.trim();
              if (trimmed) alphabetSet.add(trimmed);
            });
          }
        });
        const alphabet = Array.from(alphabetSet).sort();
        if (!alphabet.length) alphabet.push('0', '1');

        const rows = appState.states.map(s => {
          const nextCols = alphabet.map(inp => {
            const tr = appState.transitions.find(t => {
              if (t.from !== s.id) return false;
              const labels = String(t.label || '').split(/[,/]/).map(x => x.trim());
              return labels.includes(inp);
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
          const blob = new Blob(['﻿' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8' });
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
          navigator.clipboard?.writeText(lines.join('\n')).then(() => showToast('Tabla Markdown copiada al portapapeles'), () => showToast('No se pudo copiar al portapapeles'));
        } else if (fmt === 'latex') {
          const BS = '\\';
          const cols = 'l' + 'c'.repeat(alphabet.length) + 'c';
          const headers = ['Estado $Q$', ...alphabet.map(s => `$${BS}delta(q, ${s})$`), `Salida $${BS}lambda$`];
          const body = rows.map(r => {
            const stClean = r.displayName.replace('→', `$${BS}rightarrow$`).replace(/\*/g, `$^*$`);
            return stClean + ' & ' + [...r.next, r.output].join(' & ') + ` ${BS}${BS}`;
          }).join('\n  ');
          const tex = [`${BS}begin{tabular}{|${cols.split('').join('|')}|}`, `${BS}hline`, headers.join(' & ') + ` ${BS}${BS}`, `${BS}hline`, body, `${BS}hline`, `${BS}end{tabular}`].join('\n  ');
          navigator.clipboard?.writeText(tex).then(() => showToast('Código LaTeX copiado al portapapeles'), () => showToast('No se pudo copiar al portapapeles'));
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

  