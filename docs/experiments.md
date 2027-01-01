# 从一个公开反例到可复算的报告

## 看同一批样本里谁对谁错

在[跨库验证](https://zuozuo4875-ship-it.github.io/LexiGraph/#cross)运行固定实验，先选 Senseval-2、全体实例、全部词性。A 设首义，B 设 Transformer。分母为 1,645。依次筛选“仅 B 命中”和“仅 A 命中”，分别应有 266 和 582 条。逐例过滤只改变列表与 CSV，不改变主矩阵的分母。点击“分享对照”或“分享此例”生成公开链接。先保存完整 JSON，再试不同配对。本机记录及公开链接的范围见[实验记录](notebook.md)。

| 数据集 | 两者都对 | 仅首义对 | 仅 MiniLM 对 | 两者都错 |
|---|---:|---:|---:|---:|
| Senseval-2 | 439 | 582 | 266 | 358 |
| Senseval-3 | 394 | 466 | 195 | 320 |
| SemEval-2013 | 337 | 310 | 246 | 259 |
| SemEval-2015 | 260 | 207 | 145 | 133 |
| 合计 | 1,430 | 1,565 | 852 | 1,070 |

这里比较冻结的 MiniLM 释义检索和 WordNet 首义，在相同实例上按多参考义计分，弃答计错。总计用于描述，检验应查看[分库配对推断](inference.md)。各库词性、义项分布和难度不同，不能凭该表给所有 Transformer 排名。

在 [child 的分歧](https://zuozuo4875-ship-it.github.io/LexiGraph/#cross/word?target=child&pos=n&b=transformer&filter=disagree)里选择 Senseval-2。比较 `senseval2.d002.s052.t002` 与 `senseval2.d002.s053.t006`。前者标为子女义，后者标为儿童义。点开词义检查释义和关系，再用“复核与改写语境”检查扩展 Lesk 的线索。这个步骤会运行另一种方法。要验证 MiniLM 对改写的响应，需要重新标注并运行[本地模型](transformer.md)。

## 保留不同用途的文件

| 文件 | 能回答的问题 |
|---|---|
| 语境对照 JSON | 同一候选的两次排序、线索和分数怎样变化？包含输入原文 |
| 对照实验 JSON | 两种方法在这组自有标注上的结果能否复算？用 `python -B scripts/replicate.py 实验.json` |
| 跨库 CSV | 当前逐例筛选显示了哪些行？只导出匹配条目 |
| 跨库完整 JSON | 按发布协议计算的整份七法报告是否一致？包含四套外部语料原句与自编对照 |
| 工作区备份 | 如何在另一台电脑恢复手写假设、反例笔记和选择条件？请按私有内容保管 |

## 复核发行包

从同一发行版下载完整工程和复核包，对照 SHA256SUMS.txt。解压后将 `cross-report.json` 放在工程根目录。从该目录执行以下命令，不需要下载模型。

```bash
python -B scripts/cross.py --verify cross-report.json
python -B scripts/cross.py --compare cross-report.json
```

- `--verify` 保留严格复核，比较全部计算字段、版本和图谱 HTML。忽略手写 hypothesis。浮点分数按原有绝对和相对容差 1e-12 处理。
- `--compare` 用于定位版本升级造成的差异。逐项列出发行文件、词库、语料、算法与配置、模型、逐例预测、统计、格式和署名。仅允许发行版本和图谱文件指纹不同。未知字段和未识别数据不会自动放行。
- `source_sha256` 对应独立图谱文件，`lexicon_sha256` 对应内嵌 gzip 词库字节，和默认 Pages 构建中的 wordnet.bin 相同。3.4.0 和 3.4.1 旧报告缺失后者时，仅对已核验的原始 HTML 摘要推回词库指纹。其他历史版本请在对应标签内重跑。
- 返回码 0 表示所选规则通过，3 表示内容有差异。输入损坏、参数不合法或文件无法读取也会返回非零值。比较不验证作者身份或报告的签名。
- 命令行定制实验须带回相同的参数和输入。旧报告中的命令不会自动执行。更换聚类单位、随机种子、预测文件、模型或样本后，应生成新报告。若需重新编码全部文本，请按[模型复核](transformer.md)单独操作。

ALLamended 及含其内容的报告遵循 [CC BY-NC 4.0](../examples/ALLamended-LICENSE.txt)。署名与变更说明见[第三方许可](../THIRD_PARTY_NOTICES.md)。
