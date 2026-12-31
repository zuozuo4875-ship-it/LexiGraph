# LexiGraph 的计算流程与复现实验

一个词可以对应多个概念。`bank.n.01` 指河岸，`depository_financial_institution.n.01` 指金融机构。图谱、层级相似度、语境消歧与语义扩散都沿用 Princeton WordNet 3.0 的同一套词义编号。复核时请保留具体编号，避免仅凭拼写猜测比较对象。

## 选择运行方式

| 入口 | 计算位置 | 适合的研究问题 |
| --- | --- | --- |
| 直接打开 `LexiGraph-Research.html`，或访问服务的 `/atlas` | 浏览器读取内嵌词库 | 一个词的不同义项如何连接？改变关系范围、选义策略或信息量定义会怎样？ |
| `python run.py --open` | 浏览器组织实验，Python 处理查询和评测 | 哪些线索会改变消歧结果？在独立标注的英文语料上还能看到相同趋势吗？ |
| `python -B scripts/cross.py` 或 `python -B scripts/replicate.py` | Python 直接读本地数据文件 | 脱离网页重新计算，核对输入、算法和预测。无需启动 HTTP 服务 |

```mermaid
flowchart TD
    H["LexiGraph-Research.html 内嵌词库"] --> G["浏览器图谱与 SimLex 评测"]
    H --> D["Python 词库与候选词义"]
    T["36 句自编样例"] --> X["分集评测与配对统计"]
    E["ALLamended 四个外部集"] --> X
    D --> X
    D --> A["查词、相似度、语境、扩散"]
    A --> W["Waitress / WSGI"]
    X --> W
    X --> C["scripts/cross.py 离线复算"]
    W --> B["浏览器工作台"]
    B --> R["完整实验 JSON"]
    R --> C
```

## 从原始标注到七法报告

第七组复用 [MiniLM 编码协议](transformer.md)。`scripts/minilm.py` 产生候选得分，`server/transformer.py` 校验输入和候选顺序。`server/inference.py` 在逐例预测上运行组符号翻转和 Holm 校正。Web Worker 与 Atlas 共用[校验后的静态词库](cache.md)。[个人记录](notebook.md)和[论文图表](figures.md)由浏览器生成。

1. **确定数据版本。** `scripts/build_cross.py` 校验 ALLamended 原 XML、标注文件和 WordNet 压缩包，用词义键及偏移量映射到词义编号。投影后的 `examples/ALLamended.jsonl` 保留实例 ID、原词形、目标位置与多参考标注。运行评测直接读取仓库副本。数据来源和许可见[跨库实验说明](cross.md)和[随附许可](../examples/ALLamended-LICENSE.txt)。
2. **检查数据边界。** `server/cross.py` 校验语料摘要、实例 ID、参考义与候选集合，拒绝跨集重复的规范化句子。句子按小写英文字母和数字片段规范化。该检查不能发现所有改写或近似重复。一个句子可包含多个标注实例。
3. **对齐候选。** `server/context.py` 从给定词元与词性取得候选，过滤停用词和目标词。`server/methods.py` 用相同候选做首义、简化 Lesk、本义加权、扩展 Lesk 与扩展加回退。定义重合仅计不同的词。本义加权和扩展 Lesk 各自按候选材料重新计算局部 IDF。后者用一跳邻居补充证据。
4. **隔离训练与评测。** 第六法在 `server/cross.py` 中统计其他外部库的同词元同词性标注频率。每轮留出一个外部库，剩下三库供训练。评测自编样例时仅用四个外部库训练。每个多参考实例的一票在参考义间平分。未见词元与词性组合时回退到首义。筛选只改变计分行。
5. **先预测再评分。** 当前实例的预测命中任一参考义即正确，弃答计入总体分母。分别报告每库命中率、覆盖率和已答命中率。默认固定预测，按目标词分组有放回抽样 2,000 轮，种子 42，计算 B 减 A 的命中率差。区间只描述当前样本及分组方式下的波动，不涵盖重新训练带来的不确定性。
6. **定位变化。** `web/cross.js` 在浏览器内按词性、跨集同词或训练支持筛选结果。完整 JSON 保留全量数据与假设，CSV 包含当前数据集所有匹配行。原形跨集重复忽略词性，训练支持要求词元和词性都相同。报告差值时同时给出所选范围和实例数。

## 从研究问题定位代码

| 模块 | 职责与复核入口 |
| --- | --- |
| `source/wn`、`source/zh`、`source/assemble.py` | 构建英文图谱、对齐中文参考词并组装离线 HTML。中文译名用于检索与阅读 |
| `source/mathwn`、`source/r2` | 计算五种层级相似度，提供交互图谱、词对导入和同样本批量对照 |
| `web/guide.js` | 七项实验的控制条件、操作步骤、自查和 Markdown 模板。核对进度保存在本机浏览器 |
| `web/study.js`、`scripts/replicate.py` | `#study` 两法实验用自编或导入的样本，浏览器保留参考义并比较预测。命令行按目标词分组复算 |
| `web/cross.js`、`scripts/cross.py` | `#cross` 七法实验，逐例查证据，读取 `lexigraph-cross-v1` 报告复算 |
| `server/service.py`、`server/http.py` | 读取词库、校验输入、分发同源接口。首次请求 `GET /api/v1/cross` 计算报告，后续复用进程内缓存。代码或数据变更后重启服务 |
| `server/diffusion.py`、`web/lab.js` | 从指定词义进行局部个性化 PageRank，检查路径、截断、概率总和及收敛轨迹 |
| `web/challenge.js`、`scripts/make_challenges.py` | 按有向关系提供 24 个寻路挑战 |

工作台通过当前服务处理输入。使用自己的例句前请先去除敏感信息。实验记录、筛选状态和下载的结果用途各异，换设备前请保存对应的 JSON 与说明。

## 核对图的计算范围

- **层级相似度。** 仅沿 `@` 和 `@i` 上行。只比较同属名词或同属动词且有共同祖先的词义，不添加虚拟根。Path 和 LCH 使用最短上行距离之和，Wu-Palmer 使用最深公共祖先，Resnik 和 Lin 使用信息量最大的公共祖先。多父节点图中这些祖先可能不同。
- **关联扩散。** 局部有向图去掉自环，合并同向重复边。默认从 `forest.n.01` 展开两层，得到 234 个节点和 488 条边。分数表示给定范围内的访问概率，反义词也可能排在前列。
- **全网概览。** 比较全关系与分类层级两个无向投影，均保留全部 117,659 个词义，分别计 183,789 和 97,666 条边。报告时区分原始有向指针、局部有向边和全网无向边。
- **同样本比较。** SimLex-999 中四种选义和信息量配置共同覆盖 703 对，其中名词 666 对、动词 37 对。比较 Spearman ρ 时固定共同词对，另报剔除原因与词性分布。

## 保存与复查

从仓库根目录运行以下命令。最后一条读取从跨库页下载的完整 JSON。

```bash
python -B -m unittest discover -s tests -v
python -B source/mathwn/paired.py --html LexiGraph-Research.html
python -B scripts/replicate.py
python -B scripts/cross.py --verify cross-report.json
```

工作记录中保留 Git 提交号、输入、数据与算法摘要、评测分母、筛选规则和抽样参数。网页和命令行共用预测代码，复算一致能确认相同输入得到相同结果。检查算法本身时，另选小样本手算或使用独立实现。更多操作见[接口示例](api.md)、[语境证据](context.md)、[扩散算法](diffusion.md)和[实验指引](research.md)。
