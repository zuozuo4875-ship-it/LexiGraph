"""Run from project root. Requires Playwright with Chromium. Uses an ephemeral DB."""
import csv
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

BASE=Path(__file__).resolve().parents[1]
screens='--screens' in sys.argv
errors=[]


def browser_test(browser,url,tmp):
    def prepare(path=''):
        page=browser.new_page(viewport={'width':1440,'height':923},locale='zh-CN',accept_downloads=True)
        page.on('pageerror',lambda e:errors.append(str(e)[:160]))
        page.on('dialog',lambda d:d.accept())
        page.on('response',lambda r:errors.append(str(r.status)+' '+r.url[:80]) if r.status>=400 else None)
        page.set_default_timeout(9500)
        page.goto(url+path)
        return page

    def shot(page,name):
        page.wait_for_timeout(450)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),name
        if screens:
            page.screenshot(path=BASE/'docs'/(name+'.png'))

    p=prepare()
    try:
        p.wait_for_selector('#analyze');shot(p,'home')
        p.click('#mainnav a[href="#guide"]')
        expect(p.locator('.guideNav a')).to_have_count(6)
        p.click('[data-step="0"]')
        p.click('.guideNav a[href="#guide/lesk"]')
        with p.expect_download() as doc:
            p.click('#guideDownload')
        template=doc.value.path().read_text(encoding='utf-8')
        assert '消歧对照实验' in template and 'SHA-256' in template
        p.click('.guideNav a[href="#guide/bank"]')
        expect(p.locator('[data-step="0"]')).to_be_checked()
        p.click('#mainnav a[href="#study"]')
        p.click('#studyRun')
        expect(p.locator('#studyTable tbody tr')).to_have_count(36)
        expect(p.locator('#studyOverview')).to_contain_text('+50.0')
        p.select_option('#studyFilter','loss')
        expect(p.locator('#studyTable tbody tr')).to_have_count(2)
        assert 'mouse' in p.inner_text('#studyTable') and 'fly' in p.inner_text('#studyTable')
        shot(p,'study')
        with p.expect_download() as export:
            p.click('#studyCSV')
        with export.value.path().open(encoding='utf-8-sig',newline='') as f:
            assert len(list(csv.reader(f)))==37
        with p.expect_download() as saved:
            p.click('#studyJSON')
        report=tmp/'study.json'
        saved.value.save_as(report)
        record=json.loads(report.read_text(encoding='utf-8'))
        assert record['stats']['correct']==34 and record['stats']['covered']==35
        subprocess.run([sys.executable,'-B',str(BASE/'scripts/replicate.py'),str(report)],check=True,timeout=60)
        record['rows'][0]['prediction']='other.n.01'
        report.write_text(json.dumps(record),encoding='utf-8')
        p.set_input_files('#studyImport',report)
        expect(p.locator('#studyCount')).to_contain_text('36 / 100')
        p.click('#studyRun')
        expect(p.locator('#studyReplay')).to_contain_text('行号 1',timeout=30000)
        p.click('#mainnav a[href="#home"]')
        print('PASS research guide, paired study, full CSV, independent CLI and replay comparison')
        p.click('button[data-case="1"]');p.click('#analyze')
        p.wait_for_selector('.syn')
        assert 'financial' in p.inner_text('.syn')
        shot(p,'wsd')
        p.click('a[href="#wsd/test"]')
        p.select_option('#only','error')
        assert p.locator('#testTable tbody tr').count()>=1
        p.locator('#testTable tbody tr a').first.click()
        p.wait_for_selector('#verdict h2')
        p.click('a[href="#diffuse"]')
        p.wait_for_selector('#rankCsv')
        assert '234' in p.inner_text('#spread')
        shot(p,'diffusion')
        p.fill('#seed','bank');p.click('#calc');p.select_option('#chooseSense',index=1)
        bank='depository_financial_institution.n.01'
        seed_link=p.locator('#spread h2 .ref').first
        expect(seed_link).to_have_attribute('href','/atlas?sense='+bank)
        p.select_option('#depth','3')
        expect(p.locator('#saveGraph')).to_be_disabled()
        expect(p.locator('#rankCsv')).to_have_count(0)
        p.click('#calc')
        expect(p.locator('#chooseSense')).to_have_value(bank)
        expect(seed_link).to_have_attribute('href','/atlas?sense='+bank)
        with p.expect_download() as dl:
            p.click('#saveGraph')
        graph=json.loads(dl.value.path().read_text(encoding='utf-8'))
        assert graph['seed']['synset']==bank and graph['depth']==3
        p.route('**/api/v1/diffusion',lambda r:r.fulfill(json={'error':'模拟计算失败'}),times=1)
        p.select_option('#chooseSense','bank.n.01')
        expect(p.locator('#spread')).to_contain_text('模拟计算失败')
        expect(p.locator('#saveGraph')).to_be_disabled()
        expect(p.locator('#rankCsv')).to_have_count(0)
        p.click('#calc')
        expect(seed_link).to_have_attribute('href','/atlas?sense=bank.n.01')
        p.fill('#seed','forest.n.01');p.click('#calc')
        expect(p.locator('#chooseSense')).to_have_count(0)
        expect(seed_link).to_have_attribute('href','/atlas?sense=forest.n.01')
        p.click('a[href="#quest"]')
        p.wait_for_selector('[data-quest-pick]');shot(p,'quest');p.click('[data-quest-action="hint"]')
        p.click('a[href="#api"]')
        p.click('#send')
        expect(p.locator('#response')).to_contain_text('carnivore.n.01')
        p.click('a[href="#class"]')
        p.fill('#size','5');p.click('#createRoom button')
        p.wait_for_selector('.roomBanner strong')
        code=p.inner_text('.roomBanner strong')
        print('PASS context, rank, challenge, API and room creation')
        students=[]
        for i,name in enumerate(['观测员 A','观测员 B','观测员 C']):
            s=prepare('#class/'+code);students.append(s)
            s.fill('#alias',name);s.click('#joinRoom button')
            s.wait_for_selector('[data-rate]')
            assert '参考分' not in s.inner_text('#inside')
            for j in range(5):
                with s.expect_response('**/api/v1/class/rate'):
                    s.click('[data-rate="'+str((i*4+2*j+1)%11)+'"]')
                expect(s.locator('.answered')).to_have_count(j+1)
        expect(p.locator('.metrics')).to_contain_text('15 / 15',timeout=12000)
        shot(p,'classroom')
        p.click('#closeRoom')
        s.wait_for_selector('[data-rate]:disabled')
        p.click('[data-state=released]')
        s.wait_for_selector('.tabular')
        assert '参考分' in s.inner_text('#inside')
        for selector,rows in [('#avgCsv',5),('#rawCsv',15)]:
            with p.expect_download() as dl:
                p.click(selector)
            csvfile=tmp/dl.value.suggested_filename;dl.value.save_as(csvfile)
            with csvfile.open(encoding='utf-8-sig') as fp:
                assert len(list(csv.reader(fp)))==rows+1
            if rows==5:
                means=csvfile
        with p.expect_download() as dl:
            p.click('#credential')
        dl.value.save_as(tmp/'credential.json')
        t=prepare('#class')
        t.set_input_files('#keyFile',tmp/'credential.json')
        t.wait_for_selector('.roomBanner')
        assert t.inner_text('.roomBanner strong')==code
        t.goto(url+'atlas?page=batch');t.wait_for_selector('#csvIn',timeout=20000)
        t.click('#csvIn');t.set_input_files('#pairFile',means)
        expect(t.locator('#pairText')).to_have_value(means.read_text(encoding='utf-8-sig'))
        t.click('#importOK')
        assert '自定义数据' in t.inner_text('#lab') and t.locator('#rows tbody tr').count()==5
        t.goto(url+'atlas?sense=bank.n.01')
        t.wait_for_selector('#busy[hidden]',state='attached',timeout=15000)
        assert t.evaluate('S[root().id][0]')=='bank.n.01'
        print('PASS 3 students, state sync, export, key recovery, atlas CSV import, deep links')
        for w,h in [(390,844),(1024,768),(1920,1080)]:
            p.set_viewport_size({'width':w,'height':h})
            for route,sel in [('home','#analyze'),('guide','#guideDownload'),('study','#studyRun'),('study/custom','#studyCount'),('wsd','#saveWsd'),('wsd/test','#only'),('diffuse','#rankCsv'),('class','#pool'),('quest','[data-quest-pick]'),('api','#send')]:
                p.goto(url+'#'+route)
                p.wait_for_selector(sel)
                p.wait_for_timeout(260)
                width=p.evaluate('document.documentElement.scrollWidth')
                if width>w+1:
                    print('OVERFLOW',w,route,width,p.evaluate('[...document.querySelectorAll("body *")].filter(e=>e.offsetWidth>innerWidth).slice(0,6).map(e=>e.tagName+"."+e.className)'))
                    errors.append(route+' overflow '+str(w))
                if w==390 and screens:
                    p.screenshot(path=tmp/('mobile-'+route.replace('/','-')+'.png'))
        print('PASS responsive layout checks' if not errors else errors)
        assert not errors,errors
    finally:
        if sys.exc_info()[0]:
            print('Browser errors',errors)
            p.screenshot(path=BASE/'qa'/'failure.png')


if __name__=='__main__':
    (BASE/'qa').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
        url='http://127.0.0.1:%d/'%port
        env=os.environ.copy()
        env.pop('LEXIGRAPH_TEACHER_KEY',None)
        proc=subprocess.Popen([sys.executable,str(BASE/'run.py'),'--port',str(port),'--db',folder+'/test.sqlite'],env=env)
        try:
            for _ in range(220):
                try:
                    with urlopen(url+'api/v1/health',timeout=1) as res:assert json.load(res)['status']=='ok'
                    break
                except OSError:time.sleep(.15)
            with sync_playwright() as pl:
                browser=pl.chromium.launch(executable_path=os.getenv('BROWSER'),args=['--disable-gpu'])
                browser_test(browser,url,Path(folder))
                browser.close()
        finally:
            proc.terminate()
            proc.wait(timeout=10)

