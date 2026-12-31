"""Run from project root. Requires Playwright with Chromium. Uses an ephemeral local server."""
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
        expect(p.locator('.guideNav a')).to_have_count(8)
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
        p.click('#mainnav a[href="#home"]')
        p.click('a[href="#quest"]')
        p.wait_for_selector('[data-quest-pick]');shot(p,'quest');p.click('[data-quest-action="hint"]')
        p.click('a[href="#api"]')
        p.click('#send')
        expect(p.locator('#response')).to_contain_text('carnivore.n.01')
        print('PASS context, rank, challenge and API')
        p.click('#mainnav a[href="#guide"]')
        p.click('a[href="#guide/robust"]')
        with p.expect_download() as group:
            p.click('#guideCases')
        p.click('#mainnav a[href="#study"]')
        p.set_input_files('#studyImport',group.value.path())
        expect(p.locator('#studyCount')).to_contain_text('3 / 100')
        p.click('#studyRun')
        expect(p.locator('#studyTable tbody tr')).to_have_count(3)
        p.goto(url+'#guide/cross')
        expect(p.locator('[data-step]')).to_have_count(7)
        with p.expect_download() as plan:
            p.click('#guideDownload')
        assert 'SemEval-2015' in plan.value.path().read_text(encoding='utf8')
        p.click('#mainnav a[href="#cross"]')
        hypothesis='Transformer 在四个外部集上的总体命中率都高于首义基线。' if screens else '假设 <test> & 复算'
        p.fill('#crossHypothesis', hypothesis)
        p.click('#crossRun')
        p.wait_for_selector('#crossMatrix tbody tr',timeout=60000)
        expect(p.locator('#crossMatrix tbody tr')).to_have_count(5)
        expect(p.locator('#crossQuestion')).to_contain_text(hypothesis)
        shot(p,'cross')
        expect(p.locator('#crossCounts')).to_contain_text('-19.21')
        expect(p.locator('#crossInference')).to_contain_text('0.01199')
        p.select_option('#crossB','extended')
        expect(p.locator('#crossCounts')).to_contain_text('-35.26')
        expect(p.locator('#crossCounts')).to_contain_text('-40.50')
        expect(p.locator('#crossCases article')).to_have_count(8)
        p.click('#crossNext')
        expect(p.locator('#crossRange')).to_contain_text('9–16')
        p.fill('#crossSearch','senseval2.d000.s000.t002')
        expect(p.locator('#crossCases article')).to_have_count(1)
        expect(p.locator('#crossCases mark')).to_contain_text('peculiar')
        p.click('#crossCases summary')
        expect(p.locator('#crossCases tbody tr')).to_have_count(7)
        p.click('#crossClear')
        p.select_option('#crossFilter','gain')
        with p.expect_download() as saved:
            p.click('#crossCSV')
        with saved.value.path().open(encoding='utf-8-sig',newline='') as f:
            rows=list(csv.DictReader(f))
        assert len(rows)==136 and all(r['dataset']=='senseval2' for r in rows)
        assert all(r['first_correct']=='false' and r['extended_correct']=='true' for r in rows)
        p.select_option('#crossB','transfer')
        p.select_option('#crossScope','unsupported')
        expect(p.locator('#crossCounts')).to_contain_text('0.00')
        p.select_option('#crossDataset','demo')
        p.select_option('#crossPos','r')
        expect(p.locator('#crossCSV')).to_be_disabled()
        with p.expect_download(timeout=30000) as saved:
            p.click('#crossJSON')
        full=tmp/'cross-report.json'
        saved.value.save_as(full)
        doc=json.loads(full.read_text('utf8'))
        assert doc['hypothesis']==hypothesis
        assert [len(d['rows']) for d in doc['datasets']]==[36,1645,1375,1152,745]
        subprocess.run([sys.executable,'-B',str(BASE/'scripts/cross.py'),'--verify',str(full)],check=True,timeout=120)
        p.select_option('#crossDataset','senseval2')
        p.select_option('#crossScope','all')
        p.select_option('#crossPos','all')
        p.set_viewport_size({'width':390,'height':844})
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        print('PASS independent datasets, paired filters, predictions, CSV and full JSON replay')
        t=prepare()
        means=BASE/'examples/词对导入模板.csv'
        t.goto(url+'atlas?page=batch');t.wait_for_selector('#csvIn',timeout=20000)
        t.click('#csvIn');t.set_input_files('#pairFile',means)
        expect(t.locator('#pairText')).to_have_value(means.read_text(encoding='utf-8-sig'))
        t.click('#importOK')
        assert '自定义数据' in t.inner_text('#lab') and t.locator('#rows tbody tr').count()==len(means.read_text(encoding='utf-8-sig').strip().splitlines())-1
        t.goto(url+'atlas?sense=bank.n.01')
        t.wait_for_selector('#busy[hidden]',state='attached',timeout=15000)
        assert t.evaluate('S[root().id][0]')=='bank.n.01'
        print('PASS atlas CSV import, deep links')
        for w,h in [(390,844),(1024,768),(1920,1080)]:
            p.set_viewport_size({'width':w,'height':h})
            for route,sel in [('home','#analyze'),('guide','#guideDownload'),('study','#studyRun'),('study/custom','#studyCount'),('wsd','#saveWsd'),('wsd/test','#only'),('diffuse','#rankCsv'),('cross','#crossRun'),('quest','[data-quest-pick]'),('api','#send')]:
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
        proc=subprocess.Popen([sys.executable,str(BASE/'run.py'),'--port',str(port)],env=env)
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

