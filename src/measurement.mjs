import { guard, between, decimal, gaussian, uniform } from './numeric.mjs'
import { compile, changeThickness } from './project.mjs'
import { analyze } from './optics.mjs'
import { observable, measurementsCsv, parseMeasurements } from './fit.mjs'
import { example, variable } from './examples.mjs'

export function oxideReference() {
  const base=example('oxide')
  return {...base,name:'SiO₂ / Si · thin oxide',layers:[{material:'silica',thicknessNm:4}],
    sweep:{...base.sweep,angleDeg:70},variables:[variable([1],.05,8)]}
}

// A deliberately narrow adapter for the documented FAIRmat example layout.
// No unit, column, sign, material or split inference from user filenames.
export function readVase(text,{fromNm,toNm,checkDeg,deltaSign}) {
  between(fromNm,10,1e6,'First wavelength')
  between(toNm,fromNm,1e6,'Last wavelength')
  between(checkDeg,0,89.95,'Held-out angle')
  guard(deltaSign===1 || deltaSign===-1,'Select +1 or -1 for Delta')
  guard(typeof text==='string' && text.length<=8*1024*1024,'Use a text export up to 8 MiB')
  const lines=text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/)
  guard(lines[1]?.startsWith('VASEmethod[') && lines[1].endsWith(']') && lines[2]==='Angstroms',
    'Expected VASEmethod header and Angstroms on line 3')
  const rows=[]
  let skipped=0
  for (let i=3;i<lines.length;i++) {
    const items=lines[i].split('\t')
    if (['uR','dPolE'].includes(items[0]) && items.length===5) { skipped++; continue }
    guard(items[0]==='E' && items.length===7,'Unsupported record on line '+(i+1))
    const [angstroms,angleDeg,psi,delta,dpsi,ddelta]=items.slice(1).map(x=>decimal(x,'Line '+(i+1)))
    const wavelengthNm=angstroms/10
    if (wavelengthNm<fromNm || wavelengthNm>toNm) { skipped++;continue }
    const role=angleDeg===checkDeg?'check':'fit'
    rows.push({wavelengthNm,angleDeg,channel:'psiDeg',value:psi,sigma:dpsi,role},
      {wavelengthNm,angleDeg,channel:'deltaDeg',value:deltaSign*delta,sigma:ddelta,role})
  }
  guard(rows.some(x=>x.role==='check') && rows.some(x=>x.role==='fit'),'Need the selected holdout and at least one training angle')
  const data=parseMeasurements(measurementsCsv(rows))
  return {data,skipped}
}

export function measuredExample() {
  const project=example('oxide'),truthNm=103.4
  const model=compile(changeThickness(project,[truthNm]))
  const data=[],noise=gaussian(15023)
  for (const angleDeg of [55,65,72]) for (const wavelengthNm of uniform(400,900,51)) {
    const result=analyze(model.indices(wavelengthNm),model.thicknessNm,wavelengthNm,angleDeg)
    for (const [channel,sigma] of [['psiDeg',.035],['deltaDeg',.08]]) {
      const value=observable(result,channel)+noise()*sigma
      data.push({wavelengthNm,angleDeg,channel,value,sigma,role:angleDeg===72?'check':'fit'})
    }
  }
  return {project,truthNm,data}
}

export function biasExample() {
  const project=oxideReference(),truthNm=2
  const generating=changeThickness(project,[truthNm])
  generating.layers[0].material='silicaFilm'
  const model=compile(generating)
  const data=[],noise=gaussian(153002)
  for (const angleDeg of [50,60,70]) for (const wavelengthNm of uniform(400,800,41)) {
    const result=analyze(model.indices(wavelengthNm),model.thicknessNm,wavelengthNm,angleDeg)
    for (const [channel,sigma] of [['psiDeg',.035],['deltaDeg',.08]]) {
      const value=observable(result,channel)+noise()*sigma
      data.push({wavelengthNm,angleDeg,channel,value,sigma,role:angleDeg===70?'check':'fit'})
    }
  }
  return {project,truthNm,data,change:{kind:'film',layer:1,material:'silicaFilm'}}
}
