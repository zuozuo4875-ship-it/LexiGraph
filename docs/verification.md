# LexiGraph 3.6.0 验收与复核

本页记录随版本发布的实验约束、复核入口和已实测范围。历史版本可通过 Git 标签查看。请在本机工程根目录运行以下命令。

## 自动化检查

```bash
python -B scripts/check.py --full
python -B tests/browser.py
python -B source/research_check.py
python -B tests/atlas_expansion.py
python -B tests/dictionary_browser.py
```

首条命令需要 Git 与 Node.js 18+，省略 `--full` 可跳过独立数值复核。其余命令需要 Python Playwright 和 Chromium，可指定环境变量 `BROWSER` 指向浏览器可执行文件。只有显式使用 `tests/browser.py --screens` 才会更新文档截图。

| 检查 | Windows 本机实测 |
|---|---|
| Python 回归 | 88 项中通过 87 项。未获得创建符号链接的权限，发布工具相关用例跳过 1 项 |
| HTTP 与系统入口 | 本机和局域网监听模式的 4 组检查通过，测试请求来自本机。旧版多人接口和静态脚本已移除。测试同时核对启动脚本、跨库 API 缓存与方法限制 |
| 词义消歧 | 自编 36 句与外部 4,917 个标注实例按库分别核对，检查多参考义、零分、正分并列、无训练支持回退、词性和投票平局 |
| 留出与复核 | 变更留出标签时，其预测保持不变。拒绝跨库重复句、缺失和重复预测、候选外编号。更改一项预测后复核返回 3 并定位到对应实例 |
| 图谱与数值 | 从内嵌词库离线组装 HTML，与发行文件逐字节相同。24 条路径约束、95,882 个分类层级节点、1,629 个词义对、999 条基准与两种全图投影均完成核验 |
| 浏览器 | Chrome 下验证 8 个实验入口、记录模板、最小改写样本、矩阵、分页、双方法复算、跨库完整 JSON 和按条件筛选的 CSV。另查 390、1024、1920 像素布局 |
| 断网图谱 | 断网运行 3D、两种投影、120 个同样本相关系数、区间、导入导出、记录恢复和深链接。未向外部请求资源 |

[图谱回归](../tests/atlas_expansion.py)在断网状态下扩展森林示例到 96 和 60 个节点，核验词元端点、原始方向、计数、历史与五种导出。另按[静态站验收](pages.md)核对白色界面、手机导航、工作台中两种 `bank` 词义的全部 20 条出边、搜索结果、键盘操作、静态选中光圈和七档屏宽。

[词典回归](../tests/test_dictionary.py)检查中英文义项及例句对齐，并抽查多义词和中文反查。浏览器在 1366 × 768 和 360 × 800 下检查查词、词性、词形、释义、收藏与比较。网页与 Python 接口比对了 4,087 个完整响应。在 3.6.0 上使用 `--compare` 复算 3.5.0 报告，研究词库、输入、算法、模型、预测及统计一致。

## 数字怎样核对

1. `python -B scripts/cross.py` 默认逐库列出七法的命中数和作答数。核对[实测计数](cross.md)，同时确认各库总数为 1,645、1,375、1,152、745。36 句自编结果单列。
2. 选择 Senseval-2、全部实例、全部词性，令 A 为首义，B 为扩展 Lesk。点“仅 B 命中”导出 CSV，除表头应为 136 条。完整 JSON 保留全部实例。
3. `python -B scripts/cross.py --verify cross-report.json` 对照网页报告。若改变 `--unit` 或 `--scope`，重新导出新报告再用相同参数复核。网页和脚本共享计算代码。
4. 根据[语料重建说明](cross.md)下载固定输入后运行 `python -B scripts/build_cross.py 目录路径`。已从原始 XML、金标文件和 WordNet 索引重建，结果与随包 JSONL 逐字节相同。
5. 使用[外部预测示例](../scripts/example_predictor.py)从无标签输入生成四库预测，统一评分再复核。该例只检查接入方式，不能代表前沿系统的水平。

## 3.5 交互与复算回归

静态站构建后，将目录作为参数分别传给 `tests/compare_browser.py`、`tests/import_browser.py`、`tests/replay_browser.py`，覆盖语境改写和证据导出、批量校验与草稿、恢复非默认配对和跨浏览器公开链接。首屏资源请求及损坏缓存的恢复见 `tests/cache_browser.py`。检查用例可在 [Pages 工作流](../.github/workflows/pages.yml) 查看。

在 3.5.0 上复算 3.4.1 的静态站报告，严格模式因版本和字段变化返回 3，分层比较返回 0。将 Senseval-2 首条首义命中标志改为 null 后，分层模式返回 3 并定位到 `senseval2.d000.s000.t000`。复核边界见[复核说明](experiments.md)。

## 范围说明

查看同一提交的 [Docker 运行记录](https://github.com/zuozuo4875-ship-it/LexiGraph/actions/workflows/docker.yml)和 [Pages 发布记录](https://github.com/zuozuo4875-ship-it/LexiGraph/actions/workflows/pages.yml)。另可在本机运行[公网浏览器验收](pages.md)。模型复核独立于网页评分。使用 6 与 4 个 CPU 线程分别重新编码，核对 4,953 个位置的首选和 33,220 项候选分数。详见[复现步骤](transformer.md)。语料评测复用公开标注。对自有算法或新领域的结论需要另行冻结样本与协议。
