import {saveExperiment,readCrossEntry,sampleDigest} from './notebook.js'
import {renderFigures} from './figures.js'
import {isPages,api,$,all,esc,icon,title,table,ref,fmt,pct,dl,csv,pos,toast} from './shared.js'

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
 miss:['B 未命中（含弃答）',(a,b)=>!b.correct],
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
 return `<article data-instance="${esc(r.id)}" tabindex="-1">
  <div class="line spread"><h3>${esc(r.target)} <small>${pos[r.pos]}${r.surface?' · 词形 '+esc(r.surface):''} · ${esc(r.candidates)} 个候选</small></h3>
   <small class="mono">${esc(r.id)}</small></div>
  <p class="english" lang="en">${sentence}</p>
  <div class="cxGold">参考词义　${r.gold.map(s=>ref(s)).join('　')}</div>
  <div class="cxAnswers">${answer('A',a)}${answer('B',b)}</div>
  <div class="line cxActions">
   <a class="ref" target="_blank" rel="noopener" href="#wsd/cross?id=${encodeURIComponent(r.id)}">复核与改写语境 ${icon('out')}</a>
   <button class="ref" data-share-case="${esc(r.id)}">分享此例</button>
  </div>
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

const lemma=value=>value.trim().toLowerCase().replace(/\s+/g,'_')
function wordView(data,p){
 const word=p.get('target')||'',part=p.get('pos')||'all'
 const b=p.get('b')==='transformer'?'transformer':'extended'
 const disagree=b==='transformer'&&p.get('filter')==='disagree'
 if(!lemma(word)||word.length>120||/[\x00-\x1f]/.test(word))throw Error('请提供有效的目标词。')
 const groups=data.datasets.map(set=>{
  const rows=set.rows.filter(r=>(part==='all'||part===r.pos)&&lemma(r.target)===lemma(word))
  return {id:set.id,n:rows.length,errors:rows.filter(r=>disagree?r.results.first.prediction!==r.results[b].prediction:!r.results[b].correct).length}
 }).filter(g=>g.n)
 // Prefer real annotated examples, then groups with the most model errors.
 const top=groups.sort((x,y)=>Number(x.id==='demo')-Number(y.id==='demo')||y.errors-x.errors||y.n-x.n)[0]
 return {set:top?.id||'senseval2',scope:'all',pos:part,metric:'accuracy',a:'first',b,
  filter:top?.errors?(disagree?'disagree':'miss'):'all',query:word,exact:true}
}

function initialView(key,data){
 const [route,query]=key.split('?'),p=new URLSearchParams(query)
 if(route==='word')return wordView(data,p)
 if(route==='replay'){
  const {saved:s,params:m}=readCrossEntry(p.get('entry'))
  const v=m['逐例复核']??{v:1,filter:'all',query:'',page:0,exact:false}
  if(v.v!==1||typeof v.query!=='string'||v.query.length>120||typeof v.exact!=='boolean'||
      !Number.isInteger(v.page)||v.page<0||v.page>5000)throw Error('无法识别该版本的逐例筛选。')
  const id=p.get('id')
  if(id&&!s.losses.includes(id))throw Error('该编号不在本条记录的反例中。')
  return {set:s.set,scope:m['范围'],pos:m['词性'],metric:m['矩阵指标'],a:s.a,b:s.b,
   filter:id?'loss':v.filter,query:id?'':v.query,page:id?0:v.page,exact:!id&&v.exact,id,
   expected:s,parameters:m,hypothesis:s.initial}
 }
 if(route==='view'){
  const fields=['v','set','scope','pos','metric','a','b','filter','id','n','hash','version']
  if(p.get('v')!=='1'||[...p.keys()].some(k=>!fields.includes(k)||p.getAll(k).length!==1)||
     !/^\d{1,4}$/.test(p.get('n'))||!/^([a-f0-9]{64})?$/.test(p.get('hash')||'')||
     (p.has('id')&&!/^[a-z0-9.]{1,80}$/.test(p.get('id')))||
     !/^\d+\.\d+\.\d+$/.test(p.get('version')))throw Error('此分享链接无效或版本不兼容。')
  return {set:p.get('set'),scope:p.get('scope'),pos:p.get('pos'),metric:p.get('metric'),a:p.get('a'),b:p.get('b'),
   filter:p.get('filter'),id:p.get('id'),expected:{n:Number(p.get('n')),sampleHash:p.get('hash'),version:p.get('version')}}
 }
}

async function verifyView(view,report,selected){
 const {expected:s,parameters:m,a,b}=view,rows=selected.rows
 const digest=await sampleDigest(rows)
 const notes=[m?'已从本机记录恢复':'已打开公开对照']
 const warnings=[]
 if(s.n!==rows.length)warnings.push(`分母从 ${s.n} 变为 ${rows.length}`)
 else notes.push('分母 '+s.n+' 一致')
 if(!s.sampleHash||!digest)warnings.push('样本指纹不可用')
 else if(s.sampleHash!==digest)warnings.push('样本指纹不符')
 else notes.push('样本指纹一致')
 if(s.version!==report.version)warnings.push('程序版本已变化')
 if(m){
  const left=totals(rows,a),right=totals(rows,b)
  const losses=rows.filter(r=>filters.loss[1](r.results[a],r.results[b])).map(r=>r.id)
  if(left.hit!==s.hitA||right.hit!==s.hitB||left.answered!==s.answeredA||right.answered!==s.answeredB||
    JSON.stringify(losses)!==JSON.stringify(s.losses))warnings.push('命中、作答计数或反例有变化')
  else notes.push('计数与反例一致')
  if(m['算法 SHA-256']!==report.engine_sha256)warnings.push('算法版本有变化')
  if(m['词库数据 SHA-256']?m['词库数据 SHA-256']!==report.lexicon_sha256:m['词库 SHA-256']!==report.source_sha256)
   warnings.push(m['词库数据 SHA-256']?'词库数据有变化':'词库 HTML 有变化')
  if(m['模型版本']!==report.transformer.revision||m['预测 SHA-256']!==report.transformer.predictions_sha256)
   warnings.push('模型或预测有变化')
 }
 return {notes,warnings}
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
     <button class="btn" id="crossShare">分享对照</button>
     <button class="btn" id="crossNotebook">保存到实验记录</button>
     <button class="btn" id="crossJSON">${icon('down')} 导出完整 JSON</button></div></div>
   <small>本机记录保留配对、筛选、搜索词和原假设。分享链接只带公开条件与样本校验信息。完整结果请另存 JSON。</small>
   <div id="crossRestore" role="status" hidden></div>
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
   <div class="line spread"><h2>逐例复核</h2><div class="line">
    <button class="ref" id="crossSaveView">保存当前视图到实验记录</button>
    <button class="btn" id="crossCSV">${icon('down')} 导出筛选结果 CSV</button></div></div>
   <p class="muted" id="crossSelection"></p>
   <div id="crossWord" hidden></div>
   <div class="line">
    <select id="crossFilter" aria-label="按配对判定筛选"></select>
    <input id="crossSearch" type="search" aria-label="查找目标词或样本编号" placeholder="查找目标词或样本编号" maxlength="120">
    <button class="ref" id="crossClear">清除逐例筛选</button>
   </div>
   <p class="muted">逐例筛选只改变列表与 CSV。本机记录保留搜索词，分享链接不包含搜索词。点击词义编号可打开图谱。</p>
   <div class="line spread" id="crossPager"><b id="crossRange" aria-live="polite"></b><div class="line">
    <button class="btn" id="crossPrev">上一页</button><button class="btn" id="crossNext">下一页</button>
   </div></div>
   <div id="crossCases"></div>
   <div class="line spread"><button class="ref" data-cross-jump="#crossPair">返回配对比较</button><div class="line">
    <button class="btn" id="cxBack">上一页</button><button class="btn" id="cxMore">下一页</button>
   </div></div>
  </section>
 </div>
 <dialog id="crossLink" aria-labelledby="crossLinkTitle">
  <h2 id="crossLinkTitle">分享公开对照</h2>
  <p>链接包含公开数据的筛选条件、样本数和可用的样本指纹。分享单例时还包含该例编号。假设、笔记和搜索词均留在本机。</p>
  <input type="text" id="crossURL" aria-label="分享链接" readonly>
  <div class="line spread"><button class="btn" id="crossClose">关闭</button><button class="btn primary" id="crossCopy">复制链接</button></div>
  <small role="status" id="crossCopied"></small>
 </dialog>
 <p class="cxSource">外部数据取自 ${license}，仅限非商业使用。按原数据集分组，将词义键映射至 WordNet 3.0。自编样例单列，不与外部集合并计分。</p>`

 const design=el('#crossDesign'),run=el('#crossRun'),status=el('#crossStatus'),question=el('#crossHypothesis')
 const results=el('#crossResults'),scope=el('#crossScope'),part=el('#crossPos'),metric=el('#crossMetric')
 const dataset=el('#crossDataset'),left=el('#crossA'),right=el('#crossB'),filter=el('#crossFilter'),search=el('#crossSearch')
 const restored=el('#crossRestore'),wordBox=el('#crossWord'),share=el('#crossLink'),url=el('#crossURL')
 let report,sets,selected,a,b,matching=[],page=0,exact=false
 function wordCounts(){
  wordBox.hidden=!exact
  if(!exact)return
  const target=lemma(search.value)
  const groups=sets.map(s=>{
   const rows=s.rows.filter(r=>lemma(r.target)===target)
   const miss=rows.filter(r=>!r.results[b].correct).length
   return {s,n:rows.length,miss}
  }).filter(g=>g.n)
  wordBox.innerHTML=groups.length?`<small>精确匹配 ${esc(search.value)}，各库显示 B 未命中数 / 同词实例数。矩阵与配对按当前范围内所有目标词计分。</small>
   <div class="line">${groups.map(({s,n,miss})=>`<button class="chip" data-same-word="${esc(s.id)}" aria-pressed="${selected.id===s.id}">${esc(s.name)} · ${miss} / ${n}</button>`).join('')}</div>`:
   '<small>固定语料中未找到这个词与词性的组合。可换用词典原形，或前往<a class="ref" href="#study/custom">自有语料</a>。</small>'
  all('[data-same-word]',wordBox).forEach(btn=>btn.onclick=()=>{
   const word=search.value
   dataset.value=btn.dataset.sameWord
   dataset.onchange()
   search.value=word
   exact=true
   review()
  })
 }
 function renderPage(){
  const start=page*pageSize,items=matching.slice(start,start+pageSize)
  restored.querySelector('button')?.remove()
  el('#crossRange').textContent=matching.length?`${start+1}–${start+items.length} / ${matching.length} 条`:'0 条'
  el('#crossPrev').disabled=el('#cxBack').disabled=!page
  el('#crossNext').disabled=el('#cxMore').disabled=start+items.length>=matching.length
  el('#crossCSV').disabled=!matching.length
  el('#crossCases').innerHTML=items.length?items.map(r=>example(r,a,b)).join(''):'<p class="tip">当前条件下没有实例，请检查数据集、范围、词性和逐例筛选。</p>'
 }
 function review(){
  const q=search.value.trim().toLowerCase(),match=filters[filter.value][1]
  matching=selected.rows.filter(r=>match(r.results[a],r.results[b])&&
   (exact?lemma(r.target)===lemma(q):!q||r.target.toLowerCase().includes(q)||r.id.toLowerCase().includes(q)))
  page=0
  wordCounts()
  renderPage()
 }
 function clear(){
  exact=false
  filter.value='all'
  search.value=''
  review()
 }
 function compare(){
  restored.hidden=true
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
   exact=false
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
 metric.onchange=()=>{restored.hidden=true;drawMatrix()}
 dataset.onchange=()=>{drawMatrix();compare()}
 left.onchange=()=>{if(left.value===right.value)right.value=a;compare()}
 right.onchange=()=>{if(left.value===right.value)left.value=b;compare()}
 filter.onchange=review
 search.oninput=()=>{exact=false;review()}
 el('#crossClear').onclick=clear
 el('#crossPrev').onclick=()=>{page--;renderPage()}
 el('#crossNext').onclick=()=>{page++;renderPage()}
 el('#cxBack').onclick=()=>{page--;renderPage();el('#crossPager').scrollIntoView()}
 el('#cxMore').onclick=()=>{page++;renderPage();el('#crossPager').scrollIntoView()}
 all('[data-cross-jump]',root).forEach(btn=>btn.onclick=()=>el(btn.dataset.crossJump).scrollIntoView())
 el('#crossCSV').onclick=()=>saveRows(report,selected,matching,a,b,scope.value,part.value,filter.value)
 el('#crossSaveView').onclick=el('#crossNotebook').onclick=()=>saveExperiment({report,selected,a,b,scope:scope.value,pos:part.value,metric:metric.value,
  view:{v:1,filter:filter.value,query:search.value,page,exact}})
 async function shareView(id){
  // Build from published rows and controlled enums only. Never reuse the query
  // string, URL hash, free text or notebook ID from a previous navigation.
  const rows=selected.rows
  const params=new URLSearchParams({v:1,set:selected.id,scope:scope.value,pos:part.value,metric:metric.value,
   a,b,filter:filter.value,n:rows.length,version:report.version})
  if(id&&matching.some(r=>r.id===id))params.set('id',id)
  const hash=await sampleDigest(rows)
  if(!root.isConnected||rows!==selected.rows||share.open)return
  if(hash)params.set('hash',hash)
  url.value=location.origin+location.pathname+'#cross/view?'+params
  el('#crossLinkTitle').textContent=id?'分享实例 · '+id:'分享公开对照'
  el('#crossCopied').textContent=location.hostname==='localhost'||location.hostname==='127.0.0.1'?'当前链接指向本机服务。':''
  share.showModal()
  url.select()
 }
 el('#crossShare').onclick=()=>shareView()
 el('#crossCases').onclick=e=>{
  const button=e.target.closest('[data-share-case]')
  if(button)shareView(button.dataset.shareCase)
 }
 el('#crossClose').onclick=()=>share.close()
 el('#crossCopy').onclick=async()=>{
  try{
   await navigator.clipboard.writeText(url.value)
   share.close()
   toast('已复制公开链接')
  }catch{url.select();el('#crossCopied').textContent='浏览器未允许自动复制，请手动复制已选中的链接。'}
 }
 el('#crossJSON').onclick=()=>dl('cross-report.json',report)
 el('#crossEdit').onclick=()=>{
  results.hidden=true
  design.hidden=false
  status.textContent=''
  question.focus()
 }
 function select(control,value){
  if(![...control.options].some(o=>o.value===value))throw Error('分享链接或记录中的筛选项已失效。')
  control.value=value
 }
 async function execute(opening){
  run.disabled=question.disabled=true
  status.textContent=isPages?'正在加载七组预测…':'正在计算七组预测，请稍候…'
  try{
   const data=await api('cross')
   if(!root.isConnected)return
   if(data.format!=='lexigraph-cross-v1')throw Error('报告格式与页面不一致，请刷新后重试。')
   const view=opening?initialView(key,data):null
   if(view)question.value=view.hypothesis??''
   report={...data,hypothesis:question.value}
   el('#crossQuestion').textContent='运行前假设　'+(report.hypothesis.trim()||'未填写')
   el('#crossHashes').textContent=`LexiGraph ${report.version} · WordNet ${report.wordnet}\n样本 SHA-256　${report.cases_sha256}\n算法 SHA-256　${report.engine_sha256}\n词库数据 SHA-256　${report.lexicon_sha256||'未提供'}\n词库 HTML SHA-256　${report.source_sha256}`
   dataset.replaceChildren(...report.datasets.map(s=>new Option(s.name,s.id)))
   dataset.value=report.datasets.some(s=>s.id===key)?key:'senseval2'
   scope.value=part.value='all'
   metric.value='accuracy'
   left.value='first';right.value='transformer'
   if(view){
    for(const [control,value] of [[dataset,view.set],[scope,view.scope],[part,view.pos],[metric,view.metric],[left,view.a],[right,view.b]])select(control,value)
    if(view.a===view.b)throw Error('对照方法不能相同。')
   }
   allTests(el,report)
   update()
   let focus=null
   if(view){
    select(filter,view.filter)
    exact=Boolean(view.exact)
    search.value=view.query||''
    review()
    const index=view.id?matching.findIndex(r=>r.id===view.id):-1
    const lastPage=Math.max(0,Math.ceil(matching.length/pageSize)-1)
    page=index>=0?Math.floor(index/pageSize):Math.min(view.page||0,lastPage)
    renderPage()
    if(view.expected){
     const {notes,warnings}=await verifyView(view,report,selected)
     if(!root.isConnected)return
     if(view.id&&index===-1)warnings.push('当前筛选内未找到指定实例')
     if(view.page>lastPage)warnings.push('原列表页已超出范围')
     restored.className='tip'+(warnings.length?' cxWarning':'')
     restored.textContent=notes.join(' · ')+(warnings.length?'。请核查'+warnings.join('、')+'。':'')
     restored.hidden=false
     if(index>=0){
      const row=all('#crossCases article',root)[index%pageSize]
      row.classList.add('cxLocated')
      row.querySelector('details').open=true
      if(!warnings.length)focus=row
      else {
       const jump=document.createElement('button')
       jump.className='ref'
       jump.textContent='查看当前版本的匹配实例'
       jump.onclick=()=>row.focus()
       restored.append(' ',jump)
      }
     }
    }else if(exact)focus=el('#crossReview')
   }
   design.hidden=true
   results.hidden=false
   const anchor=focus||root
   anchor.scrollIntoView({block:'start'})
   focus?.focus({preventScroll:true})
  }catch(e){status.textContent=(opening?'未能恢复，仍可手动运行。':'未能完成验证。')+e.message}
  finally{run.disabled=question.disabled=false}
 }
 run.onclick=()=>execute(false)
 if(/^(view|replay|word)\?/.test(key))await execute(true)
}
