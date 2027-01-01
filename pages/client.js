import {packed} from './packed.js'

let metadata,report,worker,seq=0
const pending=new Map()
function start(){
 const thread=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
 const status=document.querySelector('#health')
 status.textContent='加载词库…'
 thread.onmessage=({data:{id,value,error,progress,loadFailed}})=>{
  if(progress){status.textContent=progress;return}
  if(loadFailed)status.textContent='请重试'
  else status.innerHTML='<i></i>浏览器计算'
  const task=pending.get(id)
  if(!task)return
  pending.delete(id)
  if(error)task.reject(Error(error))
  else task.resolve(value)
 }
 thread.onerror=thread.onmessageerror=()=>{
  status.textContent='词库加载失败'
  thread.terminate()
  worker=null
  for(const task of pending.values())task.reject(Error('无法启动计算，请刷新页面检查浏览器支持。'))
  pending.clear()
 }
 return thread
}
// Colocate preload and actual computation so a cold visit creates only one engine.
export function warm(){
 if(!worker)return api('warm').catch(()=>{})
}
async function info(){
 const res=await fetch(new URL('./metadata.json',import.meta.url))
 if(!res.ok)throw Error('无法读取发布信息。')
 return res.json()
}

export async function api(path,body){
 if(['health','catalog','benchmark'].includes(path)){
  metadata??=info().catch(e=>{metadata=null;throw e})
  return (await metadata)[path]
 }
 if(path==='cross'){
  report??=packed('report.bin').catch(e=>{report=null;throw e})
  return report
 }
 worker??=start()
 return new Promise((resolve,reject)=>{
  const id=++seq
  pending.set(id,{resolve,reject})
  worker.postMessage({id,path,body})
 })
}
