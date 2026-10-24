import { describe, expect, test } from 'bun:test';
import {
  countSelection,
  describeSelection,
  diffSelection,
  formatNameList,
  mixedValue
} from '../js/core/selection.js';

describe('countSelection', () => {
  test('sums the three kinds into a total', () => {
    const counts = countSelection(new Set(['s1', 's2']), new Set(['t1']), new Set());
    expect(counts).toEqual({ states: 2, transitions: 1, annotations: 0, total: 3 });
  });

  test('treats a missing selection as empty', () => {
    expect(countSelection(undefined, undefined, undefined)).toEqual({
      states: 0,
      transitions: 0,
      annotations: 0,
      total: 0
    });
  });
});

describe('describeSelection', () => {
  test('omits the kinds that are not selected', () => {
    expect(describeSelection({ states: 2, transitions: 0, annotations: 0 }).parts).toEqual(['2 estados']);
    expect(describeSelection({ states: 0, transitions: 1, annotations: 0 }).parts).toEqual(['1 flecha']);
  });

  test('uses the singular only for exactly one element', () => {
    expect(describeSelection({ states: 1, transitions: 1, annotations: 1 }).parts).toEqual([
      '1 estado',
      '1 flecha',
      '1 anotación'
    ]);
    expect(describeSelection({ states: 0, transitions: 0, annotations: 3 }).parts).toEqual([
      '3 anotaciones'
    ]);
  });

  test('keeps states, transitions and annotations in that order', () => {
    const { parts, total } = describeSelection({ states: 1, transitions: 4, annotations: 2 });
    expect(parts).toEqual(['1 estado', '4 flechas', '2 anotaciones']);
    expect(total).toBe(7);
  });
});

describe('mixedValue', () => {
  test('reports a single shared value as not mixed', () => {
    expect(mixedValue(['q0', 'q0'])).toEqual({ mixed: false, first: 'q0' });
    expect(mixedValue([38])).toEqual({ mixed: false, first: 38 });
  });

  test('reports disagreeing values as mixed but keeps the first', () => {
    expect(mixedValue(['q0', 'q1'])).toEqual({ mixed: true, first: 'q0' });
    expect(mixedValue([38, 26, 95])).toEqual({ mixed: true, first: 38 });
    expect(mixedValue([true, false])).toEqual({ mixed: true, first: true });
  });

  test('an empty list is not mixed and has no first value', () => {
    expect(mixedValue([])).toEqual({ mixed: false, first: undefined });
    expect(mixedValue(undefined)).toEqual({ mixed: false, first: undefined });
  });
});

describe('diffSelection', () => {
  test('splits proposed ids into added and unchanged', () => {
    const { added, removed, unchanged } = diffSelection(['q0', 'q1'], ['q1', 'q2']);
    expect(added).toEqual(['q2']);
    expect(removed).toEqual(['q0']);
    expect(unchanged).toEqual(['q1']);
  });

  test('is empty when nothing changed', () => {
    const { added, removed } = diffSelection(['q0', 'q1'], ['q1', 'q0']);
    expect(added).toEqual([]);
    expect(removed).toEqual([]);
  });

  test('handles an empty current selection', () => {
    const { added, removed } = diffSelection([], ['q0', 'q1']);
    expect(added).toEqual(['q0', 'q1']);
    expect(removed).toEqual([]);
  });

  test('handles an empty proposal', () => {
    const { added, removed } = diffSelection(['q0'], []);
    expect(added).toEqual([]);
    expect(removed).toEqual(['q0']);
  });

  test('tolerates missing arguments', () => {
    expect(diffSelection(undefined, undefined)).toEqual({ added: [], removed: [], unchanged: [] });
  });
});

describe('formatNameList', () => {
  const nameOf = id => `name-${id}`;

  test('joins up to six names', () => {
    expect(formatNameList(['a', 'b'], nameOf)).toBe('name-a, name-b');
  });

  test('shortens longer lists and reports the remainder', () => {
    expect(formatNameList(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], nameOf)).toBe(
      'name-a, name-b, name-c, name-d, name-e, name-f y 2 más'
    );
  });

  test('does not add a remainder when the list fits exactly', () => {
    expect(formatNameList(['a', 'b', 'c', 'd', 'e', 'f'], nameOf)).toBe(
      'name-a, name-b, name-c, name-d, name-e, name-f'
    );
  });

  test('keeps the empty list empty', () => {
    expect(formatNameList([], nameOf)).toBe('');
    expect(formatNameList(undefined, nameOf)).toBe('');
  });
});
