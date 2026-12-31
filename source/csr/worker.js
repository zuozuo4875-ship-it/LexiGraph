/* LexiGraph — local graph statistics and numerical experiment.
 * Standalone Web Worker. All identities here are dense integer synset IDs.
 * No remote resources, graph weights or browser DOM required.
 */
'use strict';
(() => {
  let graph = null;
  const emit = (type, data = {}) => self.postMessage({type, ...data});
  const notify = (phase, pct) => emit('progress', {phase, pct});
  const numeric = (a,b) => a-b;
  const demand = (test, message) => { if (!test) throw new Error(message); };
  function symmetric(rows) {
    demand(Array.isArray(rows) && rows.length && rows.length<=250000, '需要包含 1 至 250,000 个节点的关系表。');
    const n = rows.length, sets = Array.from({length:n}, ()=>new Set());
    let rawLinks = 0, loops = 0;
    for (let i=0;i<n;i++) {
      const row = rows[i];
      demand(Array.isArray(row) || row instanceof Uint32Array, '请提供整数邻接表。');
      for (const j of row) {
        demand(Number.isInteger(j) && j>=0 && j<n, '关系指向了不存在的节点。');
        rawLinks++;
        if (i===j) { loops++; continue; }
        sets[i].add(j); sets[j].add(i);
      }
    }
    return {adj:sets.map(s=>Array.from(s).sort(numeric)), rawLinks, loops};
  }
  function summarize({adj,rawLinks,loops}) {
    const n=adj.length, ids=adj.map((_,i)=>i);
    const d=adj.map(r=>r.length);
    const bins=[[0,0],[1,1],[2,3],[4,7],[8,15],[16,31],[32,63],[64,127],[128,null]].map(([min,max])=>({
      min,max,label:max===null?min+'+':min===max?String(min):min+'–'+max,count:0
    }));
    let nnz=0, triples=0;
    for(const k of d) {
      nnz+=k;
      triples+=k*(k-1)/2;
      bins.find(b=>b.max===null||k<=b.max).count++;
    }
    const visited=new Uint8Array(n), sizes=[];
    let giant=[];
    for(let i=0;i<n;i++) if(!visited[i]){
      const q=[i]; visited[i]=1;
      for(let a=0; a<q.length; a++) {
        for(const j of adj[q[a]]) if(!visited[j]) { visited[j]=1;q.push(j); }
      }
      sizes.push(q.length);
      if(q.length>giant.length) giant=q;
    }
    sizes.sort((a,b)=>b-a);
    // Orient all edges from smaller (degree,id) to larger. A triangle has
    // exactly one forward wedge whose two end vertices are also adjacent.
    const fw=adj.map((row,i)=>row.filter(j=>d[i]<d[j]||d[i]===d[j]&&i<j));
    const stamp=new Int32Array(n);
    let triangles=0;
    for(let i=0;i<n;i++){
      const token=i+1;
      for(const j of fw[i]) stamp[j]=token;
      for(const j of fw[i]) for(const k of fw[j]) if(stamp[k]===token) triangles++;
    }
    const stats={nodes:n,edges:nnz/2,nnz,rawLinks,loops,meanDegree:nnz/n,
      density:n>1?nnz/(n*(n-1)):0,bins,largest:sizes.slice(0,8),
      isolated:bins[0].count,components:sizes.length,triangles,triples,
      top:ids.sort((i,j)=>d[j]-d[i]||i-j).slice(0,12).map(id=>({id,degree:d[id]})),
      clustering:triples?3*triangles/triples:0,csrBytes:4*(n+1+nnz),denseBytes:4*n*n};
    return {adj,giant,stats};
  }
  function rng(seed) {
    let state=seed>>>0;
    return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  }
  function sample(g,size,seed) {
    const N=g.adj.length;
    if(size>=N) return {adj:g.adj,start:null,components:g.stats.components,selection:'all'};
    const n=Math.min(size,g.giant.length);
    const start=g.giant[Math.floor(rng(seed)()*g.giant.length)];
    const q=[start], rank=new Int32Array(N).fill(-1); rank[start]=0;
    for(let i=0; i<q.length && q.length<n; i++) {
      for(const j of g.adj[q[i]]) if(rank[j]<0){
        rank[j]=q.length; q.push(j);
        if(q.length===n) break;
      }
    }
    const adj=q.map(i=>g.adj[i].map(j=>rank[j]).filter(k=>k>=0).sort(numeric));
    return {adj,start,components:1,selection:'bfs'};
  }
  function pack(adj) {
    const n=adj.length, ptr=new Uint32Array(n+1);
    for(let i=0;i<n;i++) ptr[i+1]=ptr[i]+adj[i].length;
    const col=new Uint32Array(ptr[n]);
    for(let i=0;i<n;i++) col.set(adj[i],ptr[i]);
    return {ptr,col};
  }
  // These are separate kernels, not different names for the same loop.
  function viaCSR(ptr,col,x,y,D) {
    y.fill(0);
    for(let i=0,p=0; i+1<ptr.length; i++,p+=D){
      for(let k=ptr[i],stop=ptr[i+1];k<stop;k++){
        const q=col[k]*D;
        for(let d=0;d<D;d++) y[p+d]+=x[q+d];
      }
    }
  }
  function viaAdj(adj,x,y,D) {
    y.fill(0);
    for(let i=0,p=0; i<adj.length; i++,p+=D) {
      const row=adj[i];
      for(let k=0;k<row.length;k++) {
        const q=row[k]*D;
        for(let d=0;d<D;d++) y[p+d]+=x[q+d];
      }
    }
  }
  function viaDense(A,n,x,y,D) {
    // A true dense product, with all zero terms included. Never allocate
    // a dense n*n object for large n.
    y.fill(0);
    for(let i=0,p=0; i<n; i++,p+=D) {
      for(let j=0,q=0;j<n;j++,q+=D) {
        const a=A[i*n+j];
        for(let d=0;d<D;d++) y[p+d]+=a*x[q+d];
      }
    }
  }
  function median(values) {
    const a=values.slice().sort(numeric),k=a.length>>1;
    return a.length%2?a[k]:(a[k-1]+a[k])/2;
  }
  function result(method,ref) {
    let maxAbs=0,maxRel=0,checksum=0;
    for(let i=0;i<ref.length;i++){
      const val=method.output[i], diff=Math.abs(val-ref[i]);
      demand(Number.isFinite(val),'运算出现无效数值，请降低规模后重试。');
      maxAbs=Math.max(maxAbs,diff);
      maxRel=Math.max(maxRel,diff/Math.max(Math.abs(ref[i]),1e-8));
      checksum+=val;
    }
    const times=method.times;
    return {times,median:median(times),min:Math.min(...times),max:Math.max(...times),
      maxAbs,maxRel,checksum,repeats:method.repeats};
  }
  function run(message) {
    demand(graph,'请先加载语义网络。');
    const requestedSize=Number(message.size??2048),dim=Number(message.dim??16),
      rounds=Number(message.rounds??5), seed=Number(message.seed??42);
    demand(Number.isSafeInteger(requestedSize)&&requestedSize>=1,'节点数必须是正整数。');
    demand(Number.isInteger(dim)&&dim>=1&&dim<=64,'特征维数须为 1 至 64 的整数。');
    demand(Number.isInteger(rounds)&&rounds>=1&&rounds<=9,'轮次须为 1 至 9 的整数。');
    demand(Number.isSafeInteger(seed)&&seed>=0&&seed<=4294967295,'种子须为 0 至 4294967295 的整数。');
    notify('选取节点并构建诱导子图',3);
    const {adj,start,components,selection}=sample(graph,requestedSize,seed);
    const size=adj.length, {ptr,col}=pack(adj), nnz=col.length;
    const random=rng(seed), x=new Float32Array(size*dim);
    for(let i=0;i<x.length;i++) x[i]=2*random()-1;
    const methods=[];
    const add=(key,kernel)=>{
      const output=new Float32Array(x.length);
      methods.push({key,output,step:()=>kernel(output),times:[],repeats:1});
    };
    add('csr',y=>viaCSR(ptr,col,x,y,dim));
    add('adj',y=>viaAdj(adj,x,y,dim));
    const denseSkipped=size>2048 || message.dense===false;
    if(!denseSkipped){
      const A=new Float32Array(size*size);
      for(let i=0;i<size;i++) for(const j of adj[i]) A[i*size+j]=1;
      add('dense',y=>viaDense(A,size,x,y,dim));
    }
    notify('准备特征矩阵并预热各算法',10);
    function time(m) {
      const t=performance.now();
      for(let i=0;i<m.repeats;i++) m.step();
      return performance.now()-t;
    }
    for(const m of methods) {
      m.step(); m.step();
      // Batch short kernels to avoid sub-resolution samples. The adaptive
      // batch size is fixed across all recorded rounds for this method.
      while(time(m)<6 && m.repeats<32768) m.repeats*=2;
    }
    for(let r=0;r<rounds;r++){
      for(let k=0;k<methods.length;k++){
        const m=methods[(k+r)%methods.length];
        notify('第 '+(r+1)+' / '+rounds+' 轮 · '+({csr:'CSR',adj:'邻接表',dense:'稠密矩阵'})[m.key],
          18+Math.round((r+k/methods.length)/rounds*76));
        m.times.push(time(m)/m.repeats);
      }
    }
    notify('逐元素核验结果',95);
    const out={size,requestedSize,dim,rounds,seed,start,selection,components,nnz,edges:nnz/2,
      csrBytes:ptr.byteLength+col.byteLength,denseBytes:4*size*size,featuresBytes:x.byteLength,
      denseSkipped,csr:null,adj:null,dense:null};
    // Adjacency-list product is the common reference, including when
    // the dense method is intentionally omitted. CSR and dense are checked
    // across every output element using the same sorted summation order.
    for(const m of methods) out[m.key]=result(m,methods[1].output);
    notify('完成计算',100);
    emit('bench',out);
  }
  self.onmessage=({data:m})=>{
    try {
      if(m.type==='init'){
        graph=null;
        notify('汇总关系并合并重复连边',5);
        const all=summarize(symmetric(m.links));
        notify('计算语义网络的连通分量与三角形',55);
        demand(!m.tax||m.tax.length===m.links.length,'两张图的节点数不一致。');
        const tax=m.tax?summarize(symmetric(m.tax)).stats:null;
        graph=all;
        notify('统计完成',100);
        emit('stats',{all:all.stats,tax});
      } else if(m.type==='bench') run(m);
      else throw new Error('未知的计算请求。');
    } catch(e) { emit('error',{message:e.message||String(e)}); }
  };
})();
