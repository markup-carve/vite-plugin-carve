import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { createServer } from 'vite'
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
