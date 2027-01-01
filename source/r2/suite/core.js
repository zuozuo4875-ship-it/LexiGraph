// The UI is kept in a closure so the 1.x map can also run independently.
const Lab=(()=>{
'use strict'
const content=$('#labBody'),tabs=$('#labNav'),graphTab=$('#atlas')
const fmt=(n,p=3)=>Number.isFinite(n)?n.toFixed(p):'—'
const num=n=>Number.isFinite(n)?n.toLocaleString('en-US'):'—'
const percent=(x,p=1)=>Number.isFinite(x)?fmt(100*x,p)+'%':'—'
const cap=(x,n=24)=>x.length>n?x.slice(0,n-1)+'…':x
const pos=id=>S[id]?.[1]==='s'?'a':S[id]?.[1]
const word=id=>S[id]?.[2][0]||''
const sid=id=>S[id]?.[0]||''
const sidOf=x=>synIndex.get(x?.toLowerCase())
const today=()=>new Date().toISOString()
const ranks=['path','wup','lch','res','lin']
const metric={path:'Path',wup:'Wu–Palmer',lch:'LCH',res:'Resnik',lin:'Lin'}
const tone=['#4e58d9','#148a84','#9260ce','#cc763d','#2875ae']
const dic={map:'图谱探索',pair:'双词比较',batch:'批量评测',net:'全网概览',log:'实验记录'}
const glyphs={
map:'<circle cx="5" cy="8" r="2.5"/><circle cx="19" cy="5" r="2.5"/><circle cx="17" cy="19" r="2.5"/><path d="m7 9 8 8M7 7l9-2m2 3-1 8"/>',
pair:'<circle cx="4" cy="6" r="2.6"/><circle cx="20" cy="18" r="2.6"/><path d="M7 6h8a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h8"/>',
batch:'<path d="M3 3v18h18M8 16v-4m5 4V5m5 11V9"/>',
net:'<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.5" ry="9.5"/><path d="M3 12h18"/>',
log:'<path d="M6 3h14v18H6a2.5 2.5 0 0 1-2-2.5v-13A2.5 2.5 0 0 1 6 3ZM4 18q1-2 3-2h13M9 8h6m-6 4h4"/>',
swap:'<path d="M3 7h18l-4-4M21 17H3l4 4"/>',play:'<path d="M6 3l14 9-14 9Z"/>',upload:'<path d="M12 15V3l5 5m-5-5-5 5M4 15v5h16v-5"/>',
pin:'<path d="M5 4q0-1 1-1h12q1 0 1 1v17l-7-5-7 5Z"/>',
checklist:'<path d="m3 6 2 2 3-4m3 2h10M3 13l2 2 3-4m3 2h10M4 20h17"/>'
}
Object.assign(paths,glyphs)
let tab='map',space=false,extra,icMode='intrinsic',icTagged,log=[],orbitZoom=1
const icNames={intrinsic:'结构信息量',tagged:'标注频次信息量'}
const cfg={version:'LexiGraph Research 3.2.0',wordnet:'Princeton WordNet 3.0',language:'Chinese Open WordNet 1.4 + supplementary labels',root:'actual roots only',distance:'minimum sum of upward hops via a common hypernym, @ and @i',hierarchy:'longest root-to-node depth, root=1',simlex:'Hill, Reichart & Korhonen (2015), https://doi.org/10.1162/COLI_a_00237'}
const provenance=()=>({...cfg,ic:icMode,definition:icMode==='intrinsic'?'ln(POS size / unique subtree size)':'ln(total POS mass / unique subtree mass). mass per synset = WordNet index.sense tags + 1'})
function init(data){
 extra=data;setIC('intrinsic');pairView='path';pairA=resolve('dog.n.01');pairB=resolve('cat.n.01')
 log=read('experiments2')
 if(!Array.isArray(log))log=[]
 tabs.innerHTML=Object.entries(dic).map(([k,t])=>`<button data-page="${k}" class="${k==='map'?'here':''}">${icon(k)}${t}${k==='log'?'<span id="nLogs"></span>':''}</button>`).join('')+'<span class="state"><b></b> WordNet 3.0 · 本地运行</span>'
 tabs.inert=false;tabs.setAttribute('aria-label','研究工具')
 updateCount()
 bindAll(tabs,'[data-page]',b=>go(b.dataset.page))
 $('#spaceBtn').onclick=()=>{space=!space;syncMap();if(!space)fitView(true)}
 $('#home').title='图谱首页 · forest'
 document.addEventListener('click',e=>{
   if(!e.target.closest('.picker'))$$('.pickerMenu').forEach(p=>p.hidden=true)
 })
 $('#export').addEventListener('click',ev=>{if(tab!=='map'){ev.stopImmediatePropagation();closeMenus();exportCurrent()}},true)
}
function setIC(mode){
 icMode=mode==='tagged'?'tagged':'intrinsic'
 if(icMode==='tagged'){
   if(!icTagged)icTagged=Float64Array.from(extra.mass,(v,i)=>v?Math.log(extra.total[S[i][1]]/v):0)
   Sim.init(S,{...extra.taxonomy,ic:icTagged})
 }else Sim.init(S,extra.taxonomy)
}
function currentIC(id){let x=extra.taxonomy;return icMode==='tagged'?icTagged[id]:x.ic[pos(id)]?.[x.count[id]]}
function syncMap(){
 if(!loaded||tab!=='map')return
 $('#orbit').hidden=!space
 map.classList.toggle('space',space)
 $('#spaceBtn').textContent=space?'2D':'3D'
 $('#spaceBtn').title=space?'返回二维图谱':'切换到三维图谱'
 if(!space){
  Orbit.close()
  $('#hint').textContent=nodes.length===1?'此筛选下暂无可见分支':'单击展开　·　双击聚焦　·　拖动调整位置'
  return
 }
 cancelAnimationFrame(anim)
 $('#hint').textContent='拖动旋转　·　Shift 拖动平移　·　双击聚焦'
 Orbit.open($('#orbit'),nodes,S,Z,u=>{const n=byID(u);if(n)select(n)},u=>{const n=byID(u);if(n)focusNode(n)},{palette,bilingual,crossPairs:visibleCrossPairs(),selected:chosen().uid,onZoom:k=>{orbitZoom=k;$('#pct').textContent=Math.round(k*100)+'%'}})
}
function actionsFor(n){
 const extraBtns=document.createElement('div')
 extraBtns.className='atools';extraBtns.innerHTML=`<button title="在双词比较中作为左侧词义" id="intoA">${icon('pair')}设为 A</button><button title="在双词比较中作为右侧词义" id="intoB">设为 B</button><button id="intoPair">双词比较 ${icon('right')}</button>`
 $('.meaning').append(extraBtns)
 $('#intoA').onclick=()=>{pairA={id:n.id,w:n.w};notice('已设 A · '+sid(n.id)+'，可继续在图谱选择 B')}
 $('#intoB').onclick=()=>{pairB={id:n.id,w:n.w};notice('已设 B · '+sid(n.id))}
 $('#intoPair').onclick=()=>{pairView='path';if(n.id!==pairA.id&&n.id!==pairB.id)pairA={id:n.id,w:n.w};go('pair')}
}
function go(k){
 if(k==='near'){pairView='near';k='pair'}
 if(k==='paired'||k==='matrix'){view=k;k='batch'}
 if(!Object.hasOwn(dic,k))return
 if(tab==='map'&&space)Orbit.close()
 closeMenus();hideTip();if(modal.open)modal.close()
 info.classList.remove('open')
 tab=k;graphTab.hidden=k!=='map';content.hidden=k==='map'
 $('#export').title=k==='map'?'导出图谱':'导出当前结果'
 $('#export').setAttribute('aria-label',$('#export').title)
 for(const b of $$('[data-page]')){
   b.classList.toggle('here',b.dataset.page===k)
   b.setAttribute('aria-pressed',b.dataset.page===k)
   if(b.dataset.page===k)b.scrollIntoView({block:'nearest',inline:'nearest'})
 }
 if(k==='map'){
   content.innerHTML=''
   if(nodes.length){syncMap();if(!space&&autoFit)fitView(false)}
 }else{
   render();content.scrollTop=0
 }
}
function render(){
 const last=content.scrollTop
 if(tab==='map')return
 content.innerHTML='<div id="lab"></div>'
 ;({pair:comparison,batch:batchPage,net:netPage,log:journal})[tab]()
 content.scrollTop=last
}
function resolve(t,p=''){
 const q=norm(t)
 let id=sidOf(t.trim()),w=t.trim()
 if(id==null){
    if(cnIndex.has(q)){id=cnIndex.get(q).find(i=>!p||pos(i)===p);w=q==='银行'?'bank':''}
    else id=W[q]?.find(i=>!p||pos(i)===p)
 }
 if(id==null||!S[id]||(p&&pos(id)!==p))return null
 return {id,w:label(id,w)}
}
function button(id,t,i='',kind='btn'){return `<button id="${id}" class="${kind}">${i?icon(i):''}${t}</button>`}
function selectOf(id,vals,v){return `<select aria-label="${esc(id)}" id="${id}">${Object.entries(vals).map(([k,t])=>`<option value="${esc(k)}" ${v===k?'selected':''}>${esc(t)}</option>`).join('')}</select>`}
function toggles(id,vals,v){return `<div class="rseg" id="${id}">${Object.entries(vals).map(([k,t])=>`<button data-key="${esc(k)}" class="${k===v?'picked':''}">${esc(t)}</button>`).join('')}</div>`}
function onseg(id,fn){if($('#'+id))bindAll($('#'+id),'button',b=>fn(b.dataset.key))}
function heading(t,desc,actions=''){
 return `<div class="labheadline"><div><h1>${t}</h1><p>${desc}</p></div><div class="rowtools">${actions}</div></div>`
}
function card(t,g,act='',cl=''){return `<section class="card ${cl}"><div class="ch"><h2>${t}</h2>${act}</div>${g}</section>`}
function numberCards(arr){return '<div class="kpis">'+arr.map(([label,value,unit])=>`<div><span>${label}</span><b>${value}</b><small>${unit}</small></div>`).join('')+'</div>'}
function table(header,rows,cl=''){return `<div class="twrap"><table class="${cl}"><thead><tr>${header.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(col=>'<td>'+col+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`}
function gotoWord(id,show=''){return !S[id]?'—':`<button class="term" data-word="${id}" title="${esc(sid(id)+' · '+S[id][3])}">${esc(show||word(id))}</button>`}
function bindTerms(){
 bindAll(content,'[data-word]',b=>shortcut(+b.dataset.word))
 bindAll(content,'[data-snap]',b=>{if(currentRecord())recordCurrent()})
 if($('#chooseIC'))$('#chooseIC').onchange=e=>{setIC(e.target.value);render()}
 if($('#method'))$('#method').onclick=methods
}
function saveFile(name,body,mime='text/plain;charset=utf-8'){
 const a=document.createElement('a');a.download='LexiGraph-'+name;a.href=URL.createObjectURL(body instanceof Blob?body:new Blob([body],{type:mime}))
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000)
 notice('已生成 '+a.download)
}
function jsonOut(name,o){saveFile(name+'.json',JSON.stringify(o,null,2),'application/json')}
function csvOut(name,rows){
 // Treat user input and WordNet strings as text in spreadsheets.
 function quote(x){let v=String(x??'');if(typeof x==='string'&&/^\s*[=+@-]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'}
 saveFile(name+'.csv','\uFEFF'+rows.map(r=>r.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8')
}
function noteDialog(title,html){
 $('#inner').innerHTML=`<h2>${title} <button class="square" id="dismiss" aria-label="关闭">${icon('close')}</button></h2>${html}`
 $('#dismiss').onclick=()=>modal.close()
 if(!modal.open)modal.showModal();modal.scrollTop=0
}
function methods(){
 noteDialog('计算口径与限制',`<p>仅计算同词性的两个名词或两个动词。沿上位词与实例上位词指针向上搜索，包含节点自身。找不到共同祖先时保留空值，不补虚拟根。根深度为 1，多继承取最长深度。</p>
 <h4>路径与层级</h4><p>d 为两端到公共祖先的最少总边数。Path = 1/(1+d)。LCH = ln(2D/(1+d))，D 为该词性最大节点深度。Wu–Palmer = 2h/(2h+a+b)，h 为最深公共祖先深度，a 和 b 为到该祖先的最短距离。</p>
 <h4>信息量 IC</h4><p>结构信息量使用 ln(N/m)，N 为该词性词义总数，m 是包含自身的去重子树大小。标注频次来自 WordNet index.sense，先给每个词义加 1，再对同词性总质量及去重子树质量取对数比。</p>
 <p>Resnik 取公共祖先中最高的 IC。Lin 为其两倍除以两端 IC 之和。相同根节点的 Lin 约定为 1。最短路径转折点、最深公共祖先和信息量最大的公共祖先可能不同。表内均为原始值，热图中 LCH 以 ln(2D) 归一，Resnik 以 ln(N) 或 ln(总质量) 归一。</p>
 <h4>评测与引用</h4><p>Spearman 对并列值取平均秩，Pearson 直接用原始数值。跳过无效项，不用零填充。首义基线未做语境消歧，最高 Lin 会偏向多义词。</p><p>SimLex-999 · Hill, Reichart & Korhonen (2015)。作者给出词性和 0–10 的人工相似度评分。详见程序帮助中的数据与文献说明。</p>`)
}
function moreHelp(){
 $('#inner h2').insertAdjacentHTML('afterend',`<p>先搜索 bank，用右侧词义箭头切换河岸和金融机构。分别查看上位词，再切换展开层数。比较两词时，在“双词比较”里明确选择 A 和 B 的词义。</p>
 <p>要检验相似度指标，打开“批量评测 → 同样本对照”。固定词对，再改变选义策略或信息量。要研究连边规则，打开“全网概览”下载对照表。</p>
 <p>点击“记录实验”，在“实验记录”里写下假设、样本、结果和限制。用 JSON 保存参数，换设备后可导入复算。</p><div class="tags"><button id="toMethods">算法与评测口径</button><button id="startPair">比较 dog 和 cat</button><button id="startPaired">同样本对照</button><button id="startNetwork">全网概览</button></div>`)
 $('#startPaired').onclick=()=>go('paired');$('#startNetwork').onclick=()=>go('net')
 $('#toMethods').onclick=methods;$('#startPair').onclick=()=>{pairView='path';pairA=resolve('dog.n.01');pairB=resolve('cat.n.01');go('pair')}
}
function normValue(o,k,id){
 if(!Number.isFinite(o[k]))return null
 if(k==='lch')return o.lchNorm
 if(k==='res')return o.res/Math.log(icMode==='tagged'?extra.total[pos(id)]:extra.taxonomy.axes[pos(id)].n)
 return o[k]
}
const snapBtn=()=>'<button class="btn solid" data-snap>'+icon('pin')+'记录实验</button>'
const icBtn=()=>selectOf('chooseIC',icNames,icMode)
const methodBtn=()=>button('method','计算方法','help')

