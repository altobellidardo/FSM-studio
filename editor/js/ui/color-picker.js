/*
 * MooreStudio - Custom Color Picker (HSV Pad, Hue Bar, Favorites & Eyedropper)
 */
import { HEX_RE, hexToRgb, rgbToHex } from '../diagram/geometry.js';
import { scheduleRender } from '../diagram/renderer.js';
import { pushHistoryStep } from '../state/history.js';
import {
  FILL_SWATCHES,
  STROKE_AND_ARROW_SWATCHES,
  appState,
  getFavoriteColors,
  saveFavoriteColors,
  stateMap
} from '../state/model.js';
import { showToast } from './dom.js';

let cp = null;
export const cpHandlers = {};
const cpHistoryNames = {};
const cpEl = document.getElementById('cp');
const cpSv = document.getElementById('cp-sv');
const cpH = document.getElementById('cp-h');
const cpHex = document.getElementById('cp-hex');
const cpEyedropper = document.getElementById('cp-eyedropper');
const cpFavToggle = document.getElementById('cp-fav-toggle');

function rgbToHsv(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b),
    d = mx - Math.min(r, g, b);
  let hh = 0;
  if (d) {
    hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh *= 60;
    if (hh < 0) hh += 360;
  }
  return [hh, mx ? d / mx : 0, mx];
}

function hsvToHex(hh, s, v) {
  const f = n => {
    const k = (n + hh / 60) % 6;
    return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
  };
  return rgbToHex(f(5), f(3), f(1));
}

export function cpSet(id, hex) {
  const b = document.getElementById(id);
  if (!b) return;
  b.dataset.cp = hex;
  b.style.backgroundColor = hex;
}

export function cpBind(id, onInput, historyName) {
  cpHandlers[id] = onInput;
  if (historyName) cpHistoryNames[id] = historyName;
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener('click', e => {
      e.stopPropagation();
      openColorPicker(id);
    });
  }
}

function getRecents() {
  try {
    return JSON.parse(localStorage.getItem('moore_studio_recent_colors')) || [];
  } catch {
    return [];
  }
}

function cpSwatches(container, colors) {
  if (!container) return;
  container.innerHTML = '';
  colors.forEach(hex => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className =
      'w-6 h-6 rounded-lg border border-slate-300 dark:border-slate-700 shadow-sm transition transform active:scale-90 hover:scale-110';
    b.style.backgroundColor = hex;
    b.addEventListener('click', e => {
      e.stopPropagation();
      if (!cp) return;
      const [a, s, v] = rgbToHsv(...hexToRgb(hex));
      cp.h = a;
      cp.s = s;
      cp.v = v;
      cpApply();
    });
    container.appendChild(b);
  });
}

function cpRenderFavorites() {
  const favs = getFavoriteColors();
  const favContainer = document.getElementById('cp-favs');
  const emptyLbl = document.getElementById('cp-fav-empty');
  if (emptyLbl) emptyLbl.style.display = favs.length ? 'none' : 'inline';
  if (favContainer) cpSwatches(favContainer, favs);

  if (cp && cpFavToggle) {
    const currentHex = hsvToHex(cp.h, cp.s, cp.v).toUpperCase();
    const isFav = favs.includes(currentHex);
    cpFavToggle.className = isFav
      ? 'p-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-amber-500 transition'
      : 'p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition';
  }
}

function cpRender() {
  if (!cp || !cpSv) return;
  const hex = hsvToHex(cp.h, cp.s, cp.v);
  cpSv.style.background = `linear-gradient(to top,#000,rgba(0,0,0,0)),linear-gradient(to right,#fff,hsl(${cp.h},100%,50%))`;
  const k = document.getElementById('cp-svk'),
    hk = document.getElementById('cp-hk');
  if (k) {
    k.style.left = cp.s * 100 + '%';
    k.style.top = (1 - cp.v) * 100 + '%';
  }
  if (hk) hk.style.left = (cp.h / 360) * 100 + '%';
  const prev = document.getElementById('cp-prev');
  if (prev) prev.style.backgroundColor = hex;
  if (cpHex && document.activeElement !== cpHex) cpHex.value = hex;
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
  if (!el) return;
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
    } catch {
      /* capture already released */
    }
  };

  el.addEventListener('pointerdown', e => {
    if (activePointerId !== null) return;
    e.stopPropagation();
    e.preventDefault();
    activePointerId = e.pointerId;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* fallback */
    }
    update(e);
    el.addEventListener('pointermove', update, { passive: false });
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  });
}

const clamp01 = v => (v >= 0 ? Math.min(1, v) : 0);

if (cpSv) {
  cpDrag(cpSv, e => {
    if (!cp) return;
    const r = cpSv.getBoundingClientRect();
    cp.s = clamp01((e.clientX - r.left) / r.width);
    cp.v = 1 - clamp01((e.clientY - r.top) / r.height);
    cpApply();
  });
}

if (cpH) {
  cpDrag(cpH, e => {
    if (!cp) return;
    const r = cpH.getBoundingClientRect();
    cp.h = clamp01((e.clientX - r.left) / r.width) * 359.99;
    cpApply();
  });
}

if (cpHex) {
  cpHex.addEventListener('input', () => {
    if (!cp) return;
    const v = cpHex.value.trim();
    if (/^#?[0-9a-f]{6}$/i.test(v)) {
      const [a, s, b] = rgbToHsv(...hexToRgb(v.startsWith('#') ? v : '#' + v));
      cp.h = a;
      cp.s = s;
      cp.v = b;
      cpApply();
    }
  });
  cpHex.addEventListener('keydown', e => {
    if (e.key === 'Enter') closeColorPicker();
    e.stopPropagation();
  });
}

if (cpFavToggle) {
  cpFavToggle.addEventListener('click', e => {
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
}

function openColorPicker(id) {
  if (cp && cp.id === id) {
    closeColorPicker();
    return;
  }
  closeColorPicker();
  const b = document.getElementById(id);
  if (!b || !cpEl) return;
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

export function closeColorPicker() {
  if (!cp) return;
  stopCanvasEyedropper();
  if (cp.changed) {
    pushHistoryStep(cp.historyName || 'Cambiar color');
    const hex = hsvToHex(cp.h, cp.s, cp.v);
    try {
      localStorage.setItem(
        'moore_studio_recent_colors',
        JSON.stringify([hex, ...getRecents().filter(c => c !== hex)].slice(0, 8))
      );
    } catch {}
  }
  cp = null;
  if (cpEl) cpEl.classList.add('hidden');
}

document.addEventListener(
  'pointerdown',
  e => {
    if (appState.eyedropperActive) return;
    if (cp && cpEl && !cpEl.contains(e.target) && !e.target.closest('.cp-btn')) closeColorPicker();
  },
  true
);

function startCanvasEyedropper() {
  appState.eyedropperActive = true;
  document.body.classList.add('eyedropper-active');
  const banner = document.getElementById('eyedropper-banner');
  if (banner) {
    banner.classList.remove('hidden');
    banner.classList.add('flex');
  }
}

export function stopCanvasEyedropper() {
  appState.eyedropperActive = false;
  document.body.classList.remove('eyedropper-active');
  const banner = document.getElementById('eyedropper-banner');
  if (banner) {
    banner.classList.add('hidden');
    banner.classList.remove('flex');
  }
}

const btnCancelEyedropper = document.getElementById('btn-cancel-eyedropper');
if (btnCancelEyedropper) btnCancelEyedropper.addEventListener('click', stopCanvasEyedropper);

if (cpEyedropper) {
  cpEyedropper.addEventListener('click', async e => {
    e.stopPropagation();
    if (!cp) return;
    if (window.EyeDropper) {
      try {
        const eyeDropper = new window.EyeDropper();
        const result = await eyeDropper.open();
        if (result && result.sRGBHex) {
          applyEyedropperHex(result.sRGBHex);
        }
      } catch {}
    } else {
      startCanvasEyedropper();
    }
  });
}

export function applyEyedropperHex(hex) {
  stopCanvasEyedropper();
  if (!cp || !HEX_RE.test(hex)) return;
  const [a, s, v] = rgbToHsv(...hexToRgb(hex));
  cp.h = a;
  cp.s = s;
  cp.v = v;
  cpApply();
  showToast(`Color ${hex.toUpperCase()} aplicado`);
}

export function initColorPickerButtons() {
  cpBind('col-state-fill', hex => {
    const st = stateMap.get(appState.selectedStateId);
    if (st) {
      st.fill = hex;
      scheduleRender();
    }
  });
  cpBind('col-state-stroke', hex => {
    const st = stateMap.get(appState.selectedStateId);
    if (st) {
      st.stroke = hex;
      scheduleRender();
    }
  });
  cpBind('col-state-text', hex => {
    const st = stateMap.get(appState.selectedStateId);
    if (st) {
      st.textColor = hex;
      scheduleRender();
    }
  });
  cpBind('col-trans-color', hex => {
    const tr = appState.transitions.find(t => t.id === appState.selectedTransId);
    if (tr) {
      tr.color = hex;
      scheduleRender();
    }
  });
  cpBind('col-ann-fill', hex => {
    const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
    if (ann && ann.type !== 'group-box' && ann.type !== 'text') {
      ann.fill = hex;
      scheduleRender();
    }
  });
  cpBind('col-ann-stroke', hex => {
    const ann = appState.annotations.find(a => a.id === appState.selectedAnnId);
    if (ann) {
      ann.stroke = hex;
      scheduleRender();
    }
  });

  cpBind(
    'batch-col-fill',
    hex => {
      const selected = appState.states.filter(s => appState.selIds.has(s.id));
      selected.forEach(s => {
        s.fill = hex;
      });
      scheduleRender();
    },
    'Color de fondo en lote'
  );
  cpBind(
    'batch-col-stroke',
    hex => {
      const selected = appState.states.filter(s => appState.selIds.has(s.id));
      selected.forEach(s => {
        s.stroke = hex;
      });
      scheduleRender();
    },
    'Color de borde en lote'
  );
  cpBind(
    'batch-col-text',
    hex => {
      const selected = appState.states.filter(s => appState.selIds.has(s.id));
      selected.forEach(s => {
        s.textColor = hex;
      });
      scheduleRender();
    },
    'Color de texto en lote'
  );
  cpBind(
    'batch-col-trans',
    hex => {
      const selected = appState.transitions.filter(t => appState.selTransIds.has(t.id));
      selected.forEach(t => {
        t.color = hex;
      });
      scheduleRender();
    },
    'Color de flecha en lote'
  );

  document.querySelectorAll('.cp-btn[data-cp]').forEach(btn => {
    if (btn.id) cpSet(btn.id, btn.dataset.cp);
  });
}
