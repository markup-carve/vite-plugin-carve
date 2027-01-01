# Usage and options

The plugin imports `.crv` documents as JavaScript modules. The default export and named `html` export contain rendered HTML. The named `source` export contains the original document text. Vite's own `?raw` and `?url` imports work as for any other file: they return the document text and the file's URL.

## Includes

File-backed modules expand `{{ path }}` directives by default. Paths resolve relative to the document and cannot escape Vite's project root. Set `includes: false` to leave directives literal and report the unresolved include. Set `includeRoot` to another containment root; it must be an absolute path.

A directive can select one named region of a file:

```text
{{ shared.crv @region:intro }}
```

The region is the lines between `%% #region intro` and `%% #endregion` in the included file. A source file can be included as a code block, with region markers in that file's own comment syntax:

```text
{{ src/example.ts @region:demo @code:ts }}
```

```ts
// #region demo
const answer = 42
// #endregion
```

A CSV or TSV file included as a table can select records with `@rows` and columns with `@cols`. The header row is kept:

```text
{table}
{{ data.csv @code:csv @rows:3-4 @cols:"Seats,Plan" }}
```

One document expands at most 1,000 includes, counting those in included files. The rest stay unexpanded and produce Vite warnings (`include-budget`). The plugin has no option to change the cap, so split a document that needs more.

Missing or unpaired regions produce Vite warnings. Included files are watched for changes, and a missing include is rendered once its file is created. If its folder is missing too, a watching build and an include outside the Vite root only notice the file after the document is edited or the command is restarted. With Vite 8, that goes for every missing include in a watching build, because its bundler does not watch files that do not exist yet.

## Diagnostics and lint

Carve parse diagnostics and render losses, such as a blanked `javascript:` link, produce Vite warnings that name the document. Set `lint: true` to report lint findings as well. Findings in included files name that file.

```ts
carve({ lint: true })
```

This also reports the separator row of a pasted Markdown table (`|---|---|`), which Carve reads as an ordinary row. The message says how to write the header instead. To silence it, turn the rule off:

```ts
carve({ lint: { rules: { 'markdown-table-separator-row': 'off' } } })
```

Advisory `Hint` findings are omitted by default. Set `hints: true` to report them. Migration notices are also omitted by default; set `upgrade: true` to report them. Some of them, such as `thematic-break-spelling`, are hints and need both options:

```ts
carve({ lint: { hints: true, upgrade: true } })
```

The `rules` map turns a rule `on` or `off`. `enabledRules` is a shorthand list of rules to turn on; it wins over an `off` for the same rule in `rules`.

```ts
carve({
  lint: {
    hints: true,
    rules: { 'non-descriptive-link-text': 'on', 'broken-fragment-link': 'off' },
    enabledRules: ['heading-marker-mixed'],
  },
})
```

Since Carve 0.2.3, eight style rules are off unless you turn them on: `block-opener-overindented`, `fence-closer-indented`, `figure-group-single-panel`, `heading-marker-mixed`, `list-item-block-overindented`, `plus-attach`, `slash-emphasis-across-lines` and `table-column-arity`. Some of them report at hint severity, so set `hints: true` as well to see those:

```ts
carve({ lint: { hints: true, rules: { 'heading-marker-mixed': 'on', 'table-column-arity': 'on' } } })
```

`platforms` adds the checks for a publishing platform. `['github']` reports text that GitHub would turn into a mention (`@name`) or an issue link (`#12`); the rules are `platform-mention-token` and `platform-issue-reference`, and the `rules` map can turn either one off.

```ts
carve({ lint: { platforms: ['github'], rules: { 'platform-mention-token': 'off' } } })
```

A `%% carve-lint-disable-next-line <rule>` comment in the document silences a finding.

## Rendering

Use `render` to pass Carve 0.2 HTML options:

```ts
carve({ render: { sections: true, mode: 'static', rawHtml: false } })
```

The engine's default URL policy denies unsafe schemes. Raw HTML is disabled unless `render.rawHtml` is `true`. Supported option names include `sections`, `mode`, `rawHtml`, `urlPolicy`, `headingIds`, `extensions`, and `renderers`. The engine's extension surface is provisional.

Renderer option names from Carve 0.1 are not accepted. Use the Carve 0.2 names listed above.
