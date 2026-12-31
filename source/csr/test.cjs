/* Reproducible Node.js smoke tests. No npm packages needed.
 * Use `node test.cjs [path/to/data.json.gz]`. One JSON object is printed
 * to stdout, containing both network summaries.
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
run({type:'unknown'},'error');
run({type:'init',links:[]},'error');
run({type:'init',links:[[]],tax:[[],[]]},'error');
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
const single=run({type:'init',links:[[0]],tax:[[]]},'stats');
assert.equal(single.all.isolated,1);
assert.equal(single.all.density,0);
assert.equal(single.all.clustering,0);
assert.equal(single.tax.loops,0);
const archive=process.argv[2]||path.resolve(__dirname,'../wn/data.json.gz');
const {s}=JSON.parse(zlib.gunzipSync(fs.readFileSync(archive)));
const stats=run({type:'init',links:s.map(row=>row[5].map(p=>p[1])),
  tax:s.map(row=>row[5].filter(p=>['@','@i'].includes(p[0])).map(p=>p[1]))},'stats');
assert.equal(stats.all.nodes,stats.tax.nodes);
assert.ok(stats.all.edges>=stats.tax.edges);
assert.ok(stats.all.components<=stats.tax.components);
assert.ok(stats.all.isolated<=stats.tax.isolated);
process.stdout.write(JSON.stringify({stats},null,2));
