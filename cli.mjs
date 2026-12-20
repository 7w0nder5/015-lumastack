#!/usr/bin/env node
import { readFileSync,statSync } from 'node:fs'
import { decimal,finish,guard } from './src/numeric.mjs'
import { compile,parseProject,point } from './src/project.mjs'
import { materials,material,opticalIndex,rangeOf,importTable } from './src/materials.mjs'
import { presets,example } from './src/examples.mjs'
import { spectrum,spectrumCsv,spectralSummary,profile,profileCsv,windowPlate,numericCsv,angleMap,mapCsv } from './src/spectra.mjs'
import { phaseTrace,sensor,detector,parseSource } from './src/applications.mjs'
import { evaluateDesign,audit,optimize,tolerances,review } from './src/design.mjs'
import { fitThickness,parseMeasurements,measurementsCsv,scanSteps } from './src/fit.mjs'
import { readVase } from './src/measurement.mjs'
import { calibrate } from './src/calibration.mjs'
import { compareFits } from './src/comparison.mjs'
import { instrument,instrumentCsv } from './src/instrument.mjs'

const usage=[
  'LumaStack · single-project commands use a JSON file as PROJECT.',
  'node cli.mjs examples | project ID | library | index KEY NM',
  'node cli.mjs material KEY NAME NK_CSV',
  'node cli.mjs inspect|spectrum|targets PROJECT',
  'node cli.mjs point|field|field-csv PROJECT NM [optional angle for point, samples per layer for field]',
  'node cli.mjs map PROJECT FROM_DEG TO_DEG STEPS R|T|A',
  'node cli.mjs phase PROJECT s|p r|t',
  'node cli.mjs instrument|instrument-csv PROJECT FWHM_NM gaussian|triangle',
  'node cli.mjs window PROJECT EXIT_N SINGLE_PASS_POWER',
  'node cli.mjs sensor PROJECT NM FROM_DEG TO_DEG STEPS DELTA_N',
  'node cli.mjs detector|detector-csv PROJECT CONFIG [IRRADIANCE_CSV]',
  'node cli.mjs check PROJECT [SUBDIVISIONS]',
  'node cli.mjs review|review-csv PROJECT SUBDIVISIONS OFFSET_FRACTION',
  'node cli.mjs design|optimized PROJECT [SEARCH_CONFIG]',
  'node cli.mjs process|process-csv PROJECT PROCESS_CONFIG',
  'node cli.mjs fit|fitted|fit-csv PROJECT MEASUREMENTS [SEARCH_CONFIG]',
  'node cli.mjs compare PROJECT MEASUREMENTS CHANGE_CONFIG [SEARCH_CONFIG]',
  'node cli.mjs scan PROJECT MEASUREMENTS COUNT',
  'node cli.mjs vase FILE FROM_NM TO_NM HOLDOUT_DEG DELTA_SIGN',
  'node cli.mjs calibrate|calibrated COUNTS_CSV [MIN_REFERENCE_SNR]',
  'spectrum, map, phase, window, scan, vase, calibrated and -csv commands emit CSV. Others emit JSON.',
  'optimized and fitted output a project. Exit 1 for failed check, 2 for invalid inputs or calculations.'
].join('\n')

function read(path) {
  const stat=statSync(path)
  guard(stat.isFile() && stat.size<=8*1024*1024,'Use a file up to 8 MiB')
  return readFileSync(path,'utf8').replace(/^\uFEFF/,'')
}
function run([op,...args]) {
  const count=(n,max=n)=>guard(args.length>=n && args.length<=max,'Invalid arguments for '+op+'. See --help.')
  const num=i=>decimal(args[i],'Argument '+(i+1))
  const json=i=>JSON.parse(read(args[i]))
  if (!op || op==='--help') return usage
  if (op==='examples') { count(0); return presets }
  if (op==='project') { count(1); return example(args[0]) }
  if (op==='library') {
    count(0)
    return Array.from(materials().values(),m=>({key:m.key,name:m.name,rangeNm:rangeOf(m.model),source:m.source,refs:m.refs}))
  }
  if (op==='index') {
    count(2)
    const [n,k]=opticalIndex(material(materials(),args[0]),num(1))
    return {key:args[0],wavelengthNm:num(1),n,k}
  }
  if (op==='material') { count(3); return importTable(read(args[2]),args[0],args[1]) }
  if (op==='calibrate' || op==='calibrated') {
    count(1,2)
    const report=calibrate(read(args[0]),args.length===2?num(1):10)
    if (op==='calibrate') return report
    guard(report.accepted>0,'No usable rows. Inspect the calibrate report.')
    if (report.rejected) process.stderr.write('Excluded '+report.rejected+' rows. See calibrate for details.\n')
    return measurementsCsv(report.data)
  }
  if (op==='vase') {
    count(5)
    const {data}=readVase(read(args[0]),{fromNm:num(1),toNm:num(2),checkDeg:num(3),deltaSign:num(4)})
    return measurementsCsv(data)
  }
  const model=()=>compile(parseProject(read(args[0])))
  const observations=()=>parseMeasurements(read(args[1]))
  switch (op) {
    case 'inspect': {
      count(1)
      const m=model()
      return {name:m.project.name,sweep:m.project.sweep,rangeNm:m.rangeNm,
        thicknessNm:m.thicknessNm,summary:spectralSummary(spectrum(m))}
    }
    case 'spectrum': count(1); return spectrumCsv(spectrum(model()))
    case 'point': count(2,3); return point(model(),num(1),args.length===3?num(2):undefined,{fields:true,gradient:true})
    case 'field':
    case 'field-csv': {
      count(2,3)
      const result=profile(model(),num(1),args.length===3?num(2):61)
      return op==='field'?result:profileCsv(result)
    }
    case 'map': {
      count(5)
      const m=model()
      return mapCsv(angleMap(m,{fromDeg:num(1),toDeg:num(2),angles:num(3),quantity:args[4],
        polarization:m.project.sweep.polarization}))
    }
    case 'phase': count(3); return numericCsv(phaseTrace(spectrum(model()),args[1],args[2]))
    case 'instrument':
    case 'instrument-csv': {
      count(3)
      const result=instrument(spectrum(model()),num(1),args[2])
      return op==='instrument'?result:instrumentCsv(result)
    }
    case 'window': count(3); return numericCsv(windowPlate(model(),num(1),num(2)))
    case 'sensor': {
      count(6)
      const m=model()
      return sensor(m,{wavelengthNm:num(1),fromDeg:num(2),toDeg:num(3),angles:num(4),deltaN:num(5),
        polarization:m.project.sweep.polarization})
    }
    case 'detector':
    case 'detector-csv': {
      count(2,3)
      const config=json(1)
      if (args.length===3) config.source={type:'table',data:parseSource(read(args[2]))}
      const result=detector(model(),config)
      return op==='detector'?result:numericCsv(result.rows)
    }
    case 'targets': count(1); return evaluateDesign(model())
    case 'review':
    case 'review-csv': {
      count(3)
      const report=review(model(),{subdivisions:num(1),offset:num(2)})
      return op==='review'?report:numericCsv(report.bands.flatMap(b=>b.rows))
    }
    case 'check': {
      count(1,2)
      const m=model(),result=audit(m,m.thicknessNm,args.length===2?num(1):8)
      guard(result.pass!==null,'Check needs a minimum or maximum target')
      if (!result.pass) process.exitCode=1
      return result
    }
    case 'design':
    case 'optimized': {
      count(1,2)
      const report=optimize(model(),args.length===2?json(1):{})
      return op==='design'?report:report.project
    }
    case 'process':
    case 'process-csv': {
      count(2)
      const report=tolerances(model(),json(1))
      return op==='process'?report:numericCsv(report.rows)
    }
    case 'scan': count(3); return numericCsv(finish(scanSteps(model(),observations(),num(2))))
    case 'compare': {
      count(3,4)
      return compareFits(model(),observations(),json(2),args.length===4?json(3):{})
    }
    case 'fit':
    case 'fitted':
    case 'fit-csv': {
      count(2,3)
      const report=fitThickness(model(),observations(),args.length===3?json(2):{})
      if (op==='fitted') guard(report.fullRank,'Rank-deficient fit. Inspect the fit report and revise variables.')
      return op==='fit'?report:op==='fitted'?report.project:measurementsCsv(report.rows,true)
    }
    default: throw new Error('Unknown command. See --help.')
  }
}
try {
  const output=run(process.argv.slice(2))
  const result=typeof output==='string'?output:JSON.stringify(output,(_,x)=>{
    guard(typeof x!=='number' || Number.isFinite(x),'Nonfinite result')
    return x
  },2)
  process.stdout.write(result+(result.endsWith('\n')?'':'\n'))
} catch (err) {
  process.stderr.write('LumaStack · '+err.message+'\n')
  process.exitCode=2
}
