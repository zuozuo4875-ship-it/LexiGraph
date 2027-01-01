# 贡献指南 · Contributing

建议先在 [GitHub Issues](https://github.com/zuozuo4875-ship-it/LexiGraph/issues) 搜索已有问题。Gitee 用户也可以[在镜像提交问题](https://gitee.com/minizuo/lexigraph/issues)。请标注版本、运行方式和可公开的最小例子。安全问题请见 [SECURITY.md](SECURITY.md)。

1. 从最新 main 创建主题分支。用 Python 3.10+、Git、Node.js 18+ 开发。启动 `python run.py --open`，默认地址为 http://127.0.0.1:8765/ 。
2. 修改浏览器引擎时，运行 `node tests/pages_engine.mjs` 核对 Python 一致性。修改图谱应编辑 source 下的源文件，按[架构说明](docs/architecture.md)重建单文件。新增网页资源时核对静态构建清单、Docker 复制规则和发布清单。
3. 执行 `python -B scripts/check.py --full`。界面改动按[静态站验收](docs/pages.md)验证，补充桌面和窄屏回归。提交前检查 `git diff --check` 和暂存区。不要提交真实私有语料、实验草稿、环境密钥或机器路径。
4. 研究变更请写清假设、训练可见范围、分母、弃答策略和对照。新算法可以先接入[无标签输入与 TSV 预测](docs/cross.md)，保持同一批实例。请不要用测试集调参后把它描述为独立评估。
5. 提交 Pull Request，说明如何复现、测试了什么及限制。原创贡献请按 MIT 提交。引入第三方内容请先核实权限、注明来源和变更，保留原始授权。发布维护者在审核后更新 `scripts/push_gitee.py` 的显式文件清单。

English contributions are welcome. Start with a minimal public reproducer, add a regression test, run the checks above, and document any change in sample selection, model revision or evaluation protocol. Never attach private data or credentials.
