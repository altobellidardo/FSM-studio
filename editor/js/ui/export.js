/*
 * MooreStudio - Diagram Export Engine (PNG, SVG, PDF) & Preview Modal
 */
import * as core from '../core/index.js';
import {
  computeTransitionGeometry,
  exporting,
  getCollapsedGroupPillBounds,
  isStateInCollapsedGroup,
  setExporting,
  svgDefs
} from '../diagram/geometry.js';
import { renderAll } from '../diagram/renderer.js';
import { appState } from '../state/model.js';
import { showToast } from './dom.js';

let currentExportFmt = 'png-white';
let exportPreviewBlobUrl = null;
const exportPreviewModal = document.getElementById('export-preview-modal');

export function calculateDiagramBounds() {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;

  // 1. States + Initial Arrow
  appState.states.forEach(s => {
    if (typeof isStateInCollapsedGroup === 'function' && isStateInCollapsedGroup(s.id)) return;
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

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    minX = 0;
    minY = 0;
    maxX = 400;
    maxY = 300;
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

export function buildExportSvgClone({ transparent = false } = {}) {
  const bounds = calculateDiagramBounds();
  const { minX, minY, width, height } = bounds;

  const wasExporting = exporting;
  setExporting(true);
  renderAll();

  const backAnnClone = document.getElementById('annotations-back-layer').cloneNode(true);
  const transClone = document.getElementById('transitions-layer').cloneNode(true);
  const statesClone = document.getElementById('states-layer').cloneNode(true);
  const frontAnnClone = document.getElementById('annotations-front-layer').cloneNode(true);

  setExporting(wasExporting);
  renderAll();

  const bgRect = transparent ? '' : `<rect width="100%" height="100%" fill="#FFFFFF" />`;

  const svgString = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <style>
    text { font-family: 'JetBrains Mono', 'Inter', monospace, sans-serif; }
  </style>
  ${svgDefs ? svgDefs.outerHTML : ''}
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
    img.onerror = err => {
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
      svg: 'SVG Vector',
      pdf: 'PDF Documento'
    };
    previewFmtBadge.textContent = labels[currentExportFmt] || currentExportFmt.toUpperCase();
  }

  if (downloadLabel) {
    const btnLabels = {
      'png-white': 'Descargar PNG',
      'png-trans': 'Descargar PNG Transparente',
      svg: 'Descargar SVG',
      pdf: 'Descargar PDF'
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

export function openExportPreview(fmt = 'png-white') {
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

export function closeExportPreview() {
  if (exportPreviewModal) {
    exportPreviewModal.classList.add('hidden');
    exportPreviewModal.classList.remove('flex');
  }
  if (exportPreviewBlobUrl) {
    URL.revokeObjectURL(exportPreviewBlobUrl);
    exportPreviewBlobUrl = null;
  }
}

export function initExportUI() {
  const btnExportMenu = document.getElementById('btn-export-menu');
  const exportDropdown = document.getElementById('export-dropdown');

  if (btnExportMenu && exportDropdown) {
    btnExportMenu.addEventListener('click', e => {
      e.stopPropagation();
      exportDropdown.classList.toggle('hidden');
    });
    const closeExportDropdown = () => exportDropdown.classList.add('hidden');
    document.addEventListener('click', e => {
      if (!btnExportMenu.contains(e.target) && !exportDropdown.contains(e.target)) closeExportDropdown();
    });

    exportDropdown.querySelectorAll('[data-exp]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const fmt = btn.dataset.exp;
        closeExportDropdown();

        if (fmt === 'json') {
          const dataStr = core.serializeProjectText(
            {
              states: appState.states,
              transitions: appState.transitions,
              annotations: appState.annotations,
              savedViews: appState.savedViews,
              alphabet: appState.alphabet
            },
            { pretty: true }
          );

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
}
