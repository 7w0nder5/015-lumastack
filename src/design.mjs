import { guard, between, integer, gaussian, percentile, exact, finish, uniform } from './numeric.mjs'
import { selected, settings, thicknessVector, changeThickness } from './project.mjs'
import { minimize } from './solver.mjs'

export function targets(model) {
  guard(model.targets.length>0,'Add at least one spectral target')
  const total=model.targets.reduce((s,x)=>s+x.goal.weight,0)
  const samples=[]
  model.targets.forEach(({goal,grid},index)=>{
    const factor=Math.sqrt(goal.weight/(total*grid.length))
    grid.forEach(nm=>samples.push({goal,index,nm,factor,indices:model.indices(nm)}))
  })
  return samples
}
export function linearizeGoals(model,samples,d,derivatives=true,reserve=0) {
  const vars=model.project.variables
  return samples.map(({goal,index,nm,factor,indices})=>{
    const {angleDeg,polarization,quantity,relation,target}=goal
    const r=selected(indices,d,nm,angleDeg,polarization,{gradient:derivatives})
    const value=r[quantity]
    const diff=value-target
    const margin=relation==='match'?null:relation==='min'?diff:-diff
    const extra=Array.isArray(reserve)?reserve[index]:reserve
    const active=margin===null||margin<extra
    const shift=relation==='match'?0:relation==='min'?-extra:extra
    const residual=active?(diff+shift)*factor:0
    const row={targetIndex:index+1,wavelengthNm:nm,value,margin,residual}
    if (derivatives) row.jacobian=vars.map(({layers})=>active ?
      layers.reduce((a,k)=>a+r.gradient[k-1][quantity],0)*factor : 0)
    return row
  })
}

function metrics(rows) {
  let ss=0,worst=null
  for (const row of rows) {
    ss+=row.residual**2
    if (row.margin!==null && (!worst || row.margin<worst.margin)) worst=row
  }
  return {rms:Math.sqrt(ss),pass:worst?worst.margin>=0:null,worst}
}
export function evaluateDesign(model,d=model.thicknessNm,samples=targets(model)) {
  const rows=linearizeGoals(model,samples,d,false)
  return {...metrics(rows),goals:model.targets.map(({goal},i)=>{
    const subset=rows.filter(r=>r.targetIndex===i+1)
    const values=subset.map(x=>x.value)
    return {goal,min:Math.min(...values),max:Math.max(...values),mean:values.reduce((a,b)=>a+b)/values.length,
      violations:subset.filter(x=>x.margin!==null && x.margin<0).length,worst:metrics(subset).worst}
  }),rows}
}
export function budget(model,samples,repeats,limit=4e7) {
  guard(samples*repeats*Math.max(model.thicknessNm.length,1)<=limit,
    'Reduce samples, iterations or layer count (work limit '+limit+')')
}
function denseModel(model,subdivisions) {
  integer(subdivisions,2,32,'Interval subdivisions')
  const detailed=model.targets.map(({goal,grid})=>{
    const refined=uniform(grid[0],grid.at(-1),1+(grid.length-1)*subdivisions)
    grid.forEach((x,i)=>{refined[i*subdivisions]=x})
    guard(refined.every((x,i)=>!i||x>refined[i-1]),'Refined grid requires distinct wavelengths')
    return {goal,grid:refined}
  })
  const count=detailed.reduce((a,b)=>a+b.grid.length,0)
  budget(model,count,1,8e6)
  return {model:{...model,targets:detailed},count,subdivisions}
}
export function audit(model,d=model.thicknessNm,subdivisions=8) {
  const dense=denseModel(model,subdivisions)
  const {rows,...report}=evaluateDesign(dense.model,d)
  return {...report,count:dense.count,subdivisions}
}

// Keep original grid membership on every record. A matched target has no
// compliance threshold and is ranked by absolute deviation instead.
export function *reviewSteps(model,config) {
  exact(config,['subdivisions','offset'],'Review settings')
  const {subdivisions,offset}=config
  between(offset,-.25,.25,'Thickness offset')
  guard(model.targets.length,'Add at least one spectral target')
  const dense=denseModel(model,subdivisions)
  const d=model.thicknessNm.map(x=>x*(1+offset))
  const bands=[]
  for (const [i,target] of dense.model.targets.entries()) {
    yield i/model.targets.length
    const {goal}=target
    const part={...model,targets:[target]}
    const rows=linearizeGoals(part,targets(part),d,false).map((r,j)=>({
      targetIndex:i+1,wavelengthNm:r.wavelengthNm,original:Number(j%subdivisions===0),
      value:r.value,target:goal.target,margin:r.margin,error:r.value-goal.target
    }))
    const severity=r=>r.margin===null?Math.abs(r.error):-r.margin
    const worst=list=>list.reduce((a,b)=>severity(a)>=severity(b)?a:b)
    const coarse=worst(rows.filter(r=>r.original)),limiting=worst(rows)
    const pass=limiting.margin===null?null:limiting.margin>=0
    bands.push({goal,coarse,limiting,pass,missed:pass===false && coarse.margin>=0,rows})
  }
  return {config,bands,count:dense.count}
}
export const review=(model,config)=>finish(reviewSteps(model,config))

// Treat each deposition scenario as a distinct observation of the same design.
// A thickness change scales the physical layer AND its derivative by 1+offset.
export function driftObjective(model,samples,d,offsets,reserve) {
  const weight=1/Math.sqrt(offsets.length)
  return offsets.flatMap(offset=>{
    const factor=1+offset
    const physical=offset===0?d:d.map(x=>x*factor)
    return linearizeGoals(model,samples,physical,true,reserve).map(row=>({
      residual:row.residual*weight,
      jacobian:row.jacobian.map(x=>x*factor*weight)
    }))
  })
}
function exchange(grid,scenarios,goalReserves) {
  // Insert the limiting point of each target for each process setting.
  // The next search keeps every original wavelength with its original goal.
  const additions=[]
  const next=grid.map(({goal,grid:points},i)=>{
    const updated=new Set(points)
    for (const scenario of scenarios) {
      const worst=scenario.goals[i].worst
      if (!worst || worst.margin>=goalReserves[i]-1e-12) continue
      const nm=worst.wavelengthNm
      if ([...updated].some(v=>Math.abs(v-nm)<=Math.max(v,nm)*1e-13)) continue
      updated.add(nm)
      additions.push({targetIndex:i+1,wavelengthNm:nm,offset:scenario.offset,margin:worst.margin})
    }
    return {goal,grid:[...updated].sort((a,b)=>a-b)}
  })
  return {additions,next}
}
function reserves(goals,options) {
  if (!Object.hasOwn(options,'goalReserves')) {
    const reserve=between(options.reserve??0,0,.25,'Design reserve')
    return {reserve,goalReserves:goals.map(g=>g.relation==='match'?0:reserve)}
  }
  guard(!Object.hasOwn(options,'reserve'),'Use either reserve or goalReserves')
  const entries=options.goalReserves
  guard(Array.isArray(entries) && entries.length===goals.length,'Expected one reserve per target')
  const goalReserves=goals.map(({relation,target},i)=>{
    const value=between(entries[i],0,.25,'Reserve #'+(i+1))
    if (relation==='match') guard(value===0,'A match needs zero reserve')
    if (relation==='max') guard(value<=target,'Reserved maximum below zero')
    if (relation==='min') guard(target+value<=1,'Reserved minimum above one')
    return value
  })
  return {reserve:null,goalReserves}
}
export function *designSteps(model,options={}) {
  exact(options,[],'Search options',['starts','iterations','reserve','goalReserves','refinements','driftFraction'])
  const {reserve,goalReserves}=reserves(model.project.goals,options)
  const refinements=integer(options.refinements??0,0,8,'Refinement rounds')
  const driftFraction=between(options.driftFraction??0,0,.25,'Shared thickness drift')
  const starts=integer(options.starts??4,1,32,'Starts')
  const iterations=integer(options.iterations??40,1,200,'Iteration limit')
  const offsets=driftFraction?[0,-driftFraction,driftFraction]:[0]
  const {project}=model
  const coarse=targets(model)
  const dense=denseModel(model,8)
  const before=evaluateDesign(model,model.thicknessNm,coarse)
  const rounds=[]
  let grid=model.targets,x=settings(project),evaluations=0,work=0
  for (let round=0;round<=refinements;round++) {
    const samples=round?targets({...model,targets:grid}):coarse
    const searchStarts=round?1:starts
    work+=offsets.length*(samples.length*searchStarts*(iterations+1)+dense.count)
    budget(model,work,1)
    const evaluate=v=>driftObjective(model,samples,thicknessVector(project,v),offsets,goalReserves)
    const search=minimize(evaluate,project.variables,x,{starts:searchStarts,iterations})
    let step=search.next()
    while (!step.done) {
      yield (round+step.value)/(refinements+1)
      step=search.next()
    }
    const solution=step.value
    evaluations+=solution.evaluations
    x=solution.valuesNm
    const d=thicknessVector(project,x)
    const scenarios=[]
    for (const offset of offsets) {
      const {rows,...detail}=evaluateDesign(dense.model,d.map(v=>v*(1+offset)))
      scenarios.push({offset,...detail,count:dense.count,subdivisions:dense.subdivisions})
      yield (round+1)/(refinements+1)
    }
    const limiting=scenarios.reduce((a,b)=>b.worst && b.worst.margin<a.worst.margin?b:a)
    const {additions,next}=exchange(grid,scenarios,goalReserves)
    const done=round===refinements||!additions.length
    rounds.push({round,samples:samples.length,evaluations:solution.evaluations,valuesNm:x,
      worst:limiting.worst,offset:limiting.offset,pass:limiting.pass,added:done?[]:additions})
    if (done) {
      const after=evaluateDesign(model,d,coarse)
      const {offset,...nominal}=scenarios[0]
      return {before,after,dense:nominal,reserve,goalReserves,driftFraction,scenarios,rounds,evaluations,
        solution,project:changeThickness(project,x)}
    }
    grid=next
  }
}
export const optimize=(model,options)=>finish(designSteps(model,options))

export function wilson(pass,n) {
  if (n===0) return null
  const z=1.959963984540054,p=pass/n,d=1+z*z/n
  const center=(p+z*z/(2*n))/d
  const half=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d
  return [Math.max(0,center-half),Math.min(1,center+half)]
}
export function *toleranceSteps(model,config) {
  exact(config,['commonFraction','independentFraction','trials','seed'],'Process settings',['subdivisions'])
  const {commonFraction,independentFraction,trials,seed}=config
  integer(trials,32,100000,'Trials')
  between(commonFraction,0,.25,'Common relative standard deviation')
  between(independentFraction,0,.25,'Layer relative standard deviation')
  const subdivisions=integer(config.subdivisions??1,1,32,'Process subdivisions')
  const refined=subdivisions===1?model:denseModel(model,subdivisions).model
  const samples=targets(refined)
  // Each expanded target starts on its original grid including singletons.
  let position=0
  const anchors=[]
  for (const {grid} of refined.targets) {
    for (let i=0;i<grid.length;i+=subdivisions) anchors.push(position+i)
    position+=grid.length
  }
  guard(samples.some(x=>x.goal.relation!=='match'),'Add a minimum or maximum limit for the process study')
  guard(model.thicknessNm.length>0,'Add a finite layer for the process study')
  budget(model,samples.length,trials,8e7)
  const normal=gaussian(seed)
  const a=Math.sqrt(Math.log1p(commonFraction**2)),b=Math.sqrt(Math.log1p(independentFraction**2))
  const rows=[],failures=new Map()
  let worst=null,passed=0,coarsePassed=0
  const interval=Math.max(1,Math.floor(15000/(samples.length*model.thicknessNm.length)))
  for (let i=0;i<trials;i++) {
    if (i && i%interval===0) yield i/trials
    const shared=a*normal()-.5*(a*a+b*b)
    const d=model.thicknessNm.map(x=>x*Math.exp(shared+b*normal()))
    const values=linearizeGoals(model,samples,d,false)
    const result=metrics(values)
    const coarse=subdivisions===1?result:metrics(anchors.map(k=>values[k]))
    if (coarse.pass) coarsePassed++
    const {margin,targetIndex,wavelengthNm}=result.worst
    const row={trial:i+1,margin,coarseMargin:coarse.worst.margin,targetIndex,wavelengthNm,rms:result.rms}
    if (result.pass) passed++
    else {
      const key=targetIndex+'/'+wavelengthNm
      if (!failures.has(key)) failures.set(key,{targetIndex,wavelengthNm,count:0})
      failures.get(key).count++
    }
    if (!worst || margin<worst.margin) worst={...row,thicknessNm:d}
    rows.push(row)
  }
  const values=rows.map(x=>x.margin).sort((a,b)=>a-b)
  return {config,subdivisions,samples:samples.length,coarseSamples:anchors.length,coarsePassed,missedFailures:coarsePassed-passed,
    passed,fraction:passed/trials,interval95:wilson(passed,trials),
    marginQuantiles:[.025,.5,.975].map(k=>percentile(values,k)),worst,
    failureLocations:[...failures.values()].sort((a,b)=>b.count-a.count),rows}
}
export const tolerances=(model,config)=>finish(toleranceSteps(model,config))
