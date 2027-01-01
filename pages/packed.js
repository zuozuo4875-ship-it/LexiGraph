// The build pins the exact gzip bytes. Never use a user-supplied URL as a cache key.
const manifest=/*BUILD_MANIFEST*/{}
const namespace='lexigraph-packs:'+new URL('./',import.meta.url).href

async function verified(bytes,meta) {
 if(bytes.byteLength!==meta.size)throw Error('数据包长度不符。')
 const hash=await crypto.subtle.digest('SHA-256',bytes)
 const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
 if(hex!==meta.sha256)throw Error('数据包校验失败。')
 return bytes
}

async function download(url,meta,label,update,retry) {
 const res=await fetch(url,{cache:retry?'reload':'force-cache'})
 if(!res.ok||!res.body)throw Error('下载失败（HTTP '+res.status+'）。')
 const stream=res.body.getReader(), bytes=new Uint8Array(meta.size)
 let cursor=0, last=-1
 for(;;){
  const {done,value}=await stream.read()
  if(done)break
  if(cursor+value.length>bytes.length){
   await stream.cancel()
   throw Error('数据包长度不符。')
  }
  bytes.set(value,cursor)
  cursor+=value.length
  const percent=Math.floor(cursor*100/bytes.length)
  if(percent!==last)update('下载'+label+' '+percent+'%')
  last=percent
 }
 update('校验'+label+'…')
 return verified(bytes,meta)
}

async function obtain(url,meta,label,update) {
 // Storage can be denied in private browsing. Verification is still mandatory.
 let cache
 try{
  cache=await caches.open(namespace)
  const hit=await cache.match(url)
  if(hit){
   update('核对本地'+label+'…')
   try{return await verified(await hit.arrayBuffer(),meta)}
   catch{await cache.delete(url)}
  }
 }catch{cache=null}
 let bytes
 for(let attempt=0;attempt<2;attempt++){
  try{
   bytes=await download(url,meta,label,update,attempt>0)
   break
  }catch(error){
   if(attempt)throw Error(label+'加载失败。'+error.message+' 请重试。')
   update('重新获取'+label+'…')
  }
 }
 if(cache){
  try{
   await cache.put(url,new Response(bytes))
   // Retire only other digests of this very file, after storing a verified copy.
   for(const key of await cache.keys()){
    if(new URL(key.url).pathname===url.pathname && key.url!==url.href)await cache.delete(key)
   }
  }catch{/* Quota pressure must not prevent computation. */}
 }
 return bytes
}

export async function packed(file,update=()=>{}){
 if(!Object.hasOwn(manifest,file))throw Error('未找到指定资源。')
 if(!globalThis.crypto?.subtle || typeof DecompressionStream==='undefined')
  throw Error('请通过 HTTPS 或本机地址使用新版浏览器。')
 const meta=manifest[file], url=new URL(file,import.meta.url)
 url.searchParams.set('sha256',meta.sha256)
 const label=file==='wordnet.bin'?'词库':file==='dictionary.bin'?'中文词典':'报告'
 const load=()=>obtain(url,meta,label,update)
 // Coordinate an atlas popup and the computation worker even on a cold visit.
 const bytes=navigator.locks ? await navigator.locks.request(namespace+file,load) : await load()
 update('解析'+label+'…')
 const stream=new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
 return new Response(stream).json()
}
