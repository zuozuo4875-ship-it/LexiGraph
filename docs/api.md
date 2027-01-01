# 用 HTTP 接口复核 LexiGraph 实验

在仓库根目录运行 `python run.py`。保持服务窗口打开，另开终端或 Python 解释器调用接口。默认地址为 `http://127.0.0.1:8765`，使用 `--port` 时请同步修改。单独打开离线 HTML 只能使用图谱工具。

## 查版本，确定本次输入

```bash
curl -sS http://127.0.0.1:8765/api/v1/health
curl -sS http://127.0.0.1:8765/api/v1/catalog
curl -sS http://127.0.0.1:8765/openapi.json
```

`health` 返回 `status`、`version`、`wordnet`、`senses`、`words`、`pointers`、`pairs`、`source_sha256` 和 `lexicon_sha256`。3.6.0 的内嵌词库含 117,659 个词义、147,306 个小写检索词条、377,592 条原始有向指针和 999 条 SimLex 词对。`source_sha256` 覆盖完整的 `LexiGraph-Research.html`。`lexicon_sha256` 单独标识研究用 WordNet 数据。中文词典用于展示与检索，跨库实验另有语料和算法摘要。

下表的路径均相对于 `/api/v1/`。GET 无需请求体。POST 使用 UTF-8 编码的 JSON 对象，指定 `Content-Type: application/json`，可附加字符集。请求体上限为 128 KiB，跨库报告的响应可以更大。`pos` 可省略，或用 `n`、`v`、`a`、`r` 限定名词、动词、形容词、副词。卫星形容词归入 `a`。

| 方法与路径 | 输入 | 可以核对的结果 |
| --- | --- | --- |
| GET health | 无 | 服务版本、词库版本、计数和文件摘要 |
| GET catalog | 无 | 接口名对应的方法、说明和示例。OpenAPI 3.1 文件位于根路径 `/openapi.json` |
| GET cross | 无 | 自编样例和四个外部集的七法结果、逐例证据与配对区间 |
| GET benchmark | 无 | 36 句自编样例中首义与扩展 Lesk 的逐句判定 |
| POST context | target、text，可选 pos | prediction、baseline、abstain、候选 results 和逐词证据 |
| POST senses | word，可选 pos | items 中的词义编号、词性、同义词、释义、例句、中文参考词和原始指针数 |
| POST pair | a、b，可选 pos、ic、policy | 词义对、五项相似度、层级路径、深度、信息量和 reason |
| POST diffusion | word，可选 family、depth、restart、limit | 局部图统计、起点分数、收敛记录、最多 50 个邻居的得分与路径 |

## 用 Python 检验一个跨库假设

假设扩展 Lesk 在每个外部集上的总体命中率都高于首义。先按数据集计算 B 比 A 多命中多少个目标实例，再用计数核验报告里的百分点差值。只要某一库差值不为正，这条假设就不成立。

`GET /api/v1/cross` 只读。进程首次请求时计算完整报告，后续请求复用该进程的结果。运行中更换语料或代码后需要重启。接口始终按默认方案评测，网页上的词性与样本筛选在浏览器内完成。首次请求请为计算和下载预留时间。

以下代码仅使用标准库。若已有 `cross-report.json`，请先换一个新文件名。

```python
import json
from pathlib import Path
from urllib.request import Request, urlopen

base = "http://127.0.0.1:8765/api/v1/"

def api(route, body=None):
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = Request(base + route, data=data, headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=180) as stream:
        return json.load(stream)

report = api("cross")
assert report["format"] == "lexigraph-cross-v1"
assert report["source_sha256"] == api("health")["source_sha256"]
for dataset in report["datasets"]:
    if dataset["id"] == "demo":
        continue
    rows = dataset["rows"]
    delta = sum(row["results"]["extended"]["correct"] -
                row["results"]["first"]["correct"] for row in rows)
    contrast = next(c for c in dataset["contrasts"]
                    if c["a"] == "first" and c["b"] == "extended")
    assert delta == contrast["gain"] - contrast["loss"]
    pp = 100 * delta / len(rows)
    assert abs(pp - contrast["difference_pp"]) < 1e-10
    print(dataset["name"], len(rows), f"{pp:+.2f} 个百分点", contrast["interval95_pp"])

with Path("cross-report.json").open("x", encoding="utf-8") as out:
    json.dump(report, out, ensure_ascii=False, allow_nan=False)
```

在项目根目录运行 `python -B scripts/cross.py --verify cross-report.json`，从原始输入重新计算。网页导出的同格式完整 JSON 另附运行前假设。筛选后的 CSV 适合定位反例，复算请使用完整 JSON。

### 报告中各层数据的含义

| 路径 | 读法 |
| --- | --- |
| `transformer` | [MiniLM](transformer.md) 修订、推理协议、输入与得分摘要。逐例结果的 `runner_up` 为次选，`margin` 为前两名余弦差 |
| `inference.tests` | [四库共 24 项](inference.md)配对双侧检验的分组数、增益、损失、效应及 Holm 校正 p 值 |
| `protocol`、`methods` | 记录样本范围、词性、抽样单位、种子、轮数、配对和方法名 |
| `cases_sha256`、`external_sha256`、`engine_sha256` | 分别标识规范化后的整批输入、外部 JSONL 原文件和五个算法和统计文件的组合 |
| `datasets[].id`、`train` | 当前评测集及跨库词频方法使用的训练集。自编样例单列，训练始终只用其他外部库 |
| `datasets[].stats` | `total` 计目标实例，`sentences` 计规范化句子，`targets` 计目标词元，`multi_gold` 计多参考实例 |
| `stats.methods[方法名]` | 命中数 `correct`、已作答数 `covered`、并列数 `tied` 和三项比例。总体命中率与覆盖率以全部实例为分母，已答命中率只计算已作答实例。分母为零时对应值为 null |
| `datasets[].rows[]` | 实例 `id`、词元 `target`、词性 `pos`、所在句 `text`、参考词义数组 `gold` 和七法 `results`。外部集另保留原词义键 `sense_keys`，`token_index` 从 0 开始，按空格切分定位原词形 `surface` |
| `rows[].results[方法名]` | `prediction` 命中任一参考义即 `correct=true`。弃答时预测为 null。`score` 的尺度随方法改变，另有 `overlap`、`tied`。跨库词频中的 `support` 为其他外部库同词元同词性的标注实例数 |
| `datasets[].contrasts[]` | `gain` 仅 B 命中，`loss` 仅 A 命中。`difference_pp` 和 `interval95_pp` 单位均为百分点，方向为 B 减 A。默认固定预测，按目标词做 2,000 轮配对重采样，种子 42 |

七种方法、数据来源、训练隔离和区间限制见[跨数据集验证](cross.md)。报告包含按 [CC BY-NC 4.0](../examples/ALLamended-LICENSE.txt) 授权的语料，非商业分享时保留 `attribution` 和变更说明。

## 从单句证据回到图谱

可接着运行上文的 `api` 函数。先固定词性，再把预测的具体词义编号交给图谱工具。

```python
result = api("context", {"target": "bank", "text": "Our bank accepts cash deposits.", "pos": "n"})
print(result["baseline"], result["prediction"], result["tied"])
if not result["abstain"]:
    print(result["results"][0]["evidence"])
    print(api("senses", {"word": result["prediction"]})["items"][0]["gloss"])

pair = api("pair", {"a": "dog.n.01", "b": "cat.n.01"})
print(pair["distance"], pair["path"])
walk = api("diffusion", {"word": "forest.n.01", "depth": 2, "restart": 0.25})
print(walk["nodes"], walk["edges"], walk["capped"])
```

- `context` 要求目标词不超过 80 个字符，语境不超过 1,800 个字符。正分并列时按词库顺序选义，`tied` 返回并列词义列表。跨库报告已将并列简化成布尔值。详见[语境消歧](context.md)。
- `senses` 支持英文词、中文参考词或词义编号。未命中时 `items` 为空。每条结果的 `headword` 为展示词，`phonetic` 为音标（缺失时为空字符串），`zh`、`gloss_zh`、`source_zh` 分别为中文译名、中文释义及释义来源。`examples_zh` 按原例句顺序排列。部分译名自动匹配，多数释义来自机器翻译。详见[图谱词典](dictionary.md)。
- `pair` 的 `ic` 取 `intrinsic`（默认）或 `tagged`，`policy` 取 `first`（默认）或 `max`。后者选择 Lin 最高的一对词义，全部指标共用。示例距离为 4，Path 为 0.2。跨词性或没有公共上位概念等情况可返回 HTTP 200 和非空 `reason`，请先检查原因再读取分数。
- `diffusion` 的 `family` 取 `taxonomy`、`structure` 或 `all`。层数 1 至 4，重启概率 0.05 至 0.90，节点上限 2 至 2,500。默认依次为 `all`、2、0.25、750。示例为 234 个节点和 488 条边，未截断。详见[扩散说明](diffusion.md)。

## 访问范围与错误处理

本机模式接受主机名为 `127.0.0.1` 或 `localhost` 的请求。`--lan` 监听全部 IPv4 接口，只适合可信网络或受控网关后的服务。浏览器给 POST 请求附带 Origin 时，协议、主机和端口必须与允许的来源一致。反向代理可在非本机模式下设置 `LEXIGRAPH_PUBLIC_ORIGIN`，如 `https://research.example.org`，省略路径。跨设备提交自己的语境前请确认服务地址和数据使用范围。

| 状态码 | 处理 |
| --- | --- |
| 400 | 检查 `error`、输入类型、数值范围和 UTF-8 编码 |
| 403 | 检查 Host 和 Origin |
| 404 / 405 | 核对路径和请求方法 |
| 413 / 415 | 确认 JSON 对象非空、字节数未超限且媒体类型正确 |
| 429 | 当前客户端调用该接口过于频繁，请稍后再试 |
| 500 | 检查服务日志，分享日志前移除敏感输入 |

本地接口测试用 `python -B -m unittest tests.test_api -v`，真实 HTTP 测试用 `python -B scripts/smoke.py`。后者依次启动本机与局域网模式，测试请求发往本机回环地址。
