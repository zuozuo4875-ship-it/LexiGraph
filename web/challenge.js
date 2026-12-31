// A bounded navigation game. Every selectable link is a WordNet semantic pointer.
const labels=['入门','进阶','专家'],STORE='lexigraph.seek.v1'
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const two=n=>String(n).padStart(2,'0')
const drawings={
 route:'<circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="6" r="2.5"/><path d="M8 18h9a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h9"/>',
 trophy:'<path d="M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2c0 5 2 7 5 7m11-7h4c0 5-2 7-5 7M12 15v5m-5 1h10"/>',
 medal:'<circle cx="12" cy="9" r="6.5"/><path d="m8 14-2 8 6-3 6 3-2-8m-7-5 2 2 4-4"/>',
 next:'<path d="M3 12h17m-6-6 6 6-6 6"/>',left:'<path d="M21 12H4m6-6-6 6 6 6"/>',
 bulb:'<path d="M9 17c0-3-4-4-4-8a7 7 0 1 1 14 0c0 4-4 5-4 8ZM10 21h4M12 17v-6"/>',
 reset:'<path d="M3 12a9 9 0 1 1 2 6M3 5v7h7"/>',
 close:'<path d="m5 5 14 14M5 19 19 5"/>',menu:'<path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1"/>',
 star:'<path d="m12 2 3.05 6.3 6.95 1-5 4.88 1.17 6.87L12 17.8l-6.17 3.25L7 14.18 2 9.3l6.95-1Z"/>',
 check:'<path d="m4 12 5 5L20 6"/>',target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>'
}
const icon=(k,size=17)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+drawings[k]+'</svg>'
const button=(k,caption,s='',attr='')=>'<button type="button" class="quest-btn '+s+'" data-quest-action="'+k+'" '+attr+'>'+caption+'</button>'
const badgeList=[
 ['初见','通过第一关',p=>p.wins>=1,'route'],
 ['领航','连续通过三关',p=>p.streakMax>=3,'medal'],
 ['直达','在五个关卡取得三星',p=>p.perfect>=5,'star'],
 ['全境','通过全部关卡',p=>p.wins===24,'trophy']
]
function starfield(){
 let t=371
 const rand=()=>((t=16807*t%2147483647)/2147483647)
 return '<svg class="quest-sky" viewBox="0 0 840 480" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'+
 Array.from({length:235},()=>'<circle cx="'+(840*rand()).toFixed(1)+'" cy="'+(480*rand()).toFixed(1)+'" r="'+(.2+rand()**3*1.4).toFixed(1)+'" fill="#cce8ff" opacity="'+(.13+rand()*.68).toFixed(2)+'"/>').join('')+
 '<g transform="rotate(-24 205 244)" fill="none" stroke="#a3d2f0" stroke-width=".7">'+[1,2,3,4,5].map(i=>'<ellipse cx="205" cy="244" rx="'+(140+i*43)+'" ry="'+(85+i*16)+'" stroke-opacity=".16" '+(i%2?'stroke-dasharray="2 7"':'')+'/>').join('')+'</g></svg>'
}
const pending=new WeakMap()
export async function mount(root,api){
 const mountToken={};pending.set(root,mountToken)
 const page=document.createElement('div');page.className='quest'
 page.innerHTML='<div class="quest-loading">正在载入本地关卡…</div>';root.replaceChildren(page)
 let data
 try{
  const res=await fetch('/assets/challenges.json')
  if(!res.ok)throw new Error(String(res.status))
  data=await res.json()
  if(!data?.levels?.length||data.version!==1)throw new Error('关卡数据版本不匹配')
 }catch(e){
  page.innerHTML='<div class="quest-loading">题库未能载入　'+button('retry','重新载入')+'</div>'
  page.querySelector('button').onclick=()=>mount(root,api);return
 }
 if(pending.get(root)!==mountToken||page.parentElement!==root)return
 const {words,levels,relations}=data
 let store={scores:{},current:0,streak:0,streakMax:0,last:-1},session=true
 try{
  const v=JSON.parse(localStorage.getItem(STORE)||'null')
  if(v&&typeof v.scores==='object'&&v.scores){
   for(let i=0;i<levels.length;i++)if([1,2,3].includes(v.scores[i]))store.scores[i]=v.scores[i]
   for(const k of ['current','streak','streakMax','last'])if(Number.isSafeInteger(v[k])&&v[k]>=0)store[k]=v[k]
  }
 }catch{session=false}
 function save(){try{localStorage.setItem(STORE,JSON.stringify(store))}catch{session=false}}
 let index=levels[store.current]?store.current:0,L,trail,usedHint,usedUndo,shown,highlight,fail,done,stars,moving=false
 const sky=starfield()
 const now=()=>trail[trail.length-1],remain=()=>L.limit-trail.length+1
 const rel=(u,v)=>relations[L.links[u]?.find(a=>a[1]===v)?.[0]]||''
 function nextBest(){
   const t=now(),i=L.solution.indexOf(t)
   if(i>=0)return L.solution[i+1]
   return L.links[t]?.find(([,v])=>L.dist[v]===L.dist[t]-1)?.[1]
 }
 const summary=()=>({...store,wins:Object.keys(store.scores).length,perfect:Object.values(store.scores).filter(x=>x===3).length})
 function start(i){
   index=i;L=levels[i];store.current=i
   trail=[L.start];done=usedHint=usedUndo=shown=fail=false;highlight='';stars=0;save();render()
 }
 function pick(i){
   if(moving||done||fail||!L.links[now()]?.[i])return
   const v=L.links[now()][i][1]
   trail.push(v);highlight=''
   if(v===L.end){
     done=true
     stars=shown?1:1+Number(!usedHint)+Number(!usedUndo&&trail.length===L.solution.length)
     store.scores[index]=Math.max(store.scores[index]||0,stars)
     if(store.last!==index){
       store.streak=usedUndo||shown?0:store.streak+1
       store.last=index
       store.streakMax=Math.max(store.streakMax,store.streak)
     }
     save()
   }else if(L.dist[v]===null||L.dist[v]>remain()||!L.links[v]){
     fail=true;store.streak=0;store.last=-1;save()
   }
   moving=true;render();setTimeout(()=>{moving=false},220)
 }
 function phrase(k){return h(words[k].word)+(words[k].zh?' <small>'+h(words[k].zh)+'</small>':'')}
 function road(path,extended=false){
  return path.map((k,i)=>'<div class="quest-mark '+(i===path.length-1?'quest-latest':'')+'">'+
   (i?'<div class="quest-step">'+h(rel(path[i-1],k))+'</div>':'')+
   '<button type="button" class="quest-key" data-quest-word="'+h(k)+'"><b>'+phrase(k)+'</b>'+icon('info',14)+'</button>'+
   (extended?'<div class="quest-en"><code>'+h(k)+'</code> · '+h(words[k].def)+'</div>':'')+'</div>').join('')
 }
 function map(){
  const id=now(),opts=L.links[id]||[],n=opts.length
  if(done||fail){
    const actual=trail.length-1
    return '<div role="status" class="quest-final '+(fail?'quest-missed':'')+'">'+
     '<div class="quest-emblem">'+icon(done?'trophy':'route',40)+'</div>'+
     '<h3>'+(done?'抵达 '+h(words[L.end].word):'这条路还差几步')+'</h3>'+
     (done?'<div class="quest-stars" aria-label="'+stars+' 星">'+[1,2,3].map(j=>'<span class="'+(j<=stars?'quest-earned':'')+'">'+icon('star',25)+'</span>').join('')+'</div>':'')+
     '<p>'+(done?'本次用了 '+actual+' 步，最短可用 '+(L.solution.length-1)+' 步。':('从 '+h(words[id].word)+' 出发，'+(L.dist[id]==null?'剩余步数内无法抵达。':'至少还需要 '+L.dist[id]+' 步，当前只剩 '+remain()+' 步。')))+'</p>'+
     (done?button('next',(index===levels.length-1?'查看关卡':'下一关')+icon('next'),'quest-accent'):button('undo',icon('left')+'退回上一步','quest-accent'))+'</div>'
  }
  const slots=opts.map((_,i)=>50+((i-(n-1)/2)*(n===4?23:n===3?29:34)))
  return '<div class="quest-plane">'+
   '<svg class="quest-links" aria-hidden="true" viewBox="0 0 800 380" preserveAspectRatio="none">'+slots.map((y,i)=>{
     const d='M180 190 C325 190 332 '+y*3.8+' 492 '+y*3.8
     return '<path d="'+d+'" stroke="'+(highlight===opts[i][1]?'#65f2c5':'#94acdc')+'" opacity=".62" stroke-width="1.5" fill="none"/><path class="quest-pulse" style="animation-delay:-'+(i*.56)+'s" d="'+d+'" stroke="#8cffe1" stroke-width="2.7" stroke-linecap="round" stroke-dasharray="4 305" fill="none" pathLength="309"/>'
   }).join('')+'</svg>'+
   '<button type="button" data-quest-word="'+h(id)+'" class="quest-hub" title="'+h(id)+'"><span>当前位置</span><b>'+h(words[id].word)+'</b><small>'+h(words[id].zh||id)+'</small></button>'+
   opts.map(([p,k],i)=>'<button type="button" class="quest-option '+(highlight===k?'quest-lit':'')+'" style="top:'+slots[i]+'%;--delay:'+i*40+'ms" data-quest-pick="'+i+'" title="'+h(k+' · '+words[k].def)+'"><span class="quest-index">'+(i+1)+'</span><span class="quest-copy '+(words[k].word.length>14?'quest-long':'')+'"><small>'+h(relations[p])+'</small><b>'+h(words[k].word)+'</b>'+(words[k].zh?'<span>'+h(words[k].zh)+'</span>':'')+'</span>'+icon('next',17)+'</button>').join('')+
   '</div>'
 }
 function render(){
  let stats=summary(),left=remain(),actions=(done?'':button('undo',icon('left')+'退回','',trail.length===1?'disabled':'')+button('hint',icon('bulb')+'提示','',fail?'disabled':''))+button('restart',icon('reset')+'重试')+button('solution',icon('route')+'最短路径')
  page.innerHTML='<div class="quest-inner">'+
   '<div class="quest-top"><div><h1>语义寻路</h1><p>沿着 WordNet 的真实关系，在限定步数内找到目标词义。</p></div>'+
   '<div class="quest-controls"><span class="quest-stat">'+icon('trophy')+store.streak+' 连胜</span>'+button('levels',icon('menu')+'关卡 '+two(index+1)+' / '+levels.length,'quest-outlined')+'</div></div>'+
   '<div class="quest-grid"><section class="quest-stage">'+sky+
   '<div class="quest-bar"><span><strong>第 '+two(index+1)+' 关</strong>　'+h(L.name)+'</span><span class="quest-pill">'+labels[L.tier]+'</span></div>'+
   map()+
   '<div class="quest-bottom">'+(done?'挑战完成，可对照最短路径复盘。':fail?'本次试探超过步数预算，退回后可继续。':highlight?(trail.length===1?h(L.clue):'提示　·　沿“'+h(rel(now(),highlight))+'”前往 '+h(words[highlight].word)+'，还需 '+L.dist[now()]+' 步。'):'选择下一站　·　可按数字键选择，点击当前词查看释义')+'</div></section>'+
   '<aside class="quest-log"><div class="quest-goal"><div class="quest-overline">'+icon('target',18)+'目标词义</div>'+
   '<button type="button" data-quest-word="'+h(L.end)+'">'+phrase(L.end)+icon('info',15)+'</button><code>'+h(L.end)+'</code><p>'+h(words[L.end].def)+'</p></div>'+
   '<div class="quest-gauge"><div><b>剩余步数</b><span>'+left+' / '+L.limit+'</span></div><div class="quest-track">'+Array.from({length:L.limit},(_,i)=>'<i class="'+(i<left?'quest-litbar':'')+'"></i>').join('')+'</div></div>'+
   '<div class="quest-list" aria-live="polite">'+road(trail)+'</div></aside></div>'+
   '<div class="quest-controls quest-actions">'+actions+button('rules',icon('info')+'规则','quest-rule')+'</div>'+
   '<section class="quest-awards"><div><strong>'+stats.wins+' / '+levels.length+' 关</strong><span>最佳连胜 '+stats.streakMax+(session?'':'　仅本次会话保存')+'</span></div>'+
   badgeList.map(([title,desc,test,svg])=>'<button type="button" class="quest-badge '+(test(stats)?'quest-got':'')+'" data-quest-action="rules" title="'+h(desc)+'"><i>'+icon(svg,23)+'</i><span><b>'+title+'</b><small>'+h(desc)+'</small></span></button>').join('')+'</section>'+
   '<dialog class="quest-dialog"></dialog></div>'
  const log=page.querySelector('.quest-list');log.scrollTop=log.scrollHeight
 }
 function modal(kind,key){
  const box=page.querySelector('dialog')
  let title='',content=''
  if(kind==='rules'){
   title='如何寻路'
   content='<p>选择一条有向关系前往下一个词义。每次消耗一步，退回会返还一步。每次只列出部分可走分支，始终保留至少一条能在剩余步数内完成的路径。</p><p>入门、进阶各有一步余量。专家关须走最短路径。若余量不足，程序会立即提示你退回。点击当前词、目标词或已走过的词，可以对照英文释义和词义编号。</p>'+
    '<h3>星级与连胜</h3><p>抵达得一星。不使用提示再得一星，不退回且走最短路再得一星。提前查看答案后，本次最多得一星。出现步数不足或提前看答案会中断连胜，退回过的通关不累计连胜。重复通过同一关不叠加连胜。</p>'+
    '<h3>数据范围</h3><p>最短路按 Princeton WordNet 3.0 有向图计算，包含上下位、实例、部分与整体、成员与集合、构成物质、蕴含和使役关系，每条边均计一步。中文仅作参考，英文词义编号用于区分同形词。成绩保存在当前浏览器。</p><div class="quest-legend">'+badgeList.map(([name,desc])=>'<p><b>'+name+'</b> · '+desc+'</p>').join('')+'</div>'
  }else if(kind==='solution'){
   title='一条最短路径'
   if(!done){shown=true;store.streak=0;store.last=-1;save()}
   content='<p>最少 '+(L.solution.length-1)+' 步。下列路径由有向广度优先搜索验证。'+(!done?'本次已查看答案，完成后计一星。':'')+'</p><div class="quest-solution">'+road(L.solution,true)+'</div>'
  }else if(kind==='confirm'){
   title='现在查看答案？'
   content='<p>查看后会结束当前连胜，本次通关最多获得一星。已经获得的最佳星级不受影响。</p><div class="quest-controls">'+button('close','继续尝试')+button('solutionNow','查看最短路径','quest-darkbtn')+'</div>'
  }else if(kind==='levels'){
   title='选择关卡'
   content=labels.map((tier,ti)=>'<h3>'+tier+'　·　'+['2 步最短','3 步最短','4 至 6 步最短'][ti]+'</h3><div class="quest-levels">'+levels.map((item,j)=>item.tier===ti?'<button type="button" data-quest-level="'+j+'" class="'+(j===index?'quest-this':'')+'"><span>'+two(j+1)+'</span>'+h(item.name)+'<small>'+('★'.repeat(store.scores[j]||0))+'</small></button>':'').join('')+'</div>').join('')
  }else{
   title=phrase(key);content='<code>'+h(key)+'</code><p>'+h(words[key].def)+'</p>'
  }
  box.innerHTML='<div class="quest-modalhead"><h2>'+title+'</h2>'+button('close',icon('close',20),'','aria-label="关闭"')+'</div><div class="quest-modalbody">'+content+'</div>'
  if(!box.open)box.showModal()
  box.scrollTop=0
  box.onclose=()=>{if(shown&&!done&&box.isConnected)render()}
 }
 function act(k){
   const box=page.querySelector('dialog')
   if(k==='close'){box.close();return}
   if(k==='next'){if(index===levels.length-1)modal('levels');else start(index+1);return}
   if(k==='restart'){start(index);return}
   if(k==='undo'&&trail.length>1&&!done){usedUndo=true;trail.pop();highlight='';fail=false;render();return}
   if(k==='hint'&&!done&&!fail){usedHint=true;highlight=nextBest();render();return}
   if(k==='solution')modal(done||shown?'solution':'confirm')
   if(k==='solutionNow')modal('solution')
   if(k==='levels'||k==='rules')modal(k)
 }
 page.onclick=e=>{
   const b=e.target.closest('button')
   if(!b){if(e.target.tagName==='DIALOG')e.target.close();return}
   const d=b.dataset
   if('questPick' in d)pick(+d.questPick)
   else if('questLevel' in d)start(+d.questLevel)
   else if('questWord' in d)modal('word',d.questWord)
   else if('questAction' in d)act(d.questAction)
 }
 const controller=new AbortController()
 const observer=new MutationObserver(()=>{if(!page.isConnected||page.parentElement!==root){controller.abort();observer.disconnect()}})
 observer.observe(document.documentElement,{subtree:true,childList:true})
 document.addEventListener('keydown',e=>{
   if(e.defaultPrevented||e.repeat||e.ctrlKey||e.metaKey||e.altKey||!page.getClientRects().length||page.querySelector('dialog')?.open||e.target.closest?.('input,textarea,select,[contenteditable="true"]'))return
   if(/^[1-4]$/.test(e.key)){e.preventDefault();pick(+e.key-1)}
 },{signal:controller.signal})
 start(index)
 return ()=>{controller.abort();observer.disconnect()}
}
