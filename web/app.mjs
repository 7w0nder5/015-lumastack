import { bindFinder, findButton, labEnglish, rememberLanguage } from './finder.mjs'
import { guard } from '../src/numeric.mjs'
import { compile,parseProject } from '../src/project.mjs'
import { nearest,spectrum } from '../src/spectra.mjs'
import { example,presets } from '../src/examples.mjs'
import { measuredExample,biasExample } from '../src/measurement.mjs'
import { tr,en,language,el,html,text,esc,fmt,field,button,select,options,click,change,num,str,note,modal,notice,protect,jsonOut,localFile,polItems,calculate } from './ui.mjs'
import { drawStack,updateMaterial } from './editor.mjs'
import { spectralLab,fieldLab,angularLab,updateMarker } from './analysis.mjs'
import { fitLab } from './fit.mjs'
import { designLab,processLab } from './design.mjs'
import { windowLab,detectorLab,sensorLab } from './applications.mjs'
import { serve } from './worker.mjs'
import { loadStudy,loadExperiment,reviewLab } from './review.mjs'

const labs=[
  ['spectra','光谱','Spectrum',spectralLab],
  ['field','场分布','Fields',fieldLab],
  ['angular','角谱','Angle map',angularLab],
  ['design','优化','Design',designLab],
  ['review','复查','Review',reviewLab],
  ['fit','测厚','Fit',fitLab],
  ['process','公差','Tolerance',processLab],
  ['photo','光电流','Detector',detectorLab],
  ['sensor','传感','Sensor',sensorLab],
  ['window','窗口','Window',windowLab]
]
const shortcuts=new Map([['oxide','fit'],['window','window'],['sensor','sensor'],['gaas','photo'],
  ['detector','photo'],['splitter','design'],['edge','design']])
const exampleList=[['audit','案例 · 滤光片漏检','Filter inspection'],['robust','案例 · 设计裕量','Design reserves'],
  ['bias','案例 · 测厚偏差','Metrology bias'],...presets.map(p=>[p.id,p.zh,p.en])]
let requested=null
function visitLab(key) {
  const btn=Array.from(el('labs').children).find(b=>b.dataset.tab===key)
  if (!btn||el('labs').inert) return
  btn.click()
  el('labs').scrollIntoView({block:'nearest'})
}
function openStudyRoute(initial) {
  const [id,tab,extra]=location.hash.slice(1).split('/')
  if (extra!==undefined||!exampleList.some(p=>p[0]===id)||(tab!==undefined&&!labs.some(x=>x[0]===tab))) {
    if (initial) choose('mirror')
    else syncLabRoute()
    return
  }
  if (!initial&&state.id===id&&tab) return visitLab(tab)
  requested=tab?{id,tab}:null
  choose(id)
}
const state={tab:'spectra',trace:'power',phasePol:'s',phasePort:'t',index:0,active:0,history:[],previous:null,
  observations:null,autoFit:false,mark,load,commit,example:choose}
let view=null,reading=0
function mark(index) {
  state.index=index
  updateMaterial(state)
  updateMarker(state)
  view?.marker?.()
}
function current() {
  return {project:state.project,id:state.id,marker:state.model.grid[state.index],active:state.active,tab:state.tab,
    trace:state.trace,resolution:state.resolution,observations:state.observations,edited:state.edited,
    searchSettings:state.searchSettings,caseMode:state.caseMode}
}
function compute(project,done) {
  const model=compile(project)
  const total=model.grid.length+model.targets.reduce((s,x)=>s+x.grid.length,0)
  if (total*Math.max(1,project.layers.length)<=45000)
    return done({project,model,rows:spectrum(model),targetReport:null})
  // Large imports and edits become visible only after the full sweep succeeds.
  const dialog=el('preparing')
  html('preparing','<h2 id="prepareTitle">'+tr('计算光谱与设计指标','Computing spectrum and targets')+
    '</h2><div class="progress"><progress id="prepareProgress" max="1"></progress>'+
    button('prepareCancel',tr('取消','Cancel'))+'</div>')
  const rollback=message=>{
    dialog.close()
    render()
    notice(message,!!message)
  }
  const stop=calculate('prepare',project,[],value=>{el('prepareProgress').value=value},computed=>{
    dialog.close()
    done({project,model,...computed})
  },rollback)
  const abort=event=>{event.preventDefault();stop();rollback('')}
  click('prepareCancel',abort)
  dialog.oncancel=abort
  dialog.showModal()
}
function install(computed,opts) {
  const {model}=computed
  if (requested && opts.id===requested.id) {
    opts={...opts,tab:requested.tab}
    requested=null
  }
  const {tab='spectra',trace='power',id=null,active=0,observations=null,autoFit=false}=opts
  Object.assign(state,computed,{id,probeNm:null,resolution:opts.resolution,edited:!!opts.edited,caseMode:opts.edited?null:opts.caseMode,
    searchSettings:opts.edited?null:opts.searchSettings,
    active:Math.max(0,Math.min(active,model.thicknessNm.length-1)),
    index:nearest(model.grid,opts.marker??model.grid[Math.floor(model.grid.length/2)]),tab,trace,observations,autoFit})
  render()
}
function load(project,opts={}) {
  compute(project,computed=>{
    state.history=[]
    state.previous=null
    install(computed,opts)
  })
}
function commit(project,opts={}) {
  const snapshot=current()
  const listScroll=el('list')?.scrollTop
  compute(project,computed=>{
    state.history.push(snapshot)
    if (state.history.length>25) state.history.shift()
    const same=state.model.grid.length===computed.model.grid.length &&
      state.model.grid.every((v,i)=>v===computed.model.grid[i]) &&
      state.project.sweep.polarization===project.sweep.polarization &&
      state.project.sweep.angleDeg===project.sweep.angleDeg
    state.previous=same?state.rows:null
    install(computed,{...snapshot,...opts,edited:true})
    if (listScroll) el('list').scrollTop=listScroll
  })
}
function undo() {
  const snapshot=state.history.at(-1)
  if (!snapshot) return
  compute(snapshot.project,computed=>{
    state.history.pop()
    state.previous=null
    install(computed,snapshot)
  })
}
function choose(id,tab=shortcuts.get(id)??'spectra') {
  if (id==='audit') return loadStudy(state)
  if (id==='robust') return loadExperiment(state)
  if (id==='bias') {
    const {project,data,change}=biasExample()
    const observations={labels:['模拟 · 2 nm SiO₂ · Gao 生成，Malitson 回归','Synthetic · 2 nm SiO₂ · Gao data, Malitson fit'],data,compare:change}
    return load(project,{id,observations,marker:630,tab:'fit',autoFit:true})
  }
  const spec=presets.find(x=>x.id===id)
  guard(spec,'Unknown example')
  const observations=id==='oxide'?{labels:['模拟 · SiO₂ 103.4 nm','Synthetic · SiO₂ 103.4 nm'],data:measuredExample().data}:null
  const trace=id==='arc'?'compare':id==='cavity'?'resolution':'power'
  load(example(id),{marker:spec.marker,id,tab,trace,observations,autoFit:tab==='fit'})
}
function header() {
  const label=tr('选择示例','Select a model')
  const items=[['',tr('选择示例','Examples')],...exampleList.map(([key,zh,us])=>[key,tr(zh,us)])]
  html('bar','<div class="top"><div class="identity"><svg viewBox="0 0 40 40" aria-hidden="true">'+
    '<rect x="0" y="0" width="40" height="40" rx="11" fill="#11373e"/>'+
    '<path d="M6 25l14 7 14-7M6 19.5l14 7 14-7" fill="none" stroke="#73e1cc" stroke-width="2.3" stroke-linejoin="round"/>'+
    '<path d="M6 14l14 7 14-7-14-7z" fill="#f1c181"/></svg><strong>LumaStack</strong><span>015</span></div>'+
    findButton(en())+'<div class="top-actions"><select id="example" aria-label="'+label+'">'+options(items,state.edited?'':state.id??'')+'</select>'+
    button('openProject',tr('打开工程','Open project'))+button('saveProject',tr('保存工程','Save project'),'primary')+
    button('language',en()?'中':'EN','lang')+button('help','?','round',tr('使用说明','Help'))+'</div></div>')
  const spec=presets.find(p=>p.id===state.id)
  const title=state.caseMode && state.id==='robust'?tr('通带与阻带的设计裕量','Passband and stopband reserves'):
    state.caseMode?tr('滤光片的采样盲区','A missed filter dip'):state.id==='bias'?tr('测厚与材料偏差','Thickness and material bias'):
    spec?(en()?spec.en:spec.zh):state.project.name
  html('hero','<div><div class="eyebrow"><span></span>'+tr('薄膜光学实验台','THIN-FILM OPTICS')+
    (state.edited?tr('　·　已编辑','　·　EDITED'):'')+'</div><h1>'+esc(title)+'</h1></div>'+
    '<div class="meta"><span id="scope"></span>'+
    button('undo','↶ '+tr('撤销','Undo'),'undo')+'</div>')
  el('undo').disabled=!state.history.length
  click('undo',undo)
  change('example',()=>{if (str('example')) choose(str('example'));else el('example').value=state.edited?'':state.id??''})
  click('openProject',()=>el('projectFile').click())
  click('saveProject',()=>jsonOut('lumastack-project',state.project))
  click('language',()=>{
    if (state.tab==='fit' && state.observations?.labels && !state.edited) state.autoFit=true
    language(!en())
    rememberLanguage(en())
    render()
  })
  click('help',help)
  html('foot','<span>LumaStack　/　1.0.0</span><span>'+tr('本地计算 · 相干平面波 · 各向同性薄膜','Local calculations · Coherent plane waves · Isotropic films')+
    '</span><span>7w0nder5　·　015</span>')
}
function sweepBar() {
  const s=state.project.sweep
  html('sweep','<form id="rangeForm">'+field('startNm',tr('起始 nm','Start nm'),s.startNm)+
    field('stopNm',tr('终止 nm','End nm'),s.stopNm)+field('points',tr('采样点','Points'),s.points,1)+
    field('angleDeg',tr('入射角 °','Angle °'),s.angleDeg)+select('polarization',tr('偏振','Polarization'),polItems(),s.polarization)+
    '<button class="outline" id="setSweep">'+tr('更新','Update')+'</button></form>'+
    '<div id="pendingRange" hidden>'+tr('扫描设置尚未应用','Pending scan settings')+
    button('restoreRange',tr('还原 Esc','Restore Esc'),'quiet')+'</div>')
  const form=el('rangeForm')
  form.onsubmit=protect(event=>{
    event.preventDefault()
    const sweep={startNm:num('startNm'),stopNm:num('stopNm'),points:num('points'),angleDeg:num('angleDeg'),polarization:str('polarization')}
    commit({...state.project,sweep})
  })
  function pending(value) {
    el('surface').inert=el('labs').inert=el('stack').inert=value
    el('surface').classList.toggle('pending',value)
    el('saveProject').disabled=el('language').disabled=el('lab-find').disabled=value
    el('pendingRange').hidden=!value
  }
  pending(false)
  form.oninput=()=>{
    el('setSweep').className='primary'
    text('setSweep',tr('应用','Apply'))
    pending(true)
  }
  click('restoreRange',sweepBar)
  form.onkeydown=event=>{
    if (event.key==='Escape') {
      sweepBar()
      notice('')
    }
  }
}
function syncLabRoute() {
  if (state.id&&!state.edited) {
    const route='#'+state.id+'/'+state.tab
    if (location.hash!==route) history.replaceState(null,'',route)
  }else if (location.hash) history.replaceState(null,'','#')
}
function showTab() {
  view?.dispose?.()
  view=null
  const active=labs.find(x=>x[0]===state.tab)
  document.title=tr(active[1],active[2])+' · LumaStack'
  syncLabRoute()
  state.probeNm=null
  updateMaterial(state)
  const info=state.tab==='review'?state.project.goals.length+' '+tr('项指标','targets'):
    state.rows.length+' '+tr('点','points')+'　/　'+fmt(state.model.grid[0],7)+' – '+fmt(state.model.grid.at(-1),7)+' nm'
  text('scope',state.project.layers.length+' '+tr('层','films')+'　/　'+info)
  el('sweep').hidden=state.tab==='review'
  html('labs',labs.map(([id,cn,us])=>'<button data-tab="'+id+'" aria-pressed="'+(state.tab===id)+'">'+tr(cn,us)+'</button>').join(''))
  for (const b of el('labs').children) b.onclick=protect(()=>{
    if (state.tab===b.dataset.tab) return
    state.tab=b.dataset.tab
    sweepBar()
    showTab()
  })
  html('surface','')
  view=active[3](state)
  updateMarker(state)
}
function render() {
  reading++
  notice('')
  header()
  drawStack(state)
  sweepBar()
  showTab()
}
function help() {
  modal(tr('从膜系到测量','Stack to measurement'),
    '<h3>'+tr('先看波长，再改结构','Read the spectrum and edit the structure')+'</h3>'+
    note(tr('从上到下排列入射介质、有限膜层和半无限基底。点击曲线或拖动波长频标。修改膜厚后按回车，旧工程可以撤销。切换示例或打开新工程会清空历史。','The order is incident medium, films, then semi-infinite substrate. Pick a wavelength or drag the slider. Press Enter after editing thickness. Undo restores the last project edit. Loading an example or file clears history.'))+
    '<h3>'+tr('设计与测厚','Design and fit')+'</h3>'+
    note(tr('在「优化」定义扫描目标。用膜层右侧的菜单设置厚度边界。切换氧化层示例，在「测厚」对照拟合与核查角度，导入 CSV 可替换数据。校验采用用户提供的材料模型。','Define targets in Design and set bounds in the film menus. Try Oxide metrology and compare fitted and held-out angles. Import your own data with the measurement template. Results depend on the supplied optical models.'))+
    '<h3>'+tr('约定与边界','Conventions and limits')+'</h3>'+
    note(tr('波长与厚度使用 nm，角度以法线为零。折射率采用 n + ik，时间因子 exp(−iωt)。R 和 T 为功率比。普通计算不包含基板背面，厚窗口页单独对往返功率求和。不模拟粗糙散射、各向异性或电荷输运。','Wavelength and thickness are in nm. Angles are measured from the normal. The convention is n + ik and exp(−iωt). R and T are power fractions. The Window tab adds incoherent returns from the rear surface. Roughness, anisotropy and electrical transport are outside the model.'))+
    note(tr('工程 JSON 保存材料、结构、扫描设置、目标和变量。测量数据与计算报告请分别导出。示例为仿真。材料库和公开数据链接需要联网打开。','Project JSON saves materials, structure, sweep, targets and variables. Export observations and reports separately. All built-in examples are simulated. Source links require connectivity.')))
}
if (typeof document==='undefined') serve()
else {
  change('projectFile',async()=>{
    const token=++reading
    const {content}=await localFile(el('projectFile'))
    if (token===reading) load(parseProject(content))
  })
  let refresh
  new ResizeObserver(()=>{
    cancelAnimationFrame(refresh)
    refresh=requestAnimationFrame(()=>view?.resize?.())
  }).observe(el('workspace'))
  language(labEnglish())
  bindFinder(()=>({english:en(),views:labs,examples:exampleList,go:visitLab}))
  window.addEventListener('hashchange',()=>openStudyRoute(false))
  openStudyRoute(true)
}
