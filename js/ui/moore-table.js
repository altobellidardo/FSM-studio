import * as core from '../core/index.js';
import { buildMooreTable, formatTableCell } from '../core/table-export.js';
import { appState } from '../state/model.js';
import { escapeHtml } from '../core/sanitize.js';

/**
 * Σ handling for tables: the declared alphabet wins, legacy projects derive it
 * from the labels. Both paths come from the shared FsmStudioCore parser.
 */
function alphabetSymbols() {
  if (typeof core.alphabetOf === 'function') {
    return core.alphabetOf({ alphabet: appState.alphabet, transitions: appState.transitions });
  }
  return [];
}

function transitionSymbols(transition) {
  if (typeof core.expandSymbols === 'function') return core.expandSymbols(transition?.label);
  return String(transition?.label || '')
    .split(/[,/]/)
    .map(part => part.trim())
    .filter(Boolean);
}

export function renderMooreTable() {
  const content = document.getElementById('table-modal-content');
  if (!content) return;
  if (appState.states.length === 0) {
    content.innerHTML =
      '<div class="text-xs text-slate-400 py-6 text-center">El diagrama no tiene estados para tabular</div>';
    return;
  }
  const { table } = createCurrentMooreTable();
  const cellClass = 'p-2 border border-slate-200 dark:border-slate-700';

  let html = `<table class="w-full text-xs border-collapse border border-slate-200 dark:border-slate-800">
    <thead class="bg-slate-50 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200">
      <tr>
        <th class="${cellClass}">Estado Actual (q)</th>
        <th class="${cellClass}">Salida Moore (λ)</th>
        ${table.alphabet.map(input => `<th class="${cellClass}">Próx. Estado (X=${escapeHtml(input)})</th>`).join('')}
      </tr>
    </thead>
    <tbody>`;

  for (const row of table.rows) {
    html += `<tr class="hover:bg-slate-50/50">
      <td class="${cellClass} font-mono font-bold">${escapeHtml(row.name)}</td>
      <td class="${cellClass} font-mono text-center">${escapeHtml(row.output)}</td>
      ${row.next.map(targets => `<td class="${cellClass} font-mono text-center">${escapeHtml(formatTableCell(targets))}</td>`).join('')}
    </tr>`;
  }

  html += '</tbody></table>';
  content.innerHTML = html;
}

export function createCurrentMooreTable() {
  const alphabet = alphabetSymbols();
  const inputs = alphabet.length ? alphabet : ['0', '1'];
  return {
    alphabet: inputs,
    table: buildMooreTable(appState.states, appState.transitions, inputs, transitionSymbols)
  };
}
