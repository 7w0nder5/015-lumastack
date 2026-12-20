import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { parseProject } from '../src/project.mjs'
import { parseMeasurements } from '../src/fit.mjs'

const cwd=fileURLToPath(new URL('../',import.meta.url))
const ex=name=>'examples/'+name+'.json'
const fixture=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
function run(args,status=0) {
  const r=spawnSync(process.execPath,['cli.mjs',...args],{encoding:'utf8',cwd,maxBuffer:8*1024*1024})
  assert.ifError(r.error)
  assert.equal(r.status,status,args.join(' ')+' '+r.stderr)
  if (status===2) {
    assert.equal(r.stdout,'')
    assert.match(r.stderr,/LumaStack/)
  }
  return r
}
const json=(...args)=>JSON.parse(run(args).stdout)
function csv(args,count) {
  const lines=run(args).stdout.trim().split('\n')
  const columns=lines[0].split(',')
  assert.equal(lines.length,count+1)
  assert.equal(new Set(columns).size,columns.length)
  for (const line of lines.slice(1)) {
    assert.equal(line.split(',').length,columns.length)
    assert.doesNotMatch(line,/Infinity|NaN|undefined/)
  }
  return columns
}
test('help and the ten built-in example projects are available without installation',()=>{
  assert.match(run(['--help']).stdout,/LumaStack/)
  const examples=json('examples')
  assert.equal(examples.length,10)
  for (const {id} of examples) {
    const p=json('project',id)
    const saved=parseProject(fixture(ex(id)))
    assert.equal(p.name,saved.name)
    assert.equal(p.layers.length,saved.layers.length)
    p.layers.forEach(({thicknessNm},i)=>assert.ok(Math.abs(saved.layers[i].thicknessNm-thicknessNm)<1e-9))
  }
})
test('material import and lookup preserve extinction coefficients',()=>{
  assert.equal(json('library').length,18)
  assert.ok(json('index','gold','633').k>1)
  const imported=json('material','newFilm','Film 15','examples/custom-index.csv')
  assert.deepEqual(imported.model.data[1],[550,2.04,.003])
})
test('single-wavelength and depth reports expose layer analytics',()=>{
  const x=json('point',ex('detector'),'650','45')
  assert.equal(x.mean.layers.length,3)
  assert.equal(x.s.gradient.length,3)
  const field=json('field',ex('detector'),'650','5')
  assert.equal(field.rows.length,15)
  assert.ok(csv(['field-csv',ex('detector'),'650','5'],15).includes('flux'))
})
test('inspect, map, spectrum, phase and window return countable, aligned samples',()=>{
  const p=ex('mirror')
  assert.ok(json('inspect',p).summary.R.maximum.value>.99)
  assert.ok(csv(['spectrum',p],489).includes('rpIm'))
  assert.equal(csv(['map',p,'0','40','5','T'],5).length,490)
  assert.ok(csv(['phase',p,'p','t'],489).includes('gddFs2'))
  assert.ok(csv(['window',ex('window'),'1','.98'],401).includes('plateA'))
})
test('instrument reports include the line shape, raw spectrum and full-kernel readings',()=>{
  const args=[ex('cavity'),'5','gaussian']
  const data=json('instrument',...args)
  assert.equal(data.validCount,573)
  assert.equal(data.rows[0].readT,null)
  assert.ok(data.rows[320].readT<.88)
  assert.deepEqual(csv(['instrument-csv',...args],641),
    ['shape','wavelengthNm','fwhmNm','R','T','A','readR','readT','readA'])
  run(['instrument',ex('cavity'),'.5','triangle'],2)
  run(['instrument',ex('cavity'),'5','invalid'],2)
})
test('the CLI distinguishes coarse success, dense failure and invalid input',()=>{
  const p=ex('edge-search')
  assert.equal(json('targets',p).pass,true)
  assert.equal(JSON.parse(run(['check',p,'32'],1).stdout).pass,false)
  assert.equal(json('check',ex('edge-refine'),'32').pass,true)
  run(['check',ex('oxide')],2)
  run(['check',p,'1'],2)
})
test('review report and CSV agree on the two original bands',()=>{
  const args=[ex('edge-search'),'32','0']
  const r=json('review',...args)
  assert.ok(r.bands[0].missed)
  assert.equal(r.count,1666)
  assert.ok(csv(['review-csv',...args],r.count).includes('original'))
})
test('design output can be opened as a project, independently of its full report',()=>{
  const args=[ex('arc'),ex('refine')]
  const r=json('design',...args)
  assert.equal(r.dense.pass,true)
  assert.deepEqual(parseProject(run(['optimized',...args]).stdout),r.project)
})
test('fit and scan exports distinguish observations, checks, errors and projects',()=>{
  const args=[ex('oxide'),'examples/measurement.csv']
  const r=json('fit',...args)
  assert.equal(r.check.count,102)
  assert.deepEqual(parseProject(run(['fitted',...args]).stdout),r.project)
  assert.ok(csv(['fit-csv',...args],306).includes('standardized'))
  assert.ok(csv(['scan',...args,'21'],21).includes('sumSquares'))
})
test('count preprocessing writes warnings separately from the machine-readable stream',()=>{
  const args=['examples/counts.csv']
  const r=json('calibrate',...args),out=run(['calibrated',...args])
  assert.match(out.stderr,/Excluded 4 rows/)
  assert.deepEqual(parseMeasurements(out.stdout),r.data)
  run(['calibrated',...args,'20000'],2)
})
test('comparison command separates the two optical models and modes of weighting',()=>{
  const r=json('compare',ex('thin-oxide'),'examples/bias.csv',ex('film-change'),ex('relative'))
  assert.ok(r.shiftsNm[0]<-.03)
  assert.equal(r.alternative.weightMode,'relative')
  assert.equal(r.original.information.standardErrorsNm,null)
})
test('public instrument input is strict, with no guessed units or channels',()=>{
  run(['vase','examples/counts.csv','400','900','70','-1'],2)
  run(['vase','examples/measurement.csv','400','900','70','0'],2)
})
test('process audit includes each draw and can emit only scalar records',()=>{
  const args=[ex('sensor'),ex('process')]
  const r=json('process',...args)
  assert.equal(r.rows.length,1024)
  assert.ok(csv(['process-csv',...args],1024).includes('coarseMargin'))
})
test('detector and sensor adapters preserve angles and power',()=>{
  const r=json('detector',ex('detector'),ex('light'),'examples/led.csv')
  assert.ok(Math.abs(r.incidentWm2-60)<1e-8)
  assert.ok(csv(['detector-csv',ex('detector'),ex('light')],351).includes('responsivityAW'))
  assert.ok(json('sensor',ex('sensor'),'633','66','79','521','.005').sensitivityDegPerRIU>140)
})
test('CLI rejects malformed and surplus arguments without partial output',()=>{
  for (const args of [['x'],['point',ex('mirror'),'0x200'],['project','Mirror'],['examples','extra'],
    ['spectrum',ex('light')],['spectrum','examples'],['map',ex('oxide'),'0','1','4','s'],
    ['index','air','632 nm'],['fit',ex('arc'),'examples/custom-index.csv']]) run(args,2)
})
test('offline document is self-contained and its exact script matches the CSP digest',()=>{
  const html=fixture('docs/index.html').replaceAll('\r\n','\n')
  const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g))
  assert.equal(scripts.length,1)
  const hash=createHash('sha256').update(scripts[0][1]).digest('base64')
  assert.ok(html.includes("script-src 'sha256-"+hash+"'"))
  assert.ok(html.includes("worker-src blob:"))
  assert.doesNotMatch(html,/<script[^>]* src=|<link[^>]+stylesheet|@import |__SCRIPT_HASH__/i)
})
