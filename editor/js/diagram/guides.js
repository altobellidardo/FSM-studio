/*
 * MooreStudio - Smart Alignment Guides & Magnetic Snapping Engine
 */
import { appState } from '../state/model.js';
import { getCollapsedGroupPillBounds, isStateInCollapsedGroup, smartGuidesLayer } from './geometry.js';

export let activeGuides = [];

/** Only the declaring module may reassign a live binding. */
export function setActiveGuides(value) {
  activeGuides = value;
}

export function computeSmartGuides(targetId, currentX, currentY, halfW, halfH) {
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
    const bounds = a.collapsed
      ? getCollapsedGroupPillBounds(a)
      : { w: a.width || 200, h: a.height || 140, cx: a.x + (a.width || 200) / 2, cy: a.y + (a.height || 140) / 2 };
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

export function renderSmartGuides() {
  if (!smartGuidesLayer) return;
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

export function updateSmartGuidesBtn() {
  const btn = document.getElementById('btn-smart-guides');
  if (!btn) return;
  if (appState.smartGuides) {
    btn.className =
      'flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-pink-50 dark:bg-pink-950/40 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800 transition active:scale-95';
    btn.title = 'Guías inteligentes (Activas)';
  } else {
    btn.className =
      'flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent transition active:scale-95';
    btn.title = 'Guías inteligentes (Desactivadas)';
  }
}
