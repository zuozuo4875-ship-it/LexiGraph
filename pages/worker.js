import {makeEngine} from './engine.js'
import {packed} from './packed.js'

let engine,dictionary
self.onmessage=async ({data:{id,path,body}})=>{
 let loadFailed=true
 try{
  if(!engine){
   engine=packed('wordnet.bin',progress=>self.postMessage({progress})).then(makeEngine)
   engine.catch(()=>{engine=null})
  }
  if(path==='senses'&&!dictionary){
   dictionary=packed('dictionary.bin',progress=>self.postMessage({progress}))
   dictionary.catch(()=>{dictionary=null})
  }
  const [run,dict]=await Promise.all([engine,path==='senses'?dictionary:null])
  loadFailed=false
  self.postMessage({id,value:path==='warm'?true:run(path,body,dict)})
 }catch(error){self.postMessage({id,loadFailed,error:error.message||'词库加载失败，请重试。'})}
}
