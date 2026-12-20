import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { uniform,integral } from '../src/numeric.mjs'
import { example } from '../src/examples.mjs'
import { compile } from '../src/project.mjs'
import { parseSource,illuminate,detector,sensor,phaseTrace } from '../src/applications.mjs'
import { review } from '../src/design.mjs'
import { study } from '../src/study.mjs'

const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b)
const read=file=>readFileSync(new URL('../examples/'+file,import.meta.url),'utf8')
const model=compile(example('detector'))
const light=JSON.parse(read('light.json'))
test('flat, thermal and Gaussian sources each conserve specified band power',()=>{
  const grid=uniform(380,780,101)
  for (const shape of [{type:'flat'},{type:'thermal',temperatureK:3000},{type:'gaussian',centerNm:550,fwhmNm:30}]) {
    const values=illuminate(grid,{...shape,powerWm2:1000})
    near(integral(grid,values),1000)
    assert.ok(values.every(x=>Number.isFinite(x)&&x>=0))
  }
})
test('the Planck spectrum peaks in the expected wavelength bin and survives the Wien tail',()=>{
  const grid=uniform(380,780,401)
  const v=illuminate(grid,{type:'thermal',temperatureK:5778,powerWm2:1})
  assert.equal(grid[v.indexOf(Math.max(...v))],502)
  const values=illuminate([10,11,12],{type:'thermal',temperatureK:100,powerWm2:1})
  near(integral([10,11,12],values),1)
})
test('Gaussian half maximum is attained a half-width either side of the peak',()=>{
  const grid=uniform(620,680,61)
  const y=illuminate(grid,{type:'gaussian',centerNm:650,fwhmNm:20,powerWm2:20})
  near(y[20],y[40])
  near(y[30],2*y[20])
  assert.throws(()=>illuminate(grid,{type:'gaussian',centerNm:630,fwhmNm:1,powerWm2:20}),/FWHM/)
})
test('tabulated sources keep physical units, strict headers and exact grid alignment',()=>{
  const data=parseSource(read('led.csv'))
  const r=detector(model,{...light,source:{type:'table',data}})
  near(r.incidentWm2,60)
  const damaged=structuredClone(data)
  damaged[5][0]+=.0001
  assert.throws(()=>illuminate(model.grid,{type:'table',data:damaged}),/grid/)
  for (const csv of ['nm,W\n520,1\n530,1','wavelengthNm,irradianceWm2Nm\n550,1\n520,1',
    'wavelengthNm,irradianceWm2Nm\n520,0\n530,-1']) assert.throws(()=>parseSource(csv))
  assert.throws(()=>illuminate([400,410],{type:'table',data:[[400,0],[410,0]]}),/zero/)
})
test('detector photon budget agrees with independent integration using SI constants',()=>{
  const result=detector(model,light)
  near(result.currentMAcm2,18.534194646,2e-8)
  near(result.currentMAcm2*10,result.currentAm2)
  near(result.incidentWm2,result.activeWm2+result.parasiticWm2+result.transmittedWm2+result.reflectedWm2,1e-8)
  near(result.perLayerWm2[1],result.activeWm2)
  for (const r of result.rows) {
    assert.ok(r.active<=r.A+1e-11)
    near(r.responsivityAW,r.active*.85*1.602176634e-19*r.wavelengthNm*1e-9/(6.62607015e-34*299792458))
  }
})
test('collection probability changes current but does not change absorbed power',()=>{
  const off=detector(model,{...light,collection:0}),all=detector(model,{...light,collection:1})
  near(off.currentAm2,0)
  near(all.activeWm2,off.activeWm2)
  near(all.currentAm2*.85,detector(model,light).currentAm2)
  const two=detector(model,{...light,activeLayers:[2,3]})
  near(two.activeWm2,two.perLayerWm2[1]+two.perLayerWm2[2])
})
test('invalid layer numbers, duplicate layers, efficiencies and source types are rejected',()=>{
  for (const edit of [{activeLayers:[0]},{activeLayers:[]},{activeLayers:[1,1]},{activeLayers:[4]},
    {collection:1.01},{source:{type:'Lamp'}}]) assert.throws(()=>detector(model,{...light,...edit}))
})
const gold=compile(example('sensor'))
const scan={wavelengthNm:633,fromDeg:66,toDeg:79,angles:521,deltaN:.005,polarization:'p'}
test('a gold-film resonance follows the independently calculated index shift',()=>{
  const s=sensor(gold,scan)
  near(s.baseline.angleDeg,72.06606542,2e-6)
  near(s.shifted.angleDeg,72.80214681,2e-6)
  near(s.sensitivityDegPerRIU,147.2162784,.001)
  near(s.sensitivityDegPerRIU*scan.deltaN,s.shiftDeg)
  assert.equal(s.rows.length,521)
  assert.ok(s.baseline.width>0)
})
test('negative index offset reverses the shift while keeping the secant sign',()=>{
  const r=sensor(gold,{...scan,deltaN:-.005})
  assert.ok(r.shiftDeg<0 && r.sensitivityDegPerRIU>0)
})
test('a missing interior minimum never yields a synthetic sensor sensitivity',()=>{
  const r=sensor(gold,{...scan,fromDeg:46,toDeg:49})
  assert.equal(r.shiftDeg,null)
  assert.equal(r.sensitivityDegPerRIU,null)
  assert.throws(()=>sensor(gold,{...scan,deltaN:0}))
  assert.throws(()=>sensor(gold,{...scan,fromDeg:80}))
})
function phaseFixture(nm,phi) {
  const tx=[Math.cos(phi),Math.sin(phi)]
  return {wavelengthNm:nm,s:{t:tx,r:[0,0]},p:{r:tx,t:[1,0]}}
}
test('phase at a single point is port-specific and includes a wavelength in exports',()=>{
  const row=phaseFixture(900,Math.PI/4)
  assert.equal(phaseTrace([row],'s','r')[0].phaseDeg,null)
  const [p]=phaseTrace([row],'s','t')
  near(p.phaseDeg,45)
  assert.equal(p.wavelengthNm,900)
  assert.equal(p.delayFs,null)
  assert.equal(p.gddFs2,null)
  assert.throws(()=>phaseTrace([],'s','t'))
})
test('quadratic spectral phase recovers delay and dispersion on nonuniform frequency grids',()=>{
  const omega=x=>2*Math.PI*299792458e-6/x
  const xs=[797,799,800,802,803]
  const rows=xs.map(nm=>{
    const u=omega(nm)-omega(800)
    return phaseFixture(nm,Math.PI+20*u+16*u*u)
  })
  const result=phaseTrace(rows,'p','r')
  near(result[2].delayFs,20,1e-9)
  near(result[2].gddFs2,32,1e-7)
  assert.equal(result[0].delayFs,null)
  assert.equal(result.at(-1).gddFs2,null)
})
test('unresolved phase steps and neighboring reflection zeros suppress derivatives',()=>{
  const rows=[phaseFixture(500,0),phaseFixture(501,3),phaseFixture(502,0)]
  for (const port of ['r','t']) assert.equal(phaseTrace(rows,'s',port)[1].delayFs,null)
})
test('interactive study reproduces a missed constraint and its two redesigns',()=>{
  for (const id of ['search','refine','drift']) {
    const p=JSON.parse(read('edge-'+id+'.json'))
    const result=review(compile(p),{subdivisions:32,offset:0})
    assert.equal(result.count,1666)
    assert.equal(result.bands[0].missed,id==='search')
    assert.equal(result.bands.every(b=>b.pass),id!=='search')
    if (id==='search') near(result.bands[0].limiting.wavelengthNm,443.90625)
    for (const band of result.bands) assert.equal(band.rows.filter(row=>row.original).length,27)
    assert.deepEqual(p.variables.map(v=>p.layers[v.layers[0]-1].thicknessNm),study.designs[id].valuesNm)
  }
})
test('review handles matched objectives, singleton grids and out-of-range offsets',()=>{
  const project=example('sensor')
  project.goals[0].relation='match'
  const m=compile(project)
  const {bands,count}=review(m,{subdivisions:32,offset:-.01})
  assert.equal(count,1)
  assert.equal(bands[0].pass,null)
  assert.equal(bands[0].missed,false)
  assert.throws(()=>review(m,{subdivisions:32,offset:.5}))
  assert.throws(()=>review(m,{subdivisions:1,offset:0}))
})
