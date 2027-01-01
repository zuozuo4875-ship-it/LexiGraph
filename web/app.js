import {isPages,api,$,all,esc,icon,title,dl,toast} from './shared.js'
import {home,setupSearch} from './home.js'
import {wsd,diffusion} from './lab.js'

const nav=[['home','工作台'],['cross','跨库验证'],['study','对照实验'],['wsd','语境消歧'],['diffuse','语义扩散'],['notebook','实验记录'],['guide','实验指引']]
const workspace=$('#view')
$('#mainnav').innerHTML=nav.map(([k,t])=>`<a href="#${k}">${t}</a>`).join('')+'<a class="outside" href="/atlas" target="_blank" rel="noopener">图谱实验室 '+icon('out')+'</a>'
// Warm a single worker after intent, never on a passive visit or metered connection.
function prepareLexicon(){
 const net=navigator.connection
 if(!isPages||net?.saveData||['slow-2g','2g','3g'].includes(net?.effectiveType)||
    ['cellular','bluetooth'].includes(net?.type)||document.hidden)return
 import('./client.js').then(m=>m.warm()).catch(()=>{})
}
if(isPages){
 document.addEventListener('input',e=>{
  if(e.target.matches?.('#wsdForm input,#wsdForm textarea,#queryLex'))prepareLexicon()
 })
}
const health=api('health')
health.then(h=>{const el=$('#health');el.innerHTML='<i></i>'+(isPages?'浏览器计算':'服务在线');el.title='WordNet '+h.wordnet+' / '+h.version}).catch(()=>$('#health').textContent=isPages?'请刷新重试':'请检查服务')
setupSearch()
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
 <h2>版本与许可</h2><p>LexiGraph 3.6.0 · 原创代码采用 <a href="https://github.com/zuozuo4875-ship-it/LexiGraph/blob/main/LICENSE">MIT</a>。<a href="https://github.com/zuozuo4875-ship-it/LexiGraph/blob/main/THIRD_PARTY_NOTICES.md">第三方数据和依赖各自保留原许可</a>。公网版首页两条 bank 原句的证据在构建时按原参数计算并随页面提供。改写后在本机重新计算。</p>
 <h2>数据与适用范围</h2><p>Princeton WordNet 3.0，中文词典整合 Chinese Open Wordnet、ECDICT、项目编写的词条与 OPUS-MT 机器译文。机译与自动匹配的译名可能有误，请以英文释义和编号为准。<a href="https://github.com/zuozuo4875-ship-it/LexiGraph/blob/main/docs/dictionary.md">词典与来源 ↗</a>。相似度采用 <a href="https://doi.org/10.1162/COLI_a_00237" target="_blank" rel="noopener">SimLex-999 ↗</a>。36 句自编样例据词典释义设计，仅用于核对算法行为。</p>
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
  else if(k==='cross'){const {cross}=await import('./cross.js');if(root.isConnected)await cross(root,key)}
  else if(k==='notebook'){const {notebook}=await import('./notebook.js');if(root.isConnected)cleanup=notebook(root)}
  else if(k==='guide'){const {guide}=await import('./guide.js');if(root.isConnected)guide(root,key,await health)}
  else if(k==='study'){const {study}=await import('./study.js');if(root.isConnected)await study(root,key)}
  else if(k==='wsd')await wsd(root,key)
  else if(k==='diffuse')await diffusion(root,key)
  else if(k==='api')await apiTest(root)
  else if(k==='about')about(root)
  else {
   const data=await health
   if(root.isConnected)cleanup=home(root,data)
  }
 }catch(e){
  root.innerHTML='<section class="panel block"><h2>暂时无法打开</h2><p>'+esc(e.message)+'</p><a class="btn" href="#home">回到工作台</a></section>'
 }
}
window.onhashchange=route
window.addEventListener('unhandledrejection',e=>toast(e.reason?.message||'请稍后重试'))
route()

