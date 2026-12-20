import { film, variable, mirrors, quarterWave } from '../src/examples.mjs'
import { library, materials, material, opticalIndex, rangeOf, importTable } from '../src/materials.mjs'
import { between, guard } from '../src/numeric.mjs'
import { tr,el,html,text,esc,fmt,field,button,select,options,click,change,num,str,modal,dialogAction,localFile,note,row } from './ui.mjs'

const tones=['#46d5c2','#e4ac64','#85bfe2','#bc9fea','#f38770','#82c996','#e0d990']
export function layerColor(state,i) {
  const m=state.model.items[i+1]
  return tones[state.model.items.indexOf(m)%tones.length]
}
export function materialList(state) {
  return Array.from(state.model.map.values(),r=>[r.key,r.name])
}
function diagram(state) {
  const {layers}=state.project
  const d=layers.map(l=>l.thicknessNm)
  const count=d.length
  const weights=d.map(x=>1+Math.log10(1+x))
  const sum=weights.reduce((a,b)=>a+b,0)
  const height=Math.min(79,21*count+8)
  let depth=0
  function slab(y,h,color,index,top) {
    const thick=Math.max(.22,h-.6)
    const front='0,0 123,30 123,'+(30+thick)+' 0,'+thick
    const right='123,30 200,-4 200,'+(thick-4)+' 123,'+(30+thick)
    return '<g transform="translate(58 '+(y+60)+')" fill="'+color+'">'+
      (top?'<polygon points="0,0 77,-34 200,-4 123,30" stroke="#fff6" stroke-width=".7"/>'+
        '<polygon points="0,0 77,-34 200,-4 123,30" fill="url(#shine)"/>':'')+
      '<polygon points="'+front+'" opacity=".91"/><polygon points="'+right+'" opacity=".62"/>'+
      (index===state.active && index>=0?'<path d="M -17 '+(thick/2)+' h 12" stroke="#ffe399" stroke-width="2"/>':'')+'</g>'
  }
  const substrates=slab(height,24,'#59738a',-1,true)
  const films=d.map((v,i)=>{
    const y=depth,h=height*weights[i]/sum
    depth+=h
    return slab(y,h,layerColor(state,i),i,i===0)
  }).reverse().join('')
  const angle=state.project.sweep.angleDeg
  const spread=8+Math.sin(angle*Math.PI/180)*61
  return '<svg viewBox="0 0 316 198" role="img" aria-label="'+tr('薄膜分层示意，非等比例','Layer schematic, not to scale')+'">'+
    '<defs><linearGradient id="shine" x2=".85" y2=".65"><stop stop-color="#fff" stop-opacity=".6"/><stop offset=".55" stop-color="white" stop-opacity=".14"/><stop offset="1" stop-color="#051e38" stop-opacity=".22"/></linearGradient>'+
    '<pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r=".7" fill="#d3ede820"/></pattern></defs>'+
    '<rect width="316" height="198" fill="url(#dots)"/>'+
    '<g transform="translate(0 '+(12+(79-height)*.32)+')">'+substrates+films+
    '<path d="M158 1 V58" stroke="#fbffff7a" stroke-dasharray="3 4"/>'+
    '<path d="M'+(158-spread)+' 1 L158 58 L'+(158+spread)+' 1" fill="none" stroke="#fad284" stroke-width="2"/>'+
    '<circle cx="158" cy="58" r="7" fill="#fff2c050"/><circle cx="158" cy="58" r="3" fill="#fff"/>'+
    '<path d="M158 58 L'+(158+spread*.42)+' '+(height+104)+'" fill="none" stroke="#fffbd8" stroke-width="1.6" stroke-dasharray="3 3"/>'+
    '</g><g fill="#b9d0d6" font-size="10" font-family="monospace"><text x="15" y="20">θ '+fmt(angle,4)+'°</text>'+
    '<text x="301" y="20" text-anchor="end">'+count+' '+tr('层','FILMS')+'</text><text x="15" y="185">'+tr('结构示意','SCHEMATIC')+'</text>'+
    '<text x="301" y="185" text-anchor="end">Σ '+fmt(d.reduce((a,b)=>a+b,0),6)+' nm</text></g></svg>'
}
function libraryDialog(state) {
  const wl=state.model.grid[state.index],all=materialList(state)
  const first=state.project.layers[state.active]?.material??state.project.substrate
  modal(tr('材料与色散','Materials and dispersion'),
    row(select('libMaterial',tr('记录','Record'),all,first)+field('libWave','λ · nm',wl))+
    '<div class="material-info" id="libInfo"></div>'+
    '<h3>'+tr('添加到当前工程','Add to this project')+'</h3>'+
    row(select('newType',tr('模型','Model'),[['constant',tr('常数 n + ik','Constant n + ik')],['table','n, k · CSV'],['cauchy','Cauchy']],'constant')+
      '<label>'+tr('标识','Key')+'<input id="newKey" value="film'+(state.project.materials.length+1)+'"></label>'+
      '<label>'+tr('名称','Name')+'<input id="newName" value="'+tr('自定义薄膜','Custom film')+'"></label>')+
    '<div id="newValues"></div>'+row(button('addMaterial',tr('保存材料','Save material'),'primary'))+
    note(tr('内置常数为示例设定。材料表来自 refractiveindex.info，禁止超出记录范围。具体制程会影响光学常数。',
      'Constants are illustrative. Tabulated records come from refractiveindex.info. No extrapolation. Optical properties vary with processing.')))
  function preview() {
    const item=material(state.model.map,str('libMaterial'))
    const range=rangeOf(item.model)
    let label
    try {
      const [n,k]=opticalIndex(item,num('libWave'))
      label='n = '+fmt(n,8)+'　 k = '+fmt(k,8)
    } catch (e) { label=e.message }
    html('libInfo','<b>'+esc(label)+'</b>'+note(item.model.type+' · '+range.join(' – ')+' nm')+
      (library.includes(item) && item.source?'<a href="'+esc(item.source)+'" target="_blank" rel="noreferrer">'+tr('原始记录 ↗','Source ↗')+'</a>　'+
      item.refs.map(url=>'<a href="'+esc(url)+'" target="_blank" rel="noreferrer">'+esc(url.slice(16))+'</a>').join('　'):''))
  }
  function parameters() {
    const type=str('newType')
    html('newValues',type==='table'?'<input id="materialFile" type="file" accept=".csv">'+note('wavelengthNm,n,k'):
      type==='cauchy'?row(field('newA','A',1.5)+field('newB','B · μm²',.004)+field('newC','C · μm⁴',0)+
        field('newStart',tr('起始 nm','From nm'),380)+field('newStop',tr('终止 nm','To nm'),1000)):
      row(field('newN','n',1.8)+field('newK','k',0)))
  }
  change('libMaterial',preview)
  change('libWave',preview)
  change('newType',parameters)
  parameters()
  preview()
  dialogAction('addMaterial',async()=>{
    const key=str('newKey'),name=str('newName'),type=str('newType')
    const current=state.project
    const item=type==='table'?importTable((await localFile(el('materialFile'))).content,key,name):
      {key,name,model:type==='constant'?{type,n:num('newN'),k:num('newK')}:
        {type,rangeNm:[num('newStart'),num('newStop')],coefficients:[num('newA'),num('newB'),num('newC')]}}
    if (state.project!==current || !el('dialog').open) return
    const custom=[...current.materials,item]
    materials(custom)
    state.commit({...current,materials:custom})
    el('dialog').close()
  })
}

function builder(state) {
  const list=materialList(state)
  modal(tr('四分之一波膜系','Quarter-wave builder'),row(
    select('builderMode',tr('结构','Structure'),[['single',tr('单层','Single')],['mirror','DBR'],['cavity',tr('谐振腔','Cavity')]],'mirror')+
    field('builderNm',tr('设计波长 · nm','Design λ · nm'),state.model.grid[state.index])+
    field('builderPairs',tr('周期数','Pairs'),5,1))+
    row(select('builderH',tr('高折射率或单层','High or single'),list,'nitride')+select('builderL',tr('低折射率','Low'),list,'silica'))+
    note(tr('按法向入射与实部折射率设计。替换有限膜层和厚度变量，保留两端介质、扫描范围与目标。可撤销。',
      'Uses real indices at normal incidence. Replaces films and variables while keeping external media, scan and targets. Undo is available.'))+
    button('builderGo',tr('替换膜层','Replace films'),'primary'))
  function sync() {
    const one=str('builderMode')==='single'
    el('builderPairs').disabled=one
    el('builderL').disabled=one
  }
  change('builderMode',sync)
  dialogAction('builderGo',()=>{
    const {map}=state.model,high=str('builderH'),mode=str('builderMode'),wl=num('builderNm')
    const layers=mode==='single'?[quarterWave(map,high,wl)]:mirrors(map,high,str('builderL'),num('builderPairs'),wl,mode==='cavity')
    const variables=[]
    for (const value of new Set(layers.map(l=>l.thicknessNm))) {
      const ids=layers.flatMap((l,i)=>l.thicknessNm===value?[i+1]:[])
      variables.push(variable(ids,value*.6,value*1.4))
    }
    state.commit({...state.project,layers,variables},{active:0})
    el('dialog').close()
  })
}
function materialReadout(state) {
  const i=state.active
  const item=state.model.items[i+1]
  const nm=state.probeNm??state.model.grid[state.index]
  const [n,k]=opticalIndex(item,nm)
  html('matDetail','<div><b>'+esc(item.name)+'</b><span>'+fmt(nm,9)+' nm</span></div>'+
    '<div><span>n <strong>'+fmt(n,7)+'</strong></span><span>k <strong>'+fmt(k,5)+'</strong></span></div>'+
    '<small>'+rangeOf(item.model).join(' – ')+' nm</small>')
}
export function drawStack(state) {
  const {project}=state
  const {layers,variables}=project
  const list=materialList(state)
  const materialPicker=(id,label,key)=>'<select id="'+id+'" aria-label="'+esc(label)+'">'+options(list,key)+'</select>'
  const boundary=(id,label,key)=>'<div class="boundary"><span>'+label+'</span>'+materialPicker(id,label,key)+'</div>'
  html('stack','<div class="heading stack-head"><h2>'+tr('膜系结构','Film stack')+'</h2>'+
    button('builder',tr('快速设计','Builder'),'quiet')+'</div><div class="diagram" id="diagram">'+diagram(state)+'</div>'+
    boundary('incident',tr('入射侧','Incident'),project.incident)+
    '<div class="layer-head"><span>#</span><span>'+tr('材料','Material')+'</span><span>'+tr('厚度 · nm','d · nm')+'</span></div>'+
    '<div id="list">'+layers.map((r,i)=>{
      const group=variables.find(v=>v.layers.includes(i+1))
      const linked=group?.layers.length>1
      const name=tr('第 '+(i+1)+' 层','Layer '+(i+1))
      return '<div class="film-row'+(state.active===i?' focus':'')+'" data-layer="'+i+'" style="--film:'+layerColor(state,i)+'">'+
        button('focus'+i,i+1,'index',name)+materialPicker('mat'+i,name,r.material)+
        '<input id="d'+i+'" type="number" min="0" step="any" aria-label="'+name+' nm" title="'+(linked?
        tr('联动层 ','Linked films ')+group.layers.join(', '):name)+'" value="'+r.thicknessNm+'">'+
        button('more'+i,linked?'↔':'···','menu',tr('编辑膜层与变量','Edit layer and variable'))+'</div>'
    }).join('')+'</div>'+
    button('addFilm',tr('＋ 添加膜层','＋ Add film'),'add')+
    boundary('substrate',tr('基底','Substrate'),project.substrate)+
    '<div class="readout" id="matDetail"></div>'+
    '<div class="under">'+button('library',tr('材料库与导入','Materials & import'),'outline')+'</div>')
  materialReadout(state)
  el('addFilm').disabled=layers.length>=200
  click('builder',()=>builder(state))
  click('library',()=>libraryDialog(state))
  function rollback(fn) {
    try {fn()}
    catch (err) {drawStack(state);throw err}
  }
  for (const id of ['incident','substrate']) change(id,()=>rollback(()=>state.commit({...project,[id]:str(id)})))
  click('addFilm',()=>{
    const i=layers.length
    const ref=layers.at(-1)?.material??project.substrate
    state.commit({...project,layers:[...layers,film(ref,80)]},{active:i})
    el('list').scrollTop=el('list').scrollHeight
  })
  const selectLayer=i=>{
    state.active=i
    for (const node of el('list').children) node.classList.toggle('focus',Number(node.dataset.layer)===i)
    html('diagram',diagram(state))
    materialReadout(state)
  }
  layers.forEach((record,i)=>{
    click('focus'+i,()=>selectLayer(i))
    el('d'+i).onfocus=()=>selectLayer(i)
    el('mat'+i).onfocus=()=>selectLayer(i)
    change('mat'+i,()=>rollback(()=>{
      const next=structuredClone(project)
      next.layers[i].material=str('mat'+i)
      state.commit(next,{active:i})
    }))
    change('d'+i,()=>rollback(()=>{
      const thicknessNm=between(num('d'+i),0,1e7,'Thickness (nm)')
      const next=structuredClone(project)
      const g=next.variables.find(x=>x.layers.includes(i+1))
      for (const id of g?.layers??[i+1]) next.layers[id-1].thicknessNm=thicknessNm
      if (g) {
        g.minNm=Math.min(g.minNm,thicknessNm)
        g.maxNm=Math.max(g.maxNm,thicknessNm)
      }
      state.commit(next,{active:i})
    }))
    click('more'+i,()=>editFilm(state,i))
  })
}
export function editFilm(state,i) {
  const {project}=state
  const n=project.layers.length,current=project.layers[i].thicknessNm
  const group=project.variables.find(v=>v.layers.includes(i+1))
  modal(tr('第 '+(i+1)+' 层','Film '+(i+1)),row(
    button('up',tr('上移','Move up'))+button('down',tr('下移','Move down'))+
    button('duplicate',tr('复制','Duplicate'))+button('remove',tr('删除','Delete'),'danger'))+
    '<h3>'+tr('设计和测厚共用的厚度变量','Thickness bounds for design and fitting')+'</h3>'+
    (group?.layers.length>1?note(tr('当前联动层号 ','Linked films ')+group.layers.join(', ')):'')+
    row(field('varLo',tr('下限 nm','Min nm'),group?.minNm??current*.5)+field('varHi',tr('上限 nm','Max nm'),group?.maxNm??Math.max(1,current*1.5)))+
    row(button('setVariable',tr('设为可调','Vary thickness'),'primary')+button('fixed',tr('固定此层','Fix this film')))+
    note(tr('直接编辑厚度会同步修改联动层，并在必要时扩展已有范围。复制得到的新层默认固定。','Editing thickness updates linked films and expands existing bounds as needed. Duplicates start fixed.')))
  el('up').disabled=i===0
  el('down').disabled=i===n-1
  el('duplicate').disabled=n>=200
  el('fixed').disabled=!group
  function apply(next,active=i) {
    state.commit(next,{active})
    el('dialog').close()
  }
  for (const op of ['up','down','duplicate','remove']) dialogAction(op,()=>{
    const order=project.layers.map((_,j)=>j+1)
    let active=i
    if (op==='remove') order.splice(i,1)
    else if (op==='duplicate') {order.splice(i+1,0,0);active++}
    else {
      active+=op==='up'?-1:1
      order.splice(active,0,order.splice(i,1)[0])
    }
    const layers=order.map(k=>({...project.layers[k?k-1:i]}))
    const variables=project.variables.map(v=>({...v,layers:v.layers.map(k=>order.indexOf(k)+1).filter(Boolean)})).filter(v=>v.layers.length)
    apply({...project,layers,variables},active)
  })
  dialogAction('fixed',()=>apply({...project,variables:project.variables.map(v=>({...v,layers:v.layers.filter(k=>k!==i+1)})).filter(v=>v.layers.length)}))
  dialogAction('setVariable',()=>{
    const variables=project.variables.slice()
    const updated=variable(group?.layers??[i+1],num('varLo'),num('varHi'))
    guard(updated.minNm<=current && current<=updated.maxNm,tr('范围需包含当前厚度','Include current thickness in bounds'))
    if (!group) variables.push(updated)
    else variables[variables.indexOf(group)]=updated
    apply({...project,variables})
  })
}
export function updateMaterial(state) {
  if (el('matDetail')) materialReadout(state)
}
