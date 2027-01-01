"""Exercise the single-sentence comparison in a Pages build or the local service."""
import argparse
from contextlib import contextmanager
import json
import os
from socketserver import ThreadingMixIn
from threading import Thread
from wsgiref.simple_server import make_server, WSGIServer, WSGIRequestHandler

from playwright.sync_api import expect, sync_playwright

from pages_browser import ASSET_TIMEOUT, ROOT, serve


class LocalServer(ThreadingMixIn, WSGIServer):
    # A speculative idle browser connection must not block subsequent requests.
    daemon_threads = True


class QuietHandler(WSGIRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def local():
    import sys
    sys.path.insert(0, str(ROOT))
    from server.http import App
    from server.service import Service
    with make_server('127.0.0.1', 0, App(Service(), local=True), LocalServer, QuietHandler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()


def check(page, url, pages):
    def compare(sentence):
        page.fill('#context', sentence)
        expect(page.locator('#saveComparison')).to_have_count(0)
        page.click('#submitWsd')
        expect(page.locator('#saveComparison')).to_be_visible()

    def download():
        with page.expect_download() as saved:
            page.click('#saveComparison')
        return json.loads(saved.value.path().read_text('utf-8'))

    def narrow():
        for width in (390, 320, 950, 1440):
            page.set_viewport_size(dict(width=width, height=850))
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), width

    page.goto(url+'#wsd/0')
    expect(page.locator('#verdict .syn')).to_contain_text('bank.n.01', timeout=ASSET_TIMEOUT)
    original = page.input_value('#context')
    page.click('#pinWsd')
    expect(page.locator('#target')).to_be_disabled()
    expect(page.locator('#pos')).to_be_disabled()
    page.click('#submitWsd')
    expect(page.locator('#wsdStatus')).to_contain_text('两句内容相同')
    page.click('[data-sample="1"]')
    expect(page.locator('#verdict h2')).to_have_text('预测词义改变')
    expect(page.locator('.wsdReading')).to_have_count(2)
    expect(page.locator('.wsdCross')).to_have_attribute('href', '#cross/word?target=bank&pos=n')
    bank = 'depository_financial_institution.n.01'
    prefix = './atlas.html' if pages else '/atlas'
    expect(page.locator('.wsdReading h3 a').last).to_have_attribute('href', prefix+'?sense='+bank)
    doc = download()
    assert doc['format'] == 'lexigraph-context-comparison-v1'
    assert doc['original']['prediction'] == 'bank.n.01' and doc['rewrite']['prediction'] == bank
    assert doc['original']['text'] == original and doc['source'] is None
    before = {r['synset']: (i, r) for i, r in enumerate(doc['original']['results'], 1)}
    rows = page.locator('.wsdRow')
    assert rows.count() == len(before) == len(doc['rewrite']['results'])
    for i, after in enumerate(doc['rewrite']['results']):
        row = rows.nth(i)
        rank, prev = before[after['synset']]
        expect(row.locator('.wsdSense a')).to_contain_text(after['synset'])
        expect(row.locator('.wsdPosition small').first).to_contain_text(f'第 {rank} 名')
        assert abs(float(row.locator('.wsdPosition strong').last.inner_text())
                   - (after['score'] - prev['score'])) <= 0.00051
        changed = set(prev['overlap']) ^ set(after['overlap'])
        assert len(changed) == row.locator('li').count()
    narrow()
    compare('The bank.')
    expect(page.locator('#verdict h2')).to_have_text('改写后弃答')
    compare('<img src=x onerror=alert(1)> bank ' + 'x'*600)
    expect(page.locator('#verdict img')).to_have_count(0)
    expect(page.locator('.wsdReading').last).to_contain_text('<img')
    narrow()
    page.click('#pinWsd')
    expect(page.locator('#context')).to_have_value(original)
    expect(page.locator('#target')).to_be_enabled()
    page.fill('#context', 'The bank.')
    page.click('#submitWsd')
    page.click('#pinWsd')
    compare('A bank.')
    expect(page.locator('#verdict h2')).to_have_text('两句均弃答')
    page.click('#pinWsd')
    page.fill('#target', 'qqqqqnovocabularyzzzz')
    page.click('#submitWsd')
    expect(page.locator('#verdict')).to_contain_text('没有可用候选')
    expect(page.locator('#pinWsd')).to_be_disabled()
    expect(page.locator('.wsdCross')).to_have_count(0)
    uid = 'senseval2.d000.s000.t002'
    page.goto(url+'#wsd/cross?id='+uid)
    expect(page.locator('#wsdSource')).to_contain_text(uid, timeout=ASSET_TIMEOUT)
    expect(page.locator('#wsdSource a')).to_have_count(2)
    expect(page.locator('#target')).to_have_value('peculiar')
    page.click('#pinWsd')
    compare('This is peculiar.')
    data = download()
    assert data['source']['id'] == uid and 'CC BY-NC' in data['source']['attribution']
    page.goto(url+'#wsd/cross?id=%3Cimg%3E')
    expect(page.locator('#verdict')).to_contain_text('未找到该公开样本')
    page.click('[data-sample="0"]')
    expect(page.locator('#verdict .syn')).to_contain_text('bank.n.01')
    with page.expect_popup() as popup:
        page.click('.wsdCross')
    cross = popup.value
    expect(cross.locator('#crossWord')).to_contain_text('bank', timeout=ASSET_TIMEOUT)
    expect(cross.locator('#crossB')).to_have_value('extended')
    first = cross.locator('#crossCases article').first
    uid = first.get_attribute('data-instance')
    expect(first.locator('a[href^="#wsd/"]')).to_have_attribute('href', '#wsd/cross?id='+uid)
    cross.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target', nargs='?', help='Pages build directory, omit for the local service')
    args = parser.parse_args()
    errors = []
    with (serve(args.target) if args.target else local()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.getenv('BROWSER'), args=['--disable-gpu'])
        try:
            page = browser.new_page(locale='zh-CN', accept_downloads=True)
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
            check(page, url, bool(args.target))
            assert not errors, errors
            print('PASS paired readings, per-sense evidence deltas, Atlas and corpus links, export and mobile')
        finally:
            browser.close()
