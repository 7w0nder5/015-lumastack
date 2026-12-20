import { calibrate, countExample } from '../src/calibration.mjs'
import { measurementsCsv } from '../src/fit.mjs'
import { tr,el,html,text,fmt,field,button,click,change,num,table,row,note,download,jsonOut,localFile } from './ui.mjs'

export function countPanel() {
  return '<details id="countsBox"><summary>'+tr('光谱仪计数 · 暗场与参考校正','Spectrometer counts · Dark and reference correction')+'</summary>'+
    note(tr('三次读数需有相同增益、积分时间和光路条件。参考标准的功率比和不确定度按波长填写。σ 是每个均值的标准不确定度。','Use the same gain, integration time and geometry. Provide the reference standard’s power fraction and uncertainty at each wavelength. Each σ describes uncertainty of the mean.'))+
    note(tr('校正值 = 标准值 × (样品 − 暗场) / (参考 − 暗场)。同一行暗场共用，按一阶传播合并。不同波长的相关性和仪器漂移未计入。','Corrected fraction = standard × (sample − dark) / (reference − dark). First-order propagation includes the shared dark count once. Inter-wavelength correlations and drift are excluded.'))+
    row(button('countDemo',tr('模拟计数','Demo counts'),'quiet')+button('countTemplate',tr('计数模板','Template'))+
      button('countOpen',tr('导入计数 CSV','Import counts')))+
    '<input hidden type="file" id="countFile" accept=".csv">'+row(field('countSnr',tr('参考信噪比下限','Min reference SNR'),10)+
      button('countCheck',tr('检查并校正','Check counts')))+'<div id="countName" class="note"></div>'+
    '<div id="countPreview" hidden><div id="countSummary"></div><div id="countIssues"></div>'+
    row(button('countApply',tr('用于当前工程','Use for project'),'primary')+button('countCsv',tr('校正数据 CSV','Corrected CSV'))+
      button('countJson',tr('质控报告 JSON','QC report JSON')))+'</div></details>'
}

export function countControls(active,apply) {
  let input=null,report=null,serial=0
  const reasons={
    saturation:tr('达到饱和','Saturated'),reference:tr('参考未超过暗场','Reference ≤ dark'),
    snr:tr('参考信噪比低','Low reference SNR'),range:tr('超出 [0, 1]','Outside [0, 1]'),
    uncertainty:tr('标准差超出范围','Invalid uncertainty')
  }
  function clear() {
    report=null
    el('countPreview').hidden=true
  }
  function check() {
    clear()
    report=calibrate(input.content,num('countSnr'))
    const {accepted,rejected,data,issues}=report
    const sigma=data.map(x=>x.sigma)
    const range=sigma.length?'　σ '+fmt(Math.min(...sigma),4)+' – '+fmt(Math.max(...sigma),4):''
    html('countSummary',note(tr('保留 ','Accepted ')+accepted+tr(' 条，排除 ',' · Excluded ')+rejected+range))
    html('countIssues',issues.length?table([tr('行','Line'),'nm','°',tr('通道','Channel'),tr('原因','Reason')],
      issues.slice(0,20).map(x=>[x.line,x.wavelengthNm,x.angleDeg,x.channel,reasons[x.reason]]))+
      (issues.length>20?note(tr('这里只列前 20 条，完整明细可导出。','Showing 20 issues. The report includes all.')):''):'')
    el('countPreview').hidden=false
    el('countApply').disabled=!data.some(r=>r.role==='fit')
    el('countCsv').disabled=!data.length
    text('countApply',input.demo?tr('切换到氧化层并拟合','Load oxide and fit'):tr('用于当前工程','Use for project'))
  }
  function prepare(next) {
    input=next
    clear()
    text('countName',input?.name??'')
    el('countCheck').disabled=!input
    if (input) check()
  }
  prepare(null)
  el('countSnr').oninput=clear
  click('countDemo',()=>{
    serial++
    const labels=['模拟反射计 · 103.4 nm SiO₂','Simulated reflectometer · 103.4 nm SiO₂']
    prepare({name:tr(...labels),labels,content:countExample(),demo:true})
  })
  click('countTemplate',()=>download('lumastack-counts.csv',countExample()))
  click('countOpen',()=>el('countFile').click())
  change('countFile',async()=>{
    const token=++serial
    prepare(null)
    const file=await localFile(el('countFile'))
    if (active() && token===serial) prepare(file)
  })
  click('countCheck',check)
  click('countApply',()=>apply({name:input.name,labels:input.labels,data:report.data,calibration:report},input.demo))
  click('countCsv',()=>download('lumastack-corrected.csv',measurementsCsv(report.data)))
  click('countJson',()=>jsonOut('lumastack-calibration',report))
}
