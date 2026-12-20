import { mkdirSync,writeFileSync } from 'node:fs'
import { presets,example,allLayersEdge } from '../src/examples.mjs'
import { measuredExample,oxideReference,biasExample } from '../src/measurement.mjs'
import { measurementsCsv } from '../src/fit.mjs'
import { countExample } from '../src/calibration.mjs'
import { compile } from '../src/project.mjs'
import { illuminate } from '../src/applications.mjs'
import { csvRows } from '../src/spectra.mjs'

const folder=new URL('../examples/',import.meta.url)
mkdirSync(folder,{recursive:true})
const save=(name,value)=>writeFileSync(new URL(name,folder),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n')
for (const {id} of presets) save(id+'.json',example(id))
save('thin-oxide.json',oxideReference())
save('relative.json',{starts:3,iterations:30,weightMode:'relative'})
save('measurement.csv',measurementsCsv(measuredExample().data))
const bias=biasExample()
save('bias.csv',measurementsCsv(bias.data))
save('film-change.json',bias.change)
save('angle-change.json',{kind:'angle',offsetDeg:.05})
save('counts.csv',countExample())
save('process.json',{commonFraction:.004,independentFraction:.012,trials:1024,seed:15})
save('process-fine.json',{commonFraction:.004,independentFraction:.012,trials:1024,seed:15,subdivisions:8})
save('search.json',{starts:5,iterations:50,reserve:.001})
save('refine.json',{starts:5,iterations:50,reserve:.001,refinements:4,driftFraction:0})
save('drift.json',{starts:5,iterations:50,reserve:.001,refinements:4,driftFraction:.01})
save('edge-all.json',allLayersEdge())
save('guardbands.json',{starts:5,iterations:50,goalReserves:[.1,.01],refinements:4,driftFraction:.01})
save('light.json',{source:{type:'thermal',temperatureK:5778,powerWm2:1000},activeLayers:[2],collection:.85})
const {grid}=compile(example('detector'))
const irradiance=illuminate(grid,{type:'gaussian',powerWm2:60,centerNm:650,fwhmNm:40})
save('led.csv',csvRows([['wavelengthNm','irradianceWm2Nm'],...grid.map((x,i)=>[x,irradiance[i]])]))
save('custom-index.csv','wavelengthNm,n,k\n380,2.1,0.007\n550,2.04,0.003\n800,2.01,0.001\n1100,2.00,0.0002\n')
