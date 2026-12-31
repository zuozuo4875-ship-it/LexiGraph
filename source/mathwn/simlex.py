"""Independent SimLex-999 reference. Run with no arguments or pass the same
arguments as verify.py. LCH and its normalized variant are both reported.
"""
from collections import Counter
from math import log, isfinite
from statistics import correlation
import json
import verify as ref

path = ref.HERE.parent / 'r2/ext.json'
ext = json.loads(path.read_text(encoding='utf-8'))
gold = ext['gold']
assert len(gold)==999
measures = ['path','wup','lch','lchNorm','res','lin','resCorpus','linCorpus']


def ranks(vals):
    """Compute average ranks, including exact ties, starting at 1."""
    n = 0
    mapping = {}
    for value, count in sorted(Counter(vals).items()):
        mapping[value] = n + (count+1)/2
        n += count
    return list(map(mapping.get, vals))


def first(word,pos):
    options = ref.W.get(word.lower().replace('_',' '),[])
    return next((i for i in options if ref.S[i][1] == pos), None)


def corpus(i):
    return log(ext['total'][ref.S[i][1]]/ext['mass'][i])


def score(w1,w2,p):
    if p not in ('n','v'):
        return 'unsupportedPOS'
    a,b = first(w1,p),first(w2,p)
    if a is None or b is None:
        return 'unmatched'
    row = ref.reference(a,b)
    if row is None:
        return 'disconnected'
    common = set(ref.distances(a)).intersection(ref.distances(b))
    val = max(map(corpus, common))
    row['resCorpus'] = val
    row['linCorpus'] = 1 if a==b else 2*val/(corpus(a)+corpus(b))
    return row


rows = [(p, value, score(w1,w2,p)) for w1,w2,p,value in gold]
out = {}
for group in ('n','v','nv','a','all'):
    subset = [(v,r) for p,v,r in rows if group=='all' or p in group]
    invalid = Counter(r for _,r in subset if isinstance(r,str))
    supported = [(v,r) for v,r in subset if isinstance(r,dict)]
    stats = {}
    for m in measures:
        filtered = [(v,r[m]) for v,r in supported if r[m] is not None and isfinite(r[m])]
        rho = pearson = None
        if len(filtered) >= 2:
            human,model = zip(*filtered)
            rho = correlation(ranks(human), ranks(model))
            pearson = correlation(human,model)
        stats[m] = dict(n=len(filtered),spearman=rho,pearson=pearson)
    out[group] = dict(total=len(subset),valid=len(supported),excluded=dict(invalid),metrics=stats)
summary = ref.HERE/'simlex_summary.json'
summary.write_text(json.dumps(out,indent=2,allow_nan=False)+'\n',encoding='utf8',newline='\n')
for group in ('n','v','nv','a','all'):
    item = out[group]
    print(group,item['valid'],'/',item['total'],item['excluded'])
    if group in ['n','v','nv']:
        for m,r in item['metrics'].items():
            print(m,round(r['spearman'],7),round(r['pearson'],7))

# Cross-check the browser engine's full-precision pair values in both IC modes.
import subprocess
import tempfile
from pathlib import Path
check = (ref.HERE/'sim.js').read_text(encoding='utf-8') + """
const fs = require('node:fs'), zlib = require('node:zlib');
const {s:S,w:W} = JSON.parse(zlib.gunzipSync(fs.readFileSync(process.argv[2])));
const {taxonomy:t,gold,total,mass} = JSON.parse(fs.readFileSync(process.argv[3]));
const first=(word,p)=>(W[word.toLowerCase().replaceAll('_',' ')]||[]).find(i=>S[i][1]===p);
const ids=gold.map(([a,b,p])=>[first(a,p),first(b,p)]);
Sim.init(S,t);
const intrinsic=ids.map(([a,b])=>Sim.pair(a,b));
const table={n:{},v:{}};
for(let i=0;i<S.length;i++){
  const p=S[i][1];
  if(table[p])table[p][mass[i]]=Math.log(total[p]/mass[i]);
}
Sim.init(S,{...t,count:mass,ic:table});
const data=ids.map(([a,b],k)=>{
  const r=Sim.pair(a,b);
  if (!!r.reason!==!!intrinsic[k].reason)throw Error('eligibility mismatch');
  return r.reason?null:{...intrinsic[k],resCorpus:r.res,linCorpus:r.lin};
});
process.stdout.write(JSON.stringify(data));
"""
with tempfile.TemporaryDirectory() as folder:
    tmp = Path(folder)/'scores.cjs'
    tmp.write_text(check, encoding='utf8')
    js = json.loads(subprocess.check_output(['node',str(tmp),str(ref.args.payload),str(path)]))
assert len(js) == len(rows)
for actual, (_, _, expected) in zip(js, rows):
    if isinstance(expected,str):
        assert actual is None
        continue
    for m in measures:
        assert abs(actual[m] - expected[m]) < 1e-12
print('Both IC modes matched the independent reference for all 999 benchmark rows.')
