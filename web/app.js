import {isPages,api,$,all,esc,icon,title,metrics,table,ref,fmt,dl,toast,sample} from './shared.js'
import {wsd,diffusion} from './lab.js'
import {cross} from './cross.js'
import {study} from './study.js'
import {guide} from './guide.js'
import {notebook} from './notebook.js'

const nav=[['home','工作台'],['cross','跨库验证'],['study','对照实验'],['wsd','语境消歧'],['diffuse','语义扩散'],['notebook','实验记录'],['guide','实验指引']]
const workspace=$('#view')
$('#mainnav').innerHTML=nav.map(([k,t])=>`<a href="#${k}">${t}</a>`).join('')+'<a class="outside" href="/atlas" target="_blank">图谱实验室 '+icon('out')+'</a>'
const health=api('health')
health.then(h=>{const el=$('#health');el.innerHTML='<i></i>'+(isPages?'浏览器计算':'服务在线');el.title='WordNet '+h.wordnet+' / '+h.version}).catch(()=>$('#health').textContent=isPages?'请刷新重试':'请检查服务')
function orbits(side){
 const both=[['slope','上位词',103,59],['riverbank','下位词',68,200],['waterside','下位词',147,316],
 ['financial institution','上位词',502,61],['credit union','下位词',553,204],['commercial bank','下位词',491,320]]
 const active=side===0?'#7af3d1':'#c1b6ff'
 let seed=71
 const rand=()=>((seed=seed*16807%2147483647)/2147483647)
 const stars=Array.from({length:155},(_,i)=>`<circle cx="${rand()*646}" cy="${rand()*395}" r="${rand()*1.5}" opacity="${rand()*.45+.1}" fill="#c5d9ff"/>`).join('')
 const nodes=[[210,163],[422,208]]
 const edges=both.map(([t,d,x,y],i)=>{
   let j=i<3?0:1,[a,b]=nodes[j],c=j?'#b7a6ff':'#68dfcb'
   return `<g opacity="${j===side?1:.55}"><path d="M${a} ${b} Q${a*.28+x*.72} ${b*.73+y*.27} ${x} ${y}" stroke="${c}" stroke-width="1.3" fill="none" opacity=".55" stroke-dasharray="4 4"/>
   <circle cx="${x}" cy="${y}" r="11" fill="${c}" opacity=".16"/><circle cx="${x}" cy="${y}" r="5" fill="${c}"/>
   <text x="${x}" y="${y+26}" fill="#eff7ff" font-size="15">${t}</text><text x="${x}" y="${y+44}" fill="#a5b8de" font-size="12">${d}</text></g>`
 }).join('')
 return `<svg class="sky" viewBox="0 0 646 398" text-anchor="middle" role="group" aria-label="bank 的两条词义分支"><defs><radialGradient id="orb"><stop stop-color="#d8e7ff"/><stop offset="1" stop-color="#99b1ff"/></radialGradient></defs>${stars}
 <g fill="none" stroke="#b3c4ff" opacity=".135" stroke-width=".9" transform="rotate(-23 320 184)"><ellipse cx="320" cy="184" rx="277" ry="132"/><ellipse cx="320" cy="184" rx="319" ry="180"/><ellipse cx="320" cy="184" rx="199" ry="95"/></g>
 ${edges}
 ${nodes.map(([x,y],j)=>{let c=j?'#b2a4ff':'#6fe1c6';return `<g class="orbnode" data-case="${j}" role="button" tabindex="0" aria-label="${j?'银行':'河岸'}" opacity="${side===j?1:.68}"><path d="M${x} ${y}L315 183" stroke="${c}" stroke-width="${j===side?2:1}"/><g transform="translate(${x} ${y})"><circle r="48" fill="${c}" fill-opacity=".1" stroke="${c}" stroke-opacity=".22"/>${side===j?' <circle class="pulse" r="40" fill="none" stroke="'+active+'"/>':''}<circle r="36" fill="${c}"/><text y="6" fill="#131d39" font-size="17" font-weight="bold">${j?'银行':'河岸'}</text></g></g>`}).join('')}
 <circle cx="315" cy="183" r="57" fill="#94abff" opacity=".12"/><circle cx="315" cy="183" r="46" fill="url(#orb)"/>
 <text x="315" y="190" font-size="24" font-weight="bold" fill="#141e40">bank</text></svg>`
}
async function home(root){
 const h=await health
 const tools=[
 ['wsd','book','语境消歧','找出影响单词含义的线索，复核每一项得分。','#eaeaff','#5357c5'],
 ['diffuse','net','语义扩散','从一个词义出发，观察概率怎样沿语义关系传播。','#e0f4f0','#0f857c'],
 ['study/custom','code','自有语料','导入独立标注，比较最小语境改写前后的预测。','#fff0df','#b45921'],
 ['quest','flag','寻路挑战','在限定步数内找到目标词义，解锁 24 个关卡。','#f3eafe','#8643be']]
 root.innerHTML=`<section class="researchStart panel">
  <div><small>跨数据集验证　/　ALLamended</small><h2>Transformer 在哪些语境中能选对词义？</h2>
  <p>在四个独立标注集的 4,917 个实例上，对比 MiniLM 与六个基线，检验差异并追踪反例。</p></div>
  <div class="line"><a class="btn" href="#guide/transformer">研究方案</a><a class="btn primary" href="#cross">跨库验证 ${icon('arrow')}</a></div>
 </section>
 <div class="hero">
  <div class="intro"><div class="eyebrow"><span></span> WORDNET　/　词义与语义网络研究</div>
  <h1>bank <span>是</span><b id="which"></b><span>？</span></h1>
  <div class="cases"><button data-case="0">语境一</button><button data-case="1">语境二</button></div>
  <p class="sentence" lang="en"></p>
  <div class="line"><button class="btn luminous" id="analyze">查看消歧依据 ${icon('arrow')}</button><a id="atlasGo" class="subtle" href="/atlas" target="_blank">打开词义图谱 ${icon('out')}</a></div>
  </div><div id="cosmos"></div>
 </div>
 <div class="sectionTitle"><h2>自主探索</h2><a href="/atlas?page=paired" target="_blank" rel="noopener">同样本相似度对照 ${icon('out')}</a></div>
 <div class="toolsGrid">${tools.map(([k,ic,t,d,bg,c])=>`<a class="tool panel" style="--tone:${c};--tint:${bg}" href="#${k}"><div class="line spread"><span class="tileIcon">${icon(ic)}</span>${icon('arrow')}</div><h3>${t}</h3><p>${d}</p></a>`).join('')}</div>
 <div class="footdata"><b>Princeton WordNet 3.0</b><span>${h.senses.toLocaleString('en-US')} 个词义</span><span>${h.pointers.toLocaleString('en-US')} 条有向指针</span><a href="/atlas?page=batch" target="_blank">SimLex-999 评测 ${icon('out')}</a></div>`
 let side=0
 function update(i){
  side=i;$('#cosmos',root).innerHTML=orbits(i)
  $('#which',root).textContent=i?'银行':'河岸';$('#which',root).style.color=i?'#c0b5ff':'#71e3c6'
  $('.sentence',root).innerHTML=sample[i].text.replace('bank','<mark>bank</mark>')
  $('#atlasGo',root).href='/atlas?sense='+(i?'depository_financial_institution.n.01':'bank.n.01')
  all('[data-case]',root).forEach(el=>{
    el.setAttribute('aria-pressed',String(+el.dataset.case===i))
    el.onclick=()=>update(+el.dataset.case)
    if(el.tagName==='g')el.onkeydown=e=>{if(e.key==='Enter')el.onclick()}
  })
 }
 update(0);$('#analyze',root).onclick=()=>{location.hash='wsd/'+side}
}
async function apiTest(root){
 const catalog=await api('catalog')
 root.innerHTML=title('API 调试台',isPages?'本页在浏览器中试算，固定语料使用发布时的结果。调用 HTTP 接口需启动本地 Python 或 Docker 服务。':'在本机复核请求参数，查看或下载原始结果。','<a class="btn" target="_blank" href="/openapi.json">OpenAPI 3.1 '+icon('out')+'</a>')+
 `<div class="grid2"><div class="panel block"><label>接口<select id="op">${Object.entries(catalog).map(([k,[m]])=>`<option value="${k}">${m} /api/v1/${k}</option>`).join('')}</select></label><p class="muted" id="ophelp"></p><textarea id="json" class="mono" rows="10" spellcheck="false"></textarea><div class="line spaced"><button class="btn primary" id="send">发送请求 ${icon('arrow')}</button><button class="btn" id="reset">重置样例</button></div></div>
 <div class="panel block"><div class="line spread"><h2>响应内容</h2><button class="btn" id="copyRes" disabled>下载 JSON</button></div><pre class="response" id="response">选择接口后点击发送请求。</pre></div></div>`
 const op=$('#op',root),json=$('#json',root),res=$('#response',root)
 op.value='pair'
 op.onchange=()=>{let [m,help,temp]=catalog[op.value];$('#ophelp').textContent=help;json.value=m==='GET'?'':JSON.stringify(temp,null,2);json.disabled=m==='GET'}
 $('#reset').onclick=op.onchange;op.onchange()
 $('#send').onclick=async()=>{
  const name=op.value,save=$('#copyRes',root);save.disabled=true
  try{const value=await api(name,json.disabled?undefined:JSON.parse(json.value));res.textContent=JSON.stringify(value,null,2)
    save.disabled=false;save.onclick=()=>dl(name.replace('/','-')+'.json',value)
  }catch(e){res.textContent=e.message}
 }
}
function about(root){
 root.innerHTML=title('研究工作台','从语境、词义与网络结构切入，保存可复核的证据。')+
 `<article class="panel block prose">
 <h2>先定问题，再选样本</h2><p>用<a href="#guide">实验指引</a>记录假设、控制条件和反例。<a href="#cross">跨库验证</a>按来源分别比较七种消歧方法，在一组数据中发现的现象可以到另一组检查。按词元和按词性筛选会改变分母。</p>
 <h2>追查具体词义</h2><p>从工作台的 bank 切换两条语境，查看模型的得分依据。从词义编号进入图谱，检查证据来自释义、例句还是一跳邻居。用<a href="#study/custom">自有样本</a>做最小改写，保留每次输入和结果。</p>
 <h2>数据与适用范围</h2><p>Princeton WordNet 3.0，Chinese Open WordNet（OMW 1.4）及少量补充中文标签。中文标签仅辅助查阅。相似度采用 <a href="https://doi.org/10.1162/COLI_a_00237" target="_blank" rel="noopener">SimLex-999 ↗</a>。36 句自编样例据词典释义设计，仅用于核对算法行为。</p>
 <p>外部标注据 <a href="https://github.com/SapienzaNLP/wsd-hard-benchmark" target="_blank" rel="noopener">Maru 等（ACL 2022）的 ALLamended ↗</a> 转换，合并句内词形并映射词义键，保留原 ID 和多参考义。按 <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noopener">CC BY-NC 4.0 ↗</a> 限非商业用途，导出时请保留署名。</p>
 <p>第七组使用 <a href="https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2" target="_blank" rel="noopener">all-MiniLM-L6-v2 ↗</a> 的固定候选得分。模型只用于跨库对照。自有样本可通过本地脚本单独推理。</p>
 <h2>复核与数据保留</h2><p>在项目根目录运行 <code>python -B scripts/cross.py --verify cross-report.json</code> 复核跨库报告。双方法对照记录请在对应页面导入，图谱记录另用图谱实验室导入。网页在浏览器保留手动保存的实验摘要、笔记、指引、寻路进度和图谱记录。建议定期导出实验记录。${isPages?'本页在浏览器中处理自有语境。跨库报告在发布时由 Python 生成。<a href="./licenses/ALLamended.txt">语料许可</a> · <a href="./licenses/WordNet.txt">WordNet 许可</a> · <a href="./licenses/OMW.txt">中文词库许可</a>。':'自有语境由当前服务即时处理。'}下载的 JSON 和 CSV 可能包含原句，请自行保管。</p></article>`
}
let cleanup
async function route(){
 if(typeof cleanup==='function')cleanup()
 cleanup=null
 const [k='home',key='']=(location.hash.slice(1)||'home').split('/')
 all('.topbar a').forEach(a=>a.classList.toggle('active',a.getAttribute('href')==='#'+k))
 $('.topbar nav .active')?.scrollIntoView({block:'nearest',inline:'nearest'})
 const root=document.createElement('div');root.className='surface';workspace.replaceChildren(root)
 window.scrollTo(0,0)
 try{
  if(k==='quest'){const game=await import('./challenge.js');if(root.isConnected)cleanup=await game.mount(root,api)}
  else if(k==='cross')await cross(root,key)
  else if(k==='notebook')cleanup=notebook(root)
  else if(k==='guide')guide(root,key,await health)
  else if(k==='study')await study(root,key)
  else if(k==='wsd')await wsd(root,key)
  else if(k==='diffuse')await diffusion(root,key)
  else if(k==='api')await apiTest(root)
  else if(k==='about')about(root)
  else await home(root)
 }catch(e){
  root.innerHTML='<section class="panel block"><h2>暂时无法打开</h2><p>'+esc(e.message)+'</p><a class="btn" href="#home">回到工作台</a></section>'
 }
}
window.onhashchange=route
window.addEventListener('unhandledrejection',e=>toast(e.reason?.message||'请稍后重试'))
route()

