from pathlib import Path
import json,gzip,sys
here=Path(__file__).resolve().parent
def load(name):return json.loads((here/name).read_text(encoding='utf-8'))
import subprocess
for script in ("wn/build.py","zh/build.py"):
 subprocess.run([sys.executable,script],cwd=here,check=True)
data=here/'payload.gz'
def combine():
 d=json.loads(gzip.decompress((here/'wn/data.json.gz').read_bytes()))
 o=load('wn/offsets.json');zh={o[k]:v for k,v in load('zh/map.json').items() if k in o}
 labels=load('r2/app/supplement.json')
 for i,s in enumerate(d['s']):
  if s[0] in labels:zh[i]=list(dict.fromkeys([labels[s[0]]]+zh.get(i,[])))
 d['z']=[zh.get(i) for i in range(len(d['s']))]
 print('Coverage:',len(zh),'| source and glossary')
 data.write_bytes(gzip.compress(json.dumps(d,ensure_ascii=False,separators=(',',':')).encode(),6,mtime=0))
combine()
for parts in (['mathwn/build.py'],['r2/prepare.py'],['assemble.py','--data']):
 subprocess.run([sys.executable,*parts],cwd=here,check=True)
