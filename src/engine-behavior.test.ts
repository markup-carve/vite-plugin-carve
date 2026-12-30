import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import carvePlugin from './index.js'
import { quiet, transformedCode } from './transform.test.helper.js'

// Engine behavior the plugin's own code path reaches, and that no plugin diff
// would announce. Both of these changed between engine 0.1.7 and 0.1.10, and
// nothing here could see either one.

test('a case-only cross-reference stays literal instead of resolving', async () => {
  // Engine 0.1.7 resolved `</#alpha-beta>` against a heading whose id is
  // `Alpha-Beta`; 0.1.10 compares case exactly, so the reference degrades to
  // text. A consumer's page silently gains visible markup where a link was.
  const code = await transformedCode(carvePlugin(), '# Alpha Beta\n\n</#alpha-beta>\n', '/tmp/x.crv', quiet)

  assert.match(code, /&lt;\/#alpha-beta&gt;/)
  assert.doesNotMatch(code, /href=\\"#Alpha-Beta\\"/)
})

test('an exact cross-reference still resolves and clones the target text', async () => {
  const code = await transformedCode(carvePlugin(), '# Alpha Beta\n\n</#Alpha-Beta>\n', '/tmp/x.crv', quiet)

  assert.match(code, /href=\\"#Alpha-Beta\\">Alpha Beta/)
})

test('C2-N-057 and C2-N-058 keep authored ids and report duplicates', async () => {
  // Carve 0.2 keeps every authored spelling and reports duplicate-id. This
  // replaces the 0.1 include-id-rename behavior, per the upgrading guide.
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-collide-'))
  try {
    mkdirSync(join(root, 'pages'))
    writeFileSync(join(root, 'child.crv'), '{#sec}\n# Shared\n\n{#dup}\nA note.\n')
    const page = join(root, 'pages', 'index.crv')
    const warnings: string[] = []
    const code = await transformedCode(
      carvePlugin({ includeRoot: root }),
      '{#dup}\nBefore.\n\n{{ ../child.crv }}\n\n{{ ../child.crv }}\n',
      page,
      { ...quiet, warn: (message: string) => warnings.push(message) },
    )

    const ids = [...code.matchAll(/id=\\"([^\\"]+)\\"/g)].map((match) => match[1])
    assert.deepEqual(ids, ['dup', 'sec', 'dup', 'sec', 'dup'])
    assert.equal(warnings.filter((message) => message.includes('[duplicate-id]')).length, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a blanked destination scheme reaches the Vite log', async () => {
  // The engine blanks `javascript:` either way; without the report the author
  // only sees a link that stopped working, with no position.
  for (const includes of [true, false]) {
    const warnings: string[] = []
    const code = await transformedCode(
      carvePlugin({ includes }),
      '[x](javascript:alert(1))\n',
      '/tmp/x.crv',
      { ...quiet, warn: (message: string) => warnings.push(message) },
    )

    assert.match(code, /href=\\"\\"/)
    assert.deepEqual(warnings, [
      // C2-A-173 locates the URL field, not the whole link.
      'Blanked a denied destination scheme [destination-denied] (line 1, column 5)',
    ])
  }
})

test('Carve 0.2.3 leaves the style lint rules off by default', async () => {
  // Engine 0.2.0 reported heading-marker-mixed here; it is a hint, so hints: true.
  const warnings: string[] = []
  await transformedCode(carvePlugin({ lint: { hints: true }, includes: false }), '= A\n\n## B\n', '/tmp/x.crv', { ...quiet, warn: (message: string) => warnings.push(message) })

  assert.deepEqual(warnings, [])
})

test('attributes after a fence opener reach the code block', async () => {
  const code = await transformedCode(carvePlugin({ includes: false }), '```js {.x}\nlet a\n```\n', '/tmp/x.crv', quiet)

  assert.match(code, /<pre class=\\"x\\"><code class=\\"language-js\\">/)
})

test('lint reports the separator row of a pasted Markdown table unless the rule is off', async () => {
  const source = '| A | B |\n|---|---|\n| 1 | 2 |\n'
  for (const [lint, expected] of [
    [true, 1],
    [{ rules: { 'markdown-table-separator-row': 'off' } }, 0],
  ] as const) {
    const warnings: string[] = []
    await transformedCode(carvePlugin({ lint, includes: false }), source, '/tmp/x.crv', { ...quiet, warn: (message: string) => warnings.push(message) })

    assert.equal(warnings.length, expected)
    if (expected) assert.match(warnings[0] ?? '', /\[markdown-table-separator-row\] \(line 2, column 1\)$/)
  }
})

test('a document expands at most 1,000 includes and warns about the rest', async () => {
  const root = mkdtempSync(join(tmpdir(), 'vite-carve-cap-'))
  try {
    writeFileSync(join(root, 'child.crv'), 'Child.\n')
    const warnings: string[] = []
    const code = await transformedCode(
      carvePlugin({ includeRoot: root }),
      '{{ child.crv }}\n\n'.repeat(1001),
      join(root, 'index.crv'),
      { ...quiet, warn: (message: string) => warnings.push(message) },
    )

    assert.equal(code.match(/<p>Child\.<\/p>/g)?.length, 1000)
    assert.equal(warnings.filter((message) => message.includes('[include-budget] (line 2001, column 1)')).length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
