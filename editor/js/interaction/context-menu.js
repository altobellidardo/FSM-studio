/*
 * MooreStudio - Custom Context Menu (Right-Click & Long-Press Actions)
 */
import { escapeHtml } from '../core/sanitize.js';
import { snapValue, svg } from '../diagram/geometry.js';
import { scheduleRender } from '../diagram/renderer.js';
import { pushHistoryStep } from '../state/history.js';
import { appState, stateMap } from '../state/model.js';
import { deleteSelectedElements, selectAnnotation, selectState, selectTransition } from '../ui/inspector.js';
import {
  createNewStateAt,
  fitDiagramToScreen,
  handleConnectStateTap,
  insertAnnotationAt,
  openLabelEditor,
  toggleGroupFold
} from '../ui/modals.js';
import { setMode } from './shortcuts.js';

const contextMenu = document.getElementById('context-menu');

export function openContextMenu({ clientX, clientY, worldX, worldY, stateId, transId, annId }) {
  if (!contextMenu) return;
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
    if (ann && ann.type === 'group-box') {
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
      it.danger
        ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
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
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

export function closeContextMenu() {
  if (contextMenu) contextMenu.classList.add('hidden');
}

if (svg) svg.addEventListener('contextmenu', e => e.preventDefault());
if (contextMenu) contextMenu.addEventListener('contextmenu', e => e.preventDefault());
