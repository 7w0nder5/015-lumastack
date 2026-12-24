import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from '../src/project.mjs'
import { review } from '../src/design.mjs'

test('resolve the transmission dip without changing the film stack', () => {
  const file = new URL('../examples/edge-search.json', import.meta.url)
  const model = compile(JSON.parse(readFileSync(file, 'utf8')))
  const rows = [2, 4, 8, 16, 32].map(subdivisions => {
    const result = review(model, { subdivisions, offset: 0 })
    const band = result.bands[0]
    assert.ok(band.rows.filter(r => r.original).every(r => r.margin >= 0))
    return { subdivisions, samples: result.count, nm: band.limiting.wavelengthNm,
      transmission: band.limiting.value, pass: band.pass }
  })
  console.table(rows)
  assert.deepEqual(rows.map(r => r.pass), [true, false, false, false, false])
  rows.slice(1).forEach((r, i) => assert.ok(r.transmission <= rows[i].transmission + 1e-12))
  assert.equal(rows.at(-1).nm, 443.90625)
})
