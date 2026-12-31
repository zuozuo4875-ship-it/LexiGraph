# LexiGraph 3.0 · WordNet 语义网络实践平台

同一个 `bank`，为什么在河边是一处地形，在支票旁边却成了金融机构？从这个例子出发，可以查看词义证据、沿图谱寻找关联、组织全班独立评分，再把人和算法的结果放在同一批词对上比较。

![工作台实拍](docs/home.png)

## 拉取后第一次运行

安装 **Python 3.10 或更高版本**。根目录已包含词库、页面、题库和纯 Python 的 Waitress 运行包。常规启动无需 pip、Node.js、云端密钥或外部下载。

| 用途 | Windows | 终端命令 |
| --- | --- | --- |
| 本机演示完整系统 | 双击 `启动.cmd` | `python run.py --open` |
| 同一可信局域网内组织盲评 | 双击 `启动课堂.cmd` | `python run.py --lan --open` |
| 只使用原有图谱与相似度实验 | 双击 `LexiGraph-Research.html` | 用新版浏览器打开该文件 |

首次拉取前请确认已获得 [Gitee 私有仓库](https://gitee.com/minizuo/lexigraph) 的读取权限。以下命令会检出当前的 `main`，原始工程版可通过 `v3.0.0` 标签查阅。

```bash
git clone -b main https://gitee.com/minizuo/lexigraph.git LexiGraph
cd LexiGraph
python run.py --open
```

Windows 上如果终端找不到 `python`，可在克隆目录双击 `启动.cmd`。启动器会检查 Python 版本，依次尝试 `py -3`、PATH 和常见安装目录。需要更换端口或关闭自动打开浏览器时，在 PowerShell 中运行 `.\启动.cmd --port 8877 --no-open`。

在 macOS 或 Linux 上，若系统将解释器命名为 `python3`，将上述命令中的 `python` 换成 `python3`。控制台显示就绪后访问 [工作台](http://127.0.0.1:8765/)。退出用 Ctrl+C。端口被占用时可以运行 `python run.py --port 8877 --open`。

**建议先看 [三分钟演示](docs/demo.md)**，或阅读 [部署与演示 PDF](docs/部署与演示.pdf)。收到压缩包后要推送到自己的 Gitee 仓库，见 [发布步骤](docs/gitee.md)。

## 可以做哪些实验

| 入口 | 操作 | 可复核的结果 |
|---|---|---|
| 语境消歧 | 改变一句话中的关键词，观察首义与扩展 Lesk | 每个重合词、证据出处、权重、IDF、并列与弃答 |
| 语义扩散 | 选择具体词义，改变关系范围、深度、重启概率 | 有向邻域、前 50 项、逐轮残差、最短路与截断标记 |
| 盲评课堂 | 用相同题目、不同顺序收集匿名昵称评分 | 均分、分歧、一致性、五种算法对照和可导入 CSV |
| 寻路挑战 | 沿真实 WordNet 指针找到目标词义 | 24 关、三档难度、回退、提示与最短路径复盘 |
| 图谱实验室 | 切换 2D/3D，比较双词、全库近邻、批量评测、SpMM | 词义路径、信息量、同样本对照、计时和误差 |
| API 调试台 | 选择请求并修改 JSON | 实际响应与可下载结果，接口契约见 `/openapi.json` |

![课堂端，使用程序生成的模拟答卷](docs/classroom.png)

## 课堂与部署

教师运行一次共享服务。学生打开同一个可访问地址，输入邀请码和昵称。初次创建课堂需使用服务器控制台的临时创建密钥，或由管理者预置 `LEXIGRAPH_TEACHER_KEY`。教师与学生在不同设备或独立浏览器配置中操作。**分享学生链接即可，切勿发送教师密钥或恢复凭证**。邀请码只负责加入，重启后可用原浏览器或已下载的个人恢复凭证继续。

- `127.0.0.1` 仅本机可用。多网卡时在控制台选择教室网络对应的 IP。访客 Wi-Fi 的设备隔离可能阻止同学连接。HTTP 课堂模式用于可信网络，跨互联网请使用 HTTPS 反向代理并设置 `LEXIGRAPH_PUBLIC_ORIGIN`。
- SQLite 默认保存在 `runtime/classroom.sqlite3`。教师收卷后仍可重开，公布后本轮永久锁定。请在课后妥善保留或清理评分数据。数据库、备份和教师凭证不属于 Git 提交内容。
- Gitee 托管源码。多人实验还需要运行 Python 服务，静态页面只覆盖独立版。容器部署默认仅向宿主机回环地址发布 8765 端口。首次构建需要获取基础镜像。

```bash
# Linux / macOS，密钥只放在自己的终端环境中
export LEXIGRAPH_TEACHER_KEY="$(python3 -c 'import secrets;print(secrets.token_urlsafe(24))')"
docker compose up --build -d
docker compose ps
```

需查看创建密钥时仅在私人终端读取该环境变量。若使用反向代理，在启动前设置 `LEXIGRAPH_PUBLIC_ORIGIN=https://你的域名`，在域名根路径部署，代理层限制访问并启用 TLS。容器将 SQLite 持久化至命名卷 `classroom`。普通停止用 `docker compose down`，保留该卷。详见 [部署与操作](docs/demo.md)。

## 自动复核

```bash
python -B scripts/check.py
python -B scripts/check.py --full
python -B tests/browser.py
```

默认检查需要 Python 和 Git，运行单元测试、真实 HTTP 服务重启测试、离线 HTML 字节对照和 24 关题库验证。`--full` 另需 Node.js 18+，包含独立数值检查。浏览器测试需要 Python Playwright 和 Chromium。`scripts/check.py` 可直接作为流水线的命令行步骤，失败返回非零退出码。详细环境和结果见 [验收记录](docs/verification.md)。

## 设计、数据和许可

- [体系结构](docs/architecture.md) · [HTTP API](docs/api.md) · [语境消歧](docs/context.md) · [个性化 PageRank](docs/diffusion.md)
- [课堂统计](docs/classroom.md) · [数据库备份和恢复](docs/storage.md) · [完整图导出](source/csr/EXPORT.md) · [单文件图谱说明](docs/LexiGraph-科研版使用说明.pdf)
- 词库含 117,659 个词义，中文标签覆盖部分词义。WordNet 3.0、Chinese Open WordNet、SimLex-999 的来源与处理方式见 [数据说明](source/r2/SOURCES.txt)、[英文授权](source/wn/LICENSE.txt)、[中文授权](source/zh/LICENSE.txt)。随附运行包的许可见 [Waitress](vendor/WAITRESS-LICENSE.txt)。
- SimLex-999 引用 Hill, Reichart & Korhonen (2015), [SimLex-999: Evaluating Semantic Models with (Genuine) Similarity Estimation](https://doi.org/10.1162/COLI_a_00237)。36 句自编例集用于演示和回归测试，不能单独作为外部泛化证据。示范截图中的课堂数据均由测试程序生成。
