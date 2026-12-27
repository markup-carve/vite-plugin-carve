import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { Plugin } from 'vite'
import carvePlugin from './index.js'

async function transform(plugin: Plugin, source: string, id: string) {
  const hook = plugin.transform
  assert.ok(hook)
  const fn = typeof hook === 'function' ? hook : hook.handler
  return fn.call({} as never, source, id)
}

test('renders crv modules to html exports', async () => {
  const plugin = carvePlugin()
  const result = await transform(plugin, '# Hello', '/tmp/example.crv')
  assert.ok(result && typeof result !== 'string')
  assert.ok(result.code)
  assert.match(result.code, /<h1>Hello<\/h1>/)
  assert.match(result.code, /export default html/)
})

test('C2-B-238 and C2-B-119 render the leaf extension line and a glued div name', async () => {
  const result = await transform(carvePlugin(), '::youtube[dQw4w9WgXcQ]{title="T" width=640}\n\n:::note\nA note.\n:::\n', '/tmp/leaf.crv')
  assert.ok(result && typeof result !== 'string')
  assert.match(result.code ?? '', /<div class=\\"ext-youtube\\" title=\\"T\\" width=\\"640\\">dQw4w9WgXcQ<\/div>/)
  assert.match(result.code ?? '', /<aside class=\\"admonition note\\"/)
})

test('C2-H-137 routes 0.2 HTML options and keeps raw HTML off by default', async () => {
  const source = '```=html\n<b>x</b>\n```'
  const escaped = await transform(carvePlugin(), source, '/tmp/raw.crv')
  const enabled = await transform(carvePlugin({ render: { rawHtml: true, sections: false } }), source, '/tmp/raw.crv')
  assert.ok(escaped && typeof escaped !== 'string')
  assert.ok(enabled && typeof enabled !== 'string')
  assert.match(escaped.code ?? '', /&lt;b&gt;x&lt;\/b&gt;/)
  assert.match(enabled.code ?? '', /<b>x<\/b>/)
})

test('C2-N-003 reports an unresolved directive when includes are disabled', async () => {
  const warnings: string[] = []
  const hook = carvePlugin({ includes: false }).transform
  assert.ok(hook)
  const fn = typeof hook === 'function' ? hook : hook.handler
  const result = await fn.call({ warn: (message: string) => warnings.push(message) } as never, '{{ child.crv }}', '/tmp/entry.crv')
  assert.ok(result && typeof result !== 'string')
  assert.match(result.code ?? '', /child\.crv/)
  assert.deepEqual(warnings.map((item) => item.match(/\[([^\]]+)\]/)?.[1]), ['include-no-resolver', 'include-unresolved'])
})

test('ignores non-carve modules', async () => {
  const plugin = carvePlugin()
  const result = await transform(plugin, '# Hello', '/tmp/example.md')
  assert.equal(result, null)
})

test('renders every matching file under a global or sticky include expression', async () => {
  for (const include of [/\.crv$/g, /\/tmp\/[a-z]\.crv$/y]) {
    const plugin = carvePlugin({ include, includes: false })
    for (const name of ['a', 'b', 'c']) assert.ok(await transform(plugin, '# Hi', `/tmp/${name}.crv`), `${include} skipped ${name}.crv`)
  }
})

test('a build watches a missing include', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-missing-'))
  try {
    const watched: string[] = []
    const hook = carvePlugin({ includeRoot: root }).transform
    assert.ok(hook)
    const fn = typeof hook === 'function' ? hook : hook.handler
    await fn.call({ addWatchFile: (file: string) => watched.push(file), warn() {} } as never, '{{ chapter.crv }}', join(root, 'index.crv'))
    assert.deepEqual(watched, [join(root, 'chapter.crv')])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('expands contained includes and watches their files', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-includes-'))
  try {
    const page = join(root, 'pages', 'index.crv')
    const child = join(root, 'shared.crv')
    mkdirSync(join(root, 'pages'))
    writeFileSync(child, 'Included text.')
    const plugin = carvePlugin({ includeRoot: root })
    const watched: string[] = []
    const hook = plugin.transform
    assert.ok(hook)
    const fn = typeof hook === 'function' ? hook : hook.handler
    const result = await fn.call({ addWatchFile: (file: string) => watched.push(file), warn() {} } as never, '{{ ../shared.crv }}', page)
    assert.ok(result && typeof result !== 'string')
    assert.match(result.code ?? '', /Included text\./)
    assert.deepEqual(watched, [child])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('refuses a relative include root instead of rooting it at the cwd', async () => {
  const plugin = carvePlugin({ includeRoot: '..' })
  const hook = plugin.transform
  assert.ok(hook)
  const fn = typeof hook === 'function' ? hook : hook.handler
  await assert.rejects(
    async () => fn.call({ addWatchFile() {}, warn() {} } as never, '{{ shared.crv }}', '/tmp/pages/index.crv'),
    /absolute path/,
  )
})

test('includes only the named region of a file', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-region-'))
  try {
    writeFileSync(join(root, 'shared.crv'), 'Before.\n\n%% #region intro\nInside the region.\n%% #endregion\n\nAfter.\n')
    const warnings: string[] = []
    const plugin = carvePlugin({ includeRoot: root })
    const hook = plugin.transform
    assert.ok(hook)
    const fn = typeof hook === 'function' ? hook : hook.handler
    const result = await fn.call(
      { addWatchFile() {}, warn: (m: string) => warnings.push(m) } as never,
      '{{ shared.crv @region:intro }}',
      join(root, 'index.crv'),
    )
    assert.ok(result && typeof result !== 'string')
    assert.match(result.code ?? '', /Inside the region\./)
    assert.doesNotMatch(result.code ?? '', /Before\.|After\./)
    assert.deepEqual(warnings, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('includes a named region of a source file as a code block', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-code-region-'))
  try {
    const file = join(root, 'example.ts')
    writeFileSync(file, 'import x from "y"\n// #region demo\nconst a = 1\n// #endregion\nexport {}\n')
    const watched: string[] = []
    const plugin = carvePlugin({ includeRoot: root })
    const hook = plugin.transform
    assert.ok(hook)
    const fn = typeof hook === 'function' ? hook : hook.handler
    const result = await fn.call(
      { addWatchFile: (f: string) => watched.push(f), warn() {} } as never,
      '{{ example.ts @region:demo @code:ts }}',
      join(root, 'index.crv'),
    )
    assert.ok(result && typeof result !== 'string')
    assert.match(result.code ?? '', /<pre><code class=\\"language-ts\\">const a = 1\\n<\/code><\/pre>/)
    assert.deepEqual(watched, [file])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

async function warningsFor(options: Parameters<typeof carvePlugin>[0], source: string, id: string) {
  const plugin = carvePlugin(options)
  const hook = plugin.transform
  assert.ok(hook)
  const fn = typeof hook === 'function' ? hook : hook.handler
  const warnings: string[] = []
  await fn.call({ addWatchFile() {}, warn: (m: string) => warnings.push(m) } as never, source, id)
  return warnings
}

test('reports lint findings as warnings when lint is enabled', async () => {
  const warnings = await warningsFor({ lint: true, includes: false }, 'See [x](#nope).\n', '/tmp/example.crv')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0] ?? '', /\[broken-fragment-link\] \(line 1, column 5\)$/)
})

test('C2-T-042 lints fragment links against the rendered heading ids', async () => {
  const source = '# Hello\n\n[ok](#hello) [bad](#Hello)\n'
  const warnings = await warningsFor({ lint: true, includes: false, render: { headingIds: 'lower' } }, source, '/tmp/example.crv')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0] ?? '', /\[broken-fragment-link\] \(line 3, column 14\)$/)
})

test('C2-T-041 leaves only a byte-order mark at the start of the document out of the column', async () => {
  const positions = async (source: string) =>
    (await warningsFor({ lint: true, includes: false }, source, '/tmp/example.crv')).map((warning) => /\((.*)\)$/.exec(warning)?.[1])
  assert.deepEqual(await positions('# A\r\n\r\n\uFEFF🙂 é [link](#bad)'), ['line 3, column 6'])
  assert.deepEqual(await positions('\uFEFFé [a](#bad) 🙂 [b](#worse)\n\n[c](#bad)'), ['line 1, column 3', 'line 1, column 15', 'line 3, column 1'])
})

test('locates any number of findings from one encoding of the source', async (t) => {
  for (const separator of ['\n\n', ' ']) {
    const source = `See [é](#bad).${separator}`.repeat(200)
    const encode = t.mock.method(Buffer, 'from')
    const warnings = await warningsFor({ lint: true, includes: false }, source, '/tmp/example.crv')
    const encoded = encode.mock.calls.filter((call) => (call.arguments as unknown[])[0] === source).length
    encode.mock.restore()
    assert.equal(warnings.length, 200)
    assert.match(warnings[199] ?? '', separator === ' ' ? /\(line 1, column 2990\)$/ : /\(line 399, column 5\)$/)
    assert.equal(encoded, 1)
  }
})

test('C2-H-205 counts suppressed render losses without calling them include diagnostics', async () => {
  const last = async (source: string) =>
    (await warningsFor({ includes: false, render: { maxLosses: 1 } }, source, '/tmp/example.crv')).at(-1)
  assert.equal(await last('[x](javascript:x) [y](javascript:y) [z](javascript:z)'), '2 diagnostics were not reported')
  assert.equal(await last('[x](javascript:x) [y](javascript:y)'), '1 diagnostic was not reported')
})

test('a carve-lint-disable-next-line comment silences the finding on the next line', async () => {
  const source = '%% carve-lint-disable-next-line broken-fragment-link\nSee [x](#nope).\n'
  assert.deepEqual(await warningsFor({ lint: true, includes: false }, source, '/tmp/example.crv'), [])
})

test('does not lint by default', async () => {
  const warnings = await warningsFor({ includes: false }, 'See [x](#nope).\n', '/tmp/example.crv')
  assert.deepEqual(warnings, [])
})

test('lints included files and reports an include failure once', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-lint-'))
  try {
    writeFileSync(join(root, 'shared.crv'), 'Bad [l](#zzz).\n')
    const warnings = await warningsFor({ lint: true, includeRoot: root }, '{{ shared.crv }}\n\n{{ missing.crv }}\n', join(root, 'index.crv'))
    // C2-N-061 reports the cause and the unresolved render loss separately.
    assert.equal(warnings.filter((w) => w.includes('missing.crv')).length, 2)
    assert.ok(warnings.some((w) => w.includes('[broken-fragment-link]') && w.includes(join(root, 'shared.crv'))))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('an include warning names the included file it arose in', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-nested-'))
  try {
    const shared = join(root, 'shared.crv')
    writeFileSync(shared, 'Text.\n\n{{ missing.crv }}\n')
    for (const lint of [false, true]) {
      const warnings = await warningsFor({ lint, includeRoot: root }, '{{ shared.crv }}\n\n{{ gone.crv }}\n', join(root, 'index.crv'))
      // C2-N-061: the parse cause precedes the render loss in 0.2.
      assert.deepEqual(warnings.filter((w) => w.includes('missing.crv')), [
        `Include "missing.crv" was not expanded: the file does not exist. [include-not-found] (${shared}, line 3, column 1)`,
        `Include "missing.crv" could not be resolved. [include-unresolved] (${shared}, line 3, column 1)`,
      ])
      assert.deepEqual(warnings.filter((w) => w.includes('gone.crv')), [
        'Include "gone.crv" was not expanded: the file does not exist. [include-not-found] (line 3, column 1)',
        'Include "gone.crv" could not be resolved. [include-unresolved] (line 3, column 1)',
      ])
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('leaves lint hints out unless they are asked for', async () => {
  const source = 'Text.\n\n---\n\nMore.\n'
  assert.deepEqual(await warningsFor({ lint: true, includes: false }, source, '/tmp/example.crv'), [])
  assert.deepEqual(await warningsFor({ lint: { hints: true }, includes: false }, source, '/tmp/example.crv'), [])
})

test('reports upgrade-only lint hints when their rule is enabled', async () => {
  const source = 'Text.\n\n---\n\nMore.\n'
  assert.deepEqual(await warningsFor({ lint: { hints: true, upgrade: true }, includes: false }, source, '/tmp/example.crv'), [
    // U-044 and C2-B-160: hyphens are text in 0.2.
    'This line of "---" is text in Carve 0.2. Write "***" for a thematic break. [thematic-break-spelling] (line 3, column 1)',
  ])
})

test('runs opt-in lint rules named in enabledRules', async () => {
  const source = 'See [here](https://example.com).\n'
  assert.deepEqual(await warningsFor({ lint: true, includes: false }, source, '/tmp/example.crv'), [])
  const warnings = await warningsFor({ lint: { enabledRules: ['non-descriptive-link-text'] }, includes: false }, source, '/tmp/example.crv')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0] ?? '', /\[non-descriptive-link-text\] \(line 1, column 5\)$/)
})

test('turns a style rule on or a default rule off through the rules map', async () => {
  // heading-marker-mixed reports at hint severity, so hints: true shows it.
  const source = '= A\n\n## B\n\nSee [x](#nope).\n'
  const codes = async (lint: object) =>
    (await warningsFor({ lint, includes: false }, source, '/tmp/example.crv')).map((warning) => /\[([a-z-]+)\]/.exec(warning)?.[1])
  assert.deepEqual(await codes({ hints: true }), ['broken-fragment-link'])
  assert.deepEqual(await codes({ hints: true, rules: { 'heading-marker-mixed': 'on' } }), ['heading-marker-mixed', 'broken-fragment-link'])
  assert.deepEqual(await codes({ hints: true, rules: { 'broken-fragment-link': 'off' } }), [])
})

test('enabledRules turns a rule on even when the rules map has it off', async () => {
  const source = '= A\n\n## B\n'
  const lint = { hints: true, rules: { 'heading-marker-mixed': 'off' }, enabledRules: ['heading-marker-mixed'] } as const
  const warnings = await warningsFor({ lint, includes: false }, source, '/tmp/example.crv')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0] ?? '', /\[heading-marker-mixed\]/)
})

test('runs platform rules only for the listed platforms', async () => {
  const source = 'Thanks @alice for fixing #12.\n'
  assert.deepEqual(await warningsFor({ lint: true, includes: false }, source, '/tmp/example.crv'), [])
  const codes = (await warningsFor({ lint: { platforms: ['github'] }, includes: false }, source, '/tmp/example.crv'))
    .map((warning) => /\[([a-z-]+)\]/.exec(warning)?.[1])
  assert.deepEqual(codes.sort(), ['platform-issue-reference', 'platform-mention-token'])
  const silenced = await warningsFor({ lint: { platforms: ['github'], rules: { 'platform-mention-token': 'off' } }, includes: false }, source, '/tmp/example.crv')
  assert.equal(silenced.length, 1)
  assert.match(silenced[0] ?? '', /\[platform-issue-reference\]/)
})

test('a render loss in an included file names that file', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-loss-'))
  try {
    const child = join(root, 'child.crv')
    writeFileSync(child, 'A [bad](javascript:x) link.\n')
    const warnings = await warningsFor({ includeRoot: root }, '[top](javascript:y)\n\n{{ child.crv }}\n', join(root, 'index.crv'))
    assert.deepEqual(warnings, [
      // C2-A-173 locates the URL field of the top-level link.
      'Blanked a denied destination scheme [destination-denied] (line 1, column 7)',
      `Blanked a denied destination scheme [destination-denied] (${child}, line 1, column 3)`,
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('selects records and columns of a CSV table include', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-rows-'))
  try {
    writeFileSync(join(root, 'data.csv'), 'a,b\n1,2\n3,4\n5,6\n')
    const hook = carvePlugin({ includeRoot: root }).transform
    assert.ok(hook)
    const fn = typeof hook === 'function' ? hook : hook.handler
    const result = await fn.call(
      { addWatchFile() {}, warn() {} } as never,
      '{table}\n{{ data.csv @code:csv @rows:3-4 @cols:"b" }}\n',
      join(root, 'index.crv'),
    )
    assert.ok(result && typeof result !== 'string')
    assert.match(result.code ?? '', /<th scope=\\"col\\">b<\/th>/)
    assert.match(result.code ?? '', /<td>4<\/td><\/tr>\\n    <tr><td>6<\/td>/)
    assert.doesNotMatch(result.code ?? '', /<td>2<\/td>|>a</)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
