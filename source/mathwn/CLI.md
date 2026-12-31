# 不打开浏览器复算相似度

将 `cli.py` 与包含相似度功能的 LexiGraph HTML 放在同一目录。在该目录的终端运行以下命令。脚本只使用 Python 3.9 及以上版本的标准库，无需安装 NLTK、Node.js 或下载词库。使用浏览器时可以忽略本工具。

## 先做一次核对

```bash
python cli.py --pair dog.n.01 cat.n.01
```

在 Windows 上也可以把命令开头的 `python` 换成 `py -3`。如果原目录结构为 `mathwn/cli.py`，可在上层使用 `python mathwn/cli.py`。脚本依次在脚本目录、其上一级和工作目录查找名称含 LexiGraph 的 HTML。若有多个版本，建议在命令后加 `--html "文件的实际路径.html"` 明确指定。

默认参数下，dog.n.01 与 cat.n.01 经 carnivore.n.01 相连，距离为 4。Path 为 0.2，Wu-Palmer 约为 0.857143，LCH 约为 2.079442，Resnik 约为 5.413243，Lin 约为 0.789035。JSON 中的 route 为实际路径，via 为路径转折点，lcs 为最深公共祖先，mica 为公共祖先中信息量最大的一个。这三个词义不一定相同。

## 批量运行

```bash
python cli.py --simlex --out results.csv
python cli.py --simlex --pos n --ic tagged --policy max --out nouns.csv
python cli.py --csv pairs.csv --out custom.csv
python cli.py --pair "domestic dog" cat --pos n --out example.csv
```

`--pair`、`--simlex`、`--csv` 三者选一。单对模式在终端显示 JSON 明细，批量模式显示有效数、缺失原因和相关系数。可选的 `--out` 用 UTF-8 BOM 写出每一行明细，已有同名输出文件会被覆盖。输入、输出文件请分开保存。

自有数据保存为 UTF-8 编码的 CSV。word1 和 word2 必须提供，可以省略 pos 或 score 列。词性支持 n、v、a、r。score 为人工参考分，不参与选义。没有评分的有效词对仍有相似度明细，只有同时有分数和有效结果的行才用于计算相关系数。无效或不支持的词对保留在结果中，reason 标明原因，指标留空。

```csv
word1,word2,pos,score
dog,cat,n,6.0
car,automobile,n,9.5
walk.v.01,stroll.v.01,v,
good,bad,a,
```

以上分数仅用于演示文件格式。导出时，对以公式符号开头的字符串加单引号，避免表格软件把它误作公式。

## 对齐参数

- `--ic intrinsic` 为默认选项，使用同词性下唯一后代的数量并计入自身。换成 `--ic tagged` 使用 WordNet 标注频次，每个词义加 1 平滑。
- `--policy first` 默认取指定词性下的首个词义。若未给出词性，两词分别沿用各自首个词义的词性。词性不一致时不计算。
- `--policy max` 枚举同一词性下的英文候选组合，挑选 Lin 最高的一对，用这一对计算全部指标，并列保留按索引顺序遇到的第一对。显式词义编号固定不变。输入中文参考词时，保留第一个匹配词义。建议复现实验时优先使用英文词义编号。
- `--pos n` 或 `--pos v` 可限定单对查询。批量时按指定词性保留对应样本，CSV 中未填写词性的行使用该参数。形容词和副词没有所需上下位层级。程序不添加虚拟根，也不自动对英文单词做词形还原。
- Path、Wu-Palmer、LCH、Resnik、Lin 字段分别为 path、wup、lch、res、lin。另有按同词性最大深度转换的 lchNorm。Pearson 比较原始分数，Spearman 比较平均秩。少于两对或数值无变化时，相关系数为 null。

## 基准结果

基准数据使用 Hill、Reichart 与 Korhonen 的 [SimLex-999](https://aclanthology.org/J15-4004/)，词库为 Princeton WordNet 3.0，沿用随附 HTML 内的数据版本和授权声明。脚本直接读取 HTML 中 id 为 payload 的 Base64 压缩数据，不执行页面脚本。

| 选义方式 | 信息量 | 有效词对 | Lin 的 Spearman | Lin 的 Pearson |
| --- | --- | ---: | ---: | ---: |
| first | intrinsic | 703 | 0.496630 | 0.514633 |
| first | tagged | 703 | 0.487565 | 0.500731 |
| max | intrinsic | 810 | 0.593233 | 0.600074 |
| max | tagged | 810 | 0.593956 | 0.599440 |

首义模式下，666 对名词均有结果，222 对动词中 37 对有共同祖先，111 对形容词不适用。选最大 Lin 后有效样本也随之变化。比较两种策略时应区分选义变化和样本覆盖变化，不能仅凭两行总体相关系数判断优劣。
