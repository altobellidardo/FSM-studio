/*
 * Shared project-format constants.
 * Bump SCHEMA_VERSION only when the JSON shape changes in a way that needs a
 * migration. APP_VERSION is the user-facing editor version.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MooreCore = Object.assign(root.MooreCore || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const APP_VERSION = '4.0';
  const SCHEMA_VERSION = 1;
  const FORMAT = 'moorestudio-project';

  return { APP_VERSION, SCHEMA_VERSION, FORMAT };
});
