/*
 * MooreStudio - RAF-Based Incremental SVG Rendering Engine
 */
import { appState, stateMap } from '../state/model.js';
import { syncInspectorUI } from '../ui/inspector.js';
import {
  HEX_RE,
  annotationsBackLayer,
  annotationsFrontLayer,
  computeTransitionGeometry,
  ensureArrowMarker,
  exporting,
  fillInk,
  getCollapsedGroupPillBounds,
  getGroupMemberStates,
  gridTransformLayer,
  handlesLayer,
  hexToRgb,
  infiniteGridRect,
  ink,
  isDark,
  isStateInCollapsedGroup,
  statesLayer,
  transitionsLayer,
  viewport
} from './geometry.js';
import { renderSmartGuides } from './guides.js';
import { renderMinimap } from './minimap.js';

let renderScheduled = false;

export function scheduleRender() {
  if (renderScheduled) return;
  renderScheduled = true;
  requestAnimationFrame(() => {
    renderScheduled = false;
    renderAll();
  });
}

export function updateViewportTransform() {
  const { x, y, scale } = appState.view;
  if (viewport) viewport.setAttribute('transform', `translate(${x}, ${y}) scale(${scale})`);
  if (gridTransformLayer) gridTransformLayer.setAttribute('transform', `translate(${x}, ${y}) scale(${scale})`);
  const btnReset = document.getElementById('btn-zoom-reset');
  if (btnReset) btnReset.textContent = `${Math.round(scale * 100)}%`;
  if (typeof renderMinimap === 'function') renderMinimap();
}

export function applyGridMode() {
  if (!infiniteGridRect) return;
  const icon = document.getElementById('icon-grid-cycle');
  const btn = document.getElementById('btn-grid-cycle');

  if (appState.gridMode === 'lines') {
    infiniteGridRect.setAttribute('fill', 'url(#major-grid)');
    infiniteGridRect.style.display = 'block';
    if (icon) icon.setAttribute('data-lucide', 'grid');
    if (btn) btn.title = 'Estilo de grilla: Líneas (clic para cambiar a Puntos)';
  } else if (appState.gridMode === 'dots') {
    infiniteGridRect.setAttribute('fill', 'url(#dots-grid)');
    infiniteGridRect.style.display = 'block';
    if (icon) icon.setAttribute('data-lucide', 'circle-dot');
    if (btn) btn.title = 'Estilo de grilla: Puntos (clic para ocultar)';
  } else {
    infiniteGridRect.style.display = 'none';
    if (icon) icon.setAttribute('data-lucide', 'grid-2x2-x');
    if (btn) btn.title = 'Estilo de grilla: Sin grilla (clic para Líneas)';
  }
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

export function renderAll() {
  updateViewportTransform();
  renderAnnotations();
  renderTransitions();
  renderStates();
  renderHandles();
  if (typeof renderSmartGuides === 'function') renderSmartGuides();
  if (typeof syncInspectorUI === 'function') syncInspectorUI();
}

function renderAnnotations() {
  if (!annotationsBackLayer || !annotationsFrontLayer) return;
  annotationsBackLayer.innerHTML = '';
  annotationsFrontLayer.innerHTML = '';

  appState.annotations.forEach(ann => {
    const isSelected = !exporting && appState.selAnnIds.has(ann.id);
    const strokeColor = ink(ann.stroke || '#6366F1');
    const fillColor = fillInk(ann.fill || '#FFFFFF');
    const targetLayer = ann.type === 'sticky' || ann.type === 'text' ? annotationsFrontLayer : annotationsBackLayer;

    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.dataset.annId = ann.id;
    g.setAttribute('class', 'cursor-pointer');

    if (ann.type === 'group-box') {
      if (ann.collapsed) {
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
        rect.setAttribute('fill', isDark() ? 'rgba(30, 41, 59, 0.45)' : ann.fill || 'rgba(99, 102, 241, 0.05)');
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
          ? `rgba(${Math.round(rgbHeader[0] * 0.25 + 20)}, ${Math.round(rgbHeader[1] * 0.25 + 26)}, ${Math.round(rgbHeader[2] * 0.25 + 40)}, 0.85)`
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
      card.setAttribute('fill', isDark() ? '#1E293B' : ann.fill || '#FEF9C3');
      card.setAttribute('stroke', isDark() ? '#334155' : ann.stroke || '#FACC15');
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
        const bbox = {
          x: ann.x - 4,
          y: ann.y - (ann.fontSize || 18),
          w: Math.max(40, (ann.text || '').length * 10),
          h: (ann.fontSize || 18) + 8
        };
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
  if (!transitionsLayer) return;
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

    const labelStr = geom.labelStr || (t.label !== undefined ? String(t.label) : '');
    if (labelStr.trim() !== '') {
      const { pillWidth, pillHeight, fontSize } = geom;

      const pill = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      pill.setAttribute('x', geom.labelX - pillWidth / 2);
      pill.setAttribute('y', geom.labelY - pillHeight / 2);
      pill.setAttribute('width', pillWidth);
      pill.setAttribute('height', pillHeight);
      pill.setAttribute('rx', Math.min(10, pillHeight * 0.28));

      if (geom.isPortal) {
        pill.setAttribute('fill', isDark() ? '#1C1318' : '#FFF1F2');
        pill.setAttribute('fill-opacity', '0.95');
        if (isSelected) {
          pill.setAttribute('stroke', '#6366F1');
          pill.setAttribute('stroke-width', '2');
        } else {
          pill.setAttribute('stroke', t.color || '#E11D48');
          pill.setAttribute('stroke-width', '1.2');
          pill.setAttribute('stroke-dasharray', '3,2');
        }
      } else {
        pill.setAttribute('fill', isDark() ? '#0B1120' : '#FFFFFF');
        pill.setAttribute('fill-opacity', '0.92');
        if (isSelected) {
          pill.setAttribute('stroke', '#6366F1');
          pill.setAttribute('stroke-width', '1.8');
        } else {
          pill.setAttribute('stroke', isDark() ? '#334155' : '#E2E8F0');
          pill.setAttribute('stroke-width', '1');
        }
      }
      pill.dataset.transId = t.id;
      pill.dataset.label = '1';
      g.appendChild(pill);

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', geom.labelX);
      text.setAttribute('y', geom.labelY);
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'central');
      text.setAttribute('fill', geom.isPortal ? t.color || '#E11D48' : color);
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
  if (!statesLayer) return;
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
      let x1 = -(r + arrowLen),
        y1 = 0,
        x2 = -(r + 3),
        y2 = 0;
      if (dir === 'top') {
        x1 = 0;
        y1 = -(r + arrowLen);
        x2 = 0;
        y2 = -(r + 3);
      }
      if (dir === 'right') {
        x1 = r + arrowLen;
        y1 = 0;
        x2 = r + 3;
        y2 = 0;
      }
      if (dir === 'bottom') {
        x1 = 0;
        y1 = r + arrowLen;
        x2 = 0;
        y2 = r + 3;
      }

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
      const combined =
        s.output !== undefined && String(s.output).trim() !== '' ? `${s.name} / ${s.output}` : `${s.name}`;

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
  if (!handlesLayer) return;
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
