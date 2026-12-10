import { appState } from '../state/model.js';

export function setMode(newMode) {
  appState.mode = newMode;
  document.querySelectorAll('.mode-btn').forEach(button => {
    const isCurrent = button.dataset.mode === newMode;
    button.classList.toggle('on', isCurrent);
    button.classList.toggle('bg-indigo-600', isCurrent);
    button.classList.toggle('text-white', isCurrent);
    button.classList.toggle('shadow-md', isCurrent);
  });
}
