// Local network overview and numerical experiment. All incoming WordNet text is escaped.
const Network=(()=>{
 const kinds={all:'全关系图',tax:'分类层级图'},methodsN={csr:'CSR',adj:'邻接表',dense:'稠密矩阵'}
 const mkParams=()=>({size:2048,dim:16,rounds:5,seed:42,series:false,dense:true})
 let view='all',meta,params=mkParams(),lastRun=null,aborted=false,ready=false,focusRow=0,logY=false,jobToken=0
 const refreshed=()=>{if(tab==='net'||tab==='bench')render()}
 const legend=(label,color)=>'<span class="nwKey"><i style="background:'+color+'"></i>'+label+'</span>'
 const note=t=>'<p class="smallp">'+t+'</p>'
 const graphDefinition=k=>k==='tax'?'仅保留上位词与实例上位词指针（@、@i）。形容词和副词等未参加层级关系的节点仍在分母中。':'保留所有语义与词汇指针，将词元间关系投影到所属词义。一个词义内的同义表达不另建边。'
 const details=(t,body)=>'<details class="calc"><summary>'+t+'</summary>'+body+'</details>'
 function prepare(){
  if(meta)return
  const posCounts={n:0,v:0,a:0,r:0},counts=Object.create(null)
  for(let i=0;i<S.length;i++) {
   posCounts[pos(i)]++
   for(const edge of S[i][5])counts[edge[0]]=(counts[edge[0]]||0)+1
  }
  const relations=Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([symbol,count])=>({symbol,count,label:relmap[symbol]?.[1]||symbol}))
  const poly=[0,0,0,0,0,0],names=['1','2','3–4','5–9','10–19','20+'],top=[]
  let total=0,n=0
  for(const key of Object.keys(W)) {
   const ids=W[key],sz=ids.length
   n++;total+=sz
   poly[sz===1?0:sz===2?1:sz<5?2:sz<10?3:sz<20?4:5]++
   if(sz>=20)top.push({word:key,count:sz,id:ids[0]})
  }
  top.sort((a,b)=>b.count-a.count||a.word.localeCompare(b.word,'en'))
  meta={posCounts,axes:extra.taxonomy.axes,relations,words:n,wordSenses:total,multiple:n-poly[0],
   polyBins:poly.map((count,j)=>({label:names[j],count})),polyTop:top.slice(0,12)}
 }
 function sendJob(){
  if(!ready||!job||job.sent)return
  const size=job.sizes[job.rows.length]
  if(!size)return
  job.sent=true
  engine.postMessage({...job.params,type:'bench',size})
 }
 function kill(){
   jobToken++
   if(engine)engine.terminate()
   engine=null;ready=false;job=null;stage='';progress=0
 }
 function fail(message) {
   kill();workerError=String(message||'计算线程暂不可用，请重新加载页面。');refreshed()
 }
 function loadEngine(){
  if(engine){sendJob();return}
  const token=++jobToken
  stage='正在准备本地语义网络';progress=0;workerError=''
  const start=()=>{
   if(token!==jobToken||engine)return
   let url
   try{
    url=URL.createObjectURL(new Blob([$('#csrScript').textContent],{type:'text/javascript'}))
    const worker=engine=new Worker(url)
    worker.onerror=e=>{if(engine===worker)fail(e.message||'当前浏览器未能启动计算线程。请在新版 Chrome 或 Edge 中打开。')}
    worker.onmessageerror=()=>{if(engine===worker)fail('计算数据传输失败，请关闭其他占用内存的应用后重试。')}
    worker.onmessage=({data:m})=>{
     if(engine!==worker)return
     if(m.type==='error'){fail(m.message);return}
     if(m.type==='progress') {
      stage=m.phase;progress=m.pct
      let text=stage,pct=progress
      if(job){
       if(!ready)pct=progress*.1
       else{
        text=num(job.sizes[job.rows.length])+' 节点 · '+stage
        pct=10+90*(job.rows.length+progress/100)/job.sizes.length
       }
      }
      if($('#nwPhase')){$('#nwPhase').textContent=text;$('#nwPct').textContent=Math.round(pct)+'%';$('#nwFill').style.width=pct+'%'}
     }
     if(m.type==='stats'){
      stats={all:m.all,tax:m.tax};ready=true
      if(tab==='net')render()
      sendJob()
     }
     if(m.type==='bench'&&job){
      job.rows.push(m);job.sent=false
      if(job.rows.length<job.sizes.length){sendJob();return}
      lastRun={params:{...job.params},data:{rows:job.rows,completed:today(),runtime:navigator.userAgent,reference:'adj',timeUnit:'ms',storage:'uint32 CSR with implicit unit values; float32 dense',graph:'simple undirected all links',features:'seeded synthetic Float32, [-1,1)',sampling:'BFS induced subset of largest component or all nodes',denominatorFloor:1e-8}}
      focusRow=job.rows.length-1
      job=null;stage='';progress=0;aborted=false
      if(tab==='bench')render();else notice('图计算已完成，可在“图计算”查看实测结果')
     }
    }
    const links=[],tax=[]
    for(const row of S){
     let a=[],b=[]
     for(const [code,id] of row[5]){a.push(id);if(code==='@'||code==='@i')b.push(id)}
     links.push(a);tax.push(b)
    }
    worker.postMessage({type:'init',links,tax})
   }catch(e){fail(e.message)}finally{if(url)URL.revokeObjectURL(url)}
  }
  setTimeout(start,25)
 }
 function indicator(){
  return '<div class="nwProgress" role="status"><div class="rrow spaceR"><span id="nwPhase">'+esc(stage||'正在准备计算')+'</span><b id="nwPct">'+Math.round(progress)+'%</b></div><div><i id="nwFill" style="width:'+progress+'%"></i></div></div>'
 }
 function errorUI(){
  return '<div class="rrow nwErr"><p>'+esc(workerError)+'</p>'+button('nwRetry','重试','reset')+'</div>'
 }
 function hist(data,logScale=false,color=tone[0]){
  const v=x=>logScale?Math.log10(1+x):x,m=Math.max(1,...data.map(d=>v(d.count)))
  return '<div class="nwHistBox"><div class="nwHist" style="--bars:'+data.length+';--nc:'+color+'">'+data.map(({label,count})=>`<div class="nwBucket" title="${esc(label)} · ${num(count)}"><div style="height:${v(count)/m*100}%;min-height:${count?2:0}px"><b>${num(count)}</b></div><span>${esc(label)}</span></div>`).join('')+'</div></div>'
 }
 function bar(label,value,max,txt,col=tone[0]){
  return `<div class="nwLine"><span>${label}</span><div><i style="background:${col};width:${100*value/max}%;min-width:${value?2:0}px"></i></div><b>${txt}</b></div>`
 }
 function cluster(g){
  const n=g.largest[0],fill=100*n/g.nodes
  return `<div class="nwCluster"><div class="nwRing" style="--pct:${fill}%"><div><b>${percent(n/g.nodes,2)}</b><small>最大分量占比</small></div></div><div class="nwNumbers">
   <div><span>最大分量</span><b>${num(n)} 个节点</b></div>
   <div><span>孤立节点</span><b>${num(g.isolated)}</b></div>
   <div><span>三角形</span><b>${num(g.triangles)}</b></div>
   <div><span>全局聚类系数</span><b>${fmt(g.clustering,6)}</b></div></div></div>`+
    note('规模前 '+g.largest.length+' 的连通分量各含 '+g.largest.map(n=>num(n)).join('、')+' 个节点。')
 }
 function networkData(){
  const g=stats[view]
  const symbols=meta.relations.filter(x=>view==='all'||x.symbol==='@'||x.symbol==='@i')
  return {...g,top:g.top.map(t=>({...t,synset:sid(t.id)})),...meta,relations:symbols,definition:graphDefinition(view)}
 }
 function netCSV(){
   const g=networkData()
   const rows=[['图类型','统计项','类别或编号','值']],row=(k,l,v)=>rows.push([kinds[view],k,l,v])
   for(const k of ['nodes','rawLinks','loops','edges','meanDegree','density','components','isolated','triangles','triples','clustering','nnz','csrBytes','denseBytes','words','wordSenses','multiple'])row(k,'',g[k])
   g.bins.forEach(b=>row('节点度数',b.label,b.count))
   g.largest.forEach((v,i)=>row('连通分量大小',i+1,v))
   g.top.forEach(t=>row('中心节点度数',t.synset,t.degree))
   g.relations.forEach(x=>row('有向指针条数',x.label+' ('+x.symbol+')',x.count))
   for(let [p,v] of Object.entries(g.posCounts))row('词义数',posName[p],v)
   for(const k of ['n','v']){const a=g.axes[k];row('最长节点深度',posName[k],a.D);row('根数',posName[k],a.roots)}
   g.polyBins.forEach(x=>row('每词词义数',x.label,x.count))
   g.polyTop.forEach(x=>row('多义词排行',x.word,x.count))
   csvOut('network-'+view,rows)
 }
 function net(){
  const lab=$('#lab')
  const title=heading('全网概览','比较同一批词义在两种连边规则下的结构，点击词义编号可返回图谱探索。',toggles('nwKind',kinds,view)+(stats?button('nwCSV','导出 CSV','download')+snapBtn():''))
  if(!stats){
   if(!workerError&&!engine)loadEngine()
   lab.innerHTML=title+card('统计词义与连接',workerError?errorUI():indicator())
   onseg('nwKind',v=>{view=v;render()})
   if($('#nwRetry'))$('#nwRetry').onclick=()=>{workerError='';render()}
   return
  }
  prepare()
  const g=networkData(),rels=g.relations,total=g.rawLinks
  const intro=numberCards([
   ['词义节点',num(g.nodes),num(meta.words)+' 个英文词条'],
   ['无向边',num(g.edges),'来自 '+num(g.rawLinks)+' 条有向指针'],
   ['平均度数',fmt(g.meanDegree),'图密度 '+percent(g.density,5)],
   ['连通分量',num(g.components),num(g.components-g.isolated)+' 个包含多个节点']])
  const ranks=g.top.map((t,i)=>[i+1,gotoWord(t.id,t.synset),esc(zh(t.id)[0]||'—'),'<div class="nwRank"><i style="width:'+100*t.degree/g.top[0].degree+'%"></i></div>',num(t.degree)])
  const relations=rels.map((r,i)=>bar(esc(r.label)+' <small>'+esc(r.symbol)+'</small>',r.count,rels[0].count,num(r.count)+' · '+percent(r.count/total,2),tone[i%tone.length]))
  const pies=['n','v','a','r'].map((p,i)=>[legend(posName[p],tone[i]),num(meta.posCounts[p]),percent(meta.posCounts[p]/g.nodes,2),num(meta.axes[p]?.roots),num(meta.axes[p]?.D)])
  const distribution='<div class="nwMix">'+Object.values(meta.posCounts).map((v,i)=>'<span style="width:'+100*v/g.nodes+'%;background:'+tone[i]+'"></span>').join('')+'</div>'
  lab.innerHTML=title+intro+
    '<div class="twoR">'+card('节点度数分布',hist(g.bins,logY)+note('横轴为每个节点的不同邻居数，柱顶为节点数。'+(logY?'柱高按 log₁₀(1 + 节点数) 缩放。':'切换对数刻度可看清数量较少的区间。')),toggles('nwScale',{lin:'线性',log:'对数'},logY?'log':'lin'))+
    card('连通性与聚类',cluster(g),'<small>'+kinds[view]+'</small>')+'</div>'+
    '<div class="hintBox nwMargin">'+graphDefinition(view)+' 按节点对合并方向和关系类型，去掉 '+num(g.loops)+' 条自环。全局聚类系数 = 3 × 三角形数 ÷ 相邻边对总数（'+num(g.triples)+'）。</div>'+
    '<div class="twoR"><div>'+card('度数最高的 12 个词义',table(['排名','词义编号','中文参考','','度数'],ranks,'nwRankTable'))+'</div><div>'+
    card('关系类型', '<div class="nwRelations">'+relations.slice(0,7).join('')+(relations.length>7?details('展开其余 '+(relations.length-7)+' 种指针',relations.slice(7).join('')):'')+'</div>'+note('百分比以当前图的原始指针数为分母，保留方向和重复项。'),'<small>原始指针 · '+rels.length+' 种</small>')+
    card('各词性的词义数量与层级',distribution+table(['词性','节点数','占比','根数','最大深度'],pies)+note('卫星形容词并入形容词。只有名词和动词计算分类层级，根的深度为 1，多继承取最长路径。'))+'</div></div>'+
    '<div class="twoR">'+card('每个英文词条有多少个词义',hist(meta.polyBins,logY,tone[1])+note('共有 '+num(meta.multiple)+' 个词条对应多个词义，占 '+percent(meta.multiple/meta.words,2)+'。同一拼写跨词性合并，含多词短语。'+(logY?'柱高按对数刻度显示。':'')),'<small>全词库 · '+num(meta.wordSenses)+' 个词条与词义配对</small>')+
    card('多义词排行','<div class="nwWords">'+meta.polyTop.map(x=>'<button class="nwPoly" data-poly="'+esc(x.word)+'"><b>'+esc(x.word)+'</b><span>'+x.count+'</span></button>').join('')+'</div>'+note('数字为该词对应的词义数。点击打开首个词义，可在图谱中继续切换。'),'<small>跨词性 · 前 12 名</small>')+'</div>'+
    '<div class="rrow spaceR nwNext"><p>查看全关系图的稀疏矩阵表示，在本机比较三种计算方法。</p>'+button('nwGoBench','前往图计算','right')+'</div>'
  onseg('nwKind',v=>{view=v;render()});onseg('nwScale',v=>{logY=v==='log';render()})
  $('#nwCSV').onclick=netCSV
  $('#nwGoBench').onclick=()=>go('bench')
  bindAll(lab,'[data-poly]',b=>{const w=b.dataset.poly;navigate(W[w][0],w,true)})
  bindTerms()
 }
 function recordNet(){
   if(!stats)return null
   prepare();const g=networkData()
   return {name:kinds[view]+' · 结构统计',brief:num(g.nodes)+' 个节点，'+num(g.edges)+' 条边，平均度数 '+fmt(g.meanDegree),params:{view,logY},data:g}
 }
 const sizeList=()=>[256,512,1024,2048,10000,50000,S.length]
 function sizes(p){return p.series?[256,1024,2048,10000,50000,S.length]:[p.size]}
 function ms(x){return fmt(x,x<.1?5:x<10?4:3)}
 function recordBench(){
   if(!lastRun||job)return null
   const x=lastRun.data.rows.at(-1)
   return {name:'SpMM · '+(lastRun.params.series?'多规模对照':num(x.size)+' 节点')+' × '+x.dim,
    params:{...lastRun.params},data:lastRun.data,brief:'CSR '+ms(x.csr.median)+' ms，邻接表 '+ms(x.adj.median)+' ms · '+x.rounds+' 轮中位数'}
 }
 function restore(p,b){
  if(!b){view=p.view==='tax'?'tax':'all';logY=!!p.logY;return}
  if(job)kill()
  const x=mkParams()
  for(const [k,v] of Object.entries({size:sizeList(),dim:[8,16,32,64],rounds:[3,5,7]}))if(v.includes(Number(p[k])))x[k]=Number(p[k])
  if(Number.isInteger(p.seed)&&p.seed>=0&&p.seed<=4294967295)x.seed=p.seed
  x.series=!!p.series;x.dense=p.dense!==false
  params=x;workerError='';aborted=false
 }
 function benchCSV(){
   if(!lastRun)return
   const output=[['projection','selection','start_synset','nodes','edges','nnz','features','seed','round_count','method','repeats_per_round','median_ms','min_ms','max_ms','max_abs_vs_adj','max_rel_vs_adj','sum','csr_bytes','dense_f32_bytes','input_x_bytes','round','ms','time_utc','user_agent']]
   for(const x of lastRun.data.rows)for(const k of Object.keys(methodsN))if(x[k]){
     const a=x[k];a.times.forEach((t,i)=>output.push(['simple_undirected_all',x.selection,x.start==null?'':sid(x.start),x.size,x.edges,x.nnz,x.dim,x.seed,x.rounds,k,a.repeats,a.median,a.min,a.max,a.maxAbs,a.maxRel,a.checksum,x.csrBytes,x.denseBytes,x.featuresBytes,i+1,t,lastRun.data.completed,lastRun.data.runtime]))
   }
   csvOut('spmm-'+lastRun.params.seed,output)
 }
 function config(){
   const x=params,vals=a=>Object.fromEntries(a.map(v=>[v,String(v)]))
   const input=(label,id,values,val)=>'<label><span>'+label+'</span>'+selectOf(id,values,String(val))+'</label>'
   return card('本机实验设置',`<fieldset class="nwParams" ${job?'disabled':''}>
    ${input('节点规模','nwSize',{...Object.fromEntries(sizeList().map(n=>[n,n===S.length?'全部 '+num(n):num(n)])),series:'六档连续测量'},x.series?'series':x.size)}
    ${input('特征维数 D','nwDim',vals([8,16,32,64]),x.dim)}
    ${input('测量轮次','nwRounds',vals([3,5,7]),x.rounds)}
    <label><span>随机种子</span><input type="number" id="nwSeed" min="0" max="4294967295" step="1" required value="${x.seed}" class="popinput"></label>
    <label class="nwCheck"><input type="checkbox" id="nwDense" ${x.dense?'checked':''} ${!x.series&&x.size>2048?'disabled':''}>加入稠密对照</label>
    </fieldset>
    <div class="nwToolbar"><p id="nwScope">${x.series?'依次计算 '+sizes(x).map(num).join('、')+' 个节点。':x.size===S.length?'使用全关系图的全部连通分量。':'在最大连通分量中按种子选择起点，广度优先采样，再保留样本间所有边。'} ${!x.series&&x.size>2048?'当前规模自动跳过稠密计算。':'稠密对照仅在 ≤ 2,048 个节点时启用。'}</p>
    ${job?button('nwStop','停止计算','close'):button('nwRun','运行实验','play','btn solid')}</div>
    ${job?indicator():workerError?errorUI():aborted?'<p class="smallp">计算已停止，本次未完成的数据已丢弃。</p>':''}`,
    job?'<small>切换页面后继续计算</small>':button('nwReset','恢复默认设置','reset'))
 }
 function introBench(){
   const n=params.series?S.length:params.size,d=params.dim
   const cell=(tag,shape,color,pattern)=>'<div class="nwMatrix"><b>'+tag+'</b><div style="--tile:'+color+'">'+Array.from({length:pattern?100:60},(_,i)=>'<i class="'+(pattern&&![1,10,4,40,18,81,26,62,34,43,38,83,59,95,67,76,78,87].includes(i)?'nwZero':'')+'"></i>').join('')+'</div><span>'+num(n)+' × '+num(shape)+'</span></div>'
   return '<div class="twoR">'+card('一次邻居特征求和','<div class="nwFormula">'+cell('邻接矩阵 A',n,tone[0],true)+'<b>×</b>'+cell('输入 X',d,tone[1],false)+'<b>=</b>'+cell('输出 Y',d,tone[2],false)+'</div>'+note('矩阵示意，方格不代表实际数值。每行输出是相邻词义的特征向量之和。X 使用种子生成的随机数，不含训练得到的语义特征。'),'<small>'+(params.series?'以最后一档示意':'当前规模')+'</small>')+
    card('如何读这次对照','<div class="nwSteps">'+[
     ['CSR','用连续的行偏移和列编号定位邻居，边权均为 1。'],
     ['邻接表','用普通数组按行存储邻居编号，作为逐元素校验基准。'],
     ['稠密矩阵','显式存入所有 0 和 1，遍历整行参与乘加。']
    ].map(([m,t],i)=>'<div>'+legend(m,tone[i])+'<p>'+t+'</p></div>').join('')+'</div>'+
    '<div class="hintBox">当前规模下，稠密邻接矩阵的理论大小为 '+bytes(4*n*n)+'，单份 X 为 '+bytes(4*n*d)+'。大图仅估算稠密存储量。</div>')+'</div>'
 }
 function methodsBench(){
   return card('实验条件与复现',`<div class="nwNotes">
    <div><b>采样与投影</b><p>全关系图对称化、去重、去掉自环。采样按编号升序访问邻居，保留诱导子图，选取全图则包括孤立节点。局部 BFS 样本偏向相邻节点。</p></div>
    <div><b>计时范围</b><p>各实现先预热两次，再倍增批量至约 6 ms 或 32,768 次。每轮轮换执行顺序，展示每次耗时的中位数。计时含输出清零，不含建图、分配、预热与校验。</p></div>
    <div><b>数值与误差</b><p>X 与 Y 均为 Float32，以邻接表输出为基准。最大相对误差的分母为 max(|参考值|, 10⁻⁸)。同一浏览器的后台负载和计时精度会影响结果。</p></div>
    </div>`)
 }
 function results(){
  const {rows}=lastRun.data, x=rows[focusRow]||rows.at(-1)
  const changed=JSON.stringify(params)!==JSON.stringify(lastRun.params)
  let s='<div class="rrow spaceR nwMargin"><h2>最近一次完整结果</h2><small>特征维数 '+x.dim+' · '+x.rounds+' 轮 · 种子 '+x.seed+' · '+esc(new Date(lastRun.data.completed).toLocaleTimeString())+'</small></div>'
  s+='<div id="nwPrevious" class="hintBox nwMargin" '+(changed||job||aborted?'':'hidden')+'>下方保留上一次完成的结果。记录和导出均采用当次参数。</div>'
  if(rows.length>1)s+=card('分规模实测中位数',table(['节点','非零元素','CSR / ms','邻接表 / ms','稠密 / ms','CSR 存储量','稠密估算'],rows.map((r,i)=>['<button class="nwChoice '+(i===focusRow?'nwCurrent':'')+'" data-row="'+i+'">'+num(r.size)+'</button>',num(r.nnz),ms(r.csr.median),ms(r.adj.median),r.dense?ms(r.dense.median):'—',bytes(r.csrBytes),bytes(r.denseBytes)]))+note('点击节点数切换下方结果。横线表示本轮没有运行该项。'),'<small>六档 · 单次耗时</small>')
  let keysM=Object.keys(methodsN).filter(k=>x[k]),err=Math.max(...keysM.map(k=>x[k].maxAbs))
  s+=numberCards([['节点数',num(x.size),x.start==null?'全量 · '+num(x.components)+' 个连通分量':'起点 '+gotoWord(x.start,cap(sid(x.start),24))],['非零元素 nnz',num(x.nnz),num(x.edges)+' 条无向边'],['CSR 中位数',ms(x.csr.median)+' ms','单次乘法 · '+x.rounds+' 轮'],['最大绝对误差',err?err.toExponential(3):'0','逐元素对照邻接表输出']])
  const maximum=Math.max(1e-10,x.adj.median,x.csr.median)
  const bars=['csr','adj'].map((k,i)=>bar(methodsN[k],x[k].median,maximum,ms(x[k].median)+' ms',tone[i])).join('')
  const szRatio=x.denseBytes/x.csrBytes
  s+='<div class="twoR">'+card('两种稀疏实现的耗时',bars+
   note('柱长按中位数线性缩放，越短越快。'+(x.dense?'稠密对照耗时 '+ms(x.dense.median)+' ms，见下表。':x.size>2048?'规模超过 2,048，已跳过稠密对照。':'本次未启用稠密对照。')),'<small>浏览器 Worker · 毫秒</small>','nwTiming')+
   card('邻接矩阵存储量','<div class="nwMemory"><div>'+legend('CSR 索引',tone[0])+'<b>'+bytes(x.csrBytes)+'</b></div><div>'+legend('稠密 Float32'+(x.dense?'':'（估算）'),tone[2])+'<b>'+bytes(x.denseBytes)+'</b></div><div><span>稠密 / CSR</span><b>'+num(Number(szRatio.toFixed(1)))+' 倍</b></div></div>'+
    note('CSR = 4 × (N + 1 + nnz)，不存边权。稠密 = 4N² 字节。均不含词典、对象开销及输入和输出，每份特征矩阵为 '+bytes(x.featuresBytes)+'。'))+'</div>'
  const heads=['实现','中位数 / ms','最短 / ms','最长 / ms','批内次数','最大绝对误差','最大相对误差','输出总和']
  s+=card('计时与数值核验',table(heads,keysM.map((k,i)=>{const a=x[k];return [legend(methodsN[k],tone[i]),ms(a.median),ms(a.min),ms(a.max),num(a.repeats),k==='adj'?'基准':a.maxAbs,k==='adj'?'基准':a.maxRel,fmt(a.checksum,6)]}))+
    details('查看逐轮毫秒数',table(['实现',...x.csr.times.map((_,i)=>'第 '+(i+1)+' 轮')],keysM.map(k=>[methodsN[k],...x[k].times.map(t=>ms(t))])))+
    note('同一组 X、相同的邻居求和顺序。比较范围限于当前浏览器的 JavaScript 实现，不能直接推断 GPU 或优化数学库的性能。'))
  return s
 }
 function bench(){
   const actions=lastRun&&!job?button('nwBenchCSV','逐轮 CSV','download')+snapBtn():''
   $('#lab').innerHTML=heading('图计算 · SpMM','在浏览器中运行 Y = AX，比较同一份 WordNet 网络的存储量、耗时与数值误差。',actions)+config()+(lastRun?results():introBench())+methodsBench()
   if(job)$('#nwStop').onclick=()=>{kill();aborted=true;render()}
   else{
    $('#nwReset').onclick=()=>{params=mkParams();aborted=false;workerError='';render()}
    const update=()=>{
     const v=$('#nwSize').value,seed=$('#nwSeed')
     if(!seed.reportValidity())return false
     params={size:v==='series'?params.size:+v,dim:+$('#nwDim').value,rounds:+$('#nwRounds').value,seed:+seed.value,series:v==='series',dense:$('#nwDense').checked}
     return true
    }
    for(const el of $$('.nwParams select, .nwParams input[type=checkbox]'))el.onchange=()=>{if(update())render()}
    $('#nwSeed').oninput=e=>{
     if(e.target.validity.valid)params.seed=+e.target.value
     if($('#nwPrevious'))$('#nwPrevious').hidden=e.target.validity.valid&&JSON.stringify(params)===JSON.stringify(lastRun.params)&&!aborted
    }
    $('#nwRun').onclick=()=>{
     if(!update())return
     aborted=false;workerError='';stage='准备本机实验';progress=0
     job={params:{...params},sizes:sizes(params),rows:[],sent:false}
     render();loadEngine()
    }
    if($('#nwRetry'))$('#nwRetry').onclick=()=>$('#nwRun').click()
   }
   if($('#nwBenchCSV'))$('#nwBenchCSV').onclick=benchCSV
   bindAll($('#lab'),'[data-row]',b=>{focusRow=+b.dataset.row;render()})
   bindTerms()
 }
 return {net,bench,recordNet,recordBench,restore}
})()
function netPage(){Network.net()}
function benchPage(){Network.bench()}
function networkRecord(){return Network.recordNet()}
function benchRecord(){return Network.recordBench()}
function restoreNetwork(params,isBench){Network.restore(params,isBench)}
