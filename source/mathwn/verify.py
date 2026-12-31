"""Independent reference for sim.js. Requires Python 3.10+ and Node 18+ only.

Counts are independently computed by unioning descendants downward.
Depth is recomputed by topological propagation from taxonomy roots.
All comparisons use the unmodified WordNet 3.0 data and default IC.
"""
import argparse
import collections
import functools
import gzip
import json
import math
import random
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument('payload', type=Path, nargs='?', default=next((x for x in [HERE.parent / 'payload.gz', HERE.parent / 'wn/data.json.gz'] if x.exists()), HERE.parent / 'payload.gz'))
ap.add_argument('--extra', type=Path, default=HERE / 'extra.json')
args = ap.parse_args()
with gzip.open(args.payload, 'rt', encoding='utf-8') as src:
    payload = json.load(src)
    S,W = payload['s'],payload['w']
meta = json.loads(args.extra.read_text(encoding='utf-8'))
ids = {row[0]: i for i,row in enumerate(S)}
axes = {p: [i for i,r in enumerate(S) if r[1] == p] for p in 'nv'}
tax = axes['n'] + axes['v']
# Build the inverse from the definitive @/@i edges, as a native ~
# pointer for inhibit.v.04 in WordNet 3.0 is not an exact inverse.
up = {i:{j for t,j,_,_ in S[i][5] if t in ('@','@i')} for i in tax}
down = {i:set() for i in tax}
for i, parents in up.items():
    for parent in parents:
        down[parent].add(i)
order = []
incoming = {i: len(up[i]) for i in tax}
q = collections.deque(i for i in tax if not incoming[i])
depth = {i: 1 for i in tax}
while q:
    i = q.popleft()
    order.append(i)
    for t in down[i]:
        depth[t] = max(depth[t], depth[i] + 1)
        incoming[t] -= 1
        if incoming[t] == 0:
            q.append(t)
assert len(order) == len(tax)
desc, IC = {}, {}
for i in reversed(order):
    desc[i] = {i}
    for j in down[i]:
        desc[i].update(desc[j])
    n = len(axes[S[i][1]])
    IC[i] = -math.log(len(desc[i]) / n)
    assert meta['depth'][i] == depth[i] and meta['count'][i] == len(desc[i])
    assert abs(meta['ic'][S[i][1]][str(len(desc[i]))] - IC[i]) < 1e-12
del desc
maxdepth = {p: max(map(depth.get, idx)) for p, idx in axes.items()}
for p, idx in axes.items():
    assert meta['axes'][p] == {'n':len(idx), 'D':maxdepth[p],
                               'roots':sum(not up[i] for i in idx)}

# Independent ascent by recursion over parent subproblems, not JS BFS.
@functools.lru_cache(None)
def distances(i):
    m = {i:0}
    for t in up[i]:
        for ancestor, steps in distances(t).items():
            m[ancestor] = min(1 + steps, m.get(ancestor, float('inf')))
    return m


def reference(i,j):
    pos = S[i][1]
    if pos not in axes or S[j][1] != pos:
        return None
    a,b = distances(i), distances(j)
    both = set(a) & set(b)
    if not both:
        return None
    D = maxdepth[pos]
    L = min(both, key=lambda x:(-depth[x], a[x]+b[x], x))
    M = min(both, key=lambda x:(-IC[x], -depth[x], a[x]+b[x], x))
    via = min(both, key=lambda x:(a[x]+b[x], -depth[x], x))
    d = a[via]+b[via]
    lch = -math.log((d+1)/(2*D))
    res = IC[M]
    lin = 1 if i == j else 2*res/(IC[i]+IC[j])
    return dict(distance=d, path=1/(d+1), lch=lch, lchNorm=lch/math.log(2*D),
                wup=2*depth[L]/(2*depth[L]+a[L]+b[L]),
                depthA=depth[L]+a[L], depthB=depth[L]+b[L], depthL=depth[L],
                icA=IC[i], icB=IC[j], icL=res, res=res, lin=lin,
                lcs=L, mica=M, via=via, maxDepth=D, maxDepthA=depth[i], maxDepthB=depth[j])


if __name__ == "__main__":
    examples = [
        ('dog.n.01','cat.n.01'), ('dog.n.01','wolf.n.01'),
        ('dog.n.01','car.n.01'), ('dog.n.01','entity.n.01'),
        ('dog.n.01','domestic_animal.n.01'), ('chair.n.01','seat.n.03'),
        ('car.n.01','car.n.01'), ('entity.n.01','entity.n.01'),
        ('bank.n.01','depository_financial_institution.n.01'),
        ('run.v.01','walk.v.01'), ('walk.v.01','stroll.v.01'),
        ('sleep.v.01','snore.v.01'), ('good.a.01','bad.a.01'),
        ('dog.n.01','walk.v.01'), ('paris.n.01','national_capital.n.01'),
    ]
    pairs = [(ids[a], ids[b]) for a,b in examples]
    rand = random.Random(20261231)
    for p, idx in axes.items():
        pairs.extend((rand.choice(idx), rand.choice(idx)) for _ in range(700))
        pairs.extend((i,i) for i in rand.sample(idx, 12))
        nonroot = [i for i in idx if up[i]]
        for child in rand.sample(nonroot, 90):
            parent = rand.choice(sorted(up[child]))
            pairs.append((child, rand.choice(sorted(down[parent]))))
    # Deliberately find an example in which the shortest turn and deepest
    # ancestor or the most informative common ancestor differ.
    different = []
    for _ in range(5000):
        a,b = rand.choices(axes['n'], k=2)
        ref = reference(a,b)
        if len({ref['lcs'],ref['mica'],ref['via']}) > 1:
            different.append((a,b))
            if len(different) == 10:
                break
    assert different
    pairs.extend(different)
    script = (HERE/'sim.js').read_text(encoding='utf-8') + """
    const fs = require('node:fs'), zlib = require('node:zlib');
    const S = JSON.parse(zlib.gunzipSync(fs.readFileSync(process.argv[2]))).s;
    const extra = JSON.parse(fs.readFileSync(process.argv[3]));
    const pairs = JSON.parse(fs.readFileSync(0,'utf8'));
    Sim.init(S, extra);
    const result = pairs.map(([a,b]) => {
      const r = Sim.pair(a,b), rev = Sim.pair(b,a);
      if (r.route.join(',') !== rev.route.reverse().join(',')) throw Error('route not symmetric');
      for(const metric of ['path','wup','res','lin','lch','lchNorm','distance','lcs','mica','via']){
        if(r[metric]!==rev[metric]) throw Error('asymmetry in '+metric);
      }
      return [r,[...Sim.ancestors(a)]];
    });
    const v = S.map((s,i)=>extra.depth[i] ? extra.depth[i]:null);
    Sim.init(S,{...extra,ic:v});
    for(const [a,b] of pairs) {
      const r=Sim.pair(a,b);
      if(!r.reason && r.res!==r.depthL)throw Error('IC switch not applied');
    }
    Sim.init(S,extra);
    if (Sim.pair(...pairs[0]).icL!==result[0][0].icL)throw Error('IC reset failed');
    if (!Sim.pair(-1,0).reason || !Sim.pair(null,0).reason)throw Error('id guard failed');
    process.stdout.write(JSON.stringify(result));
    """
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'run.cjs'
        path.write_text(script, encoding='utf-8')
        result = json.loads(subprocess.check_output(
            ['node',str(path),str(args.payload),str(args.extra)],input=json.dumps(pairs).encode()))
    assert len(pairs)==len(result)
    valid = 0
    for k, ((i,j),(actual,anc)) in enumerate(zip(pairs, result)):
        ref = reference(i,j)
        assert dict(anc) == (distances(i) if i in up else {})
        if ref is None:
            assert actual['reason'] and not actual['route']
            assert all(actual[m] is None for m in ('path','lch','wup','res','lin','distance','lcs','mica','via'))
            continue
        valid += 1
        assert not actual['reason']
        for name,val in ref.items():
            assert abs(actual[name]-val)<1e-12,(i,j,name,actual[name],val)
        route = actual['route']
        assert route[0]==i and route[-1]==j and len(set(route))==len(route)==ref['distance']+1
        at = route.index(ref['via'])
        for t,(u,v) in enumerate(zip(route,route[1:])):
            assert v in (up[u] if t<at else down[u])
        if k<len(examples) or k==len(pairs)-1:
            print(S[i][0], S[j][0], '->', '/'.join(S[ref[z]][0] for z in ('via','lcs','mica')),
                  ' '.join(f'{ref[z]:.6f}' for z in ('path','wup','lch','res','lin')))
    print('Verified',len(tax),'taxonomy nodes and',len(pairs),'pairs, including',
          valid,'supported and',len(pairs)-valid,'unsupported or disconnected pairs.')
