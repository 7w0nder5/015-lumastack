import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile,settings,thicknessVector,changeThickness } from '../src/project.mjs'
import { allLayersEdge,example,band } from '../src/examples.mjs'
import { targets,driftObjective,optimize,audit } from '../src/design.mjs'

const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b)
const fixture=name=>JSON.parse(readFileSync(new URL('../examples/'+name+'.json',import.meta.url),'utf8'))
const m=compile(example('edge'))

test('per-target options validate length, feasibility, matches and exclusivity',()=>{
  for (const goalReserves of [[],null,.1,[.1],[.1,.01,.01],[.1,'0.01'],[.1,-.01],[.1,.04],[.21,.01],[NaN,.01]]) {
    assert.throws(()=>optimize(m,{goalReserves}))
  }
  assert.throws(()=>optimize(m,{reserve:0,goalReserves:[0,0]}),/either/)
  const p=example('sensor')
  p.goals[0].relation='match'
  assert.throws(()=>optimize(compile(p),{goalReserves:[.001]}),/zero reserve/)
  const r=optimize(compile(p),{starts:1,iterations:1,goalReserves:[0]})
  assert.equal(r.dense.pass,null)
  assert.equal(r.reserve,null)
  assert.deepEqual(r.goalReserves,[0])
})
test('uniform and per-target reserves agree under drift and wavelength exchange',()=>{
  const options={starts:1,iterations:8,refinements:2,driftFraction:.01}
  const a=optimize(m,{...options,reserve:.001}),b=optimize(m,{...options,goalReserves:[.001,.001]})
  assert.deepEqual(a.rounds,b.rounds)
  assert.deepEqual(a.scenarios,b.scenarios)
  assert.deepEqual(a.project,b.project)
})
test('separate reserves enter the correct one-sided residuals and Jacobians',()=>{
  const p=example('arc')
  p.goals=[band('T','min',.98,520,550,15,'p',3),band('T','max',.04,650,660,25,'s',2),
    band('R','match',.1,450,460,0,'s',2)]
  const reserves=[.015,.02,0]
  const guarded=structuredClone(p)
  guarded.goals[0].target+=reserves[0]
  guarded.goals[1].target-=reserves[1]
  const first=compile(p),second=compile(guarded),values=settings(p)
  const linear=(model,x,b)=>driftObjective(model,targets(model),thicknessVector(p,x),[0,-.01,.01],b)
  const rows=linear(first,values,reserves),reference=linear(second,values,0)
  for (let i=0;i<rows.length;i++) {
    near(rows[i].residual,reference[i].residual)
    assert.deepEqual(rows[i].jacobian,reference[i].jacobian)
  }
  for (let j=0;j<values.length;j++) {
    const shift=t=>linear(first,values.map((v,k)=>j===k?v+t:v),reserves)
    const a=shift(-1e-5),b=shift(1e-5)
    rows.forEach((r,i)=>near(r.jacobian[j],(b[i].residual-a[i].residual)/2e-5,2e-9))
  }
})
test('the twelve-variable experiment keeps the physical stack and original acceptance limits',()=>{
  const p=allLayersEdge()
  assert.deepEqual(p.layers,m.project.layers)
  assert.deepEqual(p.goals,m.project.goals)
  assert.deepEqual(p.variables.map(v=>v.layers[0]),Array.from({length:12},(_,i)=>i+1))
  assert.deepEqual(p.variables,fixture('edge-all').variables)
  const result=optimize(compile(p),fixture('guardbands'))
  assert.deepEqual(result.project.goals,p.goals)
  assert.deepEqual(result.goalReserves,[.1,.01])
  assert.ok(result.rounds[0].added.length)
  assert.ok(result.scenarios.every(s=>s.pass))
  assert.ok(result.scenarios[1].goals[1].worst.margin<result.goalReserves[1])
  const updated=compile(result.project)
  const dense=audit(updated,updated.thicknessNm,32)
  assert.ok(dense.goals[0].min>.899 && dense.goals[1].max<.021)
  const frozen=fixture('edge-guarded')
  settings(frozen).forEach((x,i)=>near(x,result.solution.valuesNm[i],1e-5))
  assert.deepEqual(changeThickness(p,settings(frozen)).layers,frozen.layers)
})
