# 导出 WordNet 网络

用 Python 3.9 或更高版本运行，无需安装第三方库。脚本仅解析研究版 HTML 内的本地词库与授权信息，不执行网页代码，不访问网络。以下命令在 `export_graph.py` 所在目录执行，将 `--html` 后的路径改为实际文件位置。

```sh
python export_graph.py --html "LexiGraph-Research.html" --view all --out graph.graphml
python export_graph.py --html "LexiGraph-Research.html" --view tax --out tax.csv
python export_graph.py --html "LexiGraph-Research.html" --view raw --out pointers.csv
```

三种视图都保留全部 117,659 个词义，包括孤立节点。每种均可选用 `.graphml` 或 `.csv`。已存在的输出默认保留，确认要覆盖时追加 `--force`。

| 参数 | 边数 | 图结构 |
| --- | ---: | --- |
| all | 183,789 | 全部关系，转为无向、删除自环、按词义对去重 |
| tax | 97,666 | 仅取 @、@i 两类指针，再做相同的无向投影 |
| raw | 377,592 | 原始有向多重图，保留指针类型、重复边和 19 条自环 |

GraphML 适合带节点属性一起导入图工具，授权说明保存在图属性 `license`。CSV 是带 BOM 的 UTF-8 文本。例如 `tax.csv` 同时生成 `tax.nodes.csv` 和 `tax.LICENSE.txt`。导入表格软件时，将指针和词形列指定为文本。如果只读边表，将遗漏孤立节点。请保留授权说明。

- 节点的 `id` 是本版内置词义表中从 0 开始的原始索引，跨版本对齐请另核对 `synset`。词性 `pos` 保留 n、v、a、s、r，s 表示卫星形容词。`label` 为首个英文词元。
- 边用 `source`、`target` 关联节点。无向图的小编号在前，仅用于排序。CSV 同时提供两端的词义名与词性。
- raw 的 `symbol` 是原始 WordNet 指针符号。两端的 `*_lemma_index` 保留程序内从 0 开始的词元下标，−1 表示词义级关系。对应的 `*_lemma` 为程序中的词元文本，无对应词元时留空。
