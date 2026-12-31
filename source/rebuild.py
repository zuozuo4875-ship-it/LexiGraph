"""Rebuild every derived field from the bundled offline WordNet, tags and scores.
No third-party dependencies. Place inside source/. Use --check for JS cross-tests.
"""
import argparse, base64, gzip, json, os, subprocess, sys, tempfile
from pathlib import Path
root = Path(__file__).resolve().parent
os.chdir(root)
from mathwn.build import analyze
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--html',type=Path,default=root.parent/'LexiGraph-Research.html')
parser.add_argument('--check',action='store_true',help='Also run the Node.js 18+ and Python cross-tests.')
args=parser.parse_args()
cache=base64.b64decode(args.html.read_text(encoding='utf-8').split('id="payload">',1)[1].split('</script>',1)[0].strip(),validate=True)
data=json.loads(gzip.decompress(cache))
s=data['s']
extra=data.pop('extra')
def dump(x):
    return json.dumps(x,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
def run(*argv):
    subprocess.run(argv,check=True)
Path('payload.gz').write_bytes(gzip.compress(dump(data),6,mtime=0))
Path('wn/data.json.gz').write_bytes(Path('payload.gz').read_bytes())
tax=analyze(s)
assert tax['axes']==extra['taxonomy']['axes']
for k in ['depth','count']:assert tax[k]==extra['taxonomy'][k]
for p,values in tax['ic'].items():
    for n,w in values.items():assert abs(w-extra['taxonomy']['ic'][p][str(n)])<1e-12
# Propagate each weight upward only once per reachable ancestor.
total={'n':0,'v':0};mass=[0]*len(s)
for i,row in enumerate(s):
    if row[1] not in total:continue
    weight=extra['tags'][i]+1;total[row[1]]+=weight
    seen=set();stack=[i]
    while stack:
        u=stack.pop()
        if u in seen:continue
        seen.add(u);mass[u]+=weight
        stack.extend(t for k,t,*_ in s[u][5] if k in ('@','@i'))
assert mass==extra['mass'] and total==extra['total']
extra.update(taxonomy=tax,mass=mass,total=total)
Path('research.gz').write_bytes(cache)
Path('r2/ext.json').write_bytes(dump(extra))
Path('mathwn/extra.json').write_bytes(dump(tax))
print('Checked taxonomy, masses and indices for', len(s),'synsets.')
run(sys.executable,'assemble.py','--data')
if args.check:
    for script in ('verify','simlex'):
        run(sys.executable,'mathwn/'+script+'.py')
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        run(sys.executable,'mathwn/paired.py','--html','LexiGraph-Research.html','--out',folder/'paired.json')
        a,b=[json.loads(f.read_text(encoding='utf8')) for f in [folder/'paired.json',Path('mathwn/paired.json')]]
        assert a['sourceRowsSHA256']==b['sourceRowsSHA256']
        for p,x in a['groups'].items():
            y=b['groups'][p];assert x['common']==y['common']
            for k,z in x['runs'].items():
                for t,m in z['metrics'].items():
                    for typ,w in m.items():assert abs(w-y['runs'][k]['metrics'][t][typ])<1e-12
        results=folder/'test.json'
        with results.open('wb') as out:subprocess.run(['node','csr/test.cjs'],stdout=out,check=True)
        run(sys.executable,'csr/check.py','wn/data.json.gz',results)
    print('Passed numerical cross-checks.')
