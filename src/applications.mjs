import { between, guard, integer, exact, decimal, integral, uniform, pi, rad, wrap, finish } from './numeric.mjs'
import { choice, selected, polarizations } from './project.mjs'
import { readCsv } from './materials.mjs'
import { feature } from './spectra.mjs'

// Exact SI defining constants. Spectral irradiance is per nm, normal to the stack.
const h=6.62607015e-34, c=299792458, e=1.602176634e-19, kB=1.380649e-23
export function parseSource(text) {
  const data=readCsv(text,'wavelengthNm,irradianceWm2Nm',10001).map((pair,i)=>
    pair.map(v=>decimal(v,'Illumination line '+(i+2))))
  checkSource(data)
  return data
}
function checkSource(data) {
  guard(Array.isArray(data) && data.length>=2 && data.length<=10001,'Use 2–10001 irradiance samples')
  let prev=0
  for (const row of data) {
    guard(Array.isArray(row) && row.length===2 && row[0]>prev,'Expected a strictly increasing irradiance grid')
    prev=between(row[0],10,1e6,'Wavelength')
    between(row[1],0,1e12,'Spectral irradiance')
  }
}
export function illuminate(grid,source) {
  guard(grid.length>=2,'A finite wavelength band is required')
  if (source?.type==='table') {
    exact(source,['type','data'],'Tabulated source')
    checkSource(source.data)
    guard(source.data.length===grid.length && source.data.every((row,i)=>row[0]===grid[i]),
      'Irradiance must use the exact project grid in nm')
    const values=source.data.map(row=>row[1])
    guard(integral(grid,values)>0,'The source has zero power')
    return values
  }
  choice(source?.type,['flat','thermal','gaussian'],'Illumination')
  const {type,powerWm2}=source
  between(powerWm2,1e-12,1e12,'Band irradiance')
  let values
  if (type==='thermal') {
    exact(source,['type','powerWm2','temperatureK'],'Thermal source')
    const T=between(source.temperatureK,100,1e6,'Temperature (K)')
    // Log weights retain relative spectral shape far into the Wien tail.
    const log=grid.map(nm=>{
      const x=h*c/(nm*1e-9*kB*T)
      return -5*Math.log(nm)-(x>60?x:Math.log(Math.expm1(x)))
    })
    const peak=Math.max(...log)
    values=log.map(x=>Math.exp(x-peak))
  } else if (type==='gaussian') {
    exact(source,['type','powerWm2','centerNm','fwhmNm'],'Gaussian source')
    const center=between(source.centerNm,grid[0],grid.at(-1),'Center (nm)')
    const width=between(source.fwhmNm,2*(grid[1]-grid[0]),1e6,'FWHM (nm)')
    values=grid.map(nm=>Math.exp(-4*Math.LN2*((nm-center)/width)**2))
  } else {
    exact(source,['type','powerWm2'],'Flat source')
    values=grid.map(()=>1)
  }
  const total=integral(grid,values)
  guard(total>0,'No resolved power')
  return values.map(x=>powerWm2*x/total)
}
export function *detectorSteps(model,config) {
  exact(config,['source','activeLayers','collection'],'Photocurrent settings')
  const {source,activeLayers,collection}=config
  const {grid,project,thicknessNm:d}=model
  const {polarization,angleDeg}=project.sweep
  guard(Array.isArray(activeLayers) && activeLayers.length && new Set(activeLayers).size===activeLayers.length,
    'Choose distinct active layer numbers')
  for (const j of activeLayers) integer(j,1,d.length,'Active layer')
  between(collection,0,1,'Collection probability')
  const light=illuminate(grid,source)
  const rows=[],totals=d.map(()=>0)
  let previous
  for (let i=0;i<grid.length;i++) {
    const nm=grid[i]
    const r=selected(model.indices(nm),d,nm,angleDeg,polarization,{fields:true})
    const active=activeLayers.reduce((s,j)=>s+r.layers[j-1],0)
    const eqe=active*collection
    const responsivityAW=eqe*e*nm*1e-9/(h*c)
    const currentAm2Nm=light[i]*responsivityAW
    const powers=r.layers.map(a=>a*light[i])
    if (i) for (let j=0;j<d.length;j++) totals[j]+=(nm-grid[i-1])*(previous[j]+powers[j])/2
    previous=powers
    rows.push({wavelengthNm:nm,irradianceWm2Nm:light[i],R:r.R,T:r.T,A:r.A,active,eqe,responsivityAW,currentAm2Nm})
    if (i && i%64===0) yield i/grid.length
  }
  const power=key=>integral(grid,rows.map((r,i)=>light[i]*r[key]))
  const incidentWm2=integral(grid,light)
  const currentAm2=integral(grid,rows.map(r=>r.currentAm2Nm))
  const activeWm2=power('active')
  return {incidentWm2,reflectedWm2:power('R'),transmittedWm2:power('T'),activeWm2,
    parasiticWm2:Math.max(0,power('A')-activeWm2),perLayerWm2:totals,
    currentAm2,currentMAcm2:currentAm2/10,meanResponsivityAW:currentAm2/incidentWm2,rows}
}
export const detector=(model,config)=>finish(detectorSteps(model,config))

// Angular interrogation at one wavelength. Both scans perturb the real
// substrate index only; all finite films and their dispersion stay fixed.
export function *sensorSteps(model,config) {
  exact(config,['wavelengthNm','fromDeg','toDeg','angles','deltaN','polarization'],'Sensor settings')
  const {wavelengthNm:nm,fromDeg,toDeg,angles,deltaN,polarization}=config
  between(fromDeg,0,89.95,'Start angle')
  between(toDeg,0,89.95,'Stop angle')
  integer(angles,5,20001,'Samples')
  choice(polarization,polarizations,'Polarization')
  guard(toDeg>fromDeg && Math.abs(deltaN)>=1e-6,'Choose an increasing angular interval and a nonzero index shift')
  between(deltaN,-1,1,'Substrate index change')
  const grid=uniform(fromDeg,toDeg,angles)
  const base=model.indices(nm)
  const [n,k]=base.at(-1)
  const changed=[...base.slice(0,-1),[n+deltaN,k]]
  const reflect=(idx,angle)=>selected(idx,model.thicknessNm,nm,angle,polarization).R
  const rows=[]
  for (let i=0;i<grid.length;i++) {
    const angleDeg=grid[i]
    const original=reflect(base,angleDeg),shifted=reflect(changed,angleDeg)
    rows.push({angleDeg,original,shifted,difference:shifted-original})
    if (i && i%128===0) yield i/grid.length
  }
  function dip(key,indices) {
    const y=rows.map(row=>row[key])
    const result=feature(grid,y,'min')
    const i=result.index
    let minima=0
    for (let j=1;j<y.length-1;j++) if (y[j]<y[j-1] && y[j]<y[j+1]) minima++
    if (!i || i===grid.length-1 || result.max-result.min<1e-7 || minima!==1)
      return {...result,minima,angleDeg:null,reflectance:null}
    let a=grid[i-1],b=grid[i+1]
    for (let k=0;k<42;k++) {
      const x=a+(b-a)/3,z=b-(b-a)/3
      if (reflect(indices,x)<reflect(indices,z)) b=z
      else a=x
    }
    const angleDeg=(a+b)/2
    return {...result,minima,angleDeg,reflectance:reflect(indices,angleDeg)}
  }
  const baseline=dip('original',base),shifted=dip('shifted',changed)
  const shiftDeg=baseline.angleDeg===null||shifted.angleDeg===null ? null:shifted.angleDeg-baseline.angleDeg
  const sensitivity=shiftDeg===null?null:shiftDeg/deltaN
  return {config,index:n,baseline,shifted,shiftDeg,sensitivityDegPerRIU:sensitivity,rows}
}
export const sensor=(model,config)=>finish(sensorSteps(model,config))

// Quadratic derivative at the middle of three possibly nonuniform angular
// frequencies. Delay is dφ/dω for exp(-iωt). No end extrapolation.
export function phaseTrace(rows,polarization,port) {
  choice(polarization,['s','p'],'Phase polarization')
  choice(port,['r','t'],'Amplitude')
  guard(rows.length>0,'At least one wavelength is needed')
  const points=rows.map(r=>{
    const z=r[polarization][port]
    const phaseDeg=z[0]**2+z[1]**2>=1e-14?Math.atan2(z[1],z[0])/rad:null
    return {wavelengthNm:r.wavelengthNm,phaseDeg,delayFs:null,gddFs2:null}
  })
  const omega=i=>2*pi*c*1e-6/points[i].wavelengthNm
  for (let i=1;i<points.length-1;i++) {
    const [a,b,d]=points.slice(i-1,i+2).map(x=>x.phaseDeg)
    if ([a,b,d].includes(null)) continue
    const first=wrap(b-a),second=wrap(d-b)
    if (Math.max(Math.abs(first),Math.abs(second))>150) continue
    const x=omega(i)-omega(i-1),y=omega(i+1)-omega(i)
    guard(x<0 && y<0,'Insufficient frequency separation')
    const left=first*rad/x, right=second*rad/y
    points[i].delayFs=(y*left+x*right)/(x+y)
    points[i].gddFs2=2*(right-left)/(x+y)
  }
  return points
}
