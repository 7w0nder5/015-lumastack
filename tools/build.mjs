// Closed module graph with per-module scope and no network or runtime loader.
// Only relative, named, one-line imports and direct declarations are accepted.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Script } from 'node:vm'
import { posix } from 'node:path'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8').replaceAll('\r\n','\n')
const modules=new Map(),busy=new Set()
function build(path) {
  if (modules.has(path)) return modules.get(path)
  if (busy.has(path) || !/^(web|src)\/[\w-]+\.mjs$/.test(path)) throw Error('Invalid module path '+path)
  busy.add(path)
  const names=[]
  const source=read(path)
    .replace(/^import \{ ([\w ,]+) \} from '([\w./-]+)'$/gm,(_,list,file)=>{
      const imported=build(posix.join(posix.dirname(path),file))
      for (const name of list.split(',').map(s=>s.trim())) if (!imported.names.includes(name))
        throw Error('Missing '+name+' in '+file)
      return 'const { '+list+' }='+imported.id
    })
    .replace(/^export ((?:async )?(?:function \*?|class |const |let ))(\w+)/gm,(_,kind,name)=>{
      names.push(name)
      return kind+name
    })
  if (/^(?:import|export)\b|<\/script/i.test(source)) throw Error('Bundle syntax '+path)
  const id='module'+modules.size
  const code='const '+id+'=(()=>{\n'+source+'\nreturn {'+names.join(',')+'}\n})()\n'
  const mod={names,id,code}
  modules.set(path,mod)
  busy.delete(path)
  return mod
}
build('web/app.mjs')
const script="'use strict'\n"+Array.from(modules.values(),m=>m.code).join('\n')
new Script(script)
const digest=createHash('sha256').update(script).digest('base64')
const html=read('web/index.html').replace('/*STYLE*/',()=>read('web/style.css'))
  .replace('__SCRIPT_HASH__',digest).replace('/*APP*/',()=>script)
mkdirSync(new URL('../docs/',import.meta.url),{recursive:true})
writeFileSync(new URL('../docs/index.html',import.meta.url),html)
console.log('LumaStack · '+modules.size+' modules · '+Buffer.byteLength(html)+' bytes')
