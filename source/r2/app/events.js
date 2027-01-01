let matches=[],hot=-1
function clearSearchButton(){$('#clear').hidden=!query.value;$('#searchbox kbd').hidden=!!query.value}
function lookup(){
 if(!loaded)return
 closeMenus();clearSearchButton()
 const text=query.value.trim(),q=norm(text),cn=/[\u3400-\u9fff]/.test(text)
 let a=[],intro='',more=''
 if(!q){
   intro='<div class="menuhead">试试这些词</div><div class="tags" style="padding:3px 9px 11px">'+['forest','bank','dog','chair','wet','snore','run'].map(t=>'<button data-example="'+t+'">'+t+'</button>').join('')+'</div>'
   a=recents
 }else if(synIndex.has(text.toLowerCase())){
   let id=synIndex.get(text.toLowerCase());a.push({id,w:S[id][2][0]})
 }else if(cn){
   for(const v of prefix(cnKeys,q)){
      for(const id of cnIndex.get(v))if(!a.some(o=>o.id===id)){
        let w=S[id][2][0]
        if(S[id][0]==='depository_financial_institution.n.01'&&v==='银行')w='bank'
        a.push({id,w,sub:posName[S[id][1]]+' · '+v,exact:v===q})
      }
      if(a.length>32)break
   }
 }else{
   if(W[q])for(const id of W[q])a.push({id,w:label(id,q)})
   let forms=inflect(q),candidates=[...new Set([...forms,...prefix(keys,q)])].filter(v=>v!==q)
   if(a.length&&a.length>5)more=' · 共 '+a.length+' 个词义'
   for(let v of candidates.slice(0,7)){
     if(W[v]){
      let id=W[v][0],isForm=forms.includes(v)
      if(isForm){
        let pos=E[q]&&!q.endsWith('s')||/(ing|ed)$/.test(q)?'v':/e(st|r)$/.test(q)?'a':'n'
        if(/e(st|r)$/.test(q))pos='a'
        id=W[v].find(u=>S[u][1]===pos)??id
      }
      a.push({id,w:label(id,v),sub:(isForm?'可能的原形 · ':'')+W[v].length+' 个词义',exact:isForm})
     }
   }
 }
 matches=a;hot=q&&a.length&&a[0].exact!==false?0:-1
 result.innerHTML=intro+(a.length?'<div class="menuhead">'+(q?'匹配结果'+more:'最近浏览')+(!q?'<button id="clean">清除记录</button>':'')+'</div>'+
   a.map(o=>listEntry(o,o.sub)).join(''):q?'<div class="empty">没有找到「'+esc(text)+'」。<br>请检查拼写，或尝试英文原形。中文词条只覆盖部分词义。</div>':'')
 result.hidden=false;result.scrollTop=0
 bindAll(result,'[data-example]',b=>{const t=b.dataset.example;shortcut(t==='wet'?'wet.a.01':t==='snore'?'snore.v.01':t==='run'?'run.v.01':W[t][0])})
 if($('#clean'))$('#clean').onclick=()=>{recents=[];write('recent',[]);lookup()}
 bindAll(result,'.choice',(_,i)=>enter(i));updateHot()
}
function updateHot(){
 const all=$$('#results .choice')
 all.forEach((b,i)=>b.classList.toggle('hot',i===hot))
 if(all[hot])all[hot].scrollIntoView({block:'nearest'})
}
function enter(i){if(matches[i])navigate(matches[i].id,matches[i].w)}
query.onfocus=lookup;query.oninput=lookup;query.onclick=()=>{if(result.hidden)lookup()}
query.onkeydown=ev=>{
 if(ev.isComposing)return
 if(ev.key.startsWith('Arrow')&&['ArrowDown','ArrowUp'].includes(ev.key)){
  ev.preventDefault();if(result.hidden)lookup();if(!matches.length)return
  hot=hot===-1&&ev.key==='ArrowUp'?matches.length-1:(hot+(ev.key==='ArrowDown'?1:-1)+matches.length)%matches.length;updateHot()
 }
}
$('#searchbox').onsubmit=ev=>{ev.preventDefault();if(!loaded)return;if(result.hidden)lookup();if(hot>=0)enter(hot);else if(matches.length)notice('请选择一个匹配词条')}
$('#clear').onclick=()=>{query.value='';query.focus();lookup()}
function untrace(){
 graph.classList.remove('tracing')
 $$('#world .lit').forEach(e=>e.classList.remove('lit'))
}
function traceBranch(n){
 if(!n||n===root())return
 graph.classList.add('tracing')
 function light(u,prev=false){
   $('#n'+u.uid)?.classList.add('lit')
   if(u!==root())$('#e'+u.uid)?.classList.add('lit')
 }
 for(let t=n;t;t=byID(t.par))light(t)
 for(const x of children(n))light(x)
 visibleCrossPairs().forEach(({a,b},i)=>{
   if(a!==n&&b!==n)return
   $('#cross'+i).classList.add('lit')
   $('#n'+(n===a?b:a).uid).classList.add('lit')
 })
}
function hideTip(){untrace();clearTimeout(tipTimer);$('#tooltip').hidden=true}
function hoverNode(n,e){
 hideTip();if(!popup.hidden||!result.hidden)return;traceBranch(n)
 const tip=$('#tooltip'),x=e.clientX,y=e.clientY
 tipTimer=setTimeout(()=>{
   if(held)return
   tip.innerHTML='<b>'+esc(n.w)+'</b>　'+esc(gloss(n.id))+'<small>'+esc(S[n.id][0])+(n.relation?' · '+esc(n.relation):'')+'</small>'+esc(S[n.id][3].slice(0,230))+(n.a&&n.k!=='syn'?'<small>'+esc(n.a+' → '+n.b)+'</small>':'')
   tip.hidden=false;const q=map.getBoundingClientRect()
   tip.style.left=Math.max(8,Math.min(x-q.left+18,q.width-tip.offsetWidth-12))+'px'
   tip.style.top=Math.max(8,y-q.top+20+tip.offsetHeight<q.height?y-q.top+20:y-q.top-tip.offsetHeight-20)+'px'
 },330)
}
const touches=new Map()
let lastTap={id:null,t:0},pinching=0
function touchLen(){let [a,b]=[...touches.values()];return Math.hypot(a.x-b.x,a.y-b.y)}
function xy(e){let r=map.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}}
graph.onpointerdown=e=>{
 if(e.button!==0||!loaded)return
 hideTip();cancelAnimationFrame(anim)
 if(info.classList.contains('open')){info.classList.remove('open');return}
 const p=xy(e),target=e.target.closest('.node')
 touches.set(e.pointerId,p);graph.setPointerCapture(e.pointerId)
 if(touches.size===2){pinching=touchLen();held=null;clearTimeout(clickTimer);return}
 let n=target?byID(+target.dataset.uid):null
 held={n,start:p,x:n?n.x:pan.x,y:n?n.y:pan.y,uid:e.pointerId};changed=false
}
graph.onpointermove=e=>{
 if(!touches.has(e.pointerId))return
 const p=xy(e);touches.set(e.pointerId,p)
 if(touches.size===2&&pinching){
    const a=touchLen(),[l,r]=[...touches.values()]
    zoomAt(pan.k*a/pinching,(l.x+r.x)/2,(l.y+r.y)/2,false);pinching=a;return
 }
 if(!held||held.uid!==e.pointerId)return
 let dx=p.x-held.start.x,dy=p.y-held.start.y
 if(!changed&&Math.hypot(dx,dy)<4)return
 changed=true;autoFit=false;graph.classList.add('panning');clearTimeout(clickTimer)
 if(held.n){
   const n=held.n;n.x=held.x+dx/pan.k;n.y=held.y+dy/pan.k;n.pinned=true
   $('#n'+n.uid)?.setAttribute('transform','translate('+n.x+','+n.y+')');redrawLinks()
 }else{pan.x=held.x+dx;pan.y=held.y+dy;transform()}
}
function endPointer(e){
 touches.delete(e.pointerId);graph.classList.remove('panning')
 if(touches.size<2)pinching=0
 if(!held||held.uid!==e.pointerId)return
 const n=held.n;held=null
 if(e.type!=='pointerup')return
 if(n&&changed){paint();return}
 if(!n||changed)return
 const now=performance.now()
 if(lastTap.id===n&&now-lastTap.t<310){
   clearTimeout(clickTimer);lastTap={};focusNode(n);return
 }
 lastTap={id:n,t:now}
 clearTimeout(clickTimer)
 clickTimer=setTimeout(()=>{if(nodes.includes(n))tap(n)},220)
}
graph.onpointerup=graph.onpointercancel=endPointer
graph.addEventListener('wheel',e=>{e.preventDefault();hideTip();const t=xy(e);zoomAt(pan.k*Math.exp(-Math.max(-250,Math.min(250,e.deltaY*(e.deltaMode===1?16:1)))*.0017),t.x,t.y,false)},{passive:false})
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('#graph')){clearTimeout(clickTimer);hideTip()}
 if(!e.target.closest('#popup,#find,#filter,#book,#export,#senses')){closeMenus();query.blur()}
})
function help(){
 closeMenus()
 $('#inner').innerHTML='<h2>探索语义图谱<button class="square" id="dismiss" title="关闭">'+icon('close')+'</button></h2>'+
 '<p>每个中心节点对应一个具体词义。箭头从当前概念指向关联概念，颜色表示关系类型，虚线连接同一词义中的同义词。悬停在节点上可查看释义，高亮它到中心的路径与下一层分支。</p>'+
 '<h4>从哪里开始</h4><div class="tags"><button data-jump="bank.n.01">bank · 一词多义</button><button data-jump="wet.a.01">wet · 反义</button><button data-jump="snore.v.01">snore · 蕴含</button><button data-jump="chair.n.01">chair · 部分</button></div>'+
 '<h4>查词和切换词义</h4><p>按 <kbd>/</kbd> 查英文词、短语、词义编号或中文参考词。用方向键选择，回车确认。只有完整匹配和可能的原形会自动选中。点击词义序号可切换释义。中文仅供参考，未收录时保留英文。</p>'+
 '<h4>展开与聚焦</h4><p>单击节点查看详情并尝试展开新分支，再次点击选中的分支可折叠。双击切换中心，后退可返回。词义面板列出所有关系，点开分类后可指定一个词加入图中。小屏上点开底部卡片查看详情。</p>'+
 '<h4>扩展邻域与交叉边</h4><p>“扩展邻域”从外层向内轮流补充邻居，每轮最多加深一层。桌面上限 96 个节点，手机上限 60 个。开启“交叉边”查看已展开词义之间的其他直接关系。薄荷色点划线连接非父子词义，点击节点计数可核对原始指针。导出只含当前显示的关系。</p>'+
 '<h4>控制画面</h4><p>拖动画布或节点，滚轮或双指缩放。拖动的位置在本次展开中保留，切换层数、筛选或重新布局会重置。点击图例单看一种关系。</p>'+
 '<h4>数据与隐私</h4><p>Princeton WordNet 3.0 · '+S.length.toLocaleString('en-US')+' 个词义。中文参考词来自 Chinese Open WordNet，另补充了少量示例译名。收藏和浏览记录仅保存在当前浏览器，未启用本地存储时只在本次打开有效。</p><details><summary>查看数据授权与来源</summary><pre>'+esc($('#notices').textContent)+'</pre></details>'
 Lab.moreHelp();modal.showModal();$('#dismiss').onclick=()=>modal.close()
 bindAll(modal,'[data-jump]',b=>{modal.close();shortcut(b.dataset.jump)})
}
modal.onclick=e=>{if(e.target===modal)modal.close()}
function actions(){
 $('.tools').insertAdjacentHTML('beforeend','<div id="atlasExplore" class="bar">'+
   '<button id="growAtlas" title="扩展邻域" aria-label="扩展邻域">'+icon('branch')+'<span>扩展邻域</span></button>'+
   '<button id="crossAtlas" title="显示或隐藏交叉边" aria-label="交叉边" aria-pressed="false">'+icon('atlasCross')+'<span>交叉边</span></button>'+
   '<button id="atlasCounts" aria-haspopup="dialog"></button></div>')
 $('#growAtlas').onclick=growAtlas
 $('#crossAtlas').onclick=()=>{
   showCross=!showCross;paint()
   notice(!showCross?'已隐藏交叉边':crossPairs.length?'已显示 '+visibleCrossPairs().length+' 对交叉边，点击节点计数查看依据':'暂无交叉关系，可尝试扩展邻域或切换词义')
 }
 $('#atlasCounts').onclick=showAtlasEvidence
 $('#home').onclick=()=>shortcut('forest.n.01')
 $('#prev').onclick=()=>travel(back,ahead);$('#next').onclick=()=>travel(ahead,back)
 bindAll(document,'.depth button',b=>{depth=+b.dataset.d;buildGraph()})
 $('#filter').onclick=()=>filterMenu()
 $('#language').onclick=()=>{bilingual=!bilingual;write('language',bilingual?'both':'en');paint();sidebar();notice(bilingual?'显示中文参考词':'仅显示英文词条')}
 $('#redo').onclick=()=>{buildGraph();notice('已恢复当前层级的初始布局')}
 $('#plus').onclick=()=>zoomAt(pan.k*1.25);$('#minus').onclick=()=>zoomAt(pan.k/1.25)
 $('#pct').onclick=()=>zoomAt(1);$('#fit').onclick=()=>fitView()
 $('#book').onclick=()=>starMenu()
 $('#export').onclick=()=>exportMenu()
 $('#help').onclick=help
 $('#screen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notice('可使用浏览器的全屏快捷键 F11')}}
 document.onfullscreenchange=()=>{$('#screen').innerHTML=icon(document.fullscreenElement?'fold':'full');$('#screen').title=document.fullscreenElement?'退出全屏':'全屏'}
 document.onkeydown=e=>{
   if(e.isComposing||modal.open||e.defaultPrevented)return
   if(e.key==='Escape'){closeMenus();info.classList.remove('open');query.blur();hideTip();return}
   if(e.target.closest('input,textarea,select')||e.ctrlKey||e.metaKey)return
   if(e.key==='/'){e.preventDefault();query.focus();query.select()}
   if(Lab.tab()!=='map')return
   if(e.key==='+'||e.key==='=')zoomAt(pan.k*1.25)
   if(e.key==='-')zoomAt(pan.k/1.25)
   if(e.key==='0')fitView()
   if(e.key==='?')help()
   if(e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();e.key==='ArrowLeft'?travel(back,ahead):travel(ahead,back)}
 }
 let resizeTimer,oldWidth=map.clientWidth,oldHeight=map.clientHeight
 new ResizeObserver(()=>{
   clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{
     if(!loaded||Lab.tab()!=='map')return
     const w=map.clientWidth,h=map.clientHeight
     if(autoFit)fitView(false)
     else{pan.x+=(w-oldWidth)/2;pan.y+=(h-oldHeight)/2;transform()}
     if(!popup.hidden&&w!==oldWidth)closeMenus();oldWidth=w;oldHeight=h
     
   },70)
 }).observe(map)
}
