import test from 'node:test'
import assert from 'node:assert/strict'
import { library,materials,material,opticalIndex,rangeOf,importTable } from '../src/materials.mjs'
import { parseProject,compile,format,axis,settings,point,changeThickness } from '../src/project.mjs'
import { example,presets,quarterWave,mirrors } from '../src/examples.mjs'
import { spectrum,spectrumCsv,spectralSummary,feature,nearest,profile,profileCsv,angleMap,mapCsv,windowPlate,numericCsv } from '../src/spectra.mjs'
import { decimal } from '../src/numeric.mjs'

const near=(a,b,t=1e-11)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b)
function custom(model) {
  return material(materials([{key:'added',name:'Sample',model}]),'added')
}
const idx=(key,nm=550)=>opticalIndex(material(materials(),key),nm)
test('all catalog records have explicit provenance or a constant value',()=>{
  assert.equal(library.length,18)
  assert.equal(library.filter(x=>x.source && x.refs.length).length,15)
  for (const item of library) {
    const [a,b]=rangeOf(item.model)
    for (const wl of [a,550,b]) {
      const [n,k]=idx(item.key,wl)
      assert.ok(n>0 && k>=0)
    }
  }
})
test('Sellmeier, Cauchy and tabulated material values at 550 nm',()=>{
  near(idx('silica')[0],1.4599108864687285)
  near(idx('hafnia')[0],1.875+.00628/.55**2+.00058/.55**4)
  near(idx('water')[0],1.3347,.0001)
  assert.deepEqual(idx('silicon'),[4.077,.027968])
  assert.deepEqual(idx('glass'),[1.52,0])
})
test('table import preserves n,k order and exact endpoints',()=>{
  const text='\uFEFFwavelengthNm,n,k\r\n400,2,1e-3\r\n600,3,0.003\r\n'
  const x=importTable(text,'x','Imported')
  assert.deepEqual(opticalIndex(x,400),[2,.001])
  assert.deepEqual(opticalIndex(x,500),[2.5,.002])
  assert.deepEqual(opticalIndex(x,600),[3,.003])
  assert.throws(()=>opticalIndex(x,600.0001),/600/)
})
test('material CSV and numbers reject silent coercion',()=>{
  for (const s of ['','1.2.3','3deg','0x1','Infinity','1e600','1,2']) assert.throws(()=>decimal(s))
  for (const s of ['nm,n,k\n400,1,0\n500,2,0','wavelengthNm,n,k\n400,1,0\n400,2,0',
    'wavelengthNm,n,k\n400,1,0\n500,2,-.1','wavelengthNm,n,k\n400,1\n500,2,0'])
    assert.throws(()=>importTable(s,'material','A'))
})
test('Drude and Lorentz terms use passive oscillator signs',()=>{
  const model={type:'drudeLorentz',rangeNm:[400,2000],epsilonInf:2,plasmaEv:3,dampingEv:.2,oscillators:[[.4,2,.1]]}
  const [n,k]=opticalIndex(custom(model),1239.8419843320026/2)
  near(n*n-k*k,2-9*4/(16+.16))
  near(2*n*k,9*.4/(16+.16)+8)
  assert.throws(()=>custom({...model,dampingEv:0}))
  assert.throws(()=>custom({...model,oscillators:[[1,2,-1]]}))
})
test('analytic model poles, invalid fields, reserved keys and duplicates fail',()=>{
  assert.throws(()=>custom({type:'sellmeier',rangeNm:[400,800],coefficients:[0,1,.25]}),/Pole/)
  assert.throws(()=>custom({type:'cauchy',rangeNm:[400,800],coefficients:[1,2]}))
  assert.throws(()=>custom({type:'constant',n:1,k:0,extra:0}))
  assert.throws(()=>custom({type:'Constant',n:1,k:0}))
  for (const key of ['air','Si O2','__proto__']) assert.throws(()=>materials([{key,name:'M',model:{type:'constant',n:1,k:0}}]))
  assert.throws(()=>material(materials(),'Air'))
})
test('invalid interior dispersion identifies the material and wavelength during compile',()=>{
  const p=example('window')
  p.sweep={...p.sweep,startNm:500,stopNm:1000,points:3}
  p.goals=[]
  p.materials.push({key:'bad',name:'Impossible',model:{type:'cauchy',rangeNm:[500,1000],coefficients:[5.25,-5,1]}})
  p.layers[0].material='bad'
  assert.throws(()=>compile(p),/Impossible @ 750 nm/)
  p.sweep.points=2
  compile(p)
  p.goals=[{...example('window').goals[0],startNm:500,stopNm:1000,points:3}]
  assert.throws(()=>compile(p),/Impossible @ 750 nm/)
})
test('each preset round-trips and the sweep stays inside material domains',()=>{
  for (const {id} of presets) {
    const p=example(id)
    assert.equal(p.format,format)
    assert.deepEqual(parseProject(JSON.stringify(p)),p)
    const model=compile(p),[a,b]=model.rangeNm
    assert.ok(a<=model.grid[0] && b>=model.grid.at(-1))
    assert.equal(spectrum(model).length,p.sweep.points)
  }
  assert.throws(()=>example('ARC'))
})
test('project schema rejects altered keys and unresolved film references',()=>{
  for (const mutate of [p=>{p.extra=1},p=>{p.format='other'},p=>{p.name=''},
    p=>{p.layers[0].material='bad'},p=>{p.layers[0].thicknessNm='55'},p=>{p.sweep.polarization='P'},
    p=>{p.sweep.stopNm=1500},p=>{p.sweep.points=0},p=>{p.incident='gold'},
    p=>{p.variables[1].layers=[1]},p=>{p.variables[0].layers=[0]},p=>{p.goals[0].target=2},
    p=>{p.goals[0].weight=0},p=>{p.variables[0].minNm=111}]) {
    const p=example('arc')
    mutate(p)
    assert.throws(()=>compile(p))
  }
  assert.throws(()=>parseProject('{'))
})
test('linked thickness variables remain one parameter',()=>{
  const p=example('mirror'),v=settings(p)
  const next=changeThickness(p,[130,190])
  assert.equal(v.length,2)
  next.layers.forEach((l,i)=>assert.equal(l.thicknessNm,i%2?190:130))
  assert.deepEqual(settings(p),v)
  next.layers[0].thicknessNm++
  assert.throws(()=>compile(next),/Linked/)
  assert.throws(()=>changeThickness(p,[300,190]))
})
test('quarter-wave templates enforce index order and explicit pair limits',()=>{
  const map=materials()
  const f=quarterWave(map,'silica',555)
  near(f.thicknessNm*idx('silica',555)[0],555/4)
  assert.equal(mirrors(map,'titania','silica',5,550,true).length,23)
  assert.throws(()=>mirrors(map,'silica','titania',3,500))
  assert.throws(()=>mirrors(map,'titania','silica',50,500,true))
})
test('one-point sweeps, nearest ties, and unresolved crossings are explicit',()=>{
  assert.deepEqual(axis(500,500,1),[500])
  assert.throws(()=>axis(500,500,2))
  assert.throws(()=>axis(500,600,1))
  assert.equal(nearest([420,460],440),0)
  assert.equal(nearest([420],500),0)
  assert.equal(feature([1],[.4]).width,null)
  assert.equal(feature([1,2,3],[0,0,0]).width,null)
  const p=example('arc')
  p.sweep={...p.sweep,startNm:500,stopNm:500,points:1}
  const s=spectralSummary(spectrum(compile(p)))
  assert.equal(s.R.minimum.mean,s.R.maximum.value)
})
test('half-depth crossings interpolate independently on a nonuniform grid',()=>{
  const f=feature([0,1,3],[1,0,1],'min')
  near(f.left,.5)
  near(f.right,2)
  near(f.width,1.5)
  near(f.mean,.5)
  assert.equal(feature([0,1,2],[0,1,2]).width,null)
  assert.throws(()=>feature([2,1],[0,1]))
})
test('spectrum CSV covers both polarizations, complex amplitudes and ellipsometry',()=>{
  const model=compile(example('sensor')),rows=spectrum(model)
  const lines=spectrumCsv(rows).trim().split('\n')
  assert.equal(lines.length,model.grid.length+1)
  assert.ok(lines.every(r=>r.split(',').length===20))
  assert.equal(rows[0].R,rows[0].p.R)
  assert.equal(rows[0].T,rows[0].p.T)
})
test('field samples preserve both sides of a shared interface',()=>{
  const m=compile(example('detector'))
  const r=profile(m,650,5)
  assert.equal(r.rows.length,15)
  assert.equal(r.rows[4].depthNm,r.rows[5].depthNm)
  near(r.rows[4].flux,r.rows[5].flux)
  near(r.layers.reduce((a,l)=>a+l.absorption,0),r.A)
  assert.equal(profileCsv(r).trim().split('\n').length,16)
  assert.throws(()=>profile(m,650,1))
  assert.throws(()=>profile(m,650,2002))
})
test('angle map and direct evaluation agree, excessive work fails',()=>{
  const m=compile(example('window'))
  const options={fromDeg:0,toDeg:70,angles:3,quantity:'T',polarization:'mean'}
  const map=angleMap(m,options)
  near(map.values[1][99],point(m,m.grid[99],35).mean.T)
  assert.equal(mapCsv(map).trim().split('\n').length,4)
  const p=example('window')
  p.sweep.points=2000
  assert.throws(()=>angleMap(compile(p),{...options,angles:721}),/Reduce/)
  assert.throws(()=>angleMap(m,{...options,angles:1}))
  assert.throws(()=>numericCsv([{bad:Infinity}]))
})
test('uncoated incoherent plate sums both surface returns',()=>{
  const p=example('window')
  p.layers=[];p.variables=[];p.goals=[]
  p.substrate='plate'
  p.materials=[{key:'plate',name:'Plate',model:{type:'constant',n:1.5,k:0}}]
  const m=compile(p)
  const x=windowPlate(m)[0]
  near(x.R,1/13)
  near(x.T,12/13)
  const black=windowPlate(m,1,0)[0]
  near(black.R,.04)
  near(black.plateA,.96)
  near(black.filmA,0)
})
test('coated plate conserves energy with oblique s and p and bulk loss',()=>{
  for (const polarization of ['s','p','mean']) {
    const p=example('splitter')
    p.sweep.polarization=polarization
    for (const x of windowPlate(compile(p),1.33,.84)) {
      near(x.R+x.T+x.filmA+x.plateA,1)
      assert.ok(x.plateA>0 && x.filmA>0)
    }
  }
  assert.throws(()=>windowPlate(compile(example('arc'))),/transparent/)
  assert.throws(()=>windowPlate(compile(example('sensor'))),/propagating/)
})
