# LexiGraph 3.6.0 · 词义与语义网络研究工作台

[English](README_EN.md) · [GitHub](https://github.com/zuozuo4875-ship-it/LexiGraph) · [Gitee](https://gitee.com/minizuo/lexigraph) · [当前源码 ZIP](https://github.com/zuozuo4875-ship-it/LexiGraph/archive/refs/heads/main.zip) · [历史发行包](https://github.com/zuozuo4875-ship-it/LexiGraph/releases) · [科研手册 PDF](docs/guide-3.5.pdf) · [版本记录](CHANGELOG.md)

**原创代码采用 [MIT](LICENSE)**。词库、数据与依赖各自保留[原有许可](THIRD_PARTY_NOTICES.md)。含 ALLamended 原文的研究材料仅限非商业使用。

用 WordNet 研究词义消歧、语义相似度和图结构。可以从一个词义出发追踪推断证据，也可以在四个外部标注集上做消融对照、留一库验证，再用自己的语料或算法复核结论。计算在本地完成，常规运行无需联网或云端密钥。

**[直接打开 LexiGraph](https://zuozuo4875-ship-it.github.io/LexiGraph/)** · [跨库验证](https://zuozuo4875-ship-it.github.io/LexiGraph/#cross) · [自有语料](https://zuozuo4875-ship-it.github.io/LexiGraph/#study/custom) · [图谱实验室](https://zuozuo4875-ship-it.github.io/LexiGraph/atlas.html?sense=bank.n.01)

网页版无需登录。查词、语境消歧、相似度和扩散在浏览器内计算。固定语料的跨库报告由 Python 在发布时生成，可筛选、下载和复算。详见[网页版说明](docs/pages.md)。需要 HTTP 接口时可运行本机服务或 [Docker](docs/docker.md)，容器验收命令为 `python -B scripts/verify_docker.py`。

[Transformer 对照实验](docs/transformer.md) · [配对检验与多重校正](docs/inference.md) · [个人实验记录](docs/notebook.md) · [SVG、PDF 和 LaTeX 导出](docs/figures.md) · [词库缓存](docs/cache.md)

![工作台与词义图谱入口](docs/home.png)

## 从一个分歧开始

1. [固定原句](https://zuozuo4875-ship-it.github.io/LexiGraph/#wsd/0)，点“固定原句并改写”，再点“bank · 银行”。比较同一个词义的排名和分差，点击线索来源查看 WordNet 关系。[查看最小改写示例](docs/comparison.md)
2. 打开 [child 的预测分歧](https://zuozuo4875-ship-it.github.io/LexiGraph/#cross/word?target=child&pos=n&b=transformer&filter=disagree)，逐例查看首义与 MiniLM 的预测。检查何时表示儿童，何时强调亲子关系。用“分享此例”发送公开编号，或保存实验后在本机恢复。[实验记录](docs/notebook.md)
3. [粘贴自己的表格](docs/import.md)，检查每行的目标词、词性和参考义。手动确认标注后比较首义与扩展 Lesk。若要在自有数据上运行 MiniLM，按[模型复现](docs/transformer.md)准备本地推理环境。

![固定原句并比较预测证据](docs/compare.png)

## 探索词义网络

在首页切换“河岸”和“银行”，观察语境如何影响词义。打开 [bank 的词条](https://zuozuo4875-ship-it.github.io/LexiGraph/atlas.html?sense=bank.n.01)，按词性筛选 18 个义项。按 `/` 输入“银行”可以反查英文。117,659 个 WordNet 义项均配有中文短译和释义，原有的 48,247 条例句也可中英对照。多数释义由机器翻译，引用前请核对英文和词义编号。[词典用法与数据来源](docs/dictionary.md)

从[森林图谱](https://zuozuo4875-ship-it.github.io/LexiGraph/atlas.html?sense=forest.n.01)单击 tree，沿“包含成员”再找 oak。用“分层词表”定位节点，选择“扩展邻域”与“交叉边”核对 WordNet 原始指针。支持 2D、3D 和五种格式导出。[图谱操作与证据说明](docs/atlas.md)

![森林、树木与橡树的关系及树木的双语词条](docs/selection.png)

版本与词库指纹已分开。严格复核使用 `python -B scripts/cross.py --verify cross-report.json`，跨版本排查可改用 `--compare`。[从导出到复核](docs/experiments.md)

## 跨数据集对照

**本次结果**　4,917 个外部标注位置上，冻结的 MiniLM 释义检索命中 2,282 个（46.41%），首义命中 2,995 个（60.91%）。下面的矩阵把各库和自编样例分开。可以进入[公开实验指引](https://zuozuo4875-ship-it.github.io/LexiGraph/#guide/transformer)，复核 24 项对照、分组敏感性和反例。网页及容器使用已核验的候选得分。重新执行模型和加入自有语料的方式见[模型复现](docs/transformer.md)。

[自主研究手册](docs/research.md) · [跨库评测与算法接入](docs/cross.md) · [启动说明](docs/demo.md) · [科研手册 PDF](docs/guide-3.5.pdf)

![跨数据集验证](docs/cross.png)

## 在本机运行

安装 Python 3.10 或更高版本。下载仓库 ZIP 并完整解压，Windows 双击 `启动.cmd`。也可以从终端运行以下命令。

```bash
git clone -b main https://gitee.com/minizuo/lexigraph.git LexiGraph
cd LexiGraph
python run.py --open
```

macOS 或 Linux 可将 `python` 换成 `python3`。服务就绪后打开 [本机工作台](http://127.0.0.1:8765/)，按 Ctrl+C 停止。依赖、词库和评测数据随工程提供。只用图谱、相似度与全网分析时，可直接在新版 Chrome 或 Edge 打开 `LexiGraph-Research.html`。

## 先检验一个可以被推翻的判断

**增加邻居信息后，词义消歧会更准确吗？**

1. 在[实验指引](http://127.0.0.1:8765/#guide/cross)下载研究记录模板，先确定主比较和反例标准。打开[跨库验证](http://127.0.0.1:8765/#cross)，运行 7 种方法。
2. 选择“本义加权”和“扩展 Lesk”，比较加入一跳邻居后，各库的总体命中率与覆盖率。点击“仅 A 命中”，查看新增证据怎样引入错误。
3. 换成“首义基线”和“扩展＋回退”，两组都回答所有实例，排除弃答数量差异。再选“跨库词频”，分别检查训练见过和未见的目标词。
4. 导出筛选后的逐例 CSV 和未筛选的完整 JSON。在另一份干净的工程里用 `python -B scripts/cross.py --verify cross-report.json` 核对数据、预测和区间。

**这组实验得到的结果有两个方向。** 扩展 Lesk 相对本义加权在四库分别多命中 164、153、184、100 个实例。换成首义作对照，扩展 Lesk 在四库都落后，即使零分时回退首义也没有反超。36 句自编样例中观察到的优势无法直接外推。[查看分母、区间、覆盖率与反例](docs/cross.md)。

## 继续自己的研究

| 研究方向 | 实验入口 | 可以带走的证据 |
|---|---|---|
| 词义与语境 | 语境消歧、对照实验 | 候选词义、逐词贡献、最小改写前后的预测 |
| 跨数据集迁移 | 跨库验证 | 4,917 个独立于自编样例的标注位置、七法矩阵、配对区间和训练支持数 |
| 自有模型 | [无答案输入与外部预测](docs/cross.md) | 可修改的余弦相似度示例、逐例对齐和统一计分 |
| 相似度评测 | 图谱实验室 → 同样本对照 | SimLex-999 共同样本、四种配置、秩相关与差值区间 |
| 语义扩散 | 语义扩散 → 更换关系和深度 | 个性化 PageRank、路径、截断、概率质量和收敛轨迹 |
| 图结构 | 图谱实验室 → 全网概览 | 同一批 117,659 个词义在两种无向投影下的连通性与三角形数 |

### 命令行快速复现

以下命令独立运行，无需开启网页服务。输出只写入新文件。输入自有语料时，将原句、标注和报告保存在本地。

```bash
python -B scripts/cross.py
python -B scripts/cross.py --pair first transfer --scope supported --pos n --unit sentence
python -B scripts/cross.py --blind inputs.jsonl
python -B scripts/example_predictor.py inputs.jsonl predictions.tsv
python -B scripts/cross.py --predictions predictions.tsv --baseline first --out model.json
```

自编样例的原有双方法对照可用 `python -B scripts/replicate.py` 复算。向六个基线加入新的留出语料可用 `python -B scripts/cross.py --extra held-out.json`。详细格式、筛选范围和重采样设置见[研究协议](docs/cross.md)。

## 数据来源与使用范围

- 外部数据据 Maru、Conia、Bevilacqua 与 Navigli（ACL 2022）的 [ALLamended](https://github.com/SapienzaNLP/wsd-hard-benchmark) 改编，按句拼接词形，保留原始编号和多参考义，映射至 WordNet 3.0。数据采用 [CC BY-NC 4.0](examples/ALLamended-LICENSE.txt)，仅限非商业使用。见[上游论文](https://aclanthology.org/2022.acl-long.324/)及[数据校验步骤](docs/cross.md)。
- Princeton WordNet 3.0、Chinese Open WordNet 和 SimLex-999 的来源与处理方式见[数据说明](source/r2/SOURCES.txt)、[英文词库许可](source/wn/LICENSE.txt)、[中文词库许可](source/zh/LICENSE.txt)和 [SimLex-999 论文](https://doi.org/10.1162/COLI_a_00237)。服务运行包使用 [Waitress](vendor/WAITRESS-LICENSE.txt)。
- 自编样例与外部结果分开报告。已用来调参的数据不能再当成未见测试集。自有语料需另行确认使用与分享范围。

## 工程资料

[部署 PDF](docs/部署与演示.pdf) · [架构](docs/architecture.md) · [HTTP API](docs/api.md) · [语境证据](docs/context.md) · [语义扩散](docs/diffusion.md) · [完整图导出](source/csr/EXPORT.md) · [验收记录](docs/verification.md) · [版本维护](docs/gitee.md)

`python -B scripts/check.py` 检查单元测试、真实 HTTP 服务、图谱组装和路径约束，需本机 Git。附加 `--full` 使用 Node.js 18+ 做数值复核。`python -B tests/browser.py` 另需 Playwright 与 Chromium。

## 维护与引用

维护者 [zuozuo4875-ship-it](https://github.com/zuozuo4875-ship-it) · [Gitee @minizuo](https://gitee.com/minizuo)。引用实验时，请写明版本和提交、语料与模型来源、所选样本、方法、分组方式与限制。软件引用信息见 [CITATION.cff](CITATION.cff)。

[贡献指南](CONTRIBUTING.md) · [研究路线](docs/roadmap.md) · [反馈问题](https://github.com/zuozuo4875-ship-it/LexiGraph/issues) · [安全反馈](SECURITY.md)
