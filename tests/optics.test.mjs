import test from 'node:test'
import assert from 'node:assert/strict'
import { plus,minus,times,scale,ratio,norm,root,pi,rad,stream,uniform,integral } from '../src/numeric.mjs'
import { ray, analyze, ellipse } from '../src/optics.mjs'
const near=(a,b,tol=1e-11)=>assert.ok(Math.abs(a-b)<tol,a+' ≠ '+b)
const complex=(a,b,tol=1e-11)=>near(Math.sqrt(norm(minus(a,b))),0,tol)
const air=[1,0],glass=[1.5,0],metal=[.16,3.2]
const stack=[air,[1.46,0],[.15,3.5],[1.7,.2],[2.1,.5]],d=[255,33,44]
const pols=['s','p']

test('passive square root preserves the small extinction term',()=>{
  for (const z of [[-1,0],[1,0],[-106,1e-15],[1.2,1e-13],[0,0],[5,4]]) {
    const q=root(z)
    assert.ok(q[0]>=0 && q[1]>=0)
    complex(times(q,q),z)
    near(times(q,q)[1],z[1],1e-14)
  }
  assert.throws(()=>ratio(air,[0,0]),/Singular/)
})
test('normal-incidence uncoated glass and opposite reflected p basis',()=>{
  const row=analyze([air,glass],[],550,0)
  complex(row.s.r,[-.2,0])
  complex(row.p.r,[.2,0])
  near(row.mean.R,.04)
  near(row.mean.T,.96)
  near(row.psiDeg,45)
  near(row.deltaDeg,180)
})
test('ellipsometry handles phase wrapping, nulls and normalized coordinates',()=>{
  assert.equal(ellipse([0,0],[0,0]).psiDeg,null)
  assert.equal(ellipse([.2,0],[0,0]).deltaDeg,null)
  const {N,C,S,deltaDeg}=ellipse(air,[0,-1])
  near(deltaDeg,270)
  near(N*N+C*C+S*S,1)
})
test('Brewster angle suppresses p only',()=>{
  const x=analyze([air,glass],[],532,Math.atan(1.5)/rad)
  near(x.p.R,0,1e-28)
  assert.ok(x.s.R>.1)
  assert.equal(x.p.phaseDeg,null)
  assert.equal(x.deltaDeg,null)
})
test('total internal reflection has unit amplitude and zero transmitted power',()=>{
  for (const pol of pols) {
    const r=ray([glass,air],[],500,51,pol)
    near(r.R,1)
    near(r.T,0)
    assert.ok(norm(r.t)>0)
  }
})
test('tunnelling across an evanescent gap decays with gap width',()=>{
  for (const pol of pols) {
    const r=[0,30,100,500,5000].map(z=>ray([glass,air,glass],[z],630,52,pol,{fields:true}))
    assert.ok(r.slice(1).every((a,i)=>a.T<r[i].T))
    r.forEach(a=>near(a.R+a.T,1))
    near(r[0].T,1)
    near(r.at(-1).T,0)
  }
})
test('critical-angle film retains the finite sinc limit on both sides',()=>{
  const theta=30,edge=[2*Math.sin(theta*rad),0]
  for (const pol of pols) {
    const at=x=>ray([[2,0],[edge[0]+x,0],glass],[140],515,theta,pol,{fields:true,gradient:true})
    const r=at(0)
    near(r.T,(at(-1e-7).T+at(1e-7).T)/2)
    near(r.at(0,70).flux,r.T)
    assert.ok(Math.abs(r.gradient[0].T)>1e-6)
  }
})
test('complex substrate power includes the correct oblique admittance',()=>{
  const ns=[1.65,.28],theta=54*rad, q=root(minus(times(ns,ns),[Math.sin(theta)**2,0]))
  for (const pol of pols) {
    const v=ray([air,ns],[],505,54,pol)
    const y=pol==='s'?q:ratio(times(ns,ns),q)
    const a=Math.cos(theta)**(pol==='s'?1:-1)
    near(v.R,norm(ratio(minus([a,0],y),plus([a,0],y))))
    near(v.R+v.T,1)
  }
})
test('finite single layer agrees with the Airy reflection formula',()=>{
  const n=1.94,film=[n,0],wl=445
  const a=(1-n)/(1+n),b=(n-1.5)/(n+1.5)
  for (const thickness of [0,1e-5,45,232,1725]) {
    const phase=4*pi*n*thickness/wl, echo=scale([Math.cos(phase),Math.sin(phase)],b)
    const r=ratio(plus([a,0],echo),plus(air,scale(echo,a)))
    complex(ray([air,film,glass],[thickness],wl,0,'s').r,r)
  }
})
test('quarter-wave layer eliminates normal-incidence reflection',()=>{
  const n=Math.sqrt(1.5)
  for (const pol of pols) near(ray([air,[n,0],glass],[600/(4*n)],600,0,pol).R,0,1e-28)
})
test('DBR center reflectance agrees with admittance recursion for up to 200 films',()=>{
  for (const pairs of [1,3,8,30,100]) {
    const index=Array.from({length:2*pairs},(_,i)=>[i%2?1.44:2.3,0])
    const s=ray([air,...index,glass],index.map(([n])=>632/(4*n)),632,0,'s',{fields:true})
    const Y=1.5*(2.3/1.44)**(2*pairs)
    near(s.R,((1-Y)/(1+Y))**2)
    near(s.layers.reduce((a,b)=>a+b,0),0)
  }
})
test('zero thickness and like-material splits leave complex amplitudes unchanged',()=>{
  for (const pol of pols) {
    const a=ray([air,metal,glass],[41],475,70,pol)
    const b=ray([air,glass,metal,metal,glass],[0,31,10],475,70,pol)
    complex(a.r,b.r)
    complex(a.t,b.t)
  }
})
test('arbitrarily opaque films retain the incident surface and skin depth',()=>{
  for (const pol of pols) {
    const a=ray([air,metal,glass],[1e7],488,51,pol,{fields:true,gradient:true})
    const b=ray([air,metal],[],488,51,pol)
    complex(a.r,b.r)
    near(a.T,0)
    near(a.layers[0],a.A)
    const i=a.at(0,0)
    assert.ok(i.intensity>a.at(0,35).intensity && i.absorptionPerNm>0)
    near(a.at(0,1e7).intensity,0)
    near(a.gradient[0].R,0)
  }
})
test('local absorption density integrates to each lost power fraction',()=>{
  const x=analyze(stack,d,580,58,{fields:true})
  for (const a of [x.s,x.p,x.mean]) {
    near(a.layers.reduce((s,r)=>s+r),a.A)
    d.forEach((length,j)=>{
      const z=uniform(0,length,1201)
      const absorption=integral(z,z.map(x=>a.at(j,x).absorptionPerNm))
      near(absorption,a.layers[j],4e-8)
      near(a.at(j,0).flux-a.at(j,length).flux,a.layers[j])
    })
  }
})
test('both tangential field components remain continuous',()=>{
  for (const pol of pols) {
    const r=ray(stack,d,635,72,pol,{fields:true})
    for (let i=0;i<d.length-1;i++) for (const key of ['E','H'])
      complex(r.at(i,d[i])[key],r.at(i+1,0)[key])
    assert.throws(()=>r.at(1,-.01))
    assert.throws(()=>r.at(3,0))
  }
})
test('reference point from independent tmm 0.2.0 includes longitudinal TM component',()=>{
  const x=analyze(stack,d,580,58,{fields:true})
  near(x.s.R,.92040724316672)
  near(x.p.T,.12334197413225166)
  near(x.p.at(1,10).absorptionPerNm,.0027950555310010086)
  complex(x.p.at(1,10).Ez,[-.05721813703458599,-.045163578518392464])
  near(x.deltaDeg,180+.8872960458377126/rad)
})
test('all analytic thickness derivatives match central differences for a lossy stack',()=>{
  for (const pol of pols) {
    const result=ray(stack,d,580,58,pol,{gradient:true})
    for (let j=0;j<d.length;j++) {
      const h=1e-4
      const perturbed=step=>ray(stack,d.map((x,i)=>i===j?x+step:x),580,58,pol)
      const a=perturbed(h),b=perturbed(-h),g=result.gradient[j]
      for (const key of ['r','t']) complex(scale(minus(a[key],b[key]),1/(2*h)),g[key],1e-9)
      for (const key of ['R','T','A']) near((a[key]-b[key])/(2*h),g[key],1e-9)
    }
  }
})
test('reciprocal lossy stacks agree from opposite transparent ports at matched transverse momentum',()=>{
  const u=stream(105)
  for (let k=0;k<100;k++) {
    const n=[air,...Array.from({length:5},()=>[1+u()*2,u()*.21]),glass]
    const d=n.slice(1,-1).map(()=>u()*350),a=80*u()
    const b=Math.asin(Math.sin(a*rad)/1.5)/rad
    for (const pol of pols) near(ray(n,d,588,a,pol).T,ray([...n].reverse(),[...d].reverse(),588,b,pol).T)
  }
})
test('invalid optical geometry fails before producing power data',()=>{
  for (const args of [
    [[air],[],500,0,'s'], [[metal,glass],[],500,0,'p'], [[air,[2,-1]],[],500,0,'s'],
    [[air,glass],[],0,0,'s'], [[air,glass],[],500,90,'p'], [[air,glass],[],500,30,'S'],
    [[air,glass,air],[-50],610,20,'s'], [[air,glass],[],NaN,30,'s']
  ]) assert.throws(()=>ray(...args))
})
