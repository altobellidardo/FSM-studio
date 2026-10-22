# MooreStudio v4.0

Modular version of the Moore machine diagram editor. The original
`Editor_de_Diagramas_de_Moore_v3.4.html` is kept untouched as the reference file.

## Source layout

```
editor/
  index.html          Main document (UI markup)
  css/styles.css      Editor styles
  js/core/            Pure logic, testable without a browser
    sanitize.js       Escaping, text/id/color/number sanitizers
    schema.js         Shared APP_VERSION / SCHEMA_VERSION constants
    import.js         Safe .moore.json parser, schema checks and normalizer
    serialize.js      Versioned project serializer
    validator.js      Moore structural validator
    simulator.js      Word simulator and trace builder
  js/app.js           Editor core extracted from v3.4
  js/features.js      Import, validator/simulator UI, batch annotations, Ctrl+S
  scripts/            Build and dev server
  tests/              Unit and browser integration tests
  vendor/             Offline copies of Tailwind, Lucide and jsPDF
  dist/               Generated single-file builds (gitignored)
```

The core modules use a small UMD wrapper: they attach to `window.MooreCore` in
the browser and export CommonJS-compatible objects for tests. This keeps the app
working from `file://` without ES-module CORS restrictions.

## Commands

```bash
cd editor
bun install          # no dependencies today, but keeps the workflow explicit
bun run dev          # http://localhost:4173
bun run build        # readable + minified + offline builds
bun test             # pure core unit tests
bun run test:e2e     # Edge headless against the minified build
bun run test:offline # Edge headless against the offline build
bun run verify       # build + unit + both browser suites
```

`bun run build` produces three single-file versions:

- `dist/MooreStudio.html`: readable, useful for debugging.
- `dist/MooreStudio.min.html`: minified JavaScript, comments removed, CSS
  compressed and inter-tag HTML whitespace collapsed.
- `dist/MooreStudio.offline.html`: the minified app plus Tailwind, Lucide and
  jsPDF inlined from `vendor/`. It works from `file://` without network access
  and uses the system fonts instead of Google Fonts.

The first two load Tailwind, Lucide, jsPDF and Google Fonts from their CDNs. Use
the offline artifact when sending the editor to someone who may not have
internet access.

## Project format

Exported `.moore.json` files include:

- `app` and `format` identifiers.
- `schemaVersion`: the JSON shape version, currently `1`.
- `version`: the user-facing MooreStudio version.
- `exportedAt` / `timestamp`, plus the project arrays.

When importing, files without `schemaVersion` are treated as legacy and migrated
through the normalizer. Files with a newer `schemaVersion` are rejected with a
clear message instead of being silently modified.

E2E runs against `MooreStudio.min.html` by default. To test another build:

```bash
bun run test:e2e -- MooreStudio.html
bun run test:e2e -- MooreStudio.offline.html
```

## Features added in v4.0

- JSON import through the existing folder button, plus drop-anywhere support.
- Import sanitization: safe ids, text limits, control-character removal, color
  allow-list, numeric clamps, dangling transition removal and member filtering.
- Moore validator: one initial state, determinism, missing transitions, empty
  outputs, unreachable states, duplicate ids and dangling references.
- Word simulator with state path, λ output sequence, step table and optional
  path highlight on the canvas.
- Batch annotation editor (fill, stroke, font size) and mixed-value indicators
  for states, transitions and annotations.
- Subdiagram membership update now previews added/removed states before applying.
- Ctrl+S saves the current draft; the header shows a relative save status.
- Import and validation reports are rendered with DOM APIs/textContent, and the
  editor's HTML templates escape user-controlled names, outputs and labels.
