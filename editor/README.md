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
    symbols.js        Label/symbol parser: ranges, natural order, Σ helpers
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
- `schemaVersion`: the JSON shape version, currently `2`.
- `version`: the user-facing MooreStudio version.
- `alphabet`: the declared input alphabet Σ, in the order used by tables and
  reports.
- `exportedAt` / `timestamp`, plus the project arrays.

When importing, files without `schemaVersion` are treated as legacy and migrated
through the normalizer. Files with a newer `schemaVersion` are rejected with a
clear message instead of being silently modified.

Schema 2 adds `alphabet`. Opening a schema 1 file derives Σ from the transition
labels, which is exactly what the editor did implicitly before, and stores it so
the table keeps stable columns afterwards.

### Alphabet and labels

Σ is authoritative: it defines the table columns, the completeness checks and
the symbols offered in the transition inspector. It can be edited at any time
from **Herramientas → Alfabeto Σ**.

Transition labels are separated by `,` or `/` and accept inclusive ranges:

```
2-9            -> 2, 3, 4, 5, 6, 7, 8, 9
a-c, x         -> a, b, c, x
0/1            -> 0, 1
```

Ranges only expand when both ends are digits or same-case single letters;
anything else stays a literal symbol. Expansion is capped at 512 symbols and Σ is
capped at 64. Labels keep the compact text (`2-9`) on the canvas; expansion
happens only when analysing, tabulating or simulating.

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
- Declared alphabet Σ with range shorthand, live chip editing, undo/redo support
  and tables that follow the declared order.
- Ctrl+S saves the current draft; the header shows a relative save status.
- Import and validation reports are rendered with DOM APIs/textContent, and the
  editor's HTML templates escape user-controlled names, outputs and labels.
