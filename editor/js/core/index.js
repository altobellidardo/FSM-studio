/*
 * Public core surface.
 *
 * The core layer is pure: no DOM, no app state, no side effects. Modules that
 * need it import from here instead of reading a global, so any typo or missing
 * export is caught at build time.
 */
export * from './sanitize.js';
export * from './schema.js';
export * from './symbols.js';
export * from './serialize.js';
export * from './import.js';
export * from './validator.js';
export * from './simulator.js';
export * from './minimizer.js';
export * from './binary.js';
export * from './selection.js';
export * from './arrange.js';
export * from './table-export.js';
