import { realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve as resolvePath, sep } from 'node:path'
import {
  lint,
  renderWithDiagnostics,
  type Diagnostic,
  type IncludeAnswer,
  type IncludeConfig,
  type IncludeResolver,
  type LintOptions,
  type LintPlatform,
  type RenderOptions,
} from '@markup-carve/carve'
import { fileSystemResolver } from '@markup-carve/carve/node'
import type { Plugin, ViteDevServer } from 'vite'

export interface CarvePluginOptions {
  include?: RegExp
  /** Options of the Carve 0.2 HTML renderer. Include resolution is configured below. */
  render?: Omit<RenderOptions, 'includes'>
  /** Resolve include directives. Enabled for file-backed modules by default. */
  includes?: boolean
  /** Absolute include containment root. Defaults to Vite's project root. */
  includeRoot?: string
  /** Report Carve 0.2 lint findings as Vite warnings. Off by default. */
  lint?: boolean | CarveLintOptions
}

export interface CarveLintOptions {
  /** Also report advisory hint findings. */
  hints?: boolean
  /** Include Carve 0.1 migration notices when linting Carve 0.2 documents. Some are hints, which `hints` reports. */
  upgrade?: boolean
  /** Turn rules `on` or `off`, such as the style rules Carve 0.2.3 leaves off. */
  rules?: LintOptions['rules']
  /** Opt-in rules to run in addition to the defaults. Shorthand for `rules: { name: 'on' }`. */
  enabledRules?: readonly string[]
  /** Platforms whose own lint rules run too, such as `['github']`. */
  platforms?: readonly LintPlatform[]
}

const DEFAULT_INCLUDE = /\.crv$/
// The flags Vite's asset plugin tests; its load hook has already answered these requests with JavaScript.
const ASSET_QUERY = /[?&](?:raw|url)(?:&|$)/

type Locate = (offset: number) => string

/** Finds the line and column of byte offsets in `source`, which is indexed once, at the first lookup. */
function locator(source: string | Uint8Array): Locate {
  let bytes: Uint8Array | undefined
  const starts = [0]
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
  let line = 0
  let at = 0
  let column = 1
  return (offset) => {
    if (!bytes) {
      bytes = typeof source === 'string' ? Buffer.from(source) : source
      for (let newline = bytes.indexOf(10); newline !== -1; newline = bytes.indexOf(10, newline + 1)) starts.push(newline + 1)
    }
    const end = Math.min(Math.max(offset, 0), bytes.length)
    // Counting on from the last lookup keeps many findings on one long line linear.
    if (end < at || end >= (starts[line + 1] ?? Infinity)) {
      let low = 0
      let high = starts.length
      while (high - low > 1) {
        const middle = (low + high) >> 1
        if ((starts[middle] ?? 0) <= end) low = middle
        else high = middle
      }
      line = low
      at = starts[line] ?? 0
      column = 1
    }
    const text = decoder.decode(bytes.subarray(at, end))
    // Only a byte-order mark at the start of the document takes no column.
    column += Array.from(at === 0 && text.startsWith('\uFEFF') ? text.slice(1) : text).length
    at = end
    return `line ${line + 1}, column ${column}`
  }
}

function warning(entry: Diagnostic, documentPath: string, root: string | undefined, sources: Map<string, Locate>): string {
  const file = entry.file && root ? `${resolvePath(root, entry.file)}, ` : ''
  const locate = sources.get(entry.file ? entry.file : documentPath)
  const at = entry.range && locate ? ` (${file}${locate(entry.range.startOffset)})` : ''
  return `${entry.message} [${entry.code}]${at}`
}

function diagnosticKey(entry: Diagnostic): string {
  return `${entry.file ?? ''}\0${entry.code}\0${entry.range?.startOffset ?? ''}\0${entry.message}`
}

export default function carvePlugin(options: CarvePluginOptions = {}): Plugin {
  const include = options.include ?? DEFAULT_INCLUDE
  let projectRoot: string | undefined
  let server: ViteDevServer | undefined
  // Vite caches the client and SSR results of a module apart, so each transform registers its own missing files.
  const missingIncludes = { client: new Map<string, Set<string>>(), ssr: new Map<string, Set<string>>() }

  return {
    name: 'vite-plugin-carve',
    enforce: 'pre',
    configResolved(config) {
      projectRoot = config.root
    },
    configureServer(devServer) {
      server = devServer
    },
    async watchChange(id, { event }) {
      const file = resolvePath(id)
      if (event === 'update') {
        // Vite drops both results of an edited document next, so neither waits for a file any more.
        for (const missing of [missingIncludes.client, missingIncludes.ssr]) {
          for (const [target, importers] of missing) {
            for (const importer of importers) {
              if (resolvePath(importer.split('?', 1)[0] ?? '') === file) importers.delete(importer)
            }
            if (importers.size === 0) missing.delete(target)
          }
        }
      }
      if (event !== 'create' || !server) return
      const importers = new Set([...(missingIncludes.client.get(file) ?? []), ...(missingIncludes.ssr.get(file) ?? [])])
      missingIncludes.client.delete(file)
      missingIncludes.ssr.delete(file)
      for (const importer of importers) {
        const module = server.moduleGraph.getModuleById(importer)
        if (!module) continue
        server.moduleGraph.invalidateModule(module)
        await server.reloadModule(module)
      }
    },
    transform(source, id, transformOptions) {
      const [filename] = id.split('?', 1)
      // search() ignores the lastIndex that makes test() skip files under a global expression.
      if (!filename || filename.search(include) === -1 || ASSET_QUERY.test(id)) return null
      const missing = missingIncludes[transformOptions?.ssr ? 'ssr' : 'client']
      for (const [file, importers] of missing) {
        if (importers.delete(id) && importers.size === 0) missing.delete(file)
      }
      const documentPath = resolvePath(filename)
      const sources = new Map<string, Locate>([[documentPath, locator(source)]])
      let includes: IncludeConfig | undefined
      let canonicalRoot: string | undefined
      if (options.includes ?? true) {
        const root = options.includeRoot ?? projectRoot ?? dirname(documentPath)
        if (!isAbsolute(root)) throw new Error('includeRoot must be an absolute path')
        const absoluteRoot = realpathSync(root)
        canonicalRoot = absoluteRoot
        const resolver = fileSystemResolver(absoluteRoot)
        const answers = new Map<string, IncludeAnswer>()
        const watched = new Set<string>()
        const recorded: IncludeResolver = (request) => {
          const key = JSON.stringify(request)
          let answer = answers.get(key)
          if (answer === undefined) {
            answer = resolver(request)
            answers.set(key, answer)
          }
          if ('text' in answer) {
            sources.set(answer.id, locator(answer.text))
            const file = resolvePath(absoluteRoot, answer.id)
            if (!watched.has(file)) {
              watched.add(file)
              this.addWatchFile(file)
            }
          } else if (answer.error === 'not-found') {
            const file = resolvePath(absoluteRoot, request.from === undefined ? '' : dirname(request.from), request.path)
            if (server) {
              // Import analysis of the dev server fails on a watch file that does not exist, so watchChange looks these up.
              missing.set(file, (missing.get(file) ?? new Set()).add(id))
              const fromRoot = relative(server.config.root, file)
              if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) server.watcher.add(file)
            } else {
              this.addWatchFile(file)
            }
          }
          return answer
        }
        includes = { resolver: recorded, file: relative(absoluteRoot, documentPath).split(sep).join('/') }
      }

      const renderOptions = options.render ?? {}
      const rendered = renderWithDiagnostics(source, { ...renderOptions, includes })
      // Rolldown, which builds since Vite 8, prints a warning without its module; Rollup and the dev server name it.
      const { environment, meta } = this as { environment?: { mode: string }, meta?: { rolldownVersion?: string } }
      const bare = environment?.mode === 'build' && meta?.rolldownVersion !== undefined
      const prefix = bare ? `${relative(process.cwd(), documentPath).split(sep).join('/')}: ` : ''
      const seen = new Set<string>()
      const report = (entry: Diagnostic) => {
        const key = diagnosticKey(entry)
        if (!seen.has(key)) {
          seen.add(key)
          this.warn(prefix + warning(entry, documentPath, canonicalRoot, sources))
        }
      }
      for (const entry of rendered.diagnostics) {
        report(entry)
      }
      const suppressed = rendered.suppressedDiagnostics
      if (suppressed) {
        this.warn(prefix + (suppressed === 1 ? '1 diagnostic was not reported' : `${suppressed} diagnostics were not reported`))
      }
      if (options.lint) {
        const selected = options.lint === true ? {} : options.lint
        const rules: Record<string, 'on' | 'off'> = { ...selected.rules }
        for (const name of selected.enabledRules ?? []) rules[name] = 'on'
        const lintOptions: LintOptions = {
          includes,
          extensions: renderOptions.extensions,
          headingIds: renderOptions.headingIds,
          rules: rules as LintOptions['rules'],
          platforms: selected.platforms,
          upgrade: selected.upgrade,
        }
        for (const entry of lint(source, lintOptions)) {
          if (entry.severity === 'hint' && !selected.hints) continue
          report(entry)
        }
      }
      const html = rendered.html
      return {
        code: [
          `export const source = ${JSON.stringify(source)};`,
          `export const html = ${JSON.stringify(html)};`,
          'export default html;',
          '',
        ].join('\n'),
        map: { mappings: '' },
      }
    },
  }
}

export { carvePlugin }
