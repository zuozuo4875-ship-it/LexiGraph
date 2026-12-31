# 将 LexiGraph 交付到自己的 Gitee 空仓库

## 从完整 ZIP 首次发布

1. 安装 Python 3.10 或更高版本和 Git 2.28 或更高版本。在 Gitee 新建自己有权写入的空仓库，建议先选私有。不要初始化 README、许可证或 .gitignore。复制该仓库的 HTTPS 或 SSH 克隆地址。
2. 完整解压工程，检查文件内容、版权说明和保密要求。不要在包含真实学生信息、改过的演示数据或私人文档的目录发布。Windows 用户可直接双击根目录的 **发布到Gitee.cmd**。其他平台可在工程根目录执行下方命令。
3. 将克隆地址粘贴到提示框。可用的地址形式包括 `https://gitee.com/owner/repo.git`、`git@gitee.com:owner/repo.git` 和 `ssh://git@gitee.com/owner/repo.git`。示例中的 owner 和 repo 要换成实际路径。地址不能包含个人用户名与口令组合、令牌、查询参数或自定义端口。
4. 核对仓库归属、地址和可见性，输入大写 `PUSH` 并回车才会发布。直接回车取消。认证由 Git 或 SSH 完成，脚本不收集和保存密码或访问令牌。使用 HTTPS 时可能需要分别为查询和推送认证。
5. 成功后在 Gitee 核对 main 分支、项目文件与提交。脚本不设置或改写 origin，不强制覆盖远端。已有分支或标签的远端会被拒绝。

以下首条命令只做本地预检，不创建提交或连接远端。第二条启动交互式发布。

```sh
python scripts/push_gitee.py --check
python scripts/push_gitee.py
```

如果解压目录不带 .git，确认后工具使用明确的项目文件列表执行 Git 初始化，并创建一份本地快照提交。发布失败时可能已有本地提交，重新执行会复用 main。仅解压 ZIP 无法恢复早期提交。

## 从 Git bundle 保留项目历史

若收到配套 Git bundle，可在其所在目录将它克隆到新目录。下面的 bundle 名按实际文件替换。克隆后进入新目录，使用其中的发布脚本，原有 origin 继续指向本地 bundle。

```sh
git clone -b main LexiGraph.bundle LexiGraph-history
cd LexiGraph-history
git log --oneline
git tag --list
python scripts/push_gitee.py --check
python scripts/push_gitee.py
```

默认只发送 main。若要同时发布一个已有的版本标签，最后一条命令改为下例，版本号须与 `git tag --list` 一致。标签指向的提交必须已包含在 main 历史内。工具不会新建标签，也不会发送其他分支和其他标签。

```sh
python scripts/push_gitee.py --tag v3.0.0
```

## 文件范围和失败处理

- 完整名单为 `scripts/push_gitee.py` 顶部的 `FILES`，逐个列出发行文件。包括程序、界面、源数据构建工具、公开样例、文档、测试、许可证及内置 Waitress 安装包。新建快照时名单外文件不加入提交。不会遍历加入 runtime、备份库、.env、个人密钥、缓存和其他未列出的文件。
- 已有 Git 仓库必须是完整的 main 工作树。工具不自动提交改动。发布前检查所有可达提交的文件路径，历史中出现非名单路径、符号链接或子模块会中止，即使后来已删除它们。已提交的作者、邮箱和提交说明随历史一起发布，请先自行确认是否适合共享。
- 内置检查能识别 SQLite 文件头和若干常见凭证模式，不能判断所有文本、截图或附件是否含私人数据。请使用可信的原始工程，勿将私有内容写入同名白名单文件。工具遇到 Git URL 重写配置会停止。请在无地址重写的可信 Git 环境中运行。
- 若提示远端非空，请核实是否已成功发布。需要另行交付时可新建空仓库。若提示权限不足，请核对仓库归属、Git 或 SSH 认证设置。不要把个人令牌粘贴在克隆地址中。课堂服务和本地数据库无需随仓库开启或上传。

## 本地验证

`python -m unittest -v tests.test_publish` 使用隔离的临时仓库与本地 bare 仓库进行测试。传输层只允许本地文件协议，不向 Gitee 或任何公网仓库发送内容。
