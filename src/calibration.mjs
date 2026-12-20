import { between, decimal, guard, gaussian, uniform } from './numeric.mjs'
import { choice, compile, changeThickness, point } from './project.mjs'
import { example } from './examples.mjs'
import { readCsv } from './materials.mjs'
import { csvRows } from './spectra.mjs'
import { measurementsCsv, observable } from './fit.mjs'

// Counts must already share gain, integration time, geometry and wavelength.
// A single dark reading occurs in both numerator and denominator.
export const countHeader='wavelengthNm,angleDeg,channel,sample,dark,reference,standard,sampleSigma,darkSigma,referenceSigma,standardSigma,saturation,role'
const columns=countHeader.split(',')
const channels=['R','T','Rs','Rp','Ts','Tp']
export function calibrate(text,minimumSnr=10) {
  between(minimumSnr,1,1e6,'Minimum reference SNR')
  const seen=new Set(),data=[],issues=[]
  const records=readCsv(text,countHeader,12000).map((fields,i)=>{
    const line=i+2
    const raw=Object.fromEntries(columns.map((name,j)=>[name,
      name==='channel'||name==='role'?fields[j]:decimal(fields[j],name+' on line '+line)]))
    const {wavelengthNm,angleDeg,channel,role,sample,dark,reference,standard,sampleSigma,darkSigma,
      referenceSigma,standardSigma,saturation}=raw
    choice(channel,channels,'Power channel on line '+line)
    choice(role,['fit','check'],'Role on line '+line)
    between(wavelengthNm,10,1e6,'Wavelength on line '+line)
    between(angleDeg,0,89.95,'Angle on line '+line)
    between(standard,1e-12,1,'Reference fraction on line '+line)
    between(standardSigma,0,1,'Standard uncertainty on line '+line)
    between(saturation,1,1e12,'Saturation on line '+line)
    for (const x of [sample,dark,reference]) between(x,0,1e12,'Count on line '+line)
    for (const x of [sampleSigma,darkSigma,referenceSigma]) between(x,1e-10,1e12,'Count uncertainty on line '+line)
    const key=[wavelengthNm,angleDeg,channel].join('/')
    guard(!seen.has(key),'Duplicate reading '+key+' on line '+line)
    seen.add(key)
    const b=reference-dark
    const snr=b/Math.hypot(referenceSigma,darkSigma)
    const reject=reason=>{
      issues.push({line,wavelengthNm,angleDeg,channel,role,reason})
      return {line,raw,snr,reason}
    }
    if (Math.max(sample,dark,reference)>=saturation) return reject('saturation')
    if (b<=0) return reject('reference')
    if (snr<minimumSnr) return reject('snr')
    const ratio=(sample-dark)/b
    const value=standard*ratio
    if (!(value>=0 && value<=1)) return reject('range')
    const scale=standard/b
    const components={
      sample:scale*sampleSigma,
      dark:scale*(ratio-1)*darkSigma,
      reference:-scale*ratio*referenceSigma,
      standard:ratio*standardSigma
    }
    const sigma=Math.hypot(...Object.values(components))
    if (!(sigma>=1e-10 && sigma<=1e6)) return reject('uncertainty')
    const observation={wavelengthNm,angleDeg,channel,value,sigma,role}
    data.push(observation)
    return {line,raw,snr,components,observation}
  })
  if (data.length) measurementsCsv(data)
  return {minimumSnr,accepted:data.length,rejected:issues.length,issues,data,records}
}

// A small, deterministic reflectometer exercise with four bad channels.
// The standard is illustrative. Count noise is independent between rows.
export function countExample() {
  const model=compile(changeThickness(example('oxide'),[103.4]))
  const noise=gaussian(15380),rows=[]
  for (const angle of [0,35,58]) for (const nm of uniform(400,900,51)) {
    const channel='R',standard=.92,standardSigma=.0006
    const dark=240,beam=42000*(1-.35*((nm-650)/250)**2)
    const sample=observable(point(model,nm,angle),channel)*beam/standard
    const line=[nm,angle,channel,dark+sample+noise()*19,dark+noise()*4,dark+beam+noise()*25,
      standard+noise()*standardSigma,19,4,25,standardSigma,65535,angle===58?'check':'fit']
    if (angle===0 && nm===400) line[5]=65535
    if (angle===0 && nm===410) line[5]=line[4]+30
    if (angle===35 && nm===890) line[3]=line[4]-1
    if (angle===58 && nm===900) line[5]=line[4]
    rows.push(line)
  }
  return csvRows([columns,...rows])
}
