import { catalog } from './catalog.mjs'
import { between, guard, exact, named, decimal, ratio, plus, root } from './numeric.mjs'

const teaching=[
  {key:'air',name:'Air · 1.000',model:{type:'constant',n:1,k:0}},
  {key:'glass',name:'Glass · 1.520',model:{type:'constant',n:1.52,k:0}},
  {key:'prism',name:'Prism · 1.515',model:{type:'constant',n:1.515,k:0}}
]
export const library=[...teaching,...catalog]
const base=new Map(library.map(m=>[m.key,m]))
export function rangeOf(model) {
  if (model.type==='table') return [model.data[0][0],model.data.at(-1)[0]]
  if (model.type==='constant') return [10,1e6]
  return [...model.rangeNm]
}

function validIndex(n,k) {
  between(n,1e-5,100,'Refractive index')
  between(k,0,100,'Extinction coefficient')
  return [n,k]
}
function validateModel(model) {
  if (model?.type==='constant') {
    exact(model,['type','n','k'],'Constant')
    validIndex(model.n,model.k)
    return
  }
  if (model?.type==='table') {
    exact(model,['type','data'],'Tabulated n,k')
    guard(Array.isArray(model.data) && model.data.length>=2 && model.data.length<=25000,'Use 2–25000 material samples')
    let prev=0
    for (const row of model.data) {
      guard(Array.isArray(row) && row.length===3,'Expected [wavelengthNm,n,k]')
      between(row[0],10,1e6,'Table wavelength (nm)')
      guard(row[0]>prev,'Material wavelengths must strictly increase')
      validIndex(row[1],row[2])
      prev=row[0]
    }
    return
  }
  guard(['sellmeier','cauchy','drudeLorentz'].includes(model?.type),'Unknown optical dispersion model')
  const interval=model.rangeNm
  guard(Array.isArray(interval) && interval.length===2 && interval[0]<interval[1],'Invalid model range')
  interval.forEach(x=>between(x,10,1e6,'Model boundary (nm)'))
  if (model.type==='drudeLorentz') {
    exact(model,['type','rangeNm','epsilonInf','plasmaEv','dampingEv','oscillators'],'Drude–Lorentz')
    between(model.epsilonInf,.01,100,'High-frequency permittivity')
    between(model.plasmaEv,0,200,'Plasma energy (eV)')
    between(model.dampingEv,1e-6,200,'Damping energy (eV)')
    guard(Array.isArray(model.oscillators) && model.oscillators.length<=16,'At most 16 oscillators')
    for (const a of model.oscillators) {
      guard(Array.isArray(a) && a.length===3,'Use [strength,energyEv,dampingEv]')
      between(a[0],0,100,'Strength')
      a.slice(1).forEach(v=>between(v,1e-6,200,'Energy (eV)'))
    }
  } else {
    exact(model,['type','rangeNm','coefficients'],model.type)
    const a=model.coefficients
    guard(Array.isArray(a) && a.every(Number.isFinite) && a.length>=3 && a.length%2===1 &&
      a.length<=(model.type==='cauchy'?3:17),'Invalid dispersion coefficients')
    if (model.type==='sellmeier') for (let i=2;i<a.length;i+=2) {
      guard(a[i]<(interval[0]/1000)**2 || a[i]>(interval[1]/1000)**2,'Pole inside Sellmeier range')
    }
  }
}
export function materials(custom=[]) {
  guard(Array.isArray(custom) && custom.length<=32,'At most 32 custom materials')
  const map=new Map(base)
  let samples=0
  for (const item of custom) {
    exact(item,['key','name','model'],'Material')
    named(item.name)
    guard(typeof item.key==='string' && /^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(item.key),'Material key needs a letter followed by letters, digits, _ or -')
    guard(!map.has(item.key),'Duplicate material key '+item.key)
    validateModel(item.model)
    if (item.model.type==='table') samples+=item.model.data.length
    guard(samples<=60000,'At most 60000 custom n,k samples')
    map.set(item.key,item)
  }
  return map
}
export function material(map,key) {
  guard(typeof key==='string' && map.has(key),'Unknown material '+String(key))
  return map.get(key)
}
export function opticalIndex(item,nm) {
  const m=item.model, x=(nm/1000)**2
  const [start,end]=rangeOf(m)
  guard(Number.isFinite(nm) && nm>=start && nm<=end,item.name+' · '+start+'–'+end+' nm, requested '+nm+' nm')
  if (m.type==='constant') return [m.n,m.k]
  if (m.type==='table') {
    let lo=0,hi=m.data.length-1
    while (hi-lo>1) {
      const mid=(lo+hi)>>1
      if (m.data[mid][0]<=nm) lo=mid
      else hi=mid
    }
    const [a,n,k]=m.data[lo], [b,N,K]=m.data[hi]
    if (nm===b) return [N,K]
    const f=(nm-a)/(b-a)
    return [n+(N-n)*f,k+(K-k)*f]
  }
  if (m.type==='cauchy') {
    const [A,B,C]=m.coefficients
    return validIndex(A+B/x+C/(x*x),0)
  }
  if (m.type==='sellmeier') {
    const a=m.coefficients
    let n2=1+a[0]
    for (let j=1;j<a.length;j+=2) n2+=a[j]*x/(x-a[j+1])
    return validIndex(Math.sqrt(n2),0)
  }
  const energy=1239.8419843320026/nm
  let permittivity=plus([m.epsilonInf,0],ratio([-(m.plasmaEv**2),0],[energy*energy,energy*m.dampingEv]))
  for (const [strength,center,width] of m.oscillators)
    permittivity=plus(permittivity,ratio([strength*center*center,0],[center*center-energy*energy,-width*energy]))
  return validIndex(...root(permittivity))
}

export function readCsv(text,header,limit) {
  guard(typeof text==='string' && text.length<=8*1024*1024,'Use a CSV up to 8 MiB')
  const lines=text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/)
  guard(lines[0]===header,'Expected header '+header)
  guard(lines.length>1 && lines.length<=limit+1,'Use 1–'+limit+' data rows')
  const width=header.split(',').length
  return lines.slice(1).map((line,i)=>{
    const fields=line.split(',')
    guard(fields.length===width,'Wrong number of columns on row '+(i+2))
    return fields
  })
}
export function importTable(text,key,name) {
  const data=readCsv(text,'wavelengthNm,n,k',25000).map((row,i)=>row.map(x=>decimal(x,'Row '+(i+2))))
  const item={key,name,model:{type:'table',data}}
  materials([item])
  return item
}
