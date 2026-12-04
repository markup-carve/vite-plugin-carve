# vite-plugin-carve

This Vite plugin imports `.crv` documents as rendered HTML for projects using [Carve](https://markup-carve.github.io/carve/).

## Install

Requires Vite 5 or 6. The Carve 0.2 engine is installed as a dependency.

```sh
npm install @markup-carve/vite-plugin-carve@^0.2 vite@^6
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

## Documentation

- [Carve documentation](https://markup-carve.github.io/carve/)
- [Plugin usage and options](docs/usage.md)
- [Development guide](docs/development.md)

## License

[MIT](LICENSE)
