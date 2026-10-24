import { describe, expect, test } from 'bun:test';
import {
  buildMooreTable,
  formatTableCell,
  tableToCsv,
  tableToLatex,
  tableToMarkdown
} from '../js/core/table-export.js';

// Two states, one transition on '0', one on '0,1'.
const states = [
  { id: 'q0', name: 'q0', output: '0', isInitial: true },
  { id: 'q1', name: 'q1', output: '1', isFinal: true }
];

const transitions = [
  { from: 'q0', to: 'q1', label: '0' },
  { from: 'q1', to: 'q0', label: '0,1' }
];

const symbolsOf = transition => String(transition.label || '').split(',');
const alphabet = ['0', '1'];

describe('buildMooreTable', () => {
  test('builds one row per state and one cell list per symbol', () => {
    const table = buildMooreTable(states, transitions, alphabet, symbolsOf);
    expect(table.alphabet).toEqual(['0', '1']);
    expect(table.rows).toHaveLength(2);
    expect(table.rows[0].next).toEqual([['q1'], []]);
    expect(table.rows[1].next).toEqual([['q0'], ['q0']]);
  });

  test('marks the initial state with an arrow and the final one with a star', () => {
    const table = buildMooreTable(states, transitions, alphabet, symbolsOf);
    expect(table.rows[0].displayName).toBe('→ q0');
    expect(table.rows[1].displayName).toBe('q1 *');
  });

  test('keeps a numeric zero output instead of treating it as empty', () => {
    const table = buildMooreTable([{ id: 'a', name: 'a', output: 0 }], [], [], symbolsOf);
    expect(table.rows[0].output).toBe(0);
  });

  test('uses a dash for a missing output and for an empty string', () => {
    const table = buildMooreTable(
      [
        { id: 'a', name: 'a' },
        { id: 'b', name: 'b', output: '' }
      ],
      [],
      [],
      symbolsOf
    );
    expect(table.rows.map(row => row.output)).toEqual(['-', '-']);
  });

  test('flags a transition whose target state no longer exists', () => {
    const table = buildMooreTable(
      [{ id: 'a', name: 'a', output: '0' }],
      [{ from: 'a', to: 'ghost', label: '0' }],
      ['0'],
      symbolsOf
    );
    expect(table.rows[0].next).toEqual([['?']]);
  });

  test('keeps every transition that shares the same input instead of dropping one', () => {
    const table = buildMooreTable(
      [
        { id: 'a', name: 'a', output: '0' },
        { id: 'b', name: 'b', output: '1' },
        { id: 'c', name: 'c', output: '1' }
      ],
      [
        { from: 'a', to: 'b', label: '0' },
        { from: 'a', to: 'c', label: '0' }
      ],
      ['0'],
      symbolsOf
    );
    expect(table.rows[0].next).toEqual([['b', 'c']]);
  });

  test('tolerates missing arguments', () => {
    expect(buildMooreTable(undefined, undefined, undefined, undefined)).toEqual({ alphabet: [], rows: [] });
  });
});

describe('formatTableCell', () => {
  test('joins multiple targets and marks an empty cell', () => {
    expect(formatTableCell(['q1'])).toBe('q1');
    expect(formatTableCell(['q1', 'q2'])).toBe('q1, q2');
    expect(formatTableCell([])).toBe('-');
    expect(formatTableCell(undefined)).toBe('-');
  });
});

describe('tableToCsv', () => {
  const table = buildMooreTable(states, transitions, alphabet, symbolsOf);

  test('puts the output before the input columns', () => {
    const lines = tableToCsv(table).split('\n');
    expect(lines[0]).toBe('"Estado Actual","Salida (Moore)","Entrada 0","Entrada 1"');
    expect(lines[1]).toBe('"→ q0","0","q1","-"');
    expect(lines[2]).toBe('"q1 *","1","q0","q0"');
  });

  test('escapes quotes and keeps commas inside a cell', () => {
    const tricky = {
      alphabet: ['0'],
      rows: [{ name: 'a', displayName: 'a, "b"', output: '0', next: [['-']] }]
    };
    const line = tableToCsv(tricky).split('\n')[1];
    expect(line).toBe('"a, ""b""","0","-"');
  });

  test('produces a single header line when there is no alphabet or state', () => {
    expect(tableToCsv({ alphabet: [], rows: [] })).toBe('"Estado Actual","Salida (Moore)"');
  });
});

describe('tableToMarkdown', () => {
  const table = buildMooreTable(states, transitions, alphabet, symbolsOf);

  test('builds the header, the separator and one line per state', () => {
    const lines = tableToMarkdown(table).split('\n');
    expect(lines[0]).toBe('| Estado (Q) | Salida (λ) | δ(q, 0) | δ(q, 1) |');
    expect(lines[1]).toBe('| --- | --- | --- | --- |');
    expect(lines[2]).toBe('| → q0 | 0 | q1 | - |');
    expect(lines[3]).toBe('| q1 * | 1 | q0 | q0 |');
  });

  test('joins several targets in one cell', () => {
    const branching = buildMooreTable(
      [
        { id: 'a', name: 'a', output: '0' },
        { id: 'b', name: 'b' },
        { id: 'c', name: 'c' }
      ],
      [
        { from: 'a', to: 'b', label: '0' },
        { from: 'a', to: 'c', label: '0' }
      ],
      ['0'],
      symbolsOf
    );
    expect(tableToMarkdown(branching).split('\n')[2]).toBe('| a | 0 | b, c |');
  });
});

describe('tableToLatex', () => {
  const table = buildMooreTable(states, transitions, alphabet, symbolsOf);

  test('declares a tabular with one centered column per symbol plus the output', () => {
    const tex = tableToLatex(table);
    expect(tex.startsWith('\\begin{tabular}{|l|c|c|c|}')).toBe(true);
    expect(tex.endsWith('\\end{tabular}')).toBe(true);
  });

  test('translates the initial and final markers into math', () => {
    const tex = tableToLatex(table);
    expect(tex).toContain('$\\rightarrow$ q0 & 0 & q1 & - \\\\');
    expect(tex).toContain('q1 $^*$ & 1 & q0 & q0 \\\\');
  });

  test('writes the greek letters as math', () => {
    const tex = tableToLatex(table);
    expect(tex).toContain('Salida $\\lambda$');
    expect(tex).toContain('$\\delta(q, 0)$');
  });
});
