// LexiGraph • offline 3D renderer. No WebGL, network, storage or cross-frame dependencies.
const Orbit=(()=>{
 'use strict';
 const TAU=Math.PI*2,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
 let current=null, paused=matchMedia('(prefers-reduced-motion:reduce)').matches;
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
  const bg=doc.createElement('canvas'),control=doc.createElement('button'),tip=doc.createElement('div');
  Object.assign(cv.style,{display:'block',width:'100%',height:'100%',cursor:'grab',touchAction:'none',outlineOffset:'-3px'});
  cv.tabIndex=0;cv.setAttribute('aria-label','三维图谱。方向键旋转，Tab 键离开，方括号切换节点，回车选择。');
  Object.assign(tip.style,{background:'rgba(11,22,46,.96)',border:'1px solid #a7ceff44',boxShadow:'0 10px 30px #0004',borderRadius:'12px',color:'#e4ebfa',fontSize:'13px',lineHeight:'1.55',padding:'12px 15px',position:'absolute',pointerEvents:'none',maxWidth:'min(300px,84%)',overflowWrap:'anywhere',display:'none',zIndex:'3'});
  Object.assign(control.style,{position:'absolute',bottom:'52px',left:'50%',transform:'translateX(-50%)',background:'#122543cc',border:'1px solid #869cc354',borderRadius:'18px',padding:'6px 12px',fontSize:'12px',color:'#e4efff',display:'flex',alignItems:'center',gap:'6px',lineHeight:1.35,whiteSpace:'nowrap'});
  control.type='button';host.replaceChildren(cv,tip,control);
  const root=nodes[0],same=old?.key===root.id+'|'+root.w;
  const state={key:root.id+'|'+root.w,q:same?old.q:[1,0,0,0],phase:same?old.phase:0,dx:same?old.dx:0,dy:same?old.dy:0,scale:same?old.scale:1};
  let points=[],drawn=[],boxes=[],sel=opts.selected??root.uid,W=0,H=0,dpr=1,compact=false,
      hover=null,tipTimer,clickTimer,frame=0,tPrev=0,dirty=true,drag=false,gesture=false,prevDown=null,
      lastTap=null,zoomGap=0,velocity=null,open=true,cx=0,cy=0,worldRadius=1,screenScale=1;
  const byUid=new Map(),pointers=new Map(),sprites=new Map();
  // Distinct, reproducible xyz positions. Inherit the broad direction of the parent;
  // spread siblings in depth so the scene opens up as the camera orbits.
  for (const n of nodes){
    const parent=byUid.get(n.par),clr=opts.palette?.[n.k]?.[1]||'#626fed',angle=Math.atan2(n.y-root.y,n.x-root.x);
    const z=parent?(parent.xyz[2]*.78+Math.sin(angle*2.6+n.uid*2.4+1.5)*115+Math.cos(n.id*.075)*54):0;
    const xyz=[n.x-root.x,n.y-root.y,z];worldRadius=Math.max(worldRadius,Math.hypot(...xyz));
    const p={n,parent,xyz,rgb:clr.slice(1).match(/../g).map(x=>parseInt(x,16)),word:n.w,zh:opts.bilingual?Z[n.id]?.[0]||'':''};
    points.push(p);byUid.set(n.uid,p)
  }
  function stars(){
    bg.width=cv.width;bg.height=cv.height;
    const b=bg.getContext('2d',{alpha:false});b.scale(dpr,dpr);
    const m=Math.max(W,H);b.fillStyle='#070f21';b.fillRect(0,0,W,H)
    let seed=1471;const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
    for(const [x,y,r,t] of [[.49,.5,.61,'#19365f'],[.28,.3,.4,'#1c2857'],[.9,.75,.38,'#0f3649']]){
      const grad=b.createRadialGradient(W*x,H*y,0,W*x,H*y,m*r)
      grad.addColorStop(0,t+'8c');grad.addColorStop(1,t+'00');b.fillStyle=grad;b.fillRect(0,0,W,H);
    }
    for(let i=0;i<W*H/1400;i++){
      b.fillStyle=i%4?'#b6d3ff':'#fff';b.globalAlpha=.12+rnd()*.47
      const x=rnd()*W,y=rnd()*H,r=.33+rnd()**3*.84;
      b.beginPath();b.arc(x,y,r,0,TAU);b.fill();
      if(r>1.09){b.globalAlpha=.09;b.fillRect(x-3.4,y-.4,6.8,.8);b.fillRect(x-.4,y-3.4,.8,6.8)}
    }
    b.globalAlpha=1
  }
  function ballSprite(p){
    const k=p.n.k||'root';if(sprites.has(k))return sprites.get(k)
    const size=p.parent?228:624,r=size/6,im=doc.createElement('canvas');
    im.height=im.width=size;const b=im.getContext('2d');b.translate(size/2,size/2);b.scale(r,r);
    function disc(R,g){b.beginPath();b.arc(0,0,R,0,TAU);b.fillStyle=g;b.fill()}
    function radial(x,y,r,X,Y,R,stops){
      let g=b.createRadialGradient(x,y,r,X,Y,R);stops.forEach(([i,s])=>g.addColorStop(i,color(p.rgb,s)));return g
    }
    const halo=b.createRadialGradient(0,0,.93,0,0,3)
    halo.addColorStop(0,color(p.rgb,.2));halo.addColorStop(.23,color(p.rgb,0));halo.addColorStop(1,'rgba(0,0,0,0)')
    b.globalAlpha=.38;disc(3,halo);b.globalAlpha=1
    disc(1,radial(-.36,-.48,.04,-.18,-.2,1.24,[[0,p.parent?.88:.55],[.2,.32],[.48,0],[.8,-.52],[1,-.3]]))
    b.globalCompositeOperation='screen';
    const rim=b.createRadialGradient(0,0,.73,0,0,1)
    rim.addColorStop(0,'rgba(0,0,0,0)');rim.addColorStop(.73,color(p.rgb,-.45));rim.addColorStop(1,color(p.rgb,.61));disc(1,rim)
    b.globalAlpha=p.parent?.54:.21;b.beginPath();b.ellipse(-.33,-.58,.28,.096,-.44,0,TAU);b.fillStyle='#e3fbff';b.fill()
    b.globalAlpha=.84;b.beginPath();b.arc(0,0,.991,0,TAU);b.lineWidth=.02;b.strokeStyle=color(p.rgb,.65);b.stroke()
    sprites.set(k,im);return im
  }
  function resize(){
    if(!open)return
    W=host.clientWidth;H=host.clientHeight;if(!W||!H)return
    compact=W<540||H<490;dpr=Math.min(2,window.devicePixelRatio||1)
    cv.width=Math.ceil(W*dpr);cv.height=Math.ceil(H*dpr);stars()
    control.style.bottom=compact?'42px':'57px';
    dirty=true;tickNow()
  }
  function project(){
    let q=mul(spin([0,1,0],.32*Math.sin(state.phase*.23)),mul(spin([1,0,0],.14*Math.sin(state.phase*.32)),state.q))
    const pW=compact?35:75,pH=compact?91:128;
    const proj=points.map(p=>{
      const [x,y,z]=turn(q,p.xyz),lens=1/(1-.28*z/worldRadius)
      return [x*lens,y*lens,z,lens]
    })
    const farX=Math.max(110,...proj.map(v=>Math.abs(v[0]))),farY=Math.max(105,...proj.map(v=>Math.abs(v[1])))
    const fit=Math.max(.05,Math.min((W/2-pW)/farX,(H/2-pH)/farY,1.53))
    screenScale=fit*state.scale;cx=W/2+state.dx;cy=H/2+state.dy-(compact?12:10)
    points.forEach((p,i)=>{
      const [x,y,z,lens]=proj[i];p.x=cx+x*screenScale;p.y=cy+y*screenScale;p.z=z;p.lens=lens;
      p.r=(p.parent?(p.n.d===1?15:p.n.d===2?10:7.5):42)*clamp(Math.sqrt(screenScale),.75,1.5)*lens
    })
    drawn=points.slice().sort((a,b)=>a.z-b.z)
  }
  function graticule(){
    const r=Math.min(W*.52,H*.56)
    ctx.save();ctx.translate(W/2,H*.5);ctx.rotate(-.39+Math.sin(state.phase*.08)*.05)
    ctx.lineWidth=.75
    for (let i=0;i<4;i++){
      const x=r*(.88+i*.08),y=x*(.32+i*.072)
      ctx.strokeStyle=i%2?'#5f92cd21':'#78aff126';ctx.setLineDash(i%2?[2,6]:[])
      ctx.beginPath();ctx.ellipse(0,0,x,y,0,0,TAU);ctx.stroke()
      if(i===2){
        ctx.fillStyle='#98bcdf55'
        for(let n=0;n<28;n++){
          const a=TAU*n/28+state.phase*.013
          ctx.beginPath();ctx.arc(x*Math.cos(a),y*Math.sin(a),n%7===0?2.2:.85,0,TAU);ctx.fill()
        }
      }
    }
    ctx.restore()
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
    const c=color(p.rgb,.33);ctx.globalAlpha=(lit?.93:.26)*clamp(p.lens,.74,1)
    const g=ctx.createLinearGradient(x1,0,x2,0)
    g.addColorStop(0,color(p.rgb,-.27));g.addColorStop(.56,color(p.rgb,.08));g.addColorStop(1,c)
    ctx.beginPath();ctx.moveTo(x1,0);ctx.lineTo(x2,0)
    ctx.strokeStyle=g;ctx.lineWidth=p.n.d>1?1.1:1.55
    if(p.n.k==='syn')ctx.setLineDash([3.5,4.5])
    ctx.stroke();ctx.fillStyle=c;
    if(p.n.k!=='syn'&&x2-x1>14){
      ctx.beginPath();ctx.moveTo(x2,0);ctx.lineTo(x2-7,3.3);ctx.lineTo(x2-5,0);ctx.lineTo(x2-7,-3.3);ctx.fill()
      if(lit&&x2-x1>49){
        let f=(state.phase*.22+p.n.uid*.61)%1
        ctx.globalAlpha=.8*Math.sin(f*Math.PI);ctx.fillStyle=color(p.rgb,.85)
        ctx.beginPath();ctx.arc(mix(x1,x2,f),0,1.8,0,TAU);ctx.fill()
      }
    }
    ctx.restore()
  }
  function orb(p){
    const {x,y,r}=p
    if(x<-r||x>W+r||y<-r||y>H+r)return
    ctx.save();ctx.globalAlpha=clamp(.92+p.z/worldRadius*.25,.6,1)*(pathLit(p)?1:.65)
    ctx.drawImage(ballSprite(p),x-r*3,y-r*3,r*6,r*6)
    if(!p.parent||p.n.uid===sel||p===hover){
      ctx.beginPath();ctx.arc(x,y,r+4,0,TAU);ctx.strokeStyle=color(p.rgb,.65);ctx.lineWidth=1.25;ctx.stroke()
      if(!p.parent){
        ctx.setLineDash([2,5]);ctx.lineDashOffset=-state.phase*5
        ctx.beginPath();ctx.arc(x,y,r+10,0,TAU);ctx.strokeStyle='#9bb7ffba';ctx.lineWidth=1;ctx.stroke()
      }
    }
    ctx.restore()
  }
  function label(p){
    const isRoot=!p.parent,isActive=p===hover||p.n.uid===sel
    const zh=p.zh,zhFont=compact?11:12;
    let size=isRoot?(compact?17:21):clamp(Math.round((p.n.d===1?16:14)*(compact?.86:1)*p.lens),compact?11:12,18)
    const font=(isRoot||isActive?'700 ':'600 ')+size+'px '+sans
    ctx.font=font
    const w=Math.min(compact?117:196,Math.max(zh?Math.min(zh.length,9)*zhFont:0,ctx.measureText(p.word).width)+10)
    const h=size+(zh?zhFont+6:1)+4
    let x=p.x,y=p.y
    if(!isRoot||w>p.r*2-4){
      const s=p.x<cx?-1:1,side=p.y<cy?-1:1
      const poss=[[0,1],[s,0],[0,-1],[-s,0],[s,side],[-s,-side],[s,-side],[-s,side]]
      let best=Infinity
      for(let i=0;i<poss.length;i++){
        const [a,b]=poss[i],px=p.x+a*(p.r+w/2+5),py=p.y+b*(p.r+h/2+4)
        let cost=i*1.5
        if(px-w/2<5||px+w/2>W-5||py-h/2<4||py+h/2>H-4)cost+=500
        if(py-h/2<(compact?51:68)&& (px-w/2<(compact?240:416)||px+w/2>W-190))cost+=190
        if(py+h/2>H-(compact?145:195)&&px+w/2>W-(compact?48:75))cost+=190
        if(py+h/2>H-(compact?82:96)&&Math.abs(px-W/2)<57+w/2)cost+=165
        if(py+h/2>H-(compact?55:165)&&px-w/2<(compact?340:140))cost+=115
        const vx=p.parent?.x-p.x,vy=p.parent?.y-p.y
        if(a*vx+b*vy>.78*Math.hypot(vx,vy))cost+=3.5
        for(const q of points)if(q!==p){
          const dx=Math.max(Math.abs(px-q.x)-w/2,0),dy=Math.max(Math.abs(py-q.y)-h/2,0)
          if(dx*dx+dy*dy<(q.r+4)**2)cost+=200
        }
        for(const b of boxes)if(Math.abs(px-b.x)<(w+b.w)/2+4&&Math.abs(py-b.y)<(h+b.h)/2+3)cost+=200
        if(cost<best){best=cost;x=px;y=py}
        if(best===0)break
      }
      if(best>=200&&!isRoot&&!isActive)return
    }
    boxes.push({x,y,w,h,p})
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round'
    ctx.globalAlpha=pathLit(p)?1:.54;
    const text=(s,sizeY,col)=>{
      if(x!==p.x||y!==p.y){
        ctx.strokeStyle='#0a162cde';ctx.lineWidth=4;ctx.strokeText(s,x,sizeY,w-4)
      }
      ctx.fillStyle=col;ctx.fillText(s,x,sizeY,w-4)
    }
    let word=p.word
    if(ctx.measureText(word).width>1.18*(w-4)){
      while(word.length>2&&ctx.measureText(word).width>w-4)word=word.slice(0,-2)+'…'
    }
    text(word,y-(zh?zhFont*.6:0),isRoot||isActive?'#ffffff':color(p.rgb,.77))
    if(zh){
      ctx.font=zhFont+'px '+sans
      text(zh.length>9?zh.slice(0,8)+'…':zh,y+size*.65,isRoot?'#edf1ff':'#a6bcd4')
    }
    ctx.restore()
  }
  function render(){
    if(!W||!H)return
    ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(bg,0,0)
    ctx.setTransform(dpr,0,0,dpr,0,0);project();graticule();
    drawn.forEach(line);drawn.forEach(orb)
    boxes=[];const priority=p=>!p.parent?1000:p===hover?800:p.n.uid===sel?500:80-20*p.n.d+p.lens
    points.slice().sort((a,b)=>priority(b)-priority(a)).forEach(label)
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
      small.style.cssText='color:#adbef2;margin:3px 0'
      small.textContent=[p.n.relation||'中心词',S[p.n.id][0]].join(' · ')
      f.textContent=S[p.n.id][3].slice(0,240)
      tip.replaceChildren(h,small,f);tip.style.display='block'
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
  function zoom(factor,x=W/2,y=H/2-10){
    tipOff()
    const v=clamp(state.scale*factor,.35,5),k=v/state.scale
    state.dx=(state.dx+W/2-x)*k+x-W/2
    state.dy=(state.dy+H/2-10-y)*k+y-H/2+10
    state.scale=v;opts.onZoom?.(v);redraw()
  }
  function fit(){state.q=[1,0,0,0];state.phase=0;state.dx=state.dy=0;state.scale=1;velocity=null;opts.onZoom?.(1);tipOff()}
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
    state,fit,zoom,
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
 return {open,close,fit:()=>current?.fit(),zoom:(factor)=>current?.zoom(factor),snapshot:()=>current?.snapshot(),select:uid=>current?.select(uid)}
})();
