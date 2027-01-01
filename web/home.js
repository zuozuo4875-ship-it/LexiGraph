import {$,all,api,esc,icon,pos,sample,url} from './shared.js'
import {senseMap} from './sense-map.js'

export function setupSearch(){
 const dialog=$('#lookup'),input=$('#queryLex'),box=$('#matches')
 let revision=0
 function open(){
  if(dialog.open)return
  box.innerHTML='<p>选择词义，进入图谱实验室</p><div class="examples">'+
   ['bank','森林','crane','dog.n.01','光','language'].map(w=>'<button>'+w+'</button>').join('')+'</div>'
  input.value=''
  dialog.showModal()
  input.select()
 }
 $('#openLookup').onclick=open
 $('.dismiss',dialog).onclick=()=>dialog.close()
 dialog.onclose=()=>revision++
 dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
 document.addEventListener('keydown',e=>{
  if(e.key!=='/'||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||document.querySelector('dialog[open]')||
     e.target.closest('input,textarea,select,[contenteditable]'))return
  e.preventDefault();open()
 })
 box.onclick=e=>{
  const hint=e.target.closest('button')
  if(hint){input.value=hint.textContent;dialog.querySelector('form').requestSubmit()}
 }
 input.oninput=()=>{revision++;box.replaceChildren()}
 $('form',dialog).onsubmit=async e=>{
  e.preventDefault()
  const word=input.value.trim()
  if(!word){input.focus();box.textContent='请输入检索词';return}
  const current=++revision
  box.innerHTML='<p>正在检索 WordNet 词库…</p>'
  try{
   const {items}=await api('senses',{word})
   if(current!==revision)return
   box.scrollTop=0
   box.innerHTML=items.length?`<p>${items.length} 个候选词义 · 在新标签页展开图谱</p>`+
    items.map(d=>`<a class="match" href="${url(d.synset)}" target="_blank" rel="noopener">
     <strong>${esc(d.synset)} ${icon('out')}</strong><span>${pos[d.pos]}　${esc(d.zh.slice(0,3).join('、'))}</span>
     <small lang="en">${esc(d.gloss)}</small></a>`).join(''):'<p>未找到匹配的词义。试试英文原形、中文词或完整编号。</p>'
  }catch(err){if(current===revision)box.textContent=err.message}
 }
}

const draw=path=>`<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>`
const waves=draw('M2 7q2.5-3.5 5 0t5 0 5 0 5 0M2 12q2.5-3.5 5 0t5 0 5 0 5 0M2 17q2.5-3.5 5 0t5 0 5 0 5 0')
const bank=draw('M2 9h20L12 3zM3 21h18M5 18V12M10 18V12M14 18V12M19 18V12')
const tools=[
 ['cross','跨库验证','对比 MiniLM 与六种基线','4 个语料库 · 4,917 例','#47e4ff','M3 4v17h18M8 16v-4m5 4V5m5 11V9'],
 ['study/custom','自有语料','导入标注，比较预测差异','对照实验','#af93ff','M3 6q0-4 9-4t9 4v12q0 4-9 4t-9-4zm0 0c0 5 18 5 18 0M3 12c0 5 18 5 18 0'],
 ['diffuse','语义扩散','追踪词义间的概率传播','PageRank','#50ebbb','M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M8 7a6.5 6.5 0 0 0 0 10M16 7a6.5 6.5 0 0 1 0 10M5 4a10.5 10.5 0 0 0 0 16M19 4a10.5 10.5 0 0 1 0 16'],
 ['quest','寻路挑战','寻找词义间的连接路径','24 组路径','#ffb877','M8 18a3 3 0 1 0-6 0 3 3 0 1 0 6 0M22 5a3 3 0 1 0-6 0 3 3 0 1 0 6 0M8 18h9a3 3 0 1 0 0-6H7a3.5 3.5 0 0 1 0-7h9']
]
export function home(root,h){
 root.classList.add('home')
 root.innerHTML=`<section class="explorer" aria-label="语境与词义">
 <div class="intro">
  <div class="overline">${draw('M2 10v4m4-8v12m4-16v20m4-17v14m4-11v8m4-6v4')}语义探索<i></i>WORDNET ${esc(h.wordnet)}</div>
  <h1 lang="en">bank <span>/bæŋk/</span><small>n.</small></h1>
  <div class="senses" role="group" aria-label="切换语境">
   <button data-case="0">${waves} 河岸</button><button data-case="1">${bank} 银行</button>
  </div>
  <p class="sentence" lang="en" aria-live="polite"></p>
  <div class="commands"><button id="analyze">查看消歧依据 ${icon('arrow')}</button>
   <a id="atlasGo" target="_blank" rel="noopener">展开完整图谱 ${icon('out')}</a></div>
 </div><div id="senseMap"></div>
 </section>
 <section class="launch">
 <div class="line spread"><h2>研究工具</h2><a href="#guide/transformer">${icon('book')} 实验指引 ${icon('arrow')}</a></div>
 <div class="shortcuts">${tools.map(([k,t,d,s,c,path])=>`<a style="--tone:${c}" href="#${k}">
  <div class="line spread"><span>${draw(path)}</span>${icon('arrow')}</div>
  <h3>${t}</h3><p>${d}</p><small>${s}</small></a>`).join('')}</div>
 <div class="datastrip"><b>Princeton WordNet ${esc(h.wordnet)}</b>
   <span>${h.senses.toLocaleString('en-US')} 个词义</span><span>${h.pointers.toLocaleString('en-US')} 条有向指针</span>
   <a href="/atlas?page=paired" target="_blank" rel="noopener">同样本相似度对照 ${icon('out')}</a>
   <a href="/atlas?page=batch" target="_blank" rel="noopener">SimLex-999 评测 ${icon('out')}</a></div>
 </section>`
 let side=0
 function select(i){
  side=i
  root.dataset.side=i
  $('.sentence',root).innerHTML=esc(sample[i].text).replace('bank','<mark>bank</mark>')
  $('#atlasGo',root).href=url(i?'depository_financial_institution.n.01':'bank.n.01')
  const hub=$('.nucleus',root)
  hub.setAttribute('href',$('#atlasGo',root).href)
  hub.setAttribute('aria-label',i?'展开银行的完整图谱':'展开河岸的完整图谱')
  all('[data-case]',root).forEach(el=>el.setAttribute('aria-pressed',String(+el.dataset.case===i)))
 }
 const cleanup=senseMap($('#senseMap',root),select)
 all('.senses [data-case]',root).forEach(el=>{
  el.onclick=()=>select(+el.dataset.case)
 })
 $('#analyze',root).onclick=()=>{location.hash='wsd/'+side}
 return cleanup
}
