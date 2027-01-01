// LexiGraph • offline 3D renderer. No WebGL, network, storage or cross-frame dependencies.
const Orbit=(()=>{
 'use strict';
 const TAU=Math.PI*2,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
 let current=null,paused=true;
 const mul=(a,b)=>[
    a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],
    a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],
    a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],
    a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]
 ];
 function unit(p){const d=Math.hypot(...p)||1;return p.map(v=>v/d)}
 function spin(axis,t){const f=Math.sin(t/2);return [Math.cos(t/2),axis[0]*f,axis[1]*f,axis[2]*f]}
 const turn=(q,[x,y,z])=>mul(mul(q,[0,x,y,z]),[q[0],-q[1],-q[2],-q[3]]).slice(1)
 const color=(a,p)=>'rgb('+a.map(c=>Math.round(clamp(p>0?mix(c,255,p):c*(1+p),0,255))).join(',')+')';
 const sans='Arial,"Microsoft YaHei",sans-serif'
 function setup(host,nodes,S,Z,onSelect,onFocus,opts,old){
  const doc=host.ownerDocument, cv=doc.createElement('canvas'),ctx=cv.getContext('2d',{alpha:false})
  const control=doc.createElement('button'),tip=doc.createElement('div');
  Object.assign(cv.style,{display:'block',width:'100%',height:'100%',cursor:'grab',touchAction:'none',outlineOffset:'-3px'});
  cv.tabIndex=0;cv.setAttribute('aria-label','三维图谱。方向键旋转，Tab 键离开，方括号切换节点，回车选择。');
  Object.assign(tip.style,{background:'#ffffff',border:'1px solid #d5deeb',boxShadow:'0 8px 26px #2435581c',borderRadius:'12px',color:'#233451',fontSize:'13px',lineHeight:'1.55',padding:'12px 15px',position:'absolute',pointerEvents:'none',maxWidth:'min(300px,84%)',overflowWrap:'anywhere',display:'none',zIndex:'3'});
  Object.assign(control.style,{position:'absolute',bottom:'52px',left:'50%',transform:'translateX(-50%)',background:'#ffffff',border:'1px solid #d4ddec',borderRadius:'18px',padding:'6px 12px',fontSize:'12px',color:'#4556cc',display:'flex',alignItems:'center',gap:'6px',lineHeight:1.35,whiteSpace:'nowrap'});
  control.type='button';host.replaceChildren(cv,tip,control);
  const root=nodes[0],same=old?.key===root.id+'|'+root.w;
  const state={key:root.id+'|'+root.w,q:same?old.q:[1,0,0,0],phase:same?old.phase:0,dx:same?old.dx:0,dy:same?old.dy:0,scale:same?old.scale:1};
  let points=[],drawn=[],boxes=[],controls=[],sel=opts.selected??root.uid,W=0,H=0,dpr=1,compact=false,
      hover=null,tipTimer,clickTimer,frame=0,tPrev=0,dirty=true,drag=false,gesture=false,prevDown=null,
      lastTap=null,zoomGap=0,velocity=null,open=true,cx=0,cy=0,worldRadius=1,screenScale=1;
  const byUid=new Map(),pointers=new Map();
  // Distinct, reproducible xyz positions. Inherit the broad direction of the parent;
  // spread siblings in depth so the scene opens up as the camera orbits.
  for (const n of nodes){
    const parent=byUid.get(n.par),clr=opts.palette?.[n.k]?.[1]||'#4556cc',angle=Math.atan2(n.y-root.y,n.x-root.x);
    const z=parent?(parent.xyz[2]*.78+Math.sin(angle*2.6+n.uid*2.4+1.5)*115+Math.cos(n.id*.075)*54):0;
    const xyz=[n.x-root.x,n.y-root.y,z];worldRadius=Math.max(worldRadius,Math.hypot(...xyz));
    const p={n,parent,xyz,rgb:clr.slice(1).match(/../g).map(x=>parseInt(x,16)),word:n.w,zh:opts.bilingual?gloss(n.id):''};
    points.push(p);byUid.set(n.uid,p)
  }
  function resize(){
    if(!open)return
    W=host.clientWidth;H=host.clientHeight;if(!W||!H)return
    compact=W<540||H<490;dpr=Math.min(2,window.devicePixelRatio||1)
    cv.width=Math.ceil(W*dpr);cv.height=Math.ceil(H*dpr)
    control.style.bottom=compact?'42px':'57px';
    const origin=host.getBoundingClientRect()
    controls=[...host.parentElement.querySelectorAll('.tools,#atlasExplore,#legend,#views,#zoom,#hint'),control]
      .map(el=>el.getBoundingClientRect()).filter(b=>b.width&&b.height)
      .map(b=>({left:b.left-origin.left,top:b.top-origin.top,right:b.right-origin.left,bottom:b.bottom-origin.top}))
    dirty=true;tickNow()
  }
  function project(){
    let q=mul(spin([0,1,0],.32*Math.sin(state.phase*.23)),mul(spin([1,0,0],.14*Math.sin(state.phase*.32)),state.q))
    const pW=compact?32:75,pH=W<=490?110:compact?85:108
    const proj=points.map(p=>{
      const [x,y,z]=turn(q,p.xyz),lens=1/(1-.28*z/worldRadius)
      return [x*lens,y*lens,z,lens]
    })
    // Fit the full projected neighbourhood. Symmetric limits around the
    // root waste half the canvas when one branch grows much further.
    const xs=proj.map(v=>v[0]),ys=proj.map(v=>v[1])
    const left=Math.min(-110,...xs),right=Math.max(110,...xs)
    const top=Math.min(-105,...ys),bottom=Math.max(105,...ys)
    const fit=Math.max(.05,Math.min((W-2*pW)/(right-left),(H-2*pH)/(bottom-top),1.53))
    screenScale=fit*state.scale
    cx=W/2+state.dx-(left+right)*screenScale/2
    cy=H/2+state.dy-(top+bottom)*screenScale/2-(compact?0:10)
    points.forEach((p,i)=>{
      const [x,y,z,lens]=proj[i];p.x=cx+x*screenScale;p.y=cy+y*screenScale;p.z=z;p.lens=lens;
      p.r=(p.parent?(p.n.d===1?15:p.n.d===2?10:7.5):42)*clamp(Math.sqrt(screenScale),.75,1.5)*lens
    })
    drawn=points.slice().sort((a,b)=>a.z-b.z)
  }
  function pathLit(p){
    let target=hover||byUid.get(sel)
    if(!target?.parent)return true
    if(p.parent===target)return true
    while(target){if(target===p)return true;target=target.parent}
    return false
  }
  function line(p){
    const a=p.parent;if(!a)return;
    const dx=p.x-a.x,dy=p.y-a.y,L=Math.hypot(dx,dy),lit=pathLit(p)
    if(L<=a.r+p.r+4)return
    const x1=a.r+1,x2=L-p.r-2,u=dx/L,v=dy/L
    ctx.save();ctx.transform(u,v,-v,u,a.x,a.y)
    const c=color(p.rgb,-.12);ctx.globalAlpha=(lit?.93:.26)*clamp(p.lens,.74,1)
    ctx.beginPath();ctx.moveTo(x1,0);ctx.lineTo(x2,0)
    ctx.strokeStyle=c;ctx.lineWidth=p.n.d>1?1.1:1.55
    if(p.n.k==='syn')ctx.setLineDash([3.5,4.5])
    ctx.stroke();ctx.fillStyle=c;
    if(p.n.k!=='syn'&&x2-x1>14){
      ctx.beginPath();ctx.moveTo(x2,0);ctx.lineTo(x2-7,3.3);ctx.lineTo(x2-5,0);ctx.lineTo(x2-7,-3.3);ctx.fill()
    }
    ctx.restore()
  }
  function crossLine({a,b,edges}){
    const u=byUid.get(a.uid),v=byUid.get(b.uid)
    const dx=v.x-u.x,dy=v.y-u.y,L=Math.hypot(dx,dy)
    if(L<=u.r+v.r+6)return
    const target=hover||byUid.get(sel)
    ctx.save();ctx.transform(dx/L,dy/L,-dy/L,dx/L,u.x,u.y)
    const x=u.r+3,y=L-v.r-3
    ctx.globalAlpha=target===u||target===v?1:target?.parent ? .28 : .72
    ctx.strokeStyle=ctx.fillStyle='#078373';ctx.lineWidth=1.65
    ctx.setLineDash([9,4,2,4])
    ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(y,0);ctx.stroke()
    if(y-x>17){
      ctx.beginPath();ctx.moveTo(y,0);ctx.lineTo(y-6,-3);ctx.lineTo(y-6,3);ctx.fill()
      if(edges.some(e=>e.source===b.uid)){
        ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+6,-3);ctx.lineTo(x+6,3);ctx.fill()
      }
    }
    ctx.restore()
  }
  function orb(p){
    const {x,y,r}=p
    if(x<-r||x>W+r||y<-r||y>H+r)return
    ctx.save();ctx.globalAlpha=p.parent?clamp(.95+p.z/worldRadius*.18,.75,1)*(pathLit(p)?1:.65):1
    ctx.beginPath();ctx.arc(x,y,r,0,TAU)
    if(p.n.uid===sel){
      ctx.shadowColor='rgba(69,86,204,.5)'
      ctx.shadowBlur=13*dpr
    }
    ctx.fillStyle=p.parent?color(p.rgb,.69):'#4556cc';ctx.fill()
    ctx.shadowBlur=0
    ctx.lineWidth=1.45;ctx.strokeStyle=p.parent?color(p.rgb,-.08):'#4050c3';ctx.stroke()
    if(p.n.uid===sel||p===hover){
      ctx.beginPath();ctx.arc(x,y,r+4,0,TAU);ctx.strokeStyle=p.n.uid===sel?'#8292e8':color(p.rgb,.45);ctx.lineWidth=1.25;ctx.stroke()
    }
    ctx.restore()
  }
  function label(p,tight=false){
    const isRoot=!p.parent,isActive=p===hover||p.n.uid===sel
    const zh=p.zh,zhFont=isRoot?(compact?12:14):compact?11:tight?12:13
    let size=isRoot?(compact?17:21):clamp(Math.round((p.n.d===1?16:14)*(compact?.86:1)*p.lens),compact?11:12,18)
    if(tight)size=compact?11:12
    const weight=isRoot||isActive?'700 ':'600 '
    ctx.font=zhFont+'px '+sans
    const zhWidth=zh?ctx.measureText(zh).width:0
    ctx.font=weight+size+'px '+sans
    // Keep short centre labels in the centre rather than leaving a blank orb.
    if(isRoot){
      const fit=Math.floor(size*p.r*1.65/Math.max(1,ctx.measureText(p.word).width))
      size=clamp(fit,compact?14:16,size)
      ctx.font=weight+size+'px '+sans
    }
    const width=Math.max(zhWidth,ctx.measureText(p.word).width)
    const w=Math.min(tight?(compact?63:82):compact?130:192,width+8)
    const h=size+(zh?zhFont+5:1)+3
    let x=p.x,y=p.y
    if(!isRoot||width>p.r*1.72){
      const s=p.x<cx?-1:1,side=p.y<cy?-1:1
      const poss=[[0,1],[s,0],[0,-1],[-s,0],[s,side],[-s,-side],[s,-side],[-s,side],[s,.5],[s,-.5],[-s,.5],[-s,-.5],
                  [.5,1],[-.5,1],[.5,-1],[-.5,-1]]
      let best=Infinity
      for(let i=0;i<poss.length;i++){
        const [a,b]=poss[i],px=p.x+a*(p.r+w/2+5),py=p.y+b*(p.r+h/2+4)
        let cost=i*1.5
        if(px-w/2<5||px+w/2>W-5||py-h/2<4||py+h/2>H-4)cost+=500
        if(cost>=best)continue
        if(controls.some(b=>px+w/2>b.left&&px-w/2<b.right&&py+h/2>b.top&&py-h/2<b.bottom))cost+=240
        const vx=p.parent?.x-p.x,vy=p.parent?.y-p.y
        if(a*vx+b*vy>.78*Math.hypot(vx,vy))cost+=3.5
        for(const q of points)if(q!==p){
          if(cost>=best)break
          const dx=Math.max(Math.abs(px-q.x)-w/2,0),dy=Math.max(Math.abs(py-q.y)-h/2,0)
          if(dx*dx+dy*dy<(q.r+4)**2)cost+=200
          else if(q.parent){
            const vx=q.parent.x-q.x,vy=q.parent.y-q.y
            const dot=clamp(((px-q.x)*vx+(py-q.y)*vy)/(vx*vx+vy*vy||1),0,1)
            if(Math.abs(px-q.x-vx*dot)<w/2&&Math.abs(py-q.y-vy*dot)<h/2)cost+=12
          }
        }
        for(const b of boxes)if(Math.abs(px-b.x)<(w+b.w)/2+4&&Math.abs(py-b.y)<(h+b.h)/2+3)cost+=200
        if(cost<best){best=cost;x=px;y=py}
        if(best===0)break
      }
      if(best>=200&&!isRoot&&!isActive){
        if(!tight&&(size>12||w>63))label(p,true)
        return
      }
    }
    boxes.push({x,y,w,h,p})
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round'
    ctx.globalAlpha=pathLit(p)?1:.7
    const inside=isRoot&&x===p.x&&y===p.y
    const text=(label,sizeY,col,cn=false)=>{
      const s=fitLabel(label,w-4,t=>ctx.measureText(t).width,cn)
      if(x!==p.x||y!==p.y){
        ctx.strokeStyle='#f6f8fcf0';ctx.lineWidth=4;ctx.strokeText(s,x,sizeY,w-4)
      }
      ctx.fillStyle=col;ctx.fillText(s,x,sizeY,w-4)
    }
    text(p.word,y-(zh?zhFont*.6:0),inside?'#fff':isActive?'#263997':opts.palette?.[p.n.k]?.[3]||'#243451')
    if(zh){
      ctx.font=zhFont+'px '+sans
      text(zh,y+size*.65,inside?'#eef2ff':'#394b67',true)
    }
    ctx.restore()
  }
  function render(){
    if(!W||!H)return
    ctx.setTransform(dpr,0,0,dpr,0,0)
    ctx.fillStyle='#f6f8fc';ctx.fillRect(0,0,W,H)
    project()
    opts.crossPairs?.forEach(crossLine);drawn.forEach(line);drawn.forEach(orb)
    boxes=[];const priority=p=>!p.parent?1000:p===hover?800:p.n.uid===sel?500:80-20*p.n.d+p.lens
    points.slice().sort((a,b)=>priority(b)-priority(a)).forEach(p=>label(p))
    dirty=false
  }
  function tickNow(){
    if(frame||!open||!W||!H)return
    frame=requestAnimationFrame(tick)
  }
  function tick(t){
    frame=0;if(!open||!W||!H)return
    const dt=Math.min(.065,Math.max(0,(t-tPrev)*.001)),running=!paused&&!hover&&!drag
    if(!dirty&&!velocity&&running&&t-tPrev<32){tickNow();return}
    tPrev=t
    if(velocity&&!drag){
      state.q=unit(mul(spin(velocity.axis,velocity.v*dt),state.q));velocity.v*=Math.exp(-dt*5.5);dirty=true
      if(velocity.v<.025)velocity=null
    }
    if(running){state.phase+=dt;dirty=true}
    if(dirty)render()
    if(running||velocity)tickNow()
  }
  function redraw(){dirty=true;tickNow()}
  function find(p){
    const hit=drawn.slice().reverse().find(a=>Math.hypot(a.x-p.x,a.y-p.y)<Math.max(a.r+6,15))
    if(hit)return hit
    return boxes.find(a=>Math.abs(a.x-p.x)<=a.w/2&&Math.abs(a.y-p.y)<=a.h/2)?.p||null
  }
  function tipOff(){
    hover=null;clearTimeout(tipTimer);tip.style.display='none';cv.style.cursor='grab';redraw()
  }
  function tipOn(p){
    if(hover===p)return
    tipOff();if(!p)return
    hover=p;cv.style.cursor='pointer'
    tipTimer=setTimeout(()=>{
      const h=doc.createElement('strong'),small=doc.createElement('div'),f=doc.createElement('div')
      h.style.fontSize='16px';h.textContent=p.word+' '+p.zh;
      small.style.cssText='color:#525f95;margin:3px 0'
      small.textContent=[p.n.relation||'中心词',S[p.n.id][0],opts.bilingual&&sourceZh(p.n.id)].filter(Boolean).join(' · ')
      f.textContent=S[p.n.id][3].slice(0,240)
      tip.replaceChildren(h,small)
      if(opts.bilingual){
        const cn=doc.createElement('div')
        cn.lang='zh-Hans';cn.textContent=meaningZh(p.n.id)
        tip.append(cn)
      }
      tip.append(f);tip.style.display='block'
      tip.style.left=clamp(p.x+20,8,W-tip.offsetWidth-8)+'px'
      tip.style.top=clamp(p.y+20+tip.offsetHeight>H?p.y-tip.offsetHeight-20:p.y+20,8,H-tip.offsetHeight-8)+'px'
    },275)
  }
  function local(e){const r=cv.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
  function arc(p){
    const radius=Math.max(70,Math.min(W,H)*.48),x=(p.x-W/2)/radius,y=(p.y-H/2)/radius
    const r=x*x+y*y
    return unit([x,y,r<=.5?Math.sqrt(1-r):.5/Math.sqrt(r)])
  }
  function rotate(a,b){
    const [x,y,z]=arc(a),[X,Y,D]=arc(b)
    const aa=[y*D-z*Y,z*X-x*D,x*Y-y*X],len=Math.hypot(...aa)
    if(len<.00001)return
    const axis=unit(aa),angle=Math.atan2(len,x*X+y*Y+z*D)
    state.q=unit(mul(spin(axis,angle),state.q))
    velocity={axis,v:Math.min(2.5,angle*35),t:performance.now()}
  }
  function gap(){
    const [p,q]=pointers.values()
    return {x:(p.x+q.x)/2,y:(p.y+q.y)/2,d:Math.max(1,Math.hypot(q.x-p.x,q.y-p.y))}
  }
  function zoom(factor,x=W/2,y=H/2-(compact?0:10)){
    tipOff()
    const v=clamp(state.scale*factor,.35,5),k=v/state.scale
    state.dx=(state.dx+W/2-x)*k+x-W/2
    const centerY=H/2-(compact?0:10)
    state.dy=(state.dy+centerY-y)*k+y-centerY
    state.scale=v;opts.onZoom?.(v);redraw()
  }
  function fit(){state.q=[1,0,0,0];state.phase=0;state.dx=state.dy=0;state.scale=1;velocity=null;opts.onZoom?.(1);tipOff()}
  function focus(uid){
    const p=byUid.get(uid)
    if(!p)return
    sel=uid;velocity=null;tipOff()
    project()
    state.dx+=W/2-p.x;state.dy+=H/2-p.y
  }
  cv.oncontextmenu=e=>e.preventDefault()
  cv.onpointerdown=e=>{
    if(e.button!==0&&e.button!==2)return
    e.preventDefault();cv.focus({preventScroll:true});tipOff();velocity=null;cv.style.cursor='grabbing'
    const p=local(e);pointers.set(e.pointerId,p);cv.setPointerCapture(e.pointerId)
    drag=true;prevDown={...p,pan:e.shiftKey||e.button===2}
    if(pointers.size>=2){zoomGap=gap();gesture=true;clearTimeout(clickTimer)}else gesture=false
  }
  cv.onpointermove=e=>{
    const p=local(e)
    if(!drag){if(e.pointerType!=='touch')tipOn(find(p));return}
    if(!pointers.has(e.pointerId))return
    const prev=pointers.get(e.pointerId);pointers.set(e.pointerId,p)
    if(pointers.size===2){
      const g=gap();zoom(g.d/zoomGap.d,g.x,g.y);state.dx+=g.x-zoomGap.x;state.dy+=g.y-zoomGap.y;zoomGap=g
    }else if(pointers.size===1){
      if(!gesture&&Math.hypot(p.x-prevDown.x,p.y-prevDown.y)<3)return
      gesture=true;clearTimeout(clickTimer)
      if(prevDown.pan){state.dx+=p.x-prev.x;state.dy+=p.y-prev.y}
      else rotate(prev,p)
    }
    redraw()
  }
  cv.onpointerup=cv.onpointercancel=e=>{
    pointers.delete(e.pointerId)
    if(pointers.size){if(pointers.size===2)zoomGap=gap();return}
    drag=false;cv.style.cursor='grab'
    if(velocity&&(paused||performance.now()-velocity.t>90))velocity=null
    redraw()
    if(gesture||e.type==='pointercancel'||e.button!==0)return
    const t=performance.now(),p=find(local(e));if(!p)return
    clearTimeout(clickTimer)
    if(lastTap?.p===p&&t-lastTap.t<340){lastTap=null;onFocus(p.n.uid);return}
    lastTap={p,t}
    clickTimer=setTimeout(()=>{if(open){sel=p.n.uid;redraw();onSelect(sel)}},260)
  }
  cv.onpointerleave=()=>{if(!drag)tipOff()}
  cv.onblur=tipOff
  cv.addEventListener('wheel',e=>{
    e.preventDefault()
    const p=local(e);zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?15:1),-240,240)*.0017),p.x,p.y)
  },{passive:false})
  cv.onkeydown=e=>{
    if(e.altKey||e.metaKey||e.ctrlKey)return
    if(e.key.startsWith('Arrow')){
      e.preventDefault()
      const a=e.key==='ArrowUp'||e.key==='ArrowLeft'?-1:1
      tipOff();state.q=unit(mul(spin(['ArrowUp','ArrowDown'].includes(e.key)?[1,0,0]:[0,1,0],a*.15),state.q))
      redraw()
    }else if(e.key==='['||e.key===']'){
      const i=points.findIndex(p=>p.n.uid===sel),next=points[(i+points.length+(e.key==='['?-1:1))%points.length]
      sel=next.n.uid;tipOn(next);redraw()
    }else if(e.key==='Enter'){e.preventDefault();e.shiftKey?onFocus(sel):onSelect(sel)}
  }
  function update(){
    control.innerHTML='<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">'+(paused?'<path d="M3 1 11 6 3 11Z"/>':'<path d="M2 1h3v10H2zM7 1h3v10H7z"/>')+'</svg>'+(paused?'自动旋转':'暂停旋转')
    control.setAttribute('aria-pressed',String(!paused))
  }
  control.onclick=()=>{paused=!paused;velocity=null;update();redraw()}
  update();resize();opts.onZoom?.(state.scale)
  const observer=new ResizeObserver(resize);observer.observe(host)
  return {
    state,fit,zoom,focus,
    select:(uid)=>{if(byUid.has(uid)){sel=uid;redraw()}},
    snapshot:()=>new Promise((res,rej)=>{if(dirty)render();cv.toBlob(blob=>blob?res(blob):rej(Error('无法导出当前画面')),'image/png')}),
    stop(){open=false;observer.disconnect();clearTimeout(tipTimer);clearTimeout(clickTimer);cancelAnimationFrame(frame);cv.remove();tip.remove();control.remove()}
  }
 }
 function close(){if(current)current.stop();current=null}
 function open(container,nodes,S,Z,onSelect,onFocus,options={}){
   const prev=current?.state;close()
   if(!nodes?.length)return
   current=setup(container,nodes,S,Z,onSelect,onFocus,options,prev)
 }
 return {open,close,fit:()=>current?.fit(),focus:uid=>current?.focus(uid),zoom:(factor)=>current?.zoom(factor),snapshot:()=>current?.snapshot(),select:uid=>current?.select(uid)}
})();
