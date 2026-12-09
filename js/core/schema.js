/*
 * Shared project-format constants.
 * Bump SCHEMA_VERSION only when the JSON shape changes in a way that needs a
 * migration. APP_VERSION is the user-facing editor version.
 */
const APP_VERSION = '4.0';
const SCHEMA_VERSION = 2;
const APP_ID = 'FSM-studio';
const LEGACY_APP_IDS = ['MooreStudio'];
const FORMAT = 'fsm-studio-project';
const LEGACY_FORMATS = ['moorestudio-project'];

export { APP_ID, APP_VERSION, FORMAT, LEGACY_APP_IDS, LEGACY_FORMATS, SCHEMA_VERSION };
