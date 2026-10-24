/*
 * Project serialization for exported .moore.json files.
 * Keeping this in the core makes the export contract testable without a browser.
 */

import { APP_VERSION, FORMAT, SCHEMA_VERSION } from './schema.js';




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

  export { serializeProject, serializeProjectText };
