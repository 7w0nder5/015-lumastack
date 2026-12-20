import { study,experiment } from '../src/study.mjs'
import { example,allLayersEdge } from '../src/examples.mjs'
import { changeThickness } from '../src/project.mjs'
import { nearest,numericCsv } from '../src/spectra.mjs'
import { tr,el,html,text,fmt,pct,field,button,select,click,change,num,table,panel,row,metrics,chip,note,download,jsonOut,progress,jobRunner } from './ui.mjs'
import { canvas,lines,series,swatches } from './plots.mjs'
import { updateMaterial } from './editor.mjs'

const modes=()=>[['search',tr('原始网格','Original grid')],['refine',tr('追加波长','Refined grid')],['drift',tr('考虑共模偏差','Drift-aware')]]
export function loadStudy(state,mode='search') {
  const project=changeThickness(example('edge'),study.designs[mode].valuesNm)
  project.name='Edge filter · '+mode
  state.load(project,{tab:'review',id:'audit',caseMode:mode,marker:444})
}
const cases=()=>[
  ['outer',tr('4 层可调 · 统一','4 free · uniform')],
  ['outerWide',tr('4 层可调 · 分项','4 free · separate')],
  ['all',tr('12 层可调 · 统一','12 free · uniform')],
  ['allWide',tr('12 层可调 · 分项','12 free · separate')]
]
export function loadExperiment(state,mode='allWide',restart=false) {
  const {valuesNm,project,options}=experiment.designs[mode]
  const base=project==='edge-all'?allLayersEdge():example('edge')
  if (restart) return state.load(base,{tab:'design',marker:550,searchSettings:options})
  const updated=changeThickness(base,valuesNm)
  updated.name='Edge filter · '+mode
  state.load(updated,{tab:'review',id:'robust',caseMode:mode,marker:550})
}
function experimentPanel(state) {
  const {nominalProcess:base,doubleSpread:wide}=experiment
  const rate=(group,id)=>pct(group.designs[id].passed/group.drawsPerDesign,3)
  const spread=group=>pct(group.sharedSigma,1)+' / '+pct(group.perLayerSigma,1)
  const cards=cases().map(([id,name])=>'<button id="switch-'+id+'" aria-pressed="'+(state.caseMode===id)+'">'+
    '<span>'+name+'</span><strong>'+rate(base,id)+'</strong><small>'+
    tr('偏差加倍 ','2× spread ')+rate(wide,id)+'</small></button>').join('')
  const compare=[base,wide].map(group=>{
    const r=group.designs[state.caseMode]
    return [spread(group),r.passed+' / '+group.drawsPerDesign,r.interval95.map(x=>pct(x,3)).join(' – '),
      r.passBandOnlyFailures,r.stopBandOnlyFailures,r.bothBandFailures]
  })
  return panel(tr('12 层短波通滤光片的四种设计','Four designs for a 12-film short-pass filter'),
    note(tr('验收要求通带 T ≥ 80%、阻带 T ≤ 3%。统一设置各留 0.1 个百分点，分项设置分别留 10 和 1 个百分点。选择设计，查看模拟达标率与下方光谱。',
      'Limits are T ≥ 80% in the passband and T ≤ 3% in the stopband. The requested reserves are 0.1 pp each or 10 and 1 pp respectively. Pick a design to inspect the simulated pass fraction and spectrum.'))+
    '<div class="choices" id="experiment">'+cards+'</div>'+
    table([tr('共模 / 逐层 σ','Shared / film σ'),tr('达标 / 抽样','Pass / draws'),'Wilson 95%',
      tr('仅通带失败','Passband only'),tr('仅阻带失败','Stopband only'),tr('两带失败','Both fail')],compare)+
    note(tr('固定模拟记录。每行四种设计共用同一批厚度扰动，检查 1666 个波长点。此处达标率不代表实际制程良率。下方复查独立计算，不更改此表。',
      'Recorded simulations on 1,666 samples. Each row reuses the same thickness errors across four designs. These rates do not establish production yield. Live review below leaves the table unchanged.'))+
    row(button('rerunCase',tr('载入此方案的优化起点','Load initial design and settings'),'quiet')+
      button('caseReport',tr('模拟记录 JSON','Study JSON'))+button('backAudit',tr('查看漏检案例','Filter inspection'))))
}
function comparison(state) {
  if (!state.caseMode) return panel(tr('滤光片案例','Filter case study'),
    note(tr('切换到内置 12 层短波通滤光片，检查 5 nm 网格在 444 nm 附近遗漏的透射谷。切换示例会重置工程历史。','Load the 12-film short-pass filter and inspect the missed dip near 444 nm. Loading the example resets project history.'))+
    row(button('loadStudy',tr('载入案例','Load study'),'quiet')))
  const {drawsPerDesign:n,sharedSigma,perLayerSigma,designs}=study
  return panel(tr('同一批厚度扰动下的表现','Performance under matched thickness errors'),
    table([tr('设计','Design'),tr('加密达标率','Pass fraction'),tr('漏检次数','Missed failures'),tr('共模达标','Drift passes')],
      modes().map(([id,name])=>{
        const r=designs[id]
        return [(state.caseMode===id?'● ':'')+name,pct(r.resolvedPasses/n),r.missedFailures,r.driftPasses+' / 41']
      }))+
    note(tr('固定模拟记录，每种设计使用相同的 ','Recorded simulation. Each design uses the same ')+n+
      tr(' 组扰动，整片 / 逐层相对标准差 ',' draws with shared / independent standard deviations ')+pct(sharedSigma)+' / '+pct(perLayerSigma)+
      tr('。对比 54 点与 1666 点。共模列单独检查 −1% 至 +1% 的 41 个偏差。表格不随上方扫描参数变化，实际良率需由制程数据验证。','. Compared 54 and 1,666 points. The last column tests 41 shared offsets from −1% to +1% separately. The table is independent of live controls. Production yield needs process data.'))+
    row(button('nextStudy',tr('下一步 · 分配通带与阻带裕量','Next · Set passband and stopband reserves'),'quiet')))
}
export function reviewLab(state) {
  const {project}=state
  const hasTargets=project.goals.length>0
  const robust=state.id==='robust' && !!state.caseMode
  const studyButtons=state.caseMode && !robust?'<div class="study">'+modes().map(([id,name])=>
    '<button id="case-'+id+'" aria-pressed="'+(state.caseMode===id)+'">'+name+'</button>').join('')+'</div>':''
  const relations={min:'≥',max:'≤',match:'='}
  const targets=project.goals.map((g,i)=>[i,'#'+(i+1)+'　'+g.quantity+' '+relations[g.relation]+' '+fmt(100*g.target)+'%　·　'+
    fmt(g.startNm,7)+'–'+fmt(g.stopNm,7)+' nm　·　'+fmt(g.angleDeg)+'° '+(g.polarization==='mean'?tr('非偏振','Unpolarized'):g.polarization)])
  const initialBand=robust?experiment.designs[state.caseMode].limitingGoal-1:0
  html('surface',(robust?experimentPanel(state):'')+(hasTargets?panel(tr('光谱指标复查','Spectral limit review'),studyButtons+
    '<div id="reviewControls">'+row(select('reviewGoal',tr('设计指标','Target'),targets,initialBand)+
      field('subdivisions',tr('区间细分数','Subdivisions'),32,1)+field('reviewOffset',tr('整体偏差 %','Drift %'),0)+
      button('reviewRun',tr('重新计算','Recheck'),'outline'))+'</div>'+progress()+
    '<div id="reviewResults" hidden><div id="reviewStats"></div><div class="heading">'+
      '<div id="reviewKey"></div>'+button('zoomBand',tr('显示全波段','Full range'),'quiet')+'</div>'+
      canvas('limitGraph',tr('原采样点与加密曲线','Original samples and refined spectrum'),'response')+
      '<div class="marker"><button id="reviewPrev" aria-label="'+tr('上一点','Previous')+'">−</button>'+
      '<input id="reviewIndex" type="range" min="0" step="1" aria-label="'+tr('复查波长','Review wavelength')+'">'+
      '<button id="reviewNext" aria-label="'+tr('下一点','Next')+'">＋</button><output id="reviewNm"></output></div>'+
      '<div class="note" id="reviewReading"></div><div id="reviewFlag" role="status"></div>'+
      row(button('jumpWorst',tr('定位最差点','Limiting point'))+button('reviewField',tr('查看此处场分布','Inspect field'))+
        button('reviewCsv','↓ CSV')+button('reviewJson','↓ JSON'))+
      '<div id="reviewTable"></div>'+
      note(tr('仅使用设计指标中的波长、偏振与角度。约束按每一个采样点判定，匹配项仅报告最大绝对偏差。有限网格仍会漏掉更窄的峰。',
        'Uses target wavelengths, polarizations and angles. Limits apply at samples. Match terms show peak absolute error. Even a fine grid can miss narrow features.'))+'</div>'):
      panel(tr('指标复查','Review'),note(tr('请在优化页添加设计指标。','Add targets in Design.'))))+(robust?'':comparison(state)))
  if (robust) {
    for (const [id] of cases()) click('switch-'+id,()=>loadExperiment(state,id))
    click('rerunCase',()=>loadExperiment(state,state.caseMode,true))
    click('caseReport',()=>jsonOut('lumastack-reserves',experiment))
    click('backAudit',()=>loadStudy(state))
  } else if (state.caseMode) {
    for (const [id] of modes()) click('case-'+id,()=>loadStudy(state,id))
    click('nextStudy',()=>loadExperiment(state))
  } else click('loadStudy',()=>loadStudy(state))
  if (!hasTargets) return {}
  const task=jobRunner()
  let report=null,band=null,at=0,zoom=true,center=0
  function clear() {
    task.cancel(false)
    report=band=null
    state.probeNm=null
    updateMaterial(state)
    el('reviewResults').hidden=true
  }
  const measure=r=>100*(r.margin??Math.abs(r.error))
  const tone=r=>r.margin!==null && r.margin<0?'color1':'color0'
  function draw() {
    if (!band) return
    const {rows,goal}=band
    const span=Math.max(2,Math.ceil(report.config.subdivisions*.35))
    if (Math.abs(center-at)>span) center=at
    const start=zoom?Math.max(0,Math.min(rows.length-1-2*span,center-span)):0
    const slice=zoom?rows.slice(start,start+2*span+1):rows
    const xs=slice.map(r=>r.wavelengthNm)
    const curves=[series(tr('加密曲线','Resolved'),slice.map(r=>100*r.value),0),
      series(tr('原网格','Original'),slice.map(r=>r.original?100*r.value:null),2,{dots:true}),
      series(tr('指标','Target'),slice.map(r=>100*r.target),1,{dash:true})]
    html('reviewKey',swatches(curves))
    lines('limitGraph',xs,curves,{index:at-start,limit:100*goal.target,relation:goal.relation,
      onPick:i=>{at=start+i;draw()}})
    el('reviewIndex').value=at
    el('reviewPrev').disabled=at===0
    el('reviewNext').disabled=at===rows.length-1
    const hit=rows[at]
    state.probeNm=hit.wavelengthNm
    updateMaterial(state)
    text('reviewNm',fmt(hit.wavelengthNm,9)+' nm')
    text('reviewReading',goal.quantity+' '+pct(hit.value,5)+'　'+
      (hit.margin===null?tr('绝对偏差 ','Absolute error '):tr('裕量 ','Margin '))+fmt(measure(hit),6)+' pp　·　'+
      (hit.original?tr('原采样点','Original sample'):tr('新增采样点','Added sample')))
    text('zoomBand',zoom?tr('显示全波段','Full range'):tr('放大局部','Zoom in'))
  }
  function worst() {
    at=band.rows.indexOf(band.limiting)
    if (at<0) at=nearest(band.rows.map(x=>x.wavelengthNm),band.limiting.wavelengthNm)
    center=at
    zoom=band.rows.length>4*report.config.subdivisions+1
    draw()
  }
  function renderBand() {
    if (!report) return
    band=report.bands[num('reviewGoal')]
    const {coarse,limiting,rows,pass,missed}=band
    el('reviewIndex').max=rows.length-1
    el('zoomBand').hidden=rows.length<=4*report.config.subdivisions+1
    const suffix=pass===null?tr('偏差',' error'):tr('裕量',' margin')
    html('reviewStats',metrics(chip(tr('原网格','Original')+suffix,fmt(measure(coarse),5),'pp',tone(coarse))+
      chip(tr('加密后','Refined')+suffix,fmt(measure(limiting),5),'pp',tone(limiting))+
      chip(tr('最差位置','Limiting λ'),fmt(limiting.wavelengthNm,9),'nm')))
    const label=missed?tr('发现漏检。原网格全部达标，加密后发现超限点。','A failure between original samples was found.'):
      pass===null?tr('匹配目标不设通过阈值。','Match objective without a pass threshold.'):
      pass?tr('此项在复查网格上达标。','This target passes on the refined grid.'):tr('此项未达标。','This target fails.')
    el('reviewFlag').className=pass===false?'warning':'dataset'
    text('reviewFlag',label+'　'+band.goal.points+' → '+rows.length+tr(' 点',' samples'))
    el('reviewField').disabled=report.config.offset!==0||!project.layers.length
    worst()
  }
  function run() {
    clear()
    task.run('review',project,[{subdivisions:num('subdivisions'),offset:num('reviewOffset')/100}],r=>{
      report=r
      el('reviewResults').hidden=false
      html('reviewTable',table([tr('指标','Target'),tr('原网格 pp','Original pp'),tr('加密后 pp','Refined pp'),'nm',tr('判定','Status')],
        r.bands.map((b,i)=>['#'+(i+1)+' '+b.goal.quantity,fmt(measure(b.coarse)),fmt(measure(b.limiting)),fmt(b.limiting.wavelengthNm,9),
          b.missed?tr('漏检','Missed'):b.pass===null?'—':b.pass?tr('达标','Pass'):tr('超限','Fail')])))
      renderBand()
    })
  }
  for (const id of ['subdivisions','reviewOffset']) el(id).oninput=clear
  change('reviewGoal',renderBand)
  click('reviewRun',run)
  click('reviewPrev',()=>{at--;draw()})
  click('reviewNext',()=>{at++;draw()})
  el('reviewIndex').oninput=()=>{at=num('reviewIndex');draw()}
  click('zoomBand',()=>{zoom=!zoom;center=at;draw()})
  click('jumpWorst',worst)
  click('reviewCsv',()=>download('lumastack-review.csv',numericCsv(report.bands.flatMap(b=>b.rows))))
  click('reviewJson',()=>jsonOut('lumastack-review',{project,...report}))
  click('reviewField',()=>{
    const nm=band.rows[at].wavelengthNm
    const {angleDeg,polarization}=band.goal
    state.commit({...project,sweep:{angleDeg,polarization,startNm:nm,stopNm:nm,points:1}},{tab:'field',marker:nm})
  })
  run()
  return {resize:draw,dispose:task.dispose}
}
