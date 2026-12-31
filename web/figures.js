// One immutable set of measurements feeds the preview, two vector formats and TeX.
import {esc} from './shared.js'

const corpora={senseval2:'Senseval-2',senseval3:'Senseval-3',semeval2013:'SemEval-2013',semeval2015:'SemEval-2015'}
const labels={
 first:'First sense',gloss:'Simple Lesk',local:'Weighted Lesk',extended:'Extended Lesk',
 fallback:'Lesk + fallback',transfer:'Cross-corpus MFS',transformer:'Transformer'
}
const metrics={
 accuracy:['总体命中率','Accuracy','Hits / all instances. Abstentions count as errors.'],
 coverage:['覆盖率','Coverage','Answered / all instances.'],
 conditional_accuracy:['作答命中率','Accuracy on answers','Hits / answered. Parentheses give the answer count.']
}
const scopes={all:'all targets',unseen:'exclude demo lemmas',unique:'single-corpus lemmas',
 supported:'seen in training',unsupported:'unseen in training'}
const positions={all:'all',n:'noun',v:'verb',a:'adjective',r:'adverb'}
const credit='Adapted from ALLamended (Maru et al., ACL 2022), CC BY-NC 4.0. WordNet 3.0.'
const cite='https://aclanthology.org/2022.acl-long.324/  |  https://creativecommons.org/licenses/by-nc/4.0/'
const colors={ink:'#192b41',muted:'#485d73',rule:'#00699e',transfer:'#a04600',transformer:'#006d55'}

function measurement(dataset,key,metric,n){
 // The app retains unfiltered stats when changing the matrix filters.
 let rate,answered
 if(dataset.rows){
  answered=0
  let hits=0
  for(const row of dataset.rows){
   const answer=row.results[key]
   if(answer.prediction!==null)answered++
   if(answer.correct)hits++
  }
  const denom=metric==='conditional_accuracy'?answered:n
  rate=denom?(metric==='coverage'?answered:hits)/denom:null
 }else{
  const stats=dataset.stats.methods[key]
  rate=stats[metric]
  answered=stats.covered
 }
 if(!n||metric==='conditional_accuracy'&&answered===0)rate=null
 if(rate!==null&&(!Number.isFinite(rate)||rate<0||rate>1))throw Error('Invalid rate')
 if(metric==='conditional_accuracy'&&n&&(!Number.isInteger(answered)||answered<0||answered>n))throw Error('Invalid count')
 return {rate,answered,value:rate===null?'--':(100*rate).toFixed(2)}
}

function snapshot(data){
 const metric=data.metric==='conditional'?'conditional_accuracy':data.metric
 const methods=[...data.methods]
 if(!Object.hasOwn(metrics,metric)||!Object.hasOwn(scopes,data.scope)||!Object.hasOwn(positions,data.pos)
    ||new Set(methods).size!==methods.length||!methods.length||methods.some(k=>!Object.hasOwn(labels,k)))
  throw Error('Unknown matrix settings')
 const sets=Object.entries(corpora).map(([id,name])=>{
  const d=data.datasets.find(set=>set.id===id)
  const n=d.rows?.length??d.stats.total
  if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid sample size')
  return {name,n,cells:methods.map(k=>measurement(d,k,metric,n))}
 })
 const hash=value=>/^[a-f0-9]{64}$/i.test(value)?value:'unavailable'
 const version=/^\d+\.\d+\.\d+$/.test(data.version)?data.version:'unversioned'
 const cases=hash(data.cases_sha256),engine=hash(data.engine_sha256)
 const filters='Scope = '+scopes[data.scope]+',  POS = '+positions[data.pos]
 const scores=hash(data.transformer?.scores_sha256)
 const model=data.transformer?.model,revision=data.transformer?.revision
 const modelName=typeof model==='string'&&/^[a-zA-Z0-9./-]{1,52}$/.test(model)?model:'unspecified'
 const rev=typeof revision==='string'&&/^[a-f0-9]{40}$/i.test(revision)?revision:'unknown'
 const source='LexiGraph '+version+'. SHA-256 prefixes for cases '+cases.slice(0,12)+', engine '+engine.slice(0,12)+', Transformer scores '+scores.slice(0,12)
 const modelInfo='Transformer model  '+modelName+', revision '+rev.slice(0,12)
 return {metric,methods,sets,filters,source,modelInfo,conditional:metric==='conditional_accuracy',
  meta:'Cases SHA-256 = '+cases+'   Engine SHA-256 = '+engine+'   Model = '+modelName+'   Revision = '+rev+'   Scores SHA-256 = '+scores,
  filename:['lexigraph',metric,data.scope,data.pos,engine.slice(0,8)].join('-')}
}

// A single scene in page coordinates. All output text uses the ASCII subset of Helvetica.
function scene(data){
 const {metric,methods,sets,conditional}=data
 const [,title,definition]=metrics[metric]
 const width=1080,pitch=conditional?50:37,end=165+pitch*methods.length,height=end+127
 const nodes=[]
 const box=(x,y,w,h,color)=>nodes.push({x,y,w,h,color})
 const text=(x,y,value,size=16,bold=false,color=colors.ink)=>nodes.push({x,y,value:String(value),size,bold,color})
 const mark=(key,x,y)=>{
  if(key==='transformer')nodes.push({points:[[x,y-7],[x+7,y],[x,y+7],[x-7,y]],color:colors.transformer})
  else if(key==='transfer')box(x-5,y-5,10,10,colors.transfer)
  else nodes.push({x,y,r:5,color:colors.rule})
 }
 box(0,0,width,height,'#ffffff')
 text(22,34,'Word sense disambiguation  /  '+title+' (%)',24,true)
 text(22,61,definition,16,false,colors.muted)
 text(584,61,data.filters,16,false,colors.muted)
 const legends=[['first','Lexical rules',29],['transfer','Label transfer',179],['transformer','Transformer',351]]
 for(const [key,label,x] of legends){
  mark(key,x,86)
  text(x+14,91,label,15)
 }
 text(584,91,'N = retained instances.  -- = zero denominator.',15,false,colors.muted)
 box(22,105,1036,1,colors.ink)
 text(22,131,'Method',17,true)
 text(22,153,'External corpora only',14,false,colors.muted)
 for(const [i,key] of methods.entries()){
  const y=165+pitch*(i+.5)
  if(i%2===0)box(18,y-pitch/2,1044,pitch,'#f4f7fa')
  text(22,y+5,labels[key],16,key==='transformer')
 }
 for(const [j,set] of sets.entries()){
  const left=210+j*216,track=134
  text(left-4,131,set.name,16,true)
  text(left+135,131,'N='+set.n,15,false,colors.muted)
  for(const tick of [0,50,100]){
   const x=left+track*tick/100
   box(x,165,1,end-165,'#cdd6de')
   text(x-String(tick).length*3.9,153,tick,14,false,colors.muted)
  }
  for(const [i,cell] of set.cells.entries()){
   const key=methods[i],y=165+pitch*(i+.5)
   const color=colors[key]||colors.rule
   if(cell.rate!==null){
    const length=track*cell.rate
    box(left,y-1.5,length,3,color)
    mark(key,left+length,y)
   }
   // Helvetica has tabular figures. Align by decimal point on both backends.
   const right=left+195
   const dx=cell.rate===null?11:(cell.value.length-1)*8.896+4.448
   text(right-dx,y+(conditional?-3:5),cell.value,16,true)
   if(conditional&&set.n){
    const count=String(cell.answered)
    text(right-count.length*7.784-9.324,y+14,'('+count+')',14,false,colors.muted)
   }
  }
 }
 box(22,end,1036,1,colors.ink)
 text(22,end+26,credit,15)
 text(22,end+51,cite,14,false,colors.muted)
 text(22,end+77,data.modelInfo,14,false,colors.muted)
 text(22,end+101,data.source,14,false,colors.muted)
 return {width,height,nodes,title:title+' (%) by method and corpus',meta:data.meta}
}

function svg(chart){
 const {width,height,title,nodes,meta}=chart
 const draw=n=>{
  const fill=' fill="'+n.color+'"'
  if(n.value!==undefined)return '<text x="'+n.x+'" y="'+n.y+'" font-size="'+n.size+'" font-weight="'+(n.bold?700:400)+'"'+fill+'>'+esc(n.value)+'</text>'
  if(n.points)return '<polygon points="'+n.points.join(' ')+'"'+fill+'/>'
  if(n.r)return '<circle cx="'+n.x+'" cy="'+n.y+'" r="'+n.r+'"'+fill+'/>'
  return '<rect x="'+n.x+'" y="'+n.y+'" width="'+n.w+'" height="'+n.h+'"'+fill+'/>'
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+
  '" role="img" aria-label="'+esc(title)+'" font-family="Helvetica,Arial,sans-serif"><title>'+esc(title)+
  '</title><metadata>'+esc(meta)+'</metadata>'+nodes.map(draw).join('\n')+'</svg>'
}

// One page with vector paths and selectable text. No rasterization or external fonts.
function pdf(chart){
 const {width,height,nodes,title,meta}=chart
 const num=v=>String(+v.toFixed(4))
 const point=(x,y)=>num(x)+' '+num(height-y)
 const literal=s=>'('+s.replace(/[()\\]/g,'\\$&')+')'
 const draw=n=>{
  const {x,y,r}=n
  const fill=n.color.slice(1).match(/../g).map(v=>num(parseInt(v,16)/255)).join(' ')+' rg '
  if(n.value!==undefined)return fill+'BT /'+(n.bold?'B':'R')+' '+n.size+' Tf '+point(x,y)+' Td '+literal(n.value)+' Tj ET'
  if(n.points)return fill+n.points.map(([x,y],i)=>point(x,y)+(i?' l':' m')).join(' ')+' h f'
  if(r){
   const k=r*.55228475
   const curve=(a,b,c,d,e,f)=>' '+point(a,b)+' '+point(c,d)+' '+point(e,f)+' c'
   return fill+point(x+r,y)+' m'+curve(x+r,y+k,x+k,y+r,x,y+r)+curve(x-k,y+r,x-r,y+k,x-r,y)
    +curve(x-r,y-k,x-k,y-r,x,y-r)+curve(x+k,y-r,x+r,y-k,x+r,y)+' h f'
  }
  return fill+point(x,y+n.h)+' '+num(n.w)+' '+num(n.h)+' re f'
 }
 const stream=nodes.map(draw).join('\n')+'\n'
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /Font << /R 4 0 R /B 5 0 R >> >> /Contents 6 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream',
  '<< /Title '+literal(title)+' /Subject '+literal(meta)+' /Creator (LexiGraph) >>'
 ]
 let result='%PDF-1.4\n',xref='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
 objects.forEach((obj,i)=>{
  xref+=String(result.length).padStart(10,'0')+' 00000 n \n'
  result+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
 })
 if(/[^\x00-\x7f]/.test(result))throw Error('Expected ASCII text')
 return result+xref+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R /Info 7 0 R >>\nstartxref\n'+result.length+'\n%%EOF\n'
}

function latex(data){
 const {methods,sets,metric,conditional}=data
 const [,title,definition]=metrics[metric]
 const row=cells=>cells.join(' & ')+' \\\\'
 const lines=['% '+data.meta,'% '+cite,'\\begin{table*}[tbp]','\\centering',
  '\\caption{Word sense disambiguation. '+title+' (\\%). '+data.filters+'.}',
  '\\small\\setlength{\\tabcolsep}{4pt}','\\begin{tabular}{@{}lrrrr@{}}','\\hline',
  row(['Method',...sets.map(s=>s.name)]),row(['Retained $N$',...sets.map(s=>s.n)]),'\\hline']
 for(const [i,key] of methods.entries()){
  lines.push(row([labels[key],...sets.map(s=>{
   const cell=s.cells[i]
   return cell.value+(conditional&&s.n?' {\\scriptsize('+cell.answered+')}':'')
  })]))
 }
 lines.push('\\hline','\\end{tabular}','\\par\\smallskip','\\begin{minipage}{\\linewidth}',
  '\\raggedright\\footnotesize '+definition+' A dash marks a zero denominator. '+credit+' '+data.modelInfo+'. '+data.source+'.',
  '\\end{minipage}','\\end{table*}','')
 return lines.join('\n')
}

function download(filename,body,type){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([body],{type}))
 link.download=filename
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),15000)
}

export function renderFigures(container,data){
 const open=container.querySelector('details')?.open
 container.classList.add('lxFigures')
 let snapshotData
 try{snapshotData=snapshot(data)}
 catch{
  container.textContent='当前矩阵缺少完整的分集统计，暂不提供图表导出。'
  return
 }
 const view=snapshotData
 const available=view.sets.some(s=>s.cells.some(c=>c.rate!==null))
 const chart=scene(view),drawing=svg(chart)
 const outputs={svg:['SVG 图','image/svg+xml',()=>drawing],pdf:['PDF 图','application/pdf',()=>pdf(chart)],
  tex:['LaTeX 表','application/x-tex',()=>latex(view)]}
 container.innerHTML='<div class="line spread"><h3>论文图表 · '+metrics[view.metric][0]+'</h3><div class="line">'+
  Object.entries(outputs).map(([ext,[label]])=>'<button class="btn" type="button" data-figure="'+ext+'"'+(available?'':' disabled')+'>'+label+'</button>').join('')+
  '</div></div><small>'+(available?'导出四个外部数据集，沿用矩阵中的目标词范围和词性。自编样例和逐例筛选不参与制图。':'四库在当前条件下都没有可计算的值，请更换指标或筛选条件。')+'</small>'+
  '<details'+(open?' open':'')+'><summary>预览矢量图</summary><div class="lxFigureFrame" role="region" aria-label="四库方法对照图，可左右滚动" tabindex="0">'+drawing+
  '</div><small>各列以百分比计，双横线表示分母为零。'+(view.conditional?'括号内为各方法的实际作答数。':'')+'在窄屏上可左右滑动。</small></details>'
 container.querySelectorAll('[data-figure]').forEach(button=>button.onclick=()=>{
  const ext=button.dataset.figure
  const [,type,produce]=outputs[ext]
  download(view.filename+'.'+ext,produce(),type)
 })
}
