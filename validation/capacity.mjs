// Boundary exercises are separate from the quick tests. They allocate large grids.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { example,film,variable } from '../src/examples.mjs'
import { compile,point,changeThickness } from '../src/project.mjs'
import { spectrum,profile,angleMap } from '../src/spectra.mjs'
import { audit,tolerances } from '../src/design.mjs'
import { fitThickness } from '../src/fit.mjs'
import { uniform } from '../src/numeric.mjs'

const output={node:process.version,platform:process.platform,arch:process.arch,checks:{}}
function exercise(name,fn) {
  const t=performance.now()
  const details=fn()
  const seconds=(performance.now()-t)/1000
  output.checks[name]={...details,seconds:+seconds.toFixed(3)}
  console.error(name,seconds.toFixed(3),'s')
}
const p=example('mirror')
p.layers=Array.from({length:200},(_,i)=>({...p.layers[i%2]}))
p.variables=[]
p.sweep.points=10001
const model=compile(p)
exercise('sweep',()=>{
  const rows=spectrum(model)
  let error=0
  for (const r of rows) {
    for (const response of [r.s,r.p]) {
      error=Math.max(error,Math.abs(response.R+response.T+response.A-1))
      assert.ok([response.R,response.T,response.A,...response.r,...response.t].every(Number.isFinite))
    }
  }
  assert.ok(error<1e-8)
  return {layers:p.layers.length,wavelengths:rows.length,peakPowerError:error}
})
exercise('depth',()=>{
  const report=profile(model,1064,500)
  const error=Math.abs(report.layers.reduce((s,r)=>s+r.absorption,0)-report.A)
  assert.ok(error<1e-8)
  assert.equal(report.rows.length,100000)
  assert.throws(()=>profile(model,1064,501),/100000/)
  return {films:report.layers.length,points:report.rows.length,lossError:error}
})
exercise('targets',()=>{
  const q=structuredClone(p)
  q.goals=q.goals.map(g=>({...g,points:2000}))
  const r=audit(compile(q))
  assert.equal(r.count,31986)
  assert.ok(Number.isFinite(r.worst.margin))
  return {layers:q.layers.length,points:r.count,minimumMargin:r.worst.margin}
})
exercise('map',()=>{
  const q=example('mirror')
  q.variables=[]
  q.layers=q.layers.slice(0,15)
  q.sweep.points=1109
  const settings={fromDeg:0,toDeg:89,angles:721,quantity:'R',polarization:'mean'}
  const r=angleMap(compile(q),settings)
  assert.ok(r.values.every(row=>row.length===1109 && row.every(x=>x>=0 && x<=1)))
  q.sweep.points++
  assert.throws(()=>angleMap(compile(q),settings),/Reduce/)
  return {films:q.layers.length,angles:r.values.length,wavelengths:r.wavelengthsNm.length,cells:r.values.length*r.wavelengthsNm.length}
})
exercise('process',()=>{
  const r=tolerances(compile(example('sensor')),{trials:100000,commonFraction:.02,independentFraction:.04,seed:587})
  assert.equal(r.rows.length,100000)
  assert.equal(r.passed+r.failureLocations.reduce((s,f)=>s+f.count,0),r.rows.length)
  return {trials:r.rows.length,passed:r.passed}
})
exercise('fit',()=>{
  const q=example('oxide'),known=compile(changeThickness(q,[103.4]))
  const data=uniform(400,900,12000).map(wavelengthNm=>({
    wavelengthNm,angleDeg:51,role:'fit',channel:'R',sigma:.005,value:point(known,wavelengthNm,51).mean.R
  }))
  const r=fitThickness(compile(q),data,{starts:1,iterations:30})
  const error=Math.abs(r.solution.valuesNm[0]-103.4)
  assert.ok(r.fullRank && error<1e-6)
  return {observations:r.train.count,thicknessErrorNm:error}
})
for (const substrate of ['silica','glass']) exercise('variables-'+substrate,()=>{
  const q=example('mirror')
  q.substrate=substrate
  q.layers=Array.from({length:16},(_,i)=>film(i%2?'silica':'tantala',110+8*i))
  q.variables=q.layers.map((l,i)=>variable([i+1],l.thicknessNm-5,l.thicknessNm+5))
  const model=compile(q)
  const data=uniform(420,1300,128).flatMap(wavelengthNm=>{
    const r=point(model,wavelengthNm,53)
    return ['psiDeg','deltaDeg'].map(channel=>({angleDeg:53,wavelengthNm,role:'fit',channel,value:r[channel],sigma:.1}))
  })
  const start=compile(changeThickness(q,q.layers.map(l=>l.thicknessNm+.02)))
  const r=fitThickness(start,data,{starts:1,iterations:30})
  const error=Math.max(...r.solution.valuesNm.map((x,i)=>Math.abs(x-q.layers[i].thicknessNm)))
  if (substrate==='silica') {
    assert.equal(r.information.rank,15)
    assert.equal(r.information.standardErrorsNm,null)
  } else assert.ok(r.fullRank && error<1e-6)
  return {variables:q.variables.length,rank:r.information.rank,maxThicknessErrorNm:r.fullRank?error:null}
})
output.peakRssMiB=+(process.resourceUsage().maxRSS/1024).toFixed(1)
const text=JSON.stringify(output,null,2)+'\n'
if (process.argv[2]) writeFileSync(process.argv[2],text)
console.log(text)
