/*
 * Project serialization for exported .moore.json files.
 * Keeping this in the core makes the export contract testable without a browser.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MooreCore = Object.assign(root.MooreCore || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  // Required in CommonJS tests; skipped in the browser bundle.
  if (typeof require === 'function') {
    try { require('./schema.js'); } catch (error) { /* browser or bundled */ }
  }

  const C = root.MooreCore || {};
  const {
    APP_VERSION = '4.0',
    SCHEMA_VERSION = 1,
    FORMAT = 'moorestudio-project'
  } = C;

  function list(value) {
    return Array.isArray(value) ? value : [];
  }

  function serializeProject(project, options) {
    const source = project || {};
    const settings = options || {};
    const now = settings.now instanceof Date ? settings.now : new Date();
    const timestamp = now.toISOString();

    return {
      app: 'MooreStudio',
      format: FORMAT,
      schemaVersion: SCHEMA_VERSION,
      version: APP_VERSION,
      exportedAt: timestamp,
      timestamp,
      states: list(source.states),
      transitions: list(source.transitions),
      annotations: list(source.annotations),
      savedViews: list(source.savedViews),
      alphabet: list(source.alphabet).map(symbol => String(symbol))
    };
  }

  function serializeProjectText(project, options) {
    const settings = options || {};
    return JSON.stringify(
      serializeProject(project, settings),
      null,
      settings.pretty === false ? 0 : 2
    );
  }

  return { serializeProject, serializeProjectText };
});
