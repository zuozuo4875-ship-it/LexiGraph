import {api,$,all,esc,icon,title,metrics,table,fmt,dl,csv,pos,toast} from './shared.js'
const state={open:'评分中',closed:'已收卷',released:'结果已公布'}
const store='lg3.sessions'
let memory=[]
try{memory=JSON.parse(localStorage.getItem(store)||'[]').filter(s=>s.token&&['teacher','student'].includes(s.role))}catch{}
const stash=()=>{try{localStorage.setItem(store,JSON.stringify(memory))}catch{toast('无法写入浏览器，请下载恢复凭证')}}
const teacher=t=>t==='teacher'
function parse(text){
 return text.trim().split(/\r?\n/).filter(s=>s.trim()).filter((s,i)=>!(i===0&&/^word1[,\t]/i.test(s))).map((line,i)=>{
   const row=line.split(/,|，|\t/).map(v=>v.trim())
   if(row.length>4||!row[0]||!row[1]||row[3]&&!Number.isFinite(+row[3]))throw Error('请检查词对第 '+(i+1)+' 行')
   return [row[0],row[1],row[2]||'',row[3]?+row[3]:null]
 })
}
export async function rooms(root,health,code=''){
 const el=s=>$(s,root)
 let active=null,timer,idx=0,pending=false,turn=0
 const call=(name,d={})=>api('class/'+name,d)
 function home(){
  clearInterval(timer);turn++;active=null
  const resume=memory.map((s,i)=>`<div class="session line spread"><div><h3>${esc(s.name)}</h3><small>${teacher(s.role)?'教师端':'学生端 · '+esc(s.alias)}　${esc(s.code)}</small></div><div class="line"><button class="btn" data-load="${i}">继续</button><button class="btn" data-remove="${i}">移除凭证</button></div></div>`).join('')
  root.innerHTML=title('盲评课堂','先独立判断两个英文词的相似程度，公布后再比较全班均分与参考评分。','<label class="btn">导入恢复凭证<input hidden type="file" id="keyFile" accept=".json"></label>')+
  `<div class="grid2 even"><form id="joinRoom" class="panel block stack">
    <div class="line spread"><h2>加入课堂</h2><span class="tag mint">学生端</span></div>
    <label>课堂邀请码<input id="classCode" maxlength="8" required placeholder="教师发放的 8 位邀请码" value="${esc(code.slice(0,8))}" autocomplete="off"></label>
    <label>昵称<input id="alias" maxlength="32" placeholder="请使用班内唯一的昵称" required autocomplete="off"></label>
    <button class="btn primary">加入并评分 ${icon('arrow')}</button>
    <small>同一课堂内，学生以不同顺序看到同一批词对。教师收卷前可修改答案。请保存个人凭证以便换机继续。</small>
    <p class="tip">同学需要连接同一台服务器。在不同电脑上各自启动的实例不会同步。教师可运行“启动课堂.cmd”开启局域网服务。</p>
   </form>
   <form id="createRoom" class="panel block stack">
    <div class="line spread"><h2>发起盲评</h2><span class="tag">教师端</span></div>
    <label>课堂标题<input id="roomTitle" required maxlength="100" value="WordNet 词义相似度实验"></label>
    <label>题目来源<select id="pool"><option value="n">SimLex-999 · 名词</option><option value="">SimLex-999 · 混合词性</option><option value="v">SimLex-999 · 动词</option><option value="a">SimLex-999 · 形容词</option><option value="custom">自定义词对</option></select></label>
    <label id="ownRows" hidden>每行一对，最多 100 对<textarea rows="5" id="ownText" placeholder="dog,cat,n,">dog,cat,n,
bank,river,n,
boat,ship,n,</textarea><small>依次为两个词、词性和可选参考分。用逗号或制表符分隔，分值 0–10。</small></label>
    <div class="line"><label class="grow" id="sizeBox">题量<input type="number" id="size" value="10" min="1" max="100"></label>
    <label class="grow">随机种子<input type="number" id="rnd" min="0" max="4294967295" value="42" required></label></div>
    ${health.protected?'<label>教师创建密钥<input id="secret" type="password" required autocomplete="off" placeholder="仅由服务器管理者持有"></label>':''}
    <button class="btn night">创建课堂 ${icon('arrow')}</button></form></div>
    <section class="panel block spaced"><h2>本设备的课堂</h2>${resume||'<p class="muted">暂无记录。创建或加入后，可以在这里继续。</p>'}<small>移除本地凭证只影响当前浏览器，服务器仍保留评分。共享电脑请及时移除。</small></section>`
  el('#pool').onchange=e=>{const custom=e.target.value==='custom';el('#ownRows').hidden=!custom;el('#sizeBox').hidden=custom;el('#size').disabled=custom}
  async function submit(e,make){
   e.preventDefault()
   const b=$('button',e.target);b.disabled=true
   try{
    let record
    if(make){
     const title=el('#roomTitle').value,mode=el('#pool').value
     const v=await call('create',{title,key:el('#secret')?.value||'',seed:+el('#rnd').value,...(mode==='custom'?{pairs:parse(el('#ownText').value)}:{pos:mode,size:+el('#size').value})})
     record={name:title,role:'teacher',token:v.teacher_token,code:v.code}
    }else{
     const code=el('#classCode').value.toUpperCase().trim(),alias=el('#alias').value
     const v=await call('join',{code,alias})
     record={role:'student',token:v.student_token,alias,code,name:code}
    }
    memory.unshift(record);stash();await load(record)
   }catch(e){toast(e.message)}finally{b.disabled=false}
  }
  el('#joinRoom').onsubmit=e=>submit(e,false);el('#createRoom').onsubmit=e=>submit(e,true)
  all('[data-load]',root).forEach((b,i)=>b.onclick=()=>load(memory[i]))
  all('[data-remove]',root).forEach((b,i)=>b.onclick=()=>{if(confirm('移除本机凭证后，未备份的访问权将丢失。确定移除？')){memory.splice(i,1);stash();home()}})
  el('#keyFile').onchange=async e=>{
   try{
    const f=e.target.files[0]
    if(!f||f.size>4096)throw Error()
    const a=JSON.parse(await f.text())
    if(a.format!=='lexigraph-access-3'||!['teacher','student'].includes(a.role)||typeof a.token!=='string'||!/^[-\w]{43}$/.test(a.token))throw Error()
    await load({role:a.role,token:a.token,code:String(a.code||'').slice(0,8)})
   }catch{toast('凭证无效或与当前服务不匹配')}
  }
 }
 async function load(a){
  const d=await call(a.role,{token:a.token});if(!root.isConnected)return
  a.name=d.title;a.alias=d.alias;a.code=d.code||a.code
  memory=memory.filter(x=>x.token!==a.token);memory.unshift(a);stash();active=a
  const id=++turn
  idx=Math.max(0,d.items.findIndex(x=>x.score===null))
  root.innerHTML=title(esc(d.title),teacher(a.role)?'教师端 · 可随时收卷。公布结果后将永久锁定本轮评分。':'学生端 · '+esc(d.alias)+' · 0 代表含义完全不同，10 代表含义几乎相同。','<button class="btn" id="backRooms">返回课堂</button><button class="btn" id="credential">下载恢复凭证</button>')+'<div id="inside"></div>'
  el('#backRooms').onclick=home;el('#credential').onclick=()=>dl('私人凭证-'+a.role+'.json',{format:'lexigraph-access-3',...a})
  let last=''
  const display=x=>{
    if(id!==turn||!root.isConnected)return
    const hash=JSON.stringify(x)
    if(last===hash)return
    last=hash
    if(teacher(a.role))dashboard(x,display)
    else student(x,display)
  }
  display(d)
  clearInterval(timer);timer=setInterval(async()=>{
   if(id!==turn)return;if(!root.isConnected){clearInterval(timer);return}
   if(document.hidden||pending)return
   try{
    const lastKnown=last;const fresh=await call(a.role,{token:a.token})
    if(!pending&&id===turn&&lastKnown===last){display(fresh);if(el('#update'))el('#update').textContent='已同步 · '+new Date().toLocaleTimeString()}
   }catch{if(el('#update'))el('#update').textContent='连接中断，正在重试'}
  },4000)
 }
 function dashboard(d,display){
  const {summary:s,participants:ps,state:st}=d
  const link=location.origin+'/#class/'+encodeURIComponent(d.code)
  const graded=d.items.slice().sort((a,b)=>(b.std??-1)-(a.std??-1))
  const ms=d.models
  el('#inside').innerHTML=`<section class="roomBanner"><div><small>学生邀请码</small><strong>${esc(d.code)}</strong><small>${state[st]}　·　种子 ${d.seed}　·　<span id="update">每 4 秒同步</span></small></div>
   <div class="line"><button class="btn" id="invite">复制学生链接</button>${st==='released'?'':st==='open'?'<button id="closeRoom" class="btn luminous" data-state="closed">收卷</button>':'<button class="btn" data-state="open">重开评分</button><button class="btn luminous" data-state="released">公布结果</button>'}</div></section>`+
   metrics([['参与人数',ps.length,s.complete+' 人已答完'],['评分进度',s.submitted+' / '+(d.size*ps.length),d.size+' 对 × '+ps.length+' 人'],['班级与参考分 ρ',fmt(s.rho),s.rho_n+' 对有效样本'],['评分一致性 α',fmt(s.alpha),s.alpha_n+' 对有重复评分']])+
   `<div class="grid2 even"><div class="panel block"><h2>班级均分与模型排序</h2>
    <p class="muted">Spearman ρ · 首义，结构信息量 · 共同有效 ${ms.n} 对</p>
    ${Object.entries(ms.rho).map(([k,v],i)=>`<div class="compRow"><b>${['Path','Wu–Palmer','LCH','Resnik','Lin'][i]}</b><div class="diverge"><i style="left:${50+50*Math.min(v||0,0)}%;width:${50*Math.abs(v||0)}%;background:${v<0?'#cb714e':'#1c9888'}"></i></div><strong>${fmt(v)}</strong></div>`).join('')}
    <details><summary>如何理解两个统计量？</summary>ρ 衡量排序的一致程度。α 按区间型 Krippendorff α 衡量评分者间一致性。缺少重复评分、参考分或数值无变化时，相关统计量可能无法计算，显示为横线。</details></div>
   <div class="panel block"><h2>作答进度</h2><div class="people">${ps.map(r=>`<div class="progressRow"><b>${esc(r.alias)}</b><progress max="${d.size}" value="${r.done}"></progress><span>${r.done} / ${d.size}</span></div>`).join('')||'<p class="muted">等待同学加入。可用另一个浏览器窗口打开学生链接，演示完整流程。</p>'}</div><p class="tip">只把学生链接发给同学。恢复凭证可直接进入教师端，请妥善保存。</p></div></div>
   <section class="panel block spaced"><div class="line spread"><h2>分歧最大的词对</h2><div class="line"><button id="avgCsv" class="btn">导出班级均分</button><button id="rawCsv" class="btn">逐人明细 CSV</button><button id="allJson" class="btn">完整 JSON</button></div></div>
    ${table(['词对','词性','人数','均分','参考分','标准差','最低','最高','Lin'],graded.map(x=>[esc(x.word1+' × '+x.word2),pos[x.pos],x.n,fmt(x.mean,2),fmt(x.gold,2),fmt(x.std,2),fmt(x.min,1),fmt(x.max,1),fmt(x.model.lin)]))}
    <p class="muted">按总体标准差降序。班级均分文件可导入图谱实验室的批量评测。</p></section>`
  el('#invite').onclick=async()=>{
    if(['localhost','127.0.0.1'].includes(location.hostname)){
      if(!health.protected){prompt('当前为本机演示。此链接只能在本机使用，多人请运行启动课堂.cmd。',link);return}
      prompt('请将 127.0.0.1 或 localhost 改为控制台显示的本机局域网 IP，再分享给学生。',link);return
    }
    try{await navigator.clipboard.writeText(link);toast('已复制学生链接')}catch{prompt('复制学生链接',link)}}
  all('[data-state]',root).forEach(b=>b.onclick=async()=>{
   const value=b.dataset.state
   if(value==='released'&&!confirm('公布后所有参与者可看均分和参考分，本轮不可再修改。确定公布？'))return
   pending=true;b.disabled=true
   try{display(await call('change',{token:active.token,state:value}))}finally{pending=false;b.disabled=false}
  })
  el('#avgCsv').onclick=()=>csv('class-means.csv',[['word1','word2','pos','score'],...d.items.map(r=>[r.word1,r.word2,r.pos,r.mean])])
  el('#rawCsv').onclick=async()=>{const exportData=await call('export',{token:active.token}),fields=['idx','alias','word1','word2','pos','gold','score'];csv('ratings.csv',[fields,...exportData.ratings.map(r=>fields.map(k=>r[k]))])}
  el('#allJson').onclick=async()=>dl('class.json',await call('export',{token:active.token}))
 }
 function student(d,display){
  const o=d.items[idx],locked=d.state!=='open'
  el('#inside').innerHTML=`<section class="panel block">
  <div class="line spread"><h2>${state[d.state]} · ${d.done} / ${d.size}</h2><small id="update">每 4 秒同步</small></div>
  <progress class="fullBar" value="${d.done}" max="${d.size}"></progress>
  <div class="rating"><small>第 ${idx+1} 题　·　${pos[o.pos]}</small>
  <div class="pairWords"><strong>${esc(o.word1)}</strong><i>×</i><strong>${esc(o.word2)}</strong></div>
  <div class="choices">${Array.from({length:11},(_,n)=>`<button data-rate="${n}" class="${n===o.score?'picked':''}" ${locked?'disabled':''}>${n}</button>`).join('')}</div>
  <div class="line spread"><small>完全不同</small><small>几乎相同</small></div>
  <div class="line center"><button class="btn" id="prev" ${idx===0?'disabled':''}>上一题</button><button class="btn" id="next" ${idx===d.size-1?'disabled':''}>下一题</button></div>
  <p>${locked?'本轮评分已锁定。':d.done===d.size?'全部提交成功，收卷前仍可修改。':'点击分数自动保存并转入下一道未答题。'}</p></div>
  <div class="line">${d.items.map((r,i)=>`<button data-at="${i}" class="chip ${r.score!==null?'answered':''} ${i===idx?'here':''}">${i+1}</button>`).join('')}</div></section>
  ${d.state==='released'?'<section class="panel block spaced"><h2>公布结果</h2>'+table(['词对','我的评分','班级均分','参考分','评分人数'],d.items.map(r=>[esc(r.word1+' × '+r.word2),fmt(r.score,1),fmt(r.mean,2),fmt(r.gold,2),r.n]))+'</section>':''}`
  const move=i=>{if(!pending&&i>=0&&i<d.size){idx=i;student(d,display)}}
  el('#prev').onclick=()=>move(idx-1);el('#next').onclick=()=>move(idx+1)
  all('[data-at]',root).forEach(b=>b.onclick=()=>move(+b.dataset.at))
  all('[data-rate]',root).forEach(b=>b.onclick=async()=>{
    if(pending||locked)return
    pending=true
    try{
     const fresh=await call('rate',{token:active.token,idx:o.idx,score:+b.dataset.rate})
     const next=fresh.items.findIndex(r=>r.score===null)
     if(next>=0)idx=next
     display(fresh);toast('评分已保存')
    }finally{pending=false}
  })
 }
 home()
 return ()=>{turn++;clearInterval(timer)}
}
