import { test, expect, describe } from 'bun:test';
import { LIMITS, escapeHtml, cleanText, cleanId, cleanColor, clamp } from '../js/core/sanitize.js';
import { parseProjectFile } from '../js/core/import.js';
import { APP_ID, APP_VERSION, FORMAT, SCHEMA_VERSION } from '../js/core/schema.js';
import { serializeProject, serializeProjectText } from '../js/core/serialize.js';
import { normalizeProjectData } from '../js/state/model.js';
import { validateMoore } from '../js/core/validator.js';
import { simulateMoore, tokenizeWord } from '../js/core/simulator.js';
import { minimizeMoore } from '../js/core/minimizer.js';
import { waitForTransaction } from '../js/state/idb-transaction.js';
import {
  expandSymbols,
  parseLabel,
  splitLabel,
  compareSymbols,
  sortSymbols,
  normalizeAlphabet,
  symbolsInUse,
  alphabetOf,
  undeclaredSymbols,
  MAX_RANGE_SPAN
} from '../js/core/symbols.js';

function project(overrides = {}) {
  return {
    states: [
      { id: 'q0', name: 'q0', output: '0', x: 100, y: 100, isInitial: true, isFinal: false },
      { id: 'q1', name: 'q1', output: '1', x: 300, y: 100, isInitial: false, isFinal: false }
    ],
    transitions: [
      { id: 't0', from: 'q0', to: 'q1', label: '1' },
      { id: 't1', from: 'q1', to: 'q0', label: '0' }
    ],
    annotations: [],
    savedViews: [],
    ...overrides
  };
}

function exportFile(overrides = {}) {
  return JSON.stringify({
    app: APP_ID,
    format: FORMAT,
    schemaVersion: SCHEMA_VERSION,
    version: APP_VERSION,
    ...project(),
    ...overrides
  });
}

describe('sanitize helpers', () => {
  test('escapes HTML text and attribute quotes', () => {
    expect(escapeHtml(`<img src=x onerror="alert('x')">`)).toBe(
      '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;'
    );
    expect(escapeHtml(null)).toBe('');
  });

  test('removes control characters and caps length', () => {
    expect(cleanText('a\u0000b\u0007c\nd', 10)).toBe('abc\nd');
    expect(cleanText('abcdef', 3)).toBe('abc');
  });

  test('normalizes unsafe ids', () => {
    expect(cleanId('st" onload="x', 'fallback')).toBe('st__onload__x');
    expect(cleanId('   ', 'fallback')).toBe('fallback');
    expect(cleanId('a'.repeat(200)).length).toBe(LIMITS.id);
  });

  test('only accepts safe color syntax', () => {
    expect(cleanColor('#abc', '#000')).toBe('#abc');
    expect(cleanColor('rgba(1, 2, 3, 0.5)', '#000')).toBe('rgba(1, 2, 3, 0.5)');
    expect(cleanColor('url(https://evil.test/x)', '#000')).toBe('#000');
    expect(cleanColor('red;background:url(x)', '#000')).toBe('#000');
    expect(cleanColor('#12345', '#000')).toBe('#000');
  });

  test('clamps non-finite numeric values', () => {
    expect(clamp('12', 0, 10, 3)).toBe(10);
    expect(clamp(Infinity, 0, 10, 3)).toBe(3);
    expect(clamp('nope', 0, 10, 3)).toBe(3);
  });
});

describe('IndexedDB transaction completion', () => {
  test('resolves only when the transaction completes', async () => {
    const transaction = { error: null };
    let completed = false;
    const result = waitForTransaction(transaction, 'Could not save.').then(() => {
      completed = true;
    });

    expect(completed).toBe(false);
    transaction.oncomplete();
    await result;
    expect(completed).toBe(true);
  });

  test('rejects when a transaction fails', async () => {
    const failure = new Error('disk error');
    const transaction = { error: failure };
    const result = waitForTransaction(transaction, 'Could not save.');

    transaction.onerror();

    await expect(result).rejects.toBe(failure);
  });

  test('rejects when a transaction aborts without an error', async () => {
    const transaction = { error: null };
    const result = waitForTransaction(transaction, 'Could not save.');

    transaction.onabort();

    await expect(result).rejects.toThrow('Could not save. (aborted)');
  });
});

describe('project import', () => {
  test('rejects invalid JSON', () => {
    const result = parseProjectFile('{ not json');
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('JSON');
    expect(result.data).toBeNull();
  });

  test('rejects a JSON array as the root', () => {
    const result = parseProjectFile('[]');
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('objeto JSON');
  });

  test('imports a valid project and preserves the machine', () => {
    const result = parseProjectFile(exportFile());
    expect(result.ok).toBe(true);
    expect(result.stats.states).toBe(2);
    expect(result.stats.transitions).toBe(2);
    expect(result.stats.schemaVersion).toBe(SCHEMA_VERSION);
    expect(result.stats.migratedFrom).toBeNull();
    expect(result.data.states[0].id).toBe('q0');
    expect(result.data.transitions[0].from).toBe('q0');
  });

  test('imports projects exported by the previous product name', () => {
    const result = parseProjectFile(exportFile({ app: 'MooreStudio', format: 'moorestudio-project' }));

    expect(result.ok).toBe(true);
    expect(result.warnings.join(' ')).not.toContain('declara la aplicación');
    expect(result.warnings.join(' ')).not.toContain('formato desconocido');
  });

  test('serializes the schema version and round-trips through import', () => {
    const now = new Date('2026-01-02T03:04:05.000Z');
    const exported = serializeProject(project(), { now });
    expect(exported.app).toBe(APP_ID);
    expect(exported.format).toBe(FORMAT);
    expect(exported.schemaVersion).toBe(SCHEMA_VERSION);
    expect(exported.version).toBe(APP_VERSION);
    expect(exported.exportedAt).toBe(now.toISOString());
    expect(exported.timestamp).toBe(now.toISOString());

    const text = serializeProjectText(project(), { now });
    const parsed = parseProjectFile(text);
    expect(parsed.ok).toBe(true);
    expect(parsed.stats.states).toBe(2);
    expect(parsed.stats.transitions).toBe(2);
    expect(parsed.warnings.join(' ')).not.toContain('schemaVersion');
  });

  test('migrates legacy files without schemaVersion', () => {
    const legacy = JSON.parse(exportFile());
    delete legacy.schemaVersion;
    const result = parseProjectFile(JSON.stringify(legacy));
    expect(result.ok).toBe(true);
    expect(result.stats.migratedFrom).toBe(0);
    expect(result.warnings.join(' ')).toContain('legado');
  });

  test('rejects a schemaVersion newer than this editor', () => {
    const result = parseProjectFile(exportFile({ schemaVersion: SCHEMA_VERSION + 1 }));
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('schemaVersion');
    expect(result.errors[0]).toContain('Actualizá');
  });

  test('drops transitions that point to missing states', () => {
    const result = parseProjectFile(
      exportFile({
        transitions: [
          { id: 't0', from: 'q0', to: 'q1', label: '1' },
          { id: 'bad', from: 'q0', to: 'missing', label: '0' }
        ]
      })
    );
    expect(result.ok).toBe(true);
    expect(result.data.transitions.length).toBe(1);
    expect(result.stats.droppedTransitions).toBe(1);
    expect(result.warnings.join(' ')).toContain('inexistentes');
  });

  test('remaps duplicate state ids and keeps endpoints valid', () => {
    const result = parseProjectFile(
      exportFile({
        states: [
          { id: 'q0', name: 'first', output: '0', isInitial: true },
          { id: 'q0', name: 'second', output: '1' },
          { id: 'q1', name: 'third', output: '2' }
        ],
        transitions: [{ id: 't0', from: 'q0', to: 'q1', label: '1' }]
      })
    );
    expect(result.ok).toBe(true);
    expect(result.data.states.length).toBe(3);
    expect(new Set(result.data.states.map(state => state.id)).size).toBe(3);
    expect(result.data.transitions[0].from).toBe('q0');
    expect(result.data.transitions[0].to).toBe('q1');
  });

  test('truncates user strings and strips control characters', () => {
    const result = parseProjectFile(
      exportFile({
        states: [{ id: 'q0', name: `${'x'.repeat(500)}\u0007`, output: '0', isInitial: true }],
        transitions: []
      })
    );
    expect(result.ok).toBe(true);
    expect(result.data.states[0].name.length).toBe(LIMITS.name);
    expect(result.data.states[0].name.includes('\u0007')).toBe(false);
  });

  test('normalizes colors and clamps geometry', () => {
    const result = parseProjectFile(
      exportFile({
        states: [
          {
            id: 'q0',
            name: 'q0',
            output: '0',
            isInitial: true,
            fill: 'url(https://evil.test/x)',
            stroke: '#123456',
            x: 999999999,
            y: -999999999,
            r: -3
          }
        ],
        transitions: []
      })
    );
    const state = result.data.states[0];
    expect(state.fill).toBe('#FFFFFF');
    expect(state.stroke).toBe('#123456');
    expect(state.x).toBe(1000000);
    expect(state.y).toBe(-1000000);
    expect(state.r).toBe(26);
  });

  test('filters group members that do not exist', () => {
    const result = parseProjectFile(
      exportFile({
        annotations: [
          {
            id: 'g1',
            type: 'group-box',
            x: 0,
            y: 0,
            width: 200,
            height: 200,
            memberIds: ['q0', 'missing', 'missing']
          }
        ]
      })
    );
    expect(result.data.annotations[0].memberIds).toEqual(['q0']);
    expect(result.stats.droppedMembers).toBe(2);
  });

  test('applies shared annotation text limits during import and normalization', () => {
    const annotation = {
      id: 'a1',
      type: 'sticky',
      title: 'T'.repeat(LIMITS.title + 1),
      text: 'N'.repeat(LIMITS.text + 1)
    };
    const imported = parseProjectFile(exportFile({ annotations: [annotation] }));
    const normalized = normalizeProjectData([], [], [annotation]).annotations[0];

    expect(imported.data.annotations[0].title.length).toBe(LIMITS.title);
    expect(imported.data.annotations[0].text.length).toBe(LIMITS.text);
    expect(normalized.title.length).toBe(LIMITS.title);
    expect(normalized.text.length).toBe(LIMITS.text);
  });

  test('maps collapsed group ids in saved views', () => {
    const result = parseProjectFile(
      exportFile({
        annotations: [{ id: 'g1', type: 'group-box', x: 0, y: 0, width: 200, height: 200, memberIds: ['q0'] }],
        savedViews: [{ id: 'v1', name: 'Vista', x: 0, y: 0, scale: 1, collapsedGroups: ['g1', 'nope'] }]
      })
    );
    expect(result.data.savedViews[0].collapsedGroups).toEqual(['g1']);
  });

  test('caps oversized collections', () => {
    const states = Array.from({ length: LIMITS.states + 3 }, (_, index) => ({
      id: `s${index}`,
      name: `s${index}`,
      output: '0'
    }));
    const result = parseProjectFile(exportFile({ states, transitions: [] }));
    expect(result.data.states.length).toBe(LIMITS.states);
    expect(result.warnings.join(' ')).toContain('límite');
  });
});

describe('Moore validator', () => {
  test('accepts a complete deterministic machine', () => {
    const report = validateMoore(
      project({
        transitions: [
          { id: 't0', from: 'q0', to: 'q1', label: '1' },
          { id: 't1', from: 'q0', to: 'q0', label: '0' },
          { id: 't2', from: 'q1', to: 'q0', label: '0' },
          { id: 't3', from: 'q1', to: 'q1', label: '1' }
        ]
      })
    );
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
  });

  test('reports missing initial state', () => {
    const report = validateMoore(
      project({
        states: project().states.map(state => ({ ...state, isInitial: false }))
      })
    );
    expect(report.ok).toBe(false);
    expect(report.errors.some(error => error.code === 'missing-initial')).toBe(true);
  });

  test('reports multiple initial states', () => {
    const report = validateMoore(
      project({
        states: project().states.map(state => ({ ...state, isInitial: true }))
      })
    );
    expect(report.ok).toBe(false);
    expect(report.errors.some(error => error.code === 'multiple-initial')).toBe(true);
  });

  test('reports non-determinism for the same state and symbol', () => {
    const report = validateMoore(
      project({
        transitions: [
          { id: 't0', from: 'q0', to: 'q1', label: '1' },
          { id: 't1', from: 'q0', to: 'q0', label: '1' }
        ]
      })
    );
    expect(report.ok).toBe(false);
    expect(report.errors.some(error => error.code === 'nondeterministic')).toBe(true);
  });

  test('warns about unreachable states and missing transitions', () => {
    const report = validateMoore(
      project({
        states: [
          { id: 'q0', name: 'q0', output: '0', isInitial: true },
          { id: 'q1', name: 'q1', output: '1' },
          { id: 'q2', name: 'q2', output: '2' }
        ],
        transitions: [{ id: 't0', from: 'q0', to: 'q1', label: '1' }]
      })
    );
    expect(report.ok).toBe(true);
    expect(report.warnings.some(warning => warning.code === 'unreachable-state' && warning.stateId === 'q2')).toBe(
      true
    );
    expect(report.warnings.some(warning => warning.code === 'incomplete-state')).toBe(true);
  });

  test('reports dangling transitions and empty outputs', () => {
    const report = validateMoore(
      project({
        states: [{ id: 'q0', name: 'q0', output: '', isInitial: true }],
        transitions: [{ id: 'bad', from: 'q0', to: 'nope', label: '1' }]
      })
    );
    expect(report.errors.some(error => error.code === 'dangling-transition')).toBe(true);
    expect(report.warnings.some(warning => warning.code === 'missing-output')).toBe(true);
  });
});

describe('Moore simulator', () => {
  test('tokenizes compact words by character and spaced words by symbol', () => {
    expect(tokenizeWord('101')).toEqual(['1', '0', '1']);
    expect(tokenizeWord('idle, run, stop')).toEqual(['idle', 'run', 'stop']);
    expect(tokenizeWord('  ')).toEqual([]);
  });

  test('returns the full state and output trace', () => {
    const report = simulateMoore(project(), '10');
    expect(report.ok).toBe(true);
    expect(report.tokens).toEqual(['1', '0']);
    expect(report.stateIds).toEqual(['q0', 'q1', 'q0']);
    expect(report.outputs).toEqual(['0', '1', '0']);
    expect(report.transIds).toEqual(['t0', 't1']);
    expect(report.steps.length).toBe(2);
  });

  test('empty word returns the initial output', () => {
    const report = simulateMoore(project(), '');
    expect(report.ok).toBe(true);
    expect(report.stateIds).toEqual(['q0']);
    expect(report.outputs).toEqual(['0']);
  });

  test('stops with a precise error on a missing transition', () => {
    const report = simulateMoore(project(), '0');
    expect(report.ok).toBe(false);
    expect(report.code).toBe('missing-transition');
    expect(report.at).toBe(0);
    expect(report.token).toBe('0');
    expect(report.stateId).toBe('q0');
  });

  test('stops on non-determinism', () => {
    const report = simulateMoore(
      project({
        transitions: [
          { id: 't0', from: 'q0', to: 'q1', label: '1' },
          { id: 't1', from: 'q0', to: 'q0', label: '1' }
        ]
      }),
      '1'
    );
    expect(report.ok).toBe(false);
    expect(report.code).toBe('nondeterministic');
  });

  test('tolerates duplicate transitions to the same target', () => {
    const report = simulateMoore(
      project({
        transitions: [
          { id: 't0', from: 'q0', to: 'q1', label: '1' },
          { id: 't1', from: 'q0', to: 'q1', label: '1' }
        ]
      }),
      '1'
    );
    expect(report.ok).toBe(true);
    expect(report.stateIds).toEqual(['q0', 'q1']);
  });

  test('supports multi-character symbols with commas', () => {
    const report = simulateMoore(
      project({
        states: [
          { id: 'q0', name: 'idle', output: 'A', isInitial: true },
          { id: 'q1', name: 'run', output: 'B' }
        ],
        transitions: [
          { id: 't0', from: 'q0', to: 'q1', label: 'go' },
          { id: 't1', from: 'q1', to: 'q0', label: 'stop' }
        ]
      }),
      'go, stop'
    );
    expect(report.ok).toBe(true);
    expect(report.outputs).toEqual(['A', 'B', 'A']);
  });
});

describe('Moore minimizer', () => {
  test('rejects empty machines or missing initial state', () => {
    expect(minimizeMoore({ states: [] }).success).toBe(false);
    expect(minimizeMoore({ states: [{ id: 'q0', isInitial: false }] }).success).toBe(false);
  });

  test('rejects non-deterministic machines', () => {
    const res = minimizeMoore(
      project({
        states: [
          { id: 'q0', output: '0', isInitial: true },
          { id: 'q1', output: '1' },
          { id: 'q2', output: '0' }
        ],
        transitions: [
          { id: 't0', from: 'q0', to: 'q1', label: '0' },
          { id: 't1', from: 'q0', to: 'q2', label: '0' }
        ]
      })
    );
    expect(res.success).toBe(false);
    expect(res.error).toBe('non-deterministic');
  });

  test('discards unreachable states from initial state', () => {
    const res = minimizeMoore(
      project({
        states: [
          { id: 'q0', name: 'q0', output: '0', isInitial: true },
          { id: 'q1', name: 'q1', output: '1' },
          { id: 'qUnreach', name: 'qUnreach', output: '0' }
        ],
        transitions: [
          { id: 't0', from: 'q0', to: 'q1', label: '1' },
          { id: 't1', from: 'q1', to: 'q0', label: '0' },
          { id: 't2', from: 'qUnreach', to: 'q0', label: '1' }
        ]
      })
    );

    expect(res.success).toBe(true);
    expect(res.stats.unreachableCount).toBe(1);
    expect(res.unreachableStates.map(s => s.id)).toEqual(['qUnreach']);
    expect(res.stats.minimizedCount).toBe(2);
  });

  test('reduces 4-state redundant machine to 2 equivalent states', () => {
    // q0 (out 0) -> [0: q1, 1: q2]
    // q1 (out 0) -> [0: q1, 1: q3]
    // q2 (out 1) -> [0: q1, 1: q2]
    // q3 (out 1) -> [0: q1, 1: q3]
    // Here q0 ~ q1 and q2 ~ q3.
    const res = minimizeMoore(
      project({
        states: [
          { id: 'q0', name: 'q0', output: '0', isInitial: true },
          { id: 'q1', name: 'q1', output: '0' },
          { id: 'q2', name: 'q2', output: '1' },
          { id: 'q3', name: 'q3', output: '1' }
        ],
        transitions: [
          { id: 't0_0', from: 'q0', to: 'q1', label: '0' },
          { id: 't0_1', from: 'q0', to: 'q2', label: '1' },
          { id: 't1_0', from: 'q1', to: 'q1', label: '0' },
          { id: 't1_1', from: 'q1', to: 'q3', label: '1' },
          { id: 't2_0', from: 'q2', to: 'q1', label: '0' },
          { id: 't2_1', from: 'q2', to: 'q2', label: '1' },
          { id: 't3_0', from: 'q3', to: 'q1', label: '0' },
          { id: 't3_1', from: 'q3', to: 'q3', label: '1' }
        ]
      })
    );

    expect(res.success).toBe(true);
    expect(res.stats.originalCount).toBe(4);
    expect(res.stats.minimizedCount).toBe(2);
    expect(res.stats.reducedCount).toBe(2);
    expect(res.partitionTrace.length).toBeGreaterThanOrEqual(2);
    expect(res.quotientMachine.states.length).toBe(2);
    expect(res.quotientMachine.transitions.length).toBe(4); // 2 inputs x 2 states
  });

  test('recognizes an already minimal machine', () => {
    const res = minimizeMoore(project());
    expect(res.success).toBe(true);
    expect(res.stats.isAlreadyMinimal).toBe(true);
    expect(res.stats.reducedCount).toBe(0);
  });
});

describe('symbol ranges and alphabet', () => {
  test('splits labels on commas and slashes', () => {
    expect(splitLabel('0, 1/2')).toEqual(['0', '1', '2']);
    expect(splitLabel(' , / ')).toEqual([]);
    expect(splitLabel(null)).toEqual([]);
  });

  test('expands numeric ranges', () => {
    expect(expandSymbols('2-9')).toEqual(['2', '3', '4', '5', '6', '7', '8', '9']);
    expect(expandSymbols('0-2, 7')).toEqual(['0', '1', '2', '7']);
    expect(expandSymbols('5-5')).toEqual(['5']);
  });

  test('expands letter ranges of the same case', () => {
    expect(expandSymbols('a-c')).toEqual(['a', 'b', 'c']);
    expect(expandSymbols('A-C, x')).toEqual(['A', 'B', 'C', 'x']);
    // Mixed case is ambiguous, so it stays literal.
    expect(expandSymbols('a-C')).toEqual(['a-C']);
  });

  test('keeps invalid or descending ranges as literal symbols', () => {
    expect(expandSymbols('9-2')).toEqual(['9-2']);
    expect(expandSymbols('a-b-c')).toEqual(['a-b-c']);
    expect(expandSymbols('-')).toEqual(['-']);
  });

  test('dedupes while preserving order', () => {
    expect(expandSymbols('1-3, 2, 1')).toEqual(['1', '2', '3']);
  });

  test('clamps oversized ranges', () => {
    const parsed = parseLabel('0-99999');
    expect(parsed.symbols.length).toBe(MAX_RANGE_SPAN);
    expect(parsed.warnings[0].code).toBe('range-clamped');
  });

  test('sorts symbols naturally, not lexicographically', () => {
    expect(sortSymbols(['10', '2', '1'])).toEqual(['1', '2', '10']);
    expect(sortSymbols(['b2', 'b10', 'b1'])).toEqual(['b1', 'b2', 'b10']);
    expect(compareSymbols('a', 'b')).toBeLessThan(0);
  });

  test('normalizes a declared alphabet: trims, dedupes, expands ranges and caps', () => {
    expect(normalizeAlphabet([' 0 ', '1', '1', ''])).toEqual({ symbols: ['0', '1'], dropped: 1 });
    expect(normalizeAlphabet(['2-4']).symbols).toEqual(['2', '3', '4']);
    const capped = normalizeAlphabet(Array.from({ length: 80 }, (_, index) => `s${index}`));
    expect(capped.symbols.length).toBe(64);
    expect(capped.dropped).toBe(16);
  });

  test('derives the alphabet from labels when none is declared', () => {
    const machine = project({
      transitions: [
        { id: 't0', from: 'q0', to: 'q1', label: '2-4' },
        { id: 't1', from: 'q1', to: 'q0', label: '10' }
      ]
    });
    expect(symbolsInUse(machine)).toEqual(['2', '3', '4', '10']);
    expect(alphabetOf(machine)).toEqual(['2', '3', '4', '10']);
    expect(alphabetOf({ ...machine, alphabet: ['0', '1'] })).toEqual(['0', '1']);
    expect(undeclaredSymbols({ ...machine, alphabet: ['0'] })).toEqual(['2', '3', '4', '10']);
  });
});

describe('declared alphabet in analysis', () => {
  function completeMachine(overrides = {}) {
    return {
      states: [
        { id: 'q0', name: 'q0', output: '0', isInitial: true },
        { id: 'q1', name: 'q1', output: '1' }
      ],
      transitions: [
        { id: 't0', from: 'q0', to: 'q1', label: '1' },
        { id: 't1', from: 'q0', to: 'q0', label: '0' },
        { id: 't2', from: 'q1', to: 'q0', label: '0' },
        { id: 't3', from: 'q1', to: 'q1', label: '1' }
      ],
      annotations: [],
      savedViews: [],
      ...overrides
    };
  }

  test('validator checks completeness against the declared alphabet', () => {
    const machine = completeMachine({ alphabet: ['0', '1', '2'] });
    const report = validateMoore(machine);
    const incomplete = report.warnings.filter(finding => finding.code === 'incomplete-state');
    expect(incomplete.some(finding => finding.message.includes('"2"'))).toBe(true);
    expect(report.stats.alphabetDeclared).toBe(true);
    expect(report.stats.alphabet).toEqual(['0', '1', '2']);
  });

  test('validator does not invent symbols without a declared alphabet', () => {
    const report = validateMoore(completeMachine());
    expect(report.stats.alphabetDeclared).toBe(false);
    expect(report.stats.alphabet).toEqual(['0', '1']);
    expect(report.warnings.some(finding => finding.code === 'incomplete-state')).toBe(false);
  });

  test('validator flags symbols used in labels but outside Σ', () => {
    const report = validateMoore(completeMachine({ alphabet: ['0'] }));
    const outside = report.warnings.find(finding => finding.code === 'symbol-outside-alphabet');
    expect(outside).toBeDefined();
    expect(outside.message).toContain('no pertenecen a Σ');
  });

  test('simulator rejects tokens outside the declared alphabet', () => {
    const machine = completeMachine({ alphabet: ['0', '1'] });
    expect(simulateMoore(machine, '0110').ok).toBe(true);
    const rejected = simulateMoore(machine, '012');
    expect(rejected.ok).toBe(false);
    expect(rejected.code).toBe('symbol-not-in-alphabet');
    expect(rejected.at).toBe(2);
  });

  test('simulator tokenizes multi-character symbols greedily', () => {
    const machine = {
      alphabet: ['go', 'stop'],
      states: [
        { id: 'q0', name: 'q0', output: '0', isInitial: true },
        { id: 'q1', name: 'q1', output: '1' }
      ],
      transitions: [{ id: 't0', from: 'q0', to: 'q1', label: 'go, stop' }]
    };
    expect(tokenizeWord('gostop', machine.alphabet)).toEqual(['go', 'stop']);
    expect(simulateMoore(machine, 'gostop').tokens).toEqual(['go', 'stop']);
  });

  test('minimizer uses the declared alphabet order', () => {
    const machine = project({ alphabet: ['1', '0'] });
    const res = minimizeMoore(machine);
    expect(res.success).toBe(true);
    expect(res.alphabet).toEqual(['1', '0']);
  });
});

describe('alphabet persistence', () => {
  test('serializes the declared alphabet', () => {
    const exported = serializeProject({ ...project(), alphabet: ['0', '1', '2'] });
    expect(exported.alphabet).toEqual(['0', '1', '2']);
    expect(exported.schemaVersion).toBe(2);
  });

  test('imports a declared alphabet', () => {
    const result = parseProjectFile(exportFile({ alphabet: ['0', '1', '2'] }));
    expect(result.ok).toBe(true);
    expect(result.data.alphabet).toEqual(['0', '1', '2']);
    expect(result.stats.alphabet).toBe(3);
  });

  test('expands ranges stored in the alphabet field', () => {
    const result = parseProjectFile(exportFile({ alphabet: ['2-4'] }));
    expect(result.ok).toBe(true);
    expect(result.data.alphabet).toEqual(['2', '3', '4']);
  });

  test('migrates projects without alphabet by deriving it from the labels', () => {
    const result = parseProjectFile(exportFile({ schemaVersion: 1 }));
    expect(result.ok).toBe(true);
    expect(result.data.alphabet).toEqual(['0', '1']);
    expect(result.stats.migratedFrom).toBe(1);
    expect(result.warnings.some(message => message.includes('migrado del esquema 1'))).toBe(true);
  });

  test('warns when a schema 2 file omits the alphabet field', () => {
    const result = parseProjectFile(exportFile({ schemaVersion: 2 }));
    expect(result.ok).toBe(true);
    expect(result.warnings.some(message => message.includes('no declara alfabeto'))).toBe(true);
  });

  test('warns about labels outside the declared alphabet', () => {
    const result = parseProjectFile(exportFile({ alphabet: ['0'] }));
    expect(result.ok).toBe(true);
    expect(result.warnings.some(message => message.includes('fuera de Σ'))).toBe(true);
  });

  test('round-trips alphabet through export and import', () => {
    const text = serializeProjectText({ ...project(), alphabet: ['a', 'b'] });
    const result = parseProjectFile(text);
    expect(result.data.alphabet).toEqual(['a', 'b']);
  });
});
