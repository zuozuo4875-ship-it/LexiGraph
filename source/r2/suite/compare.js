let pairView='path',pairA,pairB,routeMode='tax',pairResult,route=[],pairHeat='lin',masked=[],matrixPage=0
const compareExamples=[
 ['dog','cat','dog.n.01','cat.n.01'],['car','automobile','car.n.01','car.n.01'],
 ['bank','river','bank.n.01','river.n.01'],['wet','dry','wet.a.01','dry.a.01'],['snore','sleep','snore.v.01','sleep.v.01']
]
function newPair(a,b,mode){
 pairView='path';pairA=a;pairB=b;routeMode=mode||'tax';masked=[];matrixPage=0;go('pair')
}
function chooseExample(i){
 const [a,b,ia,ib]=compareExamples[i]
 newPair({id:sidOf(ia),w:a},{id:sidOf(ib),w:b},i>=3?'full':'tax')
}
function picker(n,v){
 const ar=senses(v.w,v.id)
 return `<div class="picker"><div class="rrow"><span class="letter ${n}">${n}</span><input class="pairQ" id="in${n}" placeholder="输入单词或词义编号" autocomplete="off" spellcheck="false" value="${esc(v.w)}" aria-label="词条 ${n}"><button class="openSenses" title="查看其他词义">${ar.indexOf(v.id)+1} / ${ar.length} ${icon('down')}</button></div>
 <div class="rlid"><b>${esc(sid(v.id))}</b><span>${posName[pos(v.id)]}　${esc(zh(v.id)[0]||'')}</span></div>
 <div class="pairGloss" title="${esc(S[v.id][3])}">${esc(S[v.id][3])}</div>
 <div hidden class="pickerMenu panel"></div></div>`
}
function handlePick(el,i){
 const v=i?pairB:pairA,input=el.querySelector('input'),pop=el.querySelector('.pickerMenu')
 let found=[],cursor=0
 function use(j){
   if(!found[j])return
   if(i)pairB=found[j];else pairA=found[j]
   masked=[];matrixPage=0;render()
 }
 function open(all=false){
   $$('.pickerMenu').forEach(p=>p.hidden=true)
   pop.hidden=false;const q=norm(input.value),x=resolve(input.value)
   found=[];cursor=0
   const add=(id,w)=>{if(S[id]&&!found.some(e=>id===e.id&&e.w===w))found.push({id,w})}
   if(!q){for(let w of ['dog','cat','bank','river','car','forest'])add(W[w][0],w)}
   else if(synIndex.has(input.value.toLowerCase()))add(x.id,x.w)
   else if(cnIndex.has(q)){for(let j of cnIndex.get(q))add(j,j===x.id?x.w:word(j))}
   else{
    for(let j of W[q]||[])add(j,label(j,q))
    if(!all)for(let w of [...inflect(q),...prefix(keys,q)].slice(0,7))if(w!==q&&W[w])add(W[w][0],label(W[w][0],w))
   }
   pop.innerHTML=found.length?found.map((e,j)=>`<button class="choice" type="button"><div><b>${esc(e.w)}</b> <small>${posName[pos(e.id)]} · ${esc(sid(e.id))}　${esc(zh(e.id)[0]||'')}</small><div class="clip">${esc(S[e.id][3])}</div></div>${e.id===v.id?icon('check'):''}</button>`).join(''):'<div class="empty">找不到此词，试试英文原形。</div>'
   bindAll(pop,'button',(_,j)=>use(j));if(all)cursor=Math.max(0,found.findIndex(t=>t.id===v.id));hotPick()
 }
 function hotPick(){const z=pop.querySelectorAll('button');z.forEach((x,j)=>x.classList.toggle('hot',j===cursor));let active=z[cursor];if(active){if(active.offsetTop<pop.scrollTop)pop.scrollTop=active.offsetTop;else if(active.offsetTop+active.offsetHeight>pop.scrollTop+pop.clientHeight)pop.scrollTop=active.offsetTop+active.offsetHeight-pop.clientHeight}}
 input.onfocus=()=>{input.select();open(true)}
 input.oninput=()=>open()
 input.onblur=()=>setTimeout(()=>{if(!el.contains(document.activeElement)){input.value=v.w;pop.hidden=true}},160)
 el.querySelector('.openSenses').onclick=()=>{if(pop.hidden)open(true);else pop.hidden=true}
 input.onkeydown=e=>{
  if(e.isComposing)return
  if(e.key==='Enter'){e.preventDefault();use(cursor)}
  if(e.key==='Escape'){pop.hidden=true;input.value=v.w;input.blur()}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();cursor=(cursor+(e.key==='ArrowDown'?1:-1)+found.length)%(found.length||1);hotPick()}
 }
}
function anyPath(a,b,skip){
 if(a===b)return [a]
 const prev=new Int32Array(S.length).fill(-1),q=new Uint32Array(S.length);prev[a]=a;q[0]=a
 for(let h=0,t=1;h<t;h++){
   const u=q[h]
   for(const [k,v] of S[u][5]){
     if(prev[v]!==-1||skip.includes(relmap[k]?.[0]))continue
     prev[v]=u;q[t++]=v
     if(v===b){
       let r=[b];for(let j=b;j!==a;)r.push(j=prev[j]);return r.reverse()
     }
   }
 }
 return []
}
function step(u,v){
 let raw=S[u][5].find(e=>e[1]===v&&(routeMode==='full' || ['@','@i','~','~i'].includes(e[0]))&&(routeMode!=='full'||!masked.includes(relmap[e[0]]?.[0])))
 const reverse=!raw
 if(!raw)raw=S[v][5].find(e=>e[1]===u)
 if(!raw)return {r:'—',p:'',a:'',b:''}
 const [p,t,i,j]=raw
 return {p,r:(reverse?'逆向·':'')+(p==='~'&&S[u][1]==='v'?'方式动词':relmap[p]?.[1]||p),a:i<0?'':S[reverse?v:u][2][i],b:j<0?'':S[reverse?u:v][2][j]}
}
function pathDrawing(){
 if(!route.length)return `<div class="noRoute">${icon('pair')}<b>${routeMode==='tax'?'没有共同的分类路径':'所选关系下没有有向通路'}</b><p>${routeMode==='tax'?esc(pairResult.reason):'可恢复所有关系，或交换起点和终点。'}</p>${button('tryFull',routeMode==='tax'?'查看全关系路径':'恢复所有关系','reset','btn')}</div>`
 const n=route.length,span=Math.max(910,n*154),stepX=(span-176)/Math.max(1,n-1)
 const at=j=>[n===1?span/2:88+j*stepX,134-(n===1?15:Math.sin(j*Math.PI/(n-1))*67)]
 let svg=`<svg xmlns="http://www.w3.org/2000/svg" id="routeVector" viewBox="0 0 ${span} 240" width="${span}" height="240" style="min-width:${Math.max(480,n*136)}px" font-family="Arial,Microsoft YaHei,sans-serif">
 <defs><pattern id="tiny" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" fill="#8b9bd2" opacity=".2"/></pattern><linearGradient id="sky"><stop stop-color="#18244d"/><stop offset="1" stop-color="#162c48"/></linearGradient><marker id="tip2" orient="auto" markerWidth="8" markerHeight="8" refX="6" refY="4"><path d="M0 0L7 4L0 8 2 4Z" fill="#9fcfff"/></marker></defs>
 <rect width="100%" height="100%" rx="14" fill="url(#sky)"/><rect width="100%" height="100%" fill="url(#tiny)"/>`
 for(let i=1;i<n;i++){
  const [x,y]=at(i-1),[a,b]=at(i),m=step(route[i-1],route[i])
  svg+=`<path d="M${x+23} ${y} C${x+stepX*.48} ${y},${a-stepX*.48} ${b},${a-25} ${b}" stroke="#94c6ef" stroke-width="1.7" fill="none" marker-end="url(#tip2)"/><text x="${(x+a)/2}" y="${(y+b)/2-12}" text-anchor="middle" fill="#b7cdef" font-size="13">${esc(m.r)}</text>`
 }
 route.forEach((id,i)=>{
   let [x,y]=at(i),c=i===0?'#9ca8ff':i===n-1?'#56deca':routeMode==='tax'&&id===pairResult.via?'#ffc679':'#c4e2fe'
   const w=n===1&&pairA.w!==pairB.w?pairA.w+' / '+pairB.w:i===0?pairA.w:i===n-1?pairB.w:word(id)
   svg+=`<g data-at="${i}" tabindex="0" role="button" style="cursor:pointer"><title>${esc(sid(id)+' · '+S[id][3])}</title><rect x="${x-66}" y="${y-25}" width="132" height="99" fill="transparent"/><circle cx="${x}" cy="${y}" r="22" fill="${c}" fill-opacity=".15" stroke="${c}" stroke-opacity=".6"/><circle cx="${x}" cy="${y}" r="15" fill="${c}"/><g text-anchor="middle"><text x="${x}" y="${y+5}" fill="#162747" font-size="14" font-weight="bold">${n===1?'=':i===0?'A':i===n-1?'B':i}</text>
   <text x="${x}" y="${y+46}" fill="#fff" font-size="${w.length>12?14:17}" font-weight="bold">${esc(cap(w,17))}</text><text x="${x}" y="${y+66}" fill="#c1cee7" font-size="13">${esc(cap(zh(id)[0]||posName[pos(id)],10))}</text></g></g>`
 })
 return `<div class="rpath">${svg}</svg></div><div class="pathDetail" id="stepInfo"></div>`
}
function inspectStep(i){
 let id=route[i];if(!S[id])return
 let e=i?step(route[i-1],id):null
 $('#stepInfo').innerHTML=`<div><b>${esc(sid(id))}</b>　<span>${e?esc(e.r+'  '+e.p+(e.a?' · '+e.a+' → '+e.b:'')):'起点'}</span><p>${esc(S[id][3])}</p></div>${button('focusStep','在图谱打开','expand')}`
 $('#focusStep').onclick=()=>shortcut(id)
 for(let el of $$('#routeVector g[data-at]'))el.classList.toggle('activeStep',+el.dataset.at===i)
}
function heatCell(o,k,id,attr,caption){
 let v=normValue(o,k,id),z=Number.isFinite(v)?Math.min(1,Math.max(0,v)):null
 return `<td><button ${attr} title="${esc(caption+' · '+(o.reason||fmt(o[k],5)))}" style="background:${z==null?'#f3f5f9':'rgba(66,76,199,'+(.065+.93*z)+')'};color:${z>.56?'#fff':'#263252'}">${fmt(o[k],2)}</button></td>`
}
function showGrid(){
 const aa=senses(pairA.w,pairA.id),bb=senses(pairB.w,pairB.id)
 let high=-1,best=null
 const body=aa.map((a,i)=>'<tr><th title="'+esc(S[a][3])+'">'+esc(sid(a))+'</th>'+bb.map((b,j)=>{
   let o=Sim.pair(a,b)
   if(o[pairHeat]!==null&&o[pairHeat]>high){high=o[pairHeat];best=[a,b]}
   return heatCell(o,pairHeat,a,`data-i="${i}" data-j="${j}" class="${a===pairA.id&&b===pairB.id?'selectedCell':''}"`,sid(a)+' × '+sid(b))
 }).join('')+'</tr>').join('')
 $('#hm').innerHTML=`<p>行对应 ${esc(pairA.w)} 的 ${aa.length} 个词义，列对应 ${esc(pairB.w)} 的 ${bb.length} 个词义。点选任意格切换词义配对，空值表示无法比较。</p>
 <div class="heatwrap"><table class="heat"><thead><tr><th>${metric[pairHeat]}</th>${bb.map((i,j)=>`<th title="${esc(sid(i)+' · '+S[i][3])}">${posName[pos(i)][0]} ${j+1}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
 <div class="rrow spaceR"><small>${best?'最高分组合　'+esc(sid(best[0])+' × '+sid(best[1]))+'　'+fmt(high):'这些词义没有可比较的组合'}</small>${best?button('bestPair','切换到最高分组合','focus'):''}</div>`
 const use=(a,b)=>newPair({id:a,w:pairA.w},{id:b,w:pairB.w})
 bindAll($('#hm'),'[data-i]',b=>use(aa[b.dataset.i],bb[b.dataset.j]))
 if(best)$('#bestPair').onclick=()=>use(...best)
}
function comparison(){
 const t=toggles('pview',{path:'路径与分数',near:'全库近邻'},pairView)
 const onView=()=>onseg('pview',k=>{pairView=k;render();content.scrollTop=0})
 if(pairView==='near'){
   neighborPage(heading('全库近邻','选择词义 A，在整个名词或动词层级中查找最相似的概念。',t+methodBtn()+snapBtn()))
   onView();return
 }

 const a=pairA.id,b=pairB.id,o=pairResult=Sim.pair(a,b)
 route=routeMode==='tax'?o.route:anyPath(a,b,masked)
 const steps=route.length?(route.length-1)+' 条边':'无路径'
 const scorePanel=ranks.map((k,i)=>{
 const t=normValue(o,k,a)
 return `<div class="scoreline"><div class="spaceR rrow"><b>${metric[k]}</b><strong>${fmt(o[k],4)}</strong></div><div class="meter"><i style="width:${Number.isFinite(t)?100*t:0}%;background:${tone[i]}"></i></div></div>`
 }).join('')
 const metrics=card('五种相似度',scorePanel+`<p class="smallp">${o.reason?esc(o.reason):'数值为原始分数。条长对 LCH、Resnik 归一化，仅作各自量程参考。'}</p>`,icBtn())
 const paths=card('连接路径 <small>'+steps+'</small>',`${routeMode==='full'?'<details class="fullfilter"><summary>限定全图关系 · 已选择 '+(Object.keys(palette).filter(k=>k!=='syn'&&!masked.includes(k)).length)+' 类</summary><div class="rrow">'+Object.entries(palette).filter(([k])=>k!=='syn').map(([k,v])=>'<label><input type="checkbox" data-edge="'+k+'" '+(masked.includes(k)?'':'checked')+'>'+v[0]+'</label>').join('')+'</div></details>':''}
 ${pathDrawing()}<p class="smallp">${routeMode==='tax'?'上位层级 · 最短路径经过一个共同祖先。点选节点可查看证据。':'全关系 · 沿原始有向指针进行 BFS。词元边投影到词义节点，关联路径不参与相似度计算。'}</p>`,toggles('routeType',{tax:'层级路径',full:'全关系 BFS'},routeMode))
 const evs=o.distance===null?'<div class="empty">'+esc(o.reason)+'</div>':`<div class="rFacts">
  <div><span>最短路径转折点</span>${gotoWord(o.via,sid(o.via))}<small>距离 d = ${o.distance} · 最大深度 D = ${o.maxDepth}</small></div>
  <div><span>最深公共祖先</span>${gotoWord(o.lcs,sid(o.lcs))}<small>h = ${o.depthL} · 经此祖先的深度 ${o.depthA} / ${o.depthB}</small></div>
  <div><span>最大信息量公共祖先</span>${gotoWord(o.mica,sid(o.mica))}<small>IC = ${fmt(o.icL,4)} · A / B = ${fmt(o.icA)} / ${fmt(o.icB)}</small></div>
 </div><details class="calc"><summary>展开公式与公共祖先列表</summary>
 <p>Path = 1 / (1 + ${o.distance})　·　Wu–Palmer = 2 × ${o.depthL} / (${o.depthA} + ${o.depthB})　·　LCH = ln(2 × ${o.maxDepth} / ${o.distance+1})</p>
 <p>Resnik = ${fmt(o.icL,5)}　·　Lin = ${o.icA+o.icB?'2 × '+fmt(o.icL,5)+' / ('+fmt(o.icA,5)+' + '+fmt(o.icB,5)+')':'1（相同根节点）'}</p>
 ${table(['公共祖先','距 A','距 B','深度','子树词义数','IC'],[...Sim.ancestors(a)].filter(([u])=>Sim.ancestors(b).has(u)).map(([u,d])=>[gotoWord(u,sid(u)),d,Sim.ancestors(b).get(u),extra.taxonomy.depth[u],num(extra.taxonomy.count[u]),fmt(currentIC(u),5)]))}</details>`
 $('#lab').innerHTML=heading('双词比较','先选定词义，再查看它们怎样相连、相似度如何计算。',t+methodBtn()+button('pathOut','导出路径','download')+snapBtn())+
 `<div class="pairinputs">${picker('A',pairA)}${button('swapPair','','swap','swapPair')}${picker('B',pairB)}</div>
 <div class="examples">对照词对 ${compareExamples.map(([x,y],i)=>`<button data-example-pair="${i}">${x} · ${y}</button>`).join('')}</div>
 <div class="twoR wideL">${paths}${metrics}</div>${card('计算依据',evs)}${card('多义词矩阵','<div id="hm"></div>',selectOf('gridMetric',metric,pairHeat))}`
 $$('.picker').forEach(handlePick)
 $('#swapPair').title='交换词义';$('#swapPair').onclick=()=>{[pairA,pairB]=[pairB,pairA];render()}
 bindAll(content,'[data-example-pair]',(_,i)=>chooseExample(i))
 onseg('routeType',k=>{routeMode=k;render()})
 if($('#tryFull'))$('#tryFull').onclick=()=>{routeMode='full';masked=[];render()}
 bindAll(content,'[data-edge]',b=>{masked=b.checked?masked.filter(k=>k!==b.dataset.edge):[...masked,b.dataset.edge];render();$('.fullfilter').open=true})
 bindAll(content,'[data-at]',(b,i)=>inspectStep(i))
 $$('[data-at]').forEach(el=>el.onkeydown=e=>{if(e.key==='Enter')el.onclick()})
 if(route.length)inspectStep(routeMode==='tax'?Math.max(0,route.indexOf(o.via)):Math.min(1,route.length-1))
 $('#pathOut').disabled=!route.length
 $('#pathOut').onclick=()=>{
  const svg=$('#routeVector').cloneNode(true);svg.removeAttribute('style')
  saveFile('路径.svg',svg.outerHTML,'image/svg+xml;charset=utf-8')
 }
 $('#gridMetric').onchange=e=>{pairHeat=e.target.value;showGrid()}
 showGrid();bindTerms();onView()
}

