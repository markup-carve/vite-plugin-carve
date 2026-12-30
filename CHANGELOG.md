# Changelog

Notable changes to `vite-plugin-carve`.

Rendering is done by the Carve engine (`@markup-carve/carve`), so an engine
change can alter output with no plugin diff. Engine bumps therefore get an
entry of their own.

## Unreleased

## 0.2.2 - 2026-12-31

### Breaking

- Node.js 20.19 or later is required, as in the Carve 0.2.4 engine. Update
  Node.js first (#68).
- Engine: one document expands at most 1,000 includes. The rest stay unexpanded
  and produce warnings. Split documents that need more (#68).

### Fixes

- `?raw` and `?url` imports of a `.crv` file return the document text and the
  file's URL, not the rendered module (#66).
- A document whose include is missing renders again once the file is created, in
  the dev server and in a watching build. Before, the document itself had to be
  edited (#66).
- A global or sticky `include` expression no longer skips every second matching
  document (#66).
- With `render.headingIds` set, lint checks fragment links against the ids of the
  rendered page. Before, it reported links that work and accepted links that do
  not (#64).
- Documents with many findings build faster: warning positions no longer take
  quadratic time. A byte-order mark after the start of the document now counts as
  a column, as in the engine (#64).
- The message about suppressed diagnostics no longer calls render losses include
  diagnostics (#64).

### Improvements

- Vite 7 and 8 are supported, next to 5 and 6. With Vite 8, a watching build does
  not notice when a missing include is created: edit the document or restart the
  build (#71).
- Engine: requires Carve 0.2.4 (`@markup-carve/carve` `0.2.4`). `lint: true` now
  reports the separator row of a pasted Markdown table
  (`markdown-table-separator-row`), a quote in `"Note:"` closes correctly, and
  `parse5` 8.1.1 fixes GHSA-wp8c-jm64-5g84 (#68).
- The README shows the TypeScript declaration for `.crv` imports (#65).

## 0.2.1 - 2026-12-19

### Improvements

- `lint` takes a `rules` map that turns a rule `on` or `off`, and a
  `platforms` list (`['github']`) for the GitHub mention and issue-reference
  checks. `enabledRules` stays as a shorthand for turning rules on (#62).
- Engine: requires Carve 0.2.3 (`@markup-carve/carve` `^0.2.3`). Eight style
  lint rules, such as `heading-marker-mixed`, are now off unless `rules` turns
  them on, and attributes after a fence opener (```` ```js {.x} ````) reach the
  code block (#61).

## 0.2.0 - 2026-12-04

### Breaking

- The plugin uses the public Carve 0.2 parser, include resolver, HTML renderer,
  and lint API, so `.crv` files are read as Carve 0.2. Include dependencies
  remain watched by Vite, and diagnostics retain their file and source
  location (#42, #44).
- `render` accepts Carve 0.2 HTML options. The engine keeps raw HTML disabled
  and unsafe URL schemes denied by default (#42).
- Engine: requires the Carve 0.2 engine (`@markup-carve/carve` 0.2).

### Improvements

- `lint: { upgrade: true }` reports the 0.1 migration notices (#52).
- Pages render the late Carve 0.2 syntax: leaf extension lines (`::youtube[ID]`), glued div names (`:::note`) and snippets (#54).

## 0.1.4 - 2026-11-12

### Added

- `lint: { enabledRules }` passes the engine's opt-in authoring rules through
  to `lintCarve` (#39).
- `lint: { hints: true }` also reports the engine's hint-severity findings,
  such as `thematic-break-spelling`. They stay out of the build log by
  default (#39).

### Changed

- Requires `@markup-carve/carve` 0.1.16 or later, now the published release
  instead of a carve-js main commit (#39, #41).
- A render loss in included content names the included file, like include
  and lint warnings do; before, its line and column pointed into the importing
  document (#39).

## 0.1.3 - 2026-10-23

### Added

- `lint: true` reports the engine's lint findings as Vite warnings, including
  findings in included files. Off by default (#34).
- An include directive can take one named region of a file; the README
  documents the marker form (#34).

### Changed

- Requires `@markup-carve/carve` 0.1.13 or later (#34).
- Include warnings carry their rule id, line and column, and name the included
  file when the failing directive sits in one rather than in the imported
  document (#35).

## 0.1.2 - 2026-10-08

### Added

- A render loss the engine records is forwarded as a Vite warning carrying its
  code and source position. Rendering went through `renderDocument` and
  `carveToHtml`, which return a string and drop the report, so a blanked
  `javascript:` destination, a flattened ruby annotation or a raw block for
  another format left no trace in the build log (#27).

### Fixed

- The published tarball no longer carries the compiled test files. `npm test`
  runs them out of `dist`, so `files: ["dist"]` shipped nine test, map and
  declaration files to every consumer, two thirds of the tarball, one of which
  spawns child processes. A packaging test reads `npm pack --dry-run` back (#26).

### Changed

- Tested against `@markup-carve/carve` 0.1.10. The declared range `^0.1.7`
  already resolved it, but the committed lockfile held 0.1.7, so CI had never
  run the engine a consumer installs. Two engine behaviors the plugin's own
  transform reaches now have tests: a case-only cross-reference stays literal,
  and an include renames every colliding id rather than only a heading id.
  Renovate keeps the range and the lockfile moving from here (#26).

## 0.1.1 - 2026-09-21

### Added

- `{{ path }}` include directives in imported `.crv` documents now expand,
  resolved relative to the document and contained to Vite's project root.
  `includes: false` leaves them literal, and `includeRoot` sets an absolute
  containment root (#18).

### Changed

- Requires `@markup-carve/carve` 0.1.7 (`^0.1.7`), the first release carrying
  contained include expansion (#20).

## 0.1.0 - 2026-08-18

First release.

### Added

- Vite plugin importing `.crv` documents as rendered HTML modules. The default
  export is the HTML; `html` and `source` are named exports.
- Vite 5 and 6 are accepted as a peer dependency.
- `package.json` is importable through `exports`, so the installed version can
  be read back (#10).

### Security

- Requires the Carve engine `@markup-carve/carve` >= 0.1.4 (`^0.1.4`). 0.1.4 is a
  security release: a list-valued URL attribute was only probed on its first
  entry, so `srcset="safe.png 1x, javascript:alert(1) 2x"` passed sanitization
  on the second one. Nothing published from this repo ever carried the older
  engine, so this is a floor rather than a fix for an installed version.
