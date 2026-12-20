// Verify the original run, including its raw 60 s checkpoints if available.
// By default the archived stress.json is checked against the current sources.
import { readFileSync,existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const folder=process.argv[2]??fileURLToPath(new URL('.',import.meta.url))
const minimumSeconds=Number(process.argv[3]??0)
assert.ok(Number.isInteger(minimumSeconds) && minimumSeconds>=0)
const read=name=>readFileSync(join(folder,name),'utf8')
const sha=path=>createHash('sha256').update(readFileSync(new URL(path,import.meta.url))).digest('hex')
assert.ok(!existsSync(join(folder,'failure.json')),'A failure was recorded')
const end=JSON.parse(read('stress.json'))
assert.deepEqual(end.source,{optics:sha('../src/optics.mjs'),numeric:sha('../src/numeric.mjs'),stress:sha('./stress.mjs')})
assert.ok(Number.isFinite(end.seconds) && end.seconds>0 && end.seconds>=minimumSeconds)
assert.ok(Number.isSafeInteger(end.firstBatch) && end.firstBatch>=0)
assert.ok(Date.parse(end.endUtc)>=Date.parse(end.startUtc))
const limits={reflection:1e-8,partition:1e-8,lossless:1e-8,reciprocity:1e-8,split:1e-8,
  flux:1e-8,continuity:1e-7,scaledDerivative:3e-6,opaque:1e-8,opaqueFlux:1e-8,opaqueT:1e-200}

function verify(row,previous) {
  assert.equal(row.startUtc,end.startUtc)
  assert.equal(row.firstBatch,end.firstBatch)
  assert.equal(row.node,end.node)
  assert.deepEqual(row.source,end.source)
  assert.ok(row.seconds>=0 && row.seconds<=end.seconds)
  assert.ok(Number.isSafeInteger(row.batches) && row.batches>0)
  assert.equal(row.stacks,row.batches*32)
  assert.equal(row.polarizedComparisons,row.stacks*2)
  assert.equal(row.thicknessPerturbations,row.polarizedComparisons*2)
  assert.equal(row.opaque,row.batches*2)
  assert.ok(Number.isSafeInteger(row.layerChecks) && row.layerChecks%2===0)
  assert.ok(row.layerChecks>=row.polarizedComparisons && row.layerChecks<=row.polarizedComparisons*15)
  if (previous) {
    for (const field of ['seconds','batches','layerChecks','peakRssMiB']) assert.ok(row[field]>=previous[field],field)
  }
  assert.deepEqual(Object.keys(row.peaks).sort(),Object.keys(limits).sort())
  for (const [k,bound] of Object.entries(limits)) {
    const value=row.peaks[k]
    assert.ok(Number.isFinite(value) && value>=(previous?.peaks[k]??0) && value<=bound,k)
  }
}

const journal=existsSync(join(folder,'progress.jsonl'))?
  read('progress.jsonl').trim().split(/\r?\n/).map(line=>JSON.parse(line)):[]
if (journal.length) assert.ok(journal.length>=Math.floor(minimumSeconds/60),'Missing checkpoints')
let previous
for (const [i,snapshot] of journal.entries()) {
  verify(snapshot,previous)
  assert.ok(snapshot.seconds>=60*(i+1)-.001)
  previous=snapshot
}
verify(end,previous)
console.log(JSON.stringify({seconds:end.seconds,stacks:end.stacks,polarizedComparisons:end.polarizedComparisons,
  checkpoints:journal.length,sourceMatches:true,withinBounds:true}))
