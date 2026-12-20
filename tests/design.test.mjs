import test from 'node:test'
import assert from 'node:assert/strict'
import { example,band } from '../src/examples.mjs'
import { compile,settings,thicknessVector } from '../src/project.mjs'
import { information,minimize } from '../src/solver.mjs'
import { finish,gaussian } from '../src/numeric.mjs'
import { evaluateDesign,targets,linearizeGoals,audit,driftObjective,optimize,tolerances,wilson,designSteps } from '../src/design.mjs'

const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b)
const model=id=>compile(example(id))
const search={starts:5,iterations:50,reserve:.001}
const config={commonFraction:.004,independentFraction:.012,trials:80,seed:15}
test('damped steps remain feasible and every accepted step improves the objective',()=>{
  const fun=([x,y])=>[{residual:x-2,jacobian:[1,0]},{residual:2*y-14,jacobian:[0,2]}]
  const s=finish(minimize(fun,[{minNm:0,maxNm:3},{minNm:1,maxNm:5}],[1,2]))
  near(s.valuesNm[0],2,1e-7)
  near(s.valuesNm[1],5)
  assert.deepEqual(s.hitBound,[false,true])
  for (const r of s.runs) assert.ok(r.history.every((v,i,a)=>!i||v<a[i-1]))
})
test('Jacobi information returns the inverse Gram matrix and its standard errors',()=>{
  const result=information([[1,2],[0,1],[2,0]].map(jacobian=>({jacobian,residual:0})),2)
  assert.equal(result.rank,2)
  near(result.condition,Math.sqrt(7/3))
  near(result.covariance[0][0],5/21)
  near(result.covariance[0][1],-2/21)
  near(result.standardErrorsNm[1],Math.sqrt(5/21))
})
test('zero and dependent Jacobian columns suppress uncertainty estimates',()=>{
  for (const magnitude of [0,1,1e-10,1e10]) {
    const s=information([1,2,6].map(x=>({residual:0,jacobian:[x*magnitude,2*x*magnitude]})),2)
    assert.equal(s.rank,magnitude?1:0)
    assert.equal(s.covariance,null)
    assert.equal(s.condition,null)
  }
})
test('goal weights are independent of sampling density',()=>{
  const project=example('arc')
  project.goals=[band('R','min',1,500,600,0,'s',3,1),band('T','min',1,500,600,0,'p',51,2)]
  const samples=targets(compile(project))
  for (const i of [0,1]) near(samples.filter(s=>s.index===i).reduce((s,r)=>s+r.factor**2,0),(i+1)/3)
})
test('one-sided requirements are inactive inside their margin',()=>{
  const m=model('sensor')
  const row=linearizeGoals(m,targets(m),m.thicknessNm)[0]
  assert.ok(row.margin>0)
  assert.equal(row.residual,0)
  assert.deepEqual(row.jacobian,[0])
  assert.ok(linearizeGoals(m,targets(m),m.thicknessNm,true,.05)[0].residual>0)
})
test('matching goals enter the RMS without fabricating a pass decision',()=>{
  const p=example('sensor')
  p.goals[0].relation='match'
  const m=compile(p),r=evaluateDesign(m)
  assert.equal(r.pass,null)
  assert.equal(audit(m).count,1)
  near(r.rms,Math.abs(r.rows[0].value-.05))
  assert.throws(()=>tolerances(m,config),/minimum or maximum/)
})
test('linked-layer derivatives include each film and shared process scaling',()=>{
  const p=example('mirror')
  p.goals=[band('R','match',.55,870,900,45,'p',4)]
  const m=compile(p),x=settings(p),s=targets(m)
  const evaluate=y=>driftObjective(m,s,thicknessVector(p,y),[0,-.03,.03],.002)
  const rows=evaluate(x)
  for (const j of [0,1]) {
    const displaced=t=>evaluate(x.map((v,i)=>i===j?v+t:v))
    const a=displaced(-1e-5),b=displaced(1e-5)
    rows.forEach((r,i)=>near(r.jacobian[j],(b[i].residual-a[i].residual)/2e-5,5e-9))
  }
})
test('coarse spectral success can fail on the interior of the very same bands',()=>{
  const r=optimize(model('edge'),search)
  assert.equal(r.after.pass,true)
  assert.equal(r.dense.pass,false)
  assert.equal(r.dense.count,418)
  near(r.dense.worst.margin,-.00031503,1e-5)
})
test('adaptive exchange keeps the original contract and passes an independent 32× grid',()=>{
  const m=model('edge'),saved=structuredClone(m.project)
  const gen=designSteps(m,{...search,refinements:4})
  let previous=0,step=gen.next()
  while (!step.done) {
    assert.ok(step.value>=previous && step.value<=1)
    previous=step.value
    step=gen.next()
  }
  const r=step.value
  assert.deepEqual(m.project,saved)
  assert.deepEqual(r.project.goals,saved.goals)
  assert.ok(r.rounds.length>=2)
  const initial=r.rounds[0]
  assert.ok(initial.added.length)
  assert.equal(r.rounds[1].samples,initial.samples+initial.added.length)
  assert.equal(r.evaluations,r.rounds.reduce((n,row)=>n+row.evaluations,0))
  const after=compile(r.project)
  const fine=audit(after,after.thicknessNm,32)
  assert.equal(fine.count,1666)
  assert.equal(fine.pass,true)
  assert.ok(fine.worst.margin>.0007)
})
test('drift enforcement includes positive and negative deposition error',()=>{
  const r=optimize(model('edge'),{...search,refinements:4,driftFraction:.01})
  assert.deepEqual(r.scenarios.map(s=>s.offset),[0,-.01,.01])
  const m=compile(r.project)
  for (const s of r.scenarios) {
    assert.equal(s.pass,true)
    const d=m.thicknessNm.map(x=>x*(1+s.offset))
    assert.equal(audit(m,d,32).pass,true)
  }
})
test('a passing nominal stack does not mask an unachieved process limit',()=>{
  const r=optimize(model('mirror'),{...search,refinements:2,driftFraction:.01})
  assert.ok(r.dense.pass)
  assert.equal(r.rounds.at(-1).pass,false)
  assert.ok(r.scenarios.some(s=>s.worst.margin<0))
})
test('a single wavelength target and a deliberately unattainable band remain diagnostic',()=>{
  const r=optimize(model('cavity'),{starts:1,iterations:8})
  assert.ok(!r.dense.pass && r.dense.worst.margin<0)
  assert.equal(optimize(model('sensor')).dense.count,1)
})
test('invalid effort, reserve and drift fail explicitly',()=>{
  for (const options of [{iterations:0},{starts:33},{reserve:1},{driftFraction:-.001},{refinements:3.1},{mystery:2}])
    assert.throws(()=>optimize(model('arc'),options))
  assert.throws(()=>audit(model('sensor'),[48],1))
  assert.throws(()=>optimize(model('oxide')),/target/)
  const p=example('edge')
  p.goals[0].points=2001
  assert.throws(()=>optimize(compile(p),{starts:32,iterations:200}),/work limit/)
})
test('zero spread reproduces exactly the same nominal margins',()=>{
  for (const id of ['arc','sensor']) {
    const m=model(id),r=tolerances(m,{...config,commonFraction:0,independentFraction:0})
    const nominal=evaluateDesign(m)
    assert.equal(r.fraction,Number(nominal.pass))
    assert.ok(r.rows.every(x=>x.margin===nominal.worst.margin))
    assert.deepEqual(r.worst.thicknessNm,m.thicknessNm)
  }
})
test('every process trial retains one draw over all goal angles and wavelengths',()=>{
  const m=model('mirror'),r=tolerances(m,config)
  const random=gaussian(config.seed)
  const a=Math.sqrt(Math.log1p(config.commonFraction**2)),b=Math.sqrt(Math.log1p(config.independentFraction**2))
  for (const row of r.rows) {
    const common=a*random()-(a*a+b*b)/2
    const d=m.thicknessNm.map(x=>x*Math.exp(common+b*random()))
    const g=evaluateDesign(m,d)
    near(g.worst.margin,row.margin)
    assert.equal(g.worst.wavelengthNm,row.wavelengthNm)
    if (row.trial===r.worst.trial) assert.deepEqual(d,r.worst.thicknessNm)
  }
  assert.equal(r.failureLocations.reduce((s,x)=>s+x.count,0),config.trials-r.passed)
  assert.deepEqual(tolerances(m,config),r)
  assert.notDeepEqual(tolerances(m,{...config,seed:45}).rows,r.rows)
})
test('Wilson score interval remains finite at both pass fraction endpoints',()=>{
  assert.equal(wilson(0,0),null)
  near(wilson(0,10)[1],.2775327998628892)
  near(wilson(10,10)[0],1-.2775327998628892)
  near(wilson(5,10)[0]+wilson(5,10)[1],1)
})
test('a bad design hidden between coarse samples is counted on every identical draw',()=>{
  const r=optimize(model('edge'),search)
  const m=compile(r.project)
  const report=tolerances(m,{...config,commonFraction:0,independentFraction:0,trials:32,subdivisions:8})
  assert.equal(report.passed,0)
  assert.equal(report.coarsePassed,32)
  assert.equal(report.missedFailures,32)
  assert.equal(report.samples,418)
  assert.equal(report.coarseSamples,54)
  for (const row of report.rows) {
    near(row.margin,r.dense.worst.margin)
    near(row.coarseMargin,r.after.worst.margin)
  }
})
test('refined trials retain all original wavelengths including disjoint singleton targets',()=>{
  const p=example('arc')
  p.goals.unshift(band('R','max',.1,631,631,12,'s',1))
  const m=compile(p)
  const a=tolerances(m,config),b=tolerances(m,{...config,subdivisions:3})
  assert.equal(b.coarsePassed,a.passed)
  assert.equal(b.samples,364)
  assert.deepEqual(b.rows.map(x=>x.coarseMargin),a.rows.map(x=>x.margin))
  assert.ok(b.rows.every(x=>x.margin<=x.coarseMargin))
})
test('invalid trial settings do not produce clipped physical samples',()=>{
  for (const edit of [{seed:-1},{seed:3.5},{trials:31},{independentFraction:-1},{commonFraction:.3}])
    assert.throws(()=>tolerances(model('arc'),{...config,...edit}))
})
