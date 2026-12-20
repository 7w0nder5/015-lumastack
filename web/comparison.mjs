import { tr,el,html,text,fmt,field,button,select,click,change,num,str,table,row,note,jsonOut } from './ui.mjs'
import { materialList } from './editor.mjs'
import { comparison } from '../src/comparison.mjs'

export function comparisonPanel() {
  return '<details id="compareBox"><summary>'+tr('检查模型偏差 · 换材料或改变入射角','Model sensitivity · Material or angle')+
    '</summary><div id="compareInputs"></div><div id="compareResult" hidden><div id="compareTable"></div>'+
    row(button('compareReport',tr('对照报告 JSON','Comparison JSON')))+
    note(tr('差值是两套模型对同一数据的估计差。单次只改变一个设定。差值不等于总不确定度，残差接近也不能证明材料模型正确。','The shift compares two fits to the same data with one assumption changed. It does not quantify total uncertainty. Similar residuals cannot confirm a material model.'))+
    '</div></details>'
}

export function attachComparison(state,jobs,base,options) {
  const {project}=state
  let report=null
  function clear() {
    report=null
    el('compareResult').hidden=true
  }
  function fields() {
    const kind=str('compareKind')
    const layers=project.layers.map((l,i)=>[i+1,'#'+(i+1)+' · '+state.model.items[i+1].name])
    html('compareDetails',kind==='angle'?field('compareOffset',tr('入射角偏移 °','Angle offset °'),.05):
      (kind==='film'?select('compareLayer',tr('替换层','Film'),layers,1):'')+
      select('compareMaterial',tr('替换为','Use'),[['',tr('选择材料','Select a material')],...materialList(state)],''))
  }
  function draw() {
    const {original:a,alternative:b,shiftsNm}=report
    const abscissa=tr('膜层','Film')
    html('compareTable',table([abscissa,tr('原模型 nm','Base nm'),tr('对照 nm','Revised nm'),tr('变化 nm','Shift nm')],
      project.variables.map((v,i)=>[v.layers.join(', '),fmt(a.solution.valuesNm[i],8),fmt(b.solution.valuesNm[i],8),fmt(shiftsNm?.[i],7)]))+
      table([tr('模型','Model'),tr('拟合加权 RMS','Weighted fit RMS'),tr('核查加权 RMS','Weighted check RMS'),tr('秩','Rank')],
        [a,b].map((r,i)=>[i?tr('对照','Revised'):tr('原模型','Base'),fmt(r.train.standardizedRms,6),fmt(r.check?.standardizedRms,6),r.information.rank]))+
      (!shiftsNm?note(tr('包含无法辨识的参数，省略逐层变化。','An underdetermined fit prevents parameter comparison.')):'')+
      (b.solution.hitBound.some(Boolean)?note(tr('对照模型的最优点触及膜厚边界。','The revised fit hits a thickness bound.')):'')+
      (b.nearbySolutions?note(tr('对照模型存在相近的其他解。','The revised model admits competing solutions.')):''))
    el('compareResult').hidden=false
  }
  function run() {
    clear()
    const kind=str('compareKind')
    const change=kind==='angle'?{kind,offsetDeg:num('compareOffset')}:{kind,material:str('compareMaterial')}
    if (kind==='film') change.layer=num('compareLayer')
    if (kind!=='angle' && !change.material) {
      text('feedback',tr('请选择替换材料。','Select a replacement material.'))
      return
    }
    jobs.run('alternative',project,[state.observations.data,change,options()],alternative=>{
      report=comparison(base(),alternative,change)
      draw()
    })
  }
  function prepare() {
    clear()
    const choices=[['substrate',tr('基底','Substrate')],['angle',tr('角度','Angle')]]
    if (project.layers.length) choices.unshift(['film',tr('膜层','Film')])
    html('compareInputs',row(select('compareKind',tr('改动项','Change'),choices,choices[0][0])+
      '<div class="row" id="compareDetails"></div>'+button('compareRun',tr('对照拟合','Compare fits'),'outline'))+
      note(tr('角度偏移加到每一条模型入射角上。原始读数、权重和核查分组保持不变。','Offsets are added to each modeled incidence angle. Observed signals, weights and holdout roles stay fixed.')))
    fields()
    change('compareKind',fields)
    el('compareInputs').oninput=()=>{jobs.cancel(false);clear()}
    click('compareRun',run)
    click('compareReport',()=>jsonOut('lumastack-comparison',report))
    const preset=state.observations.compare
    if (preset && project.layers.length>=preset.layer && project.layers[preset.layer-1].material!==preset.material) {
      el('compareBox').open=true
      el('compareLayer').value=preset.layer
      el('compareMaterial').value=preset.material
      run()
    }
  }
  return {prepare,clear}
}
