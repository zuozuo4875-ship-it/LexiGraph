export const $=(sel,host=document)=>host.querySelector(sel)
export const all=(sel,host=document)=>Array.from(host.querySelectorAll(sel))
export const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c])
export const fmt=(n,p=3)=>Number.isFinite(n)?n.toFixed(p):'—'
export const pct=n=>Number.isFinite(n)?fmt(100*n,1)+'%':'—'
export const pos={n:'名词',v:'动词',a:'形容词',r:'副词','':'自动',s:'形容词'}
export const url=s=>'/atlas?sense='+encodeURIComponent(s)
export const words=(s)=>s.replace(/\.[navsr]\.\d+$/,'').replaceAll('_',' ')
export const ref=(s,t=s)=>s?`<a class="ref" target="_blank" rel="noopener" href="${url(s)}">${esc(t)} ↗</a>`:'—'
export const title=(name,desc,tools='')=>`<div class="hd"><div><h1>${name}</h1><p>${desc}</p></div><div class="line">${tools}</div></div>`
export const metrics=items=>`<section class="metrics panel">${items.map(([k,v,d])=>`<div><small>${k}</small><strong>${v}</strong><small>${d||''}</small></div>`).join('')}</section>`
export const table=(headers,rows)=>`<div class="scroller"><table class="tabular"><thead><tr>${headers.map(s=>'<th>'+s+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`
let timer
export function toast(text){
 const el=$('.notice');el.hidden=false;el.textContent=text;clearTimeout(timer)
 timer=setTimeout(()=>el.hidden=true,3200)
}
export function dl(filename,obj){
 const blob=typeof obj==='string'?new Blob([obj],{type:'text/csv;charset=utf-8'}):new Blob([JSON.stringify(obj,null,2)],{type:'application/json'})
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),6000)
}
export function csv(name,rows){
 const safe=x=>{let v=String(x??'');if(typeof x==='string'&&/^\s*[=+\-@]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'}
 dl(name,'\uFEFF'+rows.map(r=>r.map(safe).join(',')).join('\r\n'))
}
export const isPages=document.documentElement.hasAttribute('data-pages')
const release=isPages?JSON.parse(document.getElementById("releaseData")?.textContent||"null"):null
export async function api(path,body){
 if(isPages){
  if(path==='health'&&release)return release.health
  if(path==='context'&&release&&body){
   const match=release.preview.find(r=>r.target===body.target&&r.text===body.text&&r.pos===body.pos)
   if(match)return structuredClone(match)
  }
  return (await import('./client.js')).api(path,body)
 }
 const res=await fetch('/api/v1/'+path,{...(body!==undefined?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),cache:'no-store'})
 const value=await res.json().catch(()=>({error:'服务响应异常 '+res.status}))
 if(!res.ok||value.error)throw Error(value.error||'请求失败')
 return value
}
export const sample=[
 {target:'bank',text:'The river rose overnight and the water reached the bank beside our tent.',pos:'n'},
 {target:'bank',text:'Our bank accepts cash deposits and lends money to local firms.',pos:'n'},
 {target:'bat',text:'At dusk a bat folded its wings and hung from the rafters of the cave.',pos:'n'},
 {target:'crane',text:'A crane lifted a heavy steel beam above the construction site.',pos:'n'}
]
export const icons={
 book:'M12 6c-3-3-7-3-10-2v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2v15',
 net:'M7 6l4 5m3 3 4 4M7 18l4-4m3-3 4-5M7 4a2.5 2.5 0 1 0 0 .1M22 4a2.5 2.5 0 1 0 0 .1M7 20a2.5 2.5 0 1 0 0 .1M22 20a2.5 2.5 0 1 0 0 .1M15 12a3 3 0 1 0 0 .1',
 group:'M15 7a4 4 0 1 0-8 0 4 4 0 0 0 8 0ZM3 21v-2c0-7 16-7 16 0v2M18 4q5 3 0 6m2 4q3 1 3 5',
 flag:'M5 22V3m0 1q4-3 8 0t8 0v10q-4 3-8 0t-8 0',
 arrow:'M4 12h16m-7-7 7 7-7 7',out:'M6 18 18 6M6 6h12v12',
 code:'m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18',down:'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4'
}
export const icon=k=>`<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[k]}"/></svg>`

