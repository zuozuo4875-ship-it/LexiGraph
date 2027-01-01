// Share the same sense ordering, inflection hints and definitions in the
// dictionary, neighbourhood inspector and two-word comparison.
const Dictionary=(()=>{
 const expandPOS=p=>p==='s'?'a':p
 const text=id=>bilingual?meaningZh(id):''
 const description=id=>[text(id),S[id][3]].filter(Boolean).join(' · ')
 const short=(id,w)=>[w,gloss(id)].filter(Boolean).join(' · ')

 function formPOS(form,base){
   const tags=lexZh.forms?.[form]?.[base]
   return typeof tags==='string'?tags:''
 }
 function byForm(form,base){
   const source=formPOS(form,base)
   const tags=source||(/(er|est)$/.test(form)?'ar':/(ing|ed)$/.test(form)?'v':'nv')
   const rows=[]
   for(const tag of tags){
     const id=W[base].find(i=>expandPOS(S[i][1])===tag)
     if(id!==undefined)rows.push({id,w:label(id,base),exact:true,sub:source?'原形':'可能的原形'})
   }
   return rows
 }
 function wordForms(q){
   const forms=new Set(inflect(q))
   for(const [suffix,ending] of [['men','man'],['ied','y'],['ier','y'],['iest','y'],['ves','fe']]){
     if(!q.endsWith(suffix))continue
     const candidate=q.slice(0,-suffix.length)+ending
     if(W[candidate])forms.add(candidate)
   }
   return forms
 }
 function search(input,onlyWord=false){
   const spelling=input.trim().replace(/[_\s]+/g,' '),raw=input.trim().toLowerCase(),q=norm(raw)
   const out=[]
   if(!q)return out
   if(synIndex.has(raw)){
     const id=synIndex.get(raw)
     return [{id,w:label(id),exact:true}]
   }
   if(/[\u3400-\u9fff]/.test(q)){
     const used=new Set()
     for(const v of onlyWord?[q]:prefix(cnKeys,q)){
       for(const id of cnIndex.get(v)||[]){
         if(used.has(id))continue
         used.add(id)
         const w=label(id,lexZh.heads?.[id])
         out.push({id,w,exact:v===q,sub:v!==gloss(id)&&bilingual?v:''})
       }
       if(out.length>=32)break
     }
     // A phrase may be present only in an explanation. Such partial
     // matches are suggestions, never silently submitted as exact words.
     if(!onlyWord&&q.length>=2&&out.length<8&&bilingual){
       for(let id=0;id<S.length&&out.length<12;id++){
         if(!used.has(id)&&meaningZh(id).includes(q))
           out.push({id,w:label(id),sub:'释义匹配',exact:false})
       }
     }
     return out
   }
   // A literal "be" should prefer the verb, while "Be" may denote
   // beryllium. Only the search suggestions promote the best-attested
   // part of speech. Keep the canonical sense menu and research IDs intact.
   for(const id of W[q]||[])out.push({id,w:S[id][2].find(w=>w===spelling)||label(id,q),exact:true})
   const preferred=lexZh.wordPOS?.[q]
   const score=e=>2*Number(e.w===spelling)+Number(expandPOS(S[e.id][1])===preferred)
   out.sort((a,b)=>score(b)-score(a))
   if(onlyWord)return out
   const forms=wordForms(q)
   for(const v of [...new Set([...forms,...prefix(keys,q)])].filter(v=>v!==q).slice(0,7)){
     if(forms.has(v))out.push(...byForm(q,v))
     else out.push({id:W[v][0],w:label(W[v][0],v),exact:false,sub:W[v].length+' 个词义'})
   }
   return out
 }

 // The reverse index is used only for documented exception spellings,
 // never for inventing a regular plural or past tense.
 let forms
 function related(word,pos){
   if(!forms){
     forms=new Map()
     for(const [spelling,bases] of Object.entries(E))for(const base of bases){
       if(!forms.has(base))forms.set(base,[])
       if(base!==spelling)forms.get(base).push(spelling)
     }
   }
   const q=norm(word),tag=expandPOS(pos)
   const bases=(E[q]||[]).filter(x=>W[x]&&x!==q&&formPOS(q,x).includes(tag))
   const variants=(forms.get(q)||[]).filter(x=>formPOS(x,q).includes(tag))
   return [...new Set([...bases,...variants])]
 }

 function row({id,w,sub},active=false,index=null){
   const [key,p,,en]=S[id],zhText=text(id),title=gloss(id)
   const heading=index===null?w:(index+1)+'. '+w
   return '<button type="button" class="choice entry'+(active?' on':'')+'" title="'+esc(key+' · '+description(id))+'"><div>'+
     '<span class="entry-top"><b lang="en">'+esc(heading)+'</b><span class="entry-pos">'+posName[p]+'</span>'+
     (title?'<strong>'+esc(title)+'</strong>':'')+(sub?'<small>'+esc(sub)+'</small>':'')+'</span>'+
     (zhText&&zhText!==title?'<span class="entry-zh">'+esc(zhText)+'</span>':'')+
     '<span lang="en" class="clip">'+esc(en)+'</span></div>'+icon(active?'check':'right')+'</button>'
 }

 // Never send words to remote speech services, even when the browser
 // advertises a high-quality online voice as the system default.
 const synth=window.speechSynthesis
 const localVoice=()=>synth?.getVoices().find(v=>v.localService&&/^en([-_]|$)/i.test(v.lang))
 const audioIcon='<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14"/></svg></i>'
 const speaker=(title,index='')=>'<button class="listen" data-listen="'+index+'" title="'+title+'" aria-label="'+title+'" hidden>'+audioIcon+'</button>'
 let activeSpeech
 function refreshSpeech(){
   const available=!!(window.SpeechSynthesisUtterance&&localVoice())
   for(const el of info.querySelectorAll('.listen'))el.hidden=!available
 }
 synth?.addEventListener('voiceschanged',refreshSpeech)
 function stop(){
   if(!activeSpeech)return
   activeSpeech=null
   synth.cancel()
 }
 function bindSpeech(word,examples){
   stop();refreshSpeech()
   bindAll(info,'.listen',el=>{
     const voice=localVoice()
     if(!voice){refreshSpeech();return}
     const index=el.dataset.listen
     stop()
     const utterance=new SpeechSynthesisUtterance(index===''?word:examples[Number(index)])
     utterance.voice=voice;utterance.lang=voice.lang;utterance.rate=.92
     activeSpeech=utterance
     utterance.onend=()=>{if(activeSpeech===utterance)activeSpeech=null}
     utterance.onerror=()=>{
       if(activeSpeech!==utterance)return
       activeSpeech=null;notice('本机朗读失败，请检查系统英语语音包')
     }
     synth.speak(utterance)
   })
 }
 function examples(id){
   const ex=S[id][4]
   if(!ex.length)return ''
   function line(s,i){
     const translated=bilingual?exampleZh(id,i):''
     return '<div class="example"><span lang="en">“'+esc(s)+'”</span>'+speaker('朗读例句 '+(i+1),i)+
       (translated?'<span class="example-zh">'+esc(translated)+' <small>'+esc(exampleSourceZh(id,i))+'</small></span>':'')+'</div>'
   }
   return line(ex[0],0)+(ex.length>1?'<details class="examples-more"><summary>更多例句 ('+(ex.length-1)+')</summary>'+
     ex.slice(1).map((s,i)=>line(s,i+1)).join('')+'</details>':'')
 }
 return {search,related,row,short,text,description,speaker,bindSpeech,examples}
})()
