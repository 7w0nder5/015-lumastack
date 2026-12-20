import { between,exact,finish,guard,integer } from './numeric.mjs'
import { choice,compile } from './project.mjs'
import { fitSteps } from './fit.mjs'

// Only one assumption changes at a time. Roles, weights, free thicknesses,
// starting settings and search effort are held constant for the two fits.
export function variant(project,data,change) {
  choice(change?.kind,['film','substrate','angle'],'Perturbation')
  if (change.kind==='angle') {
    exact(change,['kind','offsetDeg'],'Angle change')
    const offset=between(change.offsetDeg,-10,10,'Angle offset (degrees)')
    guard(offset!==0,'Use a nonzero angle offset')
    return {project,data:data.map(row=>({...row,angleDeg:row.angleDeg+offset}))}
  }
  if (change.kind==='substrate') {
    exact(change,['kind','material'],'Substrate change')
    guard(project.substrate!==change.material,'Choose another substrate')
    return {project:{...project,substrate:change.material},data}
  }
  exact(change,['kind','layer','material'],'Film change')
  const j=integer(change.layer,1,project.layers.length,'Film number')-1
  guard(project.layers[j].material!==change.material,'Choose another film material')
  const layers=project.layers.map((r,i)=>i===j?{...r,material:change.material}:r)
  return {project:{...project,layers},data}
}
export function *alternativeSteps(model,data,change,options) {
  const input=variant(model.project,data,change)
  return yield* fitSteps(compile(input.project),input.data,options)
}
export function comparison(original,alternative,change) {
  const comparable=original.fullRank && alternative.fullRank
  const shiftsNm=comparable?alternative.solution.valuesNm.map((d,i)=>d-original.solution.valuesNm[i]):null
  return {change,shiftsNm,original,alternative}
}
export function compareFits(model,data,change,options={}) {
  const original=finish(fitSteps(model,data,options))
  const alternative=finish(alternativeSteps(model,data,change,options))
  return comparison(original,alternative,change)
}
