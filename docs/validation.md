# 复现与验证

这里区分三个问题。程序有没有按方程计算，方程和独立实现是否一致，材料模型对实际样品是否充分。前两项可以用数值对照检查，第三项还需要已知样品、仪器校准和独立测量。

## 一次会漏检的验收

[打开复查案例](https://7w0nder5.github.io/015-lumastack/#audit) · [三个设计的独立模拟记录](../validation/process.json) · [Python 实现](../validation/process.py)

目标是在 430–560 nm 保持透射率至少 80%，在 650–780 nm 把透射率压到 3% 以下。初始结构为 12 层交替 TiO₂ 和 SiO₂，固定中间八层，优化第 1、2、11、12 层。每个波段的原始 27 点相距 5 nm。所有方案使用相同边界、5 个起点、每起点 50 次迭代上限，额外裕量为 0.1 个百分点。

| 设计 | 复查最小裕量，百分点 | 限制波长 nm | ±1% 内共模达标次数 | 54 点通过 | 1666 点通过 | 漏检 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [原始网格](../examples/edge-search.json) | −0.03643 | 443.90625 | 11 / 41 | 3383 | 3072 | 311 |
| [追加波长](../examples/edge-refine.json) | +0.09034 | 444.06250 | 25 / 41 | 3636 | 3311 | 325 |
| [加入 ±1% 整体厚度偏差](../examples/edge-drift.json) | +0.32792 | 445.62500 | 41 / 41 | 5129 | 4602 | 527 |

表中最小裕量、限制波长来自标称厚度的 32 等分网格。共模一列单独对 −1% 至 +1% 的 41 个整体偏差评估，两端均计入。后三列使用 NumPy PCG64，种子 150876，每个设计复用相同的 16384 组厚度扰动。共模相对标准差为 0.4%，独立层误差为 1.2%。Python 以复振幅 Airy 递推独立计算透射率，按每套膜系在两个波段的全部样点同时合格计数。

加密模拟达标率依次为 **18.75%、20.21%、28.09%**。最后一项的 Wilson 95% 区间为 27.41%–28.78%。同时，最后一项仍有 11782 次失效。只检验整体漂移会高估逐层扰动下的表现。三种模型都不是可直接交付生产的工艺处方。加密网格也不能覆盖所有连续极值。

用相同算法和种子回放 1024 个 JavaScript 样本时，Python 对逐次裕量的最大差值小于 4×10⁻¹⁵。两端得到一致的最差厚度向量、通过数、分位数和 Wilson 区间。该回放的种子是 15，8 等分下通过 291 套，原网格通过 318 套，漏检 27 套。这组小样本与上表的随机流和复查密度不同。

```sh
node cli.mjs check examples/edge-search.json 32
node cli.mjs review examples/edge-search.json 32 0
node cli.mjs optimized examples/edge.json examples/refine.json
node cli.mjs optimized examples/edge.json examples/drift.json
node cli.mjs process examples/edge-drift.json examples/process-fine.json
python validation/process.py
```

第一条命令应退出 1 并报告超限。不要把它与输入错误的退出码 2 混淆。Python 脚本还用四输入数值微分检查计数校正，另对示例文件第 41 行独立抽样 20 万次。功率比经验标准差为 0.00048714，一阶预测为 0.00048774。

## 设计裕量与可调膜层数

[四种设计的交互对照](https://7w0nder5.github.io/015-lumastack/#robust) · [独立复核脚本](../validation/guardbands.py) · [完整结果](../validation/guardbands.json) · [12 层分项设计](../examples/edge-guarded.json)

沿用前述 12 层短波通滤光片。材料、初始厚度、验收波段和限值都不变，考察两个因素。其一是仅允许第 1、2、11、12 层变化，或允许 12 层分别变化。两种材料的厚度边界为 TiO₂ 8–130 nm、SiO₂ 8–200 nm。其二是给两个波段统一设置 0.1 个百分点的额外裕量，或在通带、阻带分别设置 10 和 1 个百分点。后者等价于搜索时希望 T ≥ 90% 和 T ≤ 2%。所有验收仍用 80% 和 3%。

搜索使用 5 个起点，每起点最多 50 次迭代，允许最多 4 轮追加波长，纳入共模偏差 0 与 ±1%。在初步试算后固定四组设计，再用新的随机流作配对评估。每次施加一套相对扰动，复用到四种设计的相同层号。材料色散和入射角保持固定。Python 通过独立 Airy 递推核对 1666 个标称位置，与 JavaScript 裕量最大绝对差为 5.22×10⁻¹⁵ 以内。

| 可调层数与裕量 | 标称通带最低 T | 标称阻带最高 T | 标准波动下通过 / 65,536 | 双倍波动下通过 / 32,768 |
| --- | ---: | ---: | ---: | ---: |
| 4 层，统一 | 80.3279% | 2.2943% | 18,318 · 27.951% | 5,195 · 15.854% |
| 4 层，分项 | 88.2481% | 4.3699% | 0 · 0% | 0 · 0% |
| 12 层，统一 | 80.1336% | 2.3780% | 7,062 · 10.776% | 2,156 · 6.580% |
| 12 层，分项 | 90.0617% | 1.9761% | 65,498 · 99.942% | 28,430 · 86.761% |

标准波动用 PCG64 种子 150877，共模和独立相对标准差为 0.4% 和 1.2%。双倍波动用种子 150878，对应 0.8% 和 2.4%。两档共评估 393,216 套扰动后的膜系，每套分别检查 1666 个波长位置。此处“标准”只指模拟基准设置。前一节的 16,384 次实验使用另一随机流。

- 只放开变量时，优化器找到了通带余量很小的可行解。只增加裕量时，第 1 层到达厚度下界，第 2 层到达上界，780 nm 处阻带透射率超限。这一局部搜索结果不能证明四个变量下无解。
- 12 层分项设计在标称厚度下满足额外裕量。纳入 ±1% 共模偏差后，最差阻带裕量约 0.6420 个百分点，仍通过原指标，未留足期望的 1 个百分点。界面会分别报告这两种判定。
- 标准波动下，这一设计的模拟达标率 Wilson 95% 区间为 99.920%–99.958%。38 次失败中，30 次仅通带失败、7 次仅阻带失败、1 次两者均失败。与 4 层统一设计逐次比较，47,181 次由失败转为通过，1 次由通过转为失败。
- 双倍波动下，该设计的 4,338 次失败中，2,258 次仅通带失败、1,590 次仅阻带失败、490 次同时失败。原来的 54 点网格漏掉 68 次。分布、材料、角度和系统偏差均需根据实际测量重估。仿真不能证明生产良率，也未验证其他结构能获得相同改进。

```sh
node cli.mjs design examples/edge-all.json examples/guardbands.json
node cli.mjs check examples/edge-guarded.json 32
python validation/guardbands.py
```

## 椭偏反演中的精度与偏差

[打开测厚对照](https://7w0nder5.github.io/015-lumastack/#bias) · [模拟记录](../validation/retrieval.json) · [独立数据生成器](../validation/retrieval.py) · [批量回归程序](../validation/retrieval.mjs)

独立实验假设氧化层厚度为 2 nm。由 Python 单层 Airy 解析式生成 400–800 nm、10 nm 间隔、50°、60°、70° 的 Ψ 和 Δ。前两角拟合，第三角核查。两个通道分别加入 0.035° 和 0.08° 的独立高斯噪声。四种情景共用逐次噪声，均用 Malitson 二氧化硅与 Green 硅回归。每种情景各做 4096 次。局部区间依赖于给定噪声和线性近似，覆盖定义为估计值 ±1.96 倍局部标准误包含真值。

| 生成假设 | 平均厚度偏差 nm | 实验间标准差 nm | 核查加权 RMS 均值 | 覆盖次数 | 覆盖率 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 与拟合模型一致 | +0.000047 | 0.00955 | 1.0251 | 3892 | 95.02% |
| 实际入射角整体 +0.05° | +0.006590 | 0.00955 | 1.9270 | 3672 | 89.65% |
| 氧化层改用 Gao 数据 | +0.038271 | 0.00955 | 1.0257 | 82 | 2.00% |
| 硅改用 Aspnes 数据 | +0.186686 | 0.00955 | 4.2837 | 0 | 0.00% |

很小的核查残差仍可伴随系统偏差。第三行与第一行的核查 RMS 很接近，但覆盖率相差约 93 个百分点。这里是改变生成假设的受控模拟，没有判定特定材料记录的普适优劣。每组还用 SciPy 单独拟合 11 个样本，程序间厚度最大差值约 2.43×10⁻⁸ nm。

网页案例与批量实验使用相同真值、通道和角度设置，采用单独的确定性噪声实现。其两次厚度估计为 2.03144 和 1.99335 nm。

```sh
node cli.mjs compare examples/thin-oxide.json examples/bias.csv examples/film-change.json
node cli.mjs compare examples/thin-oxide.json examples/bias.csv examples/angle-change.json
python validation/retrieval.py
```

## 公开测量回放

使用 [FAIRmat 教程](https://fairmat-nfdi.github.io/pynxtools-ellips/tutorial/convert_your_first_dataset.html) 的 [原始 RC2 文件](https://github.com/FAIRmat-NFDI/pynxtools-ellips/blob/96a451665f9415317a69d3028ff15e4f47dce4e7/examples/test-data.dat)。输入固定在提交 `96a451665f9415317a69d3028ff15e4f47dce4e7`。SHA-256 为 `00dab38092159f7c4fcbe137972f79ae578fbf3725557fcaa51b3f1e109fc43e`。原始数据由上游分发。

- 读取 Angstroms 头和七列 E 记录，将真空波长除以 10。跳过 uR 与 dPolE 记录，不拟合它们。
- 对这一文件明确指定 Δ = −Δ文件。定义为 arg(rp/rs)，使用最短角差。不能从文件扩展名推断其他仪器的符号。
- 筛选 400–900 nm。在空气 / SiO₂ / Si 模型中只拟合单一厚度，范围 0.05–8 nm。Ψ、Δ 的误差列作为相对权重，未建立绝对标准差。上游[样品元数据](https://github.com/FAIRmat-NFDI/pynxtools-ellips/blob/96a451665f9415317a69d3028ff15e4f47dce4e7/examples/eln_data.yaml)标注未校准，文件名义厚度 2 nm 不能充当溯源真值。

| 模型与波段 | 核查角 | 厚度 nm | 核查 Ψ RMS | 核查 Δ RMS |
| --- | ---: | ---: | ---: | ---: |
| Malitson / Green，400–900 nm | 70° | 2.11158 | 0.03424° | 0.15877° |
| 同上 | 50° | 2.13310 | 0.01794° | 0.04153° |
| 同上 | 60° | 2.13142 | 0.02347° | 0.06259° |
| Malitson / Green，400–800 nm | 70° | 2.11484 | 0.03640° | 0.16712° |
| Malitson / Aspnes，400–800 nm | 70° | 1.97487 | 0.09703° | 0.29406° |
| Gao / Green，400–900 nm | 70° | 2.07255 | 0.03450° | 0.15608° |

默认分析使用 2004 条训练观测和 1002 条独立核查观测。换用其他材料记录时，厚度和核查误差都应重新报告。六次反演与独立 SciPy 求解器的厚度差小于 2.4×10⁻⁸ nm。这个差异仅反映程序一致性。参见 [原始汇总](../validation/public.json) 与 [回放实现](../validation/public.py)。

```sh
python validation/public.py out/test-data.dat --fetch
node cli.mjs vase out/test-data.dat 400 900 70 -1 > public.csv
node cli.mjs fit examples/thin-oxide.json public.csv examples/relative.json
```

## 采样间隔与仪器带宽

[打开 1550 nm 滤光片](https://7w0nder5.github.io/015-lumastack/#cavity) · [独立计算](../validation/instrument.py) · [数值记录](../validation/instrument.json)

示例有 23 层，法向非偏振入射，光谱间隔固定为 0.25 nm。1550 nm 处理想透射率为 96.6993%。假定光谱辐照度和探测器响应平坦，仪器线形只改变模拟读数。表中末列是 1549–1551 nm 的九个采样位置上的最小读数。

| 高斯半高全宽 nm | 1550 nm 离散读数 | 1550 nm 连续积分 | 带内最小读数 |
| ---: | ---: | ---: | ---: |
| 1 | 95.9640% | 95.9639% | 92.1241% |
| 2 | 93.9358% | 93.9351% | 90.5062% |
| 5 | 83.9507% | 83.9477% | 81.9286% |
| 10 | 67.1591% | 67.1558% | 66.3325% |

若直接以 88% 下限检查这些模拟读数，2 nm 与 5 nm 带宽会给出相反结论。样品和光谱间隔在此实验中都没有变化。验收前要明确指标描述的是理想单色响应，还是指定仪器配置下的读数。

- 在相同网格上，用 Python tmm 和 NumPy 卷积独立复算通信窄带滤光片、45° 金属分光膜。两种线形、12 组设置共 6490 个有效波长位置。三个功率读数的最大绝对差均小于 2.16×10⁻¹⁴。
- 再用 SciPy 在 1550 nm 附近直接调用 tmm 作连续积分，高斯延伸到 ±8σ，三角线形覆盖全宽。与页面的离散计算相比，四种高斯宽度的最大差为 0.00334 个百分点以内。三角线形的最大差约 0.04172 个百分点。连续积分对照还反映了有限步长和截断造成的误差。
- 在视图中比较功率的操作不会改变优化目标、角谱或反演。实际仪器需用校准得到的线形与响应曲线核对。

```sh
node cli.mjs instrument examples/cavity.json 5 gaussian
node cli.mjs instrument-csv examples/cavity.json 2 triangle
python validation/instrument.py
```

## 光学实现对照

[参考程序](../validation/reference.py) 使用 [Python tmm](https://github.com/sbyrnes321/tmm) 0.2.0、NumPy 2.5.5 和 SciPy 1.18.1。十个基础工程逐点比较两个偏振，另检查 510 个场位置和 401 个厚窗口样点。对照共享相同的光学常数输入。光学算法一致不保证材料表符合手中的器件。[完整数值](../validation/reference.json)

| 比较项 | 最大绝对差 |
| --- | ---: |
| 8836 个偏振样点的 R | 4.88×10⁻¹⁴ |
| T | 4.98×10⁻¹⁴ |
| 有限层合计 A | 1.19×10⁻¹⁴ |
| 分层吸收 | 9.44×10⁻¹⁵ |
| 局部场强 | 3.19×10⁻¹⁴ |
| 厚度导数与数值差分，nm⁻¹ | 4.56×10⁻¹¹ |
| 非相干窗口 | 1.45×10⁻¹⁵ |

金膜示例的 Δn = 0.005，反射谷移动约 0.73608°，得到 147.216°/RIU。硅吸收层例子在 400–1100 nm 使用归一化到 1000 W/m² 的 5778 K 黑体谱形，收集概率为 85%，模拟电流密度为 18.5342 mA/cm²。二者均为特定参数下的模型输出。

## 运行与复现

快速测试使用 Node.js 22 或更高版本。独立复核使用隔离的 Python 3.12 环境。按需安装下面的固定版本。材料和公开文件仅在带 `--fetch` 且本地文件不存在时下载，下载后核对摘要。

```sh
node tools/examples.mjs
node tools/study.mjs
node tools/materials.mjs
node tools/build.mjs
node --test
node validation/stress.mjs --batches 6
node validation/capacity.mjs
python -m pip install -r validation/requirements.txt
python validation/library.py out/sources --fetch
python validation/reference.py
python validation/instrument.py
python validation/public.py out/test-data.dat --fetch
python validation/process.py
python validation/guardbands.py
python validation/retrieval.py
python tools/package.py out
```

[解压后的离线包记录](../validation/browser.json) 来自 Microsoft Edge 159.0.4402.72。与构建版分开测试，二者 HTML 的 SHA-256 一致。每次测试在中英文和 320–1440 像素的六种宽度下共检查页面 399 次，执行 50 次下载，未记录 HTTP 请求或页面报错。流程包含文件导入、无效参数、撤销、取消大工程、公开数据本地回放、重新优化和数据导出。此项验证仅覆盖记录的浏览器与用例。

运行完整浏览器检查需要显式给出 Microsoft Edge 的可执行文件。测试通过独立无头会话读取本地 HTML，不复用个人浏览器配置。下例中的浏览器路径需与安装位置一致。

```powershell
python validation/browser.py --edge "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --public out/test-data.dat
```

[容量检查](../validation/capacity.json) 分别覆盖 200 层 × 10001 个波长的全光谱、100000 个深度样点、799589 个角度与波长组合、100000 次单点公差抽取和 12000 条训练数据。16 层独立参数实验中，末层与基底同材料时秩为 15，换成折射率不同的玻璃基底后秩为 16。运行时间与内存取决于设备，各上限分别测试。

## 随机长测

[完整输出](../validation/stress.json) · [180 个逐分钟检查点](../validation/progress.jsonl) · [运行脚本](../validation/stress.mjs) · [结果检查器](../validation/check-stress.mjs)

本次运行使用 Node.js v24.22.0，UTC 时间从 2026-12-20 15:32:22.718 到 18:32:22.728。单调时钟经过 **10,800.005 秒**，共 782,608 批，进程峰值驻留内存 210.91 MiB。下表是累计数量。三个源文件的 SHA-256、日志中的各项计数和峰值均已核对。运行期间未触发任何终止阈值。

| 分钟 | 随机膜系 | 两种偏振的对照次数 |
| ---: | ---: | ---: |
| 30 | 3,972,960 | 7,945,920 |
| 60 | 7,901,888 | 15,803,776 |
| 90 | 11,888,896 | 23,777,792 |
| 120 | 16,050,656 | 32,101,312 |
| 150 | 20,525,536 | 41,051,072 |
| 180 | 25,043,456 | 50,086,912 |

另计 400,656,340 次逐层检查、100,173,824 次厚度扰动求值、1,565,216 次极厚吸收层检查。相对递归计算的反射复振幅最大绝对差约 2.34×10⁻¹³，分层能量和与 1 的最大偏差约 7.55×10⁻¹⁵，正反向透射率最大绝对差约 5.25×10⁻¹⁴。复振幅分量的厚度导数用步长 0.0002 nm 中心差分核对，差值除以 1 加解析导数绝对值后，最大值约 9.76×10⁻⁹。

随机膜系含 1–15 层，波长为 380–1680 nm，入射角为 0–77°，每层厚度为 10–430 nm。极厚吸收层另设为 10⁷ nm。长测覆盖光学核心的数值一致性。反演和页面交互另有测试，实际材料常数和制造波动仍需实测。直接核验仓库内记录可执行 `node validation/check-stress.mjs validation 10800`。

[长测程序](../validation/stress.mjs) 每批使用 32 组不同的随机薄膜和两种偏振，另外检查两个极厚吸收层。对照包括递归 Fresnel 振幅、能量分配、零损耗极限、互易透射、同材拆层、界面场连续性、层内通量、复厚度导数和强吸收极限。每批随机种子为 15001 加批号。程序周期性让出 CPU，时长是单调时钟记录的实际运行时间。

```sh
mkdir run-015
node validation/stress.mjs --seconds 10800 run-015
node validation/check-stress.mjs run-015 10800
```

使用新目录，完整结果按独占创建方式保存为 `stress.json`。[结果检查器](../validation/check-stress.mjs) 检查三个源文件的摘要、各项计数、误差上界和最低时长。若同目录有原始逐分钟日志，还将检查批次和峰值单调性。它不重新执行长测。在空目录复查单批可运行 `node validation/stress.mjs --batches 1 run-one 150`，其中 150 是示范批号，目录 run-one 需先创建。
