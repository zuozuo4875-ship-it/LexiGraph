"""Build local supplementary research metadata from WordNet and SimLex."""
from pathlib import Path
import zipfile, json, gzip, hashlib, urllib.request, io
p=Path(__file__).resolve().parent.parent
def load(f):return json.loads((p/f).read_bytes())
s=json.loads(gzip.decompress((p/'payload.gz').read_bytes()))['s']
o=load('wn/offsets.json')
z=zipfile.ZipFile(p/'wn/wordnet.zip')
tag=[0]*len(s);mass=[0]*len(s);total={'n':0,'v':0}
for l in z.read('wordnet/index.sense').splitlines():
 key,offset,num,cnt=l.decode().split()
 pos={'1':'n','2':'v'}.get(key.rsplit('%',1)[1][0])
 if pos:tag[o[offset+'-'+pos]]+=int(cnt)
for i,r in enumerate(s):
 if r[1] not in total:continue
 seen=set();stack=[i];weight=1+tag[i];total[r[1]]+=weight
 while stack:
  t=stack.pop()
  if t in seen:continue
  seen.add(t);mass[t]+=weight
  stack.extend(j for k,j,*_ in s[t][5] if k in ('@','@i'))
assert max(mass)==total['n']
f=p/'benchdata/simlex.zip';f.parent.mkdir(exist_ok=True)
if not f.exists():f.write_bytes(urllib.request.urlopen('https://fh295.github.io/SimLex-999.zip',timeout=50).read())
assert hashlib.sha256(f.read_bytes()).hexdigest()=='30f40eb18f41b08b65dfbc328f473e8b69ba444b1c9d053c1adde2324fc76315'
raw=zipfile.ZipFile(f).read('SimLex-999/SimLex-999.txt').decode().splitlines()[1:]
pairs=[[a,b,c.lower(),float(d)] for a,b,c,d,*_ in (l.split('\t') for l in raw)]
assert len(pairs)==999
data={'taxonomy':load('mathwn/extra.json'),'mass':mass,'tags':tag,'total':total,'gold':pairs}
(p/'r2/ext.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
print(total,sum(tag))
