/*
 * Arrangement operations over a set of states and transitions.
 *
 * These are the commands behind the alignment, distribution and "straighten"
 * buttons. They are pure algorithms over plain objects: no DOM, no app state,
 * no rendering. Callers clear the geometry cache and repaint themselves.
 *
 * All functions mutate the array items they receive; that is the same contract
 * the editor uses everywhere else for model objects.
 */

const DEFAULT_STATE_RADIUS = 38;
const PORTAL_LOOP_GAP = 58;
const DEFAULT_LOOP_ANGLE = -Math.PI / 2;

export const ALIGN_MODES = ['left', 'right', 'hcenter', 'top', 'bottom', 'vcenter'];

/**
 * Aligns at least two states on the requested edge or center line.
 *
 * @param {Array<{ x: number, y: number }>} states
 * @param {'left'|'right'|'hcenter'|'top'|'bottom'|'vcenter'} mode
 * @returns {number} how many states were moved, 0 when the command does not apply
 */
export function alignStates(states, mode) {
  if (!Array.isArray(states) || states.length < 2 || !ALIGN_MODES.includes(mode)) return 0;

  const xs = states.map(state => state.x);
  const ys = states.map(state => state.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  for (const state of states) {
    if (mode === 'left') state.x = minX;
    else if (mode === 'right') state.x = maxX;
    else if (mode === 'hcenter') state.x = (minX + maxX) / 2;
    else if (mode === 'top') state.y = minY;
    else if (mode === 'bottom') state.y = maxY;
    else if (mode === 'vcenter') state.y = (minY + maxY) / 2;
  }

  return states.length;
}

/**
 * Spreads at least three states evenly between the extremes of one axis.
 * The first and last keep their position; the intermediate ones are rounded
 * to whole pixels.
 *
 * @param {Array<{ x: number, y: number }>} states
 * @param {'x'|'y'} axis
 * @returns {number} how many states were repositioned, 0 when the command does not apply
 */
export function distributeStates(states, axis) {
  if (!Array.isArray(states) || states.length < 3) return 0;
  if (axis !== 'x' && axis !== 'y') return 0;

  const ordered = [...states].sort((a, b) => a[axis] - b[axis]);
  const first = ordered[0][axis];
  const last = ordered[ordered.length - 1][axis];
  const step = (last - first) / (ordered.length - 1);

  ordered.forEach((state, index) => {
    state[axis] = Math.round(first + step * index);
  });

  return ordered.length;
}

/**
 * Resets every curve control of the given transitions, and parks each loop at
 * the default angle just outside its source state.
 *
 * @param {Array<object>} transitions
 * @param {Array<{ id: string, r?: number }>} states used to size the loop
 * @returns {number} how many transitions were reset
 */
export function straightenTransitions(transitions, states) {
  if (!Array.isArray(transitions) || transitions.length === 0) return 0;

  const radiusById = new Map();
  for (const state of states || []) radiusById.set(state.id, state.r || DEFAULT_STATE_RADIUS);

  for (const transition of transitions) {
    transition.cxOffset = 0;
    transition.cyOffset = 0;
    transition.labelDx = 0;
    transition.labelDy = 0;
    transition.loopAngle = DEFAULT_LOOP_ANGLE;
    transition.loopDist = (radiusById.get(transition.from) || DEFAULT_STATE_RADIUS) + PORTAL_LOOP_GAP;
  }

  return transitions.length;
}

/**
 * Renames every state with a prefix and a running index.
 *
 * `order: 'pos'` sorts by horizontal position first and falls back to the
 * vertical one when two states are within 40px on x, which is how the diagram
 * is read left-to-right, top-to-bottom.
 *
 * @param {Array<{ x: number, y: number, name?: string }>} states
 * @param {{ prefix?: string, start?: number, order?: 'id'|'pos' }} [options]
 * @returns {number} how many states were renamed
 */
export function renumberStates(states, options = {}) {
  if (!Array.isArray(states) || states.length === 0) return 0;

  const prefix = options.prefix === undefined ? 'q' : options.prefix;
  const start = Number(options.start) || 0;

  const ordered = options.order === 'pos'
    ? [...states].sort((a, b) => (Math.abs(a.x - b.x) > 40 ? a.x - b.x : a.y - b.y))
    : states;

  ordered.forEach((state, index) => {
    state.name = `${prefix}${start + index}`;
  });

  return ordered.length;
}

/**
 * Reverses the direction of every transition. Self-loops are left untouched
 * because swapping `from` and `to` would be a no-op with extra work.
 *
 * @param {Array<object>} transitions
 * @returns {number} how many transitions were reversed
 */
export function reverseTransitions(transitions) {
  if (!Array.isArray(transitions)) return 0;

  let reversed = 0;
  for (const transition of transitions) {
    if (transition.from === transition.to) continue;
    const from = transition.from;
    transition.from = transition.to;
    transition.to = from;
    reversed++;
  }

  return reversed;
}
