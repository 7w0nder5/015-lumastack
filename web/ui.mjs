import { decimal, guard } from '../src/numeric.mjs'

let english=false
export function language(value) {
  english=value
  document.documentElement.lang=english?'en':'zh-CN'
}
export const en=()=>english
export const tr=(cn,us)=>english?us:cn
export const el=id=>document.getElementById(id)
export const text=(id,value)=>{el(id).textContent=value}
export const html=(id,value)=>{el(id).innerHTML=value}
export const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;')
export const str=id=>el(id).value
export const num=id=>decimal(str(id),el(id).labels?.[0]?.textContent||id)
export function fmt(x,digits=5) {
  if (x===null || x===undefined || !Number.isFinite(x)) return '—'
  if (!x) return '0'
  if (Math.abs(x)<.0001 || Math.abs(x)>=1e6) return x.toExponential(Math.min(4,digits-1))
  return String(+x.toPrecision(digits))
}
export const pct=(x,d=2)=>x==null||!Number.isFinite(x)?'—':(x*100).toFixed(d)+'%'
export const chip=(label,value,unit='',tone='')=>'<div class="metric '+tone+'"><span>'+esc(label)+
  '</span><b>'+esc(value)+'<small>'+esc(unit)+'</small></b></div>'
export const note=message=>'<p class="note">'+esc(message)+'</p>'
export function button(id,label,kind='',title=label) {
  return '<button type="button" id="'+id+'" class="'+kind+'" title="'+esc(title)+'">'+esc(label)+'</button>'
}
export function field(id,label,value,step='any') {
  return '<label>'+esc(label)+'<input id="'+id+'" type="number" step="'+step+'" value="'+esc(value)+'"></label>'
}
export function options(items,value) {
  return items.map(item=>{
    const [id,label]=Array.isArray(item)?item:[item,item]
    return '<option value="'+esc(id)+'"'+(String(id)===String(value)?' selected':'')+'>'+esc(label)+'</option>'
  }).join('')
}
export function select(id,label,items,value) {
  return '<label>'+esc(label)+'<select id="'+id+'">'+options(items,value)+'</select></label>'
}
export const polItems=()=>[['mean',tr('非偏振','Unpolarized')],['s','s · TE'],['p','p · TM']]
export function table(headers,rows,cls='') {
  return '<div class="table '+cls+'"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>'
}
export function panel(title,body,aside='') {
  return '<section class="panel card"><div class="heading"><h2>'+esc(title)+'</h2>'+aside+'</div>'+body+'</section>'
}
export const row=body=>'<div class="row">'+body+'</div>'
export const metrics=body=>'<div class="metrics">'+body+'</div>'
export function notice(message,bad=true) {
  const m=el('message')
  m.hidden=!message
  m.className=bad?'bad':'good'
  m.textContent=message
}
export function protect(fn) {
  return async event=>{
    try { notice('');await fn(event) }
    catch (err) { notice(err.message) }
  }
}
export const click=(id,fn)=>{el(id).onclick=protect(fn)}
export const change=(id,fn)=>{el(id).onchange=protect(fn)}
export function download(name,data,mime='text/csv') {
  const a=document.createElement('a')
  a.download=name
  a.href=URL.createObjectURL(new Blob([data],{type:mime+';charset=utf-8'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export function jsonOut(name,value) {
  download(name+'.json',JSON.stringify(value,(_,x)=>{
    guard(typeof x!=='number' || Number.isFinite(x),'Nonfinite report')
    return x
  },2)+'\n','application/json')
}
export async function localFile(input,keep=false) {
  const file=input.files[0]
  if (!keep) input.value=''
  guard(file && file.size<=8*1024*1024,tr('请选择不超过 8 MiB 的文件','Choose a file up to 8 MiB'))
  return {name:file.name,content:await file.text()}
}
export function modal(title,body) {
  const d=el('dialog')
  d.innerHTML='<div class="heading"><h2>'+esc(title)+'</h2>'+button('closeDialog','×','round',tr('关闭','Close'))+'</div>'+body+
    '<p id="dialogError" role="alert"></p>'
  click('closeDialog',()=>d.close())
  d.showModal()
}
export function dialogAction(id,fn) {
  el(id).onclick=async()=>{
    try { text('dialogError',''); await fn() }
    catch (e) { text('dialogError',e.message) }
  }
}
export function progress() {
  return '<div class="progress" id="activity" hidden><progress id="fraction" max="1"></progress>'+
    '<span id="percent"></span>'+button('cancel',tr('取消','Cancel'))+'</div><div id="feedback" role="status"></div>'
}
const workerUrl=typeof document==='undefined'?null:URL.createObjectURL(
  new Blob([document.currentScript.textContent],{type:'text/javascript'}))
export function calculate(name,project,args,onProgress,onDone,onError) {
  const worker=new Worker(workerUrl)
  let stopped=false
  const stop=()=>{
    stopped=true
    worker.terminate()
  }
  worker.onerror=e=>{
    if (stopped) return
    stop()
    onError(e.message||tr('计算线程启动失败','Worker unavailable'))
  }
  worker.onmessage=e=>{
    if (stopped) return
    const data=e.data
    if ('progress' in data) return onProgress(data.progress)
    stop()
    if ('error' in data) onError(data.error)
    else {
      try {onDone(data.result)}
      catch (error) {onError(error.message)}
    }
  }
  try {worker.postMessage({name,project,args})}
  catch (error) {stop();throw error}
  return stop
}

export function jobRunner() {
  let stop=null,disposed=false
  function cancel(show=true) {
    stop?.()
    stop=null
    if (disposed) return
    el('activity').hidden=true
    text('feedback',show?tr('已取消','Cancelled'):'')
  }
  click('cancel',()=>cancel())
  return {
    active:()=>!disposed,
    cancel,
    dispose:()=>{disposed=true;cancel(false)},
    run(name,project,args,onDone) {
      if (disposed) return
      cancel(false)
      el('activity').hidden=false
      el('fraction').value=0
      text('percent','0%')
      const fail=message=>{
        if (disposed) return
        cancel(false)
        text('feedback',message)
      }
      try {
        stop=calculate(name,project,args,value=>{
          el('fraction').value=value
          text('percent',Math.floor(value*100)+'%')
        },result=>{cancel(false);onDone(result)},fail)
      } catch (err) {fail(err.message)}
    }
  }
}
