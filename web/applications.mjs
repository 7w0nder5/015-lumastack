import { tr,el,html,text,fmt,pct,field,button,select,click,change,num,str,table,panel,row,metrics,chip,note,download,jsonOut,progress,jobRunner,localFile } from './ui.mjs'
import { canvas,lines,series,swatches } from './plots.mjs'
import { feedback,markerControls } from './analysis.mjs'
import { nearest,numericCsv } from '../src/spectra.mjs'
import { parseSource } from '../src/applications.mjs'

export function windowLab(state) {
  const {model}=state
  html('surface',panel(tr('厚基板的背面反射','Back reflection from a thick plate'),
    row(field('exitN',tr('出射介质 n','Exit medium n'),1)+field('passThrough',tr('单程功率通过率 %','One pass %'),100)+
      button('plateRun',tr('计算','Calculate'),'primary')+button('plateExample',tr('窗口示例','Window example')))+
    progress()+'<div id="plateResults" hidden><div id="plateRead"></div><div id="plateKey"></div>'+
      canvas('platePlot',tr('厚基板透射','Plate transmission'),'response')+feedback(state)+
      note(tr('背面为裸界面。基板使用透明介质，往返光束相位不相关。单程通过率沿光路定义，适用于各次穿越。','The back surface is bare. Returns through the transparent plate are mutually incoherent. One-pass survival applies to every traversal along the ray.'))+
      button('plateCsv','↓ CSV')+'</div>'))
  markerControls(state)
  const jobs=jobRunner()
  let data,curves
  function clear() {
    data=null
    el('plateResults').hidden=true
    jobs.cancel(false)
  }
  function draw() {
    if (!data) return
    const r=data[state.index]
    html('plateRead',metrics(chip(tr('进入基板','Into plate'),pct(r.firstT))+
      chip(tr('最终透射','Through plate'),pct(r.T),'','color0')+chip(tr('总反射','Reflected'),pct(r.R),'','color1')+
      chip(tr('基板吸收','Bulk loss'),pct(r.plateA))))
    lines('platePlot',model.grid,curves,{min:0,index:state.index,onPick:state.mark})
  }
  function run() {
    clear()
    jobs.run('plate',model.project,[num('exitN'),num('passThrough')/100],result=>{
      data=result
      curves=[series(tr('最终透射','Through plate'),data.map(r=>r.T*100),0),
        series(tr('首次透入','First pass'),data.map(r=>r.firstT*100),3,{dash:true}),
        series(tr('反射','Reflected'),data.map(r=>r.R*100),1),series(tr('膜层损耗','Film loss'),data.map(r=>r.filmA*100),2)]
      html('plateKey',swatches(curves))
      el('plateResults').hidden=false
      draw()
    })
  }
  for (const id of ['exitN','passThrough']) el(id).oninput=clear
  click('plateCsv',()=>download('lumastack-window.csv',numericCsv(data)))
  click('plateExample',()=>state.example('window','window'))
  click('plateRun',run)
  run()
  return {marker:draw,resize:draw,dispose:jobs.dispose}
}

export function sensorLab(state) {
  const {model,project}=state
  const nm=model.grid[state.index]
  html('surface',panel(tr('角度型折射率传感','Angular refractive index sensing'),
    note(tr('固定波长、膜系与偏振，改变半无限基底的实部折射率。寻找两个区间内部的反射谷。','Change the real index of the substrate at fixed wavelength, stack and polarization. Locate a reflection minimum inside each scan.'))+
    '<div id="senseControls">'+row(field('senseNm','λ · nm',nm)+field('senseLow',tr('起点 °','From °'),66)+
      field('senseHigh',tr('终点 °','To °'),79)+field('senseStep',tr('点数','Samples'),521,1)+field('senseDn','Δn',.005))+
    row(button('senseRun',tr('追踪反射谷','Locate dips'),'primary')+button('senseExample',tr('金膜传感示例','Gold sensor example')))+'</div>'+
    progress()+'<div id="senseResults" hidden><div id="senseRead"></div><div id="senseLegend"></div>'+
    canvas('senseGraph',tr('折射率扰动与反射率变化','Reflectance with index change'),'response')+
    '<div class="note" id="senseValue"></div><div id="senseTable"></div>'+
    row(button('senseCsv','↓ CSV')+button('senseJson','↓ JSON'))+
    note(tr('每条曲线需有唯一的内部谷。角度灵敏度为角位移除以 Δn，不计噪声与仪器角分辨率。宽度按扫描内最大和最小反射率的中点计算。',
      'Each scan needs a single interior dip. Sensitivity is angular shift divided by Δn. Noise and angular resolution are excluded. Width uses the midpoint of the scan extrema.'))+'</div>'))
  const jobs=jobRunner()
  let data,curves,index
  function clear() {jobs.cancel(false); data=null; el('senseResults').hidden=true}
  el('senseControls').oninput=clear
  function draw() {
    if (!data) return
    lines('senseGraph',data.rows.map(r=>r.angleDeg),curves,{unit:'°',index,min:0,onPick:i=>{index=i;draw()}})
    const r=data.rows[index]
    text('senseValue',fmt(r.angleDeg,7)+'°　 R₀ '+pct(r.original,3)+'　 R₁ '+pct(r.shifted,3))
  }
  function run() {
    clear()
    return jobs.run('sensor',project,[{wavelengthNm:num('senseNm'),fromDeg:num('senseLow'),toDeg:num('senseHigh'),
      angles:num('senseStep'),deltaN:num('senseDn'),polarization:project.sweep.polarization}],result=>{
      data=result
      index=data.baseline.index
      el('senseResults').hidden=false
      curves=[series('n = '+fmt(data.index,7),data.rows.map(r=>r.original*100),0),
        series('n = '+fmt(data.index+data.config.deltaN,7),data.rows.map(r=>r.shifted*100),1)]
      html('senseLegend',swatches(curves))
      html('senseRead',metrics(chip(tr('初始角度','Before'),fmt(data.baseline.angleDeg,7),'°','color0')+
        chip(tr('扰动后','After'),fmt(data.shifted.angleDeg,7),'°','color1')+
        chip(tr('角度灵敏度','Sensitivity'),fmt(data.sensitivityDegPerRIU,6),'°/RIU')))
      html('senseTable',table(['n',tr('内部谷数','Minima'),tr('谷底 R','Dip R'),tr('半深宽度','Width °')],
        [data.baseline,data.shifted].map((s,i)=>[fmt(data.index+i*data.config.deltaN,7),s.minima,pct(s.reflectance,4),fmt(s.width,6)]))+
        (data.shiftDeg===null?note(tr('无法唯一定位反射谷。请检查区间、采样间隔与偏振。','No unique dip. Review range, resolution and polarization.')):''))
      draw()
    })
  }
  click('senseRun',run)
  click('senseExample',()=>state.example('sensor','sensor'))
  click('senseCsv',()=>download('lumastack-sensor.csv',numericCsv(data.rows)))
  click('senseJson',()=>jsonOut('lumastack-sensor',data))
  run()
  return {resize:draw,dispose:jobs.dispose}
}

export function detectorLab(state) {
  const {project,model}=state
  const options=project.layers.map((l,i)=>[i+1,'#'+(i+1)+' · '+model.items[i+1].name])
  const active=['gaas','detector'].includes(state.id)?2:1
  const lightTypes=[['thermal',tr('黑体谱形','Thermal shape')],['gaussian',tr('高斯谱','Gaussian')],['flat',tr('平坦谱','Flat')],['table','CSV']]
  html('surface',panel(tr('光吸收与电流','Absorption and photocurrent'),
    '<div id="detectorFields">'+row(select('activeLayer',tr('有源层','Active layer'),options,Math.min(options.length,active))+
      field('collection',tr('收集概率 %','Collection %'),85)+select('lightType',tr('入射光谱','Source'),lightTypes,'thermal'))+
    '<div class="row" id="lightControls"></div>'+
    row(button('lightRun',tr('计算光电流','Integrate'),'primary')+button('lightExample',tr('薄硅示例','Silicon example')))+'</div>'+
    progress()+'<div id="photoResults" hidden><div id="lightStats"></div><div id="lightLegend"></div>'+
    canvas('lightGraph',tr('有源层吸收与外量子效率','Active absorption and EQE'))+
    '<div class="note" id="lightValue"></div>'+feedback(state)+'<div id="powerTable"></div>'+
    note(tr('积分限于当前波段。以有源层吸收率乘固定收集概率估算外量子效率，不含增益、暗电流与载流子输运。黑体谱按给定总功率归一化。',
      'Integration covers this band only. EQE assumes a fixed collection probability for active-layer absorption. Gain, dark current and transport are excluded. Thermal spectra are normalized to the specified power.'))+
    row(button('lightCsv','↓ CSV')+button('lightJson','↓ JSON'))+'</div>'))
  const jobs=jobRunner()
  markerControls(state)
  let data,curves,config,revision=0
  function clear() {revision++;jobs.cancel(false);data=null;el('photoResults').hidden=true}
  el('detectorFields').oninput=clear
  function controls() {
    const type=str('lightType')
    html('lightControls',type==='table'?'<label>λ · nm, W/m²/nm<input type="file" id="lightFile" accept=".csv"></label>'+
      note('wavelengthNm,irradianceWm2Nm'):field('lightPower',tr('波段功率 W/m²','Band power W/m²'),1000)+
      (type==='thermal'?field('lightTemp','K',5778):type==='gaussian'?
        field('lightCenter',tr('中心 nm','Center nm'),model.grid[state.index])+field('lightWidth','FWHM · nm',40):''))
  }
  function draw() {
    if (!data) return
    lines('lightGraph',model.grid,curves,{index:state.index,onPick:state.mark,min:0,max:100})
    const v=data.rows[state.index]
    text('lightValue',fmt(v.wavelengthNm)+' nm　 '+fmt(v.irradianceWm2Nm)+' W/m²/nm　 EQE '+pct(v.eqe)+'　 '+fmt(v.responsivityAW)+' A/W')
  }
  async function run() {
    clear()
    const type=str('lightType'),token=revision
    const source={type}
    if (type==='table') {
      const file=await localFile(el('lightFile'),true)
      if (token!==revision || !jobs.active()) return
      source.data=parseSource(file.content)
    } else source.powerWm2=num('lightPower')
    if (type==='thermal') source.temperatureK=num('lightTemp')
    if (type==='gaussian') Object.assign(source,{centerNm:num('lightCenter'),fwhmNm:num('lightWidth')})
    config={source,collection:num('collection')/100,activeLayers:[Number(str('activeLayer'))]}
    return jobs.run('detector',project,[config],result=>{
      data=result
      el('photoResults').hidden=false
      curves=[series(tr('有源层吸收','Active'),data.rows.map(x=>100*x.active),0),
        series('EQE',data.rows.map(x=>100*x.eqe),2),series(tr('寄生吸收','Parasitic'),data.rows.map(x=>100*(x.A-x.active)),1)]
      html('lightLegend',swatches(curves))
      html('lightStats',metrics(chip(tr('电流密度','Photocurrent'),fmt(data.currentMAcm2,6),'mA/cm²','color0')+
        chip(tr('平均响应度','Responsivity'),fmt(data.meanResponsivityAW),'A/W')+
        chip(tr('有源层吸收','Active absorption'),pct(data.activeWm2/data.incidentWm2))))
      html('powerTable',table([tr('功率分配','Power balance'),'W/m²',tr('占比','Share')],
        [[tr('总入射','Incident'),data.incidentWm2],[tr('反射','Reflection'),data.reflectedWm2],
          ...data.perLayerWm2.map((w,i)=>['#'+(i+1)+' · '+model.items[i+1].name,w]),
          [tr('进入基底','Into substrate'),data.transmittedWm2]].map(([k,v])=>[k,fmt(v,7),pct(v/data.incidentWm2,3)])))
      draw()
    })
  }
  controls()
  change('lightType',controls)
  click('lightRun',run)
  click('lightExample',()=>state.example('detector','photo'))
  click('lightCsv',()=>download('lumastack-current.csv',numericCsv(data.rows)))
  click('lightJson',()=>jsonOut('lumastack-current',{config,result:data}))
  run()
  return {marker:draw,resize:draw,dispose:jobs.dispose}
}
