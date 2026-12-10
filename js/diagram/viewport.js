import { appState } from '../state/model.js';
import { gridTransformLayer, viewport } from './geometry.js';

let renderMinimap = null;

export function setMinimapRenderer(renderer) {
  if (typeof renderer !== 'function') throw new TypeError('Minimap renderer must be a function.');
  renderMinimap = renderer;
}

export function updateViewportTransform() {
  const { x, y, scale } = appState.view;
  if (viewport) viewport.setAttribute('transform', `translate(${x}, ${y}) scale(${scale})`);
  if (gridTransformLayer) gridTransformLayer.setAttribute('transform', `translate(${x}, ${y}) scale(${scale})`);
  const btnReset = document.getElementById('btn-zoom-reset');
  if (btnReset) btnReset.textContent = `${Math.round(scale * 100)}%`;
  if (!renderMinimap) throw new Error('Minimap renderer has not been initialized.');
  renderMinimap();
}
