
let source='simlex',userRows=[],scope='all',policy='first',method='lin',batch=null,pageNo=0,sortBy='rank',view='eval',needle='',ci=null
let customText='dog, cat, wolf, animal, apple, pear, car, bicycle',multi=[],mat=null
function pear(a,b){
 if(a.length<2||a.length!==b.length||a.every(x=>x===a[0])||b.every(y=>y===b[0]))return null
 let avg=x=>x.reduce((s,v)=>s+v,0)/x.length,ua=avg(a),ub=avg(b),u=0,v=0,w=0
 for(let i=0;i<a.length;i++){let x=a[i]-ua,y=b[i]-ub;u+=x*y;v+=x*x;w+=y*y}
 return v*w?Math.max(-1,Math.min(1,u/Math.sqrt(v*w))):null
}
function rank(v){
 const idx=v.map((_,i)=>i).sort((a,b)=>v[a]-v[b]),out=new Array(v.length)
 for(let i=0;i<v.length;){let j=i+1;while(j<v.length&&v[idx[i]]===v[idx[j]])j++;for(let k=i;k<j;k++)out[idx[k]]=(i+j+1)/2;i=j}
 return out
}
function evaluateInput([x,y,p,gold],idx){
 const a=resolve(x,p),b=resolve(y,p)
 const r={idx:idx+1,x,y,p,gold,a:a?.id??null,b:b?.id??null}
 if(!a||!b)return {...r,reason:'未命中词条或词性'}
 if(p==='a'||p==='r')return {...r,reason:'该词性无上下位层级'}
 let sim=Sim.pair(r.a,r.b)
 if(policy==='max'&&['n','v'].includes(pos(r.a))&&pos(r.a)===pos(r.b)){
  const ids=(w,t)=>sidOf(w)!=null||!W[norm(w)]?[t]:W[norm(w)].filter(i=>pos(i)===pos(t))
  const aa=ids(x,r.a),bb=ids(y,r.b)
  for(let i of aa)for(let j of bb){
   const s=Sim.pair(i,j)
   if(s.lin!=null&&(sim.lin==null||s.lin>sim.lin)){r.a=i;r.b=j;sim=s}
  }
 }
 if(sim.reason)return {...r,reason:sim.reason}
 for(const k of ranks)r[k]=sim[k]
 return {...r,d:sim.distance,anc:sid(sim.lcs),reason:''}
}
const rawInputs=()=>source==='simlex'?extra.gold:userRows
function analyze(){
 const rows=rawInputs().map((row,i)=>[row,i]).filter(([r])=>scope==='all'||r[2]===scope).map(([r,i])=>evaluateInput(r,i))
 const valid=rows.filter(x=>!x.reason),rated=valid.filter(x=>Number.isFinite(x.gold))
 const g=rated.map(x=>x.gold),rg=rank(g),summary={},skip={}
 for(const k of ranks){
  const m=rated.map(x=>x[k]),rm=rank(m)
  summary[k]={rho:pear(rg,rm),r:pear(g,m),n:m.length}
  if(k===method)rated.forEach((x,j)=>{x.rgap=rm[j]-rg[j]})
 }
 for(let r of rows)if(r.reason)skip[r.reason]=(skip[r.reason]||0)+1
 return {rows,valid,rated,skip,summary}
}
const batchKey=()=>[source,policy,icMode,scope,method].join('|')
function bootCI(){
 const local=batch,met=method,data=local.rated,arr=[]
 let seed=42,t=0
 const next=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
 $('#ciGo').disabled=true
 function part(){
  if(!$('#ciGo')||batch!==local||view!=='eval'||method!==met||tab!=='batch')return
  for(let r=0;r<20&&t<500;r++,t++){
   const x=[],y=[]
   for(let j=0;j<data.length;j++){let k=data[Math.floor(next()*data.length)];x.push(k.gold);y.push(k[met])}
   const rho=pear(rank(x),rank(y));if(rho!=null)arr.push(rho)
  }
  if(t<500){$('#ciGo').textContent='重采样 '+t+'/500';setTimeout(part,0);return}
  arr.sort((a,b)=>a-b)
  ci={met,seed:42,rounds:500,valid:arr.length,lo:arr[Math.floor(.025*(arr.length-1))]??null,hi:arr[Math.ceil(.975*(arr.length-1))]??null,key:batchKey()}
  drawCI()
 }
 part()
}
function drawCI(){
 const ok=ci?.key===batchKey()
 $('#ciBox').innerHTML=ok?`<p>Spearman ρ 的 95% 区间　<b>${fmt(ci.lo)} 至 ${fmt(ci.hi)}</b> · 有效 ${ci.valid} / 500</p><small>按词对有放回抽样并重新计算秩，种子 42。重复用词可能造成样本相关，区间仅供描述。</small>`:button('ciGo','估计 ρ 的 95% 区间','play')
 if(!ok){$('#ciGo').onclick=bootCI;$('#ciGo').disabled=batch.rated.length<4||batch.summary[method].rho==null}
}
function scatter(){
 let rows=batch.rated
 if(!rows.length)return '<div class="empty">没有同时具备参考评分与算法结果的词对。可导入带 score 列的数据。</div>'
 const scores=rows.map(e=>e[method]),golds=rows.map(e=>e.gold),lo=Math.min(...golds,0),hi=Math.max(...golds,source==='simlex'?10:1),mx=Math.max(...scores,1)
 let svg=`<svg viewBox="0 0 640 295" width="100%" class="scatter" xmlns="http://www.w3.org/2000/svg"><g fill="#647792" font-family="Arial,Microsoft YaHei,sans-serif" font-size="12">`
 for(let t=0;t<=5;t++){
  let x=57+t*111,y=249-t*43
  svg+=`<path d="M57 ${y}H612 M${x} 34V249" stroke="#e7ebf3"/><text text-anchor="end" x="50" y="${y+4}">${fmt(mx*t/5,2)}</text><text text-anchor="middle" x="${x}" y="268">${+fmt(lo+(hi-lo)*t/5,1)}</text>`
 }
 svg+=`<text x="12" y="18">${metric[method]}</text><text x="335" y="290" text-anchor="middle">参考评分</text></g>`
 for(let r of rows)svg+=`<circle data-row="${r.idx}" cx="${57+555*(r.gold-lo)/(hi-lo)}" cy="${249-215*r[method]/mx}" r="4.2" fill="${r.p==='v'?'#079783':'#4958cd'}" fill-opacity=".51"><title>${esc(r.x+' · '+r.y)}　${r.gold} / ${fmt(r[method],4)}</title></circle>`
 return svg+'</svg>'
}
function drawRows(){
 let rows=batch.rows.filter(r=>!needle||(r.x+' '+r.y+' '+sid(r.a)+' '+sid(r.b)).toLowerCase().includes(needle.toLowerCase()))
 if(sortBy==='bad')rows=rows.filter(r=>r.reason)
 if(sortBy==='good')rows=rows.filter(r=>!r.reason)
 if(sortBy==='rank')rows.sort((a,b)=>(b.rgap==null?-1:Math.abs(b.rgap))-(a.rgap==null?-1:Math.abs(a.rgap)))
 if(sortBy==='score')rows.sort((a,b)=>(b[method]??-1)-(a[method]??-1))
 const total=Math.ceil(rows.length/15)||1
 pageNo=Math.max(0,Math.min(total-1,pageNo))
 $('#rows').innerHTML=table(['原序','词对 · 点选查看','词性','参考',...ranks.map(k=>metric[k]),'秩差','状态'],rows.slice(pageNo*15,pageNo*15+15).map(r=>[
   r.idx,`<button class="term" data-row="${r.idx}">${esc(cap(r.x,25))} · ${esc(cap(r.y,25))}</button>`,posName[r.p]||'自动',fmt(r.gold,2),...ranks.map(k=>fmt(r[k])),fmt(r.rgap,1),'<span title="'+esc(r.reason)+'">'+esc(cap(r.reason||'有效',20))+'</span>'
 ]))+
 `<div class="rrow spaceR"><small>共 ${rows.length} 行 · 秩差为 ${metric[method]} 的预测秩减参考秩</small><div class="rrow">${button('pgBack','','left')} ${pageNo+1} / ${total} ${button('pgMore','','right')}</div></div>`
 $('#pgBack').disabled=pageNo===0;$('#pgMore').disabled=pageNo>=total-1
 $('#pgBack').onclick=()=>{pageNo--;drawRows()};$('#pgMore').onclick=()=>{pageNo++;drawRows()}
}


function batchReport(){
 let x=batch,collection=x.rows.length
 const sets=['n','v','a','r',''].map(k=>[k,x.rows.filter(e=>e.p===k)]).filter(v=>v[1].length)
 const scores=table(['算法','Spearman ρ','Pearson r'],ranks.map((k,i)=>[
  `<button class="term" data-m="${k}"><i class="swatch" style="--c:${tone[i]}"></i> ${metric[k]}</button>`,
  '<b>'+fmt(x.summary[k].rho,4)+'</b>',fmt(x.summary[k].r,4)]))
 const lc=Object.entries(x.skip).map(([k,v])=>esc(k)+' × '+v).join('　')
 return numberCards([['输入词对',num(collection),source==='simlex'?'SimLex-999 · 人工评分':'自定义数据'],['可计算',num(x.valid.length),'覆盖率 '+(collection?percent(x.valid.length/collection):'—')],['参与相关性计算',num(x.rated.length),'同时具备参考评分'],['未纳入',num(collection-x.rated.length),'无路径、词性或参考分缺失']])+
  `<div class="twoR wideR">${card('与参考评分的一致性',scores+'<div id="ciBox"></div><p class="smallp">并列值取平均秩。点击算法名切换散点图与秩差。常量序列或不足两对不计算相关性。</p>')}
  ${card('预测与参考评分',scatter()+'<div class="rrow"><small>蓝色为名词或未指定词性，绿色为动词。点击散点可检查该词对。</small></div>',selectOf('scatterMetric',metric,method))}</div>
  ${card('样本覆盖',`<div class="coverbars">${sets.map(([k,ls])=>{
    let n=ls.filter(e=>!e.reason).length
    return `<div><span>${posName[k]||'自动词性'}　${n} / ${ls.length}</span><div class="meter"><i style="background:#138777;width:${100*n/ls.length}%"></i></div></div>`
  }).join('')}</div><p class="smallp">${lc||'本组所有词对均有可用层级。'} 相关性仅描述有评分且可计算的子集，不能外推至被排除的样本。</p>`)}
  ${card('逐对核查','<div id="rows"></div>',`<div class="rrow"><input placeholder="过滤单词或词义编号" id="needle" value="${esc(needle)}" class="popinput">${selectOf('order',{rank:'秩差绝对值降序',score:'预测值降序',orig:'输入顺序',bad:'仅未计算',good:'仅有效结果'},sortBy)}</div>`)}
  <p class="smallp">SimLex-999 · Hill, Reichart &amp; Korhonen (2015)，0–10 分人工相似度。指定词性首义仅作基线。最高 Lin 策略在同词性候选中统一选取 Lin 最大的组合后，再计算五个指标，可能偏向多义词。</p>`
}
function parsePairs(src){
 if(src.length>1500000)throw Error('文本超过 1.5 MB')
 let output=[],bad=[]
 for(const [n,line0] of src.replace(/^\uFEFF/,'').trim().split(/\r?\n/).entries()){
  const line=line0.trim();if(!line)continue
  let fields=[],quoted=false,t='',sep=line.includes('\t')?'\t':','
  for(let i=0;i<line.length;i++){
   let c=line[i]
   if(c==='"'){if(quoted&&line[i+1]==='"'){t+='"';i++}else quoted=!quoted}
   else if(c===sep&&!quoted){fields.push(t.trim());t=''}else t+=c
  }
  fields.push(t.trim())
  if(!n&&/^word1$|^word_a$|^词一$/i.test(fields[0]))continue
  if(fields.length===3&&Number.isFinite(+fields[2])&&fields[2])fields.splice(2,0,'')
  let [a,b,p='',g='']=fields;p=p.toLowerCase();if(p==='s')p='a'
  if(quoted||fields.length<2||fields.length>4||!a||!b||a.length>120||b.length>120||!['','n','a','v','r'].includes(p)||g!==''&&(!Number.isFinite(+g)||Math.abs(+g)>1e8)){bad.push(n+1);continue}
  output.push([a,b,p,g===''?null:+g])
 }
 if(bad.length)throw Error('请检查第 '+bad.slice(0,8).join('、')+' 行的列数、词性或数字格式。')
 if(!output.length||output.length>5000)throw Error('每批需包含 1 至 5,000 个词对。')
 return output
}
function importPairs(){
 noteDialog('导入词对',`<p>每行按「词一，词二，词性，参考分」排列。用英文逗号或制表符分隔。后两列可省略，词性为 n / v / a / r。支持词义编号。每批最多 5,000 对。</p>
 <div class="rrow"><input type="file" id="pairFile" accept=".csv,.tsv,.txt">${button('downloadTemplate','下载模板')}</div>
 <textarea id="pairText" rows="8" spellcheck="false" style="width:100%;margin-top:12px;padding:10px;border-radius:8px;border:1px solid #ccd4e8">word1,word2,pos,score
dog,cat,n,
car,automobile,n,
bank.n.01,river.n.01,n,
wet,dry,a,</textarea><p id="importWarning" style="color:#b84b32"></p>${button('importOK','开始评测','play','btn solid')}`)
 $('#pairFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;if(f.size>1500000){$('#importWarning').textContent='文件不能超过 1.5 MB';return}$('#pairText').value=await f.text()}
 $('#downloadTemplate').onclick=()=>saveFile('template.csv','word1,word2,pos,score\r\ndog,cat,n,\r\ncar,automobile,n,','text/csv')
 $('#importOK').onclick=()=>{try{userRows=parsePairs($('#pairText').value);source='user';ci=null;scope='all';pageNo=0;needle='';modal.close();render()}catch(e){$('#importWarning').textContent=e.message}}
}
function matrixPageView(){
 return `<div class="card"><div class="ch"><h2>自定义词集</h2>${selectOf('matrixMetric',metric,method)}</div>
 <p>以英文逗号、中文逗号或换行分隔 2–32 个词条。默认匹配第一义，可输入 dog.n.01 这样的编号锁定词义。</p>
 <div class="rrow"><textarea id="multiText" rows="2" maxlength="5000">${esc(customText)}</textarea>${button('matrixRun','生成矩阵','play','btn solid')}</div><p id="matErr"></p></div><div id="heatOutput"></div>`
}
function matrixRun(){
 const input=$('#multiText').value,arr=input.split(/[，,\n]+/).map(t=>t.trim()).filter(Boolean)
 $('#heatOutput').innerHTML='';mat=null;document.querySelector('[data-snap]').disabled=true
 if(arr.length<2||arr.length>32){$('#matErr').textContent='请输入 2–32 个词条。';return}
 let next=arr.map(w=>resolve(w))
 if(next.includes(null)){$('#matErr').textContent='未找到 '+arr.filter((s,i)=>next[i]===null).join('、');return}
 document.querySelector('[data-snap]').disabled=false;customText=input;multi=next;$('#matErr').textContent=''
 mat=multi.map(a=>multi.map(b=>Sim.pair(a.id,b.id)))
 const lab=multi.map(v=>sid(v.id))
 $('#heatOutput').innerHTML=card('相似度矩阵 · '+metric[method],`<div class="heatwrap"><table class="heat"><thead><tr><th>词义</th>${multi.map((v,i)=>`<th title="${esc(lab[i])}">${i+1} · ${esc(cap(v.w,14))}</th>`).join('')}</tr></thead><tbody>${multi.map((v,i)=>`<tr><th>${i+1} · ${esc(lab[i])}</th>${mat[i].map((s,j)=>heatCell(s,method,v.id,`data-u="${i}" data-v="${j}"`,lab[i]+' × '+lab[j])).join('')}</tr>`).join('')}</tbody></table></div><p class="smallp">单元格显示原始值。点击任意单元格查看连接路径及公式。灰色空值不计为零分。</p>`,button('matCsv','导出矩阵','download'))
 bindAll(content,'[data-u]',b=>newPair(multi[b.dataset.u],multi[b.dataset.v]))
 $('#matCsv').onclick=()=>csvOut('矩阵-'+method,[[method,...lab],...mat.map((row,i)=>[lab[i],...row.map(o=>o[method])])])
}
function batchPage(){
 const controls=toggles('bview',{eval:'词对评测',paired:'同样本对照',matrix:'相似度矩阵'},view)
 const head=heading('批量评测','用人工评分验证算法排序，或把自己的词集生成相似度矩阵。',controls+methodBtn()+snapBtn())
 if(view==='paired'){pairedPage(head)}else if(view==='matrix'){
   $('#lab').innerHTML=head+'<div class="rrow" style="margin-bottom:14px">'+icBtn()+'</div>'+matrixPageView()
   $('#matrixRun').onclick=matrixRun;$('#matrixMetric').onchange=e=>{method=e.target.value;matrixRun()};matrixRun()
 }else{
   batch=analyze()
   $('#lab').innerHTML=head+`<div class="filterrow rrow">${selectOf('dataset',userRows.length?{simlex:'SimLex-999',user:'自定义数据'}:{simlex:'SimLex-999'},source)}${selectOf('scope',{all:'全部词性',n:'名词',v:'动词',a:'形容词',r:'副词'},scope)}${selectOf('policy',{first:'指定词性首义',max:'最高 Lin 义对'},policy)}${icBtn()}<div class="grow"></div>${button('csvIn','导入词对','upload')}${button('csvResults','导出结果','download')}</div>`+batchReport()
   for(let [id,fn] of [['dataset',v=>source=v],['scope',v=>scope=v],['policy',v=>policy=v],['scatterMetric',v=>method=v]]){
     $('#'+id).onchange=e=>{fn(e.target.value);needle='';pageNo=0;render()}
   }
   bindAll(content,'[data-m]',b=>{method=b.dataset.m;pageNo=0;render()})
   $('#csvIn').onclick=importPairs;$('#csvResults').onclick=batchCSV
   $('#order').onchange=e=>{sortBy=e.target.value;pageNo=0;drawRows()}
   $('#needle').oninput=e=>{needle=e.target.value;pageNo=0;drawRows()}
   $('#lab').onclick=e=>{const b=e.target.closest('[data-row]');if(!b)return;const r=batch.rows.find(x=>x.idx===+b.dataset.row);if(r.a===null||r.b===null){notice(r.reason);return}newPair({id:r.a,w:label(r.a,r.x)},{id:r.b,w:label(r.b,r.y)},r.reason?'full':'tax')}
   drawRows();drawCI()
 }
 onseg('bview',k=>{view=k;render()});bindTerms()
}
function batchCSV(){
 csvOut('评测-'+source, [['row','word1','word2','pos','gold','A','B',...ranks,'distance','LCS','reason','policy','IC','source','rank_delta_'+method],...batch.rows.map(r=>[r.idx,r.x,r.y,r.p,r.gold,sid(r.a),sid(r.b),...ranks.map(k=>r[k]),r.d,r.anc,r.reason,policy,icMode,source,r.rgap])])
}

