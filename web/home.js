import {$,all,api,esc,icon,pos,sample,url} from './shared.js'
import {senseMap} from './sense-map.js'

export function setupSearch(){
 const dialog=$('#lookup'),input=$('#queryLex'),box=$('#matches')
 function result(d){
  const lemma=d.headword||d.lemmas[0]
  const href=url(d.synset)+(lemma===d.lemmas[0]?'':'&lemma='+encodeURIComponent(lemma))
  return `<a class="match" href="${esc(href)}" target="_blank" rel="noopener">
     <strong>${esc(lemma)} ${icon('out')}</strong><span lang="en">${esc(d.phonetic)}</span>
     <span class="lookupLabel">${pos[d.pos]} · ${esc(d.zh.slice(0,3).join('、'))}</span>
     <small class="lookupDefinition">${esc(d.gloss_zh)}</small>
     <small lang="en">${esc(d.gloss)}</small><small class="lookupMeta">${esc(d.synset)}　${esc(d.source_zh)}</small></a>`
 }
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
    items.map(result).join(''):'<p>未找到匹配的词义。试试英文原形、中文词或完整编号。</p><a class="ref" href="/atlas" target="_blank" rel="noopener">进入图谱词典查词形或搜索中文释义 →</a>'
  }catch(err){if(current===revision)box.textContent=err.message}
 }
}

const draw=path=>`<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>`
const waves=draw('M2 7q2.5-3.5 5 0t5 0 5 0 5 0M2 12q2.5-3.5 5 0t5 0 5 0 5 0M2 17q2.5-3.5 5 0t5 0 5 0 5 0')
const bank=draw('M2 9h20L12 3zM3 21h18M5 18V12M10 18V12M14 18V12M19 18V12')
const tools=[
 ['wsd','语境消歧','固定原句，比较改写前后的证据','#5059c9',icon('book')],
 ['diffuse','语义扩散','观察概率如何沿语义关系传播','#087e72',icon('net')],
 ['study/custom','自有语料','粘贴表格，检查标注并运行对照','#b55b19',icon('code')],
 ['quest','寻路挑战','在 24 组词义间寻找连接路径','#8150b9',icon('flag')]
]

export function home(root,h){
 root.classList.add('home')
 root.innerHTML=`<section class="researchStart panel" aria-label="跨数据集验证">
  <div>
   <div class="series">${draw('M3 20h18M5 16v-5m7 5V4m7 12V8')}跨数据集验证 <span>ALLamended</span></div>
   <h2>Transformer 在哪些语境中能选对词义？</h2>
   <p>在四个标注集的 4,917 个实例上比较七种方法。<a class="ref" href="#cross/word?target=child&amp;pos=n&amp;b=transformer&amp;filter=disagree">查看 child 的预测分歧 →</a></p>
  </div>
  <div class="line"><a class="btn" href="#guide/transformer">研究方案</a><a class="btn primary" href="#cross">跨库验证 ${icon('arrow')}</a></div>
 </section>
 <section class="explorer panel" aria-label="语境与词义">
 <div class="intro">
  <div class="overline">WORDNET ${esc(h.wordnet)} <i></i> 词义与语义网络</div>
  <h1><span lang="en">bank</span> 是<b id="which"></b>？</h1>
  <div class="senses" role="group" aria-label="切换语境">
   <button data-case="0" aria-label="语境一，河岸">${waves} 语境一</button>
   <button data-case="1" aria-label="语境二，银行">${bank} 语境二</button>
  </div>
  <p class="sentence" lang="en" aria-live="polite"></p>
  <p class="sentenceZh"></p>
  <div class="commands"><button id="analyze" class="btn primary">查看证据与对照 ${icon('arrow')}</button>
   <a id="atlasGo" class="btn" target="_blank" rel="noopener">展开完整图谱 ${icon('out')}</a></div>
 </div><div id="senseMap"></div>
 </section>
 <section class="launch">
 <div class="line spread"><h2>自主探索</h2><a href="/atlas?page=paired" target="_blank" rel="noopener">同样本相似度对照 ${icon('out')}</a></div>
 <div class="shortcuts">${tools.map(([k,t,d,c,glyph])=>`<a class="panel" style="--tone:${c}" href="#${k}">
  <div class="line spread"><span>${glyph}</span>${icon('arrow')}</div>
  <h3>${t}</h3><p>${d}</p></a>`).join('')}</div>
 <div class="datastrip"><b>Princeton WordNet ${esc(h.wordnet)}</b>
   <span>${h.senses.toLocaleString('en-US')} 个词义</span><span>${h.pointers.toLocaleString('en-US')} 条有向指针</span>
   <a href="/atlas?page=batch" target="_blank" rel="noopener">SimLex-999 评测 ${icon('out')}</a></div>
 </section>`
 let side=0
 function select(i){
  side=i
  root.dataset.side=i
  $('#which',root).textContent=i?'银行':'河岸'
  $('.sentence',root).innerHTML=esc(sample[i].text).replace('bank','<mark>bank</mark>')
  $('.sentenceZh',root).textContent=i?'我们银行吸收现金存款，并向当地企业发放贷款。':'一夜之间河水上涨，漫到了帐篷旁的河岸。'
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
