# LumaStack · 光电薄膜设计与测量 · 015

**54 个波长全部达标，滤光片就能通过验收吗？** 这片 12 层短波通滤光片在 445 nm 的透射率是 80.10%。把附近波长加密后，443.90625 nm 的透射率只有 **79.9636%**，低于 80% 的下限。

**[打开滤光片复查 ↗](https://7w0nder5.github.io/015-lumastack/#audit)**　·　[设计裕量](https://7w0nder5.github.io/015-lumastack/#robust)　·　[测厚偏差](https://7w0nder5.github.io/015-lumastack/#bias)　·　[光谱实验台](https://7w0nder5.github.io/015-lumastack/)　·　[离线下载](https://github.com/7w0nder5/015-lumastack/releases/latest)　·　[English](README.en.md)

[![LumaStack 在原采样点之间定位透射率低于下限的波长](docs/audit.png)](https://7w0nder5.github.io/015-lumastack/#audit)

**[复算仿真](tests/grid-resolution.test.mjs)** · `node --test tests/grid-resolution.test.mjs`

固定膜厚，逐次将采样密度翻倍。两等分仍通过，四等分首次检出透射率越限，32 等分定位谷值。

切到 **追加波长**，再试 **考虑共模偏差**。三种设计在相同的 16,384 组随机厚度扰动下，加密网格的模拟达标率从 **18.75%** 变为 **20.21%** 和 **28.09%**。最后一种通过了全部 41 个整体偏差检查，但逐层扰动下仍有大量失效。[查看独立复算和边界条件](docs/validation.md)

在[网页版](https://7w0nder5.github.io/015-lumastack/)，按 `/` 或点放大镜，用中文、英文或编号查找。用方向键选择，按 `Enter` 打开。切换视图会保留当前数据，内置示例会另开标签页。

## 把一个角度留给独立检查

切换到椭偏测厚。只用 50° 和 60° 的 2,004 条观测拟合膜厚，保留 70° 的 1,002 条观测检查模型。更换色散模型时保持角度划分不变，比较外推结果。

[光学模型](src/optics.mjs) · [厚度拟合](src/fit.mjs) · [材料来源](docs/materials.md) · [公开数据复算](docs/validation.md)

## 哪种改动能让滤光片更耐受厚度波动？

[对照四种设计](https://7w0nder5.github.io/015-lumastack/#robust)。保持材料、总层数和验收标准不变，只改两件事。允许优化外侧 4 层或全部 12 层，给通带和阻带留相同或不同的设计裕量。下表使用另一批 65,536 组厚度扰动，四种设计逐次共享扰动。

| 可调厚度 | 统一留 0.1 个百分点 | 通带留 10、阻带留 1 个百分点 |
| --- | ---: | ---: |
| 外侧 4 层 | 18,318 次达标 · 27.951% | 0 次达标 |
| 全部 12 层 | 7,062 次达标 · 10.776% | 65,498 次达标 · 99.942% |

只放开全部变量或只提高裕量，结果都比原方案差。在这次搜索中，同时改变两项才提高了模拟达标率。共模和逐层相对标准差分别为 0.4% 和 1.2%。两种误差都加倍后，12 层分项设计的模拟达标率降至 **86.761%**。[检查失效原因和误差加倍实验](docs/validation.md#设计裕量与可调膜层数)

## 从设计到测量

LumaStack 是一个面向光电子器件、光学镀膜和半导体薄膜测量的双语实验台。浏览器在本地完成计算，命令行使用同一套 JavaScript 求解器。可以从示例开始，也可以导入自己的材料表、光谱仪计数和测量结果。

| 要解决的问题 | 切入示例 | 得到什么 |
| --- | --- | --- |
| 反射镜的高反带有多宽 | [1064 nm 介质镜](https://7w0nder5.github.io/015-lumastack/#mirror) | s/p 光谱、角谱热图、复振幅、群延迟 |
| 光谱仪能否分辨透射峰 | [1550 nm 缺陷腔](https://7w0nder5.github.io/015-lumastack/#cavity) | 高斯和三角线形的模拟读数，切到场分布查看场强和局部吸收 |
| 斜入射下怎样降低硅片反射 | [双层减反膜](https://7w0nder5.github.io/015-lumastack/#arc) | 多角度、多偏振目标，联动厚度和加密复查 |
| 分光膜厚度波动会影响多少样品 | [金属分光膜](https://7w0nder5.github.io/015-lumastack/#splitter) | 整套膜系抽样、最差波长、失效记录和最差工程 |
| 椭偏读数能否确定氧化层厚度 | [氧化层反演](https://7w0nder5.github.io/015-lumastack/#oxide) | 拟合、留出角度核查、局部秩、材料与角度对照 |
| 有多少吸收能贡献电流 | [薄硅](https://7w0nder5.github.io/015-lumastack/#detector) · [GaAs](https://7w0nder5.github.io/015-lumastack/#gaas) | 分层功率、EQE、响应度和带内电流密度 |
| 环境折射率变化如何移动反射谷 | [金膜传感](https://7w0nder5.github.io/015-lumastack/#sensor) | 角度漂移、谷宽和 °/RIU 灵敏度 |
| 厚基板的背面要损失多少功率 | [镀膜窗口](https://7w0nder5.github.io/015-lumastack/#window) | 非相干多次回返、总透射和基板损耗 |

[![光谱与膜层编辑器，共用 1064 nm 频标](docs/mirror.png)](https://7w0nder5.github.io/015-lumastack/)

## 同一片滤光片，两个读数

[打开 1550 nm 窄带滤光片](https://7w0nder5.github.io/015-lumastack/#cavity)，将高斯半高全宽从 5 nm 改为 2 nm。采样间隔保持 0.25 nm，中心模拟读数从 **83.951%** 升到 **93.936%**。理想透射率始终是 **96.699%**。[连续积分核查](docs/validation.md#采样间隔与仪器带宽)

## 复现一个测量问题

1. 打开 [测厚偏差案例](https://7w0nder5.github.io/015-lumastack/#bias)。用两种 SiO₂ 光学常数拟合同一组含噪模拟观测。两次核查残差相近，厚度估计却相差约 **0.0381 nm**。
2. 选择 **氧化层测厚 → 光谱仪计数 → 模拟计数**。检查饱和、低参考信噪比和超范围读数，保留 149 条数据后拟合 103.4 nm 薄膜。
3. 对照 [FAIRmat 公开 RC2 数据](https://github.com/FAIRmat-NFDI/pynxtools-ellips/blob/96a451665f9415317a69d3028ff15e4f47dce4e7/examples/test-data.dat)。固定材料模型，用 50° 与 60° 的 2,004 条观测拟合，70° 的 1,002 条观测独立核查。该模型得到 **2.11158 nm**。更换色散数据后结果会变化，文件标称 2 nm 不能作为溯源真值。[复现实验](docs/validation.md#公开测量回放)

<details>
<summary>查看设计裕量、仪器带宽、测厚对照和角谱界面</summary>

![四组设计的达标率与两档厚度误差](docs/robust.png)

![同一波长上的理想光谱和仪器模拟读数](docs/bandpass.png)

![两种材料模型对同一组观测的拟合与核查](docs/bias.png)

![角度与波长的反射率分布](docs/angle.png)

</details>

## 本地运行

从 [Releases](https://github.com/7w0nder5/015-lumastack/releases/latest) 下载离线包并解压，打开 `LumaStack.html`。源码版直接打开 [docs/index.html](docs/index.html)。十个基础工程和三个对照案例都可以离线使用。导入文件在本地处理。公开数据原件和文献链接需另行访问。

命令行需要 Node.js 22 或更高版本，无需安装运行时依赖。以下命令在仓库根目录执行。

```sh
node cli.mjs point examples/mirror.json 1064
node cli.mjs instrument-csv examples/cavity.json 5 gaussian > readings.csv
node cli.mjs optimized examples/edge-all.json examples/guardbands.json > optimized.json
node cli.mjs check optimized.json 32
node cli.mjs compare examples/thin-oxide.json examples/bias.csv examples/film-change.json
node cli.mjs --help
```

光学数据按 n + ik、exp(−iωt) 处理。有限膜层假设平面、均匀、各向同性。光电流使用给定收集概率，工艺抽样依赖所设分布。实验结果用于设计比较和教学。用于器件决策前，请核对工艺材料常数、仪器校准、表面状态和采样分辨率。

## 工程与验证

[三小时随机长测](docs/validation.md#随机长测) 完成了 25,043,456 组膜系和 50,086,912 次偏振对照。分层能量守恒最大偏差约为 7.55×10⁻¹⁵。[逐分钟记录](validation/progress.jsonl) 与 [离线包检查](validation/browser.json) 可直接复核。

- [操作手册](docs/manual.md) 给出工程字段、CSV 模板、参数单位和完整操作步骤。
- [数值方法](docs/methods.md) 说明稳定传输、厚度解析导数、反演可辨识性、校正和误差传播。
- [材料来源](docs/materials.md) 列出 15 条固定版本的光学常数记录、原始文献和 3 个常数介质。
- [验证记录](docs/validation.md) 包含 Python tmm、SciPy、独立 Airy 递推、公开测量回放和模拟实验。8,836 个偏振样点的反射率和透射率最大绝对差均小于 5×10⁻¹⁴。
- [示例目录](examples) 提供可编辑的膜系、计数、测量、光源及搜索参数。界面源码位于 [web](web)，物理模型位于 [src](src)。

```sh
node tools/build.mjs
node --test
node validation/stress.mjs --batches 6
node validation/check-stress.mjs validation 10800
python tools/package.py out
```

015 聚焦光电薄膜。[014 · WaveBench](https://github.com/7w0nder5/014-wavebench) 处理射频网络和矢量网络分析仪测量。两个项目都采用本地计算、可复查的算例和独立核查数据。


---

[全部项目](https://github.com/7w0nder5)　·　[持续集成](https://github.com/7w0nder5/015-lumastack/actions)
