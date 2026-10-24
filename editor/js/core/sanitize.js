/*
 * MooreStudio core sanitizers.
 * Pure, dependency-free helpers shared by the browser app, import pipeline and tests.
 * This file is written as a classic script so it also works from file:// without CORS issues.
 */
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MooreCore = Object.assign(root.MooreCore || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  const LIMITS = Object.freeze({
    fileBytes: 20 * 1024 * 1024,
    states: 5000,
    transitions: 20000,
    annotations: 5000,
    savedViews: 500,
    name: 160,
    output: 160,
    label: 240,
    symbol: 16,
    alphabet: 64,
    title: 240,
    text: 4000,
    viewName: 160,
    id: 96,
    color: 48
  });

  const COLOR_RE = /^(#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([0-9.,%\s/]+\)|transparent)$/i;

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  /**
   * Escape a value for safe interpolation inside HTML text or quoted attributes.
   */
  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Remove control characters, coerce to string and cap the length.
   * Newlines and tabs are preserved for multi-line notes.
   */
  function cleanText(value, maxLength) {
    const max = maxLength || LIMITS.text;
    return String(value === undefined || value === null ? '' : value)
      // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are exactly what this sanitizer must strip
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .slice(0, max);
  }

  function cleanId(value, fallback) {
    const raw = String(value === undefined || value === null ? '' : value).trim();
    const normalized = raw.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, LIMITS.id);
    return normalized || fallback || 'item';
  }

  function finite(value, fallback) {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }

  function clamp(value, min, max, fallback) {
    const n = finite(value, fallback);
    return Math.min(max, Math.max(min, n));
  }

  function cleanColor(value, fallback) {
    const candidate = String(value === undefined || value === null ? '' : value).trim();
    return COLOR_RE.test(candidate) ? candidate.slice(0, LIMITS.color) : fallback;
  }

  function cleanBoolean(value, fallback) {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === 1) return true;
    if (value === 'false' || value === 0) return false;
    return !!fallback;
  }

  return {
    LIMITS,
    escapeHtml,
    cleanText,
    cleanId,
    finite,
    clamp,
    cleanColor,
    cleanBoolean,
    isPlainObject
  };
});
