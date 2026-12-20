import { tr,el,html,text,fmt,field,button,select,click,change,num,str,table,panel,row,metrics,chip,note,download,jsonOut,progress,jobRunner,localFile,options } from './ui.mjs'
import { canvas,lines,series,swatches } from './plots.mjs'
import { parseMeasurements,measurementsCsv } from '../src/fit.mjs'
import { readVase,oxideReference,measuredExample } from '../src/measurement.mjs'
import { numericCsv } from '../src/spectra.mjs'
import { variables,listenVariables,variableTable } from './design.mjs'
import { example } from '../src/examples.mjs'
import { countPanel,countControls } from './calibration.mjs'
import { comparisonPanel,attachComparison } from './comparison.mjs'

export function fitLab(state) {
  const {project,model}=state
  html('surface',panel(tr('光谱反演测厚','Thickness retrieval'),
    row(button('tryOxide',tr('模拟测厚','Synthetic data'),'quiet')+button('obsOpen',tr('载入测量 CSV','Load measurements'))+
      button('obsDownload',tr('数据模板','CSV template')))+
    '<input id="obsFile" type="file" accept=".csv" hidden>'+countPanel()+
    '<details id="vaseBox"><summary>'+tr('公开测量回放 · FAIRmat RC2','Public measurements · FAIRmat RC2')+'</summary>'+
      note(tr('使用 FAIRmat 的 test-data.dat，选择下方按钮将当前结构切换为 SiO₂ / Si。转换埃为纳米，保留 400–900 nm，以 50° 和 60° 拟合，70° 核查。采用 Δ = −Δ文件，误差列用作相对权重。原始文件不随应用分发。',
        'Use FAIRmat test-data.dat. Import switches to SiO₂ / Si, converts Å to nm and selects 400–900 nm. Fit 50° and 60°, hold out 70°. The convention is Δ = −Δfile. Error columns set weights. Original data are distributed separately.'))+
      row('<a href="https://github.com/FAIRmat-NFDI/pynxtools-ellips/blob/96a451665f9415317a69d3028ff15e4f47dce4e7/examples/test-data.dat" target="_blank" rel="noreferrer">'+tr('获取公开文件 ↗','Get public file ↗')+'</a>'+
        button('vaseOpen',tr('载入 RC2 并切换模型','Import RC2 and switch model')))+
      '<input id="vaseFile" type="file" accept=".dat" hidden></details>'+
    '<div class="dataset" id="obsName"></div>'+variables(state)+'<div id="fitInputs">'+row(
      field('fitStarts',tr('起点数','Starts'),state.observations?.public?3:8,1)+
      field('fitIterations',tr('迭代上限','Iterations'),40,1)+
      button('fitRun',tr('拟合膜厚','Fit thickness'),'primary')+button('fitScan',tr('扫描目标函数','Scan objective')))+'</div>'+
      progress()+
      '<div id="scanResult" hidden>'+canvas('scanGraph',tr('目标函数扫描','Objective scan'))+
      '<p id="scanTip" class="note"></p>'+button('scanCsv','↓ CSV')+'</div>'+
      '<div id="fitResult" hidden><div id="fitStats"></div><div id="fitTable"></div>'+comparisonPanel()+'<div class="heading"><h3>'+
      tr('测量与预测','Data and prediction')+'</h3>'+select('fitSeries','',[],null)+'</div>'+
      '<div id="fitKey"></div>'+canvas('fitGraph',tr('光谱拟合','Measurement fit'))+
      '<div id="fitValue" class="note"></div><h3 id="residualTitle"></h3>'+
      canvas('fitResidual',tr('残差','Residuals'),'short')+
      '<div id="fitQuality"></div>'+row(button('applyFit',tr('应用膜厚','Apply fit'),'primary')+button('fitCsv',tr('逐点残差 CSV','Residuals CSV'))+
        button('fitJson',tr('完整报告 JSON','Full report JSON'))+button('fitProject',tr('拟合工程 JSON','Fitted project')))+'</div>'+
      '<details><summary>'+tr('数据约定与局限','Format and limits')+'</summary><code>wavelengthNm,angleDeg,channel,value,sigma,role</code>'+
      note(tr('通道使用 R、T、Rs、Rp、Ts、Tp、psiDeg 或 deltaDeg。R 与 T 为非偏振功率比，范围 0–1。角度单位为度。sigma 是本通道标准差，必须为正。fit 用于拟合，check 仅核查。','Use R, T, Rs, Rp, Ts, Tp, psiDeg or deltaDeg. R and T are unpolarized power fractions in [0,1]. Use degrees. Specify a positive sigma in the same units. Use fit or check.'))+
      note(tr('使用 exp(−iωt) 与 Δ = arg(rp / rs)。局部标准误假设独立且给定的标准差可信，无法反映材料偏差或其他局部极小值。碰到边界或秩不足时留空。原始数据和预测都包含在报告中。',
        'Uses exp(−iωt) with Δ = arg(rp / rs). Local errors assume independent observations with known standard deviations. Material bias and alternative minima are excluded. Bounds or rank loss suppress error estimates. Reports contain observations and predictions.'))+'</details>'))
  const jobs=jobRunner()
  listenVariables(state)
  let result,scan,curves,xs,index,group,revision=0
  const data=()=>state.observations?.data
  const settings=()=>({starts:num('fitStarts'),iterations:num('fitIterations'),
    weightMode:state.observations.public?'relative':'absolute'})
  const contrast=attachComparison(state,jobs,()=>result,settings)
  function buttons() {
    const rows=data()??[]
    const n=rows.filter(x=>x.role==='fit').length
    const qc=state.observations?.calibration
    const title=state.observations?.labels?tr(...state.observations.labels):state.observations?.name
    text('obsName',rows.length?title+'　·　'+n+tr(' 条拟合　',' fit　')+(rows.length-n)+tr(' 条核查',' checks')+
      (qc?'　'+qc.rejected+tr(' 条已排除',' excluded'):''):
      tr('请选择模拟数据或导入测量。','Choose an example or load measurements.'))
    el('fitRun').disabled=!n||!project.variables.length
    el('fitScan').disabled=!n||project.variables.length!==1
  }
  function clear() {
    revision++
    jobs.cancel(false)
    contrast.clear()
    result=scan=null
    el('fitResult').hidden=el('scanResult').hidden=true
  }
  function displayGroup() {
    if (!result) return
    const key=str('fitSeries')
    group=result.rows.filter(r=>r.angleDeg+'/'+r.channel+'/'+r.role===key).sort((a,b)=>a.wavelengthNm-b.wavelengthNm)
    const phase=group[0].channel==='deltaDeg'
    xs=group.map(r=>r.wavelengthNm)
    curves=[series(tr('计算','Model'),group.map(r=>phase?(r.predicted+360)%360:r.predicted),0,{wrap:phase}),
      series(tr('测量','Observed'),group.map(r=>phase?(r.value+360)%360:r.value),1,{dots:true})]
    html('fitKey',swatches(curves))
    index=group.reduce((i,r,j)=>Math.abs(r.standardized)>Math.abs(group[i].standardized)?j:i,0)
    draw()
  }
  function draw() {
    if (scan) {
      lines('scanGraph',scan.map(x=>x.thicknessNm),[series('RMS',scan.map(x=>x.standardizedRms),2)],{
        unit:tr('膜厚 nm','Film nm'),yUnit:'RMS',index,onPick:i=>{index=i;draw()}})
      text('scanTip',fmt(scan[index].thicknessNm,7)+' nm　 RMS / σ = '+fmt(scan[index].standardizedRms,7))
    }
    if (!result) return
    const yUnit=group[0].channel.endsWith('Deg')?'°':group[0].channel
    const changeIndex=i=>{index=i;draw()}
    lines('fitGraph',xs,curves,{index,onPick:changeIndex,yUnit})
    const unit=result.weightMode==='relative'?'w':'z'
    lines('fitResidual',xs,[series(unit,group.map(r=>r.standardized),2)],{index,yUnit:unit,onPick:changeIndex})
    const v=group[index]
    text('fitValue',fmt(v.wavelengthNm,7)+' nm　 '+tr('测量 ','Data ')+fmt(curves[1].values[index],7)+
      '　 '+tr('预测 ','Model ')+fmt(v.predicted,7)+'　 '+unit+' = '+fmt(v.standardized))
  }
  function show(r) {
    result=r
    const {train,check,solution,information}=r
    const relative=r.weightMode==='relative'
    el('applyFit').disabled=el('fitProject').disabled=!r.fullRank
    text('residualTitle',relative?tr('加权残差','Weighted residuals'):tr('标准化残差','Standardized residuals'))
    html('fitStats',metrics(chip(relative?tr('拟合加权 RMS','Weighted fit RMS'):tr('拟合 RMS / σ','Fit RMS / σ'),fmt(train.standardizedRms),'','color0')+
      chip(relative?tr('核查加权 RMS','Weighted check RMS'):tr('核查 RMS / σ','Check RMS / σ'),fmt(check?.standardizedRms),'','color1')+
      (relative?chip(tr('加权平方和 / 自由度','Weighted SS / dof'),fmt(r.weightedSumPerDof)):chip('χ² / dof',fmt(r.reducedChiSquared)))))
    html('fitTable',variableTable(state,solution.valuesNm,information.standardErrorsNm)+note(
      tr('局部秩 ','Local rank ')+information.rank+' / '+project.variables.length+'　κ = '+fmt(information.condition)+'　'+
      tr('求值次数 ','Evaluations ')+solution.evaluations)+
      (!r.fullRank?'<p class="warning">'+tr('无法独立辨识各层厚度。已禁用应用和工程导出。请合并等效层、固定变量或补充测量。','Parameters cannot be identified independently. Apply and project export disabled. Merge equivalent films, fix a variable or add observations.')+'</p>':'')+
      (relative?note(tr('误差列仅用于相对加权。加权统计量取决于权重尺度，未给出绝对标准误。','Weights are relative. Statistics depend on their scale. Absolute standard errors are omitted.')):'')+
      (solution.hitBound.some(Boolean)?note(tr('解触及厚度边界，未报告局部标准误。','Bound hit. Local standard errors suppressed.')):'')+
      (r.reducedChiSquared>2?note(tr('归一化残差偏大。检查误差估计、角度、相位约定和材料色散。','Large normalized residuals. Check error estimates, angles, phase convention and dispersion.')):'')+
      (r.nearbySolutions?note(tr('有多个接近的解，检查目标函数扫描。','Similar solutions exist. Inspect the objective scan.')):''))
    const keys=Array.from(new Set(result.rows.map(x=>x.angleDeg+'/'+x.channel+'/'+x.role)))
    html('fitSeries',options(keys.map(k=>{
      const [angle,c,role]=k.split('/')
      return [k,angle+'° · '+c+' · '+(role==='fit'?tr('拟合','Fit'):tr('核查','Check'))]
    }),keys.find(k=>k.endsWith('/check'))??keys[0]))
    const summaries=[...train.byChannel.map(x=>[tr('拟合','Fit'),x]),
      ...(check?.byChannel??[]).map(x=>[tr('核查','Check'),x])]
    html('fitQuality',table([tr('用途','Use'),tr('通道','Channel'),'N','RMS',tr('最大误差','Peak |error|'),'nm','°'],
      summaries.map(([role,x])=>[role,x.channel,x.count,fmt(x.rms,6),fmt(Math.abs(x.worst.error),6),x.worst.wavelengthNm,x.worst.angleDeg])))
    el('fitResult').hidden=false
    displayGroup()
    contrast.prepare()
  }
  function run() {
    clear()
    return jobs.run('fit',project,[data(),settings()],show)
  }
  el('fitInputs').oninput=clear
  click('fitRun',run)
  click('fitScan',()=>{
    clear()
    return jobs.run('scan',project,[data()],rows=>{
      scan=rows
      index=scan.reduce((i,r,j)=>r.sumSquares<scan[i].sumSquares?j:i,0)
      el('scanResult').hidden=false
      draw()
    })
  })
  click('scanCsv',()=>download('lumastack-scan.csv',numericCsv(scan)))
  click('obsDownload',()=>download('lumastack-template.csv',measurementsCsv(measuredExample().data)))
  click('tryOxide',()=>state.example('oxide','fit'))
  click('obsOpen',()=>el('obsFile').click())
  click('vaseOpen',()=>el('vaseFile').click())
  countControls(jobs.active,(observations,demo)=>{
    clear()
    if (demo) state.load(example('oxide'),{id:'oxide',tab:'fit',marker:633,observations,autoFit:true})
    else {
      state.observations=observations
      el('countsBox').open=false
      buttons()
    }
  })
  for (const id of ['obsFile','vaseFile']) change(id,async()=>{
    clear()
    const token=revision
    state.observations=null
    buttons()
    const {content,name}=await localFile(el(id))
    if (!jobs.active() || revision!==token) return
    if (id==='vaseFile') {
      const {data}=readVase(content,{fromNm:400,toNm:900,checkDeg:70,deltaSign:-1})
      state.load(oxideReference(),{tab:'fit',marker:630,observations:{name,data,public:true},autoFit:true})
    } else {
      state.observations={name,data:parseMeasurements(content)}
      buttons()
    }
  })
  change('fitSeries',displayGroup)
  click('applyFit',()=>state.commit(result.project,{tab:'spectra',trace:'compare'}))
  click('fitProject',()=>jsonOut('lumastack-fitted',result.project))
  click('fitCsv',()=>download('lumastack-residuals.csv',measurementsCsv(result.rows,true)))
  click('fitJson',()=>jsonOut('lumastack-fit',{...result,calibration:state.observations.calibration}))
  buttons()
  if (state.autoFit && data()) {
    state.autoFit=false
    run()
  }
  return {resize:draw,dispose:jobs.dispose}
}
