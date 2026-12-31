import {$,all,dl,icon,title,toast} from './shared.js'

const variants=['These birds fly through the cold air above the mountain pass.',
 'These birds fly through the cold air above the mountain ridge.',
 'Most birds fly through the cold air above the mountain pass.']
 .map(text=>({target:'fly',pos:'v',text,gold:'fly.v.01'}))

const lessons=[
 {id:'bank',name:'多义词与关系',time:'5 分钟',q:'同一个 bank，为什么会连到不同的概念？',
  fixed:'只比较 bank 的两个名词义。两次都用 2 层和默认关系，记录直接上位词。',
  actions:[['查 bank 的河岸义','/atlas?sense=bank.n.01'],['查看两条语境','#wsd'],['练习寻路','#quest']],
  steps:[
   ['从语境预测类别','读 the water reached the bank 和 deposit money at the bank。分别圈出支持判断的词，用英文补完 A bank is a kind of …。'],
   ['沿上位关系核实','打开河岸义图谱。在“中心词义”下抄录编号和释义，展开“语义关系”里的上位词，先导出图谱。点词义右箭头选金融机构义，重复一次。'],
   ['检查可见范围','单看上位词图例，切换 1 层与 2 层。分别记录直接上位词和再往上一层的概念。若图中缺了一条边，用详情里的关系清单核实。'],
   ['换词检验','查 bat，自己选两种名词义，先写预期再展开。若只看拼写，很容易错把不同概念合并，举一条会被误读的具体关系。']],
  check:'bank.n.01 指向 slope.n.01，depository_financial_institution.n.01 指向 financial_institution.n.01。比较词义编号可区分共用拼写的不同概念。',
  limit:'图上只展示部分分支。上位词回答“属于哪一类”，同一词义内的同义表达不增加类别数。',
  columns:['语境','目标词义','证据词','直接上位词','深度与筛选','图文件'],rows:['bank · 水边','bank · 存款','bat · 义一','bat · 义二'],
  output:'两张同深度的 bank 图谱、上位关系记录和一次换词验证。'},
 {id:'lesk',name:'消歧对照实验',time:'15 分钟',q:'加入语境后，哪些句子反而答错了？',
  fixed:'同一批样本、相同目标词和词性。唯一变化是选择词义的方法。',
  actions:[['运行对照实验','#study'],['自编标注','#study/custom'],['复核 fly 的误判','#wsd/case27']],
  steps:[
   ['先写下假设','首义取指定词性下的第一个词义。写出扩展 Lesk 会在哪些句子上胜出，以及什么结果会推翻预期。运行 36 句自编样例。'],
   ['逐句核查分歧','各打开一条“仅 Lesk 命中”和“仅首义命中”。展开句子，记下重合词、最高分和参考义。无证据弃答与有证据却误判分别计数。'],
   ['保存后换一批语境','下载完整实验 JSON 和全部 CSV。用自编模式为两个新词各写两句，读释义并标注后再运行。保存为另一批，保留原始记录。'],
   ['手算并重放','每批用“仅 Lesk 命中”减“仅首义命中”，除以总句数再乘 100。重新导入各自的实验 JSON 复算，核对预测与差值。']],
  check:'36 句中，首义命中 16，扩展 Lesk 命中 34。新增 20、损失 2，净增 50 个百分点。mouse 弃答，fly 因 pass 误判。已答准确率为 34/35。',
  limit:'自编样例和释义措辞接近。开发用词和验证用词应分开。可到实验 07 检查外部文本里增益的方向。',
  columns:['批次','总数','都对','仅首义对','仅 Lesk 对','都错','Lesk 弃答','差值（百分点）'],rows:['自编样例','新词验证'],
  output:'两批样本与记录、配对计数、误判及弃答的证据。'},
 {id:'pairs',name:'相似度与人工评分',time:'15 分钟',q:'换一种选义方法，模型排序会更接近人工判断吗？',
  fixed:'先固定结构信息量和 Lin 指标，保持词对交集不变，只比较首义与最高 Lin。',
  actions:[['双词比较','/atlas?page=pair'],['同样本四组对照','/atlas?page=paired'],['导入自己的词对','/atlas?page=batch']],
  steps:[
   ['手算一条路径','在“双词比较”查看 dog.n.01 与 cat.n.01。数出经共同上位词的最短路径边数 d，代入 1 / (d + 1) 复核 Path。'],
   ['固定四组交集','在同样本对照中选 SimLex-999、全部词性，点“导出四组明细”。按 row 去重，统计 in_common 为 1 的词对，检查排除行的 reason。'],
   ['比较两种排序','选择 Lin 和“最高 Lin · 结构”，记下该组与“首义 · 结构”的 Spearman ρ。用前者减后者，点击估计 Δρ 区间，记录有效轮次。'],
   ['分词性复验','切换名词和动词各复跑一次。点击一组改选过的词义编号，解释改选能否同时改善该组的人工排序。']],
  check:'dog 与 cat 的距离为 4，Path 为 0.2。四组共用 703 对，其中名词 666 对、动词 37 对。全部词性的 Lin 相关从约 0.4966 到 0.5965，Δρ 约 +0.0998。',
  limit:'ρ 衡量排序相关性。按最高 Lin 选义未考虑具体语境。500 轮配对重采样按词对抽取，共用词会影响样本独立性。',
  columns:['词性','共同词对','排除数','首义 ρ','最高 Lin ρ','Δρ','区间','有效轮次'],rows:['全部','名词','动词'],
  output:'四组明细 CSV、分词性比较和一例改选前后的证据。'},
 {id:'spread',name:'扩散与截断',time:'10 分钟',q:'多走两步，排名变化来自哪里？',
  fixed:'起点 forest.n.01，全部有向指针，重启概率 25%，先固定节点上限 750。',
  actions:[['从森林出发','#diffuse/forest.n.01'],['查看森林图谱','/atlas?sense=forest.n.01']],
  steps:[
   ['保存两层结果 A','计算扩散，记录节点、边和前五名，点第一名查看最短路径。导出排名与结果 JSON，文件名标明深度和上限。'],
   ['只改深度得 B','把深度设为 4，重新计算。记录截断提示，将 A、B 中相同的前五名词义数除以 5。即使重合率为 100%，也要检查顺序。'],
   ['只改上限得 C','保持 4 层与 25%，改上限为 2500 后复算。检查 capped、概率总和、末轮残差，比较 B 和 C。'],
   ['解释变化','检查一项上升和一项下降的词义。最短路径展示可达性，排名还考虑其他路径。若 C 仍截断，在结论中注明观察范围。']],
  check:'A 有 234 个词义、488 条边。B 与 A 的前五名集合相同，第一名却从 tree 换到 afforest。C 仍被截断，B 和 C 的前五名重合 4 项。',
  limit:'A 到 B 同时发生了搜索加深和截断。概率总和含起点和未列出的词义，不能只把榜单分数相加来核对。',
  columns:['深度 / 上限','节点','有向边','截断','前五名（按序）','概率总和','末轮残差'],rows:['A · 2 / 750','B · 4 / 750','C · 4 / 2500'],
  output:'三组结果 JSON、两次前五名重合率和一条实际路径。'},
 {id:'network',name:'全网结构对照',time:'10 分钟',q:'加上更多关系后，原来分离的概念群会怎样变化？',
  fixed:'固定 WordNet 的全部词义和无向去重规则，改变纳入的指针类型。',
  actions:[['两种连边规则','/atlas?page=net'],['图谱实验记录','/atlas?page=log']],
  steps:[
   ['预测变化方向','写下新增边后，连通分量数可能增加、减少还是不变。区分孤立节点和一般分量。'],
   ['核对统计范围','等图计算结束后点“下载对照 CSV”。记录两图节点数 V、边数 E、分量数、孤点及三角形。检查 V 是否相同。'],
   ['观察具体的新增边','在图谱里查 forest.n.01，展开派生关系，找到 afforest.v.01。判断这条跨词性的边为何只出现在全关系图。'],
   ['解释数量差','用 2E / V 手算两图平均度数。比较新增边数和减少的分量数。画出一个三角形，解释补最后一条边为何不减少分量数。']],
  check:'两图各有 117,659 个词义。边数从 97,666 到 183,789，平均度从约 1.66 到 3.12。分量数由 22,318 降到 1,377。',
  limit:'每条连接不同分量的边只能让分量数减 1。原始有向指针、无向去重边和局部可见分支的统计范围不同。',
  columns:['图','节点','边','平均度','分量','孤点','三角形'],rows:['分类层级图','全关系图','全关系图减分类层级图'],
  output:'对照 CSV、跨词性连接实例、一个新增边未减少分量数的例子。'},
 {id:'robust',name:'语境扰动与稳健性',time:'15 分钟',q:'只改一个背景词，fly 的预测会翻转吗？',
  fixed:'目标词 fly、动词、参考义 fly.v.01。每次都从同一个原句出发，先确认改写保留了“鸟飞行”的含义。',
  actions:[['导入改写组','#study/custom'],['逐词查看证据','#wsd/case27']],
  steps:[
   ['预判两次改写','读原句 These birds fly through the cold air above the mountain pass. 分别考虑 pass 换成 ridge、These 换成 Most，预测哪个更可能改变选义。'],
   ['运行三句样本','下载改写组 JSON，在“导入改写组”打开的页面点“导入样本或实验”。确认 3 句后运行，按原句、改地点、改限定词记下预测。'],
   ['分开看稳定与正确','将两次改写各自与原句比。把弃答当作一种输出，计算输出改变次数 ÷ 改写次数。另算三句的命中率，并标明由错转对或由对转错。'],
   ['追查线索','在单句页先导出原句证据，改 pass 为 ridge 后重新分析。点同一候选查看贡献项如何变化。换一个多义词，另做两组独立改写。']],
  check:'原句和改限定词都选 fly.v.08，改地点后选 fly.v.01。翻转率为 1/2，三句命中率为 1/3。原句最高分来自 pass，改地点后胜出义命中 air 与 above。',
  limit:'稳定的错误仍然是错误。若改写改变了目标词含义，应重新标注并从保义比较中移出。共享同一原句的改写高度相关。',
  columns:['改写','参考义','预测','命中','相对原句翻转','关键证据'],rows:['原句','pass → ridge','These → Most'],
  output:'三句预测、两份单句证据、翻转率、正确率和新词复验记录。'},
 {id:'cross',name:'跨数据集验证',time:'30 分钟',q:'自编样例上的优势，在四个外部数据集都成立吗？',
  fixed:'以标注目标实例为单位。每个方法只预测一个词义，命中任一参考即正确，弃答记错。四库分开报告，自编样例另列。',
  actions:[['运行跨数据集验证','#cross'],['回看两法实验','#study'],['复核单句','#wsd']],
  steps:[
   ['写下可被推翻的假设','先指定 A 为首义、B 为扩展 Lesk。页面默认 B 是 Transformer，请手动切换。若假设是“四库均有提升”，任何一库 B 准确率不高于 A 都是反例。先保存假设，再运行。'],
   ['核验样本与分母','选全部实例、全部词性，切换矩阵指标。记录每库七法的总体命中率、覆盖率与作答命中率。在 Senseval-2 上，把 B 的命中数分别除以总数和作答数。'],
   ['拆开算法变化','先比较本义加权与扩展 Lesk，看加入一跳邻居并重算词权的影响。再比较扩展 Lesk 与“扩展＋回退”，核对变化是否只来自弃答。简化 Lesk 只数定义中的重合词。'],
   ['检查同词支持','设 A 为首义、B 为跨库词频。后者用其余三库的标注估计常用义。分别选“训练中见过”和“训练中未见”，比较两组样本数和命中率差。'],
   ['做敏感性分析','排除与自编样例同词的实例，再仅看各库独有词，两次都记下样本数和差值。恢复全样本，限定名词复验。每次只改一个筛选条件。'],
   ['找出反例','恢复全部实例与词性，选首义和扩展 Lesk。分别筛“仅 A 命中”“仅 B 命中”和 B 弃答，记录实例编号、词性、全部参考义与证据。可搜索 senseval2.d000.s000.t002。'],
   ['保存并复算','保存筛选范围与 CSV，再下载完整 JSON。在仓库根目录执行 python -B scripts/cross.py --verify cross-report.json。保留运行输出，标明哪些分析是看完结果后追加的。']],
  check:'四库共有 4,917 个实例，599 个有多项参考。Senseval-2 上首义命中 1,021/1,645，扩展 Lesk 命中 441/1,645，仅作答 938 个。净差为 (136 − 716) ÷ 1,645 × 100，约 −35.26 个百分点。跨库词频在训练未见组应逐条等同首义。',
  limit:'同词过滤按原形，忽略词性。训练支持还要求词性相同。筛选只改变评分范围。外部集来自 Maru 等（2022）ALLamended，使用和分享需遵守 CC BY-NC 4.0。',
  columns:['外部集','范围与词性','总数','A / B','仅 A 对','仅 B 对','B 弃答','差值（百分点）'],rows:['Senseval-2','Senseval-3','SemEval-2013','SemEval-2015'],
  output:'四库七法结果、同词敏感性分析、两条相反方向的实例、筛选条件及 CSV、完整 JSON 和复算记录。'},
 {id:'transformer',name:'Transformer 对照',time:'45 分钟',q:'MiniLM 的语境匹配能否超过首义？这种差异是否跨库稳定？',
  fixed:'输入为相同的英文句子、词元和词性。MiniLM 冻结权重，不用四库标签调参。仅跨库词频使用另外三库的标注。选择总体命中率，弃答计错。组单位为目标词，种子 42，重复 2,000 次。',
  actions:[['七法对照','#cross'],['保存研究计划','#notebook'],['检查数据来源','#about']],
  steps:[
   ['先固定比较方向','选 A 为首义，B 为 Transformer。下载本页模板，记录预期方向、允许的错误率和能推翻预期的结果。若已看过数据，请将本轮标为探索性分析。'],
   ['核查同一批样本','在跨库验证保留所有实例和词性，按四库分别核对 N 为 1,645、1,375、1,152、745。多参考命中任一即可。自编 36 句单列，不能并入外部准确率。'],
   ['拆开覆盖与正确','先按总体命中率记录七法，再切换覆盖率与作答命中率。对比首义、扩展 Lesk、扩展＋回退和 MiniLM，可分辨改进是否与弃答减少有关。按当前范围下载 SVG、矢量 PDF 或 LaTeX。'],
   ['看方向再看检验','在配对比较中记录 B − A 的百分点、分组区间及净获益率。展开全部 24 项，保存 CSV。双侧符号翻转检验按词元成组，Holm 校正覆盖四库各六项。未过阈值不能据此宣称两法等效。'],
   ['查找互相矛盾的证据','选 Senseval-2，分别点仅 B 命中和仅 A 命中。展开逐例证据，比较 MiniLM 首选、次选、两个余弦值的差、参考义以及首义。高分差也可能选错。保存到实验记录并按编号写下反例。'],
   ['改变依赖假设','在工程根目录运行 python -B scripts/cross.py --pair first transformer --unit target --repeats 10000。只把 target 改为 sentence 再运行一次。按句聚类与按词聚类的区间和检验是否一致？切换词性后应重新评估，不沿用总体检验。'],
   ['区分两种复核','先下载完整 JSON，用 python -B scripts/cross.py --verify cross-report.json 重算评分。要重新编码，先按仓库 docs/transformer.md 准备依赖，再执行 python -B scripts/minilm.py --download。该命令逐一核对候选余弦和首选词义。'],
   ['验证新语境','在自有语料保存独立标注 cases.json。执行 python -B scripts/minilm.py --extra cases.json --out scores.json，再执行 python -B scripts/cross.py --extra cases.json --extra-scores scores.json --out heldout.json。新样本不进入原 24 项检验族。']],
  check:'Senseval-2 中 MiniLM 命中 705 条，首义命中 1,021 条。仅前者命中 266 条，仅后者命中 582 条，所以差值为 −19.21 个百分点。比较其余三库，再观察结论是否受聚类方式影响。',
  limit:'通用句向量只用于释义检索。相似度与分差不是概率。预训练文本重合无法完全排除。四库筛选后的新增比较属于探索，24 项校正不涵盖所有追加分析。',
  columns:['外部集','N','仅 A 对','仅 B 对','差值 pp','95% 区间','双侧 p','Holm p','反例 ID'],rows:['Senseval-2','Senseval-3','SemEval-2013','SemEval-2015'],
  output:'保存四库矩阵、检验表、配对设置、两个方向的反例、版本与散列、完整报告和复算日志。'}
]

const storage='lexigraph.guide.3.1'
let checked=new Set()
try{const a=JSON.parse(localStorage.getItem(storage));if(Array.isArray(a))checked=new Set(a)}catch{}
const count=l=>l.steps.filter((_,i)=>checked.has(l.id+i)).length
function sheet(columns,rows){
 const line=values=>'| '+values.join(' | ')+' |'
 return [line(columns),line(columns.map(()=>'---')),...rows.map(name=>line(columns.map((_,i)=>i?' ':name)))].join('\n')
}
function crossTables(l){
 return [
  '### 七法全样本结果',
  '每格记总体准确率、覆盖率和已答准确率。分母为零时写“无定义”。',
  sheet(['外部集','首义','简化 Lesk','本义加权','扩展 Lesk','零分回退','跨库词频','MiniLM'],l.rows),
  '### 词频模型与首义',
  '每库分别记录同词同词性训练支持的有无。按外部集留一，排除测试库本身。',
  sheet(['外部集','有支持 N','有支持净增命中','无支持 N','无支持预测不一致数'],l.rows),
  '### 分组重采样',
  '固定实例范围和对照方向，分别以目标词与句子为单位配对抽样。记录有效组数、随机种子和重复次数。',
  sheet(['外部集','A / B','目标词组数','按词的 95% 区间','句子组数','按句的 95% 区间'],l.rows),
  '### 复算环境与引用',
  '记录 cases_sha256、engine_sha256、命令输出及 CSV 筛选范围。保留原样本编号和全部参考义。',
  '标注来源为 Maru 等（2022）[ALLamended](https://github.com/SapienzaNLP/wsd-hard-benchmark)，词义键已映射到 WordNet 3.0。数据按 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 用于非商业研究。'
 ]
}
export function guide(root,key,h){
 const l=lessons.find(x=>x.id===key)||lessons[0],n=lessons.indexOf(l)
 const next=lessons[n+1]
 const stepid=i=>l.id+i
 const sidebar=()=>lessons.map((x,i)=>`<a href="#guide/${x.id}" ${l===x?'aria-current="page"':''}><b>0${i+1}</b><span>${x.name}<small>${x.time} · ${count(x)} / ${x.steps.length} 步</small></span>${count(x)===x.steps.length?'<strong>✓</strong>':''}</a>`).join('')
 root.innerHTML=title('实验指引','任选问题，先用模板记录假设和判断标准。实验在新标签页打开，可对照步骤独立复核。',
  `<button id="guideDownload" class="btn">${icon('down')} 下载实验记录模板</button>`)+
 `<div class="guideGrid"><nav class="guideNav panel" aria-label="选择实验">${sidebar()}</nav>
 <article class="guideBody panel block">
 <div class="line spread"><span class="tag mint">实验 0${n+1}　/　${l.time}</span><small id="guideProgress" aria-live="polite"></small></div>
 <h2>${l.q}</h2><p><b>控制条件　</b>${l.fixed}</p>
 <div class="line">${l.id==='robust'?`<button class="btn" id="guideCases">${icon('down')} 下载改写组 JSON</button>`:''}
 ${l.actions.map(([name,url],i)=>`<a href="${url}" target="_blank" rel="noopener" class="btn ${i?'':'primary'}">${name} ${icon('out')}</a>`).join('')}</div>
 <div class="guideSteps">${l.steps.map(([t,d],i)=>`<label><input type="checkbox" data-step="${i}" ${checked.has(stepid(i))?'checked':''}><span><b>${i+1}. ${t}</b>${d}</span></label>`).join('')}</div>
 <details class="guideAnswer"><summary>做完后展开，核对观察结果</summary><p>${l.check}</p><p><b>解释时注意　</b>${l.limit}</p></details>
 <p><b>建议留存　</b>${l.output}</p>
 <div class="line spread"><small>进度仅保存在本浏览器，可取消勾选。</small>
  <a class="ref" href="${next?'#guide/'+next.id:'#home'}">${next?'下一项 · '+next.name:'返回工作台'} ${icon('arrow')}</a></div>
 </article></div>`
 const status=()=>$('#guideProgress',root).textContent='已完成 '+count(l)+' / '+l.steps.length+' 步'
 status()
 if(l.id==='robust')$('#guideCases',root).onclick=()=>dl('fly-variants.json',variants)
 all('[data-step]',root).forEach((input,i)=>input.onchange=()=>{
  if(input.checked)checked.add(stepid(i));else checked.delete(stepid(i))
  try{localStorage.setItem(storage,JSON.stringify([...checked]))}catch{toast('浏览器未允许保存，本次进度仅在当前页面有效。')}
  status();$('.guideNav',root).innerHTML=sidebar()
 })
 $('#guideDownload',root).onclick=()=>{
  const md=[`# 实验 0${n+1}　${l.name}`,l.q,`LexiGraph ${h.version} · WordNet ${h.wordnet} · ${new Date().toISOString().slice(0,10)}`,
   '图谱 HTML 的 SHA-256　'+h.source_sha256,'## 运行前保存本节',
   '我预计……，因为……。出现……时，本次结果将不支持该判断。',l.fixed,
   '- 数据来源与标注依据\n- 纳入、排除与重复样本规则\n- 主指标、比较方向与分母\n- 代码版本、随机种子与其他参数',
   '## 实验步骤',l.steps.map(([t,d])=>`- [ ] **${t}**　${d}`).join('\n'),
   '## 观察记录',sheet(l.columns,l.rows),...(['cross','transformer'].includes(l.id)?crossTables(l):[]),
   '## 反例与局限','样本编号、原始证据和可能解释。哪些观察改变了先前判断？哪些分析是在看到结果后补做的？',
   '## 复现附件',l.output,'记录复算命令或操作、附件名、实际差异和下一次独立验证计划。'].join('\n\n')+'\n'
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}))
  a.download='LexiGraph-'+l.id+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6000)
 }
}
