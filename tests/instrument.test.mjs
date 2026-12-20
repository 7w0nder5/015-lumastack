import test from 'node:test'
import assert from 'node:assert/strict'
import { instrument,instrumentCsv } from '../src/instrument.mjs'
import { compile } from '../src/project.mjs'
import { example } from '../src/examples.mjs'
import { spectrum } from '../src/spectra.mjs'
import { uniform } from '../src/numeric.mjs'

const near=(a,b,t=1e-13)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b)
const block=(n=101)=>uniform(500,500+n-1,n).map(wavelengthNm=>({wavelengthNm,R:.2,T:.7,A:.1}))
for (const shape of ['gaussian','triangle']) {
  test(shape+' preserves flat spectra, respects edge support and leaves input untouched',()=>{
    const rows=block()
    const initial=structuredClone(rows)
    const result=instrument(rows,5,shape)
    const radius=shape==='gaussian'?9:5
    assert.equal(result.radius,radius)
    assert.equal(result.validCount,101-2*radius)
    assert.equal(result.fromNm,500+radius)
    assert.equal(result.toNm,600-radius)
    result.rows.forEach(({readR,readT,readA},i)=>{
      if (i<radius || i>=101-radius) assert.deepEqual([readR,readT,readA],[null,null,null])
      else { near(readR,.2);near(readT,.7);near(readA,.1) }
    })
    assert.deepEqual(rows,initial)
  })
  test(shape+' impulse response is symmetric, normalized and half-height at ±FWHM/2',()=>{
    const input=block().map(({wavelengthNm},i)=>({wavelengthNm,R:i===50?1:0,T:i===50?0:1,A:0}))
    const out=instrument(input,10,shape)
    const values=out.rows.map(r=>r.readR)
    near(values.reduce((v,x)=>v+(x??0),0),1)
    near(values[50],2*values[55])
    assert.deepEqual(values,values.slice().reverse())
    for (const r of out.rows) if (r.readA!==null) near(r.readR+r.readT+r.readA,1)
  })
}
test('one full kernel yields one valid sample and explicit CSV blanks',()=>{
  const result=instrument(block(7),3,'triangle')
  assert.equal(result.validCount,1)
  const lines=instrumentCsv(result).trim().split('\n')
  assert.equal(lines.length,8)
  assert.equal(lines[0],'shape,wavelengthNm,fwhmNm,R,T,A,readR,readT,readA')
  assert.equal(lines[1],'triangle,500,3,0.2,0.7,0.1,,,')
  near(Number(lines[4].split(',')[6]),.2)
  assert.throws(()=>instrument(block(6),3,'triangle'),/span/)
})
test('an unresolved width, invalid axis, bad powers or unknown shape is rejected',()=>{
  for (const w of [0,-1,'5',2.9,5000,Infinity,NaN]) assert.throws(()=>instrument(block(),w,'gaussian'))
  for (const invalid of [{wavelengthNm:500},{wavelengthNm:501.01},{wavelengthNm:NaN},{T:-1},{R:NaN},{A:.3}]) {
    const x=block()
    Object.assign(x[1],invalid)
    assert.throws(()=>instrument(x,5,'gaussian'))
  }
  assert.throws(()=>instrument(block(),5,'Gaussian'),/Line shape/)
  assert.throws(()=>instrument(block(1),5,'gaussian'),/samples/)
})
test('noninteger sample spacing retains a width of exactly three intervals',()=>{
  const x=block(301)
  x.forEach((r,i)=>{r.wavelengthNm=400+100*i/300})
  assert.equal(instrument(x,1,'triangle').radius,3)
  assert.equal(instrument(x,1,'gaussian').radius,6)
})
test('a telecom cavity on the same grid produces different apparent passband powers',()=>{
  const rows=spectrum(compile(example('cavity')))
  const narrow=instrument(rows,2,'gaussian'),broad=instrument(rows,5,'gaussian')
  assert.equal(broad.validCount,573)
  assert.equal(rows[320].wavelengthNm,1550)
  near(rows[320].T,.9669933573,1e-9)
  near(narrow.rows[320].readT,.9393577714,1e-9)
  near(broad.rows[320].readT,.8395067247,1e-9)
  assert.ok(narrow.rows.slice(316,325).every(r=>r.readT>.88))
  assert.ok(broad.rows.slice(316,325).every(r=>r.readT<.88))
})
test('instrument response preserves energy for a lossy non-normal stack',()=>{
  const rows=spectrum(compile(example('splitter')))
  const w=5.35*(rows.at(-1).wavelengthNm-rows[0].wavelengthNm)/(rows.length-1)
  for (const r of instrument(rows,w,'triangle').rows) {
    if (r.readR==null) continue
    near(r.readR+r.readT+r.readA,1)
    assert.ok(r.readA>0)
  }
})
