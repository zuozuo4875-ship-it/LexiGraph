function outputSVG(){
 const heading=S[root().id][0],b=box(),w=Math.ceil(Math.max(400,b.w+120,210+textWidth(heading,13,false))),h=Math.ceil(b.h+180)
 const g=world.cloneNode(true);g.removeAttribute('transform')
 g.querySelectorAll('.node:not(.selected) .aura').forEach(e=>e.remove())
 g.querySelector('.selected .face')?.setAttribute('filter','url(#selectionGlow)')
 g.querySelectorAll('.on-path > path').forEach(e=>{e.setAttribute('stroke-width','2.6');e.setAttribute('stroke-opacity','1')})
 const defs=$('#defs').cloneNode(true)
 defs.insertAdjacentHTML('beforeend','<filter id="selectionGlow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#4556cc" flood-opacity=".28"/></filter>')
 g.querySelectorAll('[tabindex]').forEach(e=>e.removeAttribute('tabindex'))
 return {w,h,content:'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><title>LexiGraph · '+esc(heading)+'</title><metadata>'+esc($('#notices').textContent)+'</metadata>'+defs.outerHTML+'<rect width="100%" height="100%" fill="#f6f8fc"/><g transform="translate('+(w/2-b.cx)+' '+(88-b.t)+')">'+g.outerHTML+'</g><g fill="#303c5e" font-family="Arial,Microsoft YaHei,sans-serif"><text x="28" y="37" font-weight="bold" font-size="20">LexiGraph</text><text x="'+(w-30)+'" y="36" text-anchor="end" font-size="13">'+esc(heading)+'</text><text x="28" y="'+(h-27)+'" font-size="12">Princeton WordNet 3.0 · Chinese Open WordNet</text></g></svg>'}
}
function download(data,ext){
 const a=document.createElement('a');a.href=URL.createObjectURL(data)
 a.download='LexiGraph_'+S[root().id][0].replace(/[^a-zA-Z0-9-_.]/g,'_')+'.'+ext
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000)
 notice('已生成 '+ext.toUpperCase()+' 文件')
}
async function exportAs(ext){
 closeMenus()
 try{
 if(ext==='png'||ext==='svg'){
   if(ext==='png'&&Lab.is3D()){download(await Orbit.snapshot(),'png');return}
   const {content,w,h}=outputSVG(),blob=new Blob([content],{type:'image/svg+xml;charset=utf-8'})
   if(ext==='svg'){download(blob,ext);return}
   const img=new Image(),url=URL.createObjectURL(blob);img.src=url;await img.decode()
   const cv=document.createElement('canvas'),scale=Math.min(2.5,6500/Math.max(w,h))
   cv.width=Math.ceil(w*scale);cv.height=Math.ceil(h*scale)
   cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height)
   URL.revokeObjectURL(url)
   cv.toBlob(b=>b?download(b,'png'):notice('请改用 SVG 导出'),'image/png')
   return
 }
 const v=nodes.map(n=>({uid:n.uid,synset:S[n.id][0],word:n.w,chinese:zh(n.id),
   definition:S[n.id][3],definition_zh:meaningZh(n.id),definition_zh_source:sourceZh(n.id),depth:n.d,x:n.x,y:n.y}))
 const links=nodes.slice(1).map(n=>({source:n.par,target:n.uid,relation:n.relation,symbol:n.p,sourceLemma:n.a,targetLemma:n.b}))
 const extra=visibleCrossPairs().flatMap(p=>p.edges)
 if(extra.length){
   for(const link of links)link.role='tree'
   for(const e of extra)links.push({...e,role:'cross'})
 }
 if(ext==='graphml'){
   // Keep map occurrences separate, including different lemmas of the same synset.
   const attrs=(a)=>Object.entries(a).map(([k,x])=>'<data key="'+k+'">'+esc(x)+'</data>').join('')
   const keys=(target,ids)=>ids.map(k=>'<key for="'+target+'" id="'+k+'" attr.name="'+k+'" attr.type="string"/>').join('')
   const body='<?xml version="1.0" encoding="UTF-8"?><graphml xmlns="http://graphml.graphdrawing.org/xmlns">'+
     keys('node',['label','synset','gloss','zh','gloss_zh','gloss_zh_source','depth'])+
     keys('edge',['relation','symbol','sourceLemma','targetLemma','role'])+'<graph id="WordNet" edgedefault="directed">'+
     v.map(n=>'<node id="n'+n.uid+'">'+attrs({label:n.word,synset:n.synset,gloss:n.definition,zh:n.chinese.join(' / '),
       gloss_zh:n.definition_zh,gloss_zh_source:n.definition_zh_source,depth:n.depth})+'</node>').join('')+
     links.map(({source,target,...rest},i)=>'<edge id="e'+i+'" source="n'+source+'" target="n'+target+'">'+attrs(rest)+'</edge>').join('')+'</graph></graphml>'
   download(new Blob([body],{type:'application/xml'}),ext)
 }else if(ext==='json')download(new Blob([JSON.stringify({root:S[root().id][0],nodes:v,edges:links,notice:$('#notices').textContent},null,2)],{type:'application/json'}),ext)
 else{
   const header=['source_synset','source_word','symbol','relation','target_synset','target_word','source_lemma','target_lemma']
   if(extra.length)header.push('role')
   header.push('source_zh','target_zh','source_definition_zh','target_definition_zh','source_definition_zh_source','target_definition_zh_source')
   const data=[header,...links.map(e=>{
     const p=byID(e.source),n=byID(e.target)
     const row=[S[p.id][0],p.w,e.symbol,e.relation,S[n.id][0],n.w,e.sourceLemma,e.targetLemma]
     if(extra.length)row.push(e.role)
     row.push(zh(p.id).join(' / '),zh(n.id).join(' / '),meaningZh(p.id),meaningZh(n.id),sourceZh(p.id),sourceZh(n.id))
     return row
   })]
   const quote=x=>'"'+String(x??'').replace(/"/g,'""')+'"'
   download(new Blob(['\uFEFF'+data.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),ext)
 }
 }catch(e){notice('导出失败，请尝试其他格式');console.error(e)}
}
function exportMenu(){
 if(pop($('#export'),'<div class="menuhead">导出当前图谱 · '+nodes.length+' 个节点</div>'+[['png',Lab.is3D()?'三维快照':'高清图片'],['svg','二维矢量图'],['json','节点与连线'],['csv','关系表'],['graphml','当前子图']].map(([ext,t])=>'<button class="choice" data-ext="'+ext+'">'+icon(['png','svg'].includes(ext)?'image':'file')+'<div>'+t+'</div><small>'+ext.toUpperCase()+'</small></button>').join(''),259,'export')){
   bindAll(popup,'button',b=>exportAs(b.dataset.ext))
 }
}
async function boot(){
 try{
  if(!('DecompressionStream'in window))throw Error('请使用较新版本的 Edge 或 Chrome 打开此文件。')
  const tag=$('#payload'),b=atob(tag.textContent.trim());tag.remove()
  const a=new Uint8Array(b.length)
  for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i)
  const stream=new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))
  const all=await new Response(stream).json();all.dict=await readDictionary();bootIndex(all);Lab.init(all.extra)
  loaded=true;actions()
  const params=new URLSearchParams(location.search)
  const focus = synIndex.get(params.get('sense')?.toLowerCase())
  const id = focus ?? W.forest[0]
  // Retain the spelling used to reach a sense, including a non-head lemma.
  const alias=params.get('lemma')||lexZh.heads?.[id]
  navigate(id,label(id,alias),true,true)
  const tab = params.get('page')
  if (['pair','near','net','batch','paired','matrix','log'].includes(tab)) Lab.go(tab)
  $('#busy').hidden=true;query.disabled=false;document.querySelector('header').inert=false
 }catch(e){console.error(e);$('#busy').innerHTML='<b>词库打开失败</b><p>'+esc(e.message)+'</p>请将完整文件下载到本地后，用新版 Edge 或 Chrome 打开。'}
}
query.disabled=true;document.querySelector('header').inert=true
requestAnimationFrame(()=>requestAnimationFrame(boot))
