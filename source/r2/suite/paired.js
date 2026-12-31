
// Within-pair comparison. Four configurations share the same input row IDs.
let common=null,contrast='2',pairCI=null
const designs=[
 ['first','intrinsic','首义 · 结构'],['first','tagged','首义 · 频次'],
 ['max','intrinsic','最高 Lin · 结构'],['max','tagged','最高 Lin · 频次']
]
function onSamePairs(){
 const group=rawInputs()
 if(common?.input===group&&common.scope===scope)return
 pairCI=null
 const old=[policy,icMode],arms=[]
 try{
  for(const [pol,ic,name] of designs){
   policy=pol;setIC(ic)
   const run=analyze()
   arms.push({pol,ic,name,rows:run.rows,available:run.rated.length})
  }
 }finally{policy=old[0];setIC(old[1])}
 const shared=arms[0].rows.map((_,i)=>i).filter(i=>arms.every(a=>!a.rows[i].reason&&Number.isFinite(a.rows[i].gold)))
 const g=shared.map(i=>arms[0].rows[i].gold),gr=rank(g)
 for(const a of arms){
   a.scores=Object.fromEntries(ranks.map(k=>{
     const xs=shared.map(i=>a.rows[i][k])
     return [k,{rho:pear(gr,rank(xs)),r:pear(g,xs)}]
   }))
   a.switches=shared.filter(i=>arms[0].rows[i].a!==a.rows[i].a||arms[0].rows[i].b!==a.rows[i].b).length
 }
 common={input:group,scope,arms,shared,g}
}
const delta=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a-b:null
const signed=(x,n=4)=>Number.isFinite(x)?(x>0?'+':'')+fmt(x,n):'—'
function contrastReport(full=false){
 const {shared,arms}=common,a=arms[+contrast],b=arms[0]
 const core={count:b.rows.length,common:shared.length,arms:arms.map(({name,pol,ic,available,switches,scores})=>({name,pol,ic,available,switches,scores})),delta:delta(a.scores[method].rho,b.scores[method].rho),ci:pairCI}
 if(full){core.commonIndices=shared.map(i=>b.rows[i].idx);core.details=arms.map(z=>z.rows.map(r=>({idx:r.idx,x:r.x,y:r.y,p:r.p,gold:r.gold,a:sid(r.a),b:sid(r.b),...Object.fromEntries(ranks.map(k=>[k,r[k]??null])),reason:r.reason})))}
 return core
}
function pairedCI(){
 const cc=common,{arms,shared,g}=cc,m=method,j=contrast,n=g.length,vals=[],lab=$('#diffCI')
 let seed=42,t=0
 const next=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
 lab.disabled=true
 function chunk(){
  if(!lab.isConnected||cc!==common||m!==method||j!==contrast)return
  for(let s=0;s<12&&t<500;s++,t++){
   let y=[],x=[],z=[]
   for(let i=0;i<n;i++){
    const d=Math.floor(next()*n),u=shared[d]
    y.push(g[d]);x.push(arms[0].rows[u][m]);z.push(arms[+j].rows[u][m])
   }
   const r=rank(y),d=delta(pear(r,rank(z)),pear(r,rank(x)))
   if(d!=null)vals.push(d)
  }
  if(t<500){lab.textContent='重采样 '+t+'/500';setTimeout(chunk,0);return}
  vals.sort((a,b)=>a-b)
  pairCI={method:m,contrast:j,seed:42,rounds:500,valid:vals.length,lo:vals[Math.floor(.025*(vals.length-1))]??null,hi:vals[Math.ceil(.975*(vals.length-1))]??null}
  render()
 }
 chunk()
}
function pairedPage(head){
 onSamePairs()
 if(pairCI&&(pairCI.method!==method||pairCI.contrast!==contrast))pairCI=null
 const {arms,shared}=common,r=contrastReport(),a=arms[+contrast],b=arms[0],k=method
 const changes=shared.filter(i=>a.rows[i].a!==b.rows[i].a||a.rows[i].b!==b.rows[i].b).sort((i,j)=>Math.abs(a.rows[j][k]-b.rows[j][k])-Math.abs(a.rows[i][k]-b.rows[i][k]))
 const body=table(['设置','各自有效且有评分','改选词义',...ranks.map(t=>metric[t])],arms.map((arm,i)=>[
   '<b>'+arm.name+'</b>',arm.available,arm.switches,...ranks.map(t=>'<b style="color:'+(t===k&&(+contrast===i||!i)?'#4752ce':'inherit')+'">'+fmt(arm.scores[t].rho,4)+'</b>')]))
 const ch=changes.slice(0,12).map(i=>{
   const x=b.rows[i],y=a.rows[i]
   const cell=(u,idx)=>'<button class="term" data-comp="'+idx+'" data-ix="'+i+'">'+esc(sid(u.a)+' × '+sid(u.b))+'</button>'
   return [esc(x.x+' · '+x.y),fmt(x.gold,2),cell(x,0),cell(y,contrast),fmt(x[k],4),fmt(y[k],4),signed(y[k]-x[k])]
 })
 const ciLine=pairCI?'<p id="diffRange"><b>Δρ 的 95% 区间　'+fmt(pairCI.lo,4)+' 至 '+fmt(pairCI.hi,4)+'</b>　有效 '+pairCI.valid+' / 500</p>':''
 $('#lab').innerHTML=head+'<div class="filterrow rrow">'+selectOf('dataset',userRows.length?{simlex:'SimLex-999',user:'自定义数据'}:{simlex:'SimLex-999'},source)+selectOf('scope',{all:'全部词性',n:'名词',v:'动词',a:'形容词',r:'副词'},scope)+selectOf('compareMetric',metric,k)+selectOf('contrast',Object.fromEntries(designs.slice(1).map((v,i)=>[i+1,v[2]])),contrast)+'<div class="grow"></div>'+button('sameOut','导出四组明细','download')+'</div>'+
 numberCards([['共同样本',r.common+' / '+r.count,'四组都有效且有人工评分'],['首义 · 结构',fmt(b.scores[k].rho,4),metric[k]+' · Spearman ρ'],[a.name,fmt(a.scores[k].rho,4),metric[k]+' · Spearman ρ'],['配对差值 Δρ',signed(r.delta),'所选设置减首义结构基线']])+
 card('同一批词对的排序相关性',body+'<p class="smallp">每列在同一批词对上重新排秩。有效数按各组自身计算，改选数只在共同样本内与首义比较。最高 Lin 使用同一对词义评估五项指标，倾向于选择多义词中最相似的组合。它没有利用句子语境。</p>'+ciLine+'<p class="smallp">'+(shared.length<4?'至少需要 4 个有评分的共同样本。可在词对评测中导入带评分的数据。':'每轮对同一组词对索引做有放回抽样，两组分别重排后相减。500 轮，随机种子 42。重复词可能破坏样本独立性，区间仅供描述。')+'</p>',button('diffCI','估计 Δρ 的 95% 区间','play'))+
 card('哪些词义被重新选择了？',ch.length?'<p class="smallp">按 '+metric[k]+' 分数变化的绝对值列出前 '+ch.length+' 对。点击词义编号可以核对该组的路径和信息量。</p>'+table(['词对','人工分','首义 · 结构',a.name,'基线分','对照分','差值'],ch):'<p>当前两组在共同样本中没有改选词义。切换至最高 Lin 可观察选义的影响。</p>')
 for(const [id,fn] of [['dataset',v=>source=v],['scope',v=>scope=v],['compareMetric',v=>method=v],['contrast',v=>contrast=v]])$('#'+id).onchange=e=>{fn(e.target.value);pairCI=null;render()}
 $('#diffCI').disabled=shared.length<4||r.delta==null
 $('#diffCI').onclick=pairedCI
 bindAll(content,'[data-comp]',el=>{
    const arm=arms[+el.dataset.comp],row=arm.rows[+el.dataset.ix]
    setIC(arm.ic);newPair({id:row.a,w:label(row.a,row.x)},{id:row.b,w:label(row.b,row.y)})
 })
 $('#sameOut').onclick=()=>{
  const use=new Set(shared)
  csvOut('同样本对照-'+source,[['row','word1','word2','pos','gold','in_common','policy','IC','A','B',...ranks,'reason'],...arms.flatMap(t=>t.rows.map((v,i)=>[v.idx,v.x,v.y,v.p,v.gold,+use.has(i),t.pol,t.ic,sid(v.a),sid(v.b),...ranks.map(k=>v[k]),v.reason]))])
 }
}

