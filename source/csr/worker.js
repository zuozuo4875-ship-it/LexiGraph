/* LexiGraph — local WordNet graph statistics.
 * Standalone Web Worker. All identities here are dense integer synset IDs.
 * No remote resources, graph weights or browser DOM required.
 */
'use strict';
(() => {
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
    let degreeSum=0, triples=0;
    for(const k of d) {
      degreeSum+=k;
      triples+=k*(k-1)/2;
      bins.find(b=>b.max===null||k<=b.max).count++;
    }
    const visited=new Uint8Array(n), sizes=[];
    for(let i=0;i<n;i++) if(!visited[i]){
      const q=[i]; visited[i]=1;
      for(let a=0; a<q.length; a++) {
        for(const j of adj[q[a]]) if(!visited[j]) { visited[j]=1;q.push(j); }
      }
      sizes.push(q.length);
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
    return {nodes:n,edges:degreeSum/2,rawLinks,loops,meanDegree:degreeSum/n,
      density:n>1?degreeSum/(n*(n-1)):0,bins,largest:sizes.slice(0,8),
      isolated:bins[0].count,components:sizes.length,triangles,triples,
      top:ids.sort((i,j)=>d[j]-d[i]||i-j).slice(0,12).map(id=>({id,degree:d[id]})),
      clustering:triples?3*triangles/triples:0};
  }
  self.onmessage=({data:m})=>{
    try {
      demand(m.type==='init','未知的统计请求。');
      notify('汇总全部关系并合并重复连边',5);
      const all=summarize(symmetric(m.links));
      notify('统计分类层级图的连通分量与三角形',55);
      demand(!m.tax||m.tax.length===m.links.length,'两张图的节点数不一致。');
      const tax=m.tax?summarize(symmetric(m.tax)):null;
      notify('统计完成',100);
      emit('stats',{all,tax});
    } catch(e) { emit('error',{message:e.message||String(e)}); }
  };
})();
