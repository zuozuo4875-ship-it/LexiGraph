import {makeEngine} from './engine.js'
import {packed} from './packed.js'

let engine
self.onmessage=async ({data:{id,path,body}})=>{
 try{
  if(!engine){
   engine=packed('wordnet.bin',progress=>self.postMessage({progress})).then(makeEngine)
   engine.catch(()=>{engine=null})
  }
  const run=await engine
  self.postMessage({id,value:run(path,body)})
 }catch(error){self.postMessage({id,error:error.message})}
}
