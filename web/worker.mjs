import { compile } from '../src/project.mjs'
import { mapSteps,sweepSteps,spectrum,windowPlate } from '../src/spectra.mjs'
import { evaluateDesign,designSteps,toleranceSteps,reviewSteps } from '../src/design.mjs'
import { fitSteps,scanSteps } from '../src/fit.mjs'
import { alternativeSteps } from '../src/comparison.mjs'
import { detectorSteps,sensorSteps } from '../src/applications.mjs'

// The same static, CSP-hashed script runs inside a disposable dedicated worker.
// Only plain projects and arguments cross the boundary, never executable text.
function *prepare(model) {
  const rows=yield* sweepSteps(model)
  const targetReport=model.targets.length?evaluateDesign(model):null
  return {rows,targetReport}
}
function *design(model,config) {
  const report=yield* designSteps(model,config)
  return {report,updated:spectrum(compile(report.project))}
}
function *plate(model,exitN,oneWayPower) {
  yield 0
  return windowPlate(model,exitN,oneWayPower)
}
const jobs=new Map([['prepare',prepare],['plate',plate],['map',mapSteps],['design',design],['process',toleranceSteps],['review',reviewSteps],
  ['fit',fitSteps],['alternative',alternativeSteps],['scan',scanSteps],['detector',detectorSteps],['sensor',sensorSteps]])
export function serve() {
  self.onmessage=event=>{
    try {
      const {name,project,args}=event.data
      const task=jobs.get(name)
      if (!task) throw Error('Unknown analysis')
      const iterator=task(compile(project),...args)
      let last=0
      for (;;) {
        const step=iterator.next()
        if (step.done) {
          self.postMessage({result:step.value})
          return
        }
        const time=performance.now()
        if (time-last>=60) {
          last=time
          self.postMessage({progress:step.value})
        }
      }
    } catch (error) {
      self.postMessage({error:error.message})
    }
  }
}
