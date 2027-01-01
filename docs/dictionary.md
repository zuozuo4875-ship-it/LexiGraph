# 图谱词典

打开[森林图谱](https://zuozuo4875-ship-it.github.io/LexiGraph/atlas.html?sense=forest.n.01)，或直接用新版浏览器打开仓库根目录的 `LexiGraph-Research.html`。独立文件已包含两份词库，查词和绘图不依赖在线翻译。

## 试一次查词

1. 按 `/`，输入 `bank`。每个候选都有词性、中文短译、中文释义和英文原文。选“河岸”看独木舟的例句，再切到“银行”看支票的例句。用词义序号打开全部 18 个义项，按名词或动词筛选。
2. 输入 `银行`、`河岸`、`计算机` 或 `bank.n.01` 直接查词。中文短语也可查释义中的片段，例如“吸收存款”。片段建议仅在双语模式下、中文词条命中较少时补充，需要点选确认。
3. 输入 `ran`、`mice` 或 `children` 查原形。词形表优先，按词缀猜测的结果会标注“可能的原形”。英文单词优先显示拼写大小写一致和常见词性的结果，例如 `be` 和 `Be`。顶部查词排序不会改变词义编号或实验首义。
4. 选择节点查看词义卡片。点同义词可以换词元，点其他译名可以反查。右上角星标按词义收藏，只保存在当前浏览器。音标按拼写匹配，某些词有多种读音。只有浏览器报告可用的本地英语语音时才显示朗读按钮。
5. 点击图例中的“分层词表”，搜“橡树”定位已展开的节点。顶部搜索用于更换中心，分层词表保留当前路径。参见[关系、交叉边与图谱导出](atlas.md)。

## 覆盖与边界

| 数据 | 3.6.0 内置内容 |
|---|---|
| 词义 | 117,659 个 WordNet 3.0 义项均有中文短译和中文释义 |
| 中文释义来源 | 项目编写或校订 2,581 条，中文开放词网 5,495 条，机器翻译参考 109,583 条 |
| 例句 | WordNet 原有的 48,247 条例句逐条配译，含 592 条项目校订译例。没有原例的词义不生成例句 |
| 音标 | 75,214 个英文拼写有音标，采用 ECDICT 记法并统一部分符号 |

标签对齐与句子翻译是两件事。标签优先采用项目逐义校订和 Chinese Open Wordnet 中能按 WordNet 偏移量与词性对应的词条，其他词义尝试用词性、同义词和释义匹配 ECDICT 译名，最后使用机器译词或简短释义。详情卡片的来源标签指向中文释义；例句另标译文来源。

机译和自动匹配可能误判专名、冷门术语、习语或上下文。研究引用请核对原始英文释义、例句及词义编号。WordNet 3.0 没有的词义无法在图谱中查到，例如部分较新的技术用法。这个版本不收录完整的汉语单语词典。中文查词与图谱使用独立展示数据，不参与候选分数、相似度、消歧或跨库报告的计算。

## 本地校订

1. 在 `source/zh/` 已有的词义 TSV 中按编号修改对应行。新增校订可放入 `additional.tsv`，格式为“词义编号、中文短译、中文释义”，三列之间用制表符，多个译名用 `|` 分隔，首个译名展示在节点上。不要重复编号。
2. 例句修订放在 `examples.tsv`，列为词义编号、从 0 开始的原例序号、译文。删除校订会丢失旧数据来源，需要重新执行上游构建。
3. 在仓库根目录执行以下命令。核对无误后将组装的文件替换到仓库根目录，并检查词典。

```bash
python source/zh/pack.py --apply-edits
python source/assemble.py --from-html
python -c "from shutil import copyfile; copyfile('source/LexiGraph-Research.html','LexiGraph-Research.html')"
python -B -m unittest tests.test_dictionary
python -B tests/dictionary_browser.py
python -B tests/atlas_expansion.py
```

最后两项需要 Playwright 和 Chromium，可用环境变量 `BROWSER` 指定 Chrome 可执行文件。如果修改首页示例中的译名，也要同步 `web/sense-map.js` 的精简预览。

## 从原始资源生成

常规启动、构建网站和本地校订都不需要模型。重新生成时准备 NLTK 的 [WordNet 3.0](https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip)、[COW 1.1](https://github.com/bond-lab/cow/releases/tag/v1.1) 的 `cow-1.1.tar.xz`、[ECDICT 固定版本](https://github.com/skywind3000/ECDICT/tree/39cfb9672c0906b63569e0453c2e6abfb9ab182a) 的 `ecdict.csv`。三个输入的 SHA-256 均由 `pack.py` 核验。模型目录使用 [Sams200 转换的 OPUS-MT](https://huggingface.co/Sams200/opus-mt-en-zh/tree/b86e9540537d109f999f23f0f6de71b99bd9ad0a)，权重 SHA-256 为 `0b0e8c79c0b88caa9187220f5abbb01ca79b989347d53e047862a185e53272ff`。

本次生成环境为 Python 3.12、CTranslate2 4.9.5、SentencePiece 0.2.3 与 CUDA。输出草稿按原文索引，可中断续跑。用相同输入和各自独立的空输出文件执行下列命令。可在翻译命令中追加 `--device cpu`，不同推理后端的译文可能不同。

```bash
python source/zh/translate.py qa/zh-model qa/draft.jsonl
python source/zh/translate.py qa/zh-model qa/redraft.jsonl --refine qa/draft.jsonl --batch 128 --beam 5
python source/zh/translate.py qa/zh-model qa/context-labels.jsonl --context
python source/zh/pack.py --wordnet qa/wordnet.zip --cow qa/cow-1.1.tar.xz --ecdict qa/ecdict.csv --context qa/context-labels.jsonl qa/draft.jsonl qa/redraft.jsonl
```

再按上节组装、核对。正式分发采用仓库中的 `source/zh/dictionary.gz`。请随数据保留[中文词典来源及许可](../source/zh/NOTICES.txt)、[原中文标签许可](../source/zh/LICENSE.txt)和 [WordNet 许可](../source/wn/LICENSE.txt)。
