# 跨数据集验证与自有算法评测

**先决定要检验的机制。** 增加邻居能找到更多证据，但新增证据也可能把答案引向错误的词义。可以用下面四个配对把问题拆开，再用自己写的算法挑战这些基线。各方法共享词典、词元、词性、实例及其参考集合。

| 设计 | 先固定 | 主要比较 | 复核问题 |
|---|---|---|---|
| 邻居消融 | 本义词元、定义、例句及来源权重 | `local → extended` | 新增一跳邻居后，总体命中率提高多少？其中多少只是减少了弃答？ |
| 满覆盖比较 | 所有实例必须作答 | `first → fallback` | 限定扩展法只在有证据时覆盖首义，能否减少错误？ |
| 留一库外推 | 每次把一套外部库完整移出训练 | `first → transfer` | 在训练见过相同词元和词性的子集上，高频义如何随语料变化？ |
| 冻结 Transformer | 词元、词性、语境和候选 | `first → transformer` | [按词元与句子分组](transformer.md)的结论是否一致？ |

在工作台点“跨库验证”，填入假设，运行一次。点矩阵中的库名，设置 A、B，点击配对计数定位反例。先写下**主比较、分组单位、主指标和推翻条件**，再看其他切片。页面里的假设为本次记录的自由文本，不具有时间戳认证。完整操作与可直接查找的三个反例见[实验 07](research.md)。

![七种方法在五组样本上的总体命中率](cross.png)

## 1　先审计样本

外部数据据 Marco Maru、Simone Conia、Michele Bevilacqua 和 Roberto Navigli 的 [Nibbling at the Hard Core of Word Sense Disambiguation，ACL 2022](https://aclanthology.org/2022.acl-long.324/) 所附 [ALLamended 固定版本](https://github.com/SapienzaNLP/wsd-hard-benchmark/tree/74ff055519b3c426330df9974a6603a0e638a3db/wsd_hard_benchmark/ALLamended) 改编。该修订版沿用 [Raganato 等，2017](https://aclanthology.org/E17-1010/) 的实例和词义键格式。来源含以下四套评测数据，独立于项目自编的 36 句。不将同一来源的子集视为四次独立随机试验。

| 测试集 | 目标实例 | 规范化句子 | 目标词元 | 多参考实例 | 其他训练库有同词元同词性 | 仅本库出现的词元所对应的实例 |
|---|---:|---:|---:|---:|---:|---:|
| Senseval-2 | 1,645 | 238 | 751 | 222 | 859 | 723 |
| Senseval-3 | 1,375 | 290 | 678 | 161 | 666 | 656 |
| SemEval-2013 | 1,152 | 293 | 503 | 111 | 546 | 563 |
| SemEval-2015 | 745 | 130 | 362 | 105 | 491 | 231 |

- **单位。** 一行是一个原始目标位置。覆盖 4,917 个位置，含 599 个多参考实例。拼接句内词形，以空格分词，`token_index` 从 0 开始，原词形 `surface` 可能跨多个词。保留原始实例编号、全部 `sense_keys` 和映射后的 `gold`。多处目标共享句子时仍按原位置分别计分。内置词袋方法不区分同句同词同词性的不同位置。
- **映射。** 用 WordNet 3.0 的 `index.sense` 解析义键，再按词性和偏移量确定词义编号。卫星形容词并入形容词候选，保留其 `.s.` 编号。构建时逐一核对目标词、词性、候选和 XML 与标签一一对应；任何映射失败均停止。当前版本未丢弃实例。
- **隔离。** 将英文小写字母和数字组成的连续片段用单空格相连，发现跨库相同规范化句子就停止评测。默认五组无此类重叠。这只排除了精确重合，不能证明不存在近似句、同文档关联、预训练污染或与词典例句的重叠。
- **词元范围。** `unseen` 从外部集剔除自编样例出现过的目标词。`unique` 只保留在当前集合独有的词元，比较范围包括自编集与可选自有集。两者均忽略词性。`supported` 和 `unsupported` 按其他训练库是否出现同词元且同词性划分。先从完整来源确定分组，再按范围和词性过滤。筛选不会重训模型。

## 2　把预测和评分分开

| 方法 ID | 输入和决策规则 | 零重合或无支持 |
|---|---|---|
| `first` | WordNet 在指定词性下的第一义 | 始终作答 |
| `gloss` | 简化 Lesk，只数语境与英文定义的不同重合词，不加权 | 弃答 |
| `local` | 仅本义，词元、定义和例句分别赋权 1.25、1、0.8 | 弃答 |
| `extended` | 加入一跳邻居的词元与定义，权重 0.45 和 0.20 | 弃答 |
| `fallback` | 扩展 Lesk 作答时保持其选择 | 弃答时取首义 |
| `transfer` | 只用其余外部训练库中同词元同词性的标注估计最高频义 | 未见取首义 |
| `transformer` | 用冻结 MiniLM 比较语境和候选定义与例句的余弦，最高分并列取词典中先出现的候选 | 始终作答 |

词袋方法按[原有分词和归一化规则](context.md)排除目标词和停用词。本义与扩展两法各自在候选中计算 `idf = 1 + ln((1 + 候选数) / (1 + 含该词的候选数))`。同一词保留最高来源权重，累加权重乘 IDF。去掉邻居后要重新计算 IDF。最高正分并列时按词典顺序选择。不同方法的得分尺度不可直接比较。

**留一库训练。** 例如评测 Senseval-3 时，先在 Senseval-2、SemEval-2013 和 SemEval-2015 上计数。每个位置贡献一票，多参考均分一票，用分数精确计数，平局按 WordNet 顺序选择。`support` 为训练实例数，`score` 为第一名票数占比。每个外部库依次只充当一次测试库。自编样例和自有留出集始终不进训练，其迁移基线用全部四个外部库估计。训练支持为零时，`transfer` 和 `first` 的预测应完全相同。

此设计中的跨库词频使用了外部人工标注，五种词典基线依赖词典和给定的词元、词性。第七法使用外部预训练模型。比较时应披露监督信息差异。四折的训练数据互相重叠，不宜对四个分数直接做独立样本检验。

## 3　复核数值

每个实例最多输出一个候选，命中参考集合中的任一项即计 1 分。弃答在总体分母内计未命中。下表为 3.3.0 默认设置的**命中数 / 作答数**，总体命中率的分母取第二列 N。作答数除以 N 为覆盖率，命中数除以作答数为作答命中率，分母为零则无定义。这里的指标不能直接替作上游论文中的 F1。

| 样本 | N | 首义 | 简化 Lesk | 本义加权 | 扩展 Lesk | 扩展＋回退 | 跨库词频 | Transformer |
|---|---:|---:|---:|---:|---:|---:|---:| ---: |
| 自编样例 | 36 | 16/36 | 33/34 | 32/34 | 34/35 | 35/36 | 16/36 | 23/36 |
| Senseval-2 | 1,645 | 1021/1645 | 144/337 | 277/657 | 441/938 | 909/1645 | 1076/1645 | 705/1645 |
| Senseval-3 | 1,375 | 860/1375 | 95/263 | 228/622 | 381/882 | 686/1375 | 804/1375 | 589/1375 |
| SemEval-2013 | 1,152 | 647/1152 | 124/307 | 177/447 | 361/781 | 570/1152 | 667/1152 | 583/1152 |
| SemEval-2015 | 745 | 467/745 | 65/152 | 122/263 | 222/428 | 435/745 | 466/745 | 405/745 |

**手算一个反例。** 在 Senseval-2 上，扩展 Lesk 比首义多答对 136 例，同时丢掉 716 例，差值为 `100 × (136 − 716) / 1645 = −35.26` 个百分点。扩展法有 707 次弃答，回退首义能补回 468 次命中。即便补答后还差 112 次，说明覆盖率不能解释全部差异。进一步在原来已作答的 938 例中比较，首义命中 553 例，扩展命中 441 例。不能把有选择的 938 例与全体 1,645 例的准确率直接相减。

**迁移是否稳定？** 四库中跨库词频相对首义依次为 +3.34、−4.07、+1.74、−0.13 个百分点。Senseval-3 的 666 个有训练支持实例里，迁移额外答对 57 个、损失 113 个。其余 709 个全部回退，因而全库平均会稀释差异。建议再分词性检查训练量与误差之间的关系。

## 4　固定协议，运行与复算

以下命令都在项目根目录执行，不要求服务在线。`--out` 和其他文件输出只新建文件。复算时保留原命令参数，把 `--out` 换为 `--verify`。

```bash
python -B scripts/cross.py --out cross-report.json
python -B scripts/cross.py --verify cross-report.json
python -B scripts/cross.py --pair local extended --unit sentence
python -B scripts/cross.py --pair first transfer --scope supported --pos n
```

- 默认预先计算 `first → extended`、`local → extended`、`first → fallback` 和 `first → transfer` 四个对照，以及六个基线分别对 Transformer 的六组区间。[统计检验](inference.md)始终以外部四库的 24 项为一族。`--pair A B` 可另选一对。`--scope` 可用 `all / unseen / unique / supported / unsupported`，`--pos` 可用 `all / n / v / a / r`。
- 默认 `--unit target --seed 42 --repeats 2000`。按词元整组配对重采样，每轮从 G 组中有放回抽 G 组，保留全部位置，以重采样后的总实例数为分母重新算 B 减 A。取线性插值的 2.5% 和 97.5% 分位数。少于两组不报区间。用 `--unit sentence` 检查同句依赖，主分析的点估计保持不变。
- 这些区间仅描述当前样本的变化，固定模型和预测，未重新训练，也未校正多重比较。同文档或近义词的相关性仍可能影响区间。看到测试结果后修改模型，须另取新数据确认。
- 报告包含输入、词库 HTML 和三个计算模块的 SHA-256、训练库、参数、逐例结果和汇总。网页导出的假设文本不参与数值核对。命令行从本地语料重新运行，逐字段核对结果，浮点容差为 `1e-12`。首处差异会标出字段路径并返回退出码 3。网页和命令行共享算法实现，复算一致不能替代独立实现或人工审计。

## 5　让自己的模型参加同一项评测

先只导出无参考答案的输入。第二条命令给出可运行的外部算法示例。它删去标注位置的词形，对上下文与候选定义计算原始词频向量的余弦相似度，含零分在内的平局取第一项。可复制[示例脚本](../scripts/example_predictor.py)，只改 `predict`，保持其他步骤不变。

```bash
python -B scripts/cross.py --blind inputs.jsonl
python -B scripts/example_predictor.py inputs.jsonl predictions.tsv
python -B scripts/cross.py --predictions predictions.tsv --baseline first --out model.json
python -B scripts/cross.py --predictions predictions.tsv --baseline first --verify model.json
```

逐行读取 `inputs.jsonl`。模型输入限于目标词、词性、原句、目标词形与位置，ID 只用于对齐，授权文字不应进入特征。使用 WordNet 3.0 词义编号。`predictions.tsv` 用 UTF-8，无表头，每行两列，由**一个制表符**分隔。第二列弃答写 `-`。顺序不限，缺失、重复、未知编号或超出候选的预测都会被拒绝，即使只分析一个切片也须交齐四库。示例方法在四库分别命中 480、375、316、206 个实例，可用来检查接口是否打通。

评测器记录提交预测的摘要，复核时要另外提供同一批预测。验证预测文件能复得分数与重跑外部模型是两个步骤，后者还需保存外部代码版本、参数、权重与运行环境。参考义随项目公开，导出时隐藏字段不能证明未见过答案。

### 自有语料留出

在“对照实验 → 自编或导入样本”中准备 1 至 100 条单参考记录，使用词典原形。导出样本数组，再在本地运行以下命令。示例仅演示格式，正式评测应换成未接触的独立文本。

```json
[{"target":"bank","pos":"n","text":"They put all the money into the bank.","gold":"depository_financial_institution.n.01"}]
```

```bash
python -B scripts/cross.py --extra held-out.json --out held-out-report.json
python -B scripts/cross.py --extra held-out.json --verify held-out-report.json
```

`--extra` 默认运行六个基线，结合 [`--extra-scores`](transformer.md) 可加入 Transformer，不与 `--predictions` 同用。自有样本会改变 `unique` 的判定范围。报告中包含原句，建议把含自有数据的文件保存到已忽略的 `artifacts/` 目录。

## 6　从上游重建

常规使用无需下载。需要审计时，将以下三份文件按原文件名放入同一目录。运行 `python -B scripts/build_cross.py 目录路径` 与仓库逐字节比较，或加 `--out rebuilt.jsonl` 新建副本。构建程序在解析前检查输入摘要。

| 文件 | SHA-256 |
|---|---|
| [ALLamended.data.xml](https://raw.githubusercontent.com/SapienzaNLP/wsd-hard-benchmark/74ff055519b3c426330df9974a6603a0e638a3db/wsd_hard_benchmark/ALLamended/ALLamended.data.xml) | `7b91e0cccc6372b0482f63bf030321ed12688bc91a169d3ef81f73afcaad58b4` |
| [ALLamended.gold.key.txt](https://raw.githubusercontent.com/SapienzaNLP/wsd-hard-benchmark/74ff055519b3c426330df9974a6603a0e638a3db/wsd_hard_benchmark/ALLamended/ALLamended.gold.key.txt) | `c33cbc824dad5b5d5f0e2666ed308fe1a2ea05f5de7199d2f3c13f62f4a698ee` |
| [wordnet.zip](https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip) | `cbda5ea6eef7f36a97a43d4a75f85e07fccbb4f23657d27b4ccbc93e2646ab59` |
| [转换后 JSONL](../examples/ALLamended.jsonl) | `818d194f65bbb0e4db697a01ddb2a579f7bc6d544341a42e58cf51f6f3ce48b5` |

外部数据按 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 授权。保留作者、来源、[许可原文](../examples/ALLamended-LICENSE.txt)和改动说明，仅限非商业使用。WordNet 另见[原许可](../source/wn/LICENSE.txt)。请分别标注上游数据版本、LexiGraph 版本与原始语料，引用项目自测时注明上述任务和计分口径。
