# 直接使用与复现实验

打开[研究工作台](https://zuozuo4875-ship-it.github.io/LexiGraph/)，无需账号或安装。请使用支持 Web Worker、ES 模块和 gzip 解压的新版浏览器。

- 按 `/` 或点击放大镜，检索英文单词、中文词或词义编号。从候选释义打开[图谱实验室](https://zuozuo4875-ship-it.github.io/LexiGraph/atlas.html?sense=forest.n.01)，还可以[扩展邻域并核对交叉边](atlas.md)。
- [语境消歧](https://zuozuo4875-ship-it.github.io/LexiGraph/#wsd)中输入英文原句、目标词和词性。两条首页 bank 原句的证据已随页面提供，初次修改输入或查词会加载约 8 MB 的 WordNet。切换语境后，比较前两名的证据来源，再点词义编号检查邻居。
- 在[自有语料](https://zuozuo4875-ship-it.github.io/LexiGraph/#study/custom)导入样本，比较首义和扩展 Lesk。样本在浏览器线程内计算，无需向服务器提交原句。关闭页面前下载完整 JSON。导出文件可能包含原句和个人笔记。
- 在[跨库验证](https://zuozuo4875-ship-it.github.io/LexiGraph/#cross)记录假设，再检查各库的命中率、覆盖率、配对差异和反例。七种方法的逐例结果在发布时由 Python 生成。浏览器按需读取压缩报告，支持重新筛选和导出。下载的完整 JSON 可以在同版本代码中复核。
- [图谱](https://zuozuo4875-ship-it.github.io/LexiGraph/atlas.html?sense=bank.n.01)与工作台共用按版本校验的词库。首次查词或使用图谱还会加载约 5.2 MB 的[双语词典](dictionary.md)，详见[词库缓存](cache.md)。可沿关系浏览、比较相似度并导出记录。

```bash
python -B scripts/cross.py --verify cross-report.json
```

在验证自己的算法前，先用[跨库协议](cross.md)导出无答案输入，保留完整预测与环境信息。ALLamended 数据仅限非商业使用，导出和分享时保留[署名及许可](../examples/ALLamended-LICENSE.txt)。

## 选择运行方式

网页把查词、消歧、扩散和双词相似度交给浏览器的后台线程。API 调试页模拟同一组参数和响应，固定样本使用预先生成的结果。[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) 只托管静态资源。要发起真实 HTTP 调用、修改算法或重算全部语料，请使用[本机服务](demo.md)或 [Docker](docker.md)。

## 本地重建和验收

在工程根目录用 Python 3.10+ 构建。脚本只输出指定的静态文件，遇到其他文件会停止，请使用专用目录。启动后访问 [本机预览](http://127.0.0.1:8000/)，结束时按 Ctrl+C。

```bash
python -B scripts/build_pages.py --out artifacts/site
python -m http.server --bind 127.0.0.1 --directory artifacts/site 8000
```

以下检查分别需要 Node.js 22 和 Python Playwright。已有 Chrome 时可以将环境变量 `BROWSER` 指向其可执行文件，跳过 Chromium 安装。

```bash
node tests/pages_engine.mjs
python -m pip install playwright
python -m playwright install chromium
python -B tests/pages_browser.py artifacts/site
python -B tests/explore_browser.py artifacts/site
python -B tests/atlas_expansion.py
python -B tests/figures_browser.py artifacts/site
python -B tests/notebook_browser.py artifacts/site
python -B tests/cache_browser.py artifacts/site
python -B tests/compare_browser.py artifacts/site
python -B tests/import_browser.py artifacts/site
python -B tests/replay_browser.py artifacts/site
python -B tests/pages_browser.py https://zuozuo4875-ship-it.github.io/LexiGraph/
```

第一项用相同输入逐字段比较两种引擎。浏览器验收会核对项目子路径、手机宽度、数据下载、自有样本复算、筛选后的 CSV、完整报告、扩散和图谱渲染。测试期间遇到跨站资源、HTTP 错误或应用向 API 发请求都会失败。

## 发布

仓库设置中的 Pages 来源选 GitHub Actions。[发布流程](../.github/workflows/pages.yml)在 main 更新或手动触发时运行。只有通过引擎对照与浏览器验收的构建目录会被上传。构建产物不写回主分支。[容器验证](../.github/workflows/docker.yml)独立运行，结果可在 Actions 中按提交号核对。
