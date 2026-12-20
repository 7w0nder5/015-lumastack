import { pi, rad, guard, between, integer, unit, plus, minus, times, scale, ratio, norm, dot, cross, root, phase } from './numeric.mjs'

// Tangential field vector [E,H], with H scaled by the free-space impedance.
// TE uses [Ey,-Hx], TM uses [Ex,Hy]. No division by q at a critical angle.
function region(index,parallel,tm) {
  const epsilon=times(index,index)
  const q2=[epsilon[0]-parallel*parallel,epsilon[1]]
  const q=root(q2)
  return {epsilon,q,a:tm?ratio(q2,epsilon):unit,b:tm?epsilon:q2}
}
function medium(index,label) {
  guard(Array.isArray(index) && index.length===2,'Expected [n,k] for '+label)
  between(index[0],1e-5,100,label+' n')
  between(index[1],0,100,label+' k')
}
function transfer({q,a,b},distance) {
  const x=q[0]*distance, y=q[1]*distance
  const factor=Math.exp(-y)
  const c=Math.cos(x), s=Math.sin(x)
  // Scale cos(delta), sin(delta) by exp(-Im delta) before forming the matrix.
  // expm1 retains the very small loss term in a nearly transparent film.
  const sh=-Math.expm1(-2*y)/2, ch=1-sh
  const diagonal=[c*ch,-s*sh]
  let f
  if (Math.abs(x)+y < 1e-4) {
    const z=[x,y], z2=times(z,z)
    const sinc=plus(unit,times(z2,plus([-1/6,0],scale(z2,1/120))))
    const k=distance*factor
    f=[k*sinc[1],-k*sinc[0]]
  } else f=ratio([c*sh,-s*ch],q)
  return {diagonal,upper:times(f,a),lower:times(f,b),factor}
}
function propagate(m,e,h) {
  return [plus(times(m.diagonal,e),times(m.upper,h)),plus(times(m.lower,e),times(m.diagonal,h))]
}
function rotate(z,k) {
  return [k*z[1],-k*z[0]]
}
function cleanPower(value) {
  guard(Number.isFinite(value) && value>=-2e-8 && value<=1+2e-8,'Power balance failed, inspect the resonance or layer scales')
  return Math.max(0,Math.min(1,value))
}

// The exterior media bracket the finite films. Return conventional Fresnel
// r_p (opposite sign to the reflected tangential Ex amplitude), and r_s.
export function ray(indices,thicknessNm,wavelengthNm,angleDeg,pol,options={}) {
  const count=thicknessNm.length
  guard(indices.length===count+2 && count<=200,'Use an entrance medium, up to 200 layers and a substrate')
  guard(pol==='s' || pol==='p','Expected s or p polarization')
  between(wavelengthNm,10,1e6,'Wavelength (nm)')
  between(angleDeg,0,89.95,'Incidence (degrees)')
  const n0=indices[0], ns=indices[count+1]
  medium(n0,'Incident')
  medium(ns,'Substrate')
  guard(n0[1]===0,'The incident medium must be transparent')
  const tm=pol==='p', sign=tm?-1:1, k0=2*pi/wavelengthNm
  const c=Math.cos(angleDeg*rad), parallel=n0[0]*Math.sin(angleDeg*rad)
  const u=tm ? c : 1, v=tm ? n0[0] : n0[0]*c
  const flux0=u*v
  const qs=region(ns,parallel,tm).q
  const exitE=tm?ratio(qs,ns):unit, exitH=tm?ns:qs
  let e=exitE,h=exitH,accum=1
  const detailed=!!(options.fields || options.gradient)
  const cache=detailed?Array(count):null
  for (let j=count-1;j>=0;j--) {
    const d=between(thicknessNm[j],0,1e7,'Thickness (nm)')
    medium(indices[j+1],'Film')
    const film=region(indices[j+1],parallel,tm)
    const m=transfer(film,k0*d)
    const [a,b]=propagate(m,e,h)
    const size=Math.sqrt(Math.max(norm(a),norm(b)))
    guard(size>1e-100 && Number.isFinite(size),'Degenerate optical state')
    if (cache) cache[j]={film,m,size,bottomE:e,bottomH:h}
    e=scale(a,1/size)
    h=scale(b,1/size)
    accum*=m.factor/size
  }
  const den=plus(scale(e,v),scale(h,u))
  const r=scale(ratio(minus(scale(e,v),scale(h,u)),den),sign)
  const incident=ratio([2*flux0,0],den)
  const t=scale(incident,accum)
  const R=cleanPower(norm(r))
  const T=cleanPower(norm(t)*dot(exitE,exitH)/flux0)
  const A=cleanPower(1-R-T)
  const result={R,T,A,r,t,phaseDeg:phase(r)}
  if (!detailed) return result
  const layers=[],gradient=[]
  let alpha=incident
  let rowE=[v,0],rowH=[u,0]
  let incoming=1-R
  for (let j=0;j<count;j++) {
    const {film,m,size,bottomE,bottomH}=cache[j]
    if (options.gradient) {
      // Differentiate the unscaled physical matrix, holding the numerical
      // normalizers fixed. The prefix [v,u]·M0···M(j-1) gives δ log(t).
      const de=rotate(times(film.a,h),k0)
      const dh=rotate(times(film.b,e),k0)
      const dlog=ratio(plus(times(rowE,de),times(rowH,dh)),den)
      const dt=scale(times(t,dlog),-1)
      // The Wronskian propagates exactly. No subtraction of two large
      // reflected amplitudes behind a highly reflective entrance mirror.
      const w=minus(times(h,de),times(e,dh))
      const dr=scale(times(times(alpha,alpha),w),sign/(2*flux0))
      const dR=2*dot(r,dr),dT=2*dot(t,dt)*dot(exitE,exitH)/flux0
      guard([dR,dT,...dr,...dt].every(Number.isFinite),'Ill-conditioned thickness derivative')
      gradient.push({r:dr,t:dt,R:dR,T:dT,A:-dR-dT})
      const nextE=plus(times(rowE,m.diagonal),times(rowH,m.lower))
      const nextH=plus(times(rowE,m.upper),times(rowH,m.diagonal))
      rowE=scale(nextE,1/size)
      rowH=scale(nextH,1/size)
    }
    const nextAlpha=scale(alpha,m.factor/size)
    if (options.fields) {
      const outgoing=norm(nextAlpha)*dot(bottomE,bottomH)/flux0
      cache[j].alpha=alpha
      layers.push(cleanPower(incoming-outgoing))
      incoming=outgoing
    }
    alpha=nextAlpha
    e=bottomE
    h=bottomH
  }
  if (options.gradient) result.gradient=gradient
  if (options.fields) {
    result.layers=layers
    result.at=(layer,depthNm)=>{
      integer(layer,0,count-1,'Layer index')
      const d=thicknessNm[layer]
      between(depthNm,0,d,'Depth within film (nm)')
      const {film,alpha,size,bottomE,bottomH}=cache[layer]
      // Propagate backwards from the bottom with the partial exponential
      // factored out analytically, including when the exit field underflows.
      const m=transfer(film,k0*(d-depthNm))
      const [a,b]=propagate(m,bottomE,bottomH)
      const gain=scale(alpha,Math.exp(-k0*film.q[1]*depthNm)/size)
      const E=times(a,gain), H=times(b,gain)
      const Ez=tm ? scale(ratio(H,film.epsilon),-parallel) : [0,0]
      const intensity=norm(E)+norm(Ez)
      const flux=dot(E,H)/flux0
      const absorptionPerNm=k0*film.epsilon[1]*intensity/flux0
      guard([intensity,flux,absorptionPerNm].every(Number.isFinite),'Nonfinite field')
      return {E,H,Ez,intensity,flux,absorptionPerNm}
    }
  }
  return result
}

// Ellipsometric ratio rho = rp/rs. Delta is wrapped to [0,360) degrees.
// N,C,S are normalized Stokes coordinates and stay continuous across a wrap.
export function ellipse(rs,rp) {
  const ss=norm(rs), pp=norm(rp),total=ss+pp
  if (total<1e-24) return {psiDeg:null,deltaDeg:null,N:null,C:null,S:null}
  const C=2*dot(rp,rs)/total, S=2*cross(rp,rs)/total
  const deltaDeg=Math.min(ss,pp)<1e-24 ? null : (Math.atan2(S,C)/rad+360)%360
  return {psiDeg:Math.atan2(Math.sqrt(pp),Math.sqrt(ss))/rad,deltaDeg,N:(ss-pp)/total,C,S}
}
export function analyze(indices,thicknessNm,wavelengthNm,angleDeg,options={}) {
  const s=ray(indices,thicknessNm,wavelengthNm,angleDeg,'s',options)
  const p=ray(indices,thicknessNm,wavelengthNm,angleDeg,'p',options)
  const mean={R:(s.R+p.R)/2,T:(s.T+p.T)/2,A:(s.A+p.A)/2}
  if (options.fields) {
    mean.layers=s.layers.map((x,i)=>(x+p.layers[i])/2)
    mean.at=(layer,depthNm)=>{
      const a=s.at(layer,depthNm),b=p.at(layer,depthNm)
      return {intensity:(a.intensity+b.intensity)/2,flux:(a.flux+b.flux)/2,
        absorptionPerNm:(a.absorptionPerNm+b.absorptionPerNm)/2}
    }
  }
  if (options.gradient) mean.gradient=s.gradient.map((x,i)=>{
    const y=p.gradient[i]
    return {R:(x.R+y.R)/2,T:(x.T+y.T)/2,A:(x.A+y.A)/2}
  })
  return {wavelengthNm,angleDeg,s,p,mean,...ellipse(s.r,p.r)}
}
