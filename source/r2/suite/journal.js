
function updateCount(){$('#nLogs').textContent=log.length||''}
function currentRecord(full=false){
 let core
 if(tab==='net')core=networkRecord()
 if(tab==='pair'&&pairView==='near'){
   if(!nearRows)return null
   core={name:sid(pairA.id)+' · 全库近邻',params:{near:true,a:sid(pairA.id),x:pairA.w,k:nearK,score:nearKey,pool:nearPool},
     data:nearRows,brief:metric[nearKey]+' · '+icNames[icMode]+'，从 '+num(nearRows.valid-nearRows.skipped)+' 个词义中选出 '+nearRows.rows.length+' 项'}
 }else if(tab==='pair'){
   let {id:a,w:x}=pairA,{id:b,w:y}=pairB,r=pairResult
   core={name:x+' × '+y,params:{a:sid(a),b:sid(b),x,y,routeMode,masked:[...masked],pairHeat},
    data:{...r,route:r.route.map(sid),via:sid(r.via),lcs:sid(r.lcs),mica:sid(r.mica),displayPath:route.map(sid),displayEdges:route.slice(1).map((v,i)=>step(route[i],v))},
    brief:(r.reason||'层级距离 '+r.distance+' · Wu–Palmer '+fmt(r.wup,4)+' · Lin '+fmt(r.lin,4))+'　'+icNames[icMode]}
 }
 if(tab==='batch'&&view==='paired'){
   const data=contrastReport(full)
   core={name:(source==='simlex'?'SimLex-999':'自定义数据')+' · 同样本对照',params:{view,method,scope,source,policy,contrast,rows:source==='user'?userRows:undefined},data,brief:designs[+contrast][2]+' 对比首义 · 结构，'+data.common+' 个共同样本，'+metric[method]+' Δρ = '+signed(data.delta)}
 }
 if(tab==='batch'&&view==='matrix'){
   if(!mat)return null
   core={name:'相似度矩阵 · '+metric[method],params:{view,customText,method},data:{synsets:multi.map(o=>sid(o.id)),matrix:mat.map(r=>r.map(o=>o[method]))},brief:multi.map(e=>e.w).join(' · ')}
 }
 if(tab==='batch'&&view==='eval'){
   const data={count:batch.rows.length,valid:batch.valid.length,rated:batch.rated.length,excluded:batch.skip,metrics:batch.summary,ci:ci?.key===batchKey()?ci:null}
   if(full)data.rows=batch.rows.map(v=>({...v,a:sid(v.a),b:sid(v.b)}))
   core={name:(source==='simlex'?'SimLex-999':'自定义词对')+' · '+(scope==='all'?'全部':posName[scope])+' · '+(policy==='max'?'最高 Lin':'首义'),params:{view,source,method,scope,policy,rows:source==='user'?userRows:undefined},data,
    brief:`${data.rated} / ${data.count} 对参与相关性计算 · ${metric[method]} ρ = ${fmt(batch.summary[method].rho,4)} · ${icNames[icMode]}`}
 }
 return core?{...core,tab,meta:provenance(),created:today(),notes:''}:null
}
function saveLog(){
 updateCount()
 try{localStorage.setItem('lexi1.experiments2',JSON.stringify(log));return true}
 catch{notice('本机存储已满或不可用，请导出 JSON 备份');return false}
}
function recordCurrent(){
 let obj=currentRecord()
 if(!obj){notice('请先运行实验，待结果就绪后再记录');return}
 log.unshift(structuredClone(obj));if(saveLog())notice('已存入实验记录，可添加备注或复现')
}
function exportCurrent(){
 if(tab==='log'){jsonOut('实验记录',{format:'lexigraph2',records:log});return}
 const entry=currentRecord(true)
 if(!entry){notice('请等待计算完成再导出');return}
 jsonOut(tab+'-results',entry)
}
function validate(item){
 if(!item||!['net','bench','pair','batch'].includes(item.tab)||typeof item.name!=='string'||typeof item.brief!=='string'||!item.params||!item.data||![cfg.version,'LexiGraph Research 2.0'].includes(item.meta?.version)||typeof item.created!=='string'||typeof item.notes!=='string')throw Error('未知记录格式，请用本程序导出的记录文件')
 const p=item.params
 if(item.tab==='pair'){
   if(p.near){if(!S[sidOf(p.a)]||typeof p.x!=='string'||!['5','15','50','100'].includes(p.k)||!ranks.includes(p.score)||!['all','peers'].includes(p.pool))throw Error('无效的检索条件')}
   else if(!S[sidOf(p.a)]||!S[sidOf(p.b)]||typeof p.x!=='string'||typeof p.y!=='string'||!['full','tax'].includes(p.routeMode)||!Array.isArray(p.masked)||!ranks.includes(p.pairHeat))throw Error('无效的词义编号或关系设置')
 }
 if(item.tab==='batch'){
   if(p.view==='paired'&&!['1','2','3'].includes(p.contrast))throw Error('无效的对照设置')
   if(!['eval','paired','matrix'].includes(p.view)||!ranks.includes(p.method))throw Error('不支持此实验设置')
   if(p.view==='matrix'){
      if(typeof p.customText!=='string'||p.customText.length>5000)throw Error('矩阵记录过长')
      const items=p.customText.split(/[，,\n]+/).map(t=>t.trim()).filter(Boolean)
      if(items.length>32||items.length<2||items.some(x=>!resolve(x)))throw Error('矩阵词条无效')
   }else{
     if(!['all','n','v','a','r'].includes(p.scope)||!['first','max'].includes(p.policy)||!['user','simlex'].includes(p.source))throw Error('批量参数无效')
     if(p.source==='user'&&(!Array.isArray(p.rows)||!p.rows.length||p.rows.length>5000||p.rows.some(r=>!Array.isArray(r)||r.length!==4||typeof r[0]!=='string'||typeof r[1]!=='string'||!['','n','a','v','r'].includes(r[2])||r[3]!==null&&!Number.isFinite(r[3]))))throw Error('数据行无效')
   }
 }
 if(item.tab==='net'&&!['all','tax'].includes(p.view))throw Error('该网络类型不可用')
 if(item.tab==='bench'&&(!Number.isInteger(p.size)||p.size<1||p.size>117659||!Number.isInteger(p.dim)||p.dim<1||p.dim>64||!Number.isInteger(p.rounds)||p.rounds<1||p.rounds>9||!Number.isInteger(p.seed)||p.seed<0||p.seed>4294967295))throw Error('计算参数不在可用范围')
 return item
}
function replay(item){
 try{
  validate(item);const p=item.params
  if(['batch','pair'].includes(item.tab))setIC(item.meta.ic)
  if(item.tab==='pair'){
   pairA={id:sidOf(p.a),w:label(sidOf(p.a),p.x)}
   pairView=p.near?'near':'path'
   if(p.near){nearK=p.k;nearKey=p.score;nearPool=p.pool;go('pair');return}
   pairB={id:sidOf(p.b),w:label(sidOf(p.b),p.y)}
   routeMode=p.routeMode;masked=p.masked.filter(v=>Object.keys(palette).includes(v));pairHeat=p.pairHeat
  }else if(item.tab==='batch'){
   view=p.view;method=p.method;pageNo=0;needle='';ci=null
   if(view==='matrix')customText=p.customText
   else{if(view==='paired'){contrast=p.contrast;pairCI=null}scope=p.scope;source=p.source;policy=p.policy;if(p.source==='user')userRows=structuredClone(p.rows)}
  }else if(item.tab==='net')restoreNetwork(p)
  else return
  go(item.tab)
  if(item.tab==='batch'&&view==='paired'&&item.data.ci&&!$('#diffCI').disabled)pairedCI()
  if(item.tab==='batch'&&view==='eval'&&item.data.ci&&batch.rated.length>=4)bootCI()
 }catch(e){notice(e.message)}
}
// Prior editions can include retired experiments. Preserve their raw JSON
// and notes alongside supported records without offering an invalid replay.
const recordLabel=o=>dic[o.tab]||'历史记录 · 仅供查阅'
function journal(){
 const items=log.map((o,i)=>`<article class="logEntry">
 <div class="rrow spaceR"><span class="labelTag">${recordLabel(o)}</span><small>${esc(new Date(o.created).toLocaleString('zh-CN',{hour12:false}))}</small></div>
 <h2>${esc(o.name)}</h2><p>${esc(o.brief)}</p>
 <textarea rows="2" data-note="${i}" placeholder="我预计…　固定…　改变…　观察到…　还无法说明…" maxlength="5000">${esc(o.notes)}</textarea>
 <div class="rrow"><button data-replay="${i}" class="btn solid" ${o.tab==='bench'?'hidden disabled':''}>${icon('reset')}复现实验</button><button class="btn" data-detail="${i}">查看数据</button><button class="btn" data-single="${i}">JSON</button><div class="grow"></div><button data-remove="${i}" class="btn">移除</button></div></article>`).join('')
 $('#lab').innerHTML=heading('实验记录','在本机保留参数、结果与笔记。跨电脑或更换文件位置前，建议先导出 JSON。',button('restoreLog','导入记录','upload')+button('printLog','打印摘要','file')+button('saveLog','导出全部','download','btn solid'))+
 '<input hidden id="logFile" type="file" accept=".json">'+(items?'<div class="journalGrid">'+items+'</div>':card('还没有实验记录','<p>在双词比较、批量评测或全网概览中点击“记录实验”，结果会出现在这里。程序不会将词条或实验发送到服务器。</p>'+button('goPair','比较 dog 和 cat','pair','btn solid')))
 $('#saveLog').onclick=exportCurrent;$('#printLog').disabled=$('#saveLog').disabled=!log.length
 if($('#goPair'))$('#goPair').onclick=()=>chooseExample(0)
 $('#restoreLog').onclick=()=>$('#logFile').click()
 $('#logFile').onchange=async e=>{
   try{
    const f=e.target.files[0];if(!f)return
    if(f.size>12*1024*1024)throw Error('文件超过 12 MiB，请按单条记录导入')
    const payload=JSON.parse(await f.text()),ls=(payload.format==='lexigraph2'?payload.records:[payload])
    if(!Array.isArray(ls)||ls.length>300)throw Error('单次最多导入 300 条记录')
    ls.forEach(validate)
    const added=ls.filter(x=>!log.some(o=>o.created===x.created&&o.name===x.name))
    log.unshift(...added)
    if(saveLog())notice('已导入 '+added.length+' 条记录，已跳过重复项')
    render()
   }catch(e){notice('导入失败 · '+e.message)}
 }
 bindAll(content,'[data-replay]',b=>replay(log[b.dataset.replay]))
 bindAll(content,'[data-detail]',b=>{const o=log[b.dataset.detail];noteDialog('实验数据','<p>'+esc(o.name)+'</p><pre>'+esc(JSON.stringify(o,null,2))+'</pre>')})
 bindAll(content,'[data-single]',b=>jsonOut('记录-'+b.dataset.single,log[b.dataset.single]))
 bindAll(content,'[data-remove]',b=>{let idx=+b.dataset.remove;const [v]=log.splice(idx,1);saveLog();render()
  const el=document.createElement('button');el.id='undoR';el.className='btn';el.textContent='已移除 · 撤销';el.onclick=()=>{log.splice(idx,0,v);saveLog();render()};$('#lab').prepend(el);setTimeout(()=>el.remove(),7000)})
 $$('[data-note]').forEach(b=>b.oninput=()=>{log[b.dataset.note].notes=b.value;saveLog()})
 $('#printLog').onclick=()=>{
  const sheet=document.createElement('div');sheet.id='printable'
  sheet.innerHTML='<h1>LexiGraph　语义网络实验记录</h1><p>Princeton WordNet 3.0 · SimLex-999 (Hill, Reichart & Korhonen, 2015)</p>'+log.map(o=>{
    let details=''
    if(o.tab==='batch'&&o.params.view==='eval'&&o.data.metrics)details=table(['指标','Spearman ρ','Pearson r'],ranks.map(k=>[metric[k],fmt(o.data.metrics[k]?.rho,5),fmt(o.data.metrics[k]?.r,5)]))
    if(o.tab==='batch'&&o.params.view==='paired'&&Array.isArray(o.data.arms))details=table(['同样本 ρ',...ranks.map(k=>metric[k])],o.data.arms.map(a=>[esc(a?.name),...ranks.map(k=>fmt(a?.scores?.[k]?.rho,5))]))
    if(o.tab==='net'&&Array.isArray(o.data.comparison?.columns)&&Array.isArray(o.data.comparison?.rows))
     details=table(o.data.comparison.columns.map(x=>esc(String(x))),o.data.comparison.rows.filter(Array.isArray).map(row=>row.map(x=>esc(String(x)))))
   if(o.tab==='pair'&&Array.isArray(o.data.displayPath))details='<p>'+esc(o.data.displayPath.join(' → '))+'</p>'+table(ranks.map(k=>metric[k]),[ranks.map(k=>fmt(o.data[k],5))])
    return `<section><small>${recordLabel(o)} · ${esc(o.created)}</small><h2>${esc(o.name)}</h2><p>${esc(o.brief)}</p>${details}<p style="white-space:pre-wrap">${esc(o.notes)}</p></section>`
  }).join('')
  document.body.appendChild(sheet);window.print();sheet.remove()
 }
}

