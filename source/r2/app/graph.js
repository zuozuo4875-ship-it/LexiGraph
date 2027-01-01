// The view is a bounded neighbourhood. Each concept is added once, with separate
// leaf nodes for its synonyms. The sidebar retains all links, including parallel ones.
let nodes=[],sel=0,flags=defaultFlags(),depth=2,back=[],ahead=[],pan={x:0,y:0,k:1},anim=0,tipTimer,clickTimer,held,changed=false,autoFit=true,firstPaint=true
let R=0
// Keep the spanning tree for navigation. Only supplement it with pointers
// whose *two* endpoints are already visible, never with inferred relations.
let showCross=false,crossPairs=[]
const atlasCap=()=>mobile()?60:96
function findCrossPairs(){
 const concepts=new Map(nodes.filter(n=>n.k!=='syn').map(n=>[n.id,n]))
 const pairs=new Map()
 for(const a of concepts.values())for(const e of adjacent(a.id,a.w)){
   if(e.k==='syn'||!flags.includes(e.k))continue
   const b=concepts.get(e.id)
   if(!b||b===a||a.par===b.uid||b.par===a.uid)continue
   // A WordNet lexical pointer applies only to the stated lemmas. adjacent
   // has checked its source. A different target alias is not interchangeable.
   if(e.b&&norm(e.b)!==norm(b.w))continue
   const key=a.uid<b.uid?a.uid+':'+b.uid:b.uid+':'+a.uid
   if(!pairs.has(key))pairs.set(key,{a,b,edges:[]})
   pairs.get(key).edges.push({source:a.uid,target:b.uid,relation:e.r,symbol:e.p,sourceLemma:e.a,targetLemma:e.b})
 }
 return [...pairs.values()]
}
// A single arc may carry reciprocal or parallel pointers. Keep all evidence,
// but bound the number of visible arcs, in stable discovery order.
function visibleCrossPairs(){return showCross?crossPairs.slice(0,32):[]}
function crossText(e){
 const label=(uid,lemma)=>S[byID(uid).id][0]+(lemma?' ['+lemma+']':'')
 return label(e.source,e.sourceLemma)+' → '+label(e.target,e.targetLemma)+' · '+e.relation+' ('+e.symbol+')'
}
const root=()=>nodes[0],chosen=()=>nodes[sel],distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y)
function nodeData(e,parent,x=0,y=0){
 const d=parent?parent.d+1:0
 let r=d===0?64:d===1?46:d===2?35:30
 if(e.w.length>10)r+=4
 if(e.w.length>16)r+=4
 return {...e,relation:e.r,d,x,y,r,par:parent?parent.uid:-1,uid:R++,pinned:false,opened:false}
}
const forestModel=[
 ['wood',-245,-53,[]],
 ['woods',-212,112,[]],
 ['vegetation',-118,-183,[['collection',-258,-273],['flora',6,-286]]],
 ['underbrush',114,-175,[['groundcover',228,-272]]],
 ['tree',232,-47,[['oak',369,-160],['birch',419,-33],['willow',388,83]]],
 ['rain forest',178,150,[['temperate rain forest',314,231],['tropical rain forest',141,301]]],
 ['jungle',-6,208,[]],
 ['grove',-357,51,[]]
]
const forestCompact=[
 ['wood',-146,-70,[]],['woods',-151,86,[]],['vegetation',-17,-167,[['collection',-108,-263]]],
 ['tree',132,-87,[['oak',136,-230]]],['jungle',-13,157,[]],['rain forest',125,73,[['tropical rain forest',108,243]]]
]
function edgeKey(e){return e.k==='syn'?e.id+'@'+e.w:''+e.id}
function byID(uid){return nodes.find(n=>n.uid===uid)}
function children(n){return nodes.filter(t=>t.par===n.uid)}
function buildGraph(){
 const {id,w}=root()
 R=0;nodes=[nodeData({id,w},null)];sel=0
 const rt=root(),used=new Set([''+id])
 let firstN=mobile()?6:9,max=depth===1?firstN:depth===2?(mobile()?10:19):(mobile()?17:34)
 const eligible=(v,used)=>!used.has(edgeKey(v))
 function add(p,e,x,y){
   const a=nodeData(e,p,x,y);nodes.push(a);p.opened=true;used.add(edgeKey(e));return a
 }
 if(w==='forest'&&S[id][0]==='forest.n.01'&&flags.join()===defaultFlags().join()){
    for(const [name,x,y,leaves] of (mobile()?forestCompact:forestModel)){
       let c=adjacent(id,w).find(x=>x.w===name)
       if(!c)continue
       let m=add(rt,c,x,y)
       if(depth>=2)for(const [tag,xx,yy] of leaves){
          let leaf=adjacent(m.id,m.w).find(x=>x.w===tag)
          if(leaf)add(m,leaf,xx,yy)
       }
    }
 }else{
   const ls=ranked(id,w).filter(e=>{let k=edgeKey(e);if(used.has(k))return false;used.add(k);return true}).slice(0,firstN)
   used.clear();used.add(''+id)
   const order=Object.keys(palette)
   ls.sort((a,b)=>order.indexOf(a.k)-order.indexOf(b.k))
   const rx=mobile()?174:ls.length<6?185:213,ry=mobile()?139:ls.length<6?155:184, tall=mobile()&&map.clientHeight>map.clientWidth*1.1
   ls.forEach((e,i)=>{
    let ang=Math.PI*2*i/ls.length+(ls.length===1?0:-Math.PI*.85)
    add(rt,e,(tall?ry:rx)*Math.cos(ang),(tall?rx:ry)*Math.sin(ang))
   })
 }
 for(let level=2;level<=depth;level++){
   let prev=nodes.filter(n=>n.d===level-1&&n.k!=='syn')
   if(w==='forest'&&S[id][0]==='forest.n.01'&&flags.join()===defaultFlags().join()&&level===2)continue
   for(let rep=0;rep<3&&nodes.length<max;rep++){
     for(let p of prev){
       if(nodes.length>=(depth===3&&level===2?(mobile()?12:19):max))break
       let e=ranked(p.id,p.w).find(e=>eligible(e,used))
       if(!e)continue
       let a=add(p,e,0,0)
       place(p,a)
     }
   }
 }
 paint(true);fitView(!firstPaint);firstPaint=false;sidebar(true)
}
function pointDist(a,b,c){
 let dx=c.x-b.x,dy=c.y-b.y,t=Math.max(0,Math.min(1,((a.x-b.x)*dx+(a.y-b.y)*dy)/(dx*dx+dy*dy||1)))
 return Math.hypot(b.x+t*dx-a.x,b.y+t*dy-a.y)
}
function place(p,a){
 let dir=p.par===-1?-Math.PI/2:Math.atan2(p.y,p.x),best=Infinity,bx,by
 const len=a.r+p.r+(p.par===-1?102:66)
 const segs=nodes.filter(x=>x!==a&&x.par!==-1&&x.par!==p.uid&&x.uid!==p.uid).map(x=>[x,byID(x.par)])
 for(let i=0;i<40;i++){
   const shift=(i%2?1:-1)*Math.ceil(i/2)*Math.PI/20
   for(let mul of [1,1.35,1.8,2.4,3.2,4.3]){
     const v={x:p.x+Math.cos(dir+shift)*len*mul,y:p.y+Math.sin(dir+shift)*len*mul}
     let score=mul*45+Math.abs(shift)*23+Math.hypot(v.x,map.clientWidth<map.clientHeight?v.y*.68:v.y*1.28)*.15
     if(score>best)continue
     for(const other of nodes)if(other!==a&&other!==p){
        const delta=other.r+a.r+24-distance(v,other)
        if(delta>0)score+=delta*120
        if(pointDist(other,p,v)<other.r+10)score+=160
     }
     for(const [x,y] of segs){
        if(pointDist(v,x,y)<a.r+9)score+=300
        if(intersect(p,v,x,y))score+=75
     }
     if(score<best){best=score;bx=v.x;by=v.y}
   }
 }
 a.x=bx;a.y=by
}
function intersect(a,b,c,d){
 const f=(u,v,w)=>(v.x-u.x)*(w.y-u.y)-(v.y-u.y)*(w.x-u.x)
 return f(a,b,c)*f(a,b,d)<0&&f(c,d,a)*f(c,d,b)<0
}
function expandNode(n,specific){
 if(n.k==='syn'&&!specific){focusNode(n);return}
 let used=new Set(nodes.map(edgeKey))
 if(specific&&used.has(edgeKey(specific))){
   const m=nodes.find(v=>edgeKey(v)===edgeKey(specific));if(m.w!==specific.w)navigate(specific.id,specific.w);else{select(m);flyTo(m)}return
 }
 if(nodes.length>=atlasCap()){notice('已达节点上限，收起分支或双击节点重新探索');return}
 const ls=specific?[specific]:ranked(n.id,n.w)
 const was=nodes.length
 for(let e of ls){
   const k=edgeKey(e);if(used.has(k))continue
   used.add(k);let a=nodeData(e,n);place(n,a);nodes.push(a)
   if(nodes.length-was>=(mobile()?3:5)||nodes.length>=atlasCap())break
 }
 n.opened=true
 if(was===nodes.length){notice('当前筛选下已无更多分支');return}
 paint(false,was);fitView(true);sidebar()
}
function growAtlas(){
 const was=nodes.length,limit=Math.min(atlasCap(),was+(mobile()?9:18))
 if(was>=limit){notice('当前上限为 '+atlasCap()+' 个节点，可先收起分支或切换中心');return}
 // Freeze this round's parents. Newly discovered nodes only expand on the
 // next request. Round-robin prevents one hub from taking the whole budget.
 const used=new Set(nodes.map(edgeKey))
 const frontier=nodes.filter(n=>n.k!=='syn').sort((a,b)=>b.d-a.d)
 const queues=frontier.map(p=>({p,list:ranked(p.id,p.w),pos:0}))
 let added
 do{
   added=false
   for(const q of queues){
     if(nodes.length>=limit)break
     while(q.pos<q.list.length&&used.has(edgeKey(q.list[q.pos])))q.pos++
     if(q.pos===q.list.length)continue
     const e=q.list[q.pos++],a=nodeData(e,q.p)
     place(q.p,a);nodes.push(a);used.add(edgeKey(e))
     q.p.opened=true;added=true
   }
 }while(added&&nodes.length<limit)
 if(nodes.length===was){notice('当前关系筛选下没有可加入的邻居');return}
 paint(false,was);fitView(true);sidebar()
 notice('新增 '+(nodes.length-was)+' 个节点 · 最深 '+Math.max(...nodes.map(n=>n.d))+' 层 · 共 '+nodes.length+' 个节点')
}
function collapse(n){
 const gone=new Set([n.uid])
 for(const a of nodes)if(gone.has(a.par))gone.add(a.uid)
 nodes=nodes.filter(a=>a===n||!gone.has(a.uid));sel=nodes.indexOf(n);n.opened=false
 paint();fitView(true);sidebar()
}
function select(n){sel=nodes.indexOf(n);if(sel<0)sel=0;highlight();sidebar(true)}
function focusNode(n){if(n===root()){select(n);fitView(true);return}navigate(n.id,n.w)}
function tap(n){
 if(n.k==='syn'){select(n);return}
 const active=chosen()===n
 select(n)
 if(n!==root()&&!children(n).length&&!n.opened){if(ranked(n.id,n.w).some(e=>!nodes.some(t=>edgeKey(t)===edgeKey(e))))expandNode(n);else n.opened=true}
 else if(active&&n!==root()&&children(n).length)collapse(n)
 else if(n===root()&&!nodes.slice(1).length)expandNode(n)
}
function box(){
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const n of nodes){l=Math.min(l,n.x-n.r);t=Math.min(t,n.y-n.r);r=Math.max(r,n.x+n.r);b=Math.max(b,n.y+n.r)}
 return {l,r,t,b,w:r-l,h:b-t,cx:(l+r)/2,cy:(b+t)/2}
}
function transform(){world.setAttribute('transform','translate('+pan.x+' '+pan.y+') scale('+pan.k+')');$('#pct').textContent=Math.round(pan.k*100)+'%'}
function camera(p,animate){
 cancelAnimationFrame(anim)
 if(!animate||reduce){pan=p;transform();return}
 const a={...pan},start=performance.now()
 function tick(tm){let t=1-(1-Math.min(1,(tm-start)/350))**3
   for(const k of ['x','y','k'])pan[k]=a[k]+(p[k]-a[k])*t
   transform();if(t<1)anim=requestAnimationFrame(tick)
 }
 anim=requestAnimationFrame(tick)
}
function fitView(smooth=true){
 if(Lab.is3D()){Orbit.fit();return}
 if(!nodes.length)return
 autoFit=true
 const B=box(),w=map.clientWidth,h=map.clientHeight
 let top=w<=490?94:mobile()?52:76,bot=mobile()?52:58,pad=mobile()?15:42
 let k=Math.max(.025,Math.min((w-2*pad)/B.w,(h-top-bot)/B.h,mobile()?1:1.65))
 let x=w/2-B.cx*k,y=(h+top-bot)/2-B.cy*k
 // Keep circles clear of the fixed legend and zoom buttons.
 const rect=map.getBoundingClientRect(),blocks=[$('#zoom'),$('#legend'),$('#atlasExplore'),$('#views'),$('.tools')].map(el=>el.getBoundingClientRect())
 for(let j=0;j<24;j++){
    let blocked=nodes.some(n=>blocks.some(b=>{
      let xx=n.x*k+x+rect.left,yy=n.y*k+y+rect.top
      return Math.hypot(xx-Math.min(b.right,Math.max(b.left,xx)),yy-Math.min(b.bottom,Math.max(b.top,yy)))<n.r*k+8
    }))
    if(!blocked)break
    k*=.98;x=w/2-B.cx*k;y=(h+top-bot)/2-B.cy*k
 }
 camera({k,x,y},smooth)
}
function zoomAt(target,x=map.clientWidth/2,y=map.clientHeight/2,smooth=true){
 if(Lab.is3D()){if(arguments.length===1&&target===1)Orbit.fit();else Orbit.zoom(target/pan.k);return}
 autoFit=false;let k=Math.max(.035,Math.min(5,target)),r=k/pan.k
 camera({x:x+(pan.x-x)*r,y:y+(pan.y-y)*r,k},smooth)
}
function flyTo(n){if(Lab.is3D()){Orbit.select(n.uid);return}autoFit=false;const k=Math.max(pan.k,1);camera({x:map.clientWidth/2-n.x*k,y:map.clientHeight/2-n.y*k,k},true)}
const chars=document.createElement('canvas').getContext('2d')
function txtWidth(s,z){chars.font='600 '+z+'px Arial';return chars.measureText(s).width}
function lines(w,z,r){
 const max=1.78*r
 if(txtWidth(w,z)<=max)return [[w],z]
 let best=w,tw=Infinity
 for(let i=1;i<w.length;i++)if(w[i]===' '||w[i-1]==='-'){
   let split=[w.slice(0,i),w.slice(i).trim()],m=Math.max(...split.map(s=>txtWidth(s,z)))
   if(m<tw){tw=m;best=split}
 }
 if(tw<txtWidth(w,z)*.83&&tw<max*1.6)return [best,Math.max(10,Math.min(z,z*max/tw))]
 z=Math.max(10,z*max/txtWidth(w,z))
 if(txtWidth(w,z)<=max+1)return [[w],z]
 let a=w
 while(a.length>2&&txtWidth(a+'…',z)>max)a=a.slice(0,-1)
 return [[a+'…'],z]
}
function nodeContent(n){
 const r=n.r,d=n.d,k=n.k,zhStr=gloss(n.id),[,color,,ink]=d?palette[k]:['','#4556cc','','white']
 let [ls,z]=lines(n.w,d===0?25:d===1?16:13.7,r)
 let cn=zhStr,cs=d===0?15:d===1?12.6:11.8
 if(cn.length*cs>1.7*r)cn=cn.slice(0,Math.floor(r*1.7/cs)-1)+'…'
 const step=z+1,dy=-(ls.length-1)*step/2-(cn?(cs+4)/2:0)
 let a='<circle class="aura" r="'+(r+5)+'" fill="none" stroke="'+color+'" stroke-width="1.5" stroke-opacity=".58"/>'
 a+='<circle class="face" r="'+r+'" fill="'+(d?palette[k][2]:'url(#center)')+'" stroke="'+color+'" stroke-width="'+(d>1?1.1:1.45)+'"/>'
 a+='<g text-anchor="middle" font-family="Arial,Microsoft YaHei,sans-serif" fill="'+ink+'">'
 a+=ls.map((s,i)=>'<text x="0" y="'+(dy+z*.335+i*step)+'" font-size="'+z+'" font-weight="600" letter-spacing="-.18">'+esc(s)+'</text>').join('')
 if(cn)a+='<text x="0" y="'+(dy+z*.335+(ls.length-1)*step+cs+5)+'" font-size="'+cs+'" fill-opacity=".9">'+esc(cn)+'</text>'
 a+='</g>'
 if(n.pinned)a+='<circle cx="'+r*.68+'" cy="'+(-r*.7)+'" r="5" fill="'+color+'" stroke="white" stroke-width="2"/>'
 return a
}
function curve(n){
 const p=byID(n.par),dx=n.x-p.x,dy=n.y-p.y,L=Math.hypot(dx,dy)||1
 const dev=Math.min(31,L*.11)*(n.uid%2?1:-1)
 const cx=(p.x+n.x)/2-dy/L*dev,cy=(p.y+n.y)/2+dx/L*dev
 const ratio=(n.r+6)/(Math.hypot(n.x-cx,n.y-cy)||1),tx=n.x+(cx-n.x)*ratio,ty=n.y+(cy-n.y)*ratio
 const t=(1+(p.r-(n.r+4))/L)/2
 let x=(1-t)**2*p.x+2*t*(1-t)*cx+t*t*n.x,y=(1-t)**2*p.y+2*t*(1-t)*cy+t*t*n.y
 const show=(n.d===1&&L>p.r+n.r+n.rtxt+15&&nodes.length<28)
 return {d:'M'+p.x+','+p.y+' Q'+cx+','+cy+' '+tx+','+ty,x,y,show}
}
function crossPath({a,b}){
 const dx=b.x-a.x,dy=b.y-a.y,L=distance(a,b)
 if(L<a.r+b.r+5)return ''
 const bend=Math.min(88,L*.27),mx=(a.x+b.x)/2,my=(a.y+b.y)/2
 // Prefer the side with fewer nodes occluding the middle of the arc.
 const score=t=>nodes.reduce((s,n)=>s+(n!==a&&n!==b&&Math.hypot(n.x-mx+t*dy/L,n.y-my-t*dx/L)<n.r+12?1:0),0)
 const h=score(bend/2)>score(-bend/2)?-bend:bend
 const x=mx-h*dy/L,y=my+h*dx/L
 const tip=n=>{const f=(n.r+5)/Math.hypot(x-n.x,y-n.y);return (n.x+(x-n.x)*f)+','+(n.y+(y-n.y)*f)}
 return 'M'+tip(a)+' Q'+x+','+y+' '+tip(b)
}
function drawCrossPairs(){
 crossPairs=findCrossPairs()
 const visible=visibleCrossPairs()
 if(!$('#crossEdges'))$('#edges').insertAdjacentHTML('beforebegin','<g id="crossEdges"></g>')
 $('#crossEdges').innerHTML=visible.map(({a,b,edges},i)=>
   '<path id="cross'+i+'" class="atlas-cross" stroke="#078373" stroke-width="2.2" stroke-opacity=".85" stroke-dasharray="10 4 2 4" fill="none" marker-end="url(#arrowCross)" '+(edges.some(e=>e.source===b.uid)?'marker-start="url(#arrowCross)"':'')+'><title>'+esc(edges.map(crossText).join('\n'))+'</title></path>').join('')
 const btn=$('#crossAtlas')
 btn.setAttribute('aria-pressed',showCross)
 $('#atlasCounts').textContent=nodes.length+' 节点 · '+crossPairs.length+' 交叉'
 $('#atlasCounts').title='查看关系依据 · 显示 '+visible.length+' / '+crossPairs.length+' 对交叉边'
 $('#atlasCounts').setAttribute('aria-label',$('#atlasCounts').textContent+'，查看关系依据')
}
function redrawLinks(){
 visibleCrossPairs().forEach((pair,i)=>$('#cross'+i).setAttribute('d',crossPath(pair)))
 for(const n of nodes.slice(1)){
   const g=$('#e'+n.uid),c=curve(n)
   g.firstElementChild.setAttribute('d',c.d)
   if(n.d===1){let t=g.lastElementChild;t.setAttribute('transform','translate('+c.x+','+c.y+')');t.style.display=c.show?'':'none'}
 }
}
function highlight(){
 if(Lab.is3D())Orbit.select(chosen().uid)
 $$('.node').forEach(el=>el.classList.toggle('selected',Number(el.dataset.uid)===chosen().uid))
}
function paint(initial=false,from=Infinity){
 hideTip()
 const def='<linearGradient id="center" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5969dc"/><stop offset="1" stop-color="#4050c3"/></linearGradient>'
 $('#defs').innerHTML=def+Object.entries({...palette,Cross:['','#078373']}).map(([k,v])=>'<marker id="arrow'+k+'" viewBox="0 0 10 10" refX="8.4" refY="5" markerWidth="5.7" markerHeight="5.7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9L3 5Z" fill="'+v[1]+'"/></marker>').join('')
 $('#edges').innerHTML=nodes.slice(1).map(n=>{
    let k=n.k,c=palette[k][1]
    n.rtxt=n.relation.length*12+11
    return '<g id="e'+n.uid+'"><path fill="none" stroke="'+c+'" stroke-opacity="'+(n.d===1?.8:.65)+'" stroke-width="'+(n.d===1?1.75:1.55)+'" '+(k==='syn'?'stroke-dasharray="4 4"':'marker-end="url(#arrow'+k+')"')+'/>'+(n.d===1?'<g><rect rx="6" x="-'+(n.rtxt/2)+'" y="-10" width="'+n.rtxt+'" height="20" fill="#ffffff" stroke="'+c+'" stroke-opacity=".26"/><text y="4.2" text-anchor="middle" fill="'+palette[k][3]+'" font-size="12" font-family="Microsoft YaHei,sans-serif">'+esc(n.relation)+'</text></g>':'')+'</g>'
 }).join('')
 drawCrossPairs()
 redrawLinks()
 $('#nodes').innerHTML=nodes.map(n=>'<g id="n'+n.uid+'" data-uid="'+n.uid+'" class="node" tabindex="0" role="button" aria-label="'+esc(n.w+' '+(n.relation||'中心词'))+'" transform="translate('+n.x+','+n.y+')"><g>'+nodeContent(n)+'</g></g>').join('')
 highlight()
 nodes.forEach((n,i)=>{
   const g=$('#n'+n.uid)
   if(!initial&&i>=from&&!reduce){
     const opts={duration:200,easing:'ease-out'}
     g.firstElementChild.animate([{opacity:.3},{opacity:1}],opts)
     $('#e'+n.uid).animate([{opacity:.3},{opacity:1}],opts)
   }
   g.onpointerenter=ev=>{if(ev.pointerType!=='touch'&&!held)hoverNode(n,ev)}
   g.onpointerleave=hideTip
   g.onkeydown=ev=>{if(['Enter',' '].includes(ev.key)){ev.preventDefault();if(ev.shiftKey)focusNode(n);else tap(n)}}
 })
 const shown=flags.length===1?flags:Object.keys(palette).filter(k=>nodes.some(n=>n.k===k)),cap=mobile()?5:7
 $('#legend').innerHTML=shown.slice(0,cap).map(k=>'<button title="仅显示'+palette[k][0]+'" data-k="'+k+'">'+sw(k)+ordered(k,root().id)+'</button>').join('')+(shown.length>cap?'<small>另有 '+(shown.length-cap)+' 类关系</small>':'')
 bindAll($('#legend'),'button',b=>{flags=flags.length===1?defaultFlags():[b.dataset.k];buildGraph();notice(flags.length===1?'仅显示'+palette[b.dataset.k][0]+(nodes.length>1?'，再次点击恢复默认':'，中心无此关系，再点图例恢复'):'已恢复默认关系')})
 $$('.depth button').forEach(b=>{b.classList.toggle('on',+b.dataset.d===depth);b.setAttribute('aria-pressed',+b.dataset.d===depth)})
 $('#filter').classList.toggle('active',flags.join()!==defaultFlags().join())
 $('#prev').disabled=!back.length;$('#next').disabled=!ahead.length
 $('#language').textContent=bilingual?'中 / EN':'EN'
 $('#hint').textContent=nodes.length===1?'暂无可见分支，可切换词义或调整关系筛选':'单击展开　·　双击聚焦　·　拖动调整位置'
 hideTip()
 Lab.syncMap()
}
