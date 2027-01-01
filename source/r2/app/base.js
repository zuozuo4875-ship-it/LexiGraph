'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const paths={
 atlasCross:'<path d="M5 5h2c5 0 5 14 10 14h2m-4-4 4 4-4 4M5 19h2c5 0 5-14 10-14h2m-4-4 4 4-4 4"/>',
 search:'<circle cx="10.5" cy="10.5" r="7.4"/><path d="m16 16 5 5"/>',star:'<path d="m12 2.7 3.03 6.14 6.78.99-4.9 4.78 1.16 6.75-6.07-3.19-6.07 3.19 1.16-6.75-4.9-4.78 6.78-.99Z"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>', full:'<path d="M3 9V4h5M16 4h5v5M3 15v5h5m8 0h5v-5"/>',
 help:'<circle cx="12" cy="12" r="9.5"/><path d="M9.2 9a2.9 2.9 0 0 1 5.7.3c0 2.1-2.9 2-2.9 4M12 17h.02"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',back:'<path d="M19 12H5m6-6-6 6 6 6"/>',forward:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
 sliders:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.3"/><circle cx="15" cy="17" r="2.3"/>',
 down:'<path d="m6 9 6 6 6-6"/>',left:'<path d="m15 6-6 6 6 6"/>',right:'<path d="m9 6 6 6-6 6"/>',reset:'<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',fit:'<path d="M2 12h5m10 0h5M12 2v5m0 10v5"/><circle cx="12" cy="12" r="7.5"/>',
 pointer:'<path d="m4 3 6 17 2.4-6.5L19 11 4 3zM13 14l6 6"/>',focus:'<circle cx="12" cy="12" r="8.7"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r=".6"/>',
 dice:'<rect x="3" y="3" width="18" height="18" rx="4"/><path stroke-width="2.8" d="M8 8h.01m4 4h.01m4 4h.01m0-8h.01m-8 8h.01"/>',
 check:'<path d="m4 12 5 5L20 6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',expand:'<path d="M4 15v5h5m6-16h5v5M20 4l-6 6M4 20l6-6"/>',
 branch:'<path d="M5 6v9a3 3 0 0 0 3 3h8M5 12h5a3 3 0 0 0 3-3V6"/><circle cx="5" cy="4" r="2"/><circle cx="13" cy="4" r="2"/><circle cx="18" cy="18" r="2"/>',
 book:'<path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14"/>',
 image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.4"/><path d="m3 17 4-4 3 3 5-6 6 6"/>',
 file:'<path d="M14 2H5v20h14V7Zm0 0v6h5M9 13h6M9 17h6"/>',
 fold:'<path d="M20 14h-6v6M4 10h6V4M14 14l6 6M4 4l6 6"/>'
}
const svgIcon=n=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[n]+'</svg>', icon=n=>'<i>'+svgIcon(n)+'</i>'
$$('i[data-i]').forEach(e=>e.innerHTML=svgIcon(e.dataset.i))
for(let el of $$('button[title]'))el.setAttribute('aria-label',el.title)
const posName={n:'名词',v:'动词',a:'形容词',s:'形容词',r:'副词'}
const palette={
 syn:['同义词','#507cd6','#e2efff','#214e99'], up:['上位词','#ca8225','#fff0d7','#91550b'],
 down:['下位词','#159b82','#dcf6ed','#106856'],part:['组成部分','#8964d1','#efe7ff','#6740a2'],
 whole:['所属整体','#df729f','#fce4ef','#9d315e'],ant:['反义词','#e45e5d','#ffe4de','#a82f2d'],
 entail:['蕴含','#069fb7','#d7f5fa','#196374'],related:['相关词','#77849e','#edf0f6','#40526b'],
 similar:['相近义','#48a2cf','#e1f2fb','#1e6684'],derive:['派生词','#ce7882','#fde8ea','#9a4854'],
 domain:['领域','#a18e39','#f8f2d4','#76651a'],cause:['使役','#c6774e','#ffeadf','#893a13']
}
const relmap={'=':['related','属性'],'!':['ant','反义词'],'@':['up','上位词'],'@i':['up','实例所属类'],'~':['down','下位词'],'~i':['down','具体实例'],'%m':['part','包含成员'],'%s':['part','构成物质'],'%p':['part','组成部分'],'#m':['whole','所属集合'],'#s':['whole','构成的整体'],'#p':['whole','所属整体'],'+':['derive','派生词'],'*':['entail','蕴含'],'>':['cause','使役'],'&':['similar','相近义'],'<':['derive','分词来源'],'^':['related','另见'],'$':['related','动词组'],'\\':['related','相关词'],';c':['domain','所属主题'],';u':['domain','用法类别'],';r':['domain','所属地域'],'-c':['domain','主题词'],'-u':['domain','用法词'],'-r':['domain','地域词']}
const defaultFlags=()=>Object.keys(palette).filter(k=>!['domain','derive','related'].includes(k))
const sky=landscape(), reduce=matchMedia('(prefers-reduced-motion:reduce)').matches, mobile=()=>matchMedia('(max-width:780px)').matches
const map=$('#map'), graph=$('#graph'), world=$('#world'), info=$('#info'), result=$('#results'),popup=$('#popup'),query=$('#query'),modal=$('#modal')
let S,W,E,Z,cnIndex=new Map(),synIndex=new Map(),keys,cnKeys,loaded=false,persist=true,notes=0
function read(key){try{return JSON.parse(localStorage.getItem('lexi1.'+key))||[]}catch(e){persist=false;return []}}
function write(key,v){try{localStorage.setItem('lexi1.'+key,JSON.stringify(v))}catch(e){persist=false}}
let bookmarks=read('stars'),recents=read('recent'),bilingual=read('language')!=='en'
let lexZh={}
async function readDictionary(){
 const tag=$('#lexiconZh')
 if(!tag)throw Error('缺少中文词典，请重新下载完整的离线文件。')
 const raw=atob(tag.textContent.trim()),bytes=new Uint8Array(raw.length)
 tag.remove()
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
 return new Response(stream).json()
}
const meaningZh=id=>lexZh.definitions?.[id]||''
const sourceZh=id=>lexZh.sources?.[lexZh.origin?.[id]]||''
const exampleZh=(id,i)=>lexZh.examples?.[id]?.[i]||''
const exampleSourceZh=(id,i)=>lexZh.reviewed?.[id]?.includes(i)?'参考译文':'机译'
const ipaOf=word=>Object.hasOwn(lexZh.ipa||{},norm(word))?lexZh.ipa[norm(word)]:''
const zh=id=>Z[id]||[], gloss=id=>bilingual?(zh(id)[0]||''):''
const norm=t=>t.trim().replace(/[_\s]+/g,' ').replace(/[‘’]/g,"'").toLowerCase()
const label=(id,w='')=>S[id][2].find(k=>norm(k)===norm(w))||S[id][2][0]
function senses(w,id){const a=W[norm(w)]||[];return a.includes(id)?a:[id,...a]}
function titlecase(s){return s?s.charAt(0).toUpperCase()+s.slice(1):s}
function notice(s){const t=$('#toast');t.textContent=s;t.classList.add('visible');clearTimeout(notes);notes=setTimeout(()=>t.classList.remove('visible'),2500)}
function sw(k){return '<span class="swatch" style="--c:'+palette[k][1]+'"></span>'}
function ordered(k,id){return S[id][1]==='v'&&k==='down'?'方式动词':palette[k][0]}
const relcache=new Map()
function adjacent(id,w){
 const key=id+'_'+w
 if(relcache.has(key))return relcache.get(key)
 const row=S[id], edges=[],seen=new Set()
 row[2].forEach(item=>{if(norm(item)!==norm(w))edges.push({id,w:item,k:'syn',r:'同义词',p:'syn',a:w,b:item})})
 for(const [p,t,src,dst] of row[5]){
   const [k,r]=relmap[p]||['related','相关词']
   const a=src<0?'':row[2][src], b=dst<0?'':S[t][2][dst]
   if(src>=0&&norm(a)!==norm(w))continue
   const h=k+'|'+p+'|'+t+'|'+a+'|'+b
   if(seen.has(h))continue
   seen.add(h)
   edges.push({id:t,w:b||S[t][2][0],k,r:row[1]==='v'&&p==='~'?'方式动词':r,p,a,b})
 }
 if(relcache.size>500)relcache.clear()
 relcache.set(key,edges)
 return edges
}
function groups(id,w){
 let obj={}
 for(const e of adjacent(id,w))(obj[e.k]??=[]).push(e)
 return Object.keys(palette).filter(k=>obj[k]).map(k=>[k,obj[k]])
}
function ranked(id,w){
 const g=groups(id,w).filter(([k])=>flags.includes(k))
 for(const [k,a] of g){
   const score=e=>(e.a&&norm(e.a)!==norm(w)?35:0)+(e.w===w?9:0)+(zh(e.id).length?0:7)+Math.max(0,e.w.length-10)
   a.sort((x,y)=>score(x)-score(y))
 }
 let a=[]
 for(let j=0;;j++){let n=0;for(const [,ls] of g)if(ls[j]){a.push(ls[j]);n++}if(!n)break}
 return a
}
function lowerBound(a,v){let lo=0,hi=a.length;while(lo<hi){let m=(lo+hi)>>1;if(a[m]<v)lo=m+1;else hi=m}return lo}
function prefix(a,q){const r=[];for(let i=lowerBound(a,q);i<a.length&&a[i].startsWith(q)&&r.length<500;i++)r.push(a[i]);return r.sort((a,b)=>a.length-b.length)}
function inflect(q){
 const found=new Set((E[q]||[]).filter(x=>W[x]))
 for(const [a,b] of [['s',''],['ies','y'],['es',''],['ves','f'],['ing',''],['ing','e'],['ed',''],['ed','e'],['er',''],['est',''],['er','e'],['est','e']]){
   if(q.endsWith(a)&&q.length>a.length+1){
     let v=q.slice(0,-a.length)+b;if(W[v])found.add(v)
     if(b===''&&/(.)\1$/.test(v)&&W[v.slice(0,-1)])found.add(v.slice(0,-1))
   }
 }
 return Array.from(found)
}
function bindAll(base,sel,fn){base.querySelectorAll(sel).forEach((e,i)=>e.onclick=ev=>fn(e,i,ev))}
function bootIndex(data){
 lexZh=data.dict||{}
 if(lexZh.z&&lexZh.z.length!==data.s.length)throw Error('中文词典与英文词库版本不一致')
 S=data.s;W=Object.assign(Object.create(null),data.w);E=Object.assign(Object.create(null),data.ex);Z=lexZh.z||data.z
 S.forEach((a,i)=>synIndex.set(a[0],i))
 Z.forEach((ls,i)=>ls?.forEach(x=>{const key=norm(x);if(!cnIndex.has(key))cnIndex.set(key,[]);cnIndex.get(key).push(i)}))
 for(const [key,ids] of Object.entries(lexZh.preferred||{}))cnIndex.set(key,ids)
 keys=Object.keys(W).sort();cnKeys=[...cnIndex.keys()].sort()
 for(const list of [recents,bookmarks])for(let i=list.length-1;i>=0;i--){if(!S[list[i]?.id]||!S[list[i].id][2].includes(list[i].w))list.splice(i,1)}
}
