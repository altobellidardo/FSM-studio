/*
 * Moore machine step-by-step simulator.
 * Pure function: takes a project and a word, returns a trace without mutating state.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MooreCore = Object.assign(root.MooreCore || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  // Required in CommonJS tests; skipped in the browser bundle.
  if (typeof require === 'function') {
    try { require('./symbols.js'); } catch (error) { /* browser or bundled */ }
  }

  const C = root.MooreCore || {};
  const { expandSymbols, normalizeAlphabet } = C;

  function symbolsOf(label) {
    return expandSymbols(label);
  }

  function tokenizeWord(word, alphabet) {
    const text = String(word === undefined || word === null ? '' : word).trim();
    if (!text) return [];
    if (/[\s,]/.test(text)) return text.split(/[\s,]+/).filter(Boolean);
    // Declared multi-character symbols are matched greedily (longest first).
    const multi = (Array.isArray(alphabet) ? alphabet : [])
      .filter(symbol => typeof symbol === 'string' && symbol.length > 1)
      .sort((a, b) => b.length - a.length);
    if (!multi.length) return Array.from(text);

    const tokens = [];
    let index = 0;
    while (index < text.length) {
      const match = multi.find(symbol => text.startsWith(symbol, index));
      if (match) {
        tokens.push(match);
        index += match.length;
      } else {
        tokens.push(text[index]);
        index += 1;
      }
    }
    return tokens;
  }

  function stateLabel(state) {
    const name = String(state && state.name !== undefined && state.name !== null ? state.name : '').trim();
    return name || String(state && state.id !== undefined ? state.id : '?');
  }

  function simulateMoore(project, word) {
    const states = Array.isArray(project && project.states) ? project.states : [];
    const transitions = Array.isArray(project && project.transitions) ? project.transitions : [];
    const declaredAlphabet = project && Array.isArray(project.alphabet)
      ? normalizeAlphabet(project.alphabet).symbols
      : [];
    const tokens = tokenizeWord(word, declaredAlphabet);

    if (!states.length) {
      return failure('no-states', 'El diagrama no tiene estados para simular.', tokens);
    }

    const stateMap = new Map();
    states.forEach(state => stateMap.set(String(state.id), state));
    const initialStates = states.filter(state => state && state.isInitial);

    if (initialStates.length === 0) {
      return failure('missing-initial', 'No hay estado inicial; marcá exactamente uno antes de simular.', tokens);
    }
    if (initialStates.length > 1) {
      return failure('multiple-initial', `Hay ${initialStates.length} estados iniciales; la simulación necesita uno solo.`, tokens);
    }

    if (declaredAlphabet.length) {
      const declared = new Set(declaredAlphabet);
      for (let index = 0; index < tokens.length; index++) {
        if (!declared.has(tokens[index])) {
          return {
            ...failure(
              'symbol-not-in-alphabet',
              `La entrada "${tokens[index]}" (posición ${index + 1}) no pertenece a Σ = {${declaredAlphabet.join(', ')}}.`,
              tokens
            ),
            at: index,
            token: tokens[index]
          };
        }
      }
    }

    let current = initialStates[0];
    const stateIds = [String(current.id)];
    const stateNames = [stateLabel(current)];
    const outputs = [String(current.output === undefined || current.output === null ? '' : current.output)];
    const transIds = [];
    const steps = [];

    for (let index = 0; index < tokens.length; index++) {
      const symbol = tokens[index];
      const matches = transitions.filter(transition => {
        return String(transition.from) === String(current.id) && symbolsOf(transition.label).includes(symbol);
      });

      if (matches.length === 0) {
        return {
          ...failure(
            'missing-transition',
            `No hay transición desde ${stateLabel(current)} con la entrada "${symbol}" (posición ${index + 1}).`,
            tokens
          ),
          at: index,
          token: symbol,
          stateId: String(current.id),
          stateName: stateLabel(current),
          stateIds,
          stateNames,
          outputs,
          transIds,
          steps
        };
      }

      if (matches.length > 1) {
        const targetIds = new Set(matches.map(transition => String(transition.to)));
        if (targetIds.size > 1) {
          return {
            ...failure(
              'nondeterministic',
              `El estado ${stateLabel(current)} tiene ${matches.length} transiciones para "${symbol}".`,
              tokens
            ),
            at: index,
            token: symbol,
            stateId: String(current.id),
            stateName: stateLabel(current),
            stateIds,
            stateNames,
            outputs,
            transIds,
            steps
          };
        }
      }

      const transition = matches[0];
      const next = stateMap.get(String(transition.to));
      if (!next) {
        return {
          ...failure(
            'dangling-transition',
            `La transición desde ${stateLabel(current)} apunta a un estado inexistente.`,
            tokens
          ),
          at: index,
          token: symbol,
          stateId: String(current.id),
          stateName: stateLabel(current),
          stateIds,
          stateNames,
          outputs,
          transIds,
          steps
        };
      }

      steps.push({
        index,
        symbol,
        fromId: String(current.id),
        fromName: stateLabel(current),
        toId: String(next.id),
        toName: stateLabel(next),
        output: String(next.output === undefined || next.output === null ? '' : next.output),
        transitionId: String(transition.id)
      });
      stateIds.push(String(next.id));
      stateNames.push(stateLabel(next));
      outputs.push(String(next.output === undefined || next.output === null ? '' : next.output));
      transIds.push(String(transition.id));
      current = next;
    }

    return {
      ok: true,
      error: null,
      tokens,
      stateIds,
      stateNames,
      outputs,
      transIds,
      steps,
      initialId: stateIds[0]
    };
  }

  function failure(code, message, tokens) {
    return {
      ok: false,
      code,
      message,
      tokens,
      stateIds: [],
      stateNames: [],
      outputs: [],
      transIds: [],
      steps: []
    };
  }

  return { simulateMoore, tokenizeWord, symbolsOf };
});
