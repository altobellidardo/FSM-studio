/*
 * Selection summaries shared by the inspector and the status bar.
 *
 * Pure helpers: they take ids and collections and return plain data. Keeping
 * them here lets the unit suite cover the counting/formatting rules without a
 * browser, while the UI keeps owning the DOM.
 */

/**
 * Counts how many elements of each kind are selected.
 *
 * @param {Set<string>|undefined} stateIds
 * @param {Set<string>|undefined} transitionIds
 * @param {Set<string>|undefined} annotationIds
 * @returns {{ states: number, transitions: number, annotations: number, total: number }}
 */
export function countSelection(stateIds, transitionIds, annotationIds) {
  const states = stateIds ? stateIds.size : 0;
  const transitions = transitionIds ? transitionIds.size : 0;
  const annotations = annotationIds ? annotationIds.size : 0;
  return { states, transitions, annotations, total: states + transitions + annotations };
}

/**
 * Builds the human label for a multi-selection: one fragment per kind that has
 * at least one element, in the order states -> transitions -> annotations.
 *
 * @param {{ states: number, transitions: number, annotations: number }} counts
 * @returns {{ total: number, parts: string[] }}
 */
export function describeSelection(counts) {
  const states = counts.states || 0;
  const transitions = counts.transitions || 0;
  const annotations = counts.annotations || 0;

  const parts = [];
  if (states) parts.push(`${states} estado${states === 1 ? '' : 's'}`);
  if (transitions) parts.push(`${transitions} flecha${transitions === 1 ? '' : 's'}`);
  if (annotations) parts.push(annotations === 1 ? '1 anotación' : `${annotations} anotaciones`);

  return { total: states + transitions + annotations, parts };
}

/**
 * Detects whether a set of values disagree, and which one is shown as the
 * starting point when they do not.
 *
 * @template T
 * @param {T[]} values
 * @returns {{ mixed: boolean, first: T | undefined }}
 */
export function mixedValue(values) {
  const list = Array.isArray(values) ? values : [];
  return {
    mixed: new Set(list).size > 1,
    first: list.length ? list[0] : undefined
  };
}

/**
 * Compares the current group members against a freshly proposed set.
 * Order follows the input arrays so callers can show the diff as-is.
 *
 * @param {Iterable<string>} currentIds
 * @param {Iterable<string>} proposedIds
 * @returns {{ added: string[], removed: string[], unchanged: string[] }}
 */
export function diffSelection(currentIds, proposedIds) {
  const current = new Set(currentIds || []);
  const proposed = new Set(proposedIds || []);

  const added = [];
  const unchanged = [];
  for (const id of proposed) {
    if (current.has(id)) unchanged.push(id);
    else added.push(id);
  }

  const removed = [];
  for (const id of current) {
    if (!proposed.has(id)) removed.push(id);
  }

  return { added, removed, unchanged };
}

/**
 * Formats a list of ids as names, shortening anything longer than `max`.
 * Example: "q0, q1, q2 y 4 más".
 *
 * @param {string[]} ids
 * @param {(id: string) => string} nameOf
 * @param {number} [max]
 * @returns {string}
 */
export function formatNameList(ids, nameOf, max = 6) {
  const list = Array.isArray(ids) ? ids : [];
  const names = list.slice(0, max).map(nameOf).join(', ');
  return list.length > max ? `${names} y ${list.length - max} más` : names;
}
