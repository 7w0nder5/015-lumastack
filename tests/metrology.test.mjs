import test from 'node:test'
import assert from 'node:assert/strict'
import { example,film,variable } from '../src/examples.mjs'
import { compile,point,changeThickness,settings } from '../src/project.mjs'
import { finish,wrap } from '../src/numeric.mjs'
import { measuredExample,oxideReference,readVase,biasExample } from '../src/measurement.mjs'
import { variant,compareFits } from '../src/comparison.mjs'
import { fitModel,fitThickness,scanSteps,parseMeasurements,measurementsCsv,observable } from '../src/fit.mjs'
import { calibrate,countExample,countHeader } from '../src/calibration.mjs'

const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b)
const options={starts:3,iterations:30}
const observation=(channel='R',value=.25)=>({wavelengthNm:600,angleDeg:60,channel,value,sigma:.1,role:'fit'})
const sample=measuredExample(),oxide=compile(sample.project)
test('a material mismatch can shift thickness while both held-out errors look similar',()=>{
  const {project,data,change,truthNm}=biasExample()
  const r=compareFits(compile(project),data,change,options)
  near(r.original.solution.valuesNm[0],2.0314442,2e-6)
  near(r.alternative.solution.valuesNm[0],truthNm,.01)
  near(r.shiftsNm[0],-.0380958,2e-6)
  near(r.original.check.standardizedRms,r.alternative.check.standardizedRms,.005)
  assert.equal(r.original.project.layers[0].material,'silica')
  assert.equal(r.alternative.project.layers[0].material,'silicaFilm')
})
test('angle comparison preserves the signals and the holdout split, excluding invalid angles',()=>{
  const {project,data}=biasExample()
  const variantData=variant(project,data,{kind:'angle',offsetDeg:.05}).data
  assert.deepEqual(variantData,data.map(r=>({...r,angleDeg:r.angleDeg+.05})))
  assert.throws(()=>compareFits(compile(project),[{...observation(),angleDeg:0}],{kind:'angle',offsetDeg:-.05}))
  assert.throws(()=>variant(project,data,{kind:'angle',offsetDeg:0}))
  assert.throws(()=>variant(project,data,{kind:'film',layer:1,material:'silica'}))
  assert.throws(()=>variant(project,data,{kind:'substrate',material:'silicon'}))
  assert.throws(()=>variant(project,data,{kind:'film',layer:1,material:'silicaFilm',offsetDeg:.1}))
})
test('a nonidentifiable alternative does not yield a misleading thickness difference',()=>{
  const p=example('arc')
  const measured=sample.data.filter(x=>x.wavelengthNm<780)
  const r=compareFits(compile(p),measured,{kind:'film',layer:1,material:p.layers[1].material},{starts:1,iterations:4})
  assert.equal(r.alternative.fullRank,false)
  assert.equal(r.shiftsNm,null)
})
test('simulated spectroscopic measurements recover the known oxide thickness',()=>{
  const r=fitThickness(oxide,sample.data,options)
  near(r.solution.valuesNm[0],sample.truthNm,.01)
  assert.equal(r.fullRank,true)
  assert.equal(r.train.count,204)
  assert.equal(r.check.count,102)
  assert.ok(r.reducedChiSquared>.8 && r.reducedChiSquared<1.1)
  assert.ok(r.information.standardErrorsNm[0]<.004)
  assert.ok(r.initialRms>100*r.train.standardizedRms)
  assert.equal(r.project.layers[0].thicknessNm,r.solution.valuesNm[0])
  assert.deepEqual(r.initialNm,[85])
  assert.equal(measurementsCsv(r.rows,true).trim().split('\n').length,307)
})
test('changing every held-out value changes no train result',()=>{
  const train=sample.data.filter(x=>x.role==='fit')
  const altered=sample.data.map(x=>x.role==='check'?{...x,value:0}:x)
  const a=fitThickness(oxide,train,options)
  const b=fitThickness(oxide,altered,options)
  assert.deepEqual(a.solution,b.solution)
  assert.deepEqual(a.information,b.information)
  assert.equal(a.check,null)
  assert.ok(b.check.standardizedRms>100)
  assert.deepEqual(finish(scanSteps(oxide,train,7)),finish(scanSteps(oxide,altered,7)))
})
test('the check-only groups are predicted once and do not consume a training budget',()=>{
  const p=example('mirror')
  p.variables=p.variables.slice(0,1)
  const model=compile(p)
  const data=Array.from({length:12000},(_,i)=>({...observation(),angleDeg:i/200,role:i?'check':'fit'}))
  const {fitGroupCount,groupCount}=fitModel(model,data)
  assert.equal(fitGroupCount,1)
  assert.equal(groupCount,12000)
  const result=fitThickness(model,data)
  assert.equal(result.check.count,11999)
  assert.deepEqual(result.solution,fitThickness(model,data.slice(0,1)).solution)
})
test('relative weights preserve objective diagnostics and suppress absolute error estimates',()=>{
  const r=fitThickness(oxide,sample.data,{...options,weightMode:'relative'})
  assert.equal(r.weightMode,'relative')
  assert.equal(r.reducedChiSquared,null)
  assert.equal(r.information.standardErrorsNm,null)
  assert.equal(r.information.covariance,null)
  near(r.weightedSumPerDof,r.solution.sumSquares/(r.train.count-1))
  assert.throws(()=>fitThickness(oxide,sample.data,{weightMode:'sigma'}))
})
test('two adjacent films of the same material have only one identifiable thickness',()=>{
  const p=example('oxide')
  p.layers=[film('silica',40),film('silica',60)]
  p.variables=[variable([1],1,200),variable([2],1,200)]
  const result=fitThickness(compile(p),sample.data,{starts:6})
  assert.equal(result.information.rank,1)
  assert.equal(result.fullRank,false)
  assert.equal(result.information.standardErrorsNm,null)
  assert.equal(result.reducedChiSquared,null)
  near(result.solution.valuesNm.reduce((s,x)=>s+x),sample.truthNm,.01)
  assert.ok(result.nearbySolutions>0)
})
test('bound-constrained retrieval does not report a symmetric standard error',()=>{
  const p=example('oxide')
  p.variables=[variable([1],80,93)]
  const result=fitThickness(compile(p),sample.data,options)
  near(result.solution.valuesNm[0],93)
  assert.deepEqual(result.solution.hitBound,[true])
  assert.equal(result.information.standardErrorsNm,null)
  assert.equal(result.reducedChiSquared,null)
})
test('all measurement Jacobians agree with central differences on linked layers',()=>{
  const p=example('mirror')
  const data=['R','T','Rs','Rp','Ts','Tp','psiDeg','deltaDeg'].map(c=>observation(c))
  const {evaluate}=fitModel(compile(p),data)
  const initial=settings(p)
  const nominal=evaluate(initial)
  for (let j=0;j<initial.length;j++) {
    const diff=dx=>evaluate(initial.map((v,i)=>i===j?v+dx:v),false,false)
    const a=diff(-1e-5),b=diff(1e-5)
    nominal.forEach((row,i)=>near(row.jacobian[j],(b[i].residual-a[i].residual)/2e-5,3e-6))
  }
})
test('multilayer reflectance and transmittance data jointly recover two film thicknesses',()=>{
  const p=example('arc')
  const known=compile(changeThickness(p,[108,59]))
  const data=[]
  for (const angleDeg of [5,45]) for (const wavelengthNm of [425,500,622,750,810]) {
    const r=point(known,wavelengthNm,angleDeg)
    for (const channel of ['Rs','Tp']) data.push({...observation(channel,observable(r,channel)),wavelengthNm,angleDeg})
  }
  const result=fitThickness(compile(p),data,options)
  near(result.solution.valuesNm[0],108,1e-6)
  near(result.solution.valuesNm[1],59,1e-6)
  assert.equal(result.information.rank,2)
})
test('Delta residuals cross a full rotation along the shortest arc',()=>{
  const value=point(oxide,600,60).deltaDeg
  const data=[observation('deltaDeg',value-360+.002)]
  const trial=fitModel(oxide,data).evaluate([85],true,false)[0]
  near(trial.error,-.002)
  near(trial.standardized,-.02)
  near(wrap(359.999-(-.002)),.001)
  assert.throws(()=>observable({deltaDeg:null},'deltaDeg'),/undefined/)
})
test('one-dimensional scan covers both exact endpoints',()=>{
  const result=finish(scanSteps(oxide,sample.data,31))
  assert.equal(result.length,31)
  near(result[0].thicknessNm,.1)
  near(result.at(-1).thicknessNm,340)
  assert.ok(result.every(row=>Number.isFinite(row.sumSquares)))
  assert.throws(()=>finish(scanSteps(compile(example('arc')),sample.data,5)),/one free/)
})
test('measurement CSV validates exact names, role assignment and uniqueness',()=>{
  const data=measurementsCsv(sample.data)
  assert.deepEqual(parseMeasurements('\ufeff'+data.replaceAll('\n','\r\n')),sample.data)
  assert.throws(()=>parseMeasurements(data.replace('angleDeg','angle')))
  assert.throws(()=>measurementsCsv([observation(),{...observation(),role:'check'}]),/Duplicate/)
  for (const row of [{channel:'r'},{sigma:0},{role:'test'},{angleDeg:90},{value:1.01},{unknown:1}])
    assert.throws(()=>measurementsCsv([{...observation(),...row}]))
  assert.throws(()=>fitModel(oxide,[{...observation(),role:'check'}]),/Not enough/)
})
const exported=['fixture','VASEmethod[fixture]','Angstroms','E\t6328\t50\t10\t185\t.03\t.04',
  'E\t6328\t70\t8\t171\t.01\t.06','E\t3050\t55\t3\t141\t.02\t.12','uR\t6328\t50\t.2\t.01'].join('\n')
const vase={fromNm:400,toNm:900,checkDeg:70,deltaSign:-1}
test('RC2 conversion preserves the documented Angstrom scale, channel errors, split and chosen sign',()=>{
  const {data,skipped}=readVase(exported,vase)
  assert.equal(data.length,4)
  assert.equal(skipped,2)
  near(data[0].wavelengthNm,632.8)
  near(data[1].value,-185)
  near(data[3].sigma,.06)
  assert.equal(data[2].role,'check')
  assert.equal(readVase(exported,{...vase,deltaSign:1}).data[1].value,185)
  assert.equal(compile(oxideReference()).thicknessNm[0],4)
})
test('RC2 adapter fails on undocumented record layouts and missing holdouts',()=>{
  for (const text of [exported.replace('Angstroms','nm'),exported.replace('uR','unknown'),exported.replace('70','60')])
    assert.throws(()=>readVase(text,vase))
  assert.throws(()=>readVase(exported,{...vase,deltaSign:0}))
})
const counts=row=>countHeader+'\n'+row.join(',')+'\n'
const entry=[600,0,'R',4000,1000,10000,.9,10,12,20,.002,65535,'fit']
test('intensity reference calibration propagates one shared dark count',()=>{
  const r=calibrate(counts(entry))
  near(r.data[0].value,.3)
  const q=r.records[0].components
  near(q.sample,.001)
  near(q.dark,-.0008)
  near(q.reference,-.002/3)
  near(q.standard,.002/3)
  near(r.data[0].sigma,Math.hypot(.001,.0008,.002/3,.002/3))
})
test('a sample equal to the reference exactly cancels the dark sensitivity',()=>{
  const row=entry.slice()
  row[3]=row[5]
  const r=calibrate(counts(row))
  near(r.data[0].value,.9)
  near(r.records[0].components.dark,0)
})
test('a sample above the reference is valid if the standard fraction permits it',()=>{
  const row=entry.slice()
  row[3]=10500
  const r=calibrate(counts(row))
  near(r.data[0].value,.95)
})
test('bad readings are listed separately, never clipped or silently passed to the fit',()=>{
  const r=calibrate(countExample())
  assert.equal(r.accepted,149)
  assert.equal(r.rejected,4)
  assert.deepEqual(r.issues.map(x=>x.reason),['saturation','snr','range','reference'])
  const fit=fitThickness(oxide,r.data)
  near(fit.solution.valuesNm[0],103.4,.025)
  assert.equal(fit.train.count,99)
  assert.equal(fit.check.count,50)
  assert.equal(calibrate(countExample(),20000).accepted,0)
})
test('count importer rejects ambiguous units, unusable errors and duplicate readings',()=>{
  for (const [i,v] of [[2,'psiDeg'],[3,-1],[6,100],[9,0],[10,-1],[12,'training']]) {
    const row=entry.slice()
    row[i]=v
    assert.throws(()=>calibrate(counts(row)))
  }
  assert.throws(()=>calibrate(counts(entry)+entry.join(',')),/Duplicate/)
  assert.throws(()=>calibrate(counts(entry),0))
  assert.throws(()=>calibrate(counts(entry).replace('standardSigma','sd')))
})
