# 从 Gitee 获取、复现和维护 LexiGraph

[公开仓库](https://gitee.com/minizuo/lexigraph)提供源代码、词库、固定语料和实验说明。阅读代码或下载工程可直接使用原链接。运行工作台需要在本机启动服务。

## 复现一次发布

如需比较自己和他人的结果，优先使用 Git 克隆并保留提交号。在终端运行以下命令。

```bash
git clone -b main https://gitee.com/minizuo/lexigraph.git LexiGraph
cd LexiGraph
git log -1 --oneline
git rev-parse HEAD
git tag --list
python run.py --open
```

Windows 也可下载 ZIP，完整解压后双击 `启动.cmd`。需要 Python 3.10 或更高版本。没有 Git 的 ZIP 只含该版本的文件，复现时请另记下载页所示的提交号。只做图谱与相似度实验，可用新版浏览器直接打开 `LexiGraph-Research.html`。

1. 访问[跨数据集指引](http://127.0.0.1:8765/#guide/cross)，下载实验记录模板，先写出可检验的假设。
2. 在[跨库验证](http://127.0.0.1:8765/#cross)运行评测。分别保存完整 JSON、所选数据集的 CSV、筛选规则和比较方向。不同筛选范围的 CSV 请使用不同文件名。
3. 在同一工程根目录另开终端，按实际下载位置运行 `python -B scripts/cross.py --verify cross-report.json`。核对版本、数据摘要、预测与区间。若报告来自不同提交，先在独立目录检出对应提交再复算。

已有完整仓库时，可以用 `git worktree add --detach ../LexiGraph-repro 提交号` 创建单独的复现目录。把“提交号”替换成实验记录中的真实值，并使用尚未存在的目录名。这样可同时保留正在修改的代码和待核对的版本。

## 在现有仓库继续研究

- 在自己的分支修改实验代码。用 `git status -sb` 确认工作区，再用 `git diff` 审阅变更。提交时明确列出文件，检查 `git diff --cached`，避免混入私有语料、研究笔记、导出结果、日志或本机配置。
- 在项目根目录运行 `python -B scripts/check.py --full`。涉及消歧规则的改动还应运行 `python -B scripts/cross.py`，报告每库分母、覆盖率和变化方向。开发期间反复据以调整规则的数据应记作开发数据，最终评估请另设留出集。
- 维护已有远端时先核对 `git remote -v`，用 `git fetch origin --tags` 取得远端引用，再检查 `git log --oneline --left-right origin/main...main`。远端如有新提交，先检查并整合差异，避免覆盖协作者的工作。
- 有权限的维护者在确认目标仓库和本地 `main` 后，用 `git push origin main` 发布常规更新。若要一并发布已核对的标签，明确指定该标签。用 `git ls-remote origin refs/heads/main` 对照本地 `git rev-parse main`，再从全新目录克隆复验。

## 为已经测试的版本打包

本项目的原仓库使用 github 指向 GitHub，origin 指向 Gitee。自行克隆时远端名称可能不同。保持主分支和版本标签指向同一个已验证提交，分别创建发行版。只推送 Git 标签不会自动创建发行版描述和附件。

在干净的已打标签仓库执行 `python -B scripts/pack_release.py`。脚本从 Git 提交清单提取完整 ZIP、单文件图谱与科研手册，重新计算公开报告，生成复核包和四个文件的 SHA256SUMS.txt。产物在 `artifacts/v3.5.0/`，已有目录不会被覆盖。发布前按[复核步骤](experiments.md)验证，并附上第三方许可说明。不要加入浏览器草稿、本机工作目录或私有实验记录。

## 首次发布到另一个空仓库

这个流程仅用于有权写入且没有任何分支或标签的 Gitee 仓库。使用现有公开仓库开展实验可跳过本节。

1. 准备 Git 2.28 或更高版本，在 Gitee 建立未初始化 README、许可证及忽略文件的空仓库。检查所属账号、可见性及历史中会共享的作者信息。
2. 需要保留历史时，请从完整克隆开始。若收到可信的 Git bundle，可用 `git clone -b main LexiGraph.bundle LexiGraph-history`，进入新目录后检查 `git log --oneline` 与 `git tag --list`。克隆源若是本地 bundle，`origin` 会指向该文件。
3. 运行 `python -B scripts/push_gitee.py --check` 做本地预检，不创建提交或连接远端。已有仓库需位于 `main`、保有完整历史且已跟踪文件无未提交改动。脚本检查允许的发布路径、历史对象及部分敏感内容。新增源码和文档应先审阅再纳入脚本的文件清单。
4. 用 `python -B scripts/push_gitee.py` 启动首次发布。若需同时推送一个已有版本标签，可附加 `--tag v3.2.0`，先确认标签存在且对应提交包含在 `main` 历史内。工具默认只发送 `main`。
5. 根据提示粘贴目标仓库的 HTTPS 或 SSH 克隆地址。确认归属与可见性后输入 `PUSH`。认证通过本机 Git 或 SSH 完成，地址中不得包含口令或令牌。工具保留原有 `origin`。若目标已有分支或标签，请转到常规维护流程。

仅解压 ZIP 后用于首次发布，工具会在确认后从允许的发行文件建立本地快照，无法从快照还原旧提交。发布失败时先核对本地提交与远端实际状态。

## 共享前检查

脚本无法识别所有文本、截图和附件中的私人信息。请按实际授权范围共享数据及写明来源。随包 ALLamended 及包含其文本的报告适用 [CC BY-NC 4.0](../examples/ALLamended-LICENSE.txt)，仅限非商业使用，保留署名、许可与变更说明。词库与其他数据的许可另见[项目说明](../README.md)和[跨库数据来源](cross.md)。

`python -B -m unittest tests.test_publish -v` 使用隔离的本地仓库测试发布逻辑，不向 Gitee 上传任何内容。
