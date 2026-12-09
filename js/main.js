/*
 * Browser entry point.
 *
 * Module evaluation order comes from the import graph, not from script tag
 * order, so adding a module no longer means editing index.html.
 */
import * as core from './core/index.js';
import './app.js';
import './features.js';

// Kept for the e2e suite and for external tooling that inspects a running page.
// The app itself imports the core modules directly.
window.FsmStudioCore = { ...core };
