# 光学常数与来源 · Material provenance

材料键名区分大小写。波长以真空 nm 计，光学常数采用 n + ik。表格在相邻波长之间分别线性插值 n 与 k，超出范围即报错。解析式只在记录范围内求值。常数介质用于教学示例，不代表指定温度和压力下的标准空气或玻璃。

The three constants are illustrative. Dispersive entries are snapshots of the [refractiveindex.info database](https://github.com/polyanskiy/refractiveindex.info-database/tree/e6d15e364f70de1cad8a96a20f75689f2fba8b21), distributed under [CC0 1.0](https://refractiveindex.info/about). The database is described by [Polyanskiy, Scientific Data 11, 94 (2024)](https://doi.org/10.1038/s41597-023-02898-2). Each original record and its referenced work are linked below.

| Key | Material | Model | Range (nm) | Source |
| --- | --- | --- | --- | --- |
| `air` | Air · 1.000 | constant | 10 – 1000000 | n = 1, k = 0 |
| `glass` | Glass · 1.520 | constant | 10 – 1000000 | n = 1.52, k = 0 |
| `prism` | Prism · 1.515 | constant | 10 – 1000000 | n = 1.515, k = 0 |
| `silica` | SiO₂ · Malitson | sellmeier | 210 – 6700 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/SiO2/nk/Malitson.yml) · [DOI 1](https://doi.org/10.1364/JOSA.55.001205) · [DOI 2](https://doi.org/10.1016/S0022-3093(97)00438-9) |
| `silicaFilm` | SiO₂ · Gao | table | 252 – 1250 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/SiO2/nk/Gao.yml) · [DOI 1](https://doi.org/10.2971/jeos.2013.13010) |
| `silicon` | Si · Green 300 K | table | 250 – 1450 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/Si/nk/Green-2008.yml) · [DOI 1](https://doi.org/10.1016/j.solmat.2008.06.009) |
| `siliconAspnes` | Si · Aspnes | table | 206.6 – 826.6 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/Si/nk/Aspnes.yml) · [DOI 1](https://doi.org/10.1103/PhysRevB.27.985) |
| `nitride` | Si₃N₄ · Luke | sellmeier | 310 – 5504 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/Si3N4/nk/Luke.yml) · [DOI 1](https://doi.org/10.1364/OL.40.004823) |
| `nitridePhilipp` | Si₃N₄ · Philipp | sellmeier | 207 – 1240 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/Si3N4/nk/Philipp.yml) · [DOI 1](https://doi.org/10.1149/1.2403440) · [DOI 2](https://doi.org/10.1364/AO.21.001069) |
| `titania` | TiO₂ · Siefke | table | 120.181141 – 125122.7623 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/TiO2/nk/Siefke.yml) · [DOI 1](https://doi.org/10.1002/adom.201600250) |
| `tantala` | Ta₂O₅ · Gao | table | 350 – 1800 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/Ta2O5/nk/Gao.yml) · [DOI 1](https://doi.org/10.1364/OE.20.015734) |
| `hafnia` | HfO₂ · Al-Kuhaili | cauchy | 200 – 2000 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/HfO2/nk/Al-Kuhaili.yml) · [DOI 1](https://doi.org/10.1016/j.optmat.2004.04.014) |
| `fluoride` | MgF₂ · Dodge o | sellmeier | 200 – 7000 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/MgF2/nk/Dodge-o.yml) · [DOI 1](https://doi.org/10.1364/AO.23.001980) |
| `water` | H₂O · Daimon 20 °C | sellmeier | 182 – 1129 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/H2O/nk/Daimon-20.0C.yml) · [DOI 1](https://doi.org/10.1364/AO.46.003811) |
| `gaas` | GaAs · Aspnes | table | 206.6 – 826.6 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/GaAs/nk/Aspnes.yml) · [DOI 1](https://doi.org/10.1063/1.337426) |
| `gold` | Au · Johnson | table | 187.9 – 1937 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/Au/nk/Johnson.yml) · [DOI 1](https://doi.org/10.1103/PhysRevB.6.4370) |
| `silver` | Ag · Johnson | table | 187.9 – 1937 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/Ag/nk/Johnson.yml) · [DOI 1](https://doi.org/10.1103/PhysRevB.6.4370) |
| `aluminium` | Al · Rakić | table | 103.32 – 4768.7 | [record](https://github.com/polyanskiy/refractiveindex.info-database/blob/e6d15e364f70de1cad8a96a20f75689f2fba8b21/database/data/main/Al/nk/Rakic.yml) · [DOI 1](https://doi.org/10.1364/AO.34.004755) |

内置数据按固定提交和各文件的 SHA-256 核验。原记录波长从 μm 转为 nm，Sellmeier 极点统一记为 μm²。铝表只保留 100–5000 nm 内的原有数据点。材料记录包含不同样品和工艺条件。选择前请核对原文中的制备方法、温度、晶向与适用波段。

The import script validation/library.py checks individual file hashes. Sellmeier pole terms use squared micrometres. The aluminium table keeps original samples within 100–5000 nm. Treat ordinary-axis data as an effective scalar only where an isotropic approximation is justified. Verify the deposition process, temperature and sample conditions before interpreting a fit.
