import { el,fmt,tr,esc } from './ui.mjs'
import { nearest } from '../src/spectra.mjs'

export const ink=['#0a8981','#da633b','#6357b5','#8a9da0','#c89624','#4779ab']
export const canvas=(id,label,cls='')=>'<div class="canvas '+cls+'"><canvas id="'+id+'" aria-label="'+esc(label)+'" role="img"></canvas></div>'
export function swatches(lines) {
  return '<div class="legend">'+lines.map(s=>'<span><i style="--series:'+s.color+'" class="'+(s.dash?'dash':s.dots?'dots':'')+'"></i>'+
    esc(s.name)+'</span>').join('')+'</div>'
}
export function series(name,values,i,options={}) {
  return {name,values,color:ink[i%ink.length],...options}
}
function setup(id) {
  const node=el(id),ctx=node.getContext('2d')
  const w=node.clientWidth,h=node.clientHeight
  const scale=Math.min(3,window.devicePixelRatio||1)
  node.width=Math.round(w*scale)
  node.height=Math.round(h*scale)
  ctx.scale(scale,scale)
  ctx.font='11px "Segoe UI", sans-serif'
  ctx.lineJoin='round'
  ctx.textBaseline='middle'
  return {ctx,w,h,node}
}
function steps(min,max,n) {
  const raw=(max-min)/n,unit=10**Math.floor(Math.log10(raw))
  return ([1,2,2.5,5,10].find(x=>x>=raw/unit)??10)*unit
}
function line(ctx,x,y,a,b,color,dashed=false) {
  ctx.beginPath()
  ctx.strokeStyle=color
  ctx.lineWidth=1
  if (dashed) ctx.setLineDash([3,4])
  ctx.moveTo(x,y)
  ctx.lineTo(a,b)
  ctx.stroke()
  ctx.setLineDash([])
}
function label(ctx,x,y,value,align='center',color='#62767a') {
  ctx.fillStyle=color
  ctx.textAlign=align
  ctx.fillText(value,x,y)
}
function axes(id,xs,low,high,unit,yUnit,heat=false) {
  const box=setup(id)
  const {w,h,ctx}=box
  const left=w>500?58:45,right=w-17,top=27,bottom=h-32
  const a=xs[0],b=xs.at(-1)
  if (high-low<=Math.max(1e-14,Math.abs(high)*1e-13)) {
    const pad=Math.max(1e-6,Math.abs(high)*.05)
    low-=pad
    high+=pad
  }
  const step=steps(low,high,Math.max(2,Math.floor((bottom-top)/39)))
  if (!heat) {
    low=Math.floor(low/step)*step
    high=Math.ceil(high/step)*step
  }
  const X=x=>a===b?(left+right)/2:left+(x-a)*(right-left)/(b-a)
  const Y=y=>bottom-(y-low)*(bottom-top)/(high-low)
  const xticks=Math.max(1,Math.floor((right-left-26)/78))
  const dx=(b-a)/xticks
  const xlabel=v=>{
    const str=fmt(v,6),pad=ctx.measureText(str).width/2+2
    label(ctx,Math.max(pad,Math.min(w-pad,X(v))),h-13,str)
  }
  for (let j=0;j<=(b===a?0:xticks);j++) {
    const v=a===b?a:a+j*dx
    line(ctx,X(v),top,X(v),bottom,'#eef1f0')
    xlabel(v)
  }
  const first=Math.ceil(low/step-1e-9)
  for (let j=0;j<80;j++) {
    const v=(j+first)*step
    if (v>high+step*1e-9) break
    const y=Y(v)
    line(ctx,left,y,right,y,Math.abs(v)<step*1e-9?'#c1cfcc':'#dfe8e6')
    label(ctx,left-9,y,fmt(v,4),'right')
  }
  label(ctx,3,10,yUnit,'left')
  label(ctx,right,10,unit,'right')
  return {...box,left,right,top,bottom,X,Y,low,high,
    invert:x=>a+Math.max(0,Math.min(1,(x-left)/(right-left)))*(b-a)}
}
function interact(plot,fn) {
  const node=plot.node
  node.onpointerdown=null
  node.onpointermove=null
  if (!fn) return
  const read=event=>{
    const rect=node.getBoundingClientRect()
    fn(plot.invert(event.clientX-rect.left),Math.max(0,Math.min(1,(plot.bottom-event.clientY+rect.top)/(plot.bottom-plot.top))))
  }
  node.onpointerdown=e=>{
    if (e.button!==0) return
    if (e.pointerId>=0) node.setPointerCapture(e.pointerId)
    read(e)
  }
  node.onpointermove=e=>{if (node.hasPointerCapture(e.pointerId) && e.buttons===1) read(e)}
}
export function lines(id,xs,curves,options={}) {
  const {unit='nm',yUnit='%',index,onPick,regions=[],dots=false}=options
  const valid=curves.flatMap(s=>s.values.filter(Number.isFinite))
  let low=Infinity,high=-Infinity
  for (const x of valid) {
    low=Math.min(low,x)
    high=Math.max(high,x)
  }
  if (!valid.length) { low=0;high=1 }
  const plot=axes(id,xs,options.min??low,options.max??high,unit,yUnit)
  const {ctx,X,Y,top,bottom,left,right}=plot
  ctx.save()
  ctx.beginPath()
  ctx.rect(left-2,top-3,right-left+4,bottom-top+6)
  ctx.clip()
  if (options.limit!==undefined && ['min','max'].includes(options.relation)) {
    ctx.fillStyle='#f0704413'
    const boundary=Y(options.limit)
    if (options.relation==='min') ctx.fillRect(left,boundary,right-left,bottom-boundary)
    else ctx.fillRect(left,top,right-left,boundary-top)
  }
  for (const {from,to,color} of regions) {
    ctx.fillStyle=color
    ctx.fillRect(X(from),top,X(to)-X(from),bottom-top)
  }
  for (const s of curves) {
    ctx.beginPath()
    let open=false,prev=null
    s.values.forEach((y,i)=>{
      if (!Number.isFinite(y)) { open=false;return }
      const x=X(xs[i])
      if (open && !(s.wrap && Math.abs(prev-y)>180)) ctx.lineTo(x,Y(y))
      else ctx.moveTo(x,Y(y))
      open=true
      prev=y
    })
    ctx.lineWidth=s.dash?1.7:2.3
    ctx.strokeStyle=s.color
    if (s.dash) ctx.setLineDash([6,5])
    if (!s.dots) ctx.stroke()
    ctx.setLineDash([])
    if (s.dots || dots || xs.length===1) {
      ctx.fillStyle=s.color
      s.values.forEach((y,i)=>{
        if (!Number.isFinite(y)) return
        ctx.beginPath()
        ctx.arc(X(xs[i]),Y(y),s.dots&&options.limit!==undefined?4.3:2.5,0,Math.PI*2)
        ctx.fill()
      })
    }
  }
  ctx.restore()
  if (index!=null && index>=0 && index<xs.length) {
    const x=X(xs[index])
    line(ctx,x,top,x,bottom,'#47686a',true)
    for (const s of curves) {
      if (options.limit!==undefined && (s.dash || s.dots)) continue
      const y=s.values[index]
      if (!Number.isFinite(y)) continue
      ctx.fillStyle='#fff'
      ctx.strokeStyle=s.color
      ctx.lineWidth=2.3
      ctx.beginPath()
      ctx.arc(x,Y(y),4.3,0,Math.PI*2)
      ctx.fill()
      ctx.stroke()
    }
    const tag=fmt(xs[index],9)
    const w=ctx.measureText(tag).width+16
    const x0=Math.max(left,Math.min(right-w-36,x-w/2))
    ctx.fillStyle='#15383d'
    ctx.beginPath()
    ctx.roundRect(x0,0,w,20,5)
    ctx.fill()
    label(ctx,x0+w/2,10,tag,'center','#fff')
  }
  if (!valid.length) label(ctx,(left+right)/2,(top+bottom)/2,tr('当前网格没有可显示的数据','No resolved samples'))
  interact(plot,onPick?x=>onPick(nearest(xs,x)):null)
}
const palette=[[17,36,62],[34,87,125],[11,149,150],[114,204,168],[240,228,146],[255,154,82]]
export const ramp='linear-gradient(to right,'+palette.map(rgb=>'rgb('+rgb.join(',')+')').join(',')+')'
export function heat(id,map,index,angleIndex,onPick) {
  const {wavelengthsNm:xs,anglesDeg:ys,values}=map
  const plot=axes(id,xs,ys[0],ys.at(-1),'nm','°',true)
  const {ctx,left,top,right,bottom,X,Y}=plot
  const raster=document.createElement('canvas')
  raster.width=xs.length
  raster.height=ys.length
  const rc=raster.getContext('2d'),pixels=rc.createImageData(xs.length,ys.length)
  let k=0
  for (let i=ys.length-1;i>=0;i--) for (const value of values[i]) {
    const v=Math.min(1,Math.max(0,value))*(palette.length-1),j=Math.min(palette.length-2,Math.floor(v))
    for (let c=0;c<3;c++) pixels.data[k++]=palette[j][c]+(v-j)*(palette[j+1][c]-palette[j][c])
    pixels.data[k++]=255
  }
  rc.putImageData(pixels,0,0)
  ctx.imageSmoothingEnabled=false
  ctx.drawImage(raster,left,top,right-left,bottom-top)
  const x=X(xs[index]),y=Y(ys[angleIndex])
  line(ctx,x,top,x,bottom,'#fffc',true)
  line(ctx,left,y,right,y,'#fffc',true)
  ctx.strokeStyle='#fff'
  ctx.lineWidth=2
  ctx.beginPath()
  ctx.arc(x,y,5,0,Math.PI*2)
  ctx.stroke()
  interact(plot,(a,t)=>onPick(nearest(xs,a),Math.round(t*(ys.length-1))))
}
export function histogram(id,samples) {
  let lo=0,hi=0
  for (const x of samples) {lo=Math.min(lo,x);hi=Math.max(hi,x)}
  if (hi-lo<1e-8) {lo-=.001;hi+=.001}
  // Anchor bins to zero so the failing and passing counts never mix.
  const dx=(hi-lo)/32
  const first=Math.floor(lo/dx)
  const count=Math.floor(hi/dx)-first+1
  const bins=Array(count).fill(0)
  samples.forEach(v=>bins[Math.floor(v/dx)-first]++)
  const {ctx,X,Y,bottom}=axes(id,[first*dx,(first+count)*dx],0,Math.max(...bins),tr('裕量 · 百分点','Margin · pp'),tr('次数','Trials'))
  bins.forEach((n,i)=>{
    const x=X((first+i)*dx)
    ctx.fillStyle=ink[first+i<0?1:0]
    ctx.fillRect(x+1,Y(n),Math.max(1,X((first+i+1)*dx)-x-2),bottom-Y(n))
  })
}
