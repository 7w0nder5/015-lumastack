import { between, integer, guard } from './numeric.mjs'
import { materials, material, opticalIndex } from './materials.mjs'
import { compile, format } from './project.mjs'

export const film=(material,thicknessNm)=>({material,thicknessNm})
export const variable=(layers,minNm,maxNm)=>({layers,minNm,maxNm})
export const band=(quantity,relation,target,startNm,stopNm,angleDeg=0,polarization='mean',points=21,weight=1)=>
  ({quantity,relation,target,startNm,stopNm,angleDeg,polarization,points,weight})
function sweep(startNm,stopNm,points,angleDeg=0,polarization='mean') {
  return {startNm,stopNm,points,angleDeg,polarization}
}
function project(name,incident,substrate,layers,sweep,goals=[],variables=[]) {
  const result={format,name,incident,substrate,layers,sweep,goals,variables,materials:[]}
  compile(result)
  return result
}
export function quarterWave(map,key,wavelengthNm,multiplier=1) {
  between(wavelengthNm,10,1e6,'Design wavelength')
  between(multiplier,.01,100,'Optical thickness multiple')
  const [n]=opticalIndex(material(map,key),wavelengthNm)
  return film(key,wavelengthNm*multiplier/(4*n))
}
export function mirrors(map,high,low,pairs,centerNm,cavity=false) {
  integer(pairs,1,cavity?49:100,'Mirror pairs')
  guard(high!==low,'Choose two distinct materials')
  const a=quarterWave(map,high,centerNm),b=quarterWave(map,low,centerNm)
  guard(a.thicknessNm<b.thicknessNm,'First material must have the higher real index')
  const layers=Array.from({length:pairs},()=>[{...a},{...b}]).flat()
  if (!cavity) return layers
  // (HL)^m H (2L) H (LH)^m, with identical layers kept as separate films.
  return [...layers,{...a},quarterWave(map,low,centerNm,2),{...a},...layers.slice().reverse().map(x=>({...x}))]
}

export function allLayersEdge() {
  const p=example('edge')
  p.name='Short-pass edge · all layers'
  p.variables=p.layers.map((layer,i)=>variable([i+1],8,layer.material==='titania'?130:200))
  compile(p)
  return p
}
export const presets=[
  {id:'arc',zh:'硅片减反射膜',en:'Silicon AR coating',marker:550},
  {id:'mirror',zh:'激光介质反射镜',en:'Dielectric mirror',marker:1064},
  {id:'cavity',zh:'通信窄带滤光片',en:'Telecom filter',marker:1550},
  {id:'oxide',zh:'氧化层测厚',en:'Oxide metrology',marker:633},
  {id:'detector',zh:'薄硅吸收与光电流',en:'Thin silicon absorber',marker:650},
  {id:'sensor',zh:'金膜折射率传感',en:'Gold film sensor',marker:633},
  {id:'window',zh:'光学窗口',en:'Coated window',marker:550},
  {id:'splitter',zh:'金属分光膜',en:'Metal beam splitter',marker:550},
  {id:'gaas',zh:'砷化镓光电探测',en:'GaAs photodetector',marker:780},
  {id:'edge',zh:'可见光短波通',en:'Short-pass edge',marker:650}
]

export function example(id) {
  const map=materials()
  const label=presets.find(p=>p.id===id)
  guard(label,'Unknown example '+id)
  const name=label.en
  switch (id) {
    case 'arc':
      return project(name,'air','silicon',[film('fluoride',105),film('titania',60)],sweep(400,1000,301),[
        band('R','max',.025,450,850,0,'mean',41),
        band('R','max',.045,450,850,45,'s',41),
        band('R','max',.045,450,850,45,'p',41)
      ],[variable([1],30,185),variable([2],18,130)])
    case 'mirror':
      return project(name,'air','silica',mirrors(map,'tantala','silica',9,1064),sweep(820,1308,489),
        [band('R','min',.99,1000,1128,0,'mean',33),band('R','min',.985,1000,1128,20,'p',33)],
        [variable(Array.from({length:9},(_,i)=>2*i+1),85,175),variable(Array.from({length:9},(_,i)=>2*i+2),125,235)])
    case 'cavity':
      return project(name,'air','silica',mirrors(map,'nitride','silica',5,1550,true),sweep(1470,1630,641),[
        band('T','min',.88,1549,1551,0,'mean',9),
        band('T','max',.08,1480,1535),band('T','max',.08,1565,1620)
      ],[variable([12],480,590)])
    case 'oxide':
      return project(name,'air','silicon',[film('silica',85)],sweep(400,900,501,65),[],[variable([1],.1,340)])
    case 'detector':
      return project(name,'air','glass',[film('nitride',72),film('silicon',1350),film('silver',120)],
        sweep(400,1100,351),[band('R','max',.28,430,850,0,'mean',85)],
        [variable([1],28,150),variable([2],800,2000)])
    case 'sensor':
      return project(name,'prism','water',[film('gold',48)],sweep(520,820,301,72,'p'),
        [band('R','max',.05,633,633,72,'p',1)],[variable([1],28,85)])
    case 'window':
      return project(name,'air','glass',[quarterWave(map,'fluoride',550)],sweep(380,780,401),
        [band('T','min',.98,420,700,0,'mean',29),band('T','min',.97,420,700,40,'mean',29)],
        [variable([1],50,155)])
    case 'splitter':
      return project(name,'air','glass',[film('silica',40),film('silver',18),film('silica',45)],
        sweep(390,850,461,45),[band('R','min',.43,500,650,45),band('R','max',.51,500,650,45),
          band('T','min',.43,500,650,45)],[variable([1],5,130),variable([2],9,40),variable([3],5,130)])
    case 'gaas':
      return project(name,'air','glass',[film('hafnia',98),film('gaas',600),film('gold',120)],
        sweep(400,820,421),[band('A','min',.88,735,810,0,'mean',31)],
        [variable([1],15,155),variable([2],200,1050)])
    case 'edge':
      return project(name,'air','glass',mirrors(map,'titania','silica',6,710),sweep(390,940,551),[
        band('T','min',.8,430,560,0,'mean',27),band('T','max',.03,650,780,0,'mean',27)
      ],[variable([1],8,130),variable([2],8,200),variable([11],8,130),variable([12],8,200)])
  }
}
