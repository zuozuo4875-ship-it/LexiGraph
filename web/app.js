import {api,$,all,esc,icon,title,metrics,table,ref,fmt,dl,toast,sample} from './shared.js'
import {wsd,diffusion} from './lab.js'
import {rooms} from './rooms.js'
import {study} from './study.js'
import {guide} from './guide.js'

const nav=[['home','工作台'],['guide','实验指引'],['study','对照实验'],['wsd','语境消歧'],['diffuse','语义扩散'],['class','盲评课堂'],['quest','寻路挑战']]
const workspace=$('#view')
$('#mainnav').innerHTML=nav.map(([k,t])=>`<a href="#${k}">${t}</a>`).join('')+'<a class="outside" href="/atlas" target="_blank">图谱实验室 '+icon('out')+'</a>'
const health=api('health')
health.then(h=>{const el=$('#health');el.innerHTML='<i></i>服务在线';el.title='WordNet '+h.wordnet+' / '+h.version}).catch(()=>$('#health').textContent='请检查服务')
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
 ['class','group','盲评课堂','独立给词对打分，再与全班和五种算法比较。','#fff0df','#b45921'],
 ['quest','flag','寻路挑战','在限定步数内找到目标词义，解锁 24 个关卡。','#f3eafe','#8643be']]
 root.innerHTML=`<div class="hero">
  <div class="intro"><div class="eyebrow"><span></span> WORDNET　/　语义网络科研实践</div>
  <h1>bank <span>是</span><b id="which"></b><span>？</span></h1>
  <div class="cases"><button data-case="0">语境一</button><button data-case="1">语境二</button></div>
  <p class="sentence" lang="en"></p>
  <div class="line"><button class="btn luminous" id="analyze">查看消歧依据 ${icon('arrow')}</button><a id="atlasGo" class="subtle" href="/atlas" target="_blank">打开词义图谱 ${icon('out')}</a></div>
  </div><div id="cosmos"></div>
 </div>
 <section class="researchStart panel">
  <div><small>研究起点　/　词义消歧</small><h2>有语境，选词义就更准吗？</h2>
  <p>先用 36 句检验假设，找出两种方法各自答对的句子，再换成自己的样本。</p></div>
  <div class="line"><a class="btn" href="#guide">六个实验指引</a><a class="btn primary" href="#study">开始对照实验 ${icon('arrow')}</a></div>
 </section>
 <div class="sectionTitle"><h2>实践模块</h2><a href="/atlas?page=paired" target="_blank" rel="noopener">同样本相似度对照 ${icon('out')}</a></div>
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
 root.innerHTML=title('API 调试台','直接向当前服务发出请求。课堂写入操作会改变真实数据。','<a class="btn" target="_blank" href="/openapi.json">OpenAPI 3.1 '+icon('out')+'</a>')+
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
 root.innerHTML=title('使用说明','每项实践都可以单独运行。打算给全班演示时，请先启动同一个服务。')+
 `<article class="panel block prose">
 <h2>从一次选义开始</h2><p>在工作台切换 bank 的两个语境。词义分支取自 WordNet，按钮下的例句来自教学例集。选择“查看消歧依据”，可以追查每个证据词出现在释义、例句还是邻接概念中。点击词义编号可以打开原图谱。</p>
 <h2>邀请同学参加盲评</h2><p>在可信局域网运行 python run.py --lan。教师在控制台获取创建密钥，创建任务后仅分享学生链接或邀请码。请使用昵称。师生应访问同一服务地址。保存各自的恢复凭证，切勿将教师凭证发给学生。学生提交后可在公布前的开放阶段改分。</p>
 <h2>第一次设计实验</h2><p>打开<a href="#guide">实验指引</a>选择课题，先预测结果，再操作和检查反例。<a href="#study">对照实验</a>可运行内置例句，也可导入自己的标注。改变一种条件，其他条件尽量保持一致。下载完整实验 JSON，在另一台电脑上导入并复算。CSV 只用于查看数据。</p>
 <h2>复核与导出</h2><p>从扩散页下载排名和迭代轨迹，从盲评课堂导出匿名昵称对应的逐题分数或汇总。图谱实验室中的双词比较、批量评测和全网概览直接在浏览器内运行。图谱实验记录与消歧对照实验使用不同格式，请在各自页面导入。正式分析应保留版本、样本、参数和排除规则。</p>
 <h2>词库与评分</h2><p>Princeton WordNet 3.0，Chinese Open WordNet（OMW 1.4）及少量补充中文标签。中文标签仅作辅助。SimLex-999 来自 Hill、Reichart 与 Korhonen (2015)，<a href="https://doi.org/10.1162/COLI_a_00237" target="_blank" rel="noopener">原论文 ↗</a>。36 句消歧例集仅用于演示和回归测试。</p>
 <h2>数据保留</h2><p>语境查询由当前服务器即时处理。课堂任务、昵称和评分保存在当前实例的 SQLite 数据库。网页保存本设备的课堂凭证和挑战进度。共享电脑上完成后请移除凭证。请勿提交真实姓名、密码或敏感文本。</p></article>`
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
  else if(k==='class')cleanup=await rooms(root,await health,key)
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

