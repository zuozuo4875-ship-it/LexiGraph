// Both projections use the same WordNet synsets. Only the pointers change.
const Network=(()=>{
 const kinds={all:'全关系图',tax:'分类层级图'}
 let view='all',meta,logY=false,stats=null,engine=null,stage='',progress=0,workerError=''
 const refreshed=()=>{if(tab==='net')render()}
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
 function finish(){
  engine?.terminate()
  engine=null
  refreshed()
 }
 function fail(message){
  workerError=String(message||'统计线程暂不可用，请重新加载页面。')
  finish()
 }
 function loadEngine(){
  let url
  stage='正在准备本地语义网络';progress=0;workerError=''
  try{
    url=URL.createObjectURL(new Blob([$('#networkWorker').textContent],{type:'text/javascript'}))
    const worker=engine=new Worker(url)
    worker.onerror=e=>{if(engine===worker)fail(e.message||'当前浏览器未能启动统计线程。请在新版 Chrome 或 Edge 中打开。')}
    worker.onmessageerror=()=>{if(engine===worker)fail('统计数据传输失败，请关闭其他占用内存的应用后重试。')}
    worker.onmessage=({data:m})=>{
      if(engine!==worker)return
      if(m.type==='error'){fail(m.message);return}
      if(m.type==='progress'){
        stage=m.phase;progress=m.pct
        if($('#nwPhase')){
          $('#nwPhase').textContent=stage
          $('#nwPct').textContent=progress+'%'
          $('#nwFill').style.width=progress+'%'
        }
      }
      if(m.type==='stats'){
        stats={all:m.all,tax:m.tax}
        finish()
      }
    }
    // Let the progress indicator paint before copying the local pointer lists.
    setTimeout(()=>{
      if(engine!==worker)return
      try{
        const links=[],tax=[]
        for(const row of S){
          const a=[],b=[]
          for(const [code,id] of row[5]){a.push(id);if(code==='@'||code==='@i')b.push(id)}
          links.push(a);tax.push(b)
        }
        worker.postMessage({type:'init',links,tax})
      }catch(e){fail(e.message)}
    },25)
  }catch(e){workerError=e.message;engine?.terminate();engine=null}
  finally{if(url)URL.revokeObjectURL(url)}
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
  return {...g,comparison:{columns:contrastHeader,rows:compareGraphs()},top:g.top.map(t=>({...t,synset:sid(t.id)})),...meta,relations:symbols,definition:graphDefinition(view)}
 }
 function netCSV(){
   const g=networkData()
   const rows=[['图类型','统计项','类别或编号','值']],row=(k,l,v)=>rows.push([kinds[view],k,l,v])
   for(const k of ['nodes','rawLinks','loops','edges','meanDegree','density','components','isolated','triangles','triples','clustering','words','wordSenses','multiple'])row(k,'',g[k])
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
 const contrastHeader=['指标','分类层级图','全关系图','全关系图 − 分类层级图']
 function compareGraphs(){
  const rows=[
   ['词义节点',g=>g.nodes],['无向边',g=>g.edges],['孤立节点',g=>g.isolated],
   ['连通分量',g=>g.components],['最大分量节点',g=>g.largest[0]],
   ['三角形',g=>g.triangles],['全局聚类系数',g=>g.clustering]
  ]
  return rows.map(([label,get])=>{
   const base=get(stats.tax),all=get(stats.all)
   return [label,base,all,all-base]
  })
 }
 function contrastPanel(){
  const values=compareGraphs().map(([name,...v])=>[name,...v.map((x,i)=>
   (i===2&&x>0?'+':'')+(Number.isInteger(x)?num(x):fmt(x,6)))])
  return card('两种连边规则的对照',
   '<p>保持全部词义不变，把上位关系扩展到所有指针。预测孤立节点数和最大分量规模的变化，再核对表格。</p>'+
   table(contrastHeader,values,'nwContrast')+
   details('如何解释差值？','<p>加入边不会让同一分量里的节点分离，原来的孤点则可能接入网络。分类层级图保留了缺少上位关系的形容词和副词，因此孤立节点较多。聚类系数同时受三角形数和相邻边对数影响，需要比较比值。</p>'+
   '<p>分别切换顶部的两种图，查看高连接度词义及其释义。点击“记录实验”保存当前图和对照表，再在“实验记录”里写下假设、结果和局限。图谱探索显示的局部节点受筛选和展开深度限制。</p>'),
   button('nwContrastCSV','下载对照 CSV','download'))
 }
 function net(){
  const lab=$('#lab')
  const title=heading('全网概览','比较同一批词义在两种连边规则下的结构，点击词义编号可返回图谱探索。',toggles('nwKind',kinds,view)+(stats?button('nwCSV','当前图 CSV','download')+snapBtn():''))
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
  lab.innerHTML=title+intro+contrastPanel()+
    '<div class="twoR">'+card('节点度数分布',hist(g.bins,logY)+note('横轴为每个节点的不同邻居数，柱顶为节点数。'+(logY?'柱高按 log₁₀(1 + 节点数) 缩放。':'切换对数刻度可看清数量较少的区间。')),toggles('nwScale',{lin:'线性',log:'对数'},logY?'log':'lin'))+
    card('连通性与聚类',cluster(g),'<small>'+kinds[view]+'</small>')+'</div>'+
    '<div class="hintBox nwMargin">'+graphDefinition(view)+' 按节点对合并方向和关系类型，去掉 '+num(g.loops)+' 条自环。全局聚类系数 = 3 × 三角形数 ÷ 相邻边对总数（'+num(g.triples)+'）。</div>'+
    '<div class="twoR"><div>'+card('度数最高的 12 个词义',table(['排名','词义编号','中文参考','','度数'],ranks,'nwRankTable'))+'</div><div>'+
    card('关系类型', '<div class="nwRelations">'+relations.slice(0,7).join('')+(relations.length>7?details('展开其余 '+(relations.length-7)+' 种指针',relations.slice(7).join('')):'')+'</div>'+note('百分比以当前图的原始指针数为分母，保留方向和重复项。'),'<small>原始指针 · '+rels.length+' 种</small>')+
    card('各词性的词义数量与层级',distribution+table(['词性','节点数','占比','根数','最大深度'],pies)+note('卫星形容词并入形容词。只有名词和动词计算分类层级，根的深度为 1，多继承取最长路径。'))+'</div></div>'+
    '<div class="twoR">'+card('每个英文词条有多少个词义',hist(meta.polyBins,logY,tone[1])+note('共有 '+num(meta.multiple)+' 个词条对应多个词义，占 '+percent(meta.multiple/meta.words,2)+'。同一拼写跨词性合并，含多词短语。'+(logY?'柱高按对数刻度显示。':'')),'<small>全词库 · '+num(meta.wordSenses)+' 个词条与词义配对</small>')+
    card('多义词排行','<div class="nwWords">'+meta.polyTop.map(x=>'<button class="nwPoly" data-poly="'+esc(x.word)+'"><b>'+esc(x.word)+'</b><span>'+x.count+'</span></button>').join('')+'</div>'+note('数字为该词对应的词义数。点击打开首个词义，可在图谱中继续切换。'),'<small>跨词性 · 前 12 名</small>')+'</div>'
  onseg('nwKind',v=>{view=v;render()});onseg('nwScale',v=>{logY=v==='log';render()})
  $('#nwCSV').onclick=netCSV
  $('#nwContrastCSV').onclick=()=>csvOut('network-comparison',[contrastHeader,...compareGraphs()])
  bindAll(lab,'[data-poly]',b=>{const w=b.dataset.poly;navigate(W[w][0],w,true)})
  bindTerms()
 }
 function recordNet(){
   if(!stats)return null
   prepare();const g=networkData()
   return {name:kinds[view]+' · 结构统计',brief:num(g.nodes)+' 个节点，'+num(g.edges)+' 条边，平均度数 '+fmt(g.meanDegree),params:{view,logY},data:g}
 }
 function restore(p){view=p.view==='tax'?'tax':'all';logY=!!p.logY}
 return {net,recordNet,restore}
})()
function netPage(){Network.net()}
function networkRecord(){return Network.recordNet()}
function restoreNetwork(params){Network.restore(params)}
