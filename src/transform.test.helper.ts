import assert from 'node:assert/strict'
import type { Plugin } from 'vite'

/** A plugin context that accepts watch files and warnings. */
export const quiet = { addWatchFile() {}, warn() {} }

/** Calls the plugin's transform hook. With the default empty context, any warning or watch file throws. */
export async function transform(plugin: Plugin, source: string, id: string, ctx: object = {}) {
  const hook = plugin.transform
  assert.ok(hook)
  const fn = typeof hook === 'function' ? hook : hook.handler
  // Vite 8 requires the options argument, with a field older versions do not know.
  return fn.call(ctx as never, source, id, {} as never)
}

/** The code of a transformed document. Vite 8 also types it as a `RolldownMagicString`. */
export async function transformedCode(plugin: Plugin, source: string, id: string, ctx: object = {}): Promise<string> {
  const result = await transform(plugin, source, id, ctx)
  assert.ok(result && typeof result !== 'string')
  const { code } = result
  assert.ok(typeof code === 'string')
  return code
}
