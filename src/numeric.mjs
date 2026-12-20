// Complex amplitudes use [real, imaginary]. Positive k means loss for exp(-i ω t).
export const pi = Math.PI
export const rad = pi/180
export const unit = [1,0]
export const plus = ([a,b],[c,d]) => [a+c,b+d]
export const minus = ([a,b],[c,d]) => [a-c,b-d]
export const times = ([a,b],[c,d]) => [a*c-b*d,a*d+b*c]
export const scale = ([a,b],k) => [a*k,b*k]
export const dot = ([a,b],[c,d]) => a*c+b*d
export const cross = ([a,b],[c,d]) => b*c-a*d
export const norm = ([a,b]) => a*a+b*b
export const phase = z => norm(z) <= 1e-26 ? null : Math.atan2(z[1],z[0])/rad
export const wrap = degrees => ((degrees+180)%360+360)%360-180
export function guard(condition,message) {
  if (!condition) throw new Error(message)
}
export function between(x,min,max,label) {
  guard(Number.isFinite(x) && x>=min && x<=max, label+' ∈ ['+min+', '+max+']')
  return x
}
export function integer(x,min,max,label) {
  guard(Number.isInteger(x),label+' must be an integer')
  return between(x,min,max,label)
}
export function exact(value,keys,label,optional=[]) {
  guard(value && typeof value==='object' && !Array.isArray(value),label+' requires an object')
  for (const k of keys) guard(Object.hasOwn(value,k),label+' needs '+k)
  for (const k of Object.keys(value)) guard(keys.includes(k)||optional.includes(k),label+' unexpected field '+k)
}
export function named(x,label='Name') {
  guard(typeof x==='string' && x.trim().length && x.length<=100 && !/[\x00-\x1f\x7f]/.test(x),label+' must be 1–100 printable characters')
  return x
}
export function ratio([a,b],[c,d]) {
  const n=c*c+d*d
  guard(Number.isFinite(n) && n>1e-280,'Singular complex quotient')
  return [(a*c+b*d)/n,(b*c-a*d)/n]
}
export function root([x,y]) {
  // The passive square root has positive imaginary part in evanescent media.
  const z=Math.sqrt((Math.hypot(x,y)+Math.abs(x))/2)
  if (z===0) return [0,0]
  return x>=0 ? [z,y/(2*z)] : [Math.abs(y)/(2*z),y<0?-z:z]
}
export function uniform(a,b,n) {
  integer(n,1,100001,'Sample count')
  return Array.from({length:n},(_,i)=>i===0 ? a : i===n-1 ? b : a+(b-a)*i/(n-1))
}
export function integral(xs,ys) {
  guard(xs.length===ys.length && xs.length>1,'Need aligned samples')
  let sum=0
  for (let i=1;i<xs.length;i++) {
    guard(xs[i]>xs[i-1],'Expected increasing abscissas')
    sum+=(ys[i]+ys[i-1])*(xs[i]-xs[i-1])/2
  }
  guard(Number.isFinite(sum),'Nonfinite integral')
  return sum
}
export function stream(seed) {
  integer(seed,0,0xffffffff,'Seed')
  return ()=>{
    seed=(seed+0x6d2b79f5)>>>0
    let t=seed
    t=Math.imul(t^(t>>>15),t|1)
    t^=t+Math.imul(t^(t>>>7),t|61)
    return ((t^(t>>>14))>>>0)/4294967296
  }
}
export function gaussian(seed) {
  const next=stream(seed)
  let spare=null
  return ()=>{
    if (spare!==null) {
      const value=spare
      spare=null
      return value
    }
    const r=Math.sqrt(-2*Math.log(1-next())), a=2*pi*next()
    spare=r*Math.sin(a)
    return r*Math.cos(a)
  }
}
export function percentile(sorted,fraction) {
  const t=fraction*(sorted.length-1)
  const i=Math.floor(t)
  return sorted[i]+(sorted[Math.ceil(t)]-sorted[i])*(t-i)
}
export function finish(iterator) {
  let step=iterator.next()
  while (!step.done) step=iterator.next()
  return step.value
}
export function decimal(x,label='Number') {
  guard(typeof x==='string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(x.trim()) &&
    Number.isFinite(Number(x)),label+' is not a finite decimal')
  return Number(x)
}
