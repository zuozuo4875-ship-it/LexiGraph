"""Assemble the static application. Python 3.10+, no third-party dependencies."""
import base64,html,sys,json,gzip,re
from pathlib import Path
p=Path(__file__).resolve().parent
def read(rel):return (p/rel).read_text(encoding='utf-8')
def write(rel,data):(p/rel).write_bytes(data.encode('utf-8'))
def extract(path):
 h=path.read_text(encoding='utf-8')
 return base64.b64decode(h.split('id="payload">',1)[1].split('</script>',1)[0].strip(),validate=True)
cache=p/'research.gz'
release=p.parent/'LexiGraph-Research.html'
if '--from-html' in sys.argv:
 # Compare the UI byte-for-byte with the original payload, independent of
 # the gzip headers left by a previous --data rebuild on another platform.
 payload=extract(release)
elif '--data' not in sys.argv and (cache.exists() or release.is_file()):
 payload=cache.read_bytes() if cache.exists() else extract(release)
 if not cache.exists():cache.write_bytes(payload)
else:
 if (p/'upload/LexiGraph.html').is_file():
  d=json.loads(gzip.decompress(extract(p/'upload/LexiGraph.html')))
 else:
  d=json.loads(gzip.decompress((p/'payload.gz').read_bytes()))
 d['extra']=json.loads(read('r2/ext.json'))
 assert len(d['s'])==len(d['extra']['mass'])==117659
 payload=gzip.compress(json.dumps(d,ensure_ascii=False,separators=(',',':')).encode(),6,mtime=0)
 cache.write_bytes(payload)
base='r2/app/';res='r2/suite/'
t=read(base+'layout.html')
js=['mathwn/sim.js','orbit/orbit.js']+[base+s+'.js' for s in ['land','base','graph','dictionary','detail','events']]+[res+s+'.js' for s in ['core','compare','near','batch','paired','network','journal','end']]+[base+'io.js']
script='\n'.join(read(f) for f in js)
assert '</script' not in script.lower()
t=t.replace('/*STYLE*/','\n'.join(read(f) for f in [base+'style.css',res+'lab.css',res+'network.css',base+'graph.css'])).replace('/*SCRIPT*/',script)
t=t.replace('@@NETWORK@@',read('csr/worker.js'))
t=t.replace('@@NOTICES@@','\n\n'.join(read(k) for k in ['r2/SOURCES.txt','wn/LICENSE.txt','zh/LICENSE.txt','zh/NOTICES.txt']))
t=t.replace('@@DATA@@',base64.b64encode(payload).decode())
dictionary=p/'zh/dictionary.gz'
island='<script type="application/octet-stream" id="lexiconZh">'+base64.b64encode(dictionary.read_bytes()).decode()+'</script>'
t=t.replace('<script type="application/octet-stream" id="payload">',island+'\n<script type="application/octet-stream" id="payload">')
write('LexiGraph-Research.html',t)
