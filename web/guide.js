import {$,all,icon,title,toast} from './shared.js'

const lessons=[
 {id:'bank',name:'多义词与关系',time:'5 分钟',q:'同一个 bank，为什么会连到不同的概念？',
  fixed:'固定拼写、词性、两层深度和默认关系，只切换词义。',
  actions:[['查 bank 的河岸义','/atlas?sense=bank.n.01'],['查看两条语境','#wsd'],['练习寻路','#quest']],
  steps:[
   ['先猜含义','读 the river reached the bank 和 deposit money at the bank。先写下两个 bank 分别指什么。'],
   ['找到上位词','在图谱右侧查看释义，展开“语义关系”中的上位词，记下词义编号。回到中心词，用右箭头切换到第二义，再查一次。'],
   ['只看一种关系','点击图例中的上位词，比较 1 层和 2 层。恢复默认关系，导出两张图。记录里写清每张图选的是哪一义。']],
  check:'河岸 bank.n.01 的上位词是 slope，金融机构 depository_financial_institution.n.01 的上位词是 financial institution。图中的同义表达可能属于同一个词义集合。',
  limit:'当层数和筛选条件不同时，图上节点数无法直接比较。试着说明为什么 wet 与 dry 有反义关系，却没有名词或动词的层级相似度。',
  output:'两张同深度图谱和两条上位词关系，附英文释义。'},
 {id:'lesk',name:'消歧对照实验',time:'15 分钟',q:'加入语境后，哪些句子反而答错了？',
  fixed:'同一批样本、相同目标词和词性。唯一变化是选择词义的方法。',
  actions:[['运行对照实验','#study'],['自编标注','#study/custom'],['复核 fly 的误判','#wsd/case27']],
  steps:[
   ['先写下假设','首义基线只取指定词性下的第一义。预测扩展 Lesk 在什么情况下会胜出，再运行 36 句教学样例。'],
   ['逐句核查分歧','点“仅首义命中”，检查 mouse 和 fly。前者没有重合词，后者命中了 pass。打开对应释义，解释为什么证据会误导。'],
   ['换一批语境复算','下载完整实验 JSON。再用自编模式为两个新词各写两句，独立标注后运行。把 JSON 交给另一人导入并重算，核对逐行预测。']],
  check:'内置样例中，首义命中 16/36，扩展 Lesk 命中 34/36。20 句只有 Lesk 答对，2 句只有首义答对。扩展方法有 1 次弃答，计入总体分母。',
  limit:'这些例句为演示而编写，结果不能外推。记录自编语料来源和分歧，按目标词隔离调试集与测试集，避免同词的近似句泄漏。',
  output:'原始样本、实验 JSON、逐句 CSV 和一条失败原因。'},
 {id:'pairs',name:'相似度与人工评分',time:'15 分钟',q:'换一种选义方法，模型排序会更接近人工判断吗？',
  fixed:'先固定结构信息量和 Lin 指标，保持词对交集不变，只比较首义与最高 Lin。',
  actions:[['双词比较','/atlas?page=pair'],['同样本四组对照','/atlas?page=paired'],['导入自己的词对','/atlas?page=batch']],
  steps:[
   ['手算一个例子','比较 dog.n.01 与 cat.n.01，数出经过共同上位词的最短层级距离 d。用 1 / (d + 1) 复核 Path。'],
   ['检查哪些样本被排除','在同样本对照中选 SimLex-999。核对四组共同覆盖的词对数，导出结果，按词性和排除原因分组。'],
   ['比较名次','选择 Lin 指标，将首义与最高 Lin 的结构信息量设置配对比较。记录两组 Spearman ρ 及 Δρ，点击估计区间，查看改选词义的实例。']],
  check:'dog 与 cat 的层级距离为 4，Path 为 0.2。四组设置在 703 个共同词对上比较，含 666 个名词对和 37 个动词对。',
  limit:'ρ 衡量排序相关性。最高 Lin 选取最相似的组合，不能据此断言该词义适合具体句子。重复出现的单词也会影响抽样独立性。',
  output:'四组 CSV、共同样本数、两组 ρ、Δρ、区间和改选词义的例子。'},
 {id:'spread',name:'扩散与截断',time:'10 分钟',q:'多走两步，排名变化来自哪里？',
  fixed:'起点 forest.n.01，全部有向指针，重启概率 25%，先固定节点上限 750。',
  actions:[['从森林出发','#diffuse/forest.n.01'],['查看森林图谱','/atlas?sense=forest.n.01']],
  steps:[
   ['保存两层结果','点击计算扩散，记录节点、边和前五名，选择一项查看最短路径。导出排名和 JSON。'],
   ['只改变深度','改为 4 层再算，记录有无截断。比较前五名交集，记录排名进出的词义。'],
   ['单独检查上限','保持 4 层与 25%，将上限调到 2500。检查是否仍有截断，记录概率总和和末轮残差。']],
  check:'两层的子图有 234 个词义、488 条边。四层触及默认 750 节点上限，此时范围与截断会同时影响排名。',
  limit:'概率质量接近 1 只能核对数值过程。扩散分数描述给定子图内的关联强度，不能代替人工相似度。',
  output:'三个配置的 JSON 和前五名变化表，逐项注明是否截断。'},
 {id:'network',name:'全网结构对照',time:'10 分钟',q:'加上更多关系后，原来分离的概念群会怎样变化？',
  fixed:'固定 WordNet 的全部词义和无向去重规则，改变纳入的指针类型。',
  actions:[['两种连边规则','/atlas?page=net'],['图谱实验记录','/atlas?page=log']],
  steps:[
   ['预测变化方向','写下新增边后，连通分量数可能增加、减少还是不变。区分孤立节点和一般分量。'],
   ['读取统计','查看分类层级图与全关系图的节点数、边数、分量数和三角形数，下载对照 CSV。'],
   ['寻找机制','切换投影，选择一个度数较高的词义，查看其具体关系。记录一个能连接不同概念群的非层级关系。']],
  check:'两张图都保留 117,659 个词义。分类层级图有 97,666 条无向边，全关系图有 183,789 条。分量数由 22,318 降到 1,377。',
  limit:'原始有向指针、无向去重边和局部可见连线的计数口径不同。图上只显示一部分邻居。',
  output:'投影对照 CSV、一张局部图和一个关于分量变化的解释。'},
 {id:'class',name:'盲评与独立判断',time:'20 分钟',q:'人和模型最容易在哪些词对上产生分歧？',
  fixed:'教师与学生连接同一服务，记录题目、样本量、评分范围和缺失处理。先独立评分，再看模型。',
  actions:[['进入盲评课堂','#class'],['导入班级均分','/atlas?page=batch']],
  steps:[
   ['组织一轮评分','教师在可信局域网用“启动课堂.cmd”启动服务。创建 5 道题，只分享学生链接和邀请码。单人演练用不同浏览器配置。'],
   ['独立作答后收卷','请参与者用昵称独立判断相似度，不看模型。教师收卷，查看提交量、均值、分歧和缺失。确认完成后再公布，公布后无法重开。'],
   ['回导班级均分','导出班级均分 CSV，在图谱实验室的批量评测中导入。先核对可评测数量，再比较模型与班级排序。']],
  check:'若 3 位参与者各答完 5 题，原始评分共 15 个，均分表应有 5 个词对。样本过少或分数恒定时，相关系数可能无定义。',
  limit:'不要在共享设备留下教师凭证。只分享经许可且去标识的汇总结果，模拟评分应明确标注。',
  output:'去标识均分表、实际作答人数、一个高分歧词对及其可能解释。'}
]

const storage='lexigraph.guide.3.1'
let checked=new Set()
try{const a=JSON.parse(localStorage.getItem(storage));if(Array.isArray(a))checked=new Set(a)}catch{}
const count=l=>l.steps.filter((_,i)=>checked.has(l.id+i)).length
export function guide(root,key,h){
 const l=lessons.find(x=>x.id===key)||lessons[0],n=lessons.indexOf(l)
 const next=lessons[n+1]
 const stepid=i=>l.id+i
 const sidebar=()=>lessons.map((x,i)=>`<a href="#guide/${x.id}" ${l===x?'aria-current="page"':''}><b>0${i+1}</b><span>${x.name}<small>${x.time} · ${count(x)} / 3 步</small></span>${count(x)===3?'<strong>✓</strong>':''}</a>`).join('')
 root.innerHTML=title('实验指引','任选一个问题，从预测、操作到复核。勾选仅记录自己的进度，实验将在新标签页打开。',
  `<button id="guideDownload" class="btn">${icon('down')} 下载实验记录模板</button>`)+
 `<div class="guideGrid"><nav class="guideNav panel" aria-label="选择实验">${sidebar()}</nav>
 <article class="guideBody panel block">
 <div class="line spread"><span class="tag mint">实验 0${n+1}　/　${l.time}</span><small id="guideProgress" aria-live="polite"></small></div>
 <h2>${l.q}</h2><p><b>控制条件　</b>${l.fixed}</p>
 <div class="line">${l.actions.map(([name,url],i)=>`<a href="${url}" target="_blank" rel="noopener" class="btn ${i?'':'primary'}">${name} ${icon('out')}</a>`).join('')}</div>
 <div class="guideSteps">${l.steps.map(([t,d],i)=>`<label><input type="checkbox" data-step="${i}" ${checked.has(stepid(i))?'checked':''}><span><b>${i+1}. ${t}</b>${d}</span></label>`).join('')}</div>
 <details class="guideAnswer"><summary>做完后展开，核对观察结果</summary><p>${l.check}</p><p><b>解释时注意　</b>${l.limit}</p></details>
 <p><b>建议提交　</b>${l.output}</p>
 <div class="line spread"><small>进度仅保存在本浏览器，可取消勾选。</small>
  <a class="ref" href="${next?'#guide/'+next.id:'#home'}">${next?'下一项 · '+next.name:'返回工作台'} ${icon('arrow')}</a></div>
 </article></div>`
 const status=()=>$('#guideProgress',root).textContent='已完成 '+count(l)+' / 3 步'
 status()
 all('[data-step]',root).forEach((input,i)=>input.onchange=()=>{
  if(input.checked)checked.add(stepid(i));else checked.delete(stepid(i))
  try{localStorage.setItem(storage,JSON.stringify([...checked]))}catch{toast('浏览器未允许保存，本次进度仅在当前页面有效。')}
  status();$('.guideNav',root).innerHTML=sidebar()
 })
 $('#guideDownload',root).onclick=()=>{
  const md=[`# 实验 0${n+1}　${l.name}`,l.q,`LexiGraph ${h.version} · WordNet ${h.wordnet} · ${new Date().toISOString().slice(0,10)}`,
   '图谱 HTML 的 SHA-256　'+h.source_sha256,'## 研究假设与可推翻它的观察','（运行前填写）','## 样本与控制条件',l.fixed,
   '数据来源、标注方法、纳入及排除条件、有效样本数、随机种子','## 实验过程与证据',
   ...l.steps.map(([t,d],i)=>`### ${i+1}. ${t}\n\n${d}\n\n实际观察与附件文件名　`),
   '## 结论、反例与局限','哪些结果支持或削弱假设？还有哪些可能解释？如何独立验证？','## 复现附件',l.output].join('\n\n')+'\n'
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}))
  a.download='LexiGraph-'+l.id+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6000)
 }
}
