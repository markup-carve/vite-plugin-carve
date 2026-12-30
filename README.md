# vite-plugin-carve

[![CI](https://img.shields.io/github/actions/workflow/status/markup-carve/vite-plugin-carve/ci.yml?branch=main&label=CI)](https://github.com/markup-carve/vite-plugin-carve/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@markup-carve/vite-plugin-carve)](https://www.npmjs.com/package/@markup-carve/vite-plugin-carve)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

This Vite plugin imports `.crv` documents as rendered HTML for projects using [Carve](https://markup-carve.github.io/carve/).

## Install

Requires Vite 5, 6, 7 or 8. Node.js must be 20.19 or later; on Node.js 22, Vite 7 and 8 need 22.12 or later. The Carve 0.2 engine is installed as a dependency.

```sh
npm install @markup-carve/vite-plugin-carve@^0.2 vite@^8
```

## Usage

```ts
import { defineConfig } from 'vite'
import carve from '@markup-carve/vite-plugin-carve'

export default defineConfig({
  plugins: [carve()],
})
```

Import a `.crv` file to get its rendered HTML. The module also exports `html` and `source` by name.

```ts
import html, { source } from './intro.crv'
```

TypeScript needs a declaration for these imports. Add it to a `.d.ts` file of your project, such as `src/carve.d.ts`:

```ts
declare module '*.crv' {
  export const source: string
  export const html: string
  export default html
}
```

## Known limitation

With Vite 8, `vite build --watch` does not rebuild when a missing include is created ([#70](https://github.com/markup-carve/vite-plugin-carve/issues/70)). Edit the document or restart the build. The dev server is not affected.

## Documentation

- [Carve documentation](https://markup-carve.github.io/carve/)
- [Plugin usage and options](docs/usage.md)
- [Development guide](docs/development.md)
