// Batch harness for the independently synthesized optical measurements.
// Read the generated grid and signals on stdin, fit with the production solver.
import { readFileSync } from 'node:fs'
import { compile } from '../src/project.mjs'
import { oxideReference } from '../src/measurement.mjs'
import { fitThickness } from '../src/fit.mjs'
import { guard } from '../src/numeric.mjs'

const {grid,sigma,trials}=JSON.parse(readFileSync(0,'utf8'))
const m=compile(oxideReference())
const results=trials.map(signals=>{
  guard(signals.length===grid.length,'Mismatched data')
  const data=grid.flatMap(([wavelengthNm,angleDeg,role],i)=>
    ['psiDeg','deltaDeg'].map((channel,k)=>({wavelengthNm,angleDeg,role,channel,sigma:sigma[k],value:signals[i][k]})))
  const r=fitThickness(m,data,{starts:1,iterations:30})
  guard(r.fullRank && r.information.standardErrorsNm && !r.solution.hitBound[0],'Unidentified or bound-limited retrieval')
  return [r.solution.valuesNm[0],r.information.standardErrorsNm[0],r.train.standardizedRms,r.check.standardizedRms]
})
process.stdout.write(JSON.stringify(results)+'\n')
