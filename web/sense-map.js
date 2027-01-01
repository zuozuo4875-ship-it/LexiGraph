import {$,url,icon} from './shared.js'

// Direct WordNet pointers for the two illustrated senses. Only the six named
// examples are drawn. The complete list is checked against the dictionary.
const senses=['bank.n.01','depository_financial_institution.n.01']
const branches=[
 [0,'@','slope.n.01'],
 [0,'~','riverbank.n.01'],
 [0,'~','waterside.n.01'],
 [0,'+','bank.v.02'],
 [1,'@','financial_institution.n.01'],
 [1,'~','credit_union.n.01'],
 [1,'~','commercial_bank.n.01'],
 [1,'+','deposit.v.02'],
 [1,'~','state_bank.n.01'],
 [1,'~','lead_bank.n.01'],
 [1,'~','member_bank.n.01'],
 [1,'~','merchant_bank.n.01'],
 [1,'~','home_loan_bank.n.01'],
 [1,'~','acquirer.n.02'],
 [1,'~','agent_bank.n.02'],
 [1,'~','thrift_institution.n.01'],
 [1,'~','federal_reserve_bank.n.01'],
 [1,'#m','banking_industry.n.01'],
 [1,'+','bank.v.03'],
 [1,'+','bank.v.05']
]
const types={'@':'上位词','~':'下位词','+':'派生关系','#m':'所属集合'}
// A tiny, checked copy of the dictionary's first labels keeps the homepage
// fully bilingual before the user opts to load either data pack.
const translations=['斜坡','河岸','水边','筑堤围住','金融机构','信用合作社','商业银行','存款',
 '州立特许银行','银团代理行','会员银行','收单银行','住房贷款银行','收购方','代理银行','储蓄机构',
 '联邦储备银行','银行业','在银行开户','经营银行']
const chinese=Object.fromEntries(branches.map(([, ,id],i)=>[id,translations[i]]))

const labels=['河岸','银行']
const title=id=>id.split('.')[0].replaceAll('_',' ')
const box=(w,h,r)=>`<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="${r}"/>`
const at=([x,y])=>`translate(${x} ${y})`

function diagram(small){
 const center=small?[180,28]:[378,198]
 const hubs=small?[[91,99],[269,99]]:[[229,153],[523,243]]
 const w=small?360:800,h=small?295:410
 const curve=([x,y],[a,b])=>small
  ?`M${x} ${y} V60 Q${x} 66 ${x+(a-x)*.2} 66 H${a+(x-a)*.15} Q${a} 66 ${a} 79 V${b}`
  :`M${x} ${y} C${x*.46+a*.54} ${y} ${x*.54+a*.46} ${b} ${a} ${b}`
 const groups=hubs.map(([x,y],i)=>{
  let lines=`<path class="stem" d="${curve(center,[x,y])}"/>`,leaves=''
  const shown=branches.filter(([source,type])=>source===i&&(type==='@'||type==='~')).slice(0,3)
  shown.forEach(([,rel,id],j)=>{
   const end=small?[i?261:99,155+54*j]:[i?698:78,y+(j-1)*100]
   const width=small?145:[[129,129,132],[188,166,185]][i][j]
   const trunk=i?345:15
   const d=small?`M${x} ${y} H${trunk} V${end[1]-9} Q${trunk} ${end[1]} ${trunk+(i?-9:9)} ${end[1]} H${end[0]}`:curve([x,y],end)
   lines+=`<path d="${d}"/>`
   const hint=`${labels[i]} · ${types[rel]} → ${chinese[id]} · ${id}`
   leaves+=`<a class="neighbor" href="${url(id)}" target="_blank" rel="noopener" data-hint="${hint}" aria-label="${hint}">
    <g transform="${at(end)}">${box(width,small?46:68,small?10:15)}<text y="${small?-4:-5}">${title(id)}</text><text y="${small?13:19}" class="kind"><tspan class="previewZh">${chinese[id]}</tspan> · ${types[rel]}</text></g></a>`
  })
  return `<g class="branch side${i}"><g class="connectors">${lines}</g>
   <g transform="${at([x,y])}" data-case="${i}" tabindex="0" role="button" aria-label="切换到${labels[i]}语境">
    ${small?box(86,38,18):'<circle r="44"/>'}<text y="${small?5:7}">${labels[i]}</text></g>${leaves}</g>`
 }).join('')
 return `<svg viewBox="0 0 ${w} ${h}" class="senseDiagram${small?' compact':''}" text-anchor="middle" role="group" aria-label="bank 的两个词义及六个邻居">
  ${groups}<a class="nucleus" target="_blank" rel="noopener"><g transform="${at(center)}">
   ${small?box(100,43,21):'<circle r="55"/>'}<text y="${small?6:9}">bank</text></g></a></svg>`
}

function relations(){
 return labels.map((label,i)=>{
  const group=branches.filter(([side])=>side===i)
  return `<section class="side${i}"><h3>${label} <small>${group.length}</small></h3>`+
   group.map(([,rel,id])=>`<a href="${url(id)}" target="_blank" rel="noopener" data-source="${senses[i]}" data-pointer="${rel}" data-synset="${id}">
    <span><b>${chinese[id]}</b>${id}</span><small>${types[rel]}</small> ${icon('out')}</a>`).join('')+'</section>'
 }).join('')
}

const zoomIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/></svg>'

export function senseMap(host,select){
 host.innerHTML=`<div class="drawing"></div>
 <div class="mapActions"><span class="edgeHint" aria-hidden="true"></span>
  <button id="showRelations" aria-haspopup="dialog">全部 ${branches.length} 条关系 ${icon('arrow')}</button>
  <button id="zoomMap" title="放大预览" aria-label="放大预览">${zoomIcon}</button>
 </div>`
 host.insertAdjacentHTML('afterend',`<dialog class="wideMap" aria-label="词义图谱预览"></dialog>
  <dialog id="neighbors" aria-labelledby="neighborsTitle">
   <div class="line spread"><h2 id="neighborsTitle">bank 的两组词义关系</h2><button aria-label="关闭关系列表">×</button></div>
   <div class="relationList">${relations()}</div></dialog>`)
 const scope=host.parentElement,preview=$('.wideMap',scope),list=$('#neighbors',scope)
 const hint=$('.edgeHint',host),zoom=$('#zoomMap',host),narrow=matchMedia('(max-width: 620px)')
 function render(){
  const drawing=$('.drawing',host)
  drawing.innerHTML=diagram(narrow.matches)
  for(const button of drawing.querySelectorAll('[data-case]')){
   button.onclick=()=>select(+button.dataset.case)
   button.onkeydown=e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();button.onclick()}
   }
  }
  for(const node of drawing.querySelectorAll('[data-hint]')){
   node.onfocus=node.onpointerenter=()=>{hint.textContent=node.dataset.hint}
   node.onblur=node.onpointerleave=()=>{hint.textContent=''}
  }
  select(Number($('.senses [aria-pressed="true"]',scope)?.dataset.case||0))
 }
 render()
 narrow.addEventListener('change',render)
 $('#showRelations',host).onclick=()=>list.showModal()
 $('button',list).onclick=()=>list.close()
 zoom.onclick=()=>{
  if(preview.open){preview.close();return}
  preview.append(host);preview.showModal()
  zoom.setAttribute('aria-label',zoom.title='关闭预览')
  zoom.textContent='×';zoom.focus()
 }
 preview.onclose=()=>{
  preview.before(host)
  zoom.setAttribute('aria-label',zoom.title='放大预览')
  zoom.innerHTML=zoomIcon;zoom.focus({preventScroll:true})
 }
 return ()=>narrow.removeEventListener('change',render)
}
