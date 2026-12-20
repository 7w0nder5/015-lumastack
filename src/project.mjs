import { exact, guard, named, integer, between, uniform } from './numeric.mjs'
import { materials, material, opticalIndex, rangeOf } from './materials.mjs'
import { analyze, ray } from './optics.mjs'

export const format='lumastack.project.v1'
export const polarizations=['s','p','mean']
export const quantities=['R','T','A']
export const relations=['min','max','match']
export function choice(value,options,label) {
  guard(options.includes(value),label+' must be '+options.join(' / '))
  return value
}
export function axis(start,stop,n,limit=10001) {
  between(start,10,1e6,'Start (nm)')
  between(stop,10,1e6,'Stop (nm)')
  integer(n,1,limit,'Samples')
  guard(n===1 ? start===stop : start<stop && start+(stop-start)/(n-1)>start && stop-(stop-start)/(n-1)<stop,
    'Use increasing wavelengths or one point with matching endpoints')
  return uniform(start,stop,n)
}
export function thicknessVector(project,values) {
  guard(values.length===project.variables.length,'Unexpected number of thickness settings')
  const d=project.layers.map(x=>x.thicknessNm)
  project.variables.forEach(({layers,minNm,maxNm},i)=>{
    between(values[i],minNm,maxNm,'Variable '+(i+1))
    for (const k of layers) d[k-1]=values[i]
  })
  return d
}
export function settings(project) {
  return project.variables.map(v=>project.layers[v.layers[0]-1].thicknessNm)
}
export function changeThickness(project,values) {
  const d=thicknessVector(project,values)
  return {...project,layers:project.layers.map((l,i)=>({...l,thicknessNm:d[i]}))}
}
export function compile(project) {
  exact(project,['format','name','incident','substrate','layers','materials','sweep','goals','variables'],'Project')
  guard(project.format===format,'Unsupported project format')
  named(project.name,'Project name')
  const map=materials(project.materials)
  guard(Array.isArray(project.layers) && project.layers.length<=200,'Use 0–200 finite layers')
  const thicknessNm=project.layers.map((l,i)=>{
    exact(l,['material','thicknessNm'],'Layer '+(i+1))
    return between(l.thicknessNm,0,1e7,'Thickness (nm)')
  })
  const keys=[project.incident,...project.layers.map(l=>l.material),project.substrate]
  const items=keys.map(key=>material(map,key))
  const lo=Math.max(...items.map(x=>rangeOf(x.model)[0]))
  const hi=Math.min(...items.map(x=>rangeOf(x.model)[1]))
  guard(lo<=hi,'No common material wavelength range')
  const unique=[...new Set(items)]
  const slots=items.map(x=>unique.indexOf(x))
  function indices(wavelengthNm) {
    const values=unique.map(m=>{
      try { return opticalIndex(m,wavelengthNm) }
      catch (err) { throw new Error(m.name+' @ '+wavelengthNm+' nm · '+err.message) }
    })
    guard(values[0][1]===0,'The incident medium must be transparent · '+items[0].name+' @ '+wavelengthNm+' nm')
    return slots.map(i=>values[i])
  }
  function validateSweep(part,limit) {
    choice(part.polarization,polarizations,'Polarization')
    between(part.angleDeg,0,89.95,'Incidence (degrees)')
    const grid=axis(part.startNm,part.stopNm,part.points,limit)
    grid.forEach(indices)
    return grid
  }
  const core=['startNm','stopNm','points','angleDeg','polarization']
  exact(project.sweep,core,'Sweep')
  const grid=validateSweep(project.sweep,10001)
  guard(Array.isArray(project.goals) && project.goals.length<=16,'Use up to 16 targets')
  let goalSamples=0
  const targets=project.goals.map((g,i)=>{
    exact(g,[...core,'quantity','relation','target','weight'],'Target '+(i+1))
    choice(g.quantity,quantities,'Target channel')
    choice(g.relation,relations,'Target direction')
    between(g.target,0,1,'Target')
    between(g.weight,1e-6,1e6,'Weight')
    goalSamples+=g.points
    return {goal:g,grid:validateSweep(g,2001)}
  })
  guard(goalSamples<=4000,'Use at most 4000 target samples')
  guard(Array.isArray(project.variables) && project.variables.length<=16,'Use up to 16 thickness variables')
  const used=new Set()
  for (const group of project.variables) {
    exact(group,['layers','minNm','maxNm'],'Thickness variable')
    between(group.minNm,0,1e7,'Lower bound (nm)')
    between(group.maxNm,0,1e7,'Upper bound (nm)')
    guard(group.maxNm>group.minNm && Array.isArray(group.layers) && group.layers.length>0,'Specify distinct thickness bounds and layers')
    for (const id of group.layers) {
      integer(id,1,project.layers.length,'Layer number')
      guard(!used.has(id),'Layer '+id+' belongs to multiple variables')
      used.add(id)
      const value=between(thicknessNm[id-1],group.minNm,group.maxNm,'Layer '+id+' thickness (nm)')
      guard(value===thicknessNm[group.layers[0]-1],'Linked layers must share one thickness')
    }
  }
  return {project,map,items,indices,grid,targets,thicknessNm,rangeNm:[lo,hi]}
}
export function parseProject(text) {
  guard(typeof text==='string' && text.length<=8*1024*1024,'Project exceeds 8 MiB')
  const project=JSON.parse(text.replace(/^\uFEFF/,''))
  compile(project)
  return project
}
export function point(model,wavelengthNm,angleDeg=model.project.sweep.angleDeg,options={}) {
  return analyze(model.indices(wavelengthNm),model.thicknessNm,wavelengthNm,angleDeg,options)
}
export function selected(indices,d,nm,angle,pol,options={}) {
  if (pol==='mean') return analyze(indices,d,nm,angle,options).mean
  return ray(indices,d,nm,angle,pol,options)
}
