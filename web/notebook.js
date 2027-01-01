import {$,esc,title,icon,pct,fmt,dl,toast,table} from './shared.js'

// Snapshots deliberately omit raw sentences, labels, predictions and model inputs.
const store='lexigraph.notebook.v1',format='lexigraph-notebook-v1',limit=2*1024*1024
const methods={first:'首义基线',gloss:'简化 Lesk',local:'本义加权',extended:'扩展 Lesk',
 fallback:'扩展＋回退',transfer:'跨库词频',transformer:'Transformer'}
const datasets={demo:'自编样例',custom:'自有样本',senseval2:'Senseval-2',senseval3:'Senseval-3',
 semeval2013:'SemEval-2013',semeval2015:'SemEval-2015'}
const source=s=>s?(s.kind==='cross'?'跨库验证':'对照实验')+' · '+datasets[s.set]:'研究计划'
const uuid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
const date=r=>new Date(r.created).toLocaleString('zh-CN',{hour12:false})
const integer=(v,n)=>Number.isInteger(v)&&v>=0&&v<=n
const validText=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)
function exact(value,fields){
 const keys=fields.split(' ')
 return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&
   keys.every(k=>Object.hasOwn(value,k))
}
const token=v=>typeof v==='string'&&/^[a-f\d]{32}$/.test(v)
const digest=v=>typeof v==='string'&&/^[a-f\d]{64}$/.test(v)
const attribution='ALLamended · Maru 等（ACL 2022） · https://github.com/SapienzaNLP/wsd-hard-benchmark · CC BY-NC 4.0 · https://creativecommons.org/licenses/by-nc/4.0/'

function validSnapshot(s){
 if(s===null)return true
 if(!exact(s,'kind set version initial parameters sampleHash a b n hitA hitB answeredA answeredB gain losses'))return false
 const {kind,set,n,a,b,hitA,hitB,answeredA,answeredB,gain,losses}=s
 return (kind==='cross'?set!=='custom':kind==='study'&&['demo','custom'].includes(set))&&
  typeof set==='string'&&Object.hasOwn(datasets,set)&&validText(s.version,48)&&validText(s.initial,600)&&
  validText(s.parameters,6000)&&(s.sampleHash===''||digest(s.sampleHash))&&
  typeof a==='string'&&typeof b==='string'&&a!==b&&Object.hasOwn(methods,a)&&Object.hasOwn(methods,b)&&
  integer(n,5000)&&n>0&&integer(answeredA,n)&&integer(answeredB,n)&&
  integer(hitA,answeredA)&&integer(hitB,answeredB)&&integer(gain,Math.min(hitB,n-hitA))&&
  Array.isArray(losses)&&losses.length===hitA-hitB+gain&&new Set(losses).size===losses.length&&
  losses.every(v=>validText(v,100)&&/^[\w.-]+$/.test(v))
}

function validate(doc){
 const invalid=()=>{throw Error('工作区格式或计数有误。请使用本页导出的 JSON 备份。')}
 if(!exact(doc,'format attribution entries')||doc.format!==format||doc.attribution!==attribution||
   !Array.isArray(doc.entries))invalid()
 if(doc.entries.length>150)throw Error('最多保存 150 条记录，请先备份并清理旧版本。')
 const ids=new Set()
 for(const r of doc.entries){
  if(!exact(r,'id parent created title hypothesis notes counterexamples snapshot')||
    !token(r.id)||ids.has(r.id)||(r.parent!==''&&(!token(r.parent)||r.parent===r.id))||
    !validText(r.created,30)||!Number.isFinite(Date.parse(r.created))||
    !validText(r.title,120)||!r.title.trim()||!validText(r.hypothesis,600)||
    !validText(r.notes,4000)||!validText(r.counterexamples,2000)||!validSnapshot(r.snapshot))invalid()
  ids.add(r.id)
 }
 return doc.entries
}
const pack=entries=>({format,attribution,entries})
function read(){
 let raw
 try{raw=localStorage.getItem(store)}catch{throw Error('浏览器禁止本地存储，请允许本站保存数据。')}
 if(raw===null)return []
 try{return validate(JSON.parse(raw))}catch{throw Error('本机工作区损坏或版本不兼容，已暂停写入以保护原记录。')}
}
function write(entries){
 const doc=pack(entries)
 validate(doc)
 if(new Blob([JSON.stringify(doc,null,2)]).size>limit)throw Error('工作区超过 2 MiB，请先备份并删除部分记录。')
 try{localStorage.setItem(store,JSON.stringify(doc))}
 catch{throw Error('本地空间不足或浏览器已禁止存储。请先备份，未写入本次更改。')}
}
function append(fields,parent=''){
 const entry={id:uuid(),parent,created:new Date().toISOString(),...fields}
 const list=read()
 write([entry,...list])
 return entry
}

export function readCrossEntry(id){
 const saved=token(id)&&read().find(r=>r.id===id)?.snapshot
 if(saved?.kind!=='cross')throw Error('本机没有找到该实验。请在保存记录的浏览器打开，或先导入工作区备份。')
 let params
 try{params=JSON.parse(saved.parameters)}catch{throw Error('无法读取这份记录的实验参数。')}
 if(!params||typeof params!=='object')throw Error('无法读取这份记录的实验参数。')
 return {saved,params}
}

export async function sampleDigest(rows){
 // Web Crypto may be unavailable over plain HTTP on a local network.
 if(!crypto.subtle)return ''
 const raw=JSON.stringify(rows.map(r=>[r.id,r.target,r.pos,r.text,r.gold]))
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))
 return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}

async function snapshot({report,selected,a='first',b='extended',scope,pos,metric,view,execution}){
 const input=report||execution,kind=report?'cross':'study',rows=report?selected.rows:execution.rows
 if(!rows.length)throw Error('当前范围没有样本，调整筛选条件后再保存。')
 const params={'WordNet':input.wordnet,'词库 SHA-256':input.source_sha256,'词库数据 SHA-256':input.lexicon_sha256}
 if(report){
  const {unit,seed,repeats}=report.protocol,model=report.transformer
  Object.assign(params,{'范围':scope,'词性':pos,'矩阵指标':metric,'逐例复核':view,'聚类单位':unit,'随机种子':seed,'重采样轮数':repeats,
   '标签训练来源（跨库词频）':selected.train,'全样本 SHA-256':report.cases_sha256,'算法 SHA-256':report.engine_sha256,
   'Transformer':model?.model,'模型版本':model?.revision,'输入协议':model?.protocol,'最大长度':model?.max_tokens,
   '池化方法':model?.pooling,'评分方法':model?.similarity,'预测 SHA-256':model?.predictions_sha256})
  // Existing intervals and p-values must never be pasted onto an exploratory subset.
  if(scope===report.protocol.scope&&pos===report.protocol.pos){
   const pair=t=>(t.a===a&&t.b===b)||(t.a===b&&t.b===a)
   const test=report.inference?.tests.find(t=>t.dataset===selected.id&&t.total===rows.length&&pair(t))
   if(test)params['双侧分组符号翻转检验']={groups:test.groups,mode:test.mode,draws:test.draws,p:test.p,
    family_size:report.inference.family_size,p_holm:test.p_holm}
   const contrast=selected.contrasts.find(pair)
   if(contrast?.interval95_pp){
    const [lo,hi]=contrast.interval95_pp
    params['B − A 描述性 95% 区间（百分点）']=contrast.a===a?[lo,hi]:[-hi,-lo]
   }
  }
 }else params['消歧参数']=execution.parameters
 const result={kind,set:report?selected.id:execution.source,version:input.version,
  initial:report?report.hypothesis:execution.initialHypothesis,parameters:JSON.stringify(params,null,2),
  sampleHash:'',a,b,n:rows.length,hitA:0,hitB:0,answeredA:0,answeredB:0,gain:0,losses:[]}
 for(const r of rows){
  const left=report?r.results[a]:{prediction:r.baseline,correct:r.baseline_correct}
  const right=report?r.results[b]:r
  result.hitA+=Number(left.correct)
  result.hitB+=Number(right.correct)
  result.answeredA+=Number(left.prediction!==null)
  result.answeredB+=Number(right.prediction!==null)
  if(left.correct&&!right.correct)result.losses.push(String(r.id))
  if(!left.correct&&right.correct)result.gain++
 }
 result.sampleHash=await sampleDigest(rows)
 return result
}

export async function saveExperiment(input){
 try{
  const s=await snapshot(input)
  const entry=append({title:`${datasets[s.set]} · ${methods[s.b]} 对照 ${methods[s.a]}`,
   hypothesis:input.hypothesis??s.initial,notes:input.notes??'',counterexamples:'',snapshot:s})
  toast('已存入工作区 · '+s.n+' 个实例的摘要与 '+s.losses.length+' 个仅 A 命中的编号')
  return entry
 }catch(e){toast(e.message);return null}
}

const difference=s=>fmt((s.hitB-s.hitA)*100/s.n,2)
const info=s=>[
 ['实验来源',source(s)],['程序版本',s.version],['实例总数',s.n],
 ['A · 对照',methods[s.a]],['B · 比较',methods[s.b]],
 ['A 命中',s.hitA+' / '+s.n+' · '+pct(s.hitA/s.n)],['B 命中',s.hitB+' / '+s.n+' · '+pct(s.hitB/s.n)],
 ['A / B 覆盖率',pct(s.answeredA/s.n)+' / '+pct(s.answeredB/s.n)],
 ['仅 A / 仅 B 命中',s.losses.length+' / '+s.gain],['B − A（百分点）',difference(s)]
]
function compare(current,other){
 const x=current.snapshot,y=other.snapshot
 const same=x&&y&&x.sampleHash&&x.sampleHash===y.sampleHash&&x.n===y.n
 const message=!x||!y?'包含研究计划，仅比较文字记录。':!same?
  '样本指纹不同或不可用。两次结果不能直接归因于算法变化。':
  x.a!==y.a?'样本指纹相同，但基线不同。请分别核对两组比较方向。':
  '样本指纹与基线名称一致。仍需核对版本和参数，摘要不能代替逐例配对检验。'
 const fields=r=>[['保存时间',date(r)],['假设',r.hypothesis],['反例',r.counterexamples],['笔记',r.notes],
  ...(r.snapshot?[...info(r.snapshot),['样本 SHA-256',r.snapshot.sampleHash],['运行参数',r.snapshot.parameters]]:[])]
 const left=new Map(fields(current)),right=new Map(fields(other))
 const keys=[...new Set([...left.keys(),...right.keys()])]
 return `<p class="tip">${message}</p>`+table(['核对项','当前 · '+esc(current.title),'对照 · '+esc(other.title)],
  keys.map(k=>[left.get(k)===right.get(k)?k:`<b class="nbChanged">${k}</b>`,esc(left.get(k)??'—'),esc(right.get(k)??'—')]))
}
function renderSnapshot(s,id){
 const item=(method,hit,answered)=>`<div><small>${method}</small><strong>${pct(hit/s.n)}</strong>
  <small>命中 ${hit} / ${s.n} · 作答 ${answered}</small></div>`
 const route=s.kind==='cross'?'#cross/replay?entry='+id:'#study'+(s.set==='custom'?'/custom':'')
 return `<section class="nbSnapshot">
  <div class="line spread"><b>${source(s)} · LexiGraph ${esc(s.version)}</b>
   <a class="ref" href="${route}" rel="noopener" target="_blank">重新打开实验 ${icon('out')}</a></div>
  <div class="nbScores">${item('A · '+methods[s.a],s.hitA,s.answeredA)}${item('B · '+methods[s.b],s.hitB,s.answeredB)}
   <div><small>命中率差 · B − A</small><strong>${difference(s)}</strong><small>个百分点 · 弃答计错</small></div></div>
  <details><summary>原始假设、参数与样本指纹</summary><p>${esc(s.initial)||'运行前未填写假设。'}</p>
   <pre class="mono">${esc(s.parameters)}</pre><p class="mono">所选实例 SHA-256　${s.sampleHash||'浏览器不支持，未计算'}</p>
   <small>样本指纹包含当前实例的编号、词元、词性、原句和参考义，次序改变也会影响指纹。请用原始 JSON 复算。</small></details>
  <details id="nbCases"><summary>仅 A 命中 ${s.losses.length} 条 · 仅 B 命中 ${s.gain} 条</summary>
   <p>${s.kind==='cross'?'点“查看”恢复当时的配对与范围，定位到选中的实例。':'请在原实验 JSON 中按行号查找仅首义命中的反例。'}点击编号加入反例笔记。</p>
   ${s.losses.length?'<input type="search" id="nbCaseQuery" aria-label="查找反例编号" placeholder="查找反例编号"><div id="nbIds"></div>':''}
  </details></section>`
}

export function notebook(root){
 const el=s=>$(s,root)
 root.classList.add('notebook')
 root.innerHTML=title('个人工作区','保存假设、实验摘要与反例。每次修订保留一份独立版本。',
  `<button class="btn" id="nbImport">导入备份</button><input type="file" accept=".json,application/json" id="nbFile" hidden>
   <button class="btn" id="nbExport">${icon('down')} 导出工作区</button><button class="btn primary" id="nbNew">新建假设</button>`)+
  `<div class="nbGrid">
  <aside class="panel block"><div class="line spread"><h2>实验历史</h2><small id="nbCount"></small></div>
   <input type="search" aria-label="检索历史" placeholder="搜索假设、方法或实例编号" id="nbSearch" maxlength="120">
   <div id="nbHistory"></div>
   <div class="nbLinks"><a class="ref" href="#cross">跨库验证 ${icon('arrow')}</a><a class="ref" href="#study">对照实验 ${icon('arrow')}</a></div>
   <small>在实验结果中点“保存到实验记录”，即可留存当前比较的摘要和反例编号。原句和逐例结果需另存完整实验 JSON。</small>
  </aside>
  <div class="panel block" id="nbEditor"></div></div>
  <p class="muted spaced">记录只保存在当前浏览器和站点，清理网站数据可能丢失。请定期导出备份。手填文字随备份导出，避免填写隐私信息。ALLamended 外部标注限非商业研究。</p>`
 let entries=[],current=null,dirty=false
 const editor=el('#nbEditor'),search=el('#nbSearch')
 function reload(){
  entries=read().sort((a,b)=>b.created.localeCompare(a.created))
  history()
 }
 function history(){
  const q=search.value.trim().toLowerCase()
  const list=entries.filter(r=>!q||[r.title,r.hypothesis,r.notes,r.counterexamples,source(r.snapshot),
   r.id,r.snapshot?.version,r.snapshot?.parameters,r.snapshot?.initial,r.snapshot?.losses.join(' '),
   methods[r.snapshot?.a],methods[r.snapshot?.b]].join(' ').toLowerCase().includes(q))
  el('#nbCount').textContent=list.length+' / '+entries.length
  el('#nbExport').disabled=!entries.length
  el('#nbHistory').innerHTML=list.map(r=>`<button data-entry="${r.id}" aria-pressed="${r.id===current?.id}">
   <small>${source(r.snapshot)}　${r.parent?'修订':''}</small><b>${esc(r.title)}</b><small>${date(r)} · ${r.id.slice(0,8)}</small></button>`).join('')||
   `<p class="muted">${entries.length?'暂无匹配记录。':'先写下可检验的假设，或从实验页保存第一份结果。'}</p>`
 }
 function safe(fn){
  try{fn()}catch(e){toast(e.message)}
 }
 const discard=()=>!dirty||confirm('尚有未保存的修改，确定放弃吗？')
 function open(record=null){
  dirty=false
  current=record
  const s=record?.snapshot,alternatives=record?entries.filter(r=>r.id!==record.id):[]
  history()
  editor.innerHTML=`<div class="line spread"><h2>${record?'记录详情':'规划新实验'}</h2>
   ${record?`<small>${date(record)} · ${record.id.slice(0,8)}${record.parent?' · 修订自 '+record.parent.slice(0,8):''}</small>`:''}</div>
   ${s?renderSnapshot(s,record.id):'<p class="tip">先明确实验指标和预测方向，再写出什么结果会推翻假设。可在笔记中注明数据来源、算法参数和排除条件。</p>'}
   <form id="nbForm">
    <label>记录名称<input id="nbTitle" maxlength="120" required placeholder="例如 低频词上的迁移效果"></label>
    <label>研究假设<textarea id="nbHypothesis" maxlength="600" rows="2" placeholder="我预计……，因为……。"></textarea></label>
    <label>反例与可能解释<textarea id="nbCounter" maxlength="2000" rows="2" placeholder="标注实例编号、预测变化和待验证的解释"></textarea></label>
    <label>研究笔记<textarea id="nbNotes" maxlength="4000" rows="4" placeholder="版本与参数、观察结果、局限及后续验证方案"></textarea></label>
    <div class="line spread"><button class="btn primary" id="nbSave" type="submit">${record?'另存修订版':'保存假设'}</button>
     <small id="nbState" role="status"></small>${record?'<button type="button" class="ref" id="nbDelete">删除此版本</button>':''}</div>
   </form>
   ${alternatives.length?`<div class="nbCompare"><label>对照其他记录<select id="nbCompare"><option value="">选择历史版本或其他实验</option></select></label>
    <div id="nbDiff"></div></div>`:''}`
  const fields={title:'#nbTitle',hypothesis:'#nbHypothesis',counterexamples:'#nbCounter',notes:'#nbNotes'}
  for(const [k,id] of Object.entries(fields))el(id).value=record?.[k]||''
  const form=el('#nbForm')
  form.oninput=()=>{dirty=true;el('#nbState').textContent='尚未保存，离开前请保存'}
  form.onsubmit=e=>{
   e.preventDefault()
   safe(()=>{
    const data=Object.fromEntries(Object.entries(fields).map(([k,id])=>[k,el(id).value.trim()]))
    if(!data.title)throw Error('请填写记录名称。')
    const next=append({...data,snapshot:s||null},record?.id)
    search.value=''
    reload();open(next);toast('已保留此版本')
   })
  }
  if(el('#nbIds')){
   const ids=el('#nbIds'),query=el('#nbCaseQuery')
   query.oninput=()=>{
    const matches=s.losses.filter(id=>id.includes(query.value.trim()))
    ids.innerHTML=matches.slice(0,20).map(id=>`<span class="nbInstance"><button class="chip" data-case-id="${id}">${id}</button>
     ${s.kind==='cross'?`<a class="ref" href="#cross/replay?entry=${record.id}&amp;id=${id}" target="_blank" rel="noopener" aria-label="查看实例 ${id}">查看 ↗</a>`:''}</span>`).join('')+
     `<small>显示 ${Math.min(20,matches.length)} / ${matches.length}，可按编号查找。</small>`
   }
   query.oninput()
   ids.onclick=e=>{
    const id=e.target.dataset.caseId
    if(!id)return
    const box=el('#nbCounter'),next=(box.value?box.value+'\n':'')+id+'　'
    if(next.length>box.maxLength){toast('反例笔记已满，请先整理。');return}
    box.value=next;form.oninput();box.focus()
   }
  }
  if(!record)return
  el('#nbDelete').onclick=()=>safe(()=>{
   if(!confirm('删除这个版本及其未保存内容？其他版本将保留。'))return
   write(read().filter(r=>r.id!==record.id))
   reload();open(entries[0]);toast('此版本已删除')
  })
  if(alternatives.length){
   const select=el('#nbCompare')
   for(const row of alternatives)select.add(new Option(row.title+' · '+row.id.slice(0,8),row.id))
   select.onchange=()=>{
    const other=alternatives.find(r=>r.id===select.value)
    el('#nbDiff').innerHTML=other?compare(record,other):''
   }
  }
 }
 search.oninput=history
 el('#nbHistory').onclick=e=>{
  const item=e.target.closest('[data-entry]')
  if(item&&discard()){
   open(entries.find(r=>r.id===item.dataset.entry))
   if(innerWidth<900)editor.scrollIntoView()
  }
 }
 el('#nbNew').onclick=()=>{if(discard()){open();el('#nbTitle').focus()}}
 el('#nbExport').onclick=()=>safe(()=>dl('lexigraph-notebook.json',pack(read())))
 el('#nbImport').onclick=()=>el('#nbFile').click()
 el('#nbFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file||!discard())return
  try{
   if(file.size>limit)throw Error('备份文件不能超过 2 MiB。')
   const incoming=validate(JSON.parse(await file.text()))
   if(!root.isConnected)return
   const old=read(),byId=new Map(old.map(r=>[r.id,r]))
   const added=incoming.filter(r=>{
    if(!byId.has(r.id))return true
    if(JSON.stringify(byId.get(r.id))!==JSON.stringify(r))throw Error('同一编号对应不同内容，导入已取消。')
    return false
   })
   if(!added.length){toast('没有新记录，重复项已跳过。');return}
   write([...added,...old])
   search.value=''
   reload();open(added[0]);toast('已合并 '+added.length+' 条新记录。')
  }catch(err){toast(err instanceof SyntaxError?'备份 JSON 格式错误。':err.message)}
 }
 const changed=e=>{
  if(e.key!==store&&e.key!==null)return
  safe(()=>{reload();if(!dirty)open(entries.find(r=>r.id===current?.id)||entries[0])
   else toast('其他标签页修改了记录，请先保存手填内容。')})
 }
 try{reload();open(entries[0])}
 catch(err){editor.textContent=err.message;return}
 window.addEventListener('storage',changed)
 return ()=>window.removeEventListener('storage',changed)
}
