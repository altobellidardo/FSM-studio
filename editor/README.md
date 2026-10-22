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
    import.js         Safe .moore.json parser and normalizer
    validator.js      Moore structural validator
    simulator.js      Word simulator and trace builder
  js/app.js           Editor core extracted from v3.4
  js/features.js      Import, validator/simulator UI, batch annotations, Ctrl+S
  scripts/            Build and dev server
  tests/              Unit and browser integration tests
  dist/               Generated single-file build (gitignored)
```

The core modules use a small UMD wrapper: they attach to `window.MooreCore` in
the browser and export CommonJS-compatible objects for tests. This keeps the app
working from `file://` without ES-module CORS restrictions.

## Commands

```bash
cd editor
bun install          # no dependencies today, but keeps the workflow explicit
bun run dev          # http://localhost:4173
bun run build        # dist/MooreStudio.html + dist/MooreStudio.min.html
bun test             # pure core unit tests
bun run test:e2e     # Edge headless against the minified build
bun run verify       # build + unit + e2e
```

`bun run build` inlines the local CSS and JavaScript into two single-file
versions:

- `dist/MooreStudio.html`: readable, useful for debugging.
- `dist/MooreStudio.min.html`: minified JavaScript, comments removed, CSS
  compressed and inter-tag HTML whitespace collapsed. This is the production
  artifact.

Tailwind, Lucide, jsPDF and Google Fonts still load from their CDNs, so offline
use keeps degrading gracefully but is not fully offline yet.

E2E runs against `MooreStudio.min.html` by default. To test the readable build:

```bash
bun run test:e2e -- MooreStudio.html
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
