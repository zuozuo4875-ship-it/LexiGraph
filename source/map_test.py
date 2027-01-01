from playwright.sync_api import sync_playwright
from pathlib import Path
import sys,time,re,os,json
out=Path('qa')/'map'
out.mkdir(exist_ok=True,parents=True)
def run(p,mobile=False):
 b=p.chromium.launch(executable_path=os.environ.get('BROWSER'),args=['--no-sandbox','--disable-gpu'])
 page=b.new_page(viewport=dict(width=390,height=844) if mobile else dict(width=1366,height=768),has_touch=mobile,offline=True,locale='zh-CN',accept_downloads=True)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 u=Path('LexiGraph-Research.html').absolute().as_uri()
 page.goto(u);page.wait_for_selector('#busy[hidden]',state='attached',timeout=10000);page.wait_for_timeout(700)
 def js(s):return page.evaluate('()=>'+s)
 def check():
  assert js('nodes.every(x=>[x.x,x.y,x.r].every(Number.isFinite))')
  assert js('nodes.slice(1).every(n=>adjacent(byID(n.par).id,byID(n.par).w).some(e=>n.p===e.p&&e.id===n.id&&n.w===e.w&&e.k===n.k))')
  assert js("nodes.length===document.querySelectorAll('.node').length")
  assert not errors,errors
 def click(s):page.locator(s).first.click(timeout=2500)
 def find(s):page.fill('#query',s);page.press('#query','Enter');page.wait_for_timeout(450);check()
 check()
 if mobile:
  click('#fold');page.wait_for_timeout(250)
  assert js("info.classList.contains('open')")
  click('#fold');find('bank');click('#after');check()
  click('#filter');click('#defaults');click('#done');check()
  page.screenshot(path=out/('mobdemo.png'));print('small OK',errors);b.close();return
 print('data',js('[S.length,keys.length,cnKeys.length,nodes.length]'))
 click('#save');click('#book');assert js('bookmarks.length===1')
 click('#book');click('[data-d="1"]');check()
 click('[data-d="3"]');check()
 click('[data-d="2"]')
 click('#filter');click('[data-relation="syn"]');assert js("!nodes.some(n=>n.k==='syn')")
 click('#every');click('#done');check()
 click('#home');page.wait_for_timeout(900)
 rect=page.locator('.node').nth(2).bounding_box();x=rect['x']+rect['width']/2;y=rect['y']+rect['height']/2
 page.mouse.move(x,y);page.wait_for_timeout(400);assert js("!document.querySelector('#tooltip').hidden")
 page.mouse.down();page.mouse.move(x+23,y+30,steps=6);page.mouse.up();assert js('nodes[2].pinned')
 page.mouse.wheel(0,-230);page.wait_for_timeout(200);assert js('!autoFit')
 click('#fit');click('#redo');page.wait_for_timeout(800)
 page.locator('[aria-label^="tree "]').dblclick();page.wait_for_timeout(700);assert js("root().w==='tree'")
 click('#prev');assert js("root().w==='forest'")
 click('#next');assert js("root().w==='tree'")
 click('#prev');click('#more');check()
 find('bank');click('#after');check();assert js("root().w==='bank'&&S[root().id][0].startsWith('depository')")
 click('#senses');page.screenshot(path=out/('sense.png'));click('#popup .choice');check()
 find('汽车');assert js("root().w==='car'")
 find('dogs');print('dogs',js("root().w"))
 for term in ['银行','largest','ran','wet.a.01','good.a.01','dog','cat','rain forest','chair','snore.v.01','run.v.01','go','apple','red','blue','热','happy','dog.n.01','forest']:
  find(term)
  print(term,js('[root().w, S[root().id][0], nodes.length]'))
  if term in ['dog','chair','wet.a.01']:page.screenshot(path=out/(term+'.png'))
 page.fill('#query','xyzzyzzyyzy');assert js("matches.length===0");page.press('#query','Escape')
 click('#help');click('[data-jump="wet.a.01"]');check()
 click('#language');assert js('!bilingual')
 click('#language');click('#home')
 for ext in ['json','csv','png','svg']:
  click('#export')
  with page.expect_download(timeout=5000) as dl:click('[data-ext='+ext+']')
  dl.value.save_as(out/('output.'+ext))
  assert os.path.getsize(out/('output.'+ext))>350
 check()
 click('#book');click('#popup .square');assert js('bookmarks.length===0')
 print('desktop OK',errors);b.close()
with sync_playwright() as p:
 run(p);run(p,True)
