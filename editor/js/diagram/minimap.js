/*
 * MooreStudio - Minimap Rendering, Pan Navigation & Live Resizing
 */
import { appState } from '../state/model.js';
import { showToast } from '../ui/dom.js';
import { getCollapsedGroupPillBounds, isStateInCollapsedGroup, screenToWorld, svg } from './geometry.js';
import { updateViewportTransform } from './renderer.js';

const minimapPanel = document.getElementById('minimap-panel');
const minimapSvg = document.getElementById('minimap-svg');
const minimapContent = document.getElementById('minimap-content');
const minimapViewportRect = document.getElementById('minimap-viewport-rect');
let minimapTransform = { scale: 0.1, offsetX: 0, offsetY: 0, minX: 0, minY: 0, sceneW: 1000, sceneH: 800 };

export function renderMinimap() {
  if (!minimapPanel || !minimapSvg || !minimapContent || !minimapViewportRect) return;
  if (!appState.minimapVisible || minimapPanel.classList.contains('hidden')) return;
  minimapContent.innerHTML = '';

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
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

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 1000;
    minY = 0;
    maxY = 800;
  }
  const padding = 180;
  minX -= padding;
  minY -= padding;
  maxX += padding;
  maxY += padding;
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

let isDraggingMinimap = false;

function panFromMinimapEvent(e) {
  if (!minimapSvg) return;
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

if (minimapSvg) {
  minimapSvg.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    isDraggingMinimap = true;
    minimapSvg.setPointerCapture(e.pointerId);
    panFromMinimapEvent(e);
  });
  minimapSvg.addEventListener('pointermove', e => {
    if (!isDraggingMinimap) return;
    panFromMinimapEvent(e);
  });
  minimapSvg.addEventListener('pointerup', () => {
    isDraggingMinimap = false;
  });
}

const minimapResizeHandle = document.getElementById('minimap-resize-handle');
let minimapResizeState = null;

if (minimapResizeHandle && minimapPanel) {
  minimapResizeHandle.addEventListener('pointerdown', e => {
    e.stopPropagation();
    minimapResizeHandle.setPointerCapture(e.pointerId);
    minimapResizeState = {
      startX: e.clientX,
      startY: e.clientY,
      startW: minimapPanel.offsetWidth,
      startH: minimapPanel.offsetHeight
    };
  });
  minimapResizeHandle.addEventListener('pointermove', e => {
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
}

function setMinimapVisibility(visible) {
  appState.minimapVisible = visible;
  if (minimapPanel) minimapPanel.classList.toggle('hidden', !visible);
  renderMinimap();
  showToast(visible ? 'Minimapa visible' : 'Minimapa oculto');
}

const btnHideMinimap = document.getElementById('btn-hide-minimap');
if (btnHideMinimap) btnHideMinimap.addEventListener('click', () => setMinimapVisibility(false));

const btnToggleMinimap = document.getElementById('btn-toggle-minimap-btn');
if (btnToggleMinimap) btnToggleMinimap.addEventListener('click', () => setMinimapVisibility(!appState.minimapVisible));
