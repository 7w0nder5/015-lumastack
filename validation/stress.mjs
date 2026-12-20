// Independent recursive Fresnel check and randomized invariants.
// One deterministic stream per batch allows a failure to be replayed directly.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import { ray } from '../src/optics.mjs'
import { guard, integer, rad, pi, stream, times, minus, plus, norm, ratio, root, scale } from '../src/numeric.mjs'

const [mode='--batches',value='4',folder,first='0']=process.argv.slice(2)
const start=Number(first),limit=Number(value)
integer(start,0,1e8,'First batch')
integer(limit,1,1e8,'Duration or batches')
guard(['--seconds','--batches'].includes(mode),'Use --batches N or --seconds N [existing output directory] [first batch]')
const clock=()=>performance.now()/1000
const digest=file=>createHash('sha256').update(readFileSync(new URL(file,import.meta.url))).digest('hex')
const run={node:process.version,startUtc:new Date().toISOString(),firstBatch:start,
  source:{optics:digest('../src/optics.mjs'),numeric:digest('../src/numeric.mjs'),stress:digest('./stress.mjs')},
  batches:0,stacks:0,polarizedComparisons:0,layerChecks:0,thicknessPerturbations:0,opaque:0,
  peaks:{},peakRssMiB:0}
const begin=clock(), timed=mode==='--seconds'
let nextLog=60
const output=()=>({...run,seconds:+(clock()-begin).toFixed(3)})
function compare(key,error,tolerance) {
  const absolute=Math.abs(error)
  if (!Number.isFinite(error) || absolute>tolerance) throw new Error(JSON.stringify({key,error,tolerance,batch:start+run.batches}))
  run.peaks[key]=Math.max(run.peaks[key]??0,absolute)
}

// Effective tangential Fresnel reflection built from round trips.
// This path uses no characteristic matrices or field normalizers.
function airy(n,d,wl,deg,p) {
  const wave=n[0][0]*Math.sin(deg*rad)
  const q=n.map(z=>minus(times(z,z),[wave*wave,0])).map(root)
  const admittance=q.map((k,i)=>p==='s'?k:ratio(times(n[i],n[i]),k))
  let r=[0,0]
  for (let j=n.length-2;j>=0;j--) {
    const k=q[j+1], length=4*pi*(d[j]??0)/wl
    const roundTrip=scale([Math.cos(length*k[0]),Math.sin(length*k[0])],Math.exp(-length*k[1]))
    const echo=times(r,roundTrip)
    const local=ratio(minus(admittance[j],admittance[j+1]),plus(admittance[j],admittance[j+1]))
    r=ratio(plus(local,echo),plus([1,0],times(local,echo)))
  }
  return p==='p'?scale(r,-1):r
}

function batch(index) {
  const u=stream((15001+index)>>>0),pick=n=>Math.floor(n*u())
  for (let i=0;i<32;i++) {
    const count=1+pick(15), wavelength=380+1300*u(), degrees=77*u()
    const transparent=i%4===0
    const d=Array.from({length:count},()=>10+420*u())
    const n=[[1,0],...d.map(()=>[1.12+2.3*u(),transparent||u()<.45?0:u()*.27]),[1.12+u(),0]]
    if (i%8===1) n[1+pick(count)]=[.1+u(),1+5*u()]
    const reverse=Math.asin(Math.sin(degrees*rad)/n.at(-1)[0])/rad
    const j=pick(count),z=d[j]*u()
    const ds=d.slice(),ns=n.slice()
    ds.splice(j,1,z,d[j]-z)
    ns.splice(j+1,0,n[j+1])
    for (const pol of ['s','p']) {
      const s=ray(n,d,wavelength,degrees,pol,{gradient:true,fields:true})
      const other=airy(n,d,wavelength,degrees,pol)
      compare('reflection',Math.sqrt(norm(minus(s.r,other))),1e-8)
      compare('partition',s.R+s.T+s.layers.reduce((a,b)=>a+b,0)-1,1e-8)
      if (transparent) compare('lossless',s.R+s.T-1,1e-8)
      const back=ray([...n].reverse(),[...d].reverse(),wavelength,reverse,pol)
      compare('reciprocity',s.T-back.T,1e-8)
      const split=ray(ns,ds,wavelength,degrees,pol)
      compare('split',Math.sqrt(norm(minus(split.r,s.r))),1e-8)
      for (let k=0;k<count;k++) {
        const a=s.at(k,0),b=s.at(k,d[k])
        compare('flux',a.flux-b.flux-s.layers[k],1e-8)
        if (k+1<count) {
          const c=s.at(k+1,0)
          compare('continuity',Math.sqrt(norm(minus(b.E,c.E))+norm(minus(b.H,c.H))),1e-7)
        }
        run.layerChecks++
      }
      // Relative error with a floor for near-zero derivatives, units per nm.
      const h=.0002
      const perturb=x=>ray(n,d.map((v,k)=>j===k?v+x:v),wavelength,degrees,pol)
      const a=perturb(h),b=perturb(-h)
      for (const key of ['r','t']) for (let k=0;k<2;k++) {
        const finite=(a[key][k]-b[key][k])/(2*h), predicted=s.gradient[j][key][k]
        compare('scaledDerivative', (finite-predicted)/(1+Math.abs(predicted)),3e-6)
      }
      run.thicknessPerturbations+=2
      run.polarizedComparisons++
    }
    run.stacks++
  }
  for (const pol of ['s','p']) {
    const n=[[1,0],[.02+u(),1+u()*6],[1.52,0]]
    const a=ray(n,[1e7],550,55,pol,{fields:true,gradient:true})
    const front=ray(n.slice(0,2),[],550,55,pol)
    compare('opaque',Math.sqrt(norm(minus(a.r,front.r))),1e-8)
    compare('opaqueFlux',a.at(0,0).flux-a.A,1e-8)
    compare('opaqueT',a.T,1e-200)
    run.opaque++
  }
  run.batches++
  run.peakRssMiB=Math.max(run.peakRssMiB,Math.round(process.memoryUsage.rss()/10485.76)/100)
}
try {
  do {
    const chunk=clock()
    do { batch(start+run.batches) }
    while (timed && clock()-chunk<.08 && clock()-begin<limit)
    if (timed && clock()-begin<limit) await pause(60)
    if (timed && clock()-begin>=nextLog) {
      const snapshot=output()
      if (folder) appendFileSync(folder+'/progress.jsonl',JSON.stringify(snapshot)+'\n')
      if (nextLog%900===0) console.error(snapshot.seconds+' s · '+run.stacks+' stacks')
      nextLog+=60
    }
  } while (timed?clock()-begin<limit:run.batches<limit)
} catch (error) {
  if (folder) writeFileSync(folder+'/failure.json',JSON.stringify({...output(),reason:error.message},null,2)+'\n')
  throw error
}
const result=JSON.stringify({...output(),endUtc:new Date().toISOString()},null,2)+'\n'
if (folder) writeFileSync(folder+'/stress.json',result,{flag:'wx'})
console.log(result)
