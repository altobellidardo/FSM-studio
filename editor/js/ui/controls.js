/*
 * Reusable inspector bindings.
 *
 * The inspector edits the selected model objects in place. Text inputs and
 * range+number pairs share the same commit protocol everywhere: apply on input,
 * push a single history step on change, and clear the mixed-value markers as
 * soon as the user types. Keeping that protocol in one place means a fix lands
 * in every panel at once instead of in four copies that drift.
 */
import { geometryCache } from '../diagram/geometry.js';
import { scheduleRender } from '../diagram/renderer.js';
import { pushHistoryStep } from '../state/history.js';

/**
 * Wires a text input to a live edit over one or many model objects.
 *
 * @param {string} inputId
 * @param {() => object[]} getSelected returns the objects the edit applies to
 * @param {(item: object, value: string) => void} setValue writes the field
 * @param {string} historyLabel undo/redo label without the value
 * @param {{ clearGeometry?: boolean }} [options]
 */
export function bindLiveText(inputId, getSelected, setValue, historyLabel, options = {}) {
  const input = document.getElementById(inputId);
  if (!input) return;

  input.addEventListener('input', () => {
    const selected = getSelected();
    if (!selected.length) return;
    for (const item of selected) setValue(item, input.value);
    input.dataset.mixed = 'false';
    input.title = '';
    if (options.clearGeometry) geometryCache.clear();
    scheduleRender();
  });

  input.addEventListener('change', () => {
    const selected = getSelected();
    if (!selected.length) return;
    const scope = selected.length > 1 ? ` (${selected.length})` : '';
    pushHistoryStep(`${historyLabel}: "${input.value}"${scope}`);
  });
}

/**
 * Wires a range + number pair to the same value.
 *
 * Out-of-range keystrokes are ignored while typing and clamped on commit, so a
 * half-typed "1" never applies "1" to a field whose minimum is 26.
 *
 * @param {string} rangeId
 * @param {string} numberId
 * @param {number} min
 * @param {number} max
 * @param {() => object[]} getSelected
 * @param {(item: object, value: number) => void} setValue
 * @param {string} historyLabel
 */
export function bindLiveNumeric(rangeId, numberId, min, max, getSelected, setValue, historyLabel) {
  const range = document.getElementById(rangeId);
  const number = document.getElementById(numberId);
  if (!range || !number) return;

  const apply = raw => {
    let value = parseFloat(raw);
    if (Number.isNaN(value)) return;
    value = Math.min(max, Math.max(min, value));
    const selected = getSelected();
    if (!selected.length) return;
    for (const item of selected) setValue(item, value);
    range.title = '';
    number.dataset.mixed = 'false';
    number.title = '';
    geometryCache.clear();
    scheduleRender();
  };

  range.addEventListener('input', event => {
    number.value = event.target.value;
    apply(event.target.value);
  });

  number.addEventListener('input', event => {
    const value = parseFloat(event.target.value);
    if (Number.isNaN(value) || value < min || value > max) return;
    range.value = value;
    apply(value);
  });

  const commit = () => {
    let value = parseFloat(number.value);
    if (Number.isNaN(value)) return;
    value = Math.min(max, Math.max(min, value));
    range.value = value;
    number.value = value;
    apply(value);
    const selected = getSelected();
    if (!selected.length) return;
    const scope = selected.length > 1 ? ` (${selected.length})` : '';
    pushHistoryStep(`${historyLabel}: ${value}${scope}`);
  };

  range.addEventListener('change', commit);
  number.addEventListener('change', commit);
}
