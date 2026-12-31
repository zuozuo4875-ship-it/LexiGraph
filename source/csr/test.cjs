/* Reproducible Node.js smoke tests. No npm packages needed.
 * Use `node test.cjs [path/to/data.json.gz]`. One JSON object is printed
 * to stdout; contains local timings, not a performance guarantee.
 */
'use strict';
const fs=require('node:fs'), zlib=require('node:zlib'),path=require('node:path');
const assert=require('node:assert/strict');
const messages=[];
globalThis.self={postMessage:m=>messages.push(m)};
require('./worker.js');
const run=(data,expected)=>{
  messages.length=0;
  self.onmessage({data});
  const m=messages.at(-1);
  assert.equal(m.type,expected,m.message);
  if(expected!=='error') {
    const p=messages.filter(m=>m.type==='progress').map(m=>m.pct);
    assert(p.length>0&&p.every((n,i)=>Number.isInteger(n)&&n>=0&&n<=100&&(!i||n>=p[i-1]))&&p.at(-1)===100);
  }
  return m;
};
const bench=(size,dim=8,rounds=3,seed=42)=>{
  const res=run({type:'bench',size,dim,rounds,seed},'bench');
  assert.equal(res.nnz,res.edges*2);
  assert.equal(res.featuresBytes,res.size*dim*4);
  assert.equal(res.csrBytes,(res.nnz+1+res.size)*4);
  assert.equal(res.denseBytes,res.size*res.size*4);
  assert.equal(res.denseSkipped,res.size>2048);
  assert.equal(res.dense===null,res.denseSkipped);
  for(const k of [res.csr,res.adj,res.dense].filter(Boolean)){
    assert.equal(k.times.length,rounds);
    assert(k.times.every(t=>t>=0&&Number.isFinite(t)));
    assert(k.median<=k.max&&k.median>=k.min);
    assert(k.maxRel===0&&k.maxAbs===0&&res.adj.checksum===k.checksum);
  }
  return res;
};
run({type:'bench',size:5},'error');
run({type:'init',links:[[2]]},'error');
const toy=run({type:'init',links:[[0,1,1,2],[2,0],[0,2,3],[],[4],[]]},'stats');
assert.equal(toy.all.nodes,6);
assert.equal(toy.all.components,3);
assert.deepEqual(toy.all.largest,[4,1,1]);
assert.equal(toy.all.rawLinks,10);
assert.equal(toy.all.isolated,2);
assert.equal(toy.all.triangles,1);
assert.equal(toy.all.triples,5);
assert.equal(toy.all.clustering,0.6);
assert.equal(toy.all.loops,3);
assert.equal(toy.all.edges,4);
assert.equal(toy.tax,null);
assert.equal(bench(5).size,4);
assert.equal(bench(6).size,6);
for(const m of [{dim:0},{size:0},{dim:65},{rounds:10},{seed:-1}]) run({type:'bench',...m},'error');
const archive=process.argv[2]||path.resolve(__dirname,'../wn/data.json.gz');
const {s}=JSON.parse(zlib.gunzipSync(fs.readFileSync(archive)));
const stats=run({type:'init',links:s.map(row=>row[5].map(p=>p[1])),
  tax:s.map(row=>row[5].filter(p=>['@','@i'].includes(p[0])).map(p=>p[1]))},'stats');
const small=bench(256), med=bench(2048,8,3,1234), big=bench(10000,32),full=bench(s.length,64);
const again=bench(256);
assert.equal(small.csr.checksum,again.csr.checksum);
assert.equal(small.start,again.start);
assert.equal(full.components,stats.all.components);
assert.equal(full.csrBytes,stats.all.csrBytes);
assert.equal(full.nnz,stats.all.nnz);
assert.equal(full.start,null);
process.stdout.write(JSON.stringify({stats,bench:[small,med,big,full]},null,2));
