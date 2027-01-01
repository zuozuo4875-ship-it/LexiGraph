// Local import only. Keep extra table columns, including model predictions,
// out of both the experiment and any user-saved draft.
const limit=2*1024*1024
const aliases={
 target:['target','targetword','lemma','word','目标词','词元','单词'],
 pos:['pos','partofspeech','词性'],
 text:['text','context','sentence','语境','英文语境','句子','原句','例句','上下文'],
 gold:['gold','synset','sense','senseid','goldlabel','参考词义','参考义','词义编号','金标']
}
const names=new Map(Object.entries(aliases).flatMap(([k,v])=>v.map(name=>[name,k])))

function tableRows(rows){
 const [header,...samples]=rows.filter(row=>row.some(cell=>cell.trim()))
 if(!header||!samples.length)throw Error('请包含表头和至少一条有效样本。')
 if(samples.length>100)throw Error('每批最多 100 条样本，请拆分后再试。')
 const columns=new Map()
 header.forEach((cell,i)=>{
  const key=names.get(cell.toLowerCase().replace(/[\s_-]+/g,''))
  if(!key)return
  if(columns.has(key))throw Error('表头重复，请只保留一列 '+key+'。')
  columns.set(key,i)
 })
 if(!columns.has('target')||!columns.has('text'))throw Error('表头需要 target 和 text 两列，另可提供 pos 和 gold。')
 return samples.map((row,i)=>{
  if(row.slice(header.length).some(v=>v.trim()))throw Error('样本 '+(i+1)+' 列数超过表头，请检查分隔符，含逗号的 CSV 字段应用双引号包围。')
  return Object.fromEntries([...columns].map(([key,index])=>[key,row[index]||'']))
 })
}

export function pasteTable(text,separator){
 if(text.length>limit||new Blob([text]).size>limit)throw Error('表格超过 2 MiB，请拆分后再试。')
 text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
 const sep=separator||(text.split('\n',1)[0].includes('\t')?'\t':',')
 const rows=[]
 let row=[],value='',quoted=false,closed=false
 for(let i=0;i<=text.length;i++){
  const c=text[i]??'\n'
  if(quoted){
   if(c!=='"')value+=c
   else if(text[i+1]==='"'){value+='"';i++}
   else{quoted=false;closed=true}
  }else if(c===sep||c==='\n'){
   row.push(value)
   if(row.length>64)throw Error('请只保留与样本有关的列，最多 64 列。')
   if(c==='\n'){
    if(row.some(v=>v.trim()))rows.push(row)
    if(rows.length>101)throw Error('每批最多 100 条样本，请拆分后再试。')
    row=[]
   }
   value='';closed=false
  }else if(closed)throw Error('请检查第 '+(rows.length+1)+' 行的双引号与分隔符。')
  else if(!value&&c==='"')quoted=true
  else value+=c
 }
 if(quoted)throw Error('表格中存在未配对的双引号。')
 return tableRows(rows)
}

function utf8(bytes){
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
 catch{throw Error('请将表格另存为 UTF-8，或直接粘贴 Excel 内容。')}
}

// Restricted .xlsx reader for small, single-sheet text tables. Never extract
// files to disk, follow relationships, render markup or evaluate formulas.
async function workbook(bytes){
 const invalid=()=>{throw Error('请使用单张普通 XLSX 工作表，或复制表格内容粘贴。')}
 const view=new DataView(bytes.buffer)
 const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true)
 const dir=bytes.length-22
 if(dir<0||u32(dir)!==0x06054b50||u16(dir+10)>128||u16(dir+4)||u16(dir+6))invalid()
 const files=new Map()
 let at=u32(dir+16)
 for(let i=0;i<u16(dir+10);i++){
  if(at+46>dir||u32(at)!==0x02014b50||(u16(at+8)&1))invalid()
  const size=u32(at+24),length=u32(at+20),method=u16(at+10),local=u32(at+42)
  const name=utf8(bytes.subarray(at+46,at+46+u16(at+28)))
  if(files.has(name)||/vbaProject|externalLinks|embeddings/i.test(name))invalid()
  if(name.startsWith('xl/worksheets/')&&name.endsWith('.xml')&&name!=='xl/worksheets/sheet1.xml')invalid()
  files.set(name,{size,length,method,local})
  at+=46+u16(at+28)+u16(at+30)+u16(at+32)
 }
 let budget=limit
 async function read(name){
  if(!files.has(name))invalid()
  const {size,length,method,local}=files.get(name)
  if(local+30>dir||u32(local)!==0x04034b50||![0,8].includes(method)||size>budget)invalid()
  const start=local+30+u16(local+26)+u16(local+28)
  if(start+length>dir)invalid()
  const raw=bytes.subarray(start,start+length)
  let data=raw
  if(method===8){
   const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
   data=new Uint8Array(size)
   let offset=0
   for(;;){
    const {done,value}=await reader.read()
    if(done)break
    if(offset+value.length>size){await reader.cancel();invalid()}
    data.set(value,offset);offset+=value.length
   }
   if(offset!==size)invalid()
  }
  if(data.length!==size)invalid()
  budget-=size
  const source=utf8(data)
  if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source))invalid()
  const doc=new DOMParser().parseFromString(source,'application/xml')
  if(doc.querySelector('parsererror')||doc.querySelectorAll('*').length>40000)invalid()
  return doc
 }
 const text=node=>Array.from(node.querySelectorAll('t'),t=>t.textContent).join('')
 const shared=files.has('xl/sharedStrings.xml')?
  Array.from((await read('xl/sharedStrings.xml')).querySelectorAll('si'),text):[]
 const sheet=await read('xl/worksheets/sheet1.xml')
 if(sheet.querySelector('f'))throw Error('工作表含公式，请先复制并粘贴为值。')
 let cellsLeft=limit
 const rows=Array.from(sheet.querySelectorAll('sheetData > row'),node=>{
  const row=[]
  for(const cell of node.querySelectorAll('c')){
   const ref=/^([A-Z]{1,2})\d+$/.exec(cell.getAttribute('r'))
   if(!ref)invalid()
   const i=[...ref[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1
   if(i>=64||row[i]!==undefined)invalid()
   const kind=cell.getAttribute('t'),v=cell.querySelector('v')?.textContent||''
   if(kind==='s'&&!/^\d+$/.test(v))invalid()
   const value=kind==='inlineStr'?text(cell):kind==='s'?shared[Number(v)]:v
   if(typeof value!=='string'||value.length>8192||kind==='e')invalid()
   cellsLeft-=value.length
   if(cellsLeft<0)invalid()
   row[i]=value
  }
  return row
 })
 return tableRows(rows)
}

export async function readCorpus(file){
 if(file.size>limit)throw Error('文件超过 2 MiB，请拆分后再试。')
 const bytes=new Uint8Array(await file.arrayBuffer())
 if(/\.xlsx$/i.test(file.name)){
  try{return await workbook(bytes)}
  catch(e){
   if(e.name==='Error')throw e
   throw Error('未能解析 XLSX。请改用 UTF-8 CSV 或直接粘贴 Excel 表格。')
  }
 }
 const text=utf8(bytes)
 if(/\.(csv|tsv)$/i.test(file.name))return pasteTable(text,/\.tsv$/i.test(file.name)?'\t':',')
 return JSON.parse(text)
}
