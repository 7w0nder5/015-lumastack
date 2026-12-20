import { selected } from '../src/project.mjs'
import { spectrumCsv,feature,nearest,profile,profileCsv,mapCsv,numericCsv } from '../src/spectra.mjs'
import { phaseTrace } from '../src/applications.mjs'
import { instrument,instrumentCsv } from '../src/instrument.mjs'
import { tr,el,html,text,fmt,pct,field,button,select,click,change,num,str,table,panel,row,metrics,chip,note,download,progress,jobRunner } from './ui.mjs'
import { canvas,lines,series,swatches,heat,ramp } from './plots.mjs'

export function feedback(state) {
  const {model}=state
  return '<div class="marker"><button id="markerLeft" aria-label="'+tr('上一点','Previous')+'">−</button>'+
    '<input aria-label="'+tr('波长频标','Wavelength marker')+'" id="position" type="range" min="0" max="'+(model.grid.length-1)+
    '" step="1" value="'+state.index+'"><button id="markerRight" aria-label="'+tr('下一点','Next')+'">＋</button>'+
    field('markerNm','λ · nm',model.grid[state.index])+'</div>'
}
export function markerControls(state) {
  const x=state.model.grid
  el('position').oninput=()=>state.mark(num('position'))
  click('markerLeft',()=>state.mark(Math.max(0,state.index-1)))
  click('markerRight',()=>state.mark(Math.min(x.length-1,state.index+1)))
  change('markerNm',()=>state.mark(nearest(x,num('markerNm'))))
}
export function updateMarker(state) {
  if (el('position')) {
    el('position').value=state.index
    el('markerNm').value=state.model.grid[state.index]
    el('markerLeft').disabled=state.index===0
    el('markerRight').disabled=state.index===state.model.grid.length-1
  }
}

const powerLabel=key=>({R:tr('反射率','Reflectance'),T:tr('透射率','Transmittance'),A:tr('膜内吸收','Film absorption')})[key]
const powerChip=(key,x,i)=>chip(powerLabel(key),pct(x,3),'','color'+i)
const powers=['R','T','A']
const selectPower=(id,key)=>select(id,tr('通道','Channel'),powers.map(k=>[k,k+' · '+powerLabel(k)]),key)
const primary=(body)=>'<section class="panel card">'+body+'</section>'

export function spectralLab(state) {
  const {model,rows,previous}=state,grid=model.grid
  const step=grid.length>1?(grid.at(-1)-grid[0])/(grid.length-1):null
  const settings=state.resolution??{channel:'T',width:5,shape:'gaussian'}
  const views=[['power',tr('能量分配','Power balance')],['compare',tr('反射与裸基底','Bare substrate')],
    ['resolution',tr('仪器带宽','Instrument bandwidth')],
    ['polar',tr('偏振分离','Polarization')],['angles',tr('椭偏 Ψ / Δ','Ellipsometry')],
    ['phase',tr('相位','Phase')],['delay',tr('群延迟','Group delay')],['gdd',tr('群延迟色散','Group delay dispersion')]]
  html('surface',primary('<div class="heading"><h2>'+tr('光谱响应','Spectral response')+'</h2>'+
    '<div class="row controls">'+select('trace','',views,state.trace)+
    '<div id="complexOptions" class="row">'+select('phasePol','',['s','p'],state.phasePol)+
    select('phasePort','',[['r',tr('反射','Reflection')],['t',tr('透射','Transmission')]],state.phasePort)+'</div>'+
    button('spectrumCsv','↓ CSV','quiet')+'</div></div>'+
    '<div id="bandpass" class="row" hidden>'+selectPower('readPower',settings.channel)+
    select('lineShape',tr('仪器线形','Line shape'),[['gaussian',tr('高斯','Gaussian')],['triangle',tr('三角','Triangular')]],settings.shape)+
    field('bandWidth',tr('半高全宽 · nm','FWHM · nm'),settings.width)+
    '<span class="note">Δλ = '+fmt(step,7)+' nm</span></div>'+
    '<div id="bandNotice" class="warning" role="status" hidden></div>'+
    '<div id="readings"></div><div id="responseLegend"></div>'+
    canvas('response',tr('波长光谱','Wavelength spectrum'),'response')+feedback(state)+
    '<div id="traceDetail"></div>')+
    panel(tr('理想光谱摘要','Ideal spectrum summary'),'<div id="summary"></div>'))
  markerControls(state)
  let curves,unit,minimum,maximum,phaseData,reading,regions
  function plot() {
    lines('response',grid,curves,{onPick:state.mark,index:state.index,yUnit:unit,min:minimum,max:maximum,regions})
  }
  function marker() {
    const r=rows[state.index]
    const v=state.trace
    if (v==='resolution') {
      const key=state.resolution.channel,value=reading?.rows[state.index]['read'+key]
      const changePp=value==null?null:100*(value-r[key])
      html('readings',metrics(chip(tr('理想 ','Ideal ')+key,pct(r[key],3),'','color0')+
        chip(tr('模拟读数 ','Reading ')+key,pct(value,3),'','color1')+
        chip(tr('读数 − 理想','Reading − ideal'),changePp===null?'—':Math.abs(changePp)<1e-10?'0':fmt(changePp,5),tr('百分点','pp'))))
    } else if (['phase','delay','gdd'].includes(v)) {
      const p=phaseData[state.index]
      html('readings',metrics(chip(tr('相位','Phase'),fmt(p.phaseDeg),'°')+chip(tr('群延迟','Delay'),fmt(p.delayFs),'fs')+
        chip(tr('群延迟色散','GDD'),fmt(p.gddFs2),'fs²')))
    } else if (v==='angles') html('readings',metrics(chip('Ψ',fmt(r.psiDeg,7),'°','color0')+chip('Δ',fmt(r.deltaDeg,7),'°','color1')+
      chip('λ',fmt(r.wavelengthNm,7),'nm')))
    else if (v==='polar') html('readings',metrics(chip('Rs',pct(r.s.R,3),'','color0')+chip('Rp',pct(r.p.R,3),'','color1')+
      chip('Rs − Rp',pct(r.s.R-r.p.R,3))))
    else if (v==='compare') html('readings',metrics(chip(tr('膜系 R','Coated R'),pct(r.R,3),'','color0')+
      chip(tr('裸基底 R','Bare R'),fmt(curves[1].values[state.index],6),'%','color1')+
      chip(tr('反射降低','Reduction'),fmt(curves[1].values[state.index]-r.R*100),tr('百分点','pp'))))
    else html('readings',metrics(powers.map((key,i)=>powerChip(key,r[key],i)).join('')))
    plot()
  }
  function prepare() {
    const view=state.trace=str('trace')
    state.phasePol=str('phasePol')
    state.phasePort=str('phasePort')
    const phaseMode=['phase','delay','gdd'].includes(view)
    el('complexOptions').hidden=!phaseMode
    el('bandpass').hidden=view!=='resolution'
    el('bandNotice').hidden=true
    el('spectrumCsv').disabled=false
    regions=[]
    reading=null
    const data=fn=>rows.map(r=>fn(r)*100)
    unit='%'
    minimum=0
    maximum=undefined
    let tip=tr('T 为进入半无限基底的功率。A 只统计有限膜层。','T is power entering the semi-infinite substrate. A covers the finite films.')
    if (view==='power') {
      curves=powers.map((k,i)=>series(k+' · '+powerLabel(k),data(r=>r[k]),i))
      maximum=100
      if (previous) {
        curves.push(series(tr('修改前 R','Previous R'),previous.map(x=>x.R*100),3,{dash:true}))
        tip+=tr(' 虚线为同网格上一次的 R。',' Dashed line shows the previous R on this grid.')
      }
    } else if (view==='resolution') {
      const channel=str('readPower'),shape=str('lineShape'),width=str('bandWidth')
      state.resolution={channel,shape,width}
      curves=[series(tr('理想 ','Ideal ')+channel,data(r=>r[channel]),0)]
      tip=tr('假定入射光谱和探测器响应平坦。带宽只影响此处的功率读数。','Flat illumination and detector response. Bandwidth affects only the power readout in this view.')
      try {
        reading=instrument(rows,num('bandWidth'),shape)
      } catch (error) {
        el('spectrumCsv').disabled=true
        el('bandNotice').hidden=false
        const message=!step?tr('请设置有宽度的扫描波段。','Set a nonzero scan interval.'):
          !width || Number(width)/step<3-1e-12?tr('请加密采样或增大半高全宽，至少需要 3 个采样间隔。','Refine the grid or increase the FWHM to cover at least three sample intervals.'):
          tr('请扩大扫描范围或减小半高全宽。','Widen the scan or reduce the FWHM.')
        text('bandNotice',message+' '+error.message)
      }
      if (reading) {
        const {fromNm,toNm,validCount}=reading
        curves.push(series(tr('模拟读数 ','Reading ')+channel,reading.rows.map(r=>{
          const y=r['read'+channel]
          return y===null?null:y*100
        }),1,{dash:true,dots:validCount===1}))
        regions=[{from:grid[0],to:fromNm},{from:toNm,to:grid.at(-1)}].map(r=>({...r,color:'#84989d22'}))
        tip+=tr(' 灰区缺少完整带宽，读数留空。有效范围 ',' Shaded edges lack full coverage. Valid range ')+
          fmt(fromNm,8)+'–'+fmt(toNm,8)+' nm.'
      }
    } else if (view==='compare') {
      const {angleDeg,polarization}=model.project.sweep
      curves=[series(tr('膜系 R','Coated R'),data(r=>r.R),0),
        series(tr('裸基底 R','Bare R'),grid.map(nm=>{
          const ns=model.indices(nm)
          return selected([ns[0],ns.at(-1)],[],nm,angleDeg,polarization).R*100
        }),1,{dash:true})]
    } else if (view==='polar') {
      curves=[series('Rs',data(r=>r.s.R),0),series('Rp',data(r=>r.p.R),1)]
      tip=tr('使用同一入射角和同一组材料。法向入射时两条反射率曲线重合。','Both traces use the same angle and materials. Rs and Rp coincide at normal incidence.')
    } else if (view==='angles') {
      unit='°'
      curves=[series('Ψ',rows.map(x=>x.psiDeg),0),series('Δ',rows.map(x=>x.deltaDeg),1,{wrap:true})]
      tip=tr('Δ = arg(rp / rs)，范围 [0°, 360°)。反射零点处相位未定义。','Δ = arg(rp / rs) in [0°, 360°). Phase is undefined at a reflection null.')
    } else {
      phaseData=phaseTrace(rows,state.phasePol,state.phasePort)
      const [key,label]=view==='phase'?['phaseDeg','°']:view==='delay'?['delayFs','fs']:['gddFs2','fs²']
      unit=label
      minimum=undefined
      curves=[series(state.phasePort+state.phasePol,phaseData.map(x=>x[key]),0,{wrap:view==='phase'})]
      tip=tr('相位差超过 150° 或振幅接近零时不计算导数。加密波长网格检查相位混叠。','Derivatives are omitted near nulls or phase steps above 150°. Refine the grid to check aliasing.')
    }
    html('traceDetail',note(tip))
    html('responseLegend',swatches(curves))
    marker()
  }
  for (const id of ['trace','phasePol','phasePort','readPower','lineShape']) change(id,prepare)
  el('bandWidth').oninput=prepare
  click('spectrumCsv',()=>{
    if (state.trace==='resolution') download('lumastack-instrument.csv',instrumentCsv(reading))
    else if (['phase','delay','gdd'].includes(state.trace)) download('lumastack-phase.csv',numericCsv(phaseData))
    else download('lumastack-spectrum.csv',spectrumCsv(rows))
  })
  const results=powers.map(key=>feature(grid,rows.map(r=>r[key]),key==='R'?'min':'max'))
  const flat=r=>grid.length>1 && r.max-r.min<1e-12
  html('summary','<div class="summaries">'+results.map((r,i)=>'<button id="jump'+i+'"'+(flat(r)?' disabled':'')+'><span>'+
    (i===0?tr('最低 R','Min R'):tr('最高 ','Max ')+powers[i])+'</span><strong>'+pct(r.value,3)+'</strong>'+
    '<small>'+(flat(r)?tr('无明显起伏','Flat trace'):fmt(r.position,7)+' nm ↗')+'</small></button>').join('')+'</div>'+
    note(tr('按波长积分的全带平均','Wavelength-weighted averages')+'　'+results.map((r,i)=>powers[i]+' '+pct(r.mean)).join('　')))
  results.forEach((r,i)=>click('jump'+i,()=>state.mark(r.index)))
  prepare()
  return {resize:plot,marker}
}
export function fieldLab(state) {
  const {model}=state
  if (!model.thicknessNm.length) {
    html('surface',panel(tr('场分布','Field profile'),note(tr('先添加一层薄膜。','Add a film first.'))))
    return {}
  }
  html('surface',panel(tr('层内场分布','Depth profile'),'<div id="fieldStats"></div>'+canvas('depth',tr('膜层深度','Depth'),'response')+
    '<div id="fieldValue" class="note"></div>'+feedback(state)+note(tr('深度从入射界面起算。界面两侧分别采样，法向电场可出现跳变。','Depth starts at the incident surface. Both sides of interfaces are sampled. Normal E can be discontinuous.')),
    row(select('fieldMode','',[['intensity','|E|² / |E₀|²'],['flux',tr('净功率流','Net flux')],['absorptionPerNm',tr('吸收密度','Absorption density')]],'intensity')+
      button('depthCsv','↓ CSV','quiet')))+
    panel(tr('分层吸收和厚度灵敏度','Layer loss and thickness sensitivity'),'<div id="layersData"></div>'+
      note(tr('偏导数表示每增加 1 nm 引起的局部一阶变化。分别改变每一层。','Local first-order power changes per nm, perturbing one layer at a time.'))))
  markerControls(state)
  let result,index=0
  function draw() {
    const key=str('fieldMode'),unit=key==='intensity'?'|E|²':key==='flux'?'P / P₀':'1/nm'
    const xs=result.rows.map(r=>r.depthNm)
    const seriesData=series(unit,result.rows.map(r=>r[key]),key==='intensity'?0:key==='flux'?2:1)
    lines('depth',xs,[seriesData],{yUnit:unit,min:0,index,
      regions:result.layers.map((x,i)=>({from:x.startNm,to:x.startNm+x.thicknessNm,color:i%2?'#efac651f':'#278e8911'})),
      onPick:i=>{index=i;draw()}})
    const hit=result.rows[index]
    text('fieldValue','#'+hit.layer+' · '+fmt(hit.depthNm,7)+' nm　 '+unit+' = '+fmt(hit[key],7))
  }
  function marker() {
    result=profile(model,model.grid[state.index],Math.min(161,Math.floor(90000/model.thicknessNm.length)))
    const strongest=result.rows.reduce((a,b)=>a.intensity>b.intensity?a:b)
    index=result.rows.indexOf(strongest)
    html('fieldStats',metrics(chip('λ',fmt(result.wavelengthNm),'nm')+chip(tr('峰值场强比','Peak |E|²'),fmt(strongest.intensity),'×')+
      powerChip('A',result.A,2)))
    html('layersData',table(['#',tr('材料','Material'),'n','k','A','∂R / nm','∂T / nm','∂A / nm'],
      result.layers.map(l=>[l.layer,model.items[l.layer].name,...l.index.map(x=>fmt(x)),pct(l.absorption,4),fmt(l.dR),fmt(l.dT),fmt(l.dA)])))
    draw()
  }
  marker()
  change('fieldMode',draw)
  click('depthCsv',()=>download('lumastack-field.csv',profileCsv(result)))
  return {marker,resize:draw}
}

export function angularLab(state) {
  const {model,project}=state
  html('surface',panel(tr('角度与波长','Angle and wavelength'),
    '<form id="mapInputs">'+row(field('fromDeg',tr('起点 °','From °'),0)+field('toDeg',tr('终点 °','To °'),85)+
      field('angles',tr('角度点数','Angles'),81,1)+selectPower('mapChannel','R')+
      button('mapRun',tr('计算角谱','Calculate'),'primary'))+'</form>'+progress()+
    '<div id="mapped" hidden><div id="mapStats"></div>'+canvas('mapCanvas',tr('角度光谱','Angle map'),'response')+
      '<div class="scale"><span>0%</span><i style="background:'+ramp+'"></i><span>100%</span></div>'+
      feedback(state)+row(button('mapSet',tr('使用所选角度','Use angle'))+button('mapCsv','↓ CSV','quiet'))+
      note(tr('点击图中任一点选择角度和波长。导出的每行对应一个角度，各列按波长排列。','Pick a position to select angle and wavelength. CSV rows are angles, columns are wavelengths.'))+'</div>'))
  markerControls(state)
  const jobs=jobRunner()
  let result,angleIndex
  function draw() {
    if (!result) return
    heat('mapCanvas',result,state.index,angleIndex,(i,j)=>{angleIndex=j;state.mark(i)})
    html('mapStats',metrics(chip('λ',fmt(model.grid[state.index]),'nm')+chip('θ',fmt(result.anglesDeg[angleIndex]),'°')+
      chip(result.quantity,pct(result.values[angleIndex][state.index],3),'','color0')))
  }
  function clear() {jobs.cancel(false);result=null;el('mapped').hidden=true}
  el('mapInputs').oninput=clear
  el('mapInputs').onsubmit=e=>e.preventDefault()
  function run() {
    clear()
    const opts={fromDeg:num('fromDeg'),toDeg:num('toDeg'),angles:num('angles'),quantity:str('mapChannel'),polarization:project.sweep.polarization}
    return jobs.run('map',project,[opts],data=>{
      result=data
      angleIndex=nearest(result.anglesDeg,project.sweep.angleDeg)
      el('mapped').hidden=false
      draw()
    })
  }
  click('mapRun',run)
  click('mapSet',()=>state.commit({...project,sweep:{...project.sweep,angleDeg:result.anglesDeg[angleIndex]}},{tab:'spectra'}))
  click('mapCsv',()=>download('lumastack-angle-'+result.quantity+'.csv',mapCsv(result)))
  run()
  return {marker:draw,resize:draw,dispose:jobs.dispose}
}
