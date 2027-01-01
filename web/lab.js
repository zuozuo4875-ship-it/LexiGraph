import {api,$,all,esc,icon,title,metrics,table,ref,fmt,dl,sample,csv,pos,words,pct} from './shared.js'
const sources={gloss:'本义释义',lemma:'本义词元',example:'本义例句',neighbor_gloss:'邻居释义',neighbor_lemma:'邻居词元'}
const chip=(t,i)=>`<button class="chip" data-sample="${i}" type="button">${t}</button>`
const go=s=>`<a class="btn" href="#diffuse/${encodeURIComponent(s)}">语义扩散 ${icon('arrow')}</a>`
const bar=(a,b)=>`<div class="meter"><i style="width:${100*a/(b||1)}%"></i></div>`

// Only a dictionary lookup with candidates can create an outbound word link.
// The sentence and free-form query stay out of the URL.
function counterexamples(d){
 if(!d.results.length)return ''
 const key='target='+encodeURIComponent(d.lemma)+(d.pos?'&amp;pos='+encodeURIComponent(d.pos):'')
 return `<a class="ref wsdCross" target="_blank" rel="noopener" href="#cross/word?${key}">同词跨库错例 ${icon('out')}</a>`
}

function reading(d,label){
 const r=d.results[0]
 const answer=d.abstain?'弃答':ref(d.prediction)
 return `<section class="wsdReading">
  <div class="line spread"><b>${label}</b><small>${d.abstain?'无命中线索':fmt(r.score)+' 分'}</small></div>
  <p lang="en" class="english">${esc(d.text)}</p>
  <h3>${answer}</h3>
  ${d.abstain?'':`<p>${esc(r.zh||r.gloss)}</p>
   <div class="wsdCues">${r.evidence.slice(0,3).map(e=>`<span>${esc(e.term)} +${fmt(e.contribution,2)}</span>`).join('')}</div>`}
  ${d.reason?`<small>${esc(d.reason)}</small>`:''}
 </section>`
}

// Compare contributions for the same sense. A change of winner would otherwise
// mix evidence from two different dictionary entries.
function changes(before,after){
 const side=(r,other,sign)=>r.evidence.filter(e=>!other.overlap.includes(e.term))
  .map(e=>`<li><b>${sign} ${esc(e.term)}</b>　${ref(e.synset,sources[e.source])}　${sign}${fmt(e.contribution)}</li>`)
 const items=[...side(after,before,'+'),...side(before,after,'−')]
 return items.length?`<ul class="wsdChanges">${items.join('')}</ul>`:'<small>命中线索无变化</small>'
}

function comparison(el,original,rewrite,source){
 const previous=new Map(original.results.map((r,i)=>[r.synset,{r,rank:i+1}]))
 if(previous.size!==rewrite.results.length||rewrite.results.some(r=>!previous.has(r.synset))){
  throw Error('两次分析的候选词义不同，请退出对照，重新分析原句。')
 }
 const outcome=original.abstain?
  (rewrite.abstain?'两句均弃答':'改写后开始作答'):
  (rewrite.abstain?'改写后弃答':original.prediction===rewrite.prediction?'预测词义相同':'预测词义改变')
 el('#verdict').innerHTML=`<div class="line spread"><h2>${outcome}</h2>${counterexamples(original)}</div>
  <div class="wsdReadings">${reading(original,'原句')}${reading(rewrite,'改写')}</div>
  <small>每句列出所选词义贡献最高的三条线索。分数表示证据强度，无法据此判断哪一句答得更准确。</small>`
 el('#ranked').innerHTML=`<section class="panel block spaced">
  <div class="line spread"><h2>词义排名与线索变化</h2>
   <button id="saveComparison" class="btn">${icon('down')} 导出对照 JSON</button></div>
  <p class="muted">按改写后的顺序排列。分差为同一词义的改写得分减原句得分。并列时按 WordNet 顺序排列，弃答时不选义。</p>
  <div class="wsdRanks">${rewrite.results.map((r,i)=>{
   const {r:before,rank}=previous.get(r.synset)
   const delta=r.score-before.score
   return `<article class="wsdRow">
    <div class="wsdSense">${ref(r.synset)}<small>${esc(r.zh||r.gloss)}</small></div>
    <div class="wsdPosition"><small>原句 第 ${rank} 名</small><strong>${fmt(before.score)}</strong></div>
    <div class="wsdPosition"><small>改写 第 ${i+1} 名</small><strong>${fmt(r.score)}</strong></div>
    <div class="wsdPosition"><small>分差</small><strong class="${delta>0?'wsdUp':delta<0?'wsdDown':''}">${delta>0?'+':''}${fmt(delta)}</strong></div>
    <div class="wsdDelta">${changes(before,r)}</div>
   </article>`
  }).join('')}</div>
  <p class="muted">点击词义编号或线索来源打开图谱。对照文件包含两句原文，分享前请检查内容。</p>
 </section>`
 el('#saveComparison').onclick=()=>dl('context-comparison.json',{
  format:'lexigraph-context-comparison-v1',method:'extended',original,rewrite,source
 })
}

export async function wsd(root,key=''){
 const view=key==='test'
 root.innerHTML=title('语境消歧','输入包含目标词的英文句子，查看每个候选词义得分的来源。',`<div class="toggle"><a class="${view?'':'selected'}" href="#wsd">单句分析</a><a href="#wsd/test" class="${view?'selected':''}">样例评测</a></div>`)
 if(view)return benchmark(root)
 root.classList.add('wsdLab')
 root.insertAdjacentHTML('beforeend',`<aside class="tip" id="wsdSource" hidden></aside>
 <div class="grid2"><form id="wsdForm" class="panel block stack">
 <div class="line spread"><h2 id="wsdHeading">输入语境</h2><span class="tag">扩展 Lesk</span></div>
 <div class="line"><label class="grow">目标词<input id="target" maxlength="80" required></label><label>词性<select id="pos">${Object.entries(pos).slice(0,5).map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label></div>
 <label><span id="wsdLabel">英文句子</span><textarea id="context" lang="en" maxlength="1800" required rows="4"></textarea></label>
 <div class="line" id="wsdExamples">${['bank · 河岸','bank · 银行','bat','crane'].map(chip).join('')}</div>
 <div class="line">
  <button class="btn primary" id="submitWsd">分析词义 ${icon('arrow')}</button>
  <button class="btn" id="pinWsd" type="button" disabled>固定原句并改写</button>
 </div>
 <small role="status" id="wsdStatus"></small></form>
 <div class="panel block" id="verdict"></div></div><div id="ranked"></div>`)
 const el=s=>$(s,root),save=el('#submitWsd'),pin=el('#pinWsd'),status=el('#wsdStatus')
 const v=el('#verdict'),sorted=el('#ranked'),text=el('#context'),origin=el('#wsdSource')
 const hint='固定原句后可比较两句的预测、排名和线索。分数表示证据强度，不代表概率。'
 let rev=0,last=null,original=null,source=null
 function reset(){
  rev++
  save.disabled=false
  pin.disabled=!original
  last=null
  sorted.replaceChildren()
  if(original){
   v.innerHTML=reading(original,'已固定原句')
   status.textContent='目标词和词性已固定。修改英文句子后点击「比较两句」。'
  }else{
   origin.hidden=true
   source=null
   v.innerHTML='<p class="tip">输入已变更，点击分析词义获取结果。</p>'
   status.textContent=hint
  }
 }
 el('#wsdForm').oninput=reset
 function fill(d){el('#target').value=d.target;el('#context').value=d.text;el('#pos').value=d.pos}
 pin.onclick=()=>{
  if(original){
   const d=original
   original=null
   rev++
   save.disabled=false
   fill(d)
   display(d)
  }else if(last){
   original=last
   reset()
   text.focus()
  }
  el('#target').disabled=el('#pos').disabled=!!original
  pin.textContent=original?'返回原句':'固定原句并改写'
  save.innerHTML=(original?'比较两句':'分析词义')+' '+icon('arrow')
  el('#wsdHeading').textContent=original?'改写语境':'输入语境'
  el('#wsdLabel').textContent=original?'改写后的英文句子':'英文句子'
  all('[data-sample]',root).forEach((btn,i)=>{
   const d=sample[i]
   btn.hidden=!!original&&(d.target!==original.target||d.pos!==original.pos||d.text===original.text)
  })
  el('#wsdExamples').hidden=!el('#wsdExamples button:not([hidden])')
 }
 function display(d){
  last=d
  pin.disabled=!d.results.length
  status.textContent=hint
  sorted.innerHTML=`<section class="panel block spaced"><div class="line spread"><h2>候选词义　<small>${d.results.length} 项</small></h2><button id="saveWsd" class="btn">${icon('down')} 导出证据</button></div>
   <p class="muted">${d.results.length?`选择任意词义查看证据。首义基线为 ${ref(d.baseline)}。最高分并列时使用 WordNet 原始顺序。`:'请核对英文原形和词性，再试一次。'}</p>
   <div class="scores">${d.results.map((r,i)=>`<button class="rank" data-rank="${i}"><b>${i+1}</b><strong>${esc(r.synset)}</strong><span>${esc(r.zh||r.gloss)}</span>${bar(r.score,d.results[0].score)}<b>${fmt(r.score,2)}</b></button>`).join('')}</div></section>`
  el('#saveWsd').onclick=()=>dl('context.json',source?{...d,source}:d)
  function select(i){
   const r=d.results[i]
   all('.rank',root).forEach((b,j)=>b.classList.toggle('current',j===i))
   if(!r){v.innerHTML='<h2>没有可用候选</h2><p>'+esc(d.reason)+'</p>';return}
   v.innerHTML=`<div class="line spread"><span class="tag ${i===0&&!d.abstain?'mint':''}">${d.abstain?'证据不足 · 弃答':i===0?'模型选义':'候选对照'}　·　${pos[r.pos]}</span><strong>${fmt(r.score)} 分</strong></div>
    <h2 class="syn">${ref(r.synset)}</h2>
    <h3>${esc(r.zh||r.lemmas[0])}</h3><p class="english">${esc(r.gloss)}</p>
    ${d.reason?'<div class="tip">'+esc(d.reason)+'</div>':''}
    <div class="line spread"><b>命中证据 · ${r.evidence.length} 项</b><div class="line">${counterexamples(d)}${go(r.synset)}</div></div>
    ${r.evidence.length?table(['线索词','来源','权重 × IDF','贡献'],r.evidence.map(e=>['<b>'+esc(e.term)+'</b>',ref(e.synset,sources[e.source]),fmt(e.weight,2)+' × '+fmt(e.idf,2),fmt(e.contribution)])):'<p class="muted">此词义没有命中证据。可以试着加入更具体的语境。</p>'}
    <details><summary>归一化语境与计算方法</summary><p>${esc(d.tokens.join(' · '))}</p>依据候选释义、词元、例句与一跳邻居的重合词打分。每个线索只计最强来源，按词义间逆文档频率 IDF 加权。<p>例句　${esc(r.examples[0]||'暂无')}</p></details>`
  }
  all('.rank',root).forEach((b,i)=>b.onclick=()=>select(i));select(0)
 }
 async function run(){
  if(!text.value.trim()||!el('#target').value.trim()){
   status.textContent='请填写目标词和英文句子。'
   return
  }
  if(original&&original.text===text.value.trim()){
   status.textContent='两句内容相同，请先改写原句中的一处线索。'
   text.focus()
   return
  }
  const job=++rev;save.disabled=true
  status.textContent='正在分析语境…'
  try{
   const d=await api('context',{target:el('#target').value,text:text.value,pos:el('#pos').value})
   if(rev!==job||!root.isConnected)return
   if(original){
    comparison(el,original,d,source)
    status.textContent='下方可逐项核对排名和分差。继续改写可与同一原句再次比较。'
   }else display(d)
  }catch(e){if(rev===job)status.textContent=e.message}
  finally{if(rev===job)save.disabled=false}
 }
 all('[data-sample]',root).forEach((btn,i)=>btn.onclick=()=>{reset();fill(sample[i]);run()})
 el('form').onsubmit=e=>{e.preventDefault();run()}
 let seed=sample[+key]||sample[0]
 if(key.startsWith('cross?')){
  const id=new URLSearchParams(key.slice(6)).get('id')||''
  status.textContent='正在载入公开样本…'
  const report=/^[a-z0-9.]{1,80}$/.test(id)?await api('cross'):null
  if(rev||!root.isConnected)return
  const dataset=report?.datasets.find(s=>s.id===id.split('.')[0])
  seed=dataset?.rows.find(r=>r.id===id)
  if(!seed){
   v.innerHTML='<h2>未找到该公开样本</h2><p>请检查编号，或选择一个例句。</p><a class="ref" href="#cross">返回跨库验证</a>'
   status.textContent='也可直接输入目标词和英文句子。'
   return
  }
  source={id,reference:seed.gold,attribution:dataset.id==='demo'?'LexiGraph 自编样例':report.attribution}
  origin.hidden=false
  origin.innerHTML=`<strong>${esc(dataset.name)} · ${esc(id)}</strong>　原句参考义　${seed.gold.map(s=>ref(s)).join('、')}
   <br>这里重新计算扩展 Lesk。参考义只适用于原句。${dataset.id==='demo'?'':'ALLamended · CC BY-NC 4.0，仅限非商业使用。'}`
 }else if(/^case\d+$/.test(key)){
  seed=(await api('benchmark')).rows[+key.slice(4)-1]||seed
  if(rev||!root.isConnected)return
 }
 fill(seed);await run()
}
async function benchmark(root){
 const d=await api('benchmark')
 root.insertAdjacentHTML('beforeend',metrics([['自编样例',d.total,'18 个多义词'],['首义命中',d.baseline_correct+' / '+d.total,pct(d.baseline_accuracy)],['扩展 Lesk 命中',d.correct+' / '+d.total,pct(d.accuracy)],['模型作答',d.covered+' / '+d.total,pct(d.coverage)]])+
 `<section class="panel block"><div class="line spread"><h2>逐句核查</h2><div class="line"><select id="only"><option value="all">全部句子</option><option value="error">误判与弃答</option><option value="changed">不同于首义</option><option value="tie">最高分并列</option></select><button id="saveCases" class="btn">导出 CSV</button></div></div>
 <p class="tip">这些句子用于回归测试。样本由项目自编，结果无法代表模型在外部语料上的准确率。点击目标词可查看该次计算。</p><div id="testTable"></div></section>`)
 const filter=$('#only',root)
 filter.onchange=()=>{
  const values=d.rows.filter(r=>({all:true,error:!r.correct,changed:r.prediction&&r.prediction!==r.baseline,tie:r.tied.length>0})[filter.value])
  $('#testTable',root).innerHTML=table(['目标词','语境','参考词义','首义','模型输出','判定'],values.map(r=>[`<a class="ref" href="#wsd/case${r.id}">${esc(r.target)} ↗</a>`,esc(r.text),ref(r.gold),ref(r.baseline),ref(r.prediction),'<span class="tag '+(r.correct?'mint':'warm')+'">'+(r.abstain?'弃答':r.correct?'命中':'误判')+'</span>']))
 }
 filter.onchange()
 $('#saveCases',root).onclick=()=>{const keys=['target','pos','text','gold','baseline','prediction','correct','abstain','score'];csv('cases.csv',[keys,...d.rows.map(r=>keys.map(k=>r[k]))])}
}
const pointer={'@':'上位','@i':'实例上位','~':'下位','~i':'具体实例','%p':'部件','#p':'整体','!':'反义','+':'派生','&':'相似','%m':'成员','#m':'集合'}
export async function diffusion(root,key){
 const el=s=>$(s,root)
 root.innerHTML=title('语义扩散','选择一个词义作为起点，用个性化 PageRank 观察多次跳转后概率集中的位置。','<button id="saveGraph" class="btn" disabled>导出结果 JSON</button>')+
 `<form class="panel block line" id="graphParams">
 <label class="grow">起点单词或词义编号<input id="seed" maxlength="120" required></label>
 <label>关系范围<select id="family"><option value="all">全部有向指针</option><option value="taxonomy">上下位关系</option><option value="structure">上下位与部分整体</option></select></label>
 <label>深度<select id="depth">${[1,2,3,4].map(x=>'<option '+(x===2?'selected':'')+'>'+x+'</option>').join('')}</select></label>
 <label>节点上限<select id="cap">${[250,750,1500,2500].map(x=>'<option '+(x===750?'selected':'')+'>'+x+'</option>').join('')}</select></label>
 <label>重启概率 <output id="prob">25%</output><input type="range" id="restart" min="5" max="90" value="25" step="5"></label>
 <button class="btn primary" id="calc">计算扩散 ${icon('arrow')}</button></form>
 <div id="options" class="line"></div><div id="spread"></div>`
 el('#seed').value=key?decodeURIComponent(key):'forest.n.01'
 el('#restart').oninput=()=>el('#prob').textContent=el('#restart').value+'%'
 function render(d){
  const y=d.trace.map(e=>Math.log10(Math.max(1e-12,e)))
  const trace=y.map((e,i)=>(12+i*480/(y.length-1||1))+','+(13+(1-e)*8.2)).join(' ')
  el('#spread').innerHTML=metrics([['子图词义',d.nodes,'搜索深度 '+d.depth],['有向边',d.edges,'合并重边，去除自环'],['迭代次数',d.iterations,d.converged?'已收敛':'达到迭代上限'],['概率总和',fmt(d.mass,6),'起点占 '+pct(d.seed.score)]])+
   (d.capped?'<p class="tip">达到节点上限，当前结果来自截断子图。可以提高上限后复算。</p>':'')+
   `<div class="grid2 even"><div class="panel block"><div class="line spread"><h2>由 ${ref(d.seed.synset)} 出发</h2><button class="btn" id="rankCsv">导出排名</button></div>
   <p class="muted">排除起点，展示前 ${d.results.length} 项。选择一行查看连接路径。</p>
   <div class="spRanks">${d.results.map((r,i)=>`<button class="rank" data-hit="${i}"><b>${i+1}</b><strong>${esc(r.word)}</strong><span>${r.hops} 跳</span>${bar(r.score,d.results[0].score)}<b>${pct(r.score)}</b></button>`).join('')||'<p>所选指针范围没有邻居。请换用全部有向指针。</p>'}</div></div>
   <div><section class="panel block" id="path"></section>
   <section class="panel block spaced"><h2>收敛过程</h2>
   <svg class="trace" viewBox="0 0 510 132"><path d="M12 20H492 M12 65H492 M12 110H492" stroke="#dbe2f1" stroke-dasharray="4,4"/>
   <polyline points="${trace}" fill="none" stroke="#555bdd" stroke-width="2.8"/></svg>
   <small>横轴为迭代轮次，纵轴为相邻两轮概率差的 L1 范数（对数刻度）。末轮 ${d.trace.at(-1).toExponential(2)}。</small>
   <details><summary>哪些因素会影响排名？</summary>每次以 ${pct(d.restart)} 的概率返回起点，否则均匀走向出邻居。子图内 ${d.dangling} 个无出边节点会直接返回起点。最多迭代 250 轮，差值小于 10⁻¹⁰ 时停止。上限截断与边界都会改变转移概率，排名只针对当前子图。</details></section></div></div>`
  const hits=all('[data-hit]',root)
  function choose(i){
   hits.forEach((x,j)=>x.classList.toggle('current',j===i))
   const r=d.results[i]||d.seed
   el('#path').innerHTML=`<div class="line spread"><h2>${ref(r.synset)}</h2>${go(r.synset)}</div>
   <p>${esc(r.zh)}　${esc(r.gloss)}</p>
   <div class="hop">${r.path.map((s,j)=>(j?'<small>'+esc(pointer[r.pointers[j-1]]||r.pointers[j-1])+' → </small>':'')+ref(s,words(s))).join('')}</div>
   <p class="muted">这里展示一条最短有向路径。排名综合考虑子图中的所有游走路径，不等同于语义相似度。</p>`
  }
  hits.forEach((x,i)=>x.onclick=()=>choose(i));choose(0)
  el('#saveGraph').disabled=false;el('#saveGraph').onclick=()=>dl('pagerank.json',d)
  el('#rankCsv').onclick=()=>csv('pagerank.csv',[['query','family','depth','restart','limit','synset','score','hops','path'],...d.results.map(r=>[d.seed.synset,d.family,d.depth,d.restart,d.limit,r.synset,r.score,r.hops,r.path.join(' > ')])])
 }
 let rev=0
 function clearResult(message){
  el('#saveGraph').disabled=true;el('#saveGraph').onclick=null
  el('#spread').innerHTML='<p class="tip">'+esc(message)+'</p>'
 }
 async function run(){
  const v=++rev
  el('#calc').disabled=true;clearResult('正在计算扩散…')
  try{
   let word=el('#chooseSense')?.value
   if(!word){
    const matches=await api('senses',{word:el('#seed').value.trim()})
    if(v!==rev)return
    if(!matches.items.length)throw Error('未找到词义，请检查输入。')
    word=matches.items[0].synset
    if(matches.items.length>1){
     el('#options').innerHTML='<label class="grow">起点词义（默认首项，可切换）<select id="chooseSense">'+matches.items.map(o=>`<option value="${esc(o.synset)}">${esc(o.synset+' · '+o.gloss.slice(0,100))}</option>`).join('')+'</select></label>'
     el('#chooseSense').onchange=run
    }
   }
   const d=await api('diffusion',{word,family:el('#family').value,depth:+el('#depth').value,restart:el('#restart').value/100,limit:+el('#cap').value})
   if(v===rev)render(d)
  }catch(e){if(v===rev)clearResult(e.message)}finally{if(v===rev)el('#calc').disabled=false}
 }
 el('form').onsubmit=e=>{e.preventDefault();run()}
 el('form').oninput=e=>{
  rev++;el('#calc').disabled=false
  if(e.target===el('#seed'))el('#options').innerHTML=''
  clearResult('参数已修改，请点击计算扩散。')
 }
 await run()
}
