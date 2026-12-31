
// Search measures are the same as for pairs. Scan in short chunks so the UI remains usable.
let nearK='15',nearKey='lin',nearPool='all',nearRows=null
function neighborPage(head){
 const u=pairA.id,pp=pos(u),can=['n','v'].includes(pp)
 nearRows=null
 $('#lab').innerHTML=head+
 `<div class="pairinputs nearInputs">${picker('A',pairA)}<div class="rrow">${selectOf('nearMetric',metric,nearKey)}${selectOf('nearK',{'5':'前 5 项','15':'前 15 项','50':'前 50 项','100':'前 100 项'},nearK)}${selectOf('nearPool',{all:'全部同词性词义',peers:'排除祖先与后代'},nearPool)}${icBtn()}</div></div>`+
 `<div class="examples">示例 ${['dog.n.01','bank.n.01','car.n.01','walk.v.01','snore.v.01'].map(s=>' <button data-anchor="'+s+'">'+s+'</button>').join('')}</div>`+
 '<div id="neighborOutput" aria-live="polite"></div>'
 handlePick($('.picker'),0)
 bindAll(content,'[data-anchor]',el=>{pairA=resolve(el.dataset.anchor);render()})
 for(const [id,fn] of [['nearMetric',v=>nearKey=v],['nearPool',v=>nearPool=v],['nearK',v=>nearK=v]])$('#'+id).onchange=e=>{fn(e.target.value);render()}
 bindTerms()
 const save=$('[data-snap]');save.disabled=true
 const host=$('#neighborOutput')
 if(!can){host.innerHTML=card('该词义缺少分类层级','<p>请选择一个名词或动词词义。形容词和副词的相近义、反义等关系可在图谱中查看。</p>');return}
 const k=nearKey,peers=nearPool==='peers',top=+nearK
 let next=0,n=0,valid=0,skipped=0,keep=[]
 host.innerHTML=card('正在检索 '+esc(sid(u)),'<div class="meter"><i style="width:0;background:#5260dd"></i></div><p class="smallp">逐项计算同词性词义。更改选择或离开本页即可中断。</p>')
 const bar=host.querySelector('i')
 const sort=(a,b)=>b[k]-a[k]||a.d-b.d||a.id-b.id
 function loop(){
  if(!host.isConnected)return
  const begin=performance.now()
  for(;next<S.length;next++){
    if(next%384===0&&performance.now()-begin>13)break
    if(next===u||S[next][1]!==pp)continue
    n++
    const m=Sim.pair(u,next)
    if(m.distance==null)continue
    valid++
    if(peers&&(m.via===u||m.via===next||Sim.ancestors(next).has(u)||Sim.ancestors(u).has(next))){skipped++;continue}
    keep.push({id:next,d:m.distance,via:sid(m.via),...Object.fromEntries(ranks.map(t=>[t,m[t]]))})
  }
  bar.style.width=percent(next/S.length)
  if(next<S.length){setTimeout(loop,0);return}
  keep.sort(sort)
  const result=keep.slice(0,top),last=result.at(-1),ties=last?keep.slice(top).filter(z=>z[k]===last[k]).length:0
  nearRows={candidates:n,valid,skipped,ties,rows:result.map(({id,...vals})=>({synset:sid(id),...vals}))}
  save.disabled=false
  const cells=result.map((row,i)=>[i+1,'<button class="term" data-match="'+row.id+'">'+esc(sid(row.id))+'</button>',esc(zh(row.id)[0]||'—'),'<b>'+fmt(row[k],5)+'</b>',row.d,gotoWord(sidOf(row.via),row.via),'<span class="nearGloss" title="'+esc(S[row.id][3])+'">'+esc(cap(S[row.id][3],79))+'</span>'])
  host.innerHTML=numberCards([['候选词义',num(n),posName[pp]+' · 排除自身'],['可计算',num(valid),'具有共同上位概念'],['参与排序',num(keep.length),'关系筛选排除 '+num(skipped)+' 个'],['末位并列未展示',num(ties),'同分按距离、内部编号排序']])+
  card(esc(sid(u))+' 的近邻 · '+metric[k],'<p class="smallp">点击候选词义查看完整路径，点击转折点回到图谱。同一概念的其他拼写归入同一节点。分数衡量层级关系，不一定可以在句子中互换。</p>'+(cells.length?table(['名次','候选词义','中文参考',metric[k],'距离','转折点','英文释义'],cells):'<p>当前条件没有候选项。试试其他词义或放宽筛选。</p>'),button('nearCSV','导出前 '+result.length+' 项','download'))
  $('#nearCSV').onclick=()=>csvOut('近邻-'+sid(u),[['query','candidate','metric','pool','IC','distance','via',...ranks],...nearRows.rows.map(z=>[sid(u),z.synset,k,nearPool,icMode,z.d,z.via,...ranks.map(t=>z[t])])])
  bindAll(host,'[data-match]',el=>{const id=+el.dataset.match;newPair(pairA,{id,w:word(id)})})
  bindAll(host,'[data-word]',el=>shortcut(+el.dataset.word))
 }
 setTimeout(loop,0)
}

