import {saveExperiment} from './notebook.js'
import {renderFigures} from './figures.js'
import {isPages,api,$,all,esc,icon,title,table,ref,fmt,pct,dl,csv,pos} from './shared.js'

const methods={
 first:['首义基线','取指定词性下的第一个 WordNet 词义，忽略语境。'],
 gloss:['简化 Lesk','只比较定义与语境中不同重合词的个数。'],
 local:['本义加权','加入同义词和例句，按来源加权并在候选中计算 IDF。'],
 extended:['扩展 Lesk','在本义加权基础上加入一跳语义邻居，重新计算 IDF。'],
 fallback:['扩展＋回退','沿用扩展 Lesk，仅在没有重合词时改选首义。'],
 transfer:['跨库词频','从其他外部集统计同词元、同词性的最常见词义。未见时回退首义。'],
 transformer:['Transformer','冻结 MiniLM，将目标语境与每个候选的定义、例句分别编码。取余弦相似度最高的词义。']
}
const keys=Object.keys(methods)
const name=k=>methods[k][0]
const options=keys.map(k=>`<option value="${k}">${name(k)}</option>`).join('')
const pageSize=8
const license=`<a class="ref" target="_blank" rel="noopener" href="https://github.com/SapienzaNLP/wsd-hard-benchmark">Maru 等（2022）ALLamended ↗</a> · <a class="ref" target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0 ↗</a>`
const filters={
 all:['全部实例',()=>true],
 gain:['仅 B 命中',(a,b)=>!a.correct&&b.correct],
 loss:['仅 A 命中',(a,b)=>a.correct&&!b.correct],
 both:['两者命中',(a,b)=>a.correct&&b.correct],
 neither:['均未命中',(a,b)=>!a.correct&&!b.correct],
 disagree:['预测不同',(a,b)=>a.prediction!==b.prediction],
 error:['B 误判',(a,b)=>!b.correct&&b.prediction!==null],
 abstain:['B 弃答',(a,b)=>b.prediction===null],
 tied:['B 最高分并列',(a,b)=>b.tied]
}

function totals(rows,k){
 const n=rows.length,hit=rows.filter(r=>r.results[k].correct).length
 const answered=rows.filter(r=>r.results[k].prediction!==null).length
 return {n,hit,answered,accuracy:[hit,n],coverage:[answered,n],conditional:[hit,answered]}
}

function cell(stats,metric){
 const [a,b]=stats[metric],rate=a/b
 return `<td><strong>${pct(rate)}</strong><small>${a} / ${b}</small>
  <div class="meter" aria-hidden="true"><i style="width:${b?rate*100:0}%"></i></div></td>`
}

function matrix(sets,selected,metric){
 return `<table><thead><tr><th scope="col">数据集</th>${keys.map(k=>`<th scope="col">${name(k)}</th>`).join('')}</tr></thead><tbody>${
  sets.map(s=>`<tr class="${s.id==='demo'?'cxDemo':''} ${s.id===selected?'cxActive':''}">
   <th scope="row"><button data-cross-set="${esc(s.id)}" aria-pressed="${s.id===selected}">${esc(s.name)} ${icon('arrow')}</button>
    <small>保留 ${s.rows.length} / ${s.total}</small></th>
   ${keys.map(k=>cell(totals(s.rows,k),metric)).join('')}</tr>`).join('')
 }</tbody></table>`
}

function uncertainty(set,a,b,scope,part){
 const contrast=scope==='all'&&part==='all'&&set.contrasts.find(c=>
  (c.a===a&&c.b===b)||(c.a===b&&c.b===a))
 const command=`python -B scripts/cross.py --pair ${a} ${b} --scope ${scope} --pos ${part}`
 let message='当前配对或筛选未预先计算区间。可在项目根目录复算各数据集。'
 if(contrast){
  const limits=contrast.interval95_pp
  if(limits){
   const [lo,hi]=contrast.a===a?limits:[-limits[1],-limits[0]]
   message=`<b>95% 配对区间　[${fmt(lo,2)}, ${fmt(hi,2)}] 个百分点</b>　按 ${esc(contrast.groups)} 个目标词分组`
  }else message='目标词组数不足，暂不报告区间。'
 }
 return `<div class="cxInterval"><span>${message}</span>
  <details><summary>区间方法与复算命令</summary>
   <p>保持模型和预测固定，按目标词有放回抽取整组实例，每轮重算 B − A。取 2,000 轮结果的第 2.5 和 97.5 百分位，种子为 42。区间仅供探索，未校正多重比较。可另加 <code>--unit sentence</code> 检查按句抽样的差异。</p>
   <code class="mono">${esc(command)}</code>
  </details></div>`
}

function commonAnswers(rows,a,b){
 const both=rows.filter(r=>[a,b].every(m=>r.results[m].prediction!==null))
 const grouped=new Map()
 for(const row of rows){
  const counter=grouped.get(row.target)||[0,0]
  counter[0]+=Number(row.results[b].correct)-Number(row.results[a].correct)
  counter[1]++
  grouped.set(row.target,counter)
 }
 const macro=100*[...grouped.values()].reduce((sum,[delta,n])=>sum+delta/n,0)/grouped.size
 const hit=k=>both.filter(r=>r.results[k].correct).length
 return `<details id="crossSensitivity"><summary>检查词频和弃答的影响</summary>
  <p>让每个目标词元的权重相同，先在词元内计算命中率差，再平均 ${grouped.size} 个词元。B − A 为 <b>${fmt(macro,2)} 个百分点</b>。上方总体命中率按实例加权，高频词的影响更大。</p>
  <p>两法共同作答 ${both.length} / ${rows.length} 条，A 命中 ${hit(a)} 条（${pct(hit(a)/both.length)}），B 命中 ${hit(b)} 条（${pct(hit(b)/both.length)}）。该子集由两法的作答行为决定，只用于检查弃答的影响。下方区间和检验针对全部纳入的实例。</p></details>`
}

function pairs(set,a,b,counts,scope,part){
 const {rows}=set
 if(!rows.length)return '<p class="tip">该数据集在当前条件下没有实例。请更换数据集、词性或目标词范围。</p>'
 const delta=100*(counts.gain-counts.loss)/rows.length
 const line=(letter,k)=>{
  const {n,hit,answered}=totals(rows,k)
  return `<div><small>${letter} · ${name(k)}</small><strong>${pct(hit/n)}</strong><span>${hit} / ${n} 命中 · ${n-answered} 弃答</span></div>`
 }
 return `<div class="cxScores">${line('A',a)}${line('B',b)}
  <div><small>总体命中率差 · B − A</small><strong>${delta>0?'+':''}${fmt(delta,2)}</strong><span>个百分点</span></div></div>
  ${commonAnswers(rows,a,b)}
  ${uncertainty(set,a,b,scope,part)}
  <div class="cxPairs">${['both','gain','loss','neither'].map(k=>
   `<button data-cross-pair="${k}">${filters[k][0]}<strong>${counts[k]}</strong></button>`).join('')}</div>
  <small>点击计数复核实例。差值等于（仅 B 命中数 − 仅 A 命中数）÷ ${rows.length} × 100，始终计入弃答。</small>`
}

function inference(report,set,a,b,scope,part){
 if(![a,b].includes('transformer')||!set.rows.length)return ''
 if(set.id==='demo')return '<p class="tip">自编样例只作功能复查，未纳入 24 项统计检验。</p>'
 if(scope!=='all'||part!=='all')return '<p class="tip">当前为探索性筛选，全样本的 p 值不适用。按上方复算命令重算该范围内的 24 项检验。多次筛选会增加偶然发现的机会。</p>'
 const t=report.inference.tests.find(x=>x.dataset===set.id&&x.a===(a==='transformer'?b:a))
 if(!t)return ''
 const benefit=t.net_benefit===null?null:(b==='transformer'?1:-1)*t.net_benefit
 return `<div class="cxTest"><div><small>分歧样本净获益率 · B − A</small><strong>${pct(benefit)}</strong></div>
  <div><small>双侧 p</small><strong>${fmt(t.p,5)}</strong></div>
  <div><small>Holm 校正 p · 24 项</small><strong>${fmt(t.p_holm,5)}</strong></div></div>
  <small>净获益率 =（仅 B 命中 − 仅 A 命中）÷ 两者命中状态不同的样本数。以 ${t.groups} 个目标词为组，${t.mode==='exact'?'精确枚举':'随机翻转'} ${t.draws} 次。
  ${t.reject===null?'组数不足。':t.reject?'校正后达到 0.05 阈值，方向看上方命中率差。':'校正后未达到 0.05 阈值，尚不能断言两法相同。'}</small>`
}

function allTests(el,report){
 const tests=report.inference.tests,model=report.transformer
 const names=Object.fromEntries(report.datasets.map(d=>[d.id,d.name]))
 el('#crossTests').innerHTML=table(['外部集','对照基线','差值 / 百分点','仅模型对','仅基线对','组数','双侧 p','Holm p'],
  tests.map(t=>[esc(names[t.dataset]),name(t.a),fmt(t.difference_pp,2),t.gain,t.loss,t.groups,fmt(t.p,5),
   t.reject?'<b>'+fmt(t.p_holm,5)+'</b>':fmt(t.p_holm,5)]))
 el('#crossModel').textContent=model.model+' · '+model.revision+'\n候选得分 SHA-256　'+model.scores_sha256
 el('#crossTestsCSV').onclick=()=>{
  const cols=['dataset','a','b','total','groups','nonzero_groups','gain','loss','difference_pp','net_benefit','mode','draws','extreme','p','p_holm','reject']
  csv('minilm-holm.csv',[[...cols,'unit','seed','alpha','model_revision','scores_sha256','cases_sha256','engine_sha256','attribution'],
   ...tests.map(t=>[...cols.map(k=>t[k]),report.inference.unit,report.inference.seed,report.inference.alpha,
    model.revision,model.scores_sha256,report.cases_sha256,report.engine_sha256,report.attribution])])
 }
}

function verdict(v){
 if(v.prediction===null)return '<span class="tag warm">弃答</span>'
 return v.correct?'<span class="tag mint">命中</span>':'<span class="tag warm">误判</span>'
}

function example(r,a,b){
 const sentence=r.text.split(' ').map((w,i)=>r.token_index!==null&&i>=r.token_index&&i<r.token_index+r.surface.split(' ').length?`<mark>${esc(w)}</mark>`:esc(w)).join(' ')
 const answer=(letter,k)=>{
  const v=r.results[k]
  return `<div><small>${letter} · ${name(k)}</small> ${verdict(v)} ${v.prediction?ref(v.prediction):''}</div>`
 }
 const evidence=keys.map(k=>{
  const v=r.results[k]
  let source=esc(v.overlap.join('、')||'无重合词')
  if(k==='first')source='按词义顺序'
  if(k==='fallback'&&r.results.extended.prediction===null)source='零分回退首义'
  if(k==='transfer')source=v.support?`其他外部集有 ${esc(v.support)} 条同词同词性实例`:'其他外部集未见，回退首义'
  if(k==='transformer')source=v.runner_up?'次选 '+ref(v.runner_up)+' · 余弦差 '+fmt(v.margin,5):'单一候选'
  const score=k==='transfer'?pct(v.score):fmt(v.score)
  return [name(k),ref(v.prediction),verdict(v),score+(v.tied?' · 并列':''),source]
 })
 return `<article>
  <div class="line spread"><h3>${esc(r.target)} <small>${pos[r.pos]}${r.surface?' · 词形 '+esc(r.surface):''} · ${esc(r.candidates)} 个候选</small></h3>
   <small class="mono">${esc(r.id)}</small></div>
  <p class="english" lang="en">${sentence}</p>
  <div class="cxGold">参考词义　${r.gold.map(s=>ref(s)).join('　')}</div>
  <div class="cxAnswers">${answer('A',a)}${answer('B',b)}</div>
  <details><summary>核对七种方法的预测与证据</summary>
   ${r.sense_keys?`<code class="mono">原始词义键　${esc(r.sense_keys.join('　'))}</code>`:''}
   ${table(['方法','预测词义','判定','最高分或占比','证据或规则'],evidence)}
   <small>${r.shared?'其他数据集也有该目标词。':'该目标词仅在这组数据中出现。'}${r.seen_demo?'自编样例中也有这个词。':''} 跨库词频列出最高频义占比。不同方法分数尺度不同。词义编号可打开图谱。</small>
  </details></article>`
}

function saveRows(report,set,rows,a,b,scope,part,filter){
 const header=['dataset','id','target','pos','surface','token_index','text','gold','sense_keys','candidates','seen_demo','shared',
  'method_a','method_b','scope','pos_filter','result_filter',...keys.flatMap(k=>
   ['prediction','correct','score','tied','overlap'].map(field=>k+'_'+field)),'transfer_support','transformer_runner_up','transformer_margin','model_revision','scores_sha256','version','cases_sha256','attribution']
 csv('cross-'+set.id+'.csv',[header,...rows.map(r=>[
  set.id,r.id,r.target,r.pos,r.surface,r.token_index,r.text,r.gold.join(' | '),r.sense_keys?.join(' | '),r.candidates,r.seen_demo,r.shared,
  a,b,scope,part,filter,...keys.flatMap(k=>{
   const v=r.results[k]
   return [v.prediction,v.correct,v.score,v.tied,v.overlap.join(' | ')]
  }),r.results.transfer.support,r.results.transformer.runner_up,r.results.transformer.margin,report.transformer.revision,report.transformer.scores_sha256,report.version,report.cases_sha256,report.attribution
 ])])
}

export async function cross(root,key=''){
 const el=s=>$(s,root)
 root.classList.add('cross')
 root.innerHTML=title('跨数据集验证','在固定样本上比较 MiniLM 与六个基线，分别衡量增益、损失和不确定性。',
  `<a class="btn" href="#guide/transformer" target="_blank" rel="noopener">实验指引 ${icon('out')}</a>`)+
 `<section class="panel block cxDesign" id="crossDesign">
  <div><span class="tag mint">固定算法 · 分集评测</span>
   <h2>先写下可被推翻的假设</h2>
   <p>以 36 句自编样例为参照，在 Senseval-2、Senseval-3、SemEval-2013 和 SemEval-2015 的 4,917 个目标词实例上分别检验。每个实例固定目标词元、词性及所在句。</p>
   <label>研究假设<textarea id="crossHypothesis" maxlength="600" rows="3">在四个外部数据集上，Transformer 的总体命中率都高于首义基线。</textarea></label>
   <div class="line spaced"><button id="crossRun" class="btn primary">运行跨数据集验证 ${icon('arrow')}</button>
    <span id="crossStatus" role="status"></span></div>
   <small>${isPages?'本页读取发布时由 Python 生成的七组预测。可在浏览器中筛选、对照和导出，下载后可用命令行复算。':'首次计算需要一些时间。'}实验记录由你手动保存。</small>
   <details><summary>准备评测自己的算法？先导出无答案输入</summary>
    <p>在查看结果前固定算法和参数。在项目根目录执行下列命令，导出四库全部外部实例。</p>
    <code class="mono">python -B scripts/cross.py --blind inputs.jsonl</code>
    <p>对每个实例独立预测。在无表头的 UTF-8 文件 predictions.tsv 中，每行写入原始 ID、制表符和一个 WordNet 词义编号，弃答写 <code>-</code>。不得只提交能答出的部分。</p>
    <code class="mono">python -B scripts/cross.py --predictions predictions.tsv --baseline first</code>
    <p>若已在这些实例上调参，请另选留出集验证。新样本可按<a class="ref" href="#study/custom" target="_blank" rel="noopener">自编样本格式</a>保存后，单独运行 <code class="mono">python -B scripts/cross.py --extra cases.json</code> 复核六个基线。要加入第七组，按 Transformer 研究方案为自有样本单独计算得分。</p>
   </details>
  </div>
  <div><h2>七种方法使用同一批实例</h2>
   <dl>${keys.map(k=>`<div><dt>${name(k)}</dt><dd>${methods[k][1]}</dd></div>`).join('')}</dl>
   <small>MiniLM 使用预先计算并校验的候选得分，不在网页中训练。简化、本义加权和扩展三种方法在没有重合词时弃答。正分并列按 WordNet 顺序选义。当前评测集的标签只用于评分，命中任一参考词义即得分。</small>
  </div>
 </section>
 <div id="crossResults" hidden>
  <section class="panel block">
   <div class="line spread"><h2>分集结果</h2>
    <div class="line"><button class="ref" id="crossEdit">重新设计</button>
     <button class="btn" id="crossNotebook">保存到实验记录</button>
     <button class="btn" id="crossJSON">${icon('down')} 导出完整 JSON</button></div></div>
   <small>记录当前选定的配对、筛选、错例编号和手填假设。完整原句及全部算法结果请另存 JSON。</small>
   <p class="tip" id="crossQuestion"></p>
   <div class="cxControls">
    <label>目标词范围<select id="crossScope"><option value="all">全部实例</option><option value="unseen">外部集剔除与自编样例同词的实例</option><option value="unique">各集剔除所有跨集同词</option><option value="supported">跨库词频 · 训练中见过</option><option value="unsupported">跨库词频 · 训练中未见</option></select></label>
    <label>词性<select id="crossPos"><option value="all">全部词性</option>${['n','v','a','r'].map(p=>`<option value="${p}">${pos[p]}</option>`).join('')}</select></label>
    <label>矩阵指标<select id="crossMetric"><option value="accuracy">总体命中率</option><option value="coverage">覆盖率</option><option value="conditional">作答命中率</option></select></label>
   </div>
   <small class="cxSwipe">左右滑动矩阵，查看全部七种方法。</small>
   <div id="crossMatrix" tabindex="0" role="region" aria-label="七种方法分集对照"></div>
   <small id="crossExplain"></small>
   <div id="crossFigures"></div>
   <details><summary>如何解释差异与复算结果？</summary>
    <p>同词按目标词元判断，忽略词性，先在未筛选的全集判断。剔除同词后样本组成会变化，不能把分数变化全部归因于语境。一个句子可能含多个实例，分数仅描述本批样本。</p>
    <p>跨库词频每轮留出一个外部集，用其余三组的标注估计频率。预测自编样例时使用四组外部标注。多参考实例的一票在参考义之间均分。训练中见过要求词元和词性同时匹配。筛选只改变计分范围，训练数据保持不变。</p>
    <p>完整 JSON 始终含全部数据集、全部方法与运行前假设，不受页面筛选影响。将文件放到项目根目录，执行下列命令核对。</p>
    <code class="mono">python -B scripts/cross.py --verify cross-report.json</code>
    <p class="mono" id="crossHashes"></p>
   </details>
  </section>
  <section class="panel block spaced" id="crossPair">
   <div class="line spread"><h2>配对比较</h2><button class="ref" data-cross-jump="#crossResults">返回矩阵</button></div>
   <div class="cxControls spaced">
    <label>数据集<select id="crossDataset"></select></label>
    <label>对照 A<select id="crossA">${options}</select></label>
    <label>比较 B<select id="crossB">${options}</select></label>
   </div>
   <p class="muted" id="crossSample"></p>
   <div id="crossCounts" aria-live="polite"></div>
   <div id="crossInference"></div>
   <details class="cxMethods"><summary>Transformer 与六个基线的全部 24 项检验</summary>
    <p>固定四库全样本，比较方向为 Transformer 减去各基线。按目标词分组，组内一起交换两法的命中标记。双侧检验以组间独立且组内差值在零假设下可翻转为前提。Holm 在这 24 项内校正，阈值 0.05。自编样本和后来选择的子集不计入。</p>
    <button id="crossTestsCSV" class="btn">导出 24 项检验 CSV</button>
    <div id="crossTests"></div>
    <p class="mono" id="crossModel"></p>
    <a class="ref" href="#guide/transformer" target="_blank" rel="noopener">查看模型复现与敏感性分析指引 ↗</a>
   </details>
  </section>
  <section class="panel block spaced" id="crossReview">
   <div class="line spread"><h2>逐例复核</h2><button class="btn" id="crossCSV">${icon('down')} 导出筛选结果 CSV</button></div>
   <p class="muted" id="crossSelection"></p>
   <div class="line">
    <select id="crossFilter" aria-label="按配对判定筛选"></select>
    <input id="crossSearch" type="search" aria-label="查找目标词或样本编号" placeholder="查找目标词或样本编号" maxlength="120">
    <button class="ref" id="crossClear">清除逐例筛选</button>
   </div>
   <p class="muted">上方两项只影响实例列表和 CSV。CSV 包含当前数据集筛选后所有页的七种预测。</p>
   <div class="line spread" id="crossPager"><b id="crossRange" aria-live="polite"></b><div class="line">
    <button class="btn" id="crossPrev">上一页</button><button class="btn" id="crossNext">下一页</button>
   </div></div>
   <div id="crossCases"></div>
   <div class="line spread"><button class="ref" data-cross-jump="#crossPair">返回配对比较</button><div class="line">
    <button class="btn" id="cxBack">上一页</button><button class="btn" id="cxMore">下一页</button>
   </div></div>
  </section>
 </div>
 <p class="cxSource">外部数据取自 ${license}，仅限非商业使用。按原数据集分组，将词义键映射至 WordNet 3.0。自编样例单列，不与外部集合并计分。</p>`

 const design=el('#crossDesign'),run=el('#crossRun'),status=el('#crossStatus'),question=el('#crossHypothesis')
 const results=el('#crossResults'),scope=el('#crossScope'),part=el('#crossPos'),metric=el('#crossMetric')
 const dataset=el('#crossDataset'),left=el('#crossA'),right=el('#crossB'),filter=el('#crossFilter'),search=el('#crossSearch')
 let report,sets,selected,a,b,matching=[],page=0
 function renderPage(){
  const start=page*pageSize,items=matching.slice(start,start+pageSize)
  el('#crossRange').textContent=matching.length?`${start+1}–${start+items.length} / ${matching.length} 条`:'0 条'
  el('#crossPrev').disabled=el('#cxBack').disabled=!page
  el('#crossNext').disabled=el('#cxMore').disabled=start+items.length>=matching.length
  el('#crossCSV').disabled=!matching.length
  el('#crossCases').innerHTML=items.length?items.map(r=>example(r,a,b)).join(''):'<p class="tip">当前条件下没有实例，请检查数据集、范围、词性和逐例筛选。</p>'
 }
 function review(){
  const q=search.value.trim().toLowerCase(),match=filters[filter.value][1]
  matching=selected.rows.filter(r=>match(r.results[a],r.results[b])&&
   (!q||r.target.toLowerCase().includes(q)||r.id.toLowerCase().includes(q)))
  page=0
  renderPage()
 }
 function clear(){
  filter.value='all'
  search.value=''
  review()
 }
 function compare(){
  selected=sets.find(s=>s.id===dataset.value)
  a=left.value;b=right.value
  const group=scope.selectedOptions[0].text+' · '+part.selectedOptions[0].text
  const supported=selected.rows.filter(r=>r.results.transfer.support>0).length
  const multigold=selected.rows.filter(r=>r.gold.length>1).length
  el('#crossSample').textContent=`${group}　保留 ${selected.rows.length} 个实例，其中 ${supported} 个在跨库训练中见过，${multigold} 个含多个参考词义。`
  el('#crossSelection').textContent=`${selected.name} · ${group}　A · ${name(a)}　B · ${name(b)}`
  const counts={}
  filter.replaceChildren(...Object.entries(filters).map(([k,[label,match]])=>{
   counts[k]=selected.rows.filter(r=>match(r.results[a],r.results[b])).length
   return new Option(label+' · '+counts[k],k)
  }))
  el('#crossCounts').innerHTML=pairs(selected,a,b,counts,scope.value,part.value)
  el('#crossInference').innerHTML=inference(report,selected,a,b,scope.value,part.value)
  all('[data-cross-pair]',root).forEach(btn=>btn.onclick=()=>{
   search.value=''
   filter.value=btn.dataset.crossPair
   review()
   el('#crossReview').scrollIntoView({block:'start'})
  })
  clear()
 }
 function drawMatrix(){
  el('#crossMatrix').innerHTML=matrix(sets,dataset.value,metric.value)
  renderFigures(el('#crossFigures'),{...report,datasets:sets,methods:keys,metric:metric.value,scope:scope.value,pos:part.value})
  const help={accuracy:'总体命中率 = 命中数 / 全部实例数，弃答计未命中。',coverage:'覆盖率 = 作答数 / 全部实例数。',conditional:'作答命中率 = 命中数 / 作答数。请同时核对覆盖率。'}
  el('#crossExplain').textContent=help[metric.value]+'分母为零时显示横线。点击数据集名称查看配对结果。'
  all('[data-cross-set]',root).forEach(btn=>btn.onclick=()=>{
   dataset.value=btn.dataset.crossSet
   dataset.onchange()
   el('#crossPair').scrollIntoView({block:'start'})
  })
 }
 function update(){
  const keep={all:()=>true,unseen:r=>!r.seen_demo,unique:r=>!r.shared,
   supported:r=>r.results.transfer.support>0,unsupported:r=>r.results.transfer.support===0}[scope.value]
  sets=report.datasets.map(s=>({...s,total:s.rows.length,rows:s.rows.filter(r=>
   (part.value==='all'||r.pos===part.value)&&keep(r))}))
  drawMatrix()
  compare()
 }
 scope.onchange=part.onchange=update
 metric.onchange=drawMatrix
 dataset.onchange=()=>{drawMatrix();compare()}
 left.onchange=()=>{if(left.value===right.value)right.value=a;compare()}
 right.onchange=()=>{if(left.value===right.value)left.value=b;compare()}
 filter.onchange=search.oninput=review
 el('#crossClear').onclick=clear
 el('#crossPrev').onclick=()=>{page--;renderPage()}
 el('#crossNext').onclick=()=>{page++;renderPage()}
 el('#cxBack').onclick=()=>{page--;renderPage();el('#crossPager').scrollIntoView()}
 el('#cxMore').onclick=()=>{page++;renderPage();el('#crossPager').scrollIntoView()}
 all('[data-cross-jump]',root).forEach(btn=>btn.onclick=()=>el(btn.dataset.crossJump).scrollIntoView())
 el('#crossCSV').onclick=()=>saveRows(report,selected,matching,a,b,scope.value,part.value,filter.value)
 el('#crossNotebook').onclick=()=>saveExperiment({report,selected,a,b,scope:scope.value,pos:part.value,metric:metric.value})
 el('#crossJSON').onclick=()=>dl('cross-report.json',report)
 el('#crossEdit').onclick=()=>{
  results.hidden=true
  design.hidden=false
  status.textContent=''
  question.focus()
 }
 run.onclick=async()=>{
  run.disabled=question.disabled=true
  status.textContent=isPages?'正在加载七组预测…':'正在计算七组预测，请稍候…'
  try{
   const data=await api('cross')
   if(!root.isConnected)return
   if(data.format!=='lexigraph-cross-v1')throw Error('报告格式与页面不一致，请刷新后重试。')
   report={...data,hypothesis:question.value}
   el('#crossQuestion').textContent='运行前假设　'+(report.hypothesis.trim()||'未填写')
   el('#crossHashes').textContent=`LexiGraph ${report.version} · WordNet ${report.wordnet}\n样本 SHA-256　${report.cases_sha256}\n算法 SHA-256　${report.engine_sha256}\n词库 HTML SHA-256　${report.source_sha256}`
   dataset.replaceChildren(...report.datasets.map(s=>new Option(s.name,s.id)))
   dataset.value=report.datasets.some(s=>s.id===key)?key:'senseval2'
   scope.value=part.value='all'
   metric.value='accuracy'
   left.value='first';right.value='transformer'
   allTests(el,report)
   update()
   design.hidden=true
   results.hidden=false
   root.scrollIntoView({block:'start'})
  }catch(e){status.textContent='未能完成验证。'+e.message+' 请刷新页面后重试。'}
  finally{run.disabled=question.disabled=false}
 }
}
