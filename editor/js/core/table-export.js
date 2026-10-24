/*
 * Moore transition table: model and text serializers.
 *
 * The table modal and the export buttons render the same matrix (one row per
 * state, one column per alphabet symbol). Building it here, away from the DOM,
 * lets the unit suite cover the edge cases that used to be invisible: missing
 * transitions, dangling targets, the initial/final markers and the exact
 * escaping of each output format.
 */

/**
 * Builds the table model.
 *
 * A cell holds the name of the first transition that leaves `state` on that
 * input, or '-' when there is none (or when the target no longer exists).
 *
 * @param {Array<object>} states
 * @param {Array<object>} transitions
 * @param {string[]} alphabet ordered input symbols
 * @param {(transition: object) => string[]} symbolsOf expands a transition label
 * @returns {{ alphabet: string[], rows: Array<{ name: string, displayName: string, output: string, next: string[] }> }}
 */
export function buildMooreTable(states, transitions, alphabet, symbolsOf) {
  const inputs = Array.isArray(alphabet) ? alphabet : [];
  const allStates = Array.isArray(states) ? states : [];
  const allTransitions = Array.isArray(transitions) ? transitions : [];
  const symbols = typeof symbolsOf === 'function' ? symbolsOf : () => [];

  const rows = allStates.map(state => {
    const next = inputs.map(input => {
      const transition = allTransitions.find(t => t.from === state.id && symbols(t).includes(input));
      if (!transition) return '-';
      const target = allStates.find(candidate => candidate.id === transition.to);
      return target ? target.name : '-';
    });

    const prefix = state.isInitial ? '→ ' : '';
    const suffix = state.isFinal ? ' *' : '';
    const hasOutput = state.output !== undefined && state.output !== null && state.output !== '';

    return {
      name: state.name,
      displayName: prefix + state.name + suffix,
      output: hasOutput ? state.output : '-',
      next
    };
  });

  return { alphabet: inputs, rows };
}

const csvCell = value => `"${String(value).replace(/"/g, '""')}"`;

/**
 * Serializes the table as CSV. Every cell is quoted, so commas and quotes in
 * state names survive the round trip through a spreadsheet.
 *
 * @param {{ alphabet: string[], rows: Array<object> }} table
 * @returns {string}
 */
export function tableToCsv(table) {
  const headers = ['Estado Actual', ...table.alphabet.map(symbol => `Entrada ${symbol}`), 'Salida (Moore)'];
  const lines = [
    headers,
    ...table.rows.map(row => [row.displayName, ...row.next, row.output])
  ];

  return lines.map(cells => cells.map(csvCell).join(',')).join('\n');
}

/**
 * Serializes the table as a Markdown table.
 *
 * @param {{ alphabet: string[], rows: Array<object> }} table
 * @returns {string}
 */
export function tableToMarkdown(table) {
  const headers = ['Estado (Q)', ...table.alphabet.map(symbol => `δ(q, ${symbol})`), 'Salida (λ)'];
  const separator = headers.map(() => '---');

  return [
    `| ${headers.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...table.rows.map(row => `| ${[row.displayName, ...row.next, row.output].join(' | ')} |`)
  ].join('\n');
}

/**
 * Serializes the table as a LaTeX tabular block.
 * The initial/final markers become math arrows and superscript stars because
 * the exported block is typeset, not printed as plain text.
 *
 * @param {{ alphabet: string[], rows: Array<object> }} table
 * @returns {string}
 */
export function tableToLatex(table) {
  const BS = '\\';
  const columns = 'l' + 'c'.repeat(table.alphabet.length) + 'c';
  const headers = [
    'Estado $Q$',
    ...table.alphabet.map(symbol => `$${BS}delta(q, ${symbol})$`),
    `Salida $${BS}lambda$`
  ];

  const body = table.rows.map(row => {
    const state = row.displayName.replace('→', `$${BS}rightarrow$`).replace(/\*/g, `$^*$`);
    return `${state} & ${[...row.next, row.output].join(' & ')} ${BS}${BS}`;
  }).join('\n  ');

  return [
    `${BS}begin{tabular}{|${columns.split('').join('|')}|}`,
    `${BS}hline`,
    `${headers.join(' & ')} ${BS}${BS}`,
    `${BS}hline`,
    body,
    `${BS}hline`,
    `${BS}end{tabular}`
  ].join('\n  ');
}
