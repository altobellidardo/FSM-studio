/*
 * MooreStudio - Application State Model & Swatches
 */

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

const escapeHtml = (window.MooreCore && window.MooreCore.escapeHtml)
  ? window.MooreCore.escapeHtml
  : value => String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

function coreSymbols() {
  return window.MooreCore || {};
}

function normalizeAlphabetList(value, transitions) {
  const { normalizeAlphabet, sortSymbols, symbolsInUse } = coreSymbols();
  const declared = Array.isArray(value) && normalizeAlphabet
    ? normalizeAlphabet(value).symbols
    : [];
  if (declared.length) return declared;
  if (!sortSymbols || !symbolsInUse) return [];
  return sortSymbols(symbolsInUse({ transitions: Array.isArray(transitions) ? transitions : [] }));
}

function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).substr(2, 9)}`;
}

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
  savedViews: [],
  alphabet: []
};

const stateMap = new Map();
function rebuildStateMap() {
  stateMap.clear();
  appState.states.forEach(s => { stateMap.set(s.id, s); });
}

function normalizeProjectData(states = [], transitions = [], annotations = [], savedViews = [], alphabet = null) {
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
    savedViews: normSavedViews,
    alphabet: normalizeAlphabetList(alphabet, normTransitions)
  };
}
