# Pages 的词库下载与校验

首页 HTML 内置健康信息和两条 bank 示例的完整 Python 计算结果。目标词、词性、原句三项完全相同才复用，深拷贝后展示。换词、改写和新输入会在 Worker 中计算。首页预加载少量核心模块，跨库、记录、语料和指引模块按路由加载。运行跨库分析会按需读取 `report.bin`，无需下载 WordNet。在浏览器没有报告省流、移动网络或慢速连接时，编辑英文句子、目标词或输入检索词会提前启动同一个 Worker。仅浏览首页或固定的 bank 示例无需下载词库。其他分析与 Atlas 按需读取 `wordnet.bin`。下载、校验和解析进度显示在工作区状态栏或 Atlas 加载区。

查词和打开图谱还会下载约 5.2 MB 的 `assets/dictionary.bin`，其中有中文释义、例句译文、音标和词形索引。它与约 8 MB 的 WordNet 研究词库独立校验。更新中文释义后，仍可复用未变更的研究词库。详见[图谱词典](dictionary.md)。

## 如何复用数据

- 构建脚本从独立版 HTML 中解出原有 gzip 字节，仅在 Pages 生成的 `atlas.html` 中移除内嵌数据。独立版仍可单文件运行。
- Atlas 和计算 Worker 使用相同的 `assets/wordnet.bin?sha256=…`。查询参数取自压缩包的 SHA-256，报告独立计算。仅更新报告时，可沿用现有词库缓存。
- 浏览器按站点资源目录隔离 Cache Storage。写入前和读取后都核对字节数与 SHA-256。支持 Web Locks 的浏览器还会协调同时发起的请求。成功写入新版本后，清理同一路径的旧版本。
- 这套缓存只保存压缩资源，不保存用户输入。若浏览器禁用持久缓存或空间不足，仍可在线使用，重访时可能再次下载。各页面仍须单独解压和建索引，缓存无法保证全站离线运行。

若校验失败，浏览器会丢弃损坏的缓存。网络读取失败或收到错误内容时会绕过 HTTP 缓存重试一次。若仍失败，请检查连接后重新运行分析，或在 Atlas 点击“重新加载词库”。请通过 HTTPS 或本机回环地址访问 Pages 构建，浏览器需要支持 Web Crypto 与 gzip 解压流。

## 复核方法

在仓库根目录使用已安装 Playwright 和 Chromium 的环境运行。也可将 `BROWSER` 环境变量设为本机 Chrome 可执行文件路径。

```sh
python -B scripts/build_pages.py --out artifacts/site
python -B tests/cache_browser.py artifacts/site
python -B tests/pages_browser.py artifacts/site
```

专项测试禁用普通 HTTP 缓存，分别检查首页零次词库请求、跨库只取报告、Worker 与 Atlas 共用一次词库下载、刷新复用，以及本地缓存和网络响应损坏时的恢复流程。

当前构建的词库包为 8,096,411 字节，Pages 版 Atlas HTML 为 198,748 字节，原独立文件为 10,994,043 字节。文件大小来自构建输出。实际传输量还取决于服务器压缩和浏览器缓存，可在浏览器开发者工具的网络面板中筛选 `wordnet.bin` 和 `report.bin` 复查。
