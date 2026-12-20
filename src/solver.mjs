import { guard, integer } from './numeric.mjs'

const zeros=n=>Array(n).fill(0)
const square=n=>Array.from({length:n},()=>zeros(n))
const inner=(a,b)=>a.reduce((s,v,j)=>s+v*b[j],0)

// Linearization rows contain residual and derivative in the same units.
// Each column of J is scaled by its bounded parameter range.
function normal(rows,span) {
  const n=span.length,H=square(n),g=zeros(n)
  for (const {residual,jacobian} of rows) {
    for (let i=0;i<n;i++) {
      const a=jacobian[i]*span[i]
      g[i]+=a*residual
      for (let k=0;k<=i;k++) H[i][k]+=a*jacobian[k]*span[k]
    }
  }
  for (let i=0;i<n;i++) for (let j=0;j<i;j++) H[j][i]=H[i][j]
  guard([...g,...H.flat()].every(Number.isFinite),'Invalid least-squares system')
  return {H,g}
}
function choleskySolve(A,b) {
  const n=b.length, L=square(n), x=b.slice()
  for (let i=0;i<n;i++) {
    for (let j=0;j<=i;j++) {
      let v=A[i][j]
      for (let k=0;k<j;k++) v-=L[i][k]*L[j][k]
      if (i===j) {
        guard(v>0 && Number.isFinite(v),'Ill-conditioned damped step')
        L[i][i]=Math.sqrt(v)
      } else L[i][j]=v/L[j][j]
    }
    for (let j=0;j<i;j++) x[i]-=L[i][j]*x[j]
    x[i]/=L[i][i]
  }
  for (let i=n-1;i>=0;i--) {
    for (let j=i+1;j<n;j++) x[i]-=L[j][i]*x[j]
    x[i]/=L[i][i]
  }
  return x
}

// Symmetric Jacobi rotation. Used for diagnostics, never to form the step.
export function information(rows,n) {
  const {H}=normal(rows,Array(n).fill(1)),vectors=square(n)
  for (let i=0;i<n;i++) vectors[i][i]=1
  for (let iteration=0;iteration<80*n*n;iteration++) {
    let max=0,p=0,q=0
    for (let i=0;i<n;i++) for (let j=i+1;j<n;j++) if (Math.abs(H[i][j])>max) {
      max=Math.abs(H[i][j])
      p=i
      q=j
    }
    if (max<=1e-15*Math.max(...H.map((r,i)=>Math.abs(r[i])))) break
    const a=H[p][p],b=H[p][q],d=H[q][q]
    const angle=.5*Math.atan2(2*b,d-a)
    const c=Math.cos(angle),s=Math.sin(angle)
    for (let j=0;j<n;j++) {
      if (j!==p && j!==q) {
        const u=H[p][j],v=H[q][j]
        H[p][j]=H[j][p]=c*u-s*v
        H[q][j]=H[j][q]=s*u+c*v
      }
      const u=vectors[j][p],v=vectors[j][q]
      vectors[j][p]=c*u-s*v
      vectors[j][q]=s*u+c*v
    }
    H[p][p]=c*c*a-2*s*c*b+s*s*d
    H[q][q]=s*s*a+2*s*c*b+c*c*d
    H[p][q]=H[q][p]=0
  }
  const eig=H.map((r,i)=>Math.max(0,r[i]))
  const peak=Math.max(...eig)
  const rank=eig.filter(x=>x>peak*1e-12).length
  const condition=rank===n?Math.sqrt(peak/Math.min(...eig)):null
  const covariance=rank===n?vectors.map(u=>vectors.map(v=>inner(u,v.map((x,i)=>x/eig[i])))):null
  return {rank,condition,covariance,standardErrorsNm:covariance?.map((r,i)=>Math.sqrt(r[i]))??null}
}

const bases=[2,3,5,7,11,13,17,19,23,29,31,37,41,43,47,53]
function radical(k,base) {
  let f=1,u=0
  while (k>0) {
    f/=base
    u+=f*(k%base)
    k=Math.floor(k/base)
  }
  return u
}
function cost(rows) {
  const sum=rows.reduce((s,r)=>s+r.residual**2,0)
  guard(Number.isFinite(sum),'Nonfinite objective')
  return sum
}

// Bound-constrained damped least squares. Work is yielded between evaluations.
// The first start is the supplied setting. Subsequent starts are deterministic.
export function *minimize(evaluate,bounds,initial,options={}) {
  const {starts=4,iterations=40}=options
  integer(starts,1,32,'Starts')
  integer(iterations,1,200,'Iteration limit')
  const n=bounds.length
  integer(n,1,16,'Variables')
  const low=bounds.map(x=>x.minNm),high=bounds.map(x=>x.maxNm)
  const span=high.map((x,i)=>x-low[i])
  guard(initial.length===n && initial.every((x,i)=>x>=low[i] && x<=high[i] && span[i]>0),'Initial setting outside bounds')
  let evaluations=0,best=null
  const runs=[]
  for (let k=0;k<starts;k++) {
    let x=k===0 ? initial.slice() : low.map((a,i)=>a+span[i]*(n===1 ? (k-.5)/(starts-1) : radical(k,bases[i])))
    let rows=evaluate(x),ss=cost(rows),damping=.002
    evaluations++
    const history=[ss]
    let reason='iteration limit'
    for (let iter=0;iter<iterations;iter++) {
      yield (k+iter/iterations)/starts
      if (ss<=1e-26) { reason='zero residual'; break }
      const {H,g}=normal(rows,span)
      const free=g.map((v,i)=>!((x[i]===low[i] && v>0)||(x[i]===high[i] && v<0)))
      const peak=Math.max(...H.map((r,i)=>r[i]))
      if (peak===0 || !free.some(Boolean)) { reason='stationary'; break }
      const step=choleskySolve(H.map((row,i)=>row.map((v,j)=>{
        if (!(free[i]&&free[j])) return i===j?1:0
        return i===j ? v+damping*Math.max(v,peak*1e-8) : v
      })),g.map((v,i)=>free[i]?-v:0))
      const trial=x.map((v,i)=>Math.max(low[i],Math.min(high[i],v+span[i]*step[i])))
      if (trial.every((v,i)=>Math.abs(v-x[i])<=1e-11*span[i])) { reason='small step'; break }
      const next=evaluate(trial)
      const score=cost(next)
      evaluations++
      if (score<ss) {
        const delta=ss-score
        x=trial
        ss=score
        rows=next
        damping=Math.max(1e-9,damping*.32)
        history.push(ss)
        if (delta<=1e-12*ss) { reason='small improvement';break }
      } else {
        damping*=8
        if (damping>1e12) { reason='damped step stalled'; break }
      }
    }
    const hitBound=x.map((v,i)=>Math.min(v-low[i],high[i]-v)<=span[i]*1e-8)
    const run={valuesNm:x,sumSquares:ss,reason,hitBound,history}
    runs.push(run)
    if (!best || ss<best.sumSquares) best=run
  }
  return {...best,runs,evaluations}
}
