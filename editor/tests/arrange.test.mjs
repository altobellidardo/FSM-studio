import { describe, expect, test } from 'bun:test';
import {
  ALIGN_MODES,
  alignStates,
  distributeStates,
  renumberStates,
  reverseTransitions,
  straightenTransitions
} from '../js/core/arrange.js';

const state = (x, y, extra = {}) => ({ id: `s${x}-${y}`, x, y, ...extra });

describe('alignStates', () => {
  test('aligns every state to the left edge', () => {
    const states = [state(10, 0), state(50, 100), state(90, 200)];
    expect(alignStates(states, 'left')).toBe(3);
    expect(states.map(s => s.x)).toEqual([10, 10, 10]);
  });

  test('aligns every state to the right edge', () => {
    const states = [state(10, 0), state(50, 100), state(90, 200)];
    alignStates(states, 'right');
    expect(states.map(s => s.x)).toEqual([90, 90, 90]);
  });

  test('centers horizontally on the average of the extremes', () => {
    const states = [state(10, 0), state(90, 0)];
    alignStates(states, 'hcenter');
    expect(states.map(s => s.x)).toEqual([50, 50]);
  });

  test('aligns vertically on top, bottom and center', () => {
    const top = [state(0, 10), state(0, 90)];
    alignStates(top, 'top');
    expect(top.map(s => s.y)).toEqual([10, 10]);

    const bottom = [state(0, 10), state(0, 90)];
    alignStates(bottom, 'bottom');
    expect(bottom.map(s => s.y)).toEqual([90, 90]);

    const middle = [state(0, 10), state(0, 90)];
    alignStates(middle, 'vcenter');
    expect(middle.map(s => s.y)).toEqual([50, 50]);
  });

  test('does nothing with fewer than two states', () => {
    const states = [state(10, 20)];
    expect(alignStates(states, 'left')).toBe(0);
    expect(states[0]).toEqual(state(10, 20));
    expect(alignStates([], 'left')).toBe(0);
  });

  test('rejects an unknown mode', () => {
    const states = [state(10, 0), state(20, 0)];
    expect(alignStates(states, 'diagonal')).toBe(0);
    expect(states.map(s => s.x)).toEqual([10, 20]);
    expect(ALIGN_MODES).toContain('vcenter');
  });
});

describe('distributeStates', () => {
  test('spreads three states evenly on the horizontal axis', () => {
    const states = [state(0, 0), state(100, 0), state(50, 0)];
    expect(distributeStates(states, 'x')).toBe(3);
    const positions = states.map(s => s.x).sort((a, b) => a - b);
    expect(positions).toEqual([0, 50, 100]);
  });

  test('rounds intermediate positions to whole pixels', () => {
    const states = [state(0, 0), state(10, 0), state(10, 0), state(10, 0)];
    distributeStates(states, 'x');
    const positions = states.map(s => s.x).sort((a, b) => a - b);
    expect(positions).toEqual([0, 3, 7, 10]);
  });

  test('keeps the extremes fixed on the vertical axis', () => {
    const states = [state(0, 0), state(0, 90), state(0, 45)];
    distributeStates(states, 'y');
    const positions = states.map(s => s.y).sort((a, b) => a - b);
    expect(positions).toEqual([0, 45, 90]);
  });

  test('is a no-op when the states are already evenly spaced', () => {
    const states = [state(0, 0), state(10, 0), state(20, 0)];
    distributeStates(states, 'x');
    expect(states.map(s => s.x)).toEqual([0, 10, 20]);
  });

  test('requires at least three states', () => {
    const states = [state(0, 0), state(10, 0)];
    expect(distributeStates(states, 'x')).toBe(0);
    expect(states.map(s => s.x)).toEqual([0, 10]);
  });

  test('rejects an unknown axis', () => {
    const states = [state(0, 0), state(10, 0), state(20, 0)];
    expect(distributeStates(states, 'z')).toBe(0);
  });
});

describe('straightenTransitions', () => {
  test('resets every curve control and parks the loop outside the source state', () => {
    const transition = {
      id: 't1',
      from: 'q0',
      to: 'q1',
      cxOffset: 12,
      cyOffset: -4,
      labelDx: 8,
      labelDy: 8,
      loopAngle: 0,
      loopDist: 999
    };

    expect(straightenTransitions([transition], [{ id: 'q0', r: 50 }])).toBe(1);
    expect(transition).toMatchObject({
      cxOffset: 0,
      cyOffset: 0,
      labelDx: 0,
      labelDy: 0,
      loopAngle: -Math.PI / 2,
      loopDist: 108
    });
  });

  test('falls back to the default radius when the source state is missing', () => {
    const transition = { id: 't1', from: 'ghost', to: 'q1' };
    straightenTransitions([transition], []);
    expect(transition.loopDist).toBe(38 + 58);
  });

  test('ignores an empty selection', () => {
    expect(straightenTransitions([], [])).toBe(0);
  });
});

describe('reverseTransitions', () => {
  test('swaps the endpoints and keeps the rest of the transition', () => {
    const transition = { id: 't1', from: 'q0', to: 'q1', label: 'a' };
    expect(reverseTransitions([transition])).toBe(1);
    expect(transition).toMatchObject({ id: 't1', from: 'q1', to: 'q0', label: 'a' });
  });

  test('leaves self-loops alone and does not count them', () => {
    const loop = { id: 't1', from: 'q0', to: 'q0' };
    const normal = { id: 't2', from: 'q0', to: 'q1' };
    expect(reverseTransitions([loop, normal])).toBe(1);
    expect(loop).toMatchObject({ from: 'q0', to: 'q0' });
    expect(normal).toMatchObject({ from: 'q1', to: 'q0' });
  });

  test('tolerates a missing list', () => {
    expect(reverseTransitions(undefined)).toBe(0);
  });
});

describe('renumberStates', () => {
  test('names the states in their original order by default', () => {
    const states = [state(90, 0), state(10, 0)];
    expect(renumberStates(states)).toBe(2);
    expect(states.map(s => s.name)).toEqual(['q0', 'q1']);
  });

  test('accepts a custom prefix and starting index', () => {
    const states = [state(0, 0), state(10, 0)];
    renumberStates(states, { prefix: 's', start: 5 });
    expect(states.map(s => s.name)).toEqual(['s5', 's6']);
  });

  test('orders by position when asked: x first, y as the tie-breaker', () => {
    const left = state(10, 300);
    const center = state(20, 100);
    const right = state(100, 200);
    renumberStates([right, left, center], { order: 'pos' });
    expect(center.name).toBe('q0');
    expect(left.name).toBe('q1');
    expect(right.name).toBe('q2');
  });

  test('treats states within 40px on x as the same column', () => {
    const upper = state(10, 200);
    const lower = state(20, 100);
    renumberStates([upper, lower], { order: 'pos' });
    expect(lower.name).toBe('q0');
    expect(upper.name).toBe('q1');
  });

  test('does nothing with an empty list', () => {
    expect(renumberStates([])).toBe(0);
    expect(renumberStates(undefined)).toBe(0);
  });
});
