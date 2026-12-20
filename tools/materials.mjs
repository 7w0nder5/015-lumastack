import { writeFileSync } from 'node:fs'
import { library,rangeOf } from '../src/materials.mjs'

const lines=[
  '# 光学常数与来源 · Material provenance',
  '',
  '材料键名区分大小写。波长以真空 nm 计，光学常数采用 n + ik。表格在相邻波长之间分别线性插值 n 与 k，超出范围即报错。解析式只在记录范围内求值。常数介质用于教学示例，不代表指定温度和压力下的标准空气或玻璃。',
  '',
  'The three constants are illustrative. Dispersive entries are snapshots of the [refractiveindex.info database](https://github.com/polyanskiy/refractiveindex.info-database/tree/e6d15e364f70de1cad8a96a20f75689f2fba8b21), distributed under [CC0 1.0](https://refractiveindex.info/about). The database is described by [Polyanskiy, Scientific Data 11, 94 (2024)](https://doi.org/10.1038/s41597-023-02898-2). Each original record and its referenced work are linked below.',
  '',
  '| Key | Material | Model | Range (nm) | Source |',
  '| --- | --- | --- | --- | --- |'
]
for (const item of library) {
  const links=item.source?['[record]('+item.source+')',...item.refs.map((url,i)=>'[DOI '+(i+1)+']('+url+')')].join(' · '):
    'n = '+item.model.n+', k = '+item.model.k
  lines.push('| `'+item.key+'` | '+item.name+' | '+item.model.type+' | '+rangeOf(item.model).join(' – ')+' | '+links+' |')
}
lines.push('',
  '内置数据按固定提交和各文件的 SHA-256 核验。原记录波长从 μm 转为 nm，Sellmeier 极点统一记为 μm²。铝表只保留 100–5000 nm 内的原有数据点。材料记录包含不同样品和工艺条件。选择前请核对原文中的制备方法、温度、晶向与适用波段。',
  '',
  'The import script validation/library.py checks individual file hashes. Sellmeier pole terms use squared micrometres. The aluminium table keeps original samples within 100–5000 nm. Treat ordinary-axis data as an effective scalar only where an isotropic approximation is justified. Verify the deposition process, temperature and sample conditions before interpreting a fit.')
writeFileSync(new URL('../docs/materials.md',import.meta.url),lines.join('\n')+'\n')
