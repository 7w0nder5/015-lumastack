import { between,guard,integer } from './numeric.mjs'
import { choice } from './project.mjs'
import { csvRows } from './spectra.mjs'

// A fixed-width spectral line shape, expressed in vacuum wavelength.
// Equal incident power per nm and flat detector responsivity. No edge padding.
export function instrument(rows,fwhmNm,shape) {
  choice(shape,['gaussian','triangle'],'Line shape')
  guard(Array.isArray(rows),'Expected a sampled power spectrum')
  const count=integer(rows.length,2,10001,'Wavelength samples')
  const start=rows[0].wavelengthNm,stop=rows.at(-1).wavelengthNm
  const stepNm=(stop-start)/(count-1)
  guard(Number.isFinite(stepNm) && stepNm>0,'Expected increasing wavelengths')
  const tolerance=32*Number.EPSILON*stop
  guard(stepNm>tolerance,'Wavelength differences too small to resolve')
  for (let i=0;i<count;i++) {
    const {wavelengthNm,R,T,A}=rows[i]
    between(wavelengthNm,10,1e6,'Wavelength (nm)')
    guard((!i || wavelengthNm>rows[i-1].wavelengthNm) &&
      Math.abs(wavelengthNm-(start+i*stepNm))<=tolerance,'Expected a uniform wavelength grid')
    between(R,0,1,'R')
    between(T,0,1,'T')
    between(A,0,1,'A')
    guard(Math.abs(R+T+A-1)<=1e-7,'Expected balanced R, T and A')
  }
  const width=fwhmNm/stepNm
  guard(Number.isFinite(fwhmNm) && width>=3-1e-12,'FWHM ≥ 3 × Δλ · '+(3*stepNm)+' nm')
  const support=shape==='gaussian'?4*width/Math.sqrt(8*Math.LN2):width
  // Round support outwards, without adding a sample for round-off at an integer.
  const radius=Math.ceil(support-1e-10)
  guard(2*radius<count,'Insufficient wavelength span for this FWHM')
  const weights=new Float64Array(radius+1)
  let total=1
  for (let j=1;j<=radius;j++) {
    const u=j/width
    weights[j]=shape==='gaussian'?Math.exp(-4*Math.LN2*u*u):Math.max(0,1-u)
    total+=2*weights[j]
  }
  const result=rows.map(({wavelengthNm,R,T,A},i)=>{
    const out={wavelengthNm,fwhmNm,R,T,A,readR:null,readT:null,readA:null}
    if (i<radius || i>=count-radius) return out
    let r=R,t=T,a=A
    for (let j=1;j<=radius;j++) {
      const left=rows[i-j],right=rows[i+j],w=weights[j]
      r+=w*(left.R+right.R)
      t+=w*(left.T+right.T)
      a+=w*(left.A+right.A)
    }
    out.readR=r/total
    out.readT=t/total
    out.readA=a/total
    return out
  })
  return {shape,fwhmNm,stepNm,radius,validCount:count-2*radius,
    fromNm:rows[radius].wavelengthNm,toNm:rows[count-1-radius].wavelengthNm,rows:result}
}

export function instrumentCsv({shape,rows}) {
  const keys=['wavelengthNm','fwhmNm','R','T','A','readR','readT','readA']
  return csvRows([['shape',...keys],...rows.map(row=>[shape,...keys.map(key=>row[key])])])
}
