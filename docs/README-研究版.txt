LexiGraph Research 2.0    |    WordNet 语义网络实验室
=======================================================

一、直接使用
完整解压后，用新版 Edge 或 Chrome 打开 LexiGraph-Research.html。
词库、算法和界面都在这个文件里。即使断开网络也能运行，不需要配置 Python、数据库或本地服务。
首次打开需解压词库，请等待几秒。浏览器预览窗口可能禁止脚本，建议保存到本地后双击。
浏览器或系统策略若禁止本地文件脚本、DecompressionStream 或 Worker，部分功能将无法使用。

二、建议演示顺序
1. 打开图谱，点击 3D，拖动旋转。输入 bank，选河岸与金融机构两个词义，比较相邻概念。
2. 在双词比较中点 dog · cat，再点路径中间的 carnivore。对照下方公式。查看“全库近邻”。
3. 改选 wet · dry。全关系搜索可见反义词指针，五项层级指标不适用。
4. 打开批量评测，切换到同样本对照，观察四组设置的交集。点击“估计 Δρ 的 95% 区间”。
5. 在全网概览比较两种投影。到图计算选择六档连续测量、16 维、3 轮、种子 42。先核对误差，再读耗时。
6. 在实验记录中导入 examples/演示实验记录.json，点击复现实验。图计算需恢复参数后重新运行。
   记录仅位于当前设备的浏览器存储中。更换电脑、文件位置或清理浏览器前，先点“导出全部”。
   自定义词对和备注会保存在导出的记录内，分享前请自行检查其内容。

三、文件索引
LexiGraph-科研版使用说明.pdf   4 页图解与实验口径
examples/演示实验记录.json       八项可复现实例，可直接导入
examples/词对导入模板.csv       自定义词对。参考分留空时仍能计算相似度
examples/SimLex-首义基线.csv    999 行明细，包含缺失原因
examples/SimLex-同样本四组.csv  3,996 行长表，in_common 为 1 的行参与同样本对照
examples/SpMM-示例计时.csv      演示会话中的六档逐轮结果
examples/dog-cat.svg            词义路径矢量图
examples/forest.graphml         初始二维图谱的展开结果，节点为画布上的词条实例
examples/验收记录.txt           另一次离线 Chromium 自动化测试，计时与演示会话会有不同
source/r2/app/                  图谱、词条、样式及数据导出
source/r2/suite/                双词、近邻、批量评测、同样本对照、图计算与记录
source/mathwn/                  相似度、命令行复算、基准结果和独立数值测试
source/orbit/                   三维投影与交互
source/csr/                     图投影、SpMM、本地导出与独立核验
source/r2/SOURCES.txt           参考文献、方法与数据来源
source/wn/ 和 source/zh/       词库授权及上游数据预处理代码
SHA256SUMS.txt                  包内文件校验清单，清单自身除外

四、复算与开发（可选）
在包含 LexiGraph-Research.html 的解压根目录中打开终端。以下示例使用 Python 3.10 或更高版本。
Windows 若使用 Python Launcher，可将 python 换为 py -3。重建只写入 source 下的新副本与缓存。
为避免覆盖自己的工作文件，建议在刚解压的副本内执行。

核对单个词义、首义基线和四组同样本对照，只依赖 Python 标准库
  python source/mathwn/cli.py --html LexiGraph-Research.html --pair dog.n.01 cat.n.01
  python source/mathwn/cli.py --html LexiGraph-Research.html --simlex --out baseline.csv
  python source/mathwn/paired.py --html LexiGraph-Research.html --out check.json --csv four-runs.csv
  python source/mathwn/cli.py --html LexiGraph-Research.html --csv examples/词对导入模板.csv --out my-results.csv

从 HTML 导出整个网络，文件可能很大。支持 all、tax 和 raw 三种视图，详见 source/csr/EXPORT.md
  python source/csr/export_graph.py --html LexiGraph-Research.html --view all --out wordnet.graphml
  python source/csr/export_graph.py --html LexiGraph-Research.html --view raw --out pointers.csv

修改 HTML 样式或算法后，用包内数据重新组装。首次运行读取父目录的 HTML，之后使用 source/research.gz
  python source/assemble.py

完全离线地重算层级深度、去重子树、信息量和质量并重新构建
  python source/rebuild.py
若另装 Node.js 18 或更高版本，可以连同 Python 独立数值检查和 Worker 测试一起运行
  python source/rebuild.py --check

浏览器回归测试仅供开发者使用，另需已安装 Python Playwright 和 Chromium。BROWSER 环境变量可指定已有 Chromium 可执行文件。
  python source/research_check.py
  python source/map_test.py

若已有 NLTK 原始 wordnet.zip 和 omw-1.4.zip，可分别放在 source/wn 和 source/zh 内。
source/rebuild_from_upstream.py 仅供从原始压缩包重新预处理使用。缺少压缩包时此脚本会尝试从上游下载。
日常使用、标准库复算、图导出和离线重建不需要运行它。

五、结果的适用范围
数据来自 Princeton WordNet 3.0、Chinese Open WordNet（OMW 1.4）、少量补充标签和 SimLex-999。
中文仅作检索与参考，42,331 个词义有中文标签。计算基于英文词义编号。
同义词属于同一 synset。局部图可显示多个词元，语义距离和全网统计按词义合并。
有向 BFS 允许词汇指针在词义层面连通。可达只表明有路径。五项指标只使用同词性的名词或动词分类层级，不添加虚拟根。
首义下共有 703 对进入评测。词性覆盖不平衡，不能把有效子集上的结果推广到整份数据。
最高 Lin 统一选出一对词义后再评估所有指标，有多义词选择偏差。Bootstrap 未校正重复词依赖，区间用于描述。
图计算在浏览器的本地 CPU Worker 上运行。全量稠密矩阵仅估算存储量，CSR 隐式存储单位权。示例时间不代表其他设备的性能。

如基于内置基准进行展示，请引用 Hill, Reichart & Korhonen (2015), SimLex-999, Computational Linguistics 41(4), 665–695.
https://doi.org/10.1162/COLI_a_00237
词库版权声明随 HTML 内嵌，另见 source/wn/LICENSE.txt 与 source/zh/LICENSE.txt。转交数据时请一并保留。
