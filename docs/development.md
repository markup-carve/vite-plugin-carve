# Development

## Setup and maintenance

```bash
npm install
npm run build
npm test
```

CI runs the tests on every supported Vite version. To run them on another one than the locked version:

```bash
npm install --no-save vite@8
npm run build
npm test
```

`npm ci` restores the locked version.
