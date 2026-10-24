# MooreStudio v4.0

Modular version of the Moore machine diagram editor. The original
`Editor_de_Diagramas_de_Moore_v3.4.html` is kept untouched as the reference file.

## Source layout

```
editor/
  index.html          Main document (UI markup + module entry)
  css/styles.css      Editor styles
  js/main.js          Browser entry: loads the core API, app and features
  js/core/            Pure logic, testable without a browser
    index.js          Public core surface (re-exports every core module)
    sanitize.js       Escaping, text/id/color/number sanitizers
    schema.js         Shared APP_VERSION / SCHEMA_VERSION constants
    symbols.js        Label/symbol parser: ranges, natural order, Σ helpers
    import.js         Safe .moore.json parser, schema checks and normalizer
    serialize.js      Versioned project serializer
    validator.js      Moore structural validator
    simulator.js      Word simulator and trace builder
    minimizer.js      Partition-refinement Moore minimizer
    binary.js         Decimal <-> binary conversion for the inspector
  js/state/           appState, persistence and undo/redo history
  js/diagram/         Geometry, guides, SVG renderer and minimap
  js/ui/              Shared DOM helpers, inspector, modals, export, color picker
  js/interaction/     Pointer, context menu and keyboard shortcuts
  js/app.js           Editor core extracted from v3.4
  js/features.js      Import, validator/simulator UI, batch annotations, Ctrl+S
  scripts/            Build and dev server
  tests/              Unit and browser integration tests
  vendor/             Offline copies of Tailwind, Lucide and jsPDF
  dist/               Generated single-file builds (gitignored)
```

Every file under `js/` is a real ES module: imports name what they use, and
`js/core/index.js` is the only public core surface. Adding a module means adding
it to the import graph; nothing depends on `index.html` order any more.

`index.html` loads `js/main.js` with `type="module"`, so development needs the
dev server (`bun run dev`): browsers block ES modules from `file://` by CORS.
The generated `dist/*.html` files are bundled into a single IIFE and keep
working when opened directly from disk.

## Commands

```bash
cd editor
bun install          # installs Biome (the only dev dependency)
bun run dev          # http://localhost:4173 (required: ES modules need HTTP)
bun run build        # readable + minified + offline builds
bun run lint         # Biome: undeclared vars, unused code, suspicious patterns
bun test             # pure core unit tests
bun run test:e2e     # Edge headless against the minified build
bun run test:offline # Edge headless against the offline build
bun run verify       # lint + build + unit + both browser suites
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
