// All URLs are fixed at build time. User text never becomes part of a URL.
export async function packed(file){
 const res=await fetch(new URL(file,import.meta.url))
 if(!res.ok)throw Error('数据下载失败（HTTP '+res.status+'），请刷新后重试。')
 if(typeof DecompressionStream==='undefined')throw Error('请使用支持 gzip 解压的新版浏览器。')
 return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json()
}
