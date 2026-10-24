/*
 * Moore transition table: model and text serializers.
 *
 * One model feeds the on-screen table and the four export formats, so the
 * rendered view and the exported file can never disagree.
 *
 * Column order is state, output, then one column per input. That follows the
 * Moore definition: lambda is a function of the state alone, delta is what the
 * input symbols drive.
 */

/**
 * Builds the table model.
 *
 * Each cell is a list of target names, not a single name: the editor lets you
 * draw two transitions with the same symbol from the same state, and dropping
 * the second one silently would make the export lie. An empty list means "no
 * transition on that symbol"; the string '?' means "transition to a state that
 * no longer exists".
 *
 * @param {Array<object>} states
 * @param {Array<object>} transitions
 * @param {string[]} alphabet ordered input symbols
 * @param {(transition: object) => string[]} symbolsOf expands a transition label
 * @returns {{ alphabet: string[], rows: Array<{ name: string, displayName: string, output: string|number, next: string[][] }> }}
 */
export function buildMooreTable(states, transitions, alphabet, symbolsOf) {
  const inputs = Array.isArray(alphabet) ? alphabet : [];
  const allStates = Array.isArray(states) ? states : [];
  const allTransitions = Array.isArray(transitions) ? transitions : [];
  const symbols = typeof symbolsOf === 'function' ? symbolsOf : () => [];

  const nameById = new Map(allStates.map(state => [state.id, state.name]));

  const rows = allStates.map(state => {
    const next = inputs.map(input => {
      const targets = [];
      for (const transition of allTransitions) {
        if (transition.from !== state.id) continue;
        if (!symbols(transition).includes(input)) continue;
        targets.push(nameById.has(transition.to) ? nameById.get(transition.to) : '?');
      }
      return targets;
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

/**
 * Renders one cell as text. Shared by every format so the "-" and "?" markers
 * mean the same thing everywhere.
 *
 * @param {string[]} targets
 * @returns {string}
 */
export function formatTableCell(targets) {
  return Array.isArray(targets) && targets.length ? targets.join(', ') : '-';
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
  const headers = ['Estado Actual', 'Salida (Moore)', ...table.alphabet.map(symbol => `Entrada ${symbol}`)];
  const lines = [
    headers,
    ...table.rows.map(row => [row.displayName, row.output, ...row.next.map(formatTableCell)])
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
  const headers = ['Estado (Q)', 'Salida (λ)', ...table.alphabet.map(symbol => `δ(q, ${symbol})`)];
  const separator = headers.map(() => '---');

  return [
    `| ${headers.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...table.rows.map(row => `| ${[row.displayName, row.output, ...row.next.map(formatTableCell)].join(' | ')} |`)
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
  const columns = 'l' + 'c'.repeat(table.alphabet.length + 1);
  const headers = [
    'Estado $Q$',
    `Salida $${BS}lambda$`,
    ...table.alphabet.map(symbol => `$${BS}delta(q, ${symbol})$`)
  ];

  const body = table.rows.map(row => {
    const state = row.displayName.replace('→', `$${BS}rightarrow$`).replace(/\*/g, `$^*$`);
    return `${state} & ${[row.output, ...row.next.map(formatTableCell)].join(' & ')} ${BS}${BS}`;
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
