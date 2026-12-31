"""End-to-end release checks. Python Playwright with installed Chromium. Run from package root."""
import os,sys,json,csv,math,xml.etree.ElementTree as ET
from pathlib import Path
from playwright.sync_api import sync_playwright
ref=json.loads(Path(__file__).with_name('mathwn').joinpath('paired.json').read_text(encoding='utf-8'))['groups']
url=Path('LexiGraph-Research.html').resolve().as_uri()
out=Path('qa');out.mkdir(exist_ok=True)
errors=[];network=[]
with sync_playwright() as pl:
 b=pl.chromium.launch(executable_path=os.environ.get('BROWSER'),args=['--disable-gpu'])
 p=b.new_page(offline=True,accept_downloads=True,locale='zh-CN',viewport={'width':1440,'height':900})
 p.set_default_timeout(5500)
 p.on('pageerror',lambda e:errors.append(str(e)[:240]))
 p.on('request',lambda r:network.append(r.url[:100]) if r.url.startswith(('http://','https://')) else None)
 def click(s):p.locator(s).first.click()
 def tab(t):click('[data-page="'+t+'"]')
 def txt(s='#lab'):return p.locator(s).first.inner_text()
 def sel(s,x):p.select_option('#'+s,x)
 def shot(f):p.wait_for_timeout(500);p.screenshot(path=out/(f+'.png'))
 def ok():assert not errors and not network,(errors,network)
 def dl(s,name):
  with p.expect_download() as download:click(s)
  dest=out/name;download.value.save_as(dest)
  assert dest.stat().st_size>80
  return dest
 def capture(name):return json.loads(dl('#export',name+'.json').read_bytes())
 def snap():click('[data-snap]')
 def checkrows(f,n):
  with open(f,encoding='utf-8-sig',newline='') as fp:
   rows=list(csv.reader(fp));assert len(rows)==n+1 and all(len(r)==len(rows[0]) for r in rows)
 try:
  p.goto(url);p.wait_for_selector('#busy[hidden]',state='attached',timeout=15000)
  p.wait_for_timeout(500)
  if 'paironly' not in sys.argv:
   click('#export')
   g=ET.parse(dl('[data-ext=graphml]','forest.graphml'))
   assert len(g.findall('.//{*}node'))==17 and len(g.findall('.//{*}edge'))==16
   click('#spaceBtn');p.wait_for_timeout(500)
   p.mouse.move(487,470);p.mouse.down();p.mouse.move(640,540,steps=8);p.mouse.up()
   click('#export');assert dl('[data-ext=png]','space.png').read_bytes()[:4]==b'\x89PNG'
   tab('pair');click('#pview [data-key=near]');p.wait_for_selector('#nearCSV',timeout=17000)
   near=capture('neighbors');assert near['data']['candidates']==82114 and len(near['data']['rows'])==15
   print('Nearest dog senses:',[e['synset'] for e in near['data']['rows']][:5]);shot('near')
   sel('nearPool','peers');sel('nearK','5');p.wait_for_selector('#nearCSV',timeout=17000);checkrows(dl('#nearCSV','peers.csv'),5)
   click('[data-anchor="walk.v.01"]');p.wait_for_selector('#nearCSV',timeout=15000)
   click('[data-match]');assert '连接路径' in txt()
   click('[data-example-pair="0"]');r=capture('example')
   assert r['data']['distance']==4 and abs(r['data']['lin']-.789035)<1e-6
   click('[data-at="1"]');assert 'canine' in txt('#stepInfo')
   ET.parse(dl('#pathOut','route.svg'));snap()
   click('[data-example-pair="3"]');assert '11 类' in txt() and '反义词' in txt('#stepInfo')
   click('.fullfilter summary');click('[data-edge=ant]');assert '10 类' in txt()
   click('[data-example-pair="1"]');assert '0 条边' in txt()
   p.fill('#inA','dog.n.01');p.press('#inA','Enter')
   p.fill('#inB','cat.n.01');p.press('#inB','Enter')
   assert '4 条边' in txt()
   click('#swapPair');assert p.input_value('#inA')=='cat'
   click('#hm [data-i="0"][data-j="0"]')
   click('#method');click('#dismiss');sel('chooseIC','tagged');ok()
   print('PASS map 3D, picker, SVG, IC, path masking and matrix')
   tab('batch');sel('chooseIC','intrinsic');assert '703' in txt()
   click('#ciGo');p.wait_for_function("!document.getElementById('ciGo')",timeout=15000)
   print(txt('#ciBox'));snap();base=capture('baseline')
   checkrows(dl('#csvResults','baseline.csv'),999)
   sel('scope','a');assert '111' in txt() and '0.0%' in txt()
   sel('scope','all');sel('policy','max');assert '810' in txt()
   sel('policy','first');click('#pgMore');p.fill('#needle','bird');assert 'bird' in txt('#rows')
   click('#rows [data-row]');assert '双词比较' in txt();tab('batch')
  else:tab('batch')
  click('#bview [data-key=paired]')
  for key in ['v','n','all']:
   sel('scope',key);s=ref[key];r=capture('paired-'+key)['data']
   assert s['common']==r['common']
   for arm in r['arms']:
    d=s['runs'][arm['pol']+'_'+arm['ic']]
    assert d['validBeforeIntersection']==arm['available']
    for score,values in arm['scores'].items():
     for k,k2 in [('r','pearson'),('rho','spearman')]:
      assert abs(values[k]-d['metrics'][score][k2])<1e-12,(key,score,k,values[k],d['metrics'][score][k2])
  print('PASS 120 correlations on shared samples, all/n/v')
  if 'paironly' in sys.argv:sys.exit()
  click('#diffCI');p.wait_for_selector('#diffRange',timeout=16000)
  print(txt('#diffRange'));shot('common');snap();checkrows(dl('#sameOut','paired.csv'),3996)
  click('[data-comp="2"]');assert '双词比较' in txt()
  tab('batch');click('#bview [data-key=eval]');click('#csvIn')
  p.fill('#pairText','dog,cat,q,0');click('#importOK');assert '检查' in txt('#importWarning')
  p.fill('#pairText','word1,word2,pos,score\n"dog",cat,n,5\ncar,automobile,n,9\nwet,dry,a,0\n=unknown,run,,\nchair,table,n,');click('#importOK')
  d=capture('custom')['data'];assert [d[x] for x in ['count','valid','rated']]==[5,3,2]
  assert "'=unknown" in dl('#csvResults','custom.csv').read_text(encoding='utf8')
  snap();click('#bview [data-key=paired]');assert '2 / 5' in txt()
  click('#bview [data-key=matrix]');p.fill('#multiText','dog, cat, unknownxyz');click('#matrixRun');assert '未找到' in txt('#matErr')
  p.fill('#multiText','dog.n.01,cat.n.01,wet.a.01,cat.n.01');click('#matrixRun')
  checkrows(dl('#matCsv','matrix.csv'),4);snap()
  mat=capture('matrix')['data']['matrix'];assert mat[1][3]==1 and mat[0][2] is None
  click('[data-u="2"][data-v="0"]');ok();print('PASS imports, matrix, CSV and bootstrap')
  tab('net');p.wait_for_selector('#nwCSV',timeout=18000);assert '183,789' in txt('.kpis')
  assert p.locator('[data-page]').count()==5
  comparison=capture('network')['data']['comparison']
  expected=[['词义节点',117659,117659,0],['无向边',97666,183789,86123],
            ['孤立节点',22002,1009,-20993],['连通分量',22318,1377,-20941]]
  assert comparison['rows'][:4]==expected
  report=dl('#nwContrastCSV','comparison.csv')
  checkrows(report,7)
  with report.open(encoding='utf-8-sig',newline='') as fp:
   rows=list(csv.reader(fp))
   assert rows[0]==comparison['columns']
   assert rows[1:5]==[list(map(str,r)) for r in expected]
  snap();shot('network')
  click('#nwScale [data-key=log]');click('#nwKind [data-key=tax]');assert '97,666' in txt('.kpis')
  assert capture('taxonomy')['data']['comparison']==comparison
  dl('#nwCSV','network.csv');snap()
  print('PASS both projections and matched-node comparison CSV')
  tab('log');p.fill('[data-note="0"]','固定节点数，比较关系范围')
  log=dl('#saveLog','book.json');assert len(json.loads(log.read_bytes())['records'])==7
  click('[data-remove="0"]');click('#undoR');p.reload();p.wait_for_selector('#busy[hidden]',state='attached',timeout=15000);tab('log')
  assert p.locator('[data-note="0"]').input_value()=='固定节点数，比较关系范围'
  p.evaluate("localStorage.clear()");p.reload();p.wait_for_selector('#busy[hidden]',state='attached',timeout=15000);tab('log')
  p.set_input_files('#logFile',log);p.wait_for_selector('[data-replay="6"]');shot('journal')
  click('[data-replay="4"]');p.wait_for_selector('#diffRange',timeout=20000);print('Replayed',txt('#diffRange'))
  assert '703 / 999' in txt()
  tab('log');click('[data-replay="3"]');assert 'wet' in txt()
  tab('log');click('[data-replay="0"]');assert '97,666' in txt('.kpis')
  tab('log');click('[data-replay="1"]');assert '183,789' in txt('.kpis')
  tab('log')
  legacy=dict(json.loads(log.read_bytes())['records'][0],tab='bench',name='旧版实验',
              params=dict(size=256,dim=8,rounds=3,seed=42),data={})
  p.set_input_files('#logFile',dict(name='old.json',mimeType='application/json',buffer=json.dumps(legacy).encode()))
  p.wait_for_selector('[data-replay="7"]')
  assert '历史记录' in txt() and not p.locator('[data-replay="0"]').is_visible()
  assert json.loads(dl('[data-single="0"]','old-export.json').read_bytes())==legacy
  print('PASS local storage, restore, undo, replay and read-only legacy data')
  for w,h in [(1920,1080),(1366,768),(390,844)]:
   p.set_viewport_size({'width':w,'height':h})
   for x in ['log','pair','batch','net','map']:
    tab(x);p.wait_for_timeout(120)
    assert p.evaluate('document.body.scrollWidth<=innerWidth+1 && document.querySelector("#labBody").scrollWidth<=innerWidth+1'),(w,x)
  for page,selector in [('matrix','#matrixRun'),('paired','#sameOut'),('near','#nearCSV')]:
   p.goto(url+'?page='+page)
   p.wait_for_selector(selector,timeout=20000)
  ok();print('PASS viewport checks, deep links and strictly offline requests')
 finally:
  print('Errors',errors,'network',network)
  if sys.exc_info()[0]:p.screenshot(path=out/'error.png')
  b.close()
