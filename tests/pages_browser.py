"""Run with a Pages build directory or the deployed HTTPS project URL."""
import argparse
from contextlib import contextmanager
import csv
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import sys
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PREFIX = '/LexiGraph/'
TIMEOUT = 120_000
ASSET_TIMEOUT = 300_000  # Cold Pages cache: WordNet worker data and the standalone Atlas.


class PagesHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}

    def send_head(self):
        if not self.path.startswith(PREFIX):
            return self.send_error(404)
        self.path = self.path[len(PREFIX) - 1:]
        return super().send_head()

    def log_message(self, *args):
        pass


@contextmanager
def serve(target):
    if target.startswith('https://'):
        yield target.rstrip('/') + '/'
        return
    site = Path(target).resolve()
    if not (site / 'index.html').is_file():
        raise SystemExit(f'Missing Pages build at {site}')
    handler = partial(PagesHandler, directory=str(site))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}{PREFIX}'
        finally:
            server.shutdown()
            thread.join()


def check_images(page, url):
    # Chromium can load favicons outside Playwright's request events.
    page.wait_for_load_state('load')
    icon = page.locator('link[rel~="icon"]').first.evaluate('link => link.href')
    assert icon.startswith((url, 'data:image/')), icon
    page.wait_for_function("""async src => {
        const icon = new Image()
        icon.src = src
        await Promise.all([icon, ...document.images].map(img => img.decode()))
        return true
    }""", arg=icon)


def exercise(page, url):
    def download(selector):
        with page.expect_download() as saved:
            page.click(selector)
        return saved.value.path()

    def mobile():
        page.set_viewport_size({'width': 390, 'height': 844})
        page.wait_for_function('innerWidth === 390 && document.documentElement.scrollWidth <= 391',
                               timeout=5_000)
        page.set_viewport_size({'width': 1440, 'height': 923})

    page.goto(url)
    page.wait_for_selector('#analyze')
    check_images(page, url)
    mobile()
    page.click('#analyze')
    expect(page.locator('#verdict .syn')).to_contain_text('bank.n.01', timeout=ASSET_TIMEOUT)
    sentence = 'The new bank accepts deposits and lends money to businesses.'
    bank = 'depository_financial_institution.n.01'
    page.fill('#target', 'bank')
    page.select_option('#pos', 'n')
    page.fill('#context', sentence)
    page.click('#submitWsd')
    expect(page.locator('#verdict .syn')).to_contain_text(bank)
    mobile()

    page.goto(url+'#guide/transformer')
    expect(page.locator('[data-step]')).to_have_count(8)
    assert 'Holm' in download('#guideDownload').read_text(encoding='utf-8')
    page.click('#mainnav a[href="#study"]')
    cases = [dict(target='bank', pos='n', text=sentence, gold=bank)]
    page.set_input_files('#studyImport', dict(name='custom.json', mimeType='application/json',
                                              buffer=json.dumps(cases).encode()))
    expect(page.locator('#studyCount')).to_contain_text('1 / 100')
    page.click('#studyRun')
    expect(page.locator('#studyTable tbody tr')).to_have_count(1)
    report = download('#studyJSON')
    study = json.loads(report.read_text('utf-8'))
    assert study['cases'] == cases and study['rows'][0]['prediction'] == bank
    subprocess.run([sys.executable, '-B', ROOT / 'scripts/replicate.py', report], check=True, timeout=90)

    page.click('#mainnav a[href="#cross"]')
    hypothesis = '跨库复核 <test> & 数据筛选'
    page.fill('#crossHypothesis', hypothesis)
    page.click('#crossRun')
    expect(page.locator('#crossMatrix tbody tr')).to_have_count(5, timeout=ASSET_TIMEOUT)
    expect(page.locator('#crossB')).to_have_value('transformer')
    expect(page.locator('#crossCounts')).to_contain_text('-19.21')
    expect(page.locator('#crossInference')).to_contain_text('0.01199')
    expect(page.locator('#crossTests tbody tr')).to_have_count(24)
    page.click('.cxMethods summary')
    with download('#crossTestsCSV').open(encoding='utf-8-sig', newline='') as f:
        tests = list(csv.DictReader(f))
    assert len(tests) == 24 and all(t['b'] == 'transformer' for t in tests)
    page.click('.cxMethods summary')
    page.select_option('#crossA', 'transformer')
    expect(page.locator('#crossCounts')).to_contain_text('+19.21')
    page.select_option('#crossA', 'first')
    page.select_option('#crossPos', 'n')
    expect(page.locator('#crossInference')).to_contain_text('全样本的 p 值不适用')
    page.select_option('#crossPos', 'all')
    page.select_option('#crossB', 'extended')
    expect(page.locator('#crossSensitivity')).to_contain_text('938 / 1645')
    page.select_option('#crossFilter', 'gain')
    mobile()
    with download('#crossCSV').open(encoding='utf-8-sig', newline='') as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 136
    assert all(r['dataset'] == 'senseval2' and r['first_correct'] == 'false'
               and r['extended_correct'] == 'true' for r in rows)
    report = download('#crossJSON')
    cross = json.loads(report.read_text('utf-8'))
    assert cross['hypothesis'] == hypothesis
    assert [len(d['rows']) for d in cross['datasets']] == [36, 1645, 1375, 1152, 745]
    subprocess.run([sys.executable, '-B', ROOT / 'scripts/cross.py', '--verify', report],
                   check=True, timeout=180)

    page.click('#mainnav a[href="#diffuse"]')
    page.wait_for_selector('#rankCsv')
    page.fill('#seed', 'bank.n.01')
    page.click('#calc')
    link = page.locator('#spread h2 .ref').first
    expect(link).to_contain_text('bank.n.01')
    graph = json.loads(download('#saveGraph').read_text('utf-8'))
    assert graph['seed']['synset'] == 'bank.n.01' and abs(graph['mass'] - 1) < 1e-8
    with page.expect_popup(timeout=ASSET_TIMEOUT) as popup:
        link.click()
    atlas = popup.value
    expect(atlas).to_have_url(url + 'atlas.html?sense=bank.n.01', timeout=ASSET_TIMEOUT)
    check_images(atlas, url)
    atlas.wait_for_selector('#busy[hidden]', state='attached', timeout=ASSET_TIMEOUT)
    assert atlas.evaluate('S[root().id][0]') == 'bank.n.01'
    expect(atlas.locator('#graph #nodes .node').first).to_be_visible()
    expect(atlas.locator('#graph #edges path[d]').first).to_be_visible()
    atlas.close()
    page.click('#mainnav a[href="#home"]')
    page.click('a[href="#quest"]')
    page.click('[data-quest-action="hint"]')
    expect(page.locator('[data-quest-pick].quest-lit')).to_be_visible()
    mobile()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target', help='e.g. artifacts/site or https://owner.github.io/LexiGraph/')
    args = parser.parse_args()
    errors = []

    with serve(args.target) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.getenv('BROWSER'), args=['--disable-gpu'])
        context = browser.new_context(locale='zh-CN', accept_downloads=True)
        context.set_default_timeout(TIMEOUT)
        context.set_default_navigation_timeout(ASSET_TIMEOUT)
        expect.set_options(timeout=TIMEOUT)

        def request(r):
            if r.url.startswith(('blob:', 'data:')):
                return
            if r.method != 'GET' or not r.url.startswith(url) or '/api/v1/' in urlsplit(r.url).path:
                errors.append(f'Unexpected request {r.method} {r.url}')

        context.on('request', request)
        context.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 else None)
        context.on('requestfailed', lambda r: errors.append(f'{r.failure} {r.url}'))
        context.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        context.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
        try:
            exercise(context.new_page(), url)
        finally:
            browser.close()
            if errors:
                print(*errors, sep='\n', file=sys.stderr)
        assert not errors, 'Static site emitted errors or unexpected requests'
        print('PASS Pages, custom WSD, paired study, cross-corpus replay, graph, atlas, quest and mobile', url)


if __name__ == '__main__':
    main()
