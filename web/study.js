import {saveExperiment} from './notebook.js'
import {isPages,api,$,all,esc,icon,title,table,ref,fmt,pct,dl,csv,pos} from './shared.js'

const format='lexigraph-wsd-v1'
const parameters={
 baseline:'WordNet first sense within POS',model:'extended Lesk',semanticHops:1,
 weights:{lemma:1.25,gloss:1,example:.8,neighbor_lemma:.45,neighbor_gloss:.2},
 idf:'1 + ln((N+1)/(df+1))',ties:'WordNet order within 1e-12',
 zeroScore:'abstain',accuracyDenominator:'all cases including abstentions'
}
const hypothesis='在相同的句子和词性条件下，扩展 Lesk 的总体命中率高于首义基线。'
const outcomes={
 all:['全部',()=>true],
 error:['误判与弃答',r=>!r.correct],
 abstain:['弃答',r=>r.abstain],
 disagree:['预测不同',r=>r.baseline!==r.prediction],
 gain:['仅 Lesk 命中',r=>r.correct&&!r.baseline_correct],
 loss:['仅首义命中',r=>!r.correct&&r.baseline_correct],
 both:['两者命中',r=>r.correct&&r.baseline_correct],
 neither:['均未命中',r=>!r.correct&&!r.baseline_correct],
 tied:['最高分并列',r=>r.tied.length>0]
}
const filters=Object.keys(outcomes)
const matches=(rows,k)=>rows.filter(outcomes[k][1])

// Retain only the four input fields. Imported predictions never enter the new run.
function validate(input){
 if(!Array.isArray(input)||input.length<1||input.length>100)throw Error('请提供 1 至 100 条样本。')
 const seen=new Map()
 return input.map((row,i)=>{
  const fail=m=>{throw Error('第 '+(i+1)+' 条样本'+m)}
  const read=(key,max)=>{
   const v=row?.[key]
   if(typeof v!=='string'||!v.trim()||v.trim().length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))fail('的 '+key+' 需要 1 至 '+max+' 个有效字符。')
   return v.trim()
  }
  const target=read('target',80).toLowerCase().replaceAll('_',' ').replace(/\s+/g,' ')
  const text=read('text',1800),p=read('pos',1),gold=read('gold',120)
  if(!'nvar'.includes(p))fail('的 pos 应为 n、v、a 或 r。')
  if(!/\.[nvars]\.\d+$/.test(gold))fail('需要 WordNet 词义编号，如 bank.n.01。')
  const id=JSON.stringify([target,p,text.replace(/\s+/g,' ')])
  if(seen.has(id))fail('与第 '+seen.get(id)+' 条的目标词、词性和语境重复，请核对标注。')
  seen.set(id,i+1)
  return {target,pos:p,text,gold}
 })
}

function summary(rows){
 const n=rows.length,counts=Object.fromEntries(filters.map(k=>[k,matches(rows,k).length]))
 const baseline=counts.both+counts.loss,correct=counts.both+counts.gain,covered=n-counts.abstain
 return {total:n,baseline_correct:baseline,correct,covered,baseline_accuracy:baseline/n,
  accuracy:correct/n,coverage:covered/n,conditional_accuracy:covered?correct/covered:null,
  difference_pp:(correct-baseline)*100/n,counts}
}

// An earlier record is a comparison target only, never a source of model answers.
function replayNote(old,current){
 if(!Array.isArray(old.rows)||old.rows.length!==current.rows.length)return '原记录缺少完整逐句结果，本次已从样本重新计算。'
 const different=current.rows.filter((r,i)=>{
  const last=old.rows[i]
  return ['target','pos','text','gold','baseline','prediction'].some(k=>last?.[k]!==r[k])
 })
 const same=old.version===current.version&&old.source_sha256===current.source_sha256
 return (same?'版本号和图谱文件一致。':'版本号或图谱文件不同，请核对环境。')+
  (different.length?'与原记录相比，以下行的输入、参考词义或预测不同。行号 '+different.map(r=>r.id).join('、'):'原记录的逐句输入、参考词义和两种预测均与复算结果一致。')
}

function comparison(stats){
 const {total:n,baseline_correct:b,correct:c,covered,counts,difference_pp:delta}=stats
 const bar=(label,value,skip)=>`<div class="studyBar"><b>${label}</b><span>${value} / ${n}　${pct(value/n)}</span>
  <div aria-hidden="true"><i style="width:${value/n*100}%"></i><i style="width:${skip/n*100}%"></i></div></div>`
 return `<div class="line spread"><h2>配对结果</h2><span class="tag">同一批 ${n} 句</span></div>
  <div class="studyDelta"><strong>${delta>0?'+':''}${fmt(delta,1)}</strong> 个百分点　<span>扩展 Lesk 减首义基线</span></div>
  ${bar('首义基线',b,0)}${bar('扩展 Lesk',c,counts.abstain)}
  <div class="studyLegend"><span>命中</span><span>误判</span><span>弃答</span></div>
  <div class="studyPairs">${['both','gain','loss','neither'].map(k=>`<button data-outcome="${k}">${outcomes[k][0]}<strong>${counts[k]}</strong></button>`).join('')}</div>
  <p>在 ${n} 句中，扩展 Lesk 作答 ${covered} 句，覆盖率 ${pct(stats.coverage)}。误判 ${covered-c} 句，弃答 ${counts.abstain} 句。只看已作答的样本，${covered?'命中率为 '+pct(stats.conditional_accuracy):'没有可计算的命中率'}。</p>
  <small>总体命中率包含弃答，弃答按未命中计。点击四个计数查看相应样本。</small>`
}

const protocol=`<h2>先预测，再看结果</h2>
 <p class="studyExample" lang="en">Our <mark>bank</mark> accepts cash deposits and lends money to local firms.</p>
 <p>如果只看 bank 的第一个名词义，模型会选河岸。加入 deposits 和 money 后，会选择金融机构吗？</p>
 <ol><li><b>先标注。</b>为每个句子指定目标词、词性和一个参考词义。首义基线直接取该词性下排第一的词义。</li>
 <li><b>再比较。</b>扩展 Lesk 根据句子与词典释义、例句和一跳邻居的重合词打分，零分时弃答。</li>
 <li><b>查反例。</b>观察哪些句子只有一种方法答对。若两者都没答对，检查参考词义和误导性的线索。</li></ol>
 <small>参考词义只用于计算命中与否。两种方法使用相同样本，结果以每句为单位统计。</small>`

export async function study(root,key=''){
 const el=s=>$(s,root)
 root.classList.add('study')
 root.innerHTML=title('词义消歧对照实验','语境能改善多义词判断吗？用同一批英文例句检验你的假设。',
  `<button id="studyTemplate" class="btn">${icon('down')} JSON 模板</button><input type="file" id="studyImport" accept=".json,application/json" hidden><button id="studyOpen" class="btn">导入样本或实验</button>`)+
 `<div class="studyDesign">
 <section class="panel block">
  <h2>实验设计</h2>
  <label>研究假设<textarea id="studyHypothesis" rows="2" maxlength="600"></textarea></label>
  <label>样本来源<select id="studyPreset"><option value="demo">自编样例 · 18 个目标词，36 句</option><option value="custom">自编或导入样本</option></select></label>
  <div id="studyDemo"><small>每个词含两个语境，含名词、动词和形容词。例句按词典释义编写，用于核对算法行为。</small>
   <button id="studyCopy" class="ref">复制到自编样本并修改</button></div>
  <div id="studyCustom" hidden>
   <div class="line spread"><b id="studyCount"></b><button class="ref" id="studySaveCases">保存样本 JSON</button></div>
   <small>点击样本即可编辑。新句子需要先选好参考词义，再加入本批次。</small>
   <div id="studyList"></div>
   <details id="studyEditor"><summary>添加一个已标注的句子</summary>
    <div class="line"><label class="grow">目标词<input id="studyTarget" placeholder="bank" maxlength="80"></label>
    <label>词性<select id="studyPos">${['n','v','a','r'].map(p=>`<option value="${p}">${pos[p]}</option>`).join('')}</select></label>
    <button class="btn" id="studyLookup">查询词义</button></div>
    <label>英文语境<textarea id="studyText" rows="3" maxlength="1800" placeholder="The river overflowed its bank."></textarea></label>
    <label>参考词义<select id="studyGold" disabled></select></label><small id="studyGloss"></small>
    <div class="line"><button class="btn" id="studyAdd">加入样本</button><button class="ref" id="studyCancel">取消编辑</button></div>
   </details>
  </div>
  <div class="line"><button class="btn primary" id="studyRun">运行对照实验 ${icon('arrow')}</button><span id="studyStatus" role="status"></span></div>
  <details><summary>怎样设计一组自己的样本？</summary>
   <p>为同一个目标词写两种含义的句子。先独立读释义，标好答案，再尝试删除一条线索，用两个版本观察预测是否改变。若语义改变，也要重新标注。</p>
   <p>也可以下载模板并填写 target（目标词）、pos（n、v、a、r）、text（语境）、gold（WordNet 编号）。仅接受 UTF-8 JSON，最多 100 句、2 MiB。</p>
   <p>${isPages?'本页在当前浏览器内处理样本，不上传原句。':'查询词义和运行实验会把输入提交给当前服务器。请删去私人信息。'}离开本页前下载记录，浏览器不会自动保存。</p>
  </details>
 </section>
 <section class="panel block studyOverview" id="studyOverview">${protocol}</section>
 </div>
 <section id="studyResults" class="panel block spaced" hidden>
  <div class="line spread"><h2>逐句复核</h2><div class="line">
   <select id="studyFilter" aria-label="筛选判定结果"></select><button class="btn" id="studyCSV">导出全部 CSV</button>
  </div></div>
  <p id="studyReplay" class="tip" hidden></p>
  <p class="muted">点击句子查看命中线索，点击词义编号打开图谱。筛选只影响下表，不改变统计或导出范围。</p>
  <div id="studyTable"></div>
  <div class="studyConclusion">
   <div><h3>记录结论与局限</h3><p id="studyCaution"></p>
    <button class="btn" id="studyNotebook">保存到实验记录</button>
    <small>保留摘要、错例编号和手填内容。原句请另存完整 JSON。</small>
    <button class="btn primary" id="studyJSON">${icon('down')} 导出完整实验 JSON</button>
    <small>含样本、版本、参数、逐句结果和笔记。重新导入后可在当前页面复算。</small>
   </div>
   <label>研究笔记<textarea id="studyNotes" maxlength="4000" rows="6" placeholder="结果支持假设吗？用一个仅 Lesk 命中的例子和一个反例解释原因。样本来自哪里？下一轮准备怎样验证？"></textarea></label>
  </div>
 </section>`

 const preset=el('#studyPreset'),editor=el('#studyEditor'),run=el('#studyRun'),results=el('#studyResults')
 const status=el('#studyStatus'),question=el('#studyHypothesis'),notes=el('#studyNotes'),filter=el('#studyFilter')
 const target=el('#studyTarget'),part=el('#studyPos'),sentence=el('#studyText'),gold=el('#studyGold')
 let cases=[],editing=-1,revision=0,lookupId=0,execution=null,previous=null
 question.value=hypothesis
 function message(text='',error=false){
  status.textContent=text
  status.classList.toggle('studyError',error)
 }
 function reset(){
  revision++
  execution=null
  results.hidden=true
  el('#studyTable').replaceChildren()
  el('#studyOverview').innerHTML=protocol
  run.disabled=preset.value==='custom'&&!cases.length
  message()
 }
 function clearSenses(){
  lookupId++
  gold.disabled=true
  gold.replaceChildren(new Option('请先查询词义',''))
  el('#studyGloss').textContent=''
  el('#studyLookup').disabled=false
 }
 function finishEdit(){
  editing=-1
  target.value=sentence.value=''
  part.value='n'
  clearSenses()
  editor.open=false
  el('#studyEditor summary').textContent='添加一个已标注的句子'
  el('#studyAdd').textContent='加入样本'
 }
 async function lookup(selected=''){
  clearSenses()
  const id=lookupId
  if(!target.value.trim()){message('请先填写英文目标词。',true);return}
  el('#studyLookup').disabled=true
  try{
   const {items}=await api('senses',{word:target.value.trim(),pos:part.value})
   if(id!==lookupId)return
   if(!items.length)throw Error('未找到候选词义，请核对目标词原形和词性。')
   gold.replaceChildren(new Option('请选择一个参考词义',''),...items.map(o=>new Option(o.synset+' · '+o.gloss,o.synset)))
   gold.disabled=false
   gold.onchange=()=>{el('#studyGloss').textContent=items.find(o=>o.synset===gold.value)?.gloss||''}
   gold.value=selected
   gold.onchange()
   message()
  }catch(e){if(id===lookupId)message(e.message,true)}
  finally{if(id===lookupId)el('#studyLookup').disabled=false}
 }
 function refresh(){
  reset()
  const custom=preset.value==='custom'
  el('#studyDemo').hidden=custom
  el('#studyCustom').hidden=!custom
  el('#studyCount').textContent='已标注 '+cases.length+' / 100 句'
  el('#studySaveCases').disabled=!cases.length
  el('#studyList').innerHTML=cases.map((r,i)=>`<div><button data-edit="${i}" title="编辑第 ${i+1} 句"><b>${i+1} · ${esc(r.target)}</b> ${esc(r.text)}</button><button data-remove="${i}" aria-label="移除第 ${i+1} 句">移除</button></div>`).join('')
  editor.open=custom&&!cases.length
 }
 el('#studyList').onclick=e=>{
  const btn=e.target.closest('button')
  if(!btn)return
  if(btn.hasAttribute('data-remove')){
   cases.splice(+btn.dataset.remove,1)
   previous=null
   finishEdit();refresh();return
  }
  editing=+btn.dataset.edit
  const r=cases[editing]
  target.value=r.target;part.value=r.pos;sentence.value=r.text
  el('#studyEditor summary').textContent='编辑第 '+(editing+1)+' 句'
  el('#studyAdd').textContent='保存修改'
  editor.open=true
  lookup(r.gold)
 }
 target.oninput=part.onchange=clearSenses
 el('#studyLookup').onclick=()=>lookup()
 el('#studyCancel').onclick=()=>{finishEdit();message()}
 el('#studyAdd').onclick=()=>{
  try{
   if(gold.disabled||!gold.value)throw Error('请查询并选择参考词义。')
   const next=cases.slice()
   next[editing<0?next.length:editing]={target:target.value,pos:part.value,text:sentence.value,gold:gold.value}
   cases=validate(next)
   previous=null
   finishEdit();refresh()
  }catch(e){message(e.message,true)}
 }
 function loadCases(input,record){
  const next=validate(input)
  if(cases.length&&!confirm('这将替换当前自编样本。需要保留时请先取消并保存。'))return
  cases=next
  previous=record?.format===format?record:null
  if(record){
   question.value=typeof record.hypothesis==='string'?record.hypothesis.slice(0,600):hypothesis
   notes.value=typeof record.notes==='string'?record.notes.slice(0,4000):''
  }
  preset.value='custom'
  finishEdit();refresh()
  message('已载入 '+cases.length+' 句，'+(previous?'运行后与原记录逐句核对。':'运行后重新计分。'))
 }
 el('#studyTemplate').onclick=()=>dl('wsd-cases.json',[
  {target:'bank',pos:'n',text:'The river rose overnight and the water reached the bank beside our tent.',gold:'bank.n.01'},
  {target:'bank',pos:'n',text:'Our bank accepts cash deposits and lends money to local firms.',gold:'depository_financial_institution.n.01'}
 ])
 el('#studySaveCases').onclick=()=>dl('wsd-cases.json',cases)
 el('#studyOpen').onclick=()=>el('#studyImport').click()
 el('#studyImport').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  const id=revision
  try{
   if(file.size>2*1024*1024)throw Error('文件超过 2 MiB，请拆分后再试。')
   const data=JSON.parse(await file.text())
   if(id!==revision)return
   if(Array.isArray(data))loadCases(data,{})
   else if(data?.format===format)loadCases(data.cases,data)
   else throw Error('请导入样本数组或本页导出的实验 JSON。')
  }catch(e){if(id===revision)message(e instanceof SyntaxError?'JSON 格式有误，请按模板检查引号和逗号。':e.message,true)}
 }
 el('#studyCopy').onclick=async()=>{
  const id=revision
  try{
   const data=await api('benchmark')
   if(id===revision)loadCases(data.rows)
  }catch(e){if(id===revision)message(e.message,true)}
 }
 preset.onchange=()=>{finishEdit();refresh()}
 if(key==='custom')preset.value='custom'
 finishEdit();refresh()

 function showRows(){
  const rows=matches(execution.rows,filter.value)
  el('#studyTable').innerHTML=rows.length?table(['目标词','英文语境与命中线索','参考词义','首义基线','扩展 Lesk','Lesk 判定'],rows.map(r=>[
   `<b>${r.id} · ${esc(r.target)}</b><br><small>${pos[r.pos]}</small>`,
   `<details><summary lang="en">${esc(r.text)}</summary>${r.reason?esc(r.reason)+'<br>':''}最高分 ${fmt(r.score)}　重合词 ${esc(r.overlap.join('、')||'无')}</details>`,
   ref(r.gold),ref(r.baseline),r.abstain?'弃答':ref(r.prediction),
   `<span class="tag ${r.correct?'mint':'warm'}">${r.abstain?'弃答':r.correct?'命中':'误判'}</span>`
  ])):'<p class="tip">没有符合当前条件的样本。请尝试其他筛选项。</p>'
 }
 function display(){
  const {stats,source}=execution
  el('#studyOverview').innerHTML=comparison(stats)
  const replay=el('#studyReplay')
  replay.hidden=source!=='custom'||!previous
  replay.textContent=replay.hidden?'':replayNote(previous,execution)
  filter.replaceChildren(...filters.map(k=>new Option(outcomes[k][0]+' · '+stats.counts[k],k)))
  filter.onchange=showRows
  all('[data-outcome]',root).forEach(b=>b.onclick=()=>{
   filter.value=b.dataset.outcome
   showRows()
   results.scrollIntoView({block:'start'})
  })
  showRows()
  el('#studyCaution').textContent=(source==='demo'?'内置例句来源于词典释义，得分可能偏高。':'请记录样本来源、标注分歧和增删依据。')+'本次差值只描述这批样本。独立验证时请另选未经调试的文本，并按目标词划分数据。'
  results.hidden=false
 }
 run.onclick=async()=>{
  if(preset.value==='custom'&&(editing>=0||target.value.trim()||sentence.value.trim())){
   editor.open=true
   message('还有未保存的句子，请先加入样本或取消编辑。',true);return
  }
  reset()
  const id=revision,source=preset.value,initialHypothesis=question.value
  run.disabled=true
  message('正在核对数据…')
  try{
   const {version,wordnet,source_sha256}=await api('health')
   if(id!==revision||!root.isConnected)return
   let rows=[]
   if(source==='demo'){
    rows=(await api('benchmark')).rows
   }else{
    for(const [index,row] of cases.entries()){
     if(id!==revision||!root.isConnected)return
     const {target,pos,text,gold}=row
     message('正在复算 '+(index+1)+' / '+cases.length)
     const d=await api('context',{target,pos,text})
     if(!d.results.some(r=>r.synset===gold))throw Error('第 '+(index+1)+' 句的参考词义不属于该词及词性，请编辑后重新选择。')
     rows.push({...row,id:index+1,baseline:d.baseline,baseline_correct:d.baseline===gold,
      prediction:d.prediction,correct:d.prediction===gold,abstain:d.abstain,reason:d.reason,
      tied:d.tied,score:d.results[0].score,overlap:d.results[0].overlap})
    }
   }
   if(id!==revision||!root.isConnected)return
   execution={format,created:new Date().toISOString(),source,version,wordnet,source_sha256,initialHypothesis,
    parameters,cases:validate(rows),stats:summary(rows),rows}
   display()
   message('已完成 '+rows.length+' 句')
  }catch(e){if(id===revision)message(e.message,true)}
  finally{if(id===revision)run.disabled=false}
 }
 el('#studyCSV').onclick=()=>{
  const cols=['id','target','pos','text','gold','baseline','baseline_correct','prediction','correct','abstain','score','tied','overlap','reason']
  csv('wsd-results.csv',[cols,...execution.rows.map(row=>cols.map(k=>Array.isArray(row[k])?row[k].join(' | '):row[k]))])
 }
 el('#studyNotebook').onclick=()=>saveExperiment({execution,hypothesis:question.value,notes:notes.value})
 el('#studyJSON').onclick=()=>dl('wsd-experiment.json',{...execution,hypothesis:question.value,notes:notes.value})
}
