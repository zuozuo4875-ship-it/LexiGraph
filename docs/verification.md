# 3.0.0 验收记录

验收使用 Linux、Python 3.12.16、Git 2.56.1、Node.js 24.24.0 和 Chromium 133。测试运行在临时数据库上。复核时请保持 Python 默认断言开启。

| 检查 | 范围和结果 | 复核方法 |
|---|---|---|
| 自动化测试 | 63 项通过，涉及 API、课堂并发、备份、消歧、扩散、仓库发布 | `python -B -m unittest discover -s tests -v` |
| HTTP 冒烟 | 四段检查通过，启动两次服务，核对身份、评分、收卷、重启后恢复和公布 | `python -B scripts/smoke.py` |
| 语境消歧 | 18 个目标词、36 个自编句子。首义命中 16 句，扩展 Lesk 命中 34 句，误判和弃答各 1 句 | `python -B -m unittest tests.test_context -v` |
| 语义扩散 | 小图有理数解、真实图几何级数加权游走、质量守恒、孤点、重边、截断与停止条件 | `python -B -m unittest tests.test_diffusion -v` |
| 题库 | 每个选项来自 WordNet 有向指针，24 关含 3 档难度，比较前向、反向 BFS 最短路 | `python -B scripts/check.py` |
| 静态图谱 | 从源码与内嵌词库离线组装后与发行 HTML 逐字节一致 | `python -B scripts/check.py` |
| 独立数值复核 | 95,882 个分类层级节点、1,629 个词义对、两套 IC 和 999 行评分对照，四组交集 703 对；独立核对两种全图投影和稀疏乘法 | `python -B scripts/check.py --full` |
| 发布辅助 | 严格限制空 Gitee 仓库地址，使用本地 bare 仓库模拟两种交付形式，未连接真实远端 | `python -B -m unittest tests.test_publish -v` |

## 浏览器验收

已通过独立教师、三名学生、另一教师恢复窗口的测试。三人各提交五题，共 15 个评分。验证收卷锁定、公布后均分、CSV 下载、凭证恢复及将 5 行均分导入原图谱评测。另测语境切换、误判筛选、扩散选义、寻路提示、API 调试台、词义深链接。390、1024、1920 像素宽度下检查页面无整体横向溢出。图表可在内部滚动。

复现完整用户操作可在已安装 Playwright 的 Python 环境运行 `python -B tests/browser.py`。如使用独立 Chromium，设置环境变量 `BROWSER` 指向可执行文件。无此测试环境也能启动应用和执行标准库测试。直接从仓库运行浏览器测试不会覆盖文档插图，传入 `--screens` 才会更新项目截图。

## 适用范围

- 教室内不同实体设备连接、Windows 双击脚本、真实 Gitee 远端和公网 HTTPS 发布未在本次环境实测。
- 已解析 Compose 配置，并按 Dockerfile 的文件清单复制最小目录，在该目录启动服务且健康检查通过。未在 Docker 引擎中执行镜像构建或启动。
- 示例课堂为模拟数据，不能作为真实学生研究结果。图计算示例耗时取决于设备负载。原 `examples/验收记录.txt` 属于图谱实验室 2.0 数值与界面，3.0 的验证以此文档为准。
