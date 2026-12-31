# 语境消歧与证据复核

同一个词在不同句子里可以指向不同的 WordNet 词义。这里给定目标词、英文语境和可选词性，比较语境中的词与各个候选解释之间的重合。每个得分都能追溯到某个词、某份释义或例句。分数用于同一次查询中的排序，没有概率含义。

## 先看 bank 如何切换词义

目标词填 `bank`，词性选名词。两句依次使用以下语境。

1. The river rose overnight and the water reached the bank beside our tent.
2. Our bank accepts cash deposits and lends money to local firms.

第一句命中 `bank.n.01`，表示河岸。第二句命中 `depository_financial_institution.n.01`，表示金融机构。第二句有 10 个名词候选，首义基线仍是河岸。下表可复核金融机构义的总分，保留六位小数。

| 归一化后的词 | 证据所在位置 | 命中的候选数 | 位置权重 | IDF | 得分贡献 |
| --- | --- | ---: | ---: | ---: | ---: |
| accept | 自身释义 | 1 | 1.00 | 2.704748 | 2.704748 |
| deposit | 自身释义 | 2 | 1.00 | 2.299283 | 2.299283 |
| money | 自身释义 | 3 | 1.00 | 2.011601 | 2.011601 |
| cash | 下位概念 acquirer.n.02 的释义 | 2 | 0.20 | 2.299283 | 0.459857 |

合计约为 7.475489。第二名是 `savings_bank.n.02`，即储钱用的容器，只有 money 命中，得分约为 2.514501。这里的“第二名”按分数排序，与输入单词在词典中的义项序号无关。

## 可复现的算法

1. 从内嵌 Princeton WordNet 3.0 英文索引取得全部候选。词性留空时保留所有词性并遵循索引原序。n、v、a、r 依次限制为名词、动词、形容词、副词。卫星形容词 s 并入 a，原始词义编号不变。仅用词典元数据评分，中文译名只参与展示。
2. 将英文统一为小写，保留单词内部的撇号，去掉所有格后缀。优先保留词库已收录的形式，未命中才依次尝试 WordNet 例外表与简易词尾还原。过滤停用词、单字母项和目标词本身。每个语境词只计一次。目标词也可单独给出，句子中不强制出现它。
3. 每个候选构造一份解释材料，使用词元名称、释义和例句，再扩展一跳语义邻居。包含上下位、实例、部分与整体、成员、构成物质、相近义、蕴含、使役。只读取两个词元下标都为 −1 的语义指针，不延伸至第二层。完整符号集与停用词表见 `server/context.py`。
4. 自身词元、释义和例句的权重分别为 1.25、1.00 和 0.80。邻居的词元和释义分别为 0.45 和 0.20。同一个词在多处出现时只保留最高权重一次，权重相同则采用词库遍历中先遇到的来源。邻居过多仍可能带来无关匹配。
5. 设 N 为当前词性筛选后的候选数，df(t) 是包含词 t 的候选解释材料数。局部 IDF 为 `1 + ln((N + 1) / (df(t) + 1))`。只对语境和候选共有的词求和，每项为位置权重乘以 IDF。这里按本次候选集合估计稀有度，不依赖外部语料。
6. 最高分为零时弃答，预测为 null，保留首义基线供比较。最高正分相差不超过 10⁻¹² 时按 WordNet 索引顺序取前者，tied 保留所有并列项。margin 为前两名分差，只有一个候选或弃答时为 null。没找到目标词或词性时结果列表为空。

这是一种借鉴 Lesk 释义重叠思想的加权变体。使用固定权重和局部 IDF，没有训练分类器，也不会读取手工答案来预测。

## 36 条教学例句的实测记录

`examples/context_cases.json` 含 18 个英文多义词，每词两句。每行分别指定 target、text、pos 和 gold。参考词义根据已有 WordNet 释义人工选定，所有句子都在给出正确词性的条件下比较。名词 12 个、动词 3 个、形容词 3 个。没有副词示例。

| 组别 | 句数 | 首义基线答对 | 作出预测 | 消歧答对 | 总体准确率 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 名词 | 24 | 11 | 23 | 23 | 95.83% |
| 动词 | 6 | 2 | 6 | 5 | 83.33% |
| 形容词 | 6 | 3 | 6 | 6 | 100.00% |
| 全部 | 36 | 16 | 35 | 34 | 94.44% |

首义基线为 16/36，约 44.44%。覆盖率为 35/36，约 97.22%。总体准确率把弃答计入分母。只看作出预测的 35 条，答对 34 条，条件准确率约 97.14%。共出现一次正分并列。以下三条值得和命中案例一起检查。

- **第 7 条 mouse**。句中描述老鼠偷吃种子后躲到冰箱后面。没有匹配可用的词，模型弃答。首义基线恰好正确。
- **第 17 条 palm**。hand 同时出现在手掌义与掌宽长度单位义的释义里，两者得分约 1.510826。按索引顺序选中了手掌。这条答对依赖并列规则。
- **第 27 条 fly**。句中 mountain pass 指山口。模型把 pass 作为罕见重合词，为“迅速消逝”义 `fly.v.08` 给出 3.014903 分，超过“飞行”义 `fly.v.01` 的 2.701593 分。模型不会识别这个上下文短语中 pass 的具体词义。

**适用范围**　本组例句是在查看词典释义后自编的教学检查用例，许多句子有直接重合的线索。样本量小，词义分布经过挑选，缺少独立标注与盲测。结果只说明该程序在这 36 条例句上的行为，不能用于估计真实文本的泛化准确率，也不代表与其他系统的公平比较。

## 在本地复核

在项目根目录使用 Python 3.10 或以上版本，不需要联网。以下测试同时覆盖人工构造的微型词库和实际内嵌词库。

```bash
python -B -m unittest tests.test_context -v
```

将下面代码放入项目根目录的 Python 解释器即可得到完整的逐条结果。词库通过现有 HTML 的数据区加载，不执行网页脚本。

```python
import json
from pathlib import Path
from source.mathwn.cli import extract
from server.context import ContextEngine

engine = ContextEngine(extract(Path("LexiGraph-Research.html")))
demo = engine.predict("bank", "Our bank accepts cash deposits and lends money to local firms.", "n")
print(json.dumps(demo["results"][0], ensure_ascii=False, indent=2))
report = engine.benchmark()
print(json.dumps(report, ensure_ascii=False, indent=2))
```

`results` 内的 index 从 1 开始，表示词性过滤后的原始序号。evidence 中的 source 分别使用 lemma、gloss、example、neighbor_lemma、neighbor_gloss，synset 给出真实来源，relation 标记邻居指针。overlap 列出匹配词。benchmark 的 rows 以 1 为首行，correct 按标准词义编号严格匹配。accuracy、coverage、conditional_accuracy 与 baseline_accuracy 都以 0 至 1 的小数表示。
