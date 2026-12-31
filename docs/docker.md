# Docker 容器验收

这套检查适用于运行完整 Python 服务的 Linux 容器。GitHub Pages 静态站点有独立的部署流程，两个环境需分别检查。

## 从 GitHub 运行

在 GitHub 的项目仓库打开 **Actions → Docker verification**，选择与目标提交号一致的运行记录，再打开 **verify** 查看日志。推送到 `main` 会触发[工作流](../.github/workflows/docker.yml)。有运行权限时，也可在同一页面选择 **Run workflow**，确认分支后启动。

成功的记录应满足三个条件。

1. 本次运行对应需要验证的 Git 提交，任务显示绿色成功。
2. 日志包含两轮健康检查、两次完整跨库报告的相同 SHA-256，以及 `PASS restarted container produced identical results`。
3. 最后一行验证信息为 `PASS Docker verification and temporary project cleanup`。脚本退出码为 0。

运行器只在任务期间启动服务，结束后清理测试容器。工作流不推送镜像，不提供长期公网地址，也无需项目部署密钥。

## 在自己的电脑上运行

需要 Python 3.10 或更新版本、可用的本机 Linux 容器引擎与 Docker Compose v2 或更新版本。Windows 可启动 Docker Desktop 并使用 Linux 容器模式。首次构建需要能获取 `python:3.12-slim` 基础镜像。进入仓库根目录执行一条命令。

```bash
python -B scripts/verify_docker.py
```

如果解释器名为 `python3`，将命令开头改为 `python3`。先确认当前 Docker 上下文指向本机，因为脚本通过本机回环地址访问容器。可在启动前用下列命令排查环境。

```bash
docker context show
docker info --format '{{.OSType}}'
docker compose version
```

第二条应输出 `linux`。脚本通过 Docker 分配临时本机端口，已有服务可以继续占用 8765。每次验收都会创建独立的 `lexigraph-check-…` 项目。测试使用当前 [Compose 配置](../compose.yaml) 的构建与运行设置，固定绑定到 `127.0.0.1`，移除固定主机端口并清空反向代理来源，以便直接测试同源访问。不需要修改个人配置文件。

## 实际检查范围

| 阶段 | 判断条件 |
|---|---|
| 构建与启动 | 使用仓库中的 Dockerfile 构建，通过 Compose 启动新容器，Docker 的 HEALTHCHECK 在 150 秒内达到 healthy |
| 运行状态 | 容器根文件系统只读，进程使用 UID 10001，宿主机侧的 8765/tcp 映射仅绑定 IPv4 回环地址 |
| 版本和资源 | 健康接口报告的版本与当前代码一致，WordNet 3.0 含 117,659 个词义且有 999 条 SimLex 词对。网页、跨库脚本和图谱 HTML 与检出文件逐字节一致 |
| 接口计算 | 拒绝不匹配的 Origin，bank 存款语境得到金融机构义，dog 与 cat 层级距离为 4，forest 两层扩散得到 234 个节点与 488 条边 |
| 跨库计算 | 36 条自编对照单列。四个外部标注库依次为 1,645、1,375、1,152、745 个实例。检查每个测试库已从其训练列表排除，核对 MiniLM 得分文件摘要、4,953 个位置、24 个配对检验和 Holm 校正范围，再从七法逐例预测与参考集合重新计算命中数 |
| 重启复核 | 检查同一容器的启动时间发生变化，重新取得映射端口，重复所有检查并比较排序序列化后的完整报告摘要 |
| 清理 | 停止本次临时项目并移除其容器、项目网络及本地构建的项目镜像，检查本项目没有残留容器。共享基础镜像及构建缓存保留 |

该验收针对容器打包、真实 HTTP 请求和重启一致性。浏览器操作与算法复核另见[验收记录](verification.md)和[跨库实验协议](cross.md)。

## 故障定位

- **找不到 Docker 或无法连接引擎。** 启动 Docker，确认上述三条环境检查均成功。只装客户端时无法完成容器验收。
- **镜像构建失败。** 先检查构建日志中的基础镜像拉取和 COPY 路径。若在解压目录操作，确认隐藏文件 `.dockerignore`、词库、网页和运行包齐全。
- **健康检查超时。** 查看脚本输出的容器状态和最后 50 行服务日志，检查容器是否被内存限制终止、词库是否损坏。
- **出现 HTTP 或报告差异。** 保留出错的提交号、阶段和摘要，运行 `python -B scripts/check.py` 与 `python -B scripts/cross.py` 交叉检查。
- **运行中突然断电或强制终止。** 用 `docker compose ls -a` 核对本次日志中的临时项目名。需要手动清理时，仅针对该临时项目运行 `docker compose -p 实际临时项目名 -f compose.yaml down --rmi local`，不要对自己正在使用的默认项目执行该命令。

## 验收后长期在本机使用

按顺序运行前两条，在浏览器访问 [本机工作台](http://127.0.0.1:8765/)。最后一条只在决定停止这个常驻项目时执行。

```bash
docker compose up -d --build
docker compose ps
docker compose down
```
