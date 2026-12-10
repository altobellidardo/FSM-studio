import { geometryCache } from '../diagram/geometry.js';
import { scheduleRender } from '../diagram/renderer.js';
import { pushHistoryStep } from '../state/history.js';
import { appState, rebuildStateMap } from '../state/model.js';

export function selectState(id) {
  appState.selIds.clear();
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selIds.add(id);
  appState.selectedStateId = id;
  appState.selectedTransId = null;
  appState.selectedAnnId = null;
  scheduleRender();
}

export function toggleState(id) {
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  if (appState.selIds.has(id)) appState.selIds.delete(id);
  else appState.selIds.add(id);
  appState.selectedStateId = appState.selIds.size === 1 ? Array.from(appState.selIds)[0] : null;
  scheduleRender();
}

export function selectTransition(id) {
  appState.selIds.clear();
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selTransIds.add(id);
  appState.selectedTransId = id;
  appState.selectedStateId = null;
  appState.selectedAnnId = null;
  scheduleRender();
}

export function toggleTransition(id) {
  appState.selIds.clear();
  appState.selAnnIds.clear();
  if (appState.selTransIds.has(id)) appState.selTransIds.delete(id);
  else appState.selTransIds.add(id);
  appState.selectedTransId = appState.selTransIds.size === 1 ? Array.from(appState.selTransIds)[0] : null;
  scheduleRender();
}

export function selectAnnotation(id) {
  appState.selIds.clear();
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selAnnIds.add(id);
  appState.selectedAnnId = id;
  appState.selectedStateId = null;
  appState.selectedTransId = null;
  scheduleRender();
}

export function toggleAnnotation(id) {
  appState.selIds.clear();
  appState.selTransIds.clear();
  if (appState.selAnnIds.has(id)) appState.selAnnIds.delete(id);
  else appState.selAnnIds.add(id);
  appState.selectedAnnId = appState.selAnnIds.size === 1 ? Array.from(appState.selAnnIds)[0] : null;
  scheduleRender();
}

export function clearSelection() {
  appState.selIds.clear();
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selectedStateId = null;
  appState.selectedTransId = null;
  appState.selectedAnnId = null;
  scheduleRender();
}

export function deleteSelectedElements() {
  const nS = appState.selIds.size,
    nT = appState.selTransIds.size,
    nA = appState.selAnnIds.size;
  if (nS + nT + nA === 0) return;
  if (nS) {
    const deletedStateIds = new Set(appState.selIds);
    appState.states = appState.states.filter(state => !appState.selIds.has(state.id));
    appState.transitions = appState.transitions.filter(transition => {
      return !appState.selIds.has(transition.from) && !appState.selIds.has(transition.to);
    });
    appState.annotations.forEach(annotation => {
      if (annotation.type === 'group-box' && Array.isArray(annotation.memberIds)) {
        annotation.memberIds = annotation.memberIds.filter(id => !deletedStateIds.has(id));
      }
    });
    rebuildStateMap();
  }
  if (nT) appState.transitions = appState.transitions.filter(transition => !appState.selTransIds.has(transition.id));
  if (nA) appState.annotations = appState.annotations.filter(annotation => !appState.selAnnIds.has(annotation.id));
  geometryCache.clear();
  clearSelection();
  const parts = [];
  if (nS) parts.push(`${nS} estado(s)`);
  if (nT) parts.push(`${nT} flecha(s)`);
  if (nA) parts.push(`${nA} anotación(es)`);
  pushHistoryStep(`Eliminar ${parts.join(', ')}`);
  scheduleRender();
}

export function selectAllStates() {
  if (!appState.states.length) return;
  appState.selIds = new Set(appState.states.map(state => state.id));
  appState.selTransIds.clear();
  appState.selAnnIds.clear();
  appState.selectedStateId = appState.selIds.size === 1 ? appState.states[0].id : null;
  appState.selectedTransId = null;
  appState.selectedAnnId = null;
  scheduleRender();
}
