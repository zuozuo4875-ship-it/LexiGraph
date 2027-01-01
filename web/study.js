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

const draftKey='lexigraph.study.draft.v1'
const posNames=new Map([['noun','n'],['verb','v'],['adj','a'],['adjective','a'],['adv','r'],['adverb','r'],
 ['s','a'],['名词','n'],['动词','v'],['形容词','a'],['副词','r']])
// Retain only the four input fields. Imported predictions never enter the new run.
function sample(row){
 const read=k=>typeof row?.[k]==='string'?row[k].trim():''
 const p=read('pos').toLowerCase()
 return {target:read('target').toLowerCase().replace(/[_\s]+/g,' ').trim(),
  pos:posNames.get(p)||p,text:read('text'),gold:read('gold')}
}
const validField=(v,max)=>v.length>0&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\p{Cs}]/u.test(v)
function inspect(rows){
 const seen=new Map()
 return rows.map(({target,pos,text,gold},i)=>{
  const errors=[]
  if(!validField(target,80))errors.push('目标词需 1–80 字符')
  if(!/^[nvar]$/.test(pos))errors.push('请选择词性')
  if(!validField(text,1800))errors.push('语境需 1–1800 字符')
  if(!validField(gold,120)||!/\.[nvars]\.\d+$/.test(gold))errors.push('请选择参考词义')
  const id=JSON.stringify([target,pos,text.replace(/\s+/g,' ')])
  if(seen.has(id))errors.push('与第 '+seen.get(id)+' 句重复')
  else seen.set(id,i+1)
  return errors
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
 const wordnet=!old.lexicon_sha256||!current.lexicon_sha256?'缺少独立词库摘要，无法单独核对数据。':
  old.lexicon_sha256===current.lexicon_sha256?'词库数据一致。':'词库数据不同。'
 return (same?'版本号和图谱文件一致。':'版本号或图谱文件不同，请核对环境。')+wordnet+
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

function corpusOverview(rows,issues){
 const valid=rows.filter((r,i)=>!issues[i].length),groups=new Map()
 for(const {target,pos:p,gold} of valid){
  const key=target+' · '+pos[p]
  if(!groups.has(key))groups.set(key,new Map())
  const counts=groups.get(key)
  counts.set(gold,1+(counts.get(gold)||0))
 }
 const mixed=[...groups.values()].filter(counts=>counts.size>1).length
 return `<div class="line spread"><h2>样本分布</h2><span class="tag">预检通过 ${valid.length} / ${rows.length}</span></div>
  <p>${groups.size} 个目标词与词性组合，其中 ${mixed} 组有多个参考义。${mixed?'可比较同词在不同语境中的含义。':'尝试为同一个词补充不同含义的句子。'}</p>
  ${groups.size?table(['目标词 · 词性','参考义与样本数'],[...groups].map(([key,counts])=>[
   esc(key),[...counts].map(([gold,n])=>ref(gold)+' × '+n).join('<br>')])):''}
  <p class="tip">${valid.length===rows.length?'点击参考义查看图谱，检查是否选对了语义分支。预检只核对候选范围，标注仍需人工判断。':'分布仅计算通过预检的样本。请在列表中逐项修改或移除有问题的句子，再运行整批实验。'}</p>`
}

export async function study(root,key=''){
 const el=s=>$(s,root)
 root.classList.add('study')
 root.innerHTML=title('词义消歧对照实验','语境能改善多义词判断吗？用同一批英文例句检验你的假设。',
  `<button id="studyCSVTemplate" class="btn">${icon('down')} CSV 模板</button><button id="studyTemplate" class="btn">JSON 模板</button><input type="file" id="studyImport" accept=".json,.csv,.tsv,.xlsx,application/json" hidden><button id="studyOpen" class="btn">导入样本或实验</button>`)+
 `<div class="studyDesign">
 <section class="panel block">
  <h2>实验设计</h2>
  <label>研究假设<textarea id="studyHypothesis" rows="2" maxlength="600"></textarea></label>
  <label>样本来源<select id="studyPreset"><option value="demo">自编样例 · 18 个目标词，36 句</option><option value="custom">自编或导入样本</option></select></label>
  <small class="studyInputHint">支持 UTF-8 CSV、TSV、JSON 与单表 XLSX。每批 1–100 句，最多 2 MiB。${isPages?'样本在浏览器内处理。':'预检向当前服务发送目标词和词性，运行时提交语境。'}</small>
  <div class="line" id="studyDraftActions" hidden><span id="studyDraftInfo"></span><button id="studyRestore" class="ref">恢复草稿</button><button id="studyForget" class="ref">删除草稿</button></div>
  <div id="studyDemo"><small>每个词含两个语境，含名词、动词和形容词。例句按词典释义编写，用于核对算法行为。</small>
   <button id="studyCopy" class="ref">复制到自编样本并修改</button></div>
  <div id="studyCustom" hidden>
   <details id="studyPastePanel"><summary>粘贴 Excel 或 CSV 表格</summary>
    <small>复制表头与数据行。至少提供目标词和语境，词性与参考义可以稍后补齐。</small>
    <textarea id="studyPaste" aria-label="粘贴表格" rows="4" maxlength="2097152" spellcheck="false" placeholder="target,pos,text,gold&#10;bank,n,The river overflowed its bank.,bank.n.01"></textarea>
    <button id="studyParse" class="btn">导入并预检</button>
    <small id="studyPasteError" role="alert"></small>
   </details>
   <div class="line spread"><b id="studyCount"></b><button class="ref" id="studySaveCases">保存样本 JSON</button></div>
   <div class="line" id="studyCheck" hidden><span role="status" id="studyCheckText"></span><button class="ref" id="studyFirstIssue" hidden>定位待修正项</button><button class="ref" id="studyCheckAgain" hidden>重新预检</button></div>
   <div id="studyList"></div>
   <details id="studyEditor"><summary>添加一个已标注的句子</summary>
    <div class="line"><label class="grow">目标词<input id="studyTarget" placeholder="bank" maxlength="80"></label>
    <label>词性<select id="studyPos">${['n','v','a','r'].map(p=>`<option value="${p}">${pos[p]}</option>`).join('')}</select></label>
    <button class="btn" id="studyLookup">查询词义</button></div>
    <label>英文语境<textarea id="studyText" rows="3" maxlength="1800" placeholder="The river overflowed its bank."></textarea></label>
    <label>参考词义<select id="studyGold" disabled></select></label><small id="studyGloss"></small>
    <div class="line"><button class="btn" id="studyAdd">加入样本</button><button class="ref" id="studyCancel">取消编辑</button></div>
   </details>
   <div class="line"><button id="studyDraft" class="ref">在本机存草稿</button><small>手动保存整批原句、标注和假设。共用设备请谨慎。</small></div>
   <small>本页比较首义与扩展 Lesk。要用 MiniLM，请先保存样本 JSON，再按<a class="ref" target="_blank" rel="noopener noreferrer" href="https://github.com/zuozuo4875-ship-it/LexiGraph/blob/v3.5.0/docs/transformer.md#在自己的语料上复查">本地七法实验说明 ↗</a>运行。</small>
  </div>
  <div class="line"><button class="btn primary" id="studyRun">运行对照实验 ${icon('arrow')}</button><span id="studyStatus" role="status"></span></div>
  <details><summary>怎样设计一组自己的样本？</summary>
   <p>为同一个目标词写两种含义的句子。先独立读释义，标好答案，再尝试删除一条线索，用两个版本观察预测是否改变。若语义改变，也要重新标注。</p>
   <p>下载模板并填写 target（目标词）、pos（n、v、a、r）、text（语境）、gold（WordNet 编号）。表头可用中文“目标词、词性、语境、参考词义”。其他列会忽略，预检会标出重复与无效参考词义。</p>
   <p>点击列表中任意一行即可选义、修改。请在离开前手动保存，草稿只保留已加入批次的样本和假设，不包含未提交的编辑、研究笔记或原实验结果。</p>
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
 let checked=false,problems=[]
 const pendingEdit=()=>editing>=0||target.value.trim()||sentence.value.trim()
 const wordCache=new Map()
 // Use the very same candidate inventory as the inference endpoint, including
 // inflected words. A stopword alone cannot leak the actual sentence or gold.
 async function candidates(word,pos){
  const key=JSON.stringify([word,pos])
  if(!wordCache.has(key)){
   if(wordCache.size>=200)wordCache.delete(wordCache.keys().next().value)
   const request=api('context',{target:word,pos,text:'the'})
    .then(({results})=>results.map(({synset,gloss})=>({synset,gloss})))
    .catch(error=>{wordCache.delete(key);throw error})
   wordCache.set(key,request)
  }
  return wordCache.get(key)
 }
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
  run.disabled=preset.value==='custom'&&!checked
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
  if(!validField(target.value.trim(),80)||!part.value){message('请先填写目标词并选择词性。',true);return}
  el('#studyLookup').disabled=true
  try{
   const items=await candidates(sample({target:target.value}).target,part.value)
   if(id!==lookupId||!root.isConnected)return
   if(!items.length)throw Error('未找到候选词义，请核对目标词原形和词性。')
   gold.replaceChildren(new Option('请选择一个参考词义',''),...items.map(o=>new Option(o.synset+' · '+o.gloss,o.synset)))
   gold.disabled=false
   gold.onchange=()=>{el('#studyGloss').textContent=items.find(o=>o.synset===gold.value)?.gloss||''}
   gold.value=items.some(o=>o.synset===selected)?selected:''
   gold.onchange()
   message()
  }catch(e){if(id===lookupId)message(e.message,true)}
  finally{if(id===lookupId)el('#studyLookup').disabled=false}
 }
 function showList(){
  el('#studyList').innerHTML=cases.map((r,i)=>`<div>
   <button data-edit="${i}" title="编辑第 ${i+1} 句"><span><b>${i+1} · ${esc(r.target.slice(0,80)||'未填目标词')}</b> ${esc(r.text.slice(0,200))}</span>
   <small>${/^[nvar]$/.test(r.pos)?pos[r.pos]:'缺少有效词性'} · ${esc(r.gold.slice(0,120)||'未标注')}</small>
   ${problems[i].length?'<strong>'+esc(problems[i].join(' · '))+'</strong>':''}</button>
   <button data-remove="${i}" aria-label="移除第 ${i+1} 句">移除</button></div>`).join('')
 }
 async function refresh(){
  checked=false
  reset()
  const custom=preset.value==='custom',id=revision
  el('#studyDemo').hidden=custom
  el('#studyCustom').hidden=!custom
  el('#studyCount').textContent='样本 '+cases.length+' / 100 句'
  el('#studyDraft').disabled=!cases.length
  el('#studySaveCases').disabled=true
  el('#studyCheck').hidden=!cases.length
  el('#studyFirstIssue').hidden=el('#studyCheckAgain').hidden=true
  editor.open=custom&&!cases.length
  problems=inspect(cases)
  showList()
  if(!custom||!cases.length)return
  const hint=el('#studyCheckText'),rows=cases,issues=problems
  hint.textContent='正在核对候选词义…'
  let cursor=0,failed=false
  async function worker(){
   while(cursor<rows.length&&id===revision&&root.isConnected){
    const i=cursor++,r=rows[i]
    if(!validField(r.target,80)||!/^[nvar]$/.test(r.pos))continue
    try{
     const items=await candidates(r.target,r.pos)
     if(!items.length)issues[i].push('无候选义，请核对词形或词性')
     else if(/\.[nvars]\.\d+$/.test(r.gold)&&!items.some(o=>o.synset===r.gold))issues[i].push('参考义不属于该词及词性')
    }catch{failed=true;issues[i].push('词库请求失败，请重新预检')}
   }
  }
  await Promise.all(Array.from({length:4},worker))
  if(id!==revision||!root.isConnected)return
  const count=issues.filter(row=>row.length).length
  hint.textContent=count?count+' 句待修正，点击对应行编辑。':'预检通过 · 词性、参考义与重复项已核对'
  hint.classList.toggle('studyError',!!count)
  el('#studyFirstIssue').hidden=!count
  el('#studyCheckAgain').hidden=!failed
  checked=!count
  run.disabled=el('#studySaveCases').disabled=!checked
  showList()
  el('#studyOverview').innerHTML=corpusOverview(rows,issues)
  if(checked&&previous)message('运行后与原记录逐句核对。')
 }
 el('#studyCheckAgain').onclick=refresh
 el('#studyFirstIssue').onclick=()=>el('[data-edit="'+problems.findIndex(r=>r.length)+'"]')?.click()
 el('#studyList').onclick=e=>{
  const btn=e.target.closest('button')
  if(!btn)return
  if(pendingEdit()&&!confirm('放弃当前未保存的编辑？'))return
  if(btn.hasAttribute('data-remove')){
   cases.splice(+btn.dataset.remove,1)
   previous=null
   finishEdit();refresh();return
  }
  editing=+btn.dataset.edit
  const r=cases[editing]
  target.value=r.target;part.value=/^[nvar]$/.test(r.pos)?r.pos:'';sentence.value=r.text
  el('#studyEditor summary').textContent='编辑第 '+(editing+1)+' 句'
  el('#studyAdd').textContent='保存修改'
  editor.open=true
  editor.scrollIntoView({block:'nearest'})
  lookup(r.gold)
 }
 target.oninput=part.onchange=clearSenses
 el('#studyLookup').onclick=()=>lookup()
 el('#studyCancel').onclick=()=>{finishEdit();message()}
 el('#studyAdd').onclick=()=>{
  try{
   if(gold.disabled||!gold.value)throw Error('请查询并选择参考词义。')
   const next=cases.slice()
   const i=editing<0?next.length:editing
   if(i>=100)throw Error('每批最多 100 句，请先保存这一批。')
   next[i]=sample({target:target.value,pos:part.value,text:sentence.value,gold:gold.value})
   const errors=inspect(next)[i]
   if(errors.length)throw Error(errors.join(' · '))
   cases=next
   previous=null
   finishEdit();refresh()
  }catch(e){message(e.message,true)}
 }
 function loadCases(input,record){
  if(!Array.isArray(input)||input.length<1||input.length>100)throw Error('请提供 1 至 100 条样本。')
  const next=input.map(sample)
  if(!root.isConnected||((cases.length||pendingEdit())&&!confirm('这将替换当前自编样本。需要保留时请先取消并保存。')))return
  cases=next
  previous=record?.format===format?record:null
  if(record)question.value=typeof record.hypothesis==='string'?record.hypothesis.slice(0,600):hypothesis
  notes.value=typeof record?.notes==='string'?record.notes.slice(0,4000):''
  preset.value='custom'
  finishEdit();refresh()
  el('#studyList').scrollTop=0
  return true
 }
 function draftStatus(){
  try{
   const value=localStorage.getItem(draftKey)
   el('#studyDraftActions').hidden=!value
   if(value){
    el('#studyDraftInfo').textContent='本机有一份草稿'
    const doc=JSON.parse(value)
    if(Array.isArray(doc?.cases)&&Number.isFinite(doc.saved))
     el('#studyDraftInfo').textContent='本机草稿 · '+doc.cases.length+' 句 · '+new Date(doc.saved).toLocaleDateString()
   }
  }catch{/* unavailable storage or corrupt draft; allow explicit deletion */}
 }
 el('#studyDraft').onclick=()=>{
  if(pendingEdit()){message('请先提交或取消当前单句编辑。',true);return}
  try{
   if(localStorage.getItem(draftKey)&&!confirm('覆盖本机已有的草稿？'))return
   localStorage.setItem(draftKey,JSON.stringify({cases,hypothesis:question.value,saved:Date.now()}))
   draftStatus();message('已手动保存 '+cases.length+' 句和假设。后续修改请再次保存。')
  }catch{message('浏览器未能保存，请检查存储权限和剩余空间。',true)}
 }
 el('#studyRestore').onclick=()=>{
  try{
   const doc=JSON.parse(localStorage.getItem(draftKey))
   loadCases(doc.cases,doc)
  }catch{message('无法恢复，请检查浏览器存储或从文件重新导入。',true)}
 }
 el('#studyForget').onclick=()=>{
  if(!confirm('删除这份本机草稿？已载入的句子仍在页面中。'))return
  try{localStorage.removeItem(draftKey);draftStatus();message('已删除本机草稿。')}
  catch{message('无法删除，请检查浏览器存储权限。',true)}
 }
 draftStatus()
 const template=[
  {target:'bank',pos:'n',text:'The river rose overnight and the water reached the bank beside our tent.',gold:'bank.n.01'},
  {target:'bank',pos:'n',text:'Our bank accepts cash deposits and lends money to local firms.',gold:'depository_financial_institution.n.01'}
 ]
 el('#studyTemplate').onclick=()=>dl('wsd-cases.json',template)
 el('#studyCSVTemplate').onclick=()=>csv('wsd-cases.csv',[Object.keys(template[0]),...template.map(Object.values)])
 el('#studySaveCases').onclick=()=>dl('wsd-cases.json',cases)
 el('#studyParse').onclick=async()=>{
  const field=el('#studyPaste'),error=el('#studyPasteError'),id=revision
  error.textContent=''
  try{
   const {pasteTable}=await import('./corpus.js')
   if(id!==revision||!root.isConnected)return
   if(loadCases(pasteTable(field.value))){
    field.value=''
    el('#studyPastePanel').open=false
   }
  }catch(e){error.textContent=e.message}
 }
 el('#studyOpen').onclick=()=>el('#studyImport').click()
 el('#studyImport').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  const id=revision
  try{
   const {readCorpus}=await import('./corpus.js')
   const data=await readCorpus(file)
   if(id!==revision||!root.isConnected)return
   if(Array.isArray(data))loadCases(data)
   else if(data?.format===format)loadCases(data.cases,data)
   else throw Error('请导入 CSV、TSV、XLSX、样本数组或本页导出的实验 JSON。')
  }catch(e){if(id===revision)message(e instanceof SyntaxError?'JSON 格式有误，请按模板检查引号和逗号。':e.message,true)}
 }
 el('#studyCopy').onclick=async()=>{
  const id=revision
  try{
   const data=await api('benchmark')
   if(id===revision&&root.isConnected)loadCases(data.rows)
  }catch(e){if(id===revision)message(e.message,true)}
 }
 preset.onchange=()=>{
  if(pendingEdit()&&!confirm('切换来源将放弃未保存的编辑。继续吗？')){preset.value='custom';return}
  finishEdit();refresh()
 }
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
  if(preset.value==='custom'&&!checked)return
  if(preset.value==='custom'&&pendingEdit()){
   editor.open=true
   message('还有未保存的句子，请先加入样本或取消编辑。',true);return
  }
  reset()
  const id=revision,source=preset.value,initialHypothesis=question.value
  run.disabled=true
  message('正在核对数据…')
  try{
   const {version,wordnet,source_sha256,lexicon_sha256}=await api('health')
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
   execution={format,created:new Date().toISOString(),source,version,wordnet,source_sha256,lexicon_sha256,initialHypothesis,
    parameters,cases:rows.map(sample),stats:summary(rows),rows}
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
