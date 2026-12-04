# Usage and options

The plugin imports `.crv` documents as JavaScript modules. The default export and named `html` export contain rendered HTML. The named `source` export contains the original document text.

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

Missing or unpaired regions produce Vite warnings. Included files are watched for changes.

## Diagnostics and lint

Carve parse diagnostics and render losses, such as a blanked `javascript:` link, produce Vite warnings. Set `lint: true` to report lint findings as well. Findings in included files name that file.

```ts
carve({ lint: true })
```

Advisory `Hint` findings are omitted by default. Set `hints: true` to report them. Migration notices such as `thematic-break-spelling` are also omitted by default; set `upgrade: true` to include them. Use `enabledRules` for opt-in lint rules.

```ts
carve({ lint: { hints: true, upgrade: true, enabledRules: ['non-descriptive-link-text'] } })
```

A `%% carve-lint-disable-next-line <rule>` comment in the document silences a finding.

## Rendering

Use `render` to pass Carve 0.2 HTML options:

```ts
carve({ render: { sections: true, mode: 'static', rawHtml: false } })
```

The engine's default URL policy denies unsafe schemes. Raw HTML is disabled unless `render.rawHtml` is `true`. Supported option names include `sections`, `mode`, `rawHtml`, `urlPolicy`, `headingIds`, `extensions`, and `renderers`. The engine's extension surface is provisional.

Renderer option names from Carve 0.1 are not accepted. Use the Carve 0.2 names listed above.
