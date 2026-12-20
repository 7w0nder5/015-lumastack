import { between, dot, cross, norm, guard, exact, integer, wrap, rad, decimal, uniform, finish } from './numeric.mjs'
import { analyze } from './optics.mjs'
import { choice, settings, thicknessVector, changeThickness } from './project.mjs'
import { readCsv } from './materials.mjs'
import { csvRows } from './spectra.mjs'
import { budget } from './design.mjs'
import { information, minimize } from './solver.mjs'

const channels=['R','T','Rs','Rp','Ts','Tp','psiDeg','deltaDeg']
const observationHeader='wavelengthNm,angleDeg,channel,value,sigma,role'
export function parseMeasurements(text) {
  const data=readCsv(text,observationHeader,12000).map(([nm,angle,channel,value,sigma,role],i)=>{
    const num=x=>decimal(x,'Observation '+(i+1))
    return {wavelengthNm:num(nm),angleDeg:num(angle),channel,value:num(value),sigma:num(sigma),role}
  })
  validateMeasurements(data)
  return data
}
export function measurementsCsv(data,predictions=false) {
  const keys=observationHeader.split(',')
  if (predictions) keys.push('predicted','error','standardized')
  validateMeasurements(data,predictions)
  return csvRows([keys,...data.map(row=>keys.map(k=>row[k]))])
}
function validateMeasurements(data,report=false) {
  guard(Array.isArray(data) && data.length>0 && data.length<=12000,'Use 1–12000 observations')
  const seen=new Set()
  for (const row of data) {
    exact(row,observationHeader.split(','),'Observation',report?['predicted','error','standardized']:[])
    const {channel,role,wavelengthNm:nm,angleDeg:a,value,sigma}=row
    choice(channel,channels,'Channel')
    choice(role,['fit','check'],'Role')
    between(nm,10,1e6,'Wavelength (nm)')
    between(a,0,89.95,'Angle (degrees)')
    between(sigma,1e-10,1e6,'Standard deviation')
    if (channel==='psiDeg') between(value,0,90,'Psi (degrees)')
    else if (channel==='deltaDeg') between(value,-360,360,'Delta (degrees)')
    else between(value,0,1,'Power fraction')
    if (report) for (const k of ['predicted','error','standardized']) guard(Number.isFinite(row[k]),'Invalid prediction')
    const label=[nm,a,channel].join('/')
    guard(!seen.has(label),'Duplicate observation '+label)
    seen.add(label)
  }
}
export function observable(r,channel) {
  if (channel==='psiDeg' || channel==='deltaDeg') {
    guard(r[channel]!==null,'Ellipsometry undefined at a reflection null')
    return r[channel]
  }
  return r[channel[1]??'mean'][channel[0]]
}
function derivative(r,channel,j) {
  if (channel!=='psiDeg' && channel!=='deltaDeg')
    return r[channel[1]??'mean'].gradient[j][channel[0]]
  const s=r.s.r,p=r.p.r, ds=r.s.gradient[j].r,dp=r.p.gradient[j].r
  const ss=norm(s),pp=norm(p)
  guard(Math.min(ss,pp)>1e-24,'Ellipsometric derivative undefined at a reflection null')
  if (channel==='deltaDeg') return (cross(dp,p)/pp-cross(ds,s)/ss)/rad
  return (dot(dp,p)*Math.sqrt(ss/pp)-dot(ds,s)*Math.sqrt(pp/ss))/(ss+pp)/rad
}
export function fitModel(model,data) {
  validateMeasurements(data)
  const {project}=model
  const variables=project.variables
  guard(variables.length>0,'Choose at least one thickness variable')
  const fit=data.filter(x=>x.role==='fit')
  guard(fit.length>=variables.length,'Not enough fit observations')
  const groups=new Map()
  for (const row of data) {
    const key=row.wavelengthNm+'/'+row.angleDeg
    if (!groups.has(key)) groups.set(key,{indices:model.indices(row.wavelengthNm),nm:row.wavelengthNm,
      angle:row.angleDeg,train:[],all:[]})
    const group=groups.get(key)
    group.all.push(row)
    if (row.role==='fit') group.train.push(row)
  }
  const training=[...groups.values()].filter(g=>g.train.length)
  function evaluate(values,includeChecks=false,jac=true) {
    const d=thicknessVector(project,values)
    const rows=[]
    for (const group of includeChecks?groups.values():training) {
      const obs=includeChecks ? group.all : group.train
      if (!obs.length) continue
      const result=analyze(group.indices,d,group.nm,group.angle,{gradient:jac})
      for (const item of obs) {
        const {channel,sigma}=item
        const predicted=observable(result,channel)
        const raw=predicted-item.value
        const error=channel==='deltaDeg'?wrap(raw):raw
        const residual=error/sigma
        if (includeChecks) rows.push({...item,predicted,error,standardized:residual})
        else {
          const row={residual}
          if (jac) row.jacobian=variables.map(v=>v.layers.reduce((s,i)=>s+derivative(result,channel,i-1),0)/sigma)
          rows.push(row)
        }
      }
    }
    return rows
  }
  return {evaluate,groupCount:groups.size,fitGroupCount:training.length,fitCount:fit.length}
}

function stats(rows) {
  if (!rows.length) return null
  const keys=[...new Set(rows.map(x=>x.channel))]
  const byChannel=keys.map(channel=>{
    const subset=rows.filter(x=>x.channel===channel)
    const worst=subset.reduce((a,b)=>Math.abs(a.error)>=Math.abs(b.error)?a:b)
    const rms=Math.sqrt(subset.reduce((s,r)=>s+r.error**2,0)/subset.length)
    return {channel,count:subset.length,rms,worst}
  })
  return {count:rows.length,standardizedRms:Math.sqrt(rows.reduce((a,r)=>a+r.standardized**2,0)/rows.length),byChannel}
}

export function *fitSteps(model,data,options={}) {
  exact(options,[],'Fit options',['starts','iterations','weightMode'])
  const weightMode=choice(options.weightMode??'absolute',['absolute','relative'],'Weight mode')
  const {project}=model
  const {evaluate,groupCount,fitGroupCount,fitCount}=fitModel(model,data)
  const opts={starts:8,iterations:40,...options}
  budget(model,fitGroupCount*(opts.starts*(opts.iterations+1)+2)+groupCount,1)
  const initial=settings(project)
  const before=evaluate(initial,false,false)
  const solution=yield* minimize(evaluate,project.variables,initial,opts)
  const x=solution.valuesNm
  const rows=evaluate(x,true,false)
  const train=stats(rows.filter(r=>r.role==='fit'))
  const check=stats(rows.filter(r=>r.role==='check'))
  const info=information(evaluate(x),x.length)
  const dof=fitCount-x.length
  const fullRank=info.rank===x.length
  const weightedSumPerDof=dof>0 && fullRank ? solution.sumSquares/dof:null
  const reducedChiSquared=weightMode==='absolute' && !solution.hitBound.some(Boolean)?weightedSumPerDof:null
  if (solution.hitBound.some(Boolean) || weightMode==='relative') {
    info.covariance=null
    info.standardErrorsNm=null
  }
  const initialRms=Math.sqrt(before.reduce((a,r)=>a+r.residual**2,0)/before.length)
  // Multiple starts can lead to the same basin. Count distinct thickness vectors only.
  const basins=[x]
  for (const run of solution.runs) {
    if (run.sumSquares>solution.sumSquares+3.84) continue
    if (!basins.some(y=>run.valuesNm.every((v,i)=>Math.abs(v-y[i])<=1e-3))) basins.push(run.valuesNm)
  }
  return {initialNm:initial,initialRms,solution,train,check,information:info,
    weightMode,fullRank,weightedSumPerDof,reducedChiSquared,nearbySolutions:basins.length-1,rows,project:changeThickness(project,x)}
}
export const fitThickness=(model,data,options)=>finish(fitSteps(model,data,options))

export function *scanSteps(model,data,count=151) {
  integer(count,3,2001,'Scan points')
  const {project}=model
  guard(project.variables.length===1,'Thickness scan requires one free variable')
  const {evaluate,fitGroupCount,fitCount}=fitModel(model,data)
  budget(model,fitGroupCount,count)
  const [{minNm,maxNm}]=project.variables
  const grid=uniform(minNm,maxNm,count),rows=[]
  for (let i=0;i<count;i++) {
    if (i && i%4===0) yield i/count
    const thicknessNm=grid[i]
    const ss=evaluate([thicknessNm],false,false).reduce((s,x)=>s+x.residual**2,0)
    rows.push({thicknessNm,sumSquares:ss,standardizedRms:Math.sqrt(ss/fitCount)})
  }
  return rows
}
