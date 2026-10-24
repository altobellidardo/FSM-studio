/*
 * Alphabet and transition-label symbol parsing.
 * Single source of truth: validator, simulator, minimizer, tables and exports
 * all call these helpers so a label is always read the same way.
 *
 * Label grammar:
 *   symbols are separated by "," or "/"
 *   each part is either a literal symbol or an inclusive range
 *   ranges: "2-9" (numeric) or "a-c" (single letters, same case)
 *
 * Pure functions: never touch the DOM, never mutate their arguments.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MooreCore = Object.assign(root.MooreCore || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_RANGE_SPAN = 512;
  const MAX_ALPHABET_SIZE = 64;
  const MAX_SYMBOL_LENGTH = 16;

  const NUMERIC_RANGE = /^(\d+)\s*-\s*(\d+)$/;
  const LETTER_RANGE = /^([A-Za-z])\s*-\s*([A-Za-z])$/;

  function text(value) {
    return String(value === undefined || value === null ? '' : value);
  }

  function pushWarning(warnings, code, message, token) {
    warnings.push({ code, message: message, token: token });
  }

  /**
   * Split a label on the two accepted separators, trimming and dropping empties.
   * A raw part is NOT expanded yet.
   */
  function splitLabel(label) {
    return text(label)
      .split(/[,/]/)
      .map(part => part.trim())
      .filter(Boolean);
  }

  function isRangeCandidate(part) {
    return NUMERIC_RANGE.test(part) || LETTER_RANGE.test(part);
  }

  /**
   * Expand one raw part into symbols.
   * Returns { symbols, error, warning }:
   * - error: the part is an invalid range, so it should be treated as a literal
   * - warning: the range was clamped to MAX_RANGE_SPAN
   */
  function expandPart(part) {
    const numeric = NUMERIC_RANGE.exec(part);
    if (numeric) {
      const from = Number(numeric[1]);
      const to = Number(numeric[2]);
      if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from > to) {
        return { symbols: [], error: 'invalid-range' };
      }
      const span = to - from + 1;
      if (span > MAX_RANGE_SPAN) {
        const symbols = [];
        for (let value = from; value < from + MAX_RANGE_SPAN; value++) symbols.push(String(value));
        return { symbols: symbols, warning: 'range-clamped' };
      }
      const symbols = [];
      for (let value = from; value <= to; value++) symbols.push(String(value));
      return { symbols: symbols };
    }

    const letter = LETTER_RANGE.exec(part);
    if (letter) {
      const from = letter[1];
      const to = letter[2];
      const fromIsUpper = from === from.toUpperCase();
      const toIsUpper = to === to.toUpperCase();
      if (fromIsUpper !== toIsUpper || from > to) {
        return { symbols: [], error: 'invalid-range' };
      }
      const symbols = [];
      for (let code = from.charCodeAt(0); code <= to.charCodeAt(0); code++) {
        symbols.push(String.fromCharCode(code));
      }
      return { symbols: symbols };
    }

    return { symbols: [part] };
  }

  /**
   * Expand a full label into a flat, duplicate-free symbol list.
   */
  function parseLabel(label, options) {
    const settings = options || {};
    const warnings = [];
    const seen = new Set();
    const symbols = [];

    splitLabel(label).forEach(part => {
      const expanded = expandPart(part);
      const produced = expanded.error ? [part] : expanded.symbols;
      if (expanded.error) {
        pushWarning(warnings, expanded.error, `"${part}" no es un rango válido; se toma como símbolo literal.`, part);
      } else if (expanded.warning) {
        pushWarning(warnings, expanded.warning, `El rango "${part}" supera ${MAX_RANGE_SPAN} símbolos; se truncó.`, part);
      }
      produced.forEach(symbol => {
        const clean = symbol.slice(0, MAX_SYMBOL_LENGTH);
        if (!clean || seen.has(clean)) return;
        seen.add(clean);
        symbols.push(clean);
      });
    });

    if (settings.maxSymbols && symbols.length > settings.maxSymbols) {
      pushWarning(warnings, 'alphabet-truncated', `Se conservaron ${settings.maxSymbols} símbolos de ${symbols.length}.`);
      return { symbols: symbols.slice(0, settings.maxSymbols), warnings: warnings };
    }

    return { symbols: symbols, warnings: warnings };
  }

  /**
   * Convenience wrapper: just the symbols, warnings discarded.
   */
  function expandSymbols(label, options) {
    return parseLabel(label, options).symbols;
  }

  /**
   * Alphabet entries keep their declared order. This natural comparator is a
   * fallback for lists that must be ordered (derived alphabets, tables).
   */
  function compareSymbols(left, right) {
    const a = text(left);
    const b = text(right);
    const chunk = /(\d+|\D+)/g;
    const leftChunks = a.match(chunk) || [];
    const rightChunks = b.match(chunk) || [];
    const length = Math.min(leftChunks.length, rightChunks.length);

    for (let index = 0; index < length; index++) {
      const one = leftChunks[index];
      const two = rightChunks[index];
      const oneIsDigit = /^\d+$/.test(one);
      const twoIsDigit = /^\d+$/.test(two);
      if (oneIsDigit && twoIsDigit) {
        const diff = Number(one) - Number(two);
        if (diff !== 0) return diff;
      } else if (one !== two) {
        return one < two ? -1 : 1;
      }
    }

    if (leftChunks.length !== rightChunks.length) return leftChunks.length - rightChunks.length;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function sortSymbols(list) {
    return (Array.isArray(list) ? list.slice() : []).sort(compareSymbols);
  }

  /**
   * Normalize a declared alphabet: strings only, trimmed, length-capped,
   * duplicate-free and order-preserving.
   */
  function normalizeAlphabet(list, options) {
    const settings = options || {};
    const max = settings.maxSymbols || MAX_ALPHABET_SIZE;
    const seen = new Set();
    const symbols = [];
    let dropped = 0;

    (Array.isArray(list) ? list : []).forEach(entry => {
      // Tolerate ranges in stored data: expand instead of storing "2-9".
      const parts = typeof entry === 'string' && isRangeCandidate(entry.trim())
        ? expandSymbols(entry)
        : [text(entry).trim()];
      parts.forEach(symbol => {
        const clean = text(symbol).trim().slice(0, MAX_SYMBOL_LENGTH);
        if (!clean || seen.has(clean)) {
          if (!clean) dropped++;
          return;
        }
        if (symbols.length >= max) {
          dropped++;
          return;
        }
        seen.add(clean);
        symbols.push(clean);
      });
    });

    return { symbols: symbols, dropped: dropped };
  }

  function isRangeToken(part) {
    return isRangeCandidate(text(part).trim());
  }

  /**
   * Every symbol actually used by a transition label.
   */
  function symbolsInUse(project) {
    const transitions = Array.isArray(project && project.transitions) ? project.transitions : [];
    const seen = new Set();
    const symbols = [];
    transitions.forEach(transition => {
      expandSymbols(transition && transition.label).forEach(symbol => {
        if (seen.has(symbol)) return;
        seen.add(symbol);
        symbols.push(symbol);
      });
    });
    return symbols;
  }

  /**
   * Effective alphabet of a project: the declared one when present, otherwise
   * derived from the labels (legacy behaviour, kept for old files).
   */
  function alphabetOf(project) {
    const declared = project && Array.isArray(project.alphabet) ? project.alphabet : [];
    const normalized = normalizeAlphabet(declared).symbols;
    if (normalized.length) return normalized;
    return sortSymbols(symbolsInUse(project));
  }

  /**
   * Symbols used by transitions that nobody declared in Σ.
   */
  function undeclaredSymbols(project) {
    const declared = new Set(alphabetOf(project));
    return symbolsInUse(project).filter(symbol => !declared.has(symbol));
  }

  /**
   * Display label for a state: its trimmed name, or the positional fallback.
   * Shared by the validator and the minimizer so their reports never disagree
   * on how an unnamed state is rendered.
   */
  function labelOf(state, index) {
    const name = String(state && state.name !== undefined && state.name !== null ? state.name : '').trim();
    return name || `q${index}`;
  }

  return {
    MAX_RANGE_SPAN,
    MAX_ALPHABET_SIZE,
    MAX_SYMBOL_LENGTH,
    splitLabel,
    expandPart,
    parseLabel,
    expandSymbols,
    compareSymbols,
    sortSymbols,
    normalizeAlphabet,
    isRangeToken,
    symbolsInUse,
    alphabetOf,
    undeclaredSymbols,
    labelOf
  };
});
