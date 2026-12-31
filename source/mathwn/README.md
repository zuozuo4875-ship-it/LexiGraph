# WordNet 离线相似度计算

## 复核方法

运行应用本身无需安装 Python 或 Node。以下命令面向需要从源数据重建或复核的读者，使用 Python 3.10 以上版本和 Node.js 18 以上版本，无第三方依赖。请在源码根目录执行。已有文件可直接用于对应的下游步骤。

```bash
python wn/build.py
python mathwn/build.py wn/data.json.gz
python mathwn/verify.py wn/data.json.gz
python mathwn/simlex.py wn/data.json.gz
```

- `wn/build.py` 读取原始 WordNet 3.0 压缩包。仅当本地缺少该包时才下载。生成的 `wn/data.json.gz` 和应用中的 `payload.gz` 使用相同的英文数据与 ID，验证时可以互换。
- `mathwn/build.py` 重建 `extra.json`。按上位指针求节点深度，对每个词义的祖先去重后计数，同一后代在同一祖先处只算一次。每个词性按整数计数查表得到双精度信息量。
- `mathwn/verify.py` 另用自根向下的拓扑顺序求深度，合并子节点后代集合算信息量，递归合并各父节点的距离字典求最短路。脚本调用 Node.js 执行浏览器中的 `sim.js`，逐项比对数值，并检查实边、路径长度、对称性、无效输入和信息量切换。
- `mathwn/simlex.py` 另需 `r2/ext.json`。它以 Python 参考算法计算相关系数，写入 `simlex_summary.json`，再用 JavaScript 交叉验证每一词对及两套信息量。所有测试均须开启 Python 默认断言。
- 测试固定随机种子 20261231。WordNet 3.0 中 95,882 个名词和动词词义全部参与深度、后代数与信息量核查。数值测试包括 1,629 对，涵盖同义、跨词性、多父级、实例、不同根和相同根等情况。数字误差容限为 10⁻¹²。

## 数据与接口

`Sim.init(S, extra)` 接收词义数组和预计算元数据。切换 IC 后需重新调用。默认使用 `extra.ic[pos][extra.count[id]]`。亦可传入以 ID 为下标的 IC 数组。接口仅在离线内存中计算，词库和元数据不写回磁盘。

`Sim.ancestors(id)` 返回从自身向上可达的词义 ID 到最少上行边数的 Map 副本，自身为 0。无效 ID、形容词和副词返回空 Map。

`Sim.pair(a,b)` 只比较同属名词或同属动词的两个词义。使用 WordNet 的上位指针 `@` 和实例上位指针 `@i`，下行由这些指针取反得到。这样可以避免 `inhibit.v.04` 的原始下位指针与上位指针不完全互逆带来的差异。不会引入虚拟根。词性不支持或无公共祖先时，五项分数和距离均为 null，路径为空，reason 给出中文原因。词义 ID 0 是有效的 `entity.n.01`。

## 计算约定

设 u、v 为两个词义，h(x) 为从根到 x 最长链的节点数，根深度为 1。名词共有 82,115 个词义、1 个根，D 为 20。动词共有 13,767 个词义、559 个根，D 为 13。D 是该词性最大的 h 值。每个词义都算自己的祖先。对任意公共祖先 x，a(x)、b(x) 分别表示 u、v 上行至 x 的最短边数。

| 字段 | 定义 |
| --- | --- |
| via、distance、route | 使 a(x)+b(x) 最小的 x 为 via，最小值为距离 d。若并列取深度较大者，再取 ID 较小者。route 给出 u 经 via 到 v 的真实词义 ID 序列，同长路径按原始指针顺序选择。 |
| path | 1/(d+1)。 |
| lcs、depthL | 取 h 最大的公共祖先 L。并列时优先取总上行距离较短者，再以较小 ID 破同分。depthL = h(L)。 |
| depthA、depthB、wup | depthA = a(L)+h(L)，depthB = b(L)+h(L)。Wu-Palmer = 2h(L)/(depthA+depthB)。maxDepthA 与 maxDepthB 另存词义本身的最大深度。 |
| lch、lchNorm | Leacock-Chodorow 原值 ln(2D/(d+1))。辅助展示值 lchNorm = lch/ln(2D)。跨词性合并做统计时二者排序可能不同。 |
| mica、icL、res | 使 IC 最大的公共祖先 M 为 mica。并列时依次优先取深度较大、总上行距离较短、ID 较小者。icL = res = IC(M)，不一定等于 IC(L)。 |
| lin | 2IC(M)/(IC(u)+IC(v))。唯一的零分母特例为零信息量根与自身比较，约定得 1。 |

多父级图中，最短路拐点、最深公共祖先和信息量最大的公共祖先可能不同。最短路径限制为先上行再下行，不能穿过共同下位词。这里采用最长链节点深度，且不补根，与部分软件包的默认数值可能不同。

## 两种信息量

默认采用基于后代数的内在信息量。设 C(x) 是包含自身的全部下位词义集合，N 为同一词性的词义数，则 IC(x) = ln(N/|C(x)|)。这是采用自然对数、未做上限归一化的 Seco 风格变体。所有同一词性的叶子得到相同 IC，结构无法区分它们的实际使用频度。

语料加权模式先把 WordNet 的 `index.sense` 中各词元 tag_cnt 按词义合计，再给每个词义加 1。令 mass(x) 为 C(x) 内所有词义的权重之和，total 为同一词性全部权重之和，IC(x) = ln(total/mass(x))。两套信息量影响 Resnik 和 Lin，不改变路径和深度。词库标注频次并不代表当代所有英语文本的频次。

## SimLex-999 参考基线

按数据集给定的词性，对每个英文单词取 WordNet 索引中该词性的第一个词义，不做变形还原。指标按有效词对分别计算。Spearman 采用相同数值共用平均秩后做 Pearson 相关，Pearson 直接使用原始分数。相关系数不是正确率。

名词 666/666 对可比。动词 37/222 对可比，另有 185 对无共同上位概念。形容词 111 对不适用。有效子集共 703 对，动词覆盖率低，不能将相关性推广到全部样本。下表采用默认结构信息量。完整分组及语料加权结果见 `simlex_summary.json`。

| 指标 | 名词和动词合并 Spearman | Pearson |
| --- | ---: | ---: |
| Path | 0.517722 | 0.528307 |
| Wu-Palmer | 0.482523 | 0.464103 |
| LCH 原值 | 0.513268 | 0.541302 |
| Resnik | 0.460995 | 0.472407 |
| Lin | 0.496630 | 0.514633 |

## 参考

- Princeton University. [WordNet 3.0](https://wordnet.princeton.edu/). 数据授权见 wn/LICENSE.txt。
- Wu & Palmer (1994). [Verb Semantics and Lexical Selection](https://aclanthology.org/P94-1019/).
- Leacock & Chodorow (1998). Combining Local Context and WordNet Similarity for Word Sense Identification.
- Resnik (1995). [Using Information Content to Evaluate Semantic Similarity in a Taxonomy](https://arxiv.org/abs/cmp-lg/9511007).
- Lin (1998). An Information-Theoretic Definition of Similarity.
- Seco, Veale & Hayes (2004). An Intrinsic Information Content Metric for Semantic Similarity in WordNet.
- [NLTK WordNet 源码](https://www.nltk.org/_modules/nltk/corpus/reader/wordnet.html) 用于对照路径、深度、信息量的常见实现差异。
- Hill, Reichart & Korhonen (2015). [SimLex-999](https://aclanthology.org/J15-4004/).
