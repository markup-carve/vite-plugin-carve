import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { version } from 'vite'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const { vite } = (JSON.parse(read('package.json')) as { peerDependencies: { vite: string } }).peerDependencies
const supported = vite.split(' || ').map((range) => /^\^(\d+)\.0\.0$/.exec(range)?.[1])

test('the peer range covers Vite 5 to 8 and the installed version', () => {
  assert.deepEqual(supported, ['5', '6', '7', '8'])
  assert.ok(supported.includes(version.split('.')[0]), `Vite ${version} is outside the peer range ${vite}`)
})

test('the README and the CI matrix name every supported Vite version', () => {
  const majors = (text: string | undefined) => text?.match(/\d+/g)
  assert.deepEqual(majors(/^Requires Vite ([^.]*)\./m.exec(read('README.md'))?.[1]), supported)
  assert.deepEqual(majors(/^ +vite: \[(.*)\]$/m.exec(read('.github/workflows/ci.yml'))?.[1]), supported)
})
