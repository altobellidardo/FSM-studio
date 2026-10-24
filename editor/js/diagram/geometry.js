/*
 * MooreStudio - Diagram Geometry, Coordinates & Visual Transforms
 */
import { appState, stateMap } from '../state/model.js';

export const svg = document.getElementById('main-svg');
export const viewport = document.getElementById('viewport');
export const gridTransformLayer = document.getElementById('grid-transform-layer');
export const infiniteGridRect = document.getElementById('infinite-grid-rect');
export const annotationsBackLayer = document.getElementById('annotations-back-layer');
export const transitionsLayer = document.getElementById('transitions-layer');
export const tempConnectionLayer = document.getElementById('temp-connection-layer');
export const statesLayer = document.getElementById('states-layer');
export const annotationsFrontLayer = document.getElementById('annotations-front-layer');
export const handlesLayer = document.getElementById('handles-layer');
export const smartGuidesLayer = document.getElementById('smart-guides-layer');
export const svgDefs = document.getElementById('svg-defs');

export function screenToWorld(clientX, clientY) {
  const rect = svg.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  return {
    x: (sx - appState.view.x) / appState.view.scale,
    y: (sy - appState.view.y) / appState.view.scale
  };
}

export function worldToScreen(wx, wy) {
  const rect = svg.getBoundingClientRect();
  return {
    x: rect.left + appState.view.x + wx * appState.view.scale,
    y: rect.top + appState.view.y + wy * appState.view.scale
  };
}

export function snapValue(val) {
  if (!appState.snapToGrid) return Math.round(val);
  return Math.round(val / appState.gridSize) * appState.gridSize;
}

export function ensureArrowMarker(color) {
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

export let exporting = false;

/** Only the declaring module may reassign a live binding. */
export function setExporting(value) {
  exporting = value;
}
export const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function hexToRgb(hex) {
  let s = String(hex || '#000000').replace('#', '');
  if (s.length === 3)
    s = s
      .split('')
      .map(c => c + c)
      .join('');
  const n = parseInt(s, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map(v =>
        Math.round(Math.max(0, Math.min(255, v)))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
      .toUpperCase()
  );
}

function lum(c) {
  return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
}

function mixHex(a, b, t) {
  const A = hexToRgb(a),
    B = hexToRgb(b);
  return rgbToHex(...A.map((v, i) => v + (B[i] - v) * t));
}

export function isDark() {
  return !exporting && document.documentElement.classList.contains('dark');
}

export function ink(c) {
  if (!isDark() || !HEX_RE.test(c)) return c;
  const rgb = hexToRgb(c);
  if (lum(rgb) > 0.45) return c;
  return Math.max(...rgb) - Math.min(...rgb) < 45 ? '#E2E8F0' : mixHex(c, '#FFFFFF', 0.55);
}

export function fillInk(c) {
  if (!isDark() || !HEX_RE.test(c)) return c;
  return lum(hexToRgb(c)) > 0.45 ? mixHex(c, '#0F172A', 0.82) : c;
}

export const geometryCache = new Map();
const GEOM_CACHE_MAX = 4000;
const _geomSet = geometryCache.set.bind(geometryCache);
geometryCache.set = (k, v) => {
  if (geometryCache.size >= GEOM_CACHE_MAX) geometryCache.clear();
  return _geomSet(k, v);
};

export function isPointInsideBox(px, py, box) {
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

export function getGroupMemberStates(group) {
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

export function isStateInCollapsedGroup(stateId) {
  return getContainingCollapsedGroup(stateId) !== null;
}

export function getCollapsedGroupPillBounds(group) {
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

export function computeTransitionGeometry(t) {
  const gSourceGroup = getContainingCollapsedGroup(t.from);
  const gTargetGroup = getContainingCollapsedGroup(t.to);

  if (gSourceGroup && gTargetGroup && gSourceGroup.id === gTargetGroup.id) {
    return null;
  }

  const rawSource = stateMap.get(t.from);
  const rawTarget = stateMap.get(t.to);
  if (!rawSource || !rawTarget) return null;

  const source = gSourceGroup
    ? {
        id: gSourceGroup.id,
        x: getCollapsedGroupPillBounds(gSourceGroup).cx,
        y: getCollapsedGroupPillBounds(gSourceGroup).cy,
        r: 25,
        isGroup: true
      }
    : rawSource;

  const target = gTargetGroup
    ? {
        id: gTargetGroup.id,
        x: getCollapsedGroupPillBounds(gTargetGroup).cx,
        y: getCollapsedGroupPillBounds(gTargetGroup).cy,
        r: 25,
        isGroup: true
      }
    : rawTarget;

  const cacheKey = `${t.id}_${source.x}_${source.y}_${source.r}_${target.x}_${target.y}_${target.r}_${t.cxOffset}_${t.cyOffset}_${t.loopAngle}_${t.loopDist}_${t.labelDx}_${t.labelDy}_${t.labelSize}_${t.isPortal}_${t.portalAngle}_${t.portalDist}`;
  if (geometryCache.has(cacheKey)) {
    return geometryCache.get(cacheKey);
  }

  const fontSize = typeof t.labelSize === 'number' ? t.labelSize : 13.5;
  const labelStr = t.label !== undefined ? String(t.label) : '';
  const charW = fontSize * 0.66;
  const pillWidth = Math.max(fontSize * 1.75, labelStr.length * charW + fontSize * 1.05);
  const pillHeight = Math.max(20, fontSize * 1.65);

  if (t.isPortal && source.id !== target.id) {
    const angle =
      typeof t.portalAngle === 'number'
        ? t.portalAngle
        : typeof t.loopAngle === 'number' && t.loopAngle !== 0
          ? t.loopAngle
          : Math.PI / 2;
    const r = source.r || 32;
    const stubLen = typeof t.portalDist === 'number' ? t.portalDist : 32;

    const sx = source.x + r * Math.cos(angle);
    const sy = source.y + r * Math.sin(angle);
    const ex = sx + stubLen * Math.cos(angle);
    const ey = sy + stubLen * Math.sin(angle);

    const targetName = (target && (target.name || target.id)) || 'ERROR';
    const rawLabel = t.label !== undefined ? String(t.label) : '';
    const portalLabel = rawLabel ? `${rawLabel} ➜ ${targetName}` : `➜ ${targetName}`;

    const portalCharW = fontSize * 0.64;
    const portalPillWidth = Math.max(fontSize * 2.2, portalLabel.length * portalCharW + fontSize * 1.2);
    const portalPillHeight = Math.max(20, fontSize * 1.65);

    const labelX = ex + (portalPillWidth / 2 + 6) * Math.cos(angle) + (t.labelDx || 0);
    const labelY = ey + (portalPillHeight / 2 + 6) * Math.sin(angle) + (t.labelDy || 0);

    const pathData = `M ${sx} ${sy} L ${ex} ${ey}`;

    const geom = {
      sx,
      sy,
      ex,
      ey,
      handleX: ex,
      handleY: ey,
      labelX,
      labelY,
      pillWidth: portalPillWidth,
      pillHeight: portalPillHeight,
      fontSize,
      labelStr: portalLabel,
      pathData,
      isLoop: false,
      isPortal: true
    };
    geometryCache.set(cacheKey, geom);
    return geom;
  }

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
      sx,
      sy,
      ex,
      ey,
      handleX: apexX,
      handleY: apexY,
      c1x,
      c1y,
      c2x,
      c2y,
      labelX,
      labelY,
      pillWidth,
      pillHeight,
      fontSize,
      pathData,
      isLoop: true
    };
    geometryCache.set(cacheKey, geom);
    return geom;
  }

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
    sx,
    sy,
    ex,
    ey,
    handleX: cx,
    handleY: cy,
    labelX,
    labelY,
    pillWidth,
    pillHeight,
    fontSize,
    pathData,
    isLoop: false
  };
  geometryCache.set(cacheKey, geom);
  return geom;
}
