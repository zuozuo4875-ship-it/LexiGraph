# LexiGraph HTTP 接口

使用随包的 Python 服务即可访问这些接口。在项目根目录运行 `python run.py`，默认地址为 `http://127.0.0.1:8765`。单独打开离线 HTML 不会启动接口。若用 `--port` 更换端口，请同步修改下面的地址。

## 先检查服务

以下命令适用于 Bash、zsh 等终端，Windows 也可使用下文的 Python 示例。GET 请求不需要请求体。POST 使用 UTF-8 编码的 JSON 对象，Content-Type 必须为 application/json，可以附加字符集。响应同样使用 UTF-8。API 请求体最大 128 KiB，即 131,072 字节。

```bash
curl -sS http://127.0.0.1:8765/api/v1/health
curl -sS http://127.0.0.1:8765/api/v1/catalog
curl -sS http://127.0.0.1:8765/openapi.json
```

健康检查返回 status、version、wordnet、senses、words、pointers、pairs、protected 和 source_sha256。随包词库包含 117,659 个词义、147,306 个小写检索词条、377,592 条原始有向指针及 999 条 SimLex 词对。protected 表示创建课堂是否需要密钥。catalog 列出方法、作用和请求样例。OpenAPI 3.1 文件位于根路径。

## 查词与分析

下表中路径均相对于 `/api/v1/`。词性 pos 可省略，或用 n、v、a、r 表示名词、动词、形容词、副词。形容词包含卫星形容词。

| 方法和路径 | 主要输入 | 主要输出 |
| --- | --- | --- |
| GET health | 无 | 服务与词库版本、计数、创建课堂的保护状态 |
| GET catalog | 无 | 接口目录与请求示例 |
| POST senses | word，选填 pos | items 包含词义编号、词性、同义词、释义、例句、中文参考词及原始指针数 |
| POST pair | a、b，选填 pos、ic、policy | 两个选定词义，五项相似度、层级路径、深度、信息量和 reason |
| POST diffusion | word，选填 family、depth、restart、limit | 有界子图、种子分数、收敛记录、最多 50 个邻居的得分与路径 |
| POST context | target、text，选填 pos | prediction、baseline、abstain、候选列表 results 及逐词证据 |
| GET benchmark | 无 | 36 条自编教学例句的实测计数、覆盖率及逐行判定 |

```bash
curl -sS -H 'Content-Type: application/json' -d '{"word":"bank","pos":"n"}' http://127.0.0.1:8765/api/v1/senses
curl -sS -H 'Content-Type: application/json' -d '{"a":"dog.n.01","b":"cat.n.01"}' http://127.0.0.1:8765/api/v1/pair
curl -sS -H 'Content-Type: application/json' -d '{"target":"bank","text":"Our bank accepts cash deposits.","pos":"n"}' http://127.0.0.1:8765/api/v1/context
curl -sS -H 'Content-Type: application/json' -d '{"word":"forest.n.01","depth":2,"restart":0.25}' http://127.0.0.1:8765/api/v1/diffusion
```

- senses 支持英文词、中文参考词或词义编号。未找到时 items 为空。建议将返回的具体编号传给后续接口，避免按首义选错。
- pair 的 ic 取 intrinsic（默认）或 tagged，policy 取 first（默认）或 max。max 选出 Lin 最高的单一词义组合，全部指标共用这对词义。dog.n.01 和 cat.n.01 的 distance 应为 4，path 为 0.2。跨词性、未收录、无公共上位概念等情况可能返回 HTTP 200 与非空 reason。读取指标前请检查 reason。
- diffusion 支持 taxonomy、structure、all 三种关系范围。层数为 1 至 4 的整数，重启概率为 0.05 至 0.90，节点上限为 2 至 2500 的整数。默认使用 all、2、0.25、750。详见 [扩散说明](diffusion.md)。
- context 接口限制目标词不超过 80 字符、语境不超过 1800 字符。没有证据时 prediction 为空，abstain 为真。最高正分并列时仍会选出一个词义，tied 给出并列项。benchmark 用于检查此模块行为，不代表外部测试集表现。详见 [语境消歧](context.md)。

## 课堂接口

创建密钥、邀请码、教师凭证和学生凭证作用不同。仅当服务器启用了创建保护时，创建者需要在 JSON 中提交 key。创建成功后，教师保管 teacher_token，只将 code 告诉学生。每人用 code 和自己的昵称换取 student_token。后续按角色把相应凭证放入请求体的 token 字段。不要将密钥或凭证写入 URL、公开日志或截图。

| POST 路径 | 必填与可选输入 | 结果 |
| --- | --- | --- |
| class/create | title，按需提供 key，选填 size、seed、pos，或用 pairs 指定题目 | code、teacher_token |
| class/join | code、alias | student_token |
| class/student | 学生 token | 自己的 items、done、size 和课堂状态 |
| class/rate | 学生 token、idx、score | 更新后的个人视图，重复提交同一题会修订原分数 |
| class/teacher | 教师 token | participants、题目统计、summary、models |
| class/change | 教师 token、state | 更新后的教师视图 |
| class/export | 教师 token | 教师视图和逐人逐题的 ratings，返回 JSON |

题目可从内置词对中抽取，size 为 1 至 100 且不超过该词性可用数量，seed 为 0 至 4294967295 的整数。SimLex-999 不含副词。自定义 pairs 包含 1 至 100 行，每行是 **词一、词二、词性、参考分** 四项组成的数组，参考分可为 null。分数取 0 到 10 的有限数值，0 代表有效评分。索引 idx 从 0 起，学生视图的排列顺序因人而异，提交时必须用题目自带的 idx。

open 接受加入和评分。closed 暂停两者，公布前仍可改回 open。released 公布参考分、每题均分和人数，并锁定该轮。教师导出包含昵称和个人评分，请按需要做匿名处理。详情见 [课堂操作](classroom.md)。

### 用 Python 复核一次完整课堂流程

以下脚本会在当前服务中创建一个真实的演示课堂，并以两个示例昵称完成评分和公布。建议先用独立的测试数据库启动服务，例如 `python run.py --db runtime/api-demo.sqlite3`。示例使用本机地址，仅依赖标准库。若健康检查指示需要密钥，脚本会在终端安全提示输入。

```python
import getpass
import json
import urllib.request

base = "http://127.0.0.1:8765/api/v1/"

def api(route, body=None):
    binary = None if body is None else json.dumps(body).encode("utf8")
    req = urllib.request.Request(
        base + route, data=binary, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=15) as stream:
        return json.load(stream)

request = {
    "title": "两人演示",
    "pairs": [
        ["dog", "cat", "n", 7],
        ["dog", "car", "n", 1],
        ["car", "automobile", "n", 9.5],
    ],
}
if api("health")["protected"]:
    request["key"] = getpass.getpass("教师创建密钥 ")
room = api("class/create", request)
teacher = {"token": room["teacher_token"]}
students = []
for alias, scores in [("甲", [7, 1, 10]), ("乙", [9, 3, 9])]:
    joined = api("class/join", {"code": room["code"], "alias": alias})
    auth = {"token": joined["student_token"]}
    students.append(auth)
    for item in api("class/student", auth)["items"]:
        assert "gold" not in item
        idx = item["idx"]
        api("class/rate", {**auth, "idx": idx, "score": scores[idx]})

api("class/change", {**teacher, "state": "closed"})
report = api("class/teacher", teacher)
assert report["summary"]["submitted"] == 6
assert report["summary"]["complete"] == 2
print(report["summary"], report["models"])
api("class/change", {**teacher, "state": "released"})
assert all("gold" in item for item in api("class/student", students[0])["items"])
export = api("class/export", teacher)
print("评分记录数", len(export["ratings"]))
```

示例中的三题均分按 idx 排列为 8、2、9.5。summary.rho 比较学生均分和参考分的秩，两列排序相同，结果为 1。models.rho 分别比较学生均分与五种模型的分数，使用首义和结构信息量。模型与参考分可用样本数由 models.n、summary.rho_n 分别报告。若某题没有参考分，但有学生评分和模型结果，仍可参与模型对照。若任一列恒定或共同有效样本少于两条，相关系数为 null。未提交的个人得分在导出表中为 null。

## 访问范围与错误处理

本机模式只接受 Host 为 127.0.0.1 或 localhost 的请求。浏览器发送 Origin 时，POST 的协议、主机和端口须与服务来源匹配。反向代理部署可通过环境变量 LEXIGRAPH_PUBLIC_ORIGIN 明确配置对外来源，例如 `https://class.example.edu`，不包含路径。该配置仅在非本机模式生效。命令行客户端通常不发送 Origin，仍须提交受保护操作所需的密钥或凭证。没有 TLS 的本地 HTTP 仅适合受控环境。

| 状态码 | 含义与处理 |
| --- | --- |
| 400 | 输入类型、范围、编码、课堂状态或角色凭证不正确。检查 error 字段。 |
| 403 | 主机或请求来源不允许，或创建密钥不正确。 |
| 404 / 405 | 路径未登记或请求方法不支持。 |
| 413 / 415 | 请求体为空、过大，或媒体类型不正确。 |
| 429 | 当前客户端在该接口的请求过于频繁，请稍后再试。 |
| 500 | 服务内部错误，检查本机日志，不要在公开渠道粘贴敏感数据。 |

## 自动复核

在项目根目录执行 `python -B -m unittest tests.test_api -v`。测试直接调用 WSGI 应用，使用实际的离线词库和临时 SQLite 文件，不监听端口，也不会写入已有课堂。13 项测试覆盖路由、同源策略、媒体类型、请求体大小、数值类型、查询、语境、扩散、角色及班级隔离、两人评分、公布、导出和独立秩相关复核。
