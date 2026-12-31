# 实验 08 · 冻结 Transformer 的跨库词义选择

**问题**　把语境和词典释义分别编码，能否在四个外部库上都比首义基线更准确？如果只能超过允许弃答的 Lesk，差异有多少来自作答覆盖率？

[直接运行](https://zuozuo4875-ship-it.github.io/LexiGraph/#cross) · [实验模板](https://zuozuo4875-ship-it.github.io/LexiGraph/#guide/transformer) · [配对检验](inference.md) · [实验记录](notebook.md) · [图表与表格](figures.md)

## 从问题到证据

1. 先在实验记录写下 A、B、主指标、分组、最低有用增益和反驳标准。若已见过报告，把下一轮标为探索性分析。新版本可以并存，修改假设请保留原记录。
2. 保留完整实例，在四库分别取 A = 首义、B = Transformer。总体准确率始终包含弃答。检查“仅 B 命中”和“仅 A 命中”，两数相减除以该库 N 得到配对差。35 个词的增益和 35 次同一词的增益有不同的不确定性。
3. 切换 A 到扩展 Lesk，查看覆盖率，再打开“检查词频和弃答的影响”。先比较两法共同作答的相同样本，再比较回退首义的版本。共同作答子集是按模型行为选择的，不能代替全体样本。
4. 在全部 24 项检验中核对 Holm 校正后的双侧 p 值，再回到配对页看方向和描述性区间。按词元和按句子各重算一次。每次更换筛选条件都会产生新的探索，原来 24 项的校正不涵盖后续所有分析。
5. 用两个方向的实例检验解释。恢复 Senseval-2、全部实例、A 为首义、B 为 Transformer，搜索下表编号，展开逐例证据。查看原句、候选定义、第一名与第二名之间的差距，记录至少一条可能推翻解释的新语境。
6. 下载完整报告、24 项检验表、当前筛选的 CSV 与论文图表。工作区保留摘要和反例编号，[备份](notebook.md)与完整 JSON 分开保存。实验笔记和带原句的导出都应按数据许可管理。

| 实例 | 词元 | 首义 | MiniLM | 余弦差 | 观察 |
|---|---|---|---|---:|---|
| `senseval2.d000.s003.t016` | evensong | vespers.n.01 | evening_prayer.n.01 | 0.28795 | 仅 MiniLM 命中 |
| `senseval2.d000.s000.t008` | rest | remainder.n.01 | rest.n.07 | 0.10719 | 仅首义命中，分差为正也可能误判 |

## 模型如何做决定

- 使用 [sentence-transformers/all-MiniLM-L6-v2 模型卡](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) 所述 384 维句向量。采用[固定修订的官方 ONNX](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/onnx)，模型与分词器 SHA-256 见 [server/transformer.py](../server/transformer.py)。项目只保存得分，模型权重按需从发布者处获取。
- 输入一为“词元 + 冒号和空格 + 原句”，输入二为“词元 + 冒号和空格 + 定义与全部词典例句”，后者用点号和空格连接。词元下划线换空格。只用同词元、同词性的 WordNet 3.0 候选，卫星形容词按形容词检索。两个编码器共享冻结权重，推理接口不接收金标、参考义键和其他算法的输出。
- 最大 256 个分词单元，动态右填充。对有效位置的最后一层向量求均值，L2 归一化后点积，余弦保留七位小数。选最大者，并列按原词典顺序。保存次选与余弦差，分差不能作为正确概率。固定 4,953 个位置共 33,220 个候选得分，去重后实际编码 14,706 个文本。
- 模型未用本次四库标签做任务微调。跨库词频基线每轮使用其余三库标注，其他五法由词典规则决定。通用句向量可能受主题相似性影响，同句中同词元同词性的不同位置共用相同表示。无法排除预训练接触过测试文本或与词典例句重合。结果仅约束本配置，不能外推到全部 Transformer。
- 评测数据为 [Maru 等（ACL 2022）的 ALLamended](https://github.com/SapienzaNLP/wsd-hard-benchmark)，保留原 ID 和多参考，按句组成输入并映射至 WordNet 3.0。[CC BY-NC 4.0](../examples/ALLamended-LICENSE.txt)，只限非商业使用。参考[样本审计和其他六种方法](cross.md)。

## 实测结果与敏感性

默认按词元整组重采样，2,000 次，种子 42。准确率差为 MiniLM 减首义，单位为百分点。校正范围为四个外部库各六个比较。区间是描述性的配对 bootstrap 区间，未对多重比较扩宽。

| 数据集 | 命中 / N | 准确率 | 仅 MiniLM 对 / 仅首义对 | 差值 | 95% 区间 | Holm p |
|---|---:|---:|---:|---:|---:|---:|
| Senseval-2 | 705 / 1645 | 42.86% | 266 / 582 | −19.21 | [−25.06, −12.95] | 0.0120 |
| Senseval-3 | 589 / 1375 | 42.84% | 195 / 466 | −19.71 | [−25.26, −14.28] | 0.0120 |
| SemEval-2013 | 583 / 1152 | 50.61% | 246 / 310 | −5.56 | [−13.11, 2.32] | 0.4918 |
| SemEval-2015 | 405 / 745 | 54.36% | 145 / 207 | −8.32 | [−16.88, 1.03] | 0.4648 |

四库按位置合计，MiniLM 命中 2,282/4,917（46.41%），首义为 2,995/4,917（60.91%）。MiniLM 在各库的总体命中率均高于扩展 Lesk，改与扩展加回退比较时只在 SemEval-2013 领先。自编 36 句另计，MiniLM 命中 23 句。

固定 10,000 次再变更分组，按词元的四个 Holm p 依次为 0.0024、0.0024、0.4809、0.4110，按句子为 0.0024、0.0024、0.0483、0.0195。两种分组都没有改变差值方向。后两库对相关结构敏感，尤其 0.0483 靠近阈值，应披露两套分析及模拟误差。不能只选较小的 p 值。上述检验以预测固定为前提，未对训练语料、文档相关性或预训练污染建模。

```bash
python -B scripts/cross.py --pair first transformer --unit target --repeats 10000
python -B scripts/cross.py --pair first transformer --unit sentence --repeats 10000
```

## 两个层次的复现

**先重算评分。** 普通 Python 环境、Docker 和 Pages 使用同一份[候选得分](../examples/minilm.json)。服务检查文件摘要、全部输入文本、实例 ID、候选顺序和得分范围，重新选择词义和评分。Pages 发布时完成这一步。网页导出的报告在同一提交下复核，手写假设不参与数值比较。

```bash
python -B scripts/cross.py --verify cross-report.json
```

**再重跑模型。** 也可以在 [Reproduce MiniLM](https://github.com/zuozuo4875-ship-it/LexiGraph/actions/workflows/minilm.yml) 查看独立 Linux 重跑，或手动触发。 使用 Python 3.12，建议单独虚拟环境。首次需联网获取依赖及模型，之后可离线运行。模型目录默认是 `artifacts/minilm`。也可以通过 `--model-dir` 指向已有的 `model.onnx` 和 `tokenizer.json`。模型文件校验不符时停止，不自动覆盖。不同 CPU 或运行库可能有舍入差异，要求全部首选一致且余弦最大绝对差不超过 0.00001。

```bash
python -m pip install numpy==2.3.5 onnxruntime==1.22.1 tokenizers==0.21.4
python -B scripts/minilm.py --download
python -B scripts/minilm.py --threads 4 --verify examples/minilm.json
```

指定 `--out artifacts/scores-new.json` 会保存新得分文件。验证代码会检查输入和模型标识。如果换模型或改模板，请独立建立新版本，保留原得分文件与基准设置。常规网页、容器测试和报告复算均不安装 ONNX Runtime。

## 在自己的语料上复查

从自有语料页下载 UTF-8 样本数组 `cases.json`，每条含 `target`、`pos`、`text`、`gold`。先用给定词典编号独立标注，固定句子后再推理。不能与五组原样本共用规范化句子。每次使用新输出文件名。

```bash
python -B scripts/minilm.py --extra cases.json --out artifacts/scores.json
python -B scripts/cross.py --extra cases.json --extra-scores artifacts/scores.json --out artifacts/heldout.json
python -B scripts/cross.py --extra cases.json --extra-scores artifacts/scores.json --verify artifacts/heldout.json
```

只提供 `--extra` 时自有集评测原有六法，未生成的 Transformer 结果不会被替代或当成弃答。新增样本不进入预设的 24 项检验。当前自有语料页只直接运行首义和扩展 Lesk，七法自有实验在本机命令行完成。
