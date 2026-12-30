import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { build, createServer, normalizePath, type Rollup } from 'vite'
import carvePlugin, { type CarvePluginOptions } from './index.js'

/** A dev server on `app/` of a scratch directory that holds `files`. */
async function serve(t: TestContext, files: Record<string, string>, options: (scratch: string) => CarvePluginOptions = () => ({})) {
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'vite-carve-server-')))
  t.after(() => rmSync(scratch, { recursive: true, force: true }))
  mkdirSync(join(scratch, 'app'))
  for (const [name, text] of Object.entries(files)) writeFileSync(join(scratch, name), text)
  const server = await createServer({
    root: join(scratch, 'app'),
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
    plugins: [carvePlugin(options(scratch))],
    server: { middlewareMode: true, ws: false },
  })
  t.after(() => server.close())
  return { scratch, server, load: async (url: string) => (await server.ssrLoadModule(url)).default as string }
}

test('leaves the raw and url imports of a document to Vite', async (t) => {
  const { load } = await serve(t, { 'app/chapter.crv': '= Chapter\n' })
  assert.equal(await load('/chapter.crv?raw'), '= Chapter\n')
  assert.equal(await load('/chapter.crv?url'), '/chapter.crv')
  assert.match(await load('/chapter.crv'), /<h1>Chapter<\/h1>/)
  assert.match(await load('/chapter.crv?rawish'), /<h1>Chapter<\/h1>/)
})

for (const [place, name, options] of [
  ['inside', 'app/parts/chapter.crv', undefined],
  ['outside', 'shared/chapter.crv', (scratch: string) => ({ includeRoot: scratch })],
] as const) {
  test(`renders a missing include once its file is created ${place} the Vite root`, async (t) => {
    const { scratch, server, load } = await serve(
      t,
      { 'app/index.crv': '{{ nested.crv }}\n', 'app/nested.crv': `{{ ${name.startsWith('app/') ? name.slice(4) : `../${name}`} }}\n` },
      options,
    )
    const file = join(scratch, name)
    mkdirSync(join(file, '..'))
    const watched: string[] = []
    const add = server.watcher.add.bind(server.watcher)
    server.watcher.add = (paths) => {
      watched.push(...[paths].flat())
      return add(paths)
    }
    assert.match(await load('/index.crv'), /chapter\.crv/)
    assert.equal(watched.includes(file), place === 'outside')

    writeFileSync(file, 'Included text.')
    server.watcher.emit('add', file)
    let html = ''
    for (let tries = 0; tries < 50 && !html.includes('Included'); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 20))
      html = await load('/index.crv')
    }
    assert.equal(html, '<p>Included text.</p>')
  })
}

test('forgets a missing include that the document no longer names', async (t) => {
  const { scratch, server, load } = await serve(t, { 'app/index.crv': '{{ old.crv }}\n' })
  assert.match(await load('/index.crv'), /old\.crv/)
  await server.transformRequest('/index.crv')
  // The test sends the events itself.
  await server.watcher.close()
  const reloaded: (string | null)[] = []
  server.reloadModule = async (module) => void reloaded.push(module.file)

  const index = normalizePath(join(scratch, 'app/index.crv'))
  writeFileSync(index, '{{ new.crv }}\n')
  await server.pluginContainer.watchChange(index, { event: 'update' })
  server.moduleGraph.onFileChange(index)
  assert.match(await load('/index.crv'), /new\.crv/)

  await server.pluginContainer.watchChange(join(scratch, 'app/old.crv'), { event: 'create' })
  assert.deepEqual(reloaded, [])
  await server.pluginContainer.watchChange(join(scratch, 'app/new.crv'), { event: 'create' })
  assert.deepEqual(reloaded, [index])
})

test('refreshes the client result when only the SSR result has the created include', async (t) => {
  const { scratch, server, load } = await serve(t, { 'app/index.crv': '{{ new.crv }}\n' })
  const client = async () => (await server.transformRequest('/index.crv'))?.code ?? ''
  assert.match(await client(), /new\.crv/)
  // Without the watcher, the create event comes only after the SSR transform.
  await server.watcher.close()
  const file = join(scratch, 'app/new.crv')
  writeFileSync(file, 'Included text.')
  assert.equal(await load('/index.crv'), '<p>Included text.</p>')
  await server.pluginContainer.watchChange(file, { event: 'create' })
  assert.match(await client(), /Included text/)
})

for (const ssr of [false, true]) {
  test(`bundles a document and its include in ${ssr ? 'an SSR' : 'a client'} build`, async (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'vite-carve-build-')))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    writeFileSync(join(root, 'main.js'), "export { default as html, source } from './index.crv'\nexport { default as raw } from './index.crv?raw'\n")
    writeFileSync(join(root, 'index.crv'), '{{ chapter.crv }}\n')
    writeFileSync(join(root, 'chapter.crv'), 'Included text.\n')
    const output = await build({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [carvePlugin()],
      build: { write: false, ssr, lib: { entry: 'main.js', formats: ['es'] } },
    })
    const [bundle] = [output].flat() as Rollup.RollupOutput[]
    const module = await import(`data:text/javascript,${encodeURIComponent(bundle?.output[0].code ?? '')}`)
    assert.deepEqual({ ...module }, { html: '<p>Included text.</p>', raw: '{{ chapter.crv }}\n', source: '{{ chapter.crv }}\n' })
  })
}
