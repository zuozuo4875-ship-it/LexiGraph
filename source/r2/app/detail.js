function snapshot(){return {nodes:nodes.map(n=>({...n})),sel,flags:[...flags],depth,pan:{...pan},R,autoFit,showCross}}
function restore(x){
 ({nodes,sel,flags,depth,pan,R,autoFit,showCross}=x)
 cancelAnimationFrame(anim);closeMenus();paint(true);sidebar(true)
 if(autoFit)fitView(false);else transform()
}
function travel(a,b){
 if(!a.length)return
 b.push(snapshot());restore(a.pop())
}
function navigate(id,w,reset=false,noHistory=false){
 if(!S?.[id])return
 if(Lab.tab()!=='map')Lab.go('map')
 closeMenus();hideTip()
 if(loaded&&nodes.length&&!noHistory){
   if(root().id!==id||root().w!==w){back.push(snapshot());if(back.length>40)back.shift();ahead=[]}
 }
 if(reset){flags=defaultFlags();depth=2;showCross=false}
 const available=adjacent(id,w)
 if(available.length&&!available.some(e=>flags.includes(e.k))){
    flags=[...new Set([...defaultFlags(),...available.map(e=>e.k)])]
    if(!reset)notice('此词义没有匹配的分支，已显示可用关系')
 }
 nodes=[{id,w:label(id,w)}]
 recents=[{id,w:root().w},...recents.filter(t=>t.id!==id||t.w!==root().w)].slice(0,10);write('recent',recents)
 query.value='';query.blur();clearSearchButton();info.classList.remove('open')
 buildGraph()
}
function shortcut(i){
 const t=typeof i==='number'?i:synIndex.get(i)
 if(S[t])navigate(t,S[t][2][0],true)
}
function visitEdge(e){
 if(e.k==='syn'){navigate(e.id,e.w);return}
 if(!flags.includes(e.k)){flags.push(e.k);$('#filter').classList.add('active')}
 if(chosen().k==='syn')navigate(e.id,e.w)
 else expandNode(chosen(),e)
 if(mobile())info.classList.remove('open')
}
function showAtlasEvidence(){
 closeMenus()
 const visible=visibleCrossPairs(),count=visible.reduce((s,p)=>s+p.edges.length,0)
 const jump=n=>'<button data-atlas-point="'+n.uid+'">'+esc(Dictionary.short(n.id,n.w))+'</button>'
 $('#inner').innerHTML='<h2>交叉边依据<button class="square" id="dismiss" aria-label="关闭">'+icon('close')+'</button></h2>'+
   '<p>'+nodes.length+' 个节点 · '+(nodes.length-1)+' 条树边 · 最深 '+Math.max(...nodes.map(n=>n.d))+' 层</p>'+
   '<p>已显示 '+visible.length+' / '+crossPairs.length+' 对交叉边，共 '+count+' 条可见的 WordNet 指针。仅补充非父子词义之间的直接关系，同一对的多条指针共用一条弧线。最多绘制 32 对。</p>'+
   (crossPairs.length?'':'<p>这些词义在当前筛选下没有交叉关系。可以扩展邻域，或切换到有直接交叉关系的词义。</p><div class="tags"><button id="crossExample">探索 cat.n.01 的交叉边</button></div>')+
   (crossPairs.length&&!showCross?'<div class="tags"><button id="revealCross">开启交叉边</button></div>':'')+
   crossPairs.map(({a,b,edges},i)=>'<div class="section"><h4>第 '+(i+1)+' 对 · '+(i<visible.length?'已显示':'未绘制')+'</h4><div class="tags">'+jump(a)+jump(b)+'</div><pre>'+esc(edges.map(crossText).join('\n'))+'</pre></div>').join('')
 $('#dismiss').onclick=()=>modal.close()
 if($('#crossExample'))$('#crossExample').onclick=()=>{
   modal.close();shortcut('cat.n.01');showCross=true;paint()
 }
 if($('#revealCross'))$('#revealCross').onclick=()=>{modal.close();$('#crossAtlas').click()}
 bindAll(modal,'[data-atlas-point]',b=>{
   modal.close()
   const n=byID(+b.dataset.atlasPoint);select(n);flyTo(n)
 })
 modal.showModal();modal.scrollTop=0
}
function setDetailOpen(open){
 info.classList.toggle('open',open)
 $('#fold')?.setAttribute('aria-expanded',open)
 if(!open&&$('#details'))$('#details').scrollTop=0
}
function switchSense(id,w){
 const opened=mobile()&&info.classList.contains('open')
 navigate(id,w)
 if(opened)setDetailOpen(true)
}
function sidebar(reset=false){
 if(!nodes.length)return
 const n=chosen(),id=n.id,[key,pos,aliases,df,ex]=S[id],ss=senses(n.w,id),index=ss.indexOf(id)
 const gs=groups(id,n.w),star=bookmarks.some(q=>q.id===id&&q.w===n.w)
 const synonym=aliases.filter(w=>w.toLowerCase()!==n.w.toLowerCase()),old=$('#details')?.scrollTop||0
 const browsed=n.par!==-1,child=children(n).length
 const links=gs.filter(g=>g[0]!=='syn'),ids=new Set(nodes.map(edgeKey))
 const more=ranked(n.id,n.w).filter(x=>!ids.has(edgeKey(x)))
 const word=n.w,zhText=Dictionary.text(id),labels=bilingual?zh(id):[],pronunciation=ipaOf(word)
 const variants=Dictionary.related(word,pos),parent=browsed?byID(n.par):null
 let origin=browsed?'<div class="section origin"><button class="item" id="parent">'+icon('back')+'<span>'+esc(Dictionary.short(parent.id,parent.w))+'</span>'+sw(n.k)+'<small>'+n.relation+'</small></button></div>':''
 if(browsed&&n.a&&n.k!=='syn')origin=origin.replace('</button></div>','</button><small>'+esc(n.a+' → '+n.b)+' · 词元关系</small></div>')
 const art=esc(sky)
 info.innerHTML='<button id="fold" aria-label="展开或收起词义详情"></button><div id="details">'+
 '<div class="hero"><div class="art" style="background-image:url('+art+')"></div><div class="topline"><span class="meta">'+icon(browsed?'branch':'book')+(browsed?'选中词义':'中心词义')+'</span>'+Dictionary.speaker('朗读英文词条')+'<button id="save" title="'+(star?'取消收藏':'收藏此词义')+'" aria-pressed="'+star+'" class="'+(star?'marked':'')+'">'+icon('star')+'</button></div>'+
 '<h1 lang="en" class="'+(word.length>10?'long':'')+'">'+esc(word)+'</h1>'+
 (labels.length?'<div class="zh">'+esc(labels[0])+'</div>':'')+'</div>'+
 '<div class="section meaning"><div class="sense-nav"><span class="pos">'+posName[pos]+'</span>'+
 (pronunciation?'<span class="ipa" title="词条音标 · 读音可能随词义变化">'+esc(pronunciation)+'</span>':'')+'<div class="grow"></div>'+
 '<button id="before" title="上一个词义" '+(index===0?'disabled':'')+'>'+icon('left')+'</button><button id="senses" title="查看全部词义" aria-controls="popup" aria-expanded="false">词义 '+(index+1)+' / '+ss.length+icon('down')+'</button><button id="after" title="下一个词义" '+(index===ss.length-1?'disabled':'')+'>'+icon('right')+'</button></div>'+
 (zhText?'<p class="def def-zh">'+esc(zhText)+'</p>':'')+
 '<p class="def def-en" lang="en">'+esc(titlecase(df))+(/[.!?]$/.test(df)?'':'.')+'</p>'+
 '<div class="provenance"><span class="code">'+esc(key)+'</span>'+(zhText?'<small>'+esc(sourceZh(id))+'</small>':'')+'</div>'+
 Dictionary.examples(id)+'</div>'+
 origin+
 (labels.length>1||synonym.length||variants.length?'<div class="section word-links">'+
 (labels.length>1?'<div class="dictionary-line"><h3>其他译名</h3><div class="tags">'+labels.slice(1).map(s=>'<button data-lookup="'+esc(s)+'" title="反查中文词条">'+esc(s)+'</button>').join('')+'</div></div>':'')+
 (synonym.length?'<div class="dictionary-line"><h3>同义词</h3><div class="tags">'+synonym.map(s=>'<button data-synonym title="'+esc(Dictionary.short(id,s))+'">'+esc(s)+'</button>').join('')+'</div></div>':'')+
 (variants.length?'<div class="dictionary-line"><h3 title="WordNet 词形表收录的同词性变形">相关词形</h3><div class="tags">'+variants.map(s=>'<button data-lookup="'+esc(s)+'" title="查找相关词形">'+esc(s)+'</button>').join('')+'</div></div>':'')+'</div>':'')+
 '<div class="section relations"><h3>语义关系<div class="grow"></div><small style="font-weight:400">共 '+links.reduce((a,g)=>a+g[1].length,0)+' 条</small></h3>'+
 (links.length?links.map(([k,ls],i)=>'<button data-group="'+i+'" class="grouphead" aria-expanded="false">'+sw(k)+ordered(k,n.id)+'<div class="grow"></div><small>'+ls.length+'</small>'+icon('right')+'</button><div class="listitems" hidden></div>').join(''):'<small>该词义没有其他已记录的语义关系。</small>')+
 '</div></div><div class="foot">'+(browsed?'<button id="reroot" class="primary">'+icon('focus')+'设为中心</button>':'<button id="shuffle">'+icon('dice')+'随机探索</button>')+
 '<button id="more" class="'+(browsed?'':'primary')+'">'+(n.k==='syn'?icon('book')+'查看词义':more.length?icon('plus')+'展开更多':child?icon('fold')+'收起分支':icon('sliders')+'调整关系')+'</button></div>'
 Lab.actionsFor(n)
 Dictionary.bindSpeech(word,ex)
 if(!reset)$('#details').scrollTop=old
 $('#fold').onclick=()=>setDetailOpen(!info.classList.contains('open'))
 $('#fold').setAttribute('aria-expanded',info.classList.contains('open'))
 $('#save').onclick=()=>{
   if(star)bookmarks=bookmarks.filter(x=>x.id!==id||x.w!==n.w)
   else bookmarks.unshift({id,w:n.w})
   write('stars',bookmarks);sidebar()
   notice((star?'已移出收藏':'已收藏 '+word)+(persist?'':'（仅本次打开有效）'))
 }
 $('#before').onclick=()=>switchSense(ss[index-1],word)
 $('#after').onclick=()=>switchSense(ss[index+1],word)
 $('#senses').onclick=()=>popID==='senses'?closeMenus():senseMenu(ss,word,id)
 if($('#parent'))$('#parent').onclick=()=>{const p=byID(n.par);select(p);fitView(true)}
 bindAll(info,'[data-synonym]',(_,i)=>switchSense(id,synonym[i]))
 bindAll(info,'[data-lookup]',b=>{setDetailOpen(false);query.value=b.dataset.lookup;query.focus();lookup()})
 bindAll(info,'.grouphead',(b,i)=>{
   const list=b.nextElementSibling,k=links[i][0],arr=links[i][1]
   list.hidden=!list.hidden
   b.setAttribute('aria-expanded',!list.hidden)
   b.querySelector('i').innerHTML=svgIcon(list.hidden?'right':'down')
   if(list.hidden)return
   list.innerHTML=arr.map(e=>'<button class="item" title="'+esc(e.r+(e.a?' · '+e.a+' → '+e.b:'')+' · '+Dictionary.description(e.id))+'"><span>'+esc(e.w)+'</span><small>'+esc(gloss(e.id)||S[e.id][0])+'</small>'+icon('right')+'</button>').join('')
   bindAll(list,'.item',(_,j)=>visitEdge(arr[j]))
   const d=$('#details'),h=b.getBoundingClientRect().top-d.getBoundingClientRect().top;if(h>d.clientHeight-120)d.scrollTo({top:d.scrollTop+h-64,behavior:reduce?'instant':'smooth'})
 })
 if($('#reroot'))$('#reroot').onclick=()=>focusNode(n)
 if($('#shuffle'))$('#shuffle').onclick=()=>{
   let i
   for(let j=0;j<600;j++){
      i=Math.floor(Math.random()*S.length)
      if(S[i][2][0].length<12&&zh(i).length&&S[i][5].length>=5&&i!==id)break
   }
   shortcut(i)
 }
 $('#more').onclick=()=>{
   if(n.k==='syn'){senseMenu(ss,word,id);return}
   if(more.length)expandNode(n)
   else if(child)collapse(n)
   else filterMenu()
   setDetailOpen(false)
 }
}
info.addEventListener('click',ev=>{
 if(!mobile()||ev.target.closest('button,summary'))return
 if(!info.classList.contains('open'))setDetailOpen(true)
 else if(ev.target.closest('.hero'))setDetailOpen(false)
})
function closeMenus(){
 popup.hidden=result.hidden=true
 query.setAttribute('aria-expanded','false')
 query.removeAttribute('aria-activedescendant')
 $('#senses')?.setAttribute('aria-expanded','false')
 $('#book').classList.remove('on');$('#export').classList.remove('on')
 popID=''
}
let popID=''
function pop(anchor,html,w,type,stay=false){
 if(!stay&&!popup.hidden&&popID===type){closeMenus();return false}
 closeMenus();popID=type;popup.hidden=false;popup.innerHTML=html
 const a=anchor.getBoundingClientRect()
 popup.style.width=Math.min(innerWidth-24,w)+'px'
 const left=type==='filter'?a.left:a.right-popup.offsetWidth
 popup.style.left=Math.max(12,Math.min(innerWidth-popup.offsetWidth-12,left))+'px'
 popup.style.top=Math.max(10,Math.min(innerHeight-12-popup.offsetHeight,a.bottom+8))+'px'
 if(type==='book'||type==='export')anchor.classList.add('on')
 return true
}
function senseMenu(ss,w,id,filter='all'){
 const opts=[...new Set(ss.map(i=>posName[S[i][1]]))]
 const strip=opts.length<2?'':'<div class="sensefilter tags">'+['all',...opts].map(x=>'<button class="'+(filter===x?'picked':'')+'" data-pos="'+x+'" aria-pressed="'+(filter===x)+'">'+(x==='all'?'全部':x)+'</button>').join('')+'</div>'
 const rows=ss.map((q,i)=>({q,i})).filter(x=>filter==='all'||posName[S[x.q][1]]===filter)
 if(pop($('#senses'),'<div class="menuhead">选择词义 · '+esc(w)+'</div>'+strip+rows.map(({q,i})=>Dictionary.row({id:q,w},q===id,i)).join(''),418,'senses',true)){
   $('#senses').setAttribute('aria-expanded','true')
   bindAll(popup,'[data-pos]',b=>senseMenu(ss,w,id,b.dataset.pos))
   bindAll(popup,'.choice',(_,j)=>switchSense(rows[j].q,w))
   const current=popup.querySelector('.on')
   popup.scrollTop=current&&current.offsetTop+current.offsetHeight>popup.clientHeight?
     Math.max(0,current.offsetTop-popup.clientHeight/2):0
 }
}
function filterMenu(stay=false){

 if(pop($('#filter'),'<div class="menuhead">关系筛选 <button id="defaults">恢复默认</button></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:4px">'+
    Object.entries(palette).map(([k,a])=>'<button data-relation="'+k+'" aria-pressed="'+flags.includes(k)+'" class="choice '+(flags.includes(k)?'on':'')+'">'+sw(k)+ordered(k,root().id)+'<div class="grow"></div>'+(flags.includes(k)?icon('check'):'')+'</button>').join('')+
    '</div><div class="menuhead"><button id="every">全部选择</button><button id="done">完成</button></div><div style="font-size:12px;color:#78859a;padding:4px 10px 10px;line-height:1.7">筛选每一层的关系，保留至少一类。点击图例可单独查看一种关系。</div>',340,'filter',stay)){
    bindAll(popup,'[data-relation]',b=>{
        const k=b.dataset.relation
        if(flags.length===1&&flags[0]===k){notice('至少保留一类关系');return}
        flags=flags.includes(k)?flags.filter(f=>f!==k):[...flags,k]
        flags=Object.keys(palette).filter(i=>flags.includes(i))
        buildGraph();filterMenu(true)
    })
    $('#every').onclick=()=>{flags=Object.keys(palette);buildGraph();filterMenu(true)}
    $('#defaults').onclick=()=>{flags=defaultFlags();buildGraph();filterMenu(true)}
    $('#done').onclick=closeMenus
 }
}
function starMenu(stay=false){
 let html='<div class="menuhead">我的收藏 · '+bookmarks.length+'</div>'
 html+=bookmarks.length?bookmarks.map(e=>'<div class="row">'+Dictionary.row(e)+'<button class="square" title="移出收藏">'+icon('close')+'</button></div>').join(''):'<div class="empty">点击词义旁的星标，即可在这里找回它。</div>'
 if(pop($('#book'),html,392,'book',stay)){
   bindAll(popup,'.choice',(_,j)=>navigate(bookmarks[j].id,bookmarks[j].w))
   bindAll(popup,'.square',(_,j)=>{bookmarks.splice(j,1);write('stars',bookmarks);starMenu(true);sidebar()})
 }
}
