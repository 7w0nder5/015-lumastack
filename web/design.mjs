import { tr,el,html,text,fmt,pct,field,button,select,click,change,num,str,table,panel,row,metrics,chip,note,download,jsonOut,progress,jobRunner,modal,dialogAction,polItems } from './ui.mjs'
import { canvas,lines,series,swatches,histogram } from './plots.mjs'
import { evaluateDesign } from '../src/design.mjs'
import { settings } from '../src/project.mjs'
import { numericCsv } from '../src/spectra.mjs'
import { editFilm } from './editor.mjs'
import { feedback,markerControls } from './analysis.mjs'
import { band } from '../src/examples.mjs'

export const pp=x=>fmt(100*x,5)
const outcome=r=>r.pass===null?tr('仅目标','Match only'):r.pass?tr('达标','Pass'):tr('超限','Fail')
const ops={min:'≥',max:'≤',match:'='}
function goalDialog(state,index) {
  const {project}=state
  const {startNm,stopNm,polarization,angleDeg}=project.sweep
  const g=project.goals[index]??band('R','max',.05,startNm,stopNm,angleDeg,polarization,startNm===stopNm?1:21)
  modal(tr('光谱目标','Spectral target'),
    row(select('goalQuantity',tr('通道','Channel'),['R','T','A'],g.quantity)+
      select('goalRelation',tr('条件','Condition'),[['min',tr('≥ 下限','≥ Minimum')],['max',tr('≤ 上限','≤ Maximum')],['match',tr('匹配','Match')]],g.relation)+
      field('goalValue',tr('目标 %','Target %'),g.target*100))+
    row(field('goalFirst',tr('起始 nm','From nm'),g.startNm)+field('goalLast',tr('终止 nm','To nm'),g.stopNm)+
      field('goalPoints',tr('采样点','Samples'),g.points,1))+
    row(field('goalAngle',tr('角度 °','Angle °'),g.angleDeg)+select('goalPol',tr('偏振','Polarization'),polItems(),g.polarization)+
      field('goalWeight',tr('权重','Weight'),g.weight))+
    note(tr('每个目标的权重均分到其采样点。匹配项只参与优化，不用于通过判定。单点目标需设相同起止波长，点数为 1。',
      'Weight is shared across each target grid. Match terms enter the objective only. Use equal endpoints for one sample.'))+
    row(button('saveGoal',tr('保存目标','Save target'),'primary')+(project.goals[index]?button('removeGoal',tr('移除','Remove'),'danger'):'')))
  function save(goals) {
    state.commit({...project,goals})
    el('dialog').close()
  }
  dialogAction('saveGoal',()=>{
    const goals=project.goals.slice()
    goals[index]=band(str('goalQuantity'),str('goalRelation'),num('goalValue')/100,num('goalFirst'),num('goalLast'),
      num('goalAngle'),str('goalPol'),num('goalPoints'),num('goalWeight'))
    save(goals)
  })
  if (project.goals[index]) dialogAction('removeGoal',()=>save(project.goals.filter((_,i)=>i!==index)))
}
function targetList(state) {
  const report=state.targetReport??(state.project.goals.length?evaluateDesign(state.model):null)
  const blocks=report?report.goals.map(({goal:g,worst,min,max},i)=>{
    const label=g.quantity+' '+ops[g.relation]+' '+fmt(g.target*100)+'%'
    return '<button class="goal" id="g'+i+'"><b>'+label+'</b><span>'+fmt(g.startNm)+'–'+fmt(g.stopNm)+
      ' nm · '+g.points+' × '+fmt(g.angleDeg)+'° · '+(g.polarization==='mean'?tr('非偏振','Avg'):g.polarization)+
      '</span><em class="'+(worst?.margin<0?'negative':'positive')+'">'+(worst?pp(worst.margin)+' pp':pct(min)+'–'+pct(max))+
      '</em><span>↗</span></button>'
  }).join(''):note(tr('当前没有目标，请添加一个目标。','Add a spectral target.'))
  return panel(tr('设计指标','Spectral targets'),blocks+note(tr('右侧显示每个目标的最小裕量，单位为百分点。点击目标编辑。','Select a target to edit it. Margins are in percentage points.')),
    button('addGoal',tr('＋ 添加目标','＋ Target'),'quiet'))
}
function listenTargets(state) {
  state.project.goals.forEach((g,i)=>click('g'+i,()=>goalDialog(state,i)))
  el('addGoal').disabled=state.project.goals.length>=16
  click('addGoal',()=>goalDialog(state,state.project.goals.length))
}
export function variables(state) {
  const {project}=state
  const content=project.variables.map(({layers,minNm,maxNm},i)=>{
    const d=project.layers[layers[0]-1].thicknessNm
    return button('v'+i,'#'+layers.join(', ')+' · '+fmt(d,6)+' nm　['+fmt(minNm)+', '+fmt(maxNm)+']','variable')
  }).join('')
  return '<h3>'+tr('可调膜厚','Thickness variables')+'</h3><div class="varList">'+content+'</div>'+
    note(tr('点膜层右侧的 ··· 调整变量。联动层共用同一个厚度。','Edit variables via ··· on a film. Linked films share one thickness.'))
}
export function listenVariables(state) {
  state.project.variables.forEach((v,i)=>click('v'+i,()=>editFilm(state,v.layers[0]-1)))
}
export function variableTable(state,values,errors) {
  const before=settings(state.project)
  return table([tr('膜层','Films'),tr('起始 nm','Initial nm'),tr('结果 nm','Result nm'),tr('变化 nm','Change nm'),
    ...(errors?[tr('局部标准误 nm','Local SE nm')]:[])],
    values.map((v,i)=>[state.project.variables[i].layers.join(', '),fmt(before[i],7),fmt(v,8),fmt(v-before[i],6),
      ...(errors?[fmt(errors[i],5)]:[])]))
}
export function designLab(state) {
  const {model,project}=state
  const preset=state.searchSettings
  const perGoal=preset?.goalReserves
  const individual=project.goals.map((g,i)=>g.relation==='match'?'':field('extra'+i,
    '#'+(i+1)+' · '+g.quantity+' '+ops[g.relation]+' '+fmt(g.target*100)+'% · pp',
    perGoal?perGoal[i]*100:Math.min(.1,100*(g.relation==='min'?1-g.target:g.target)))).join('')
  html('surface',targetList(state)+panel(tr('多目标厚度优化','Thickness optimization'),
    variables(state)+'<div id="designInputs">'+row(field('starts',tr('起点数','Starts'),preset?.starts??5,1)+
      field('iterations',tr('迭代上限','Iterations'),preset?.iterations??50,1)+
      field('refinements',tr('追加轮数上限','Refinements'),preset?.refinements??4,1)+
      field('drift',tr('共模偏差 ±%','Shared drift ±%'),100*(preset?.driftFraction??0)))+
      row(select('reserveMode',tr('额外裕量','Design reserve'),
        [['uniform',tr('统一设置','Uniform')],['individual',tr('逐项设置','Per target')]],perGoal?'individual':'uniform')+
      '<div id="commonReserve">'+field('reserve',tr('裕量 · pp','Reserve · pp'),100*(preset?.reserve??.001))+'</div>'+
      '<div id="targetReserves" class="row" hidden>'+(individual||note(tr('匹配项不使用裕量。','Matches use no reserve.')))+'</div>'+
      button('designRun',tr('开始优化','Optimize'),'primary'))+'</div>'+
    progress()+'<div id="designResult" hidden><div id="designMetrics"></div><div id="designValues"></div>'+
      '<div id="designKey"></div>'+canvas('proposal',tr('优化前后','Design comparison'))+feedback(state)+
      '<div id="designAudit"></div>'+row(button('designApply',tr('应用新膜厚','Apply thicknesses'),'primary')+
        button('designProject',tr('新工程 JSON','New project'))+button('designJson',tr('报告 JSON','Report JSON')))+'</div>'+
      note(tr('每轮将目标区间细分为 8 段复查，把未达到额外裕量的最差波长加入下一轮。共模偏差非零时同时优化标称膜厚和整体按比例增减的两组膜厚。复查按原指标判定，未采样的波长和偏差仍需验证。',
        'Each interval is divided into eight. Limiting wavelengths below the requested reserve feed the next search. Shared drift includes nominal, thinner and thicker stacks. Checks use original limits. Unsampled wavelengths and deviations are unverified.'))))
  const jobs=jobRunner()
  listenTargets(state)
  listenVariables(state)
  markerControls(state)
  let result,curves
  function clear() { jobs.cancel(false);result=null;el('designResult').hidden=true }
  function draw() {
    if (!result) return
    lines('proposal',model.grid,curves,{index:state.index,min:0,onPick:state.mark})
  }
  function complete({report,updated}) {
    const key=project.goals[0].quantity
    curves=[series(key+' · '+tr('原始','Initial'),state.rows.map(x=>100*x[key]),3,{dash:true}),
      series(key+' · '+tr('优化后','Optimized'),updated.map(x=>100*x[key]),0)]
    html('designKey',swatches(curves))
    result=report
    el('designResult').hidden=false
    const {before,after,dense,solution,scenarios,rounds}=result
    const worst=scenarios.find(s=>s.pass===false)??dense
    html('designMetrics',metrics(chip(tr('原始 RMS','Initial RMS'),pp(before.rms),'pp')+
      chip(tr('优化后 RMS','Final RMS'),pp(after.rms),'pp','color0')+
      chip(tr('加密复查','Dense check'),outcome(worst),'',worst.pass===false?'color1':'color0')))
    html('designValues',variableTable(state,solution.valuesNm))
    const margin=s=>s.worst?pp(s.worst.margin):'—'
    const where=s=>s.worst?'#'+s.worst.targetIndex+' · '+fmt(s.worst.wavelengthNm,7)+' nm':'—'
    html('designAudit',note(tr('求值 ','Evaluations ')+result.evaluations+' · '+
      tr('曲线按扫描设置绘制。RMS 使用标称膜厚和原目标网格。每组膜厚按指标的角度与偏振复查 ','Plot uses the sweep. RMS uses nominal thicknesses on the original grids. Per scenario, target angles and polarizations checked at ')+
      dense.count+tr(' 个点。',' points.'))+
      table([tr('整体偏差','Drift'),tr('最小裕量 pp','Min margin pp'),tr('限制位置','Limiting point'),tr('结果','Result')],
        scenarios.map(s=>[pct(s.offset,3),margin(s),where(s),outcome(s)]))+
      (project.goals.some(g=>g.relation!=='match')?
        '<h3>'+tr('各偏差下的最小裕量','Smallest margins across the tested offsets')+'</h3>'+
        table([tr('目标','Target'),tr('期望 pp','Requested pp'),tr('实际 pp','Achieved pp'),tr('裕量检查','Reserve check')],
          project.goals.flatMap((g,i)=>{
            if (g.relation==='match') return []
            const value=Math.min(...scenarios.map(s=>s.goals[i].worst.margin))
            const extra=result.goalReserves[i]
            return [['#'+(i+1)+' '+g.quantity,pp(extra),pp(value),
              value>=extra-1e-12?tr('达到','Met'):tr('不足','Short')]]
          })):'')+
      (rounds.length>1?table([tr('轮次','Round'),tr('目标采样','Samples'),tr('最小裕量 pp','Min margin pp'),tr('新增波长 nm','Added nm')],
        rounds.map(r=>[r.round+1,r.samples,margin(r),r.added.map(v=>fmt(v.wavelengthNm,7)).join(', ')||'—'])):''))
    draw()
  }
  el('designInputs').oninput=clear
  function reserveMode() {
    el('commonReserve').hidden=str('reserveMode')==='individual'
    el('targetReserves').hidden=!el('commonReserve').hidden
  }
  change('reserveMode',reserveMode)
  reserveMode()
  click('designRun',()=>{
    clear()
    const extra=str('reserveMode')==='individual'?
      {goalReserves:project.goals.map((g,i)=>g.relation==='match'?0:num('extra'+i)/100)}:{reserve:num('reserve')/100}
    return jobs.run('design',project,[{starts:num('starts'),iterations:num('iterations'),...extra,
      refinements:num('refinements'),driftFraction:num('drift')/100}],complete)
  })
  click('designApply',()=>state.commit(result.project,{tab:'spectra',trace:'power'}))
  click('designProject',()=>jsonOut('lumastack-optimized',result.project))
  click('designJson',()=>jsonOut('lumastack-design',result))
  return {resize:draw,marker:draw,dispose:jobs.dispose}
}
export function processLab(state) {
  const {model}=state
  html('surface',panel(tr('厚度公差分析','Thickness tolerance'),
    note(tr('每次抽样对整条光谱使用同一套膜厚。共同偏差作用于所有层，独立偏差逐层抽取。输入为相对标准差。','Each draw keeps one thickness vector across every wavelength. Relative standard deviations control shared and per-layer variation.'))+
    '<div id="processInputs">'+row(field('common',tr('共同 %','Shared %'),.4)+field('individual',tr('独立 %','Individual %'),1.2)+
      field('trials',tr('抽样次数','Trials'),512,1)+field('seed',tr('种子','Seed'),15,1)+
      field('processSub',tr('区间细分数','Subdivisions'),8,1)+
      button('processRun',tr('开始抽样','Simulate'),'primary'))+'</div>'+progress()+
    '<div id="processResult" hidden><div id="processStats"></div>'+canvas('histogram',tr('最小裕量分布','Minimum margin distribution'))+
    '<div id="processText"></div>'+row(button('processCsv',tr('抽样 CSV','Draws CSV'))+
      button('processJson',tr('报告 JSON','Report JSON'))+button('worstProject',tr('最差膜系 JSON','Worst project')))+
    '<div id="processFails"></div></div>'+
    note(tr('均值为标称厚度的对数正态模型。每次须在所有目标采样点达标。区间只反映抽样误差，无法预测真实制程良率。','Mean-preserving lognormal model. A pass must satisfy all sampled limits. The interval measures Monte Carlo error only. Real production yield requires process data.')))+targetList(state))
  const jobs=jobRunner()
  listenTargets(state)
  let result
  function clear() {jobs.cancel(false);result=null;el('processResult').hidden=true}
  function draw() {
    if (result) histogram('histogram',result.rows.map(x=>x.margin*100))
  }
  function complete(r) {
    result=r
    el('processResult').hidden=false
    const q=r.marginQuantiles
    html('processStats',metrics(chip(tr('达标占比','Pass fraction'),pct(r.fraction),'','color0')+
      chip(tr('达标 / 总数','Pass / total'),r.passed+' / '+r.rows.length)+chip(tr('裕量中位数','Median margin'),pp(q[1]),'pp')))
    html('processText',note(r.subdivisions===1?tr('仅检查原目标网格，未核查采样点之间的波长。','Only original samples were checked. Interior failures are unresolved.'):
      tr('每套膜系核查点数 ','Points per draw ')+r.coarseSamples+' → '+r.samples+
      tr('　原网格达标 ','　Original passes ')+r.coarsePassed+tr('　其中漏检 ','　Missed failures ')+r.missedFailures)+
      note('Wilson 95% · '+r.interval95.map(x=>pct(x)).join(' – ')+'　'+
      tr('裕量分位数 2.5% / 97.5%','Margin quantiles 2.5% / 97.5%')+' · '+pp(q[0])+' / '+pp(q[2])+' pp'))
    html('processFails',r.failureLocations.length?'<h3>'+tr('未达标时的最差位置','Limiting points in failed draws')+'</h3>'+
      table([tr('指标','Target'),'λ · nm',tr('次数','Count')],r.failureLocations.slice(0,12).map(x=>[x.targetIndex,x.wavelengthNm,x.count])):'')
    draw()
  }
  el('processInputs').oninput=clear
  click('processRun',()=>{
    clear()
    return jobs.run('process',model.project,[{commonFraction:num('common')/100,independentFraction:num('individual')/100,
      trials:num('trials'),seed:num('seed'),subdivisions:num('processSub')}],complete)
  })
  click('processCsv',()=>download('lumastack-draws.csv',numericCsv(result.rows)))
  click('processJson',()=>jsonOut('lumastack-process',result))
  click('worstProject',()=>{
    const p=state.project
    jsonOut('lumastack-worst',{...p,variables:[],layers:p.layers.map((l,i)=>({...l,thicknessNm:result.worst.thicknessNm[i]}))})
  })
  return {resize:draw,dispose:jobs.dispose}
}
