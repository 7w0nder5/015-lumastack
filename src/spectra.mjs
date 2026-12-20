import { between, finish, guard, integer, integral, rad, uniform } from './numeric.mjs'
import { choice, point, polarizations, quantities, selected } from './project.mjs'
import { ray } from './optics.mjs'

export const csvRows=rows=>rows.map(r=>r.join(',')).join('\n')+'\n'
export function *sweepSteps(model) {
  const rows=[]
  const {polarization:pol}=model.project.sweep
  for (const wavelengthNm of model.grid) {
    if (rows.length && !(rows.length%64)) yield rows.length/model.grid.length
    const r=point(model,wavelengthNm)
    const {R,T,A}=r[pol]
    rows.push({wavelengthNm,R,T,A,s:r.s,p:r.p,psiDeg:r.psiDeg,deltaDeg:r.deltaDeg})
  }
  return rows
}
export const spectrum=model=>finish(sweepSteps(model))
export function spectrumCsv(rows) {
  const header=['wavelengthNm','R','T','A','Rs','Ts','As','Rp','Tp','Ap','psiDeg','deltaDeg',
    ...['rs','ts','rp','tp'].flatMap(k=>[k+'Re',k+'Im'])]
  return csvRows([header,...rows.map(({wavelengthNm,R,T,A,s,p,psiDeg,deltaDeg})=>
    [wavelengthNm,R,T,A,s.R,s.T,s.A,p.R,p.T,p.A,psiDeg,deltaDeg,...s.r,...s.t,...p.r,...p.t])])
}
export function nearest(xs,x) {
  guard(xs.length && Number.isFinite(x),'Choose a finite position')
  let a=0,b=xs.length-1
  while (b-a>1) {
    const mid=(a+b)>>1
    if (xs[mid]<x) a=mid
    else b=mid
  }
  return Math.abs(x-xs[a])<=Math.abs(x-xs[b])?a:b
}
export function feature(xs,ys,mode='max') {
  // Outer edges and half-depth are descriptive only. Never extrapolate a crossing.
  choice(mode,['min','max'],'Extremum')
  guard(xs.length>0 && xs.length===ys.length,'Missing spectral data')
  let lo=0,hi=0
  for (let i=0;i<xs.length;i++) {
    guard(Number.isFinite(xs[i]) && Number.isFinite(ys[i]) && (!i || xs[i]>xs[i-1]),'Invalid feature data')
    if (ys[i]<ys[lo]) lo=i
    if (ys[i]>ys[hi]) hi=i
  }
  const index=mode==='min'?lo:hi
  const mid=(ys[hi]+ys[lo])/2
  function crossing(direction) {
    if (ys[hi]-ys[lo]<1e-12) return null
    for (let i=index;i+direction>=0 && i+direction<ys.length;i+=direction) {
      const j=i+direction
      if (ys[j]===mid) return xs[j]
      if ((ys[i]-mid)*(ys[j]-mid)<0) return xs[i]+(xs[j]-xs[i])*(mid-ys[i])/(ys[j]-ys[i])
    }
    return null
  }
  const left=crossing(-1),right=crossing(1)
  const mean=xs.length===1?ys[0]:integral(xs,ys)/(xs.at(-1)-xs[0])
  return {index,position:xs[index],value:ys[index],mean,min:ys[lo],max:ys[hi],mid,left,right,
    width:left===null||right===null?null:right-left}
}
export function spectralSummary(rows) {
  const x=rows.map(r=>r.wavelengthNm)
  return Object.fromEntries(quantities.map(key=>{
    const y=rows.map(r=>r[key])
    return [key,{minimum:feature(x,y,'min'),maximum:feature(x,y,'max')}]
  }))
}
export function profile(model,nm,perLayer=61) {
  integer(perLayer,2,2001,'Samples per layer')
  const {angleDeg,polarization}=model.project.sweep
  const indices=model.indices(nm),d=model.thicknessNm
  guard(d.length*perLayer<=100000,'Field profile exceeds 100000 samples')
  const response=selected(indices,d,nm,angleDeg,polarization,{fields:true,gradient:true})
  const rows=[],layers=[]
  let total=0
  d.forEach((thickness,i)=>{
    const {R,T,A}=response.gradient[i]
    layers.push({layer:i+1,material:model.items[i+1].key,thicknessNm:thickness,index:indices[i+1],
      startNm:total,absorption:response.layers[i],dR:R,dT:T,dA:A})
    for (const localNm of uniform(0,thickness,thickness?perLayer:1)) {
      const {intensity,flux,absorptionPerNm}=response.at(i,localNm)
      rows.push({layer:i+1,depthNm:total+localNm,localNm,intensity,flux,absorptionPerNm})
    }
    total+=thickness
  })
  const {R,T,A}=response
  return {wavelengthNm:nm,angleDeg,polarization,R,T,A,layers,rows}
}
export function profileCsv(report) {
  const keys=['layer','depthNm','localNm','intensity','flux','absorptionPerNm']
  return csvRows([keys,...report.rows.map(r=>keys.map(k=>r[k]))])
}

export function *mapSteps(model,settings) {
  const {fromDeg,toDeg,angles,quantity,polarization}=settings
  between(fromDeg,0,89.95,'Start angle')
  between(toDeg,0,89.95,'End angle')
  integer(angles,2,721,'Angle samples')
  guard(toDeg>fromDeg && fromDeg+(toDeg-fromDeg)/(angles-1)>fromDeg,'Angles must increase')
  choice(quantity,quantities,'Power channel')
  choice(polarization,polarizations,'Polarization')
  const {grid,thicknessNm:d}=model
  const count=angles*grid.length
  guard(count<=800000 && count*Math.max(d.length,1)<=1.2e7,'Reduce the wavelength or angle grid')
  const indices=grid.map(nm=>model.indices(nm))
  const axisDeg=uniform(fromDeg,toDeg,angles)
  const values=[]
  let total=0
  for (const angle of axisDeg) {
    const row=[]
    for (let i=0;i<grid.length;i++) {
      row.push(selected(indices[i],d,grid[i],angle,polarization)[quantity])
      if (++total%256===0) yield total/count
    }
    values.push(row)
  }
  return {quantity,polarization,wavelengthsNm:grid,anglesDeg:axisDeg,values}
}
export const angleMap=(model,settings)=>finish(mapSteps(model,settings))
export function mapCsv(map) {
  const rows=[['angleDeg',...map.wavelengthsNm]]
  map.values.forEach((row,i)=>rows.push([map.anglesDeg[i],...row]))
  return csvRows(rows)
}

// Thick transparent substrate, specular return paths. Sum intensities for
// each polarization independently. No interference between successive passes.
export function windowPlate(model,exitN=1,oneWayPower=1) {
  between(exitN,.1,10,'Exit index')
  between(oneWayPower,0,1,'Single-pass power transmission')
  const {angleDeg,polarization}=model.project.sweep
  const d=model.thicknessNm, reverse=d.slice().reverse()
  return model.grid.map(wavelengthNm=>{
    const ns=model.indices(wavelengthNm), substrate=ns.at(-1)
    guard(substrate[1]===0,'Use a transparent substrate for incoherent returns')
    const sine=ns[0][0]*Math.sin(rad*angleDeg)/substrate[0]
    guard(sine<1,'Substrate needs a propagating mode')
    const angle=Math.asin(sine)/rad
    const measure=pol=>{
      const front=ray(ns,d,wavelengthNm,angleDeg,pol)
      const rear=ray([substrate,[exitN,0]],[],wavelengthNm,angle,pol)
      const back=ray(ns.slice().reverse(),reverse,wavelengthNm,angle,pol)
      const denom=1-back.R*rear.R*oneWayPower**2
      guard(denom>1e-13,'Unresolved multiple reflections')
      const T=front.T*oneWayPower*rear.T/denom
      const R=front.R+front.T*oneWayPower**2*rear.R*back.T/denom
      const plateA=front.T*(1-oneWayPower)*(1+rear.R*oneWayPower)/denom
      const filmA=front.A+front.T*oneWayPower**2*rear.R*back.A/denom
      guard(Math.abs(R+T+plateA+filmA-1)<1e-7,'Plate energy balance failed')
      return {R,T,A:plateA+filmA,plateA,filmA,firstT:front.T}
    }
    const s=measure('s'),p=measure('p')
    return {wavelengthNm,...Object.fromEntries(Object.keys(s).map(k=>[k,polarization==='s'?s[k]:polarization==='p'?p[k]:(s[k]+p[k])/2]))}
  })
}
export function numericCsv(rows) {
  guard(rows.length,'No rows')
  const keys=Object.keys(rows[0])
  guard(keys.every(k=>/^[A-Za-z][A-Za-z0-9_]*$/.test(k)) && rows.every(r=>keys.every(k=>r[k]===null || Number.isFinite(r[k]))),
    'Expected scalar numeric columns')
  return csvRows([keys,...rows.map(r=>keys.map(k=>r[k]))])
}
