"""Exercise the versioned Pages cache in Chromium, without a service worker."""
import argparse
from collections import Counter
from hashlib import sha256
import os
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

from pages_browser import serve


def check(site, browser):
    raw = (site/'assets/wordnet.bin').read_bytes()
    atlas = (site/'atlas.html').read_bytes()
    assert b'id="payload"' not in atlas and len(atlas) < 1_000_000
    invalid = bytes([raw[0] ^ 1]) + raw[1:]
    digests = {f:sha256((site/'assets'/f).read_bytes()).hexdigest()
               for f in ('wordnet.bin','report.bin','dictionary.bin')}
    counts = Counter()
    inject = []

    def intercept(route):
        request = urlsplit(route.request.url)
        name = request.path.split('/')[-1]
        assert parse_qs(request.query) == {'sha256':[digests[name]]}
        counts[name] += 1
        if name == 'wordnet.bin' and inject:
            route.fulfill(body=inject.pop(), content_type='application/octet-stream')
        else:
            route.continue_()

    with serve(str(site)) as url:
        context = browser.new_context()
        context.set_default_timeout(60_000)
        # Routing disables the ordinary HTTP cache. The app's Cache Storage must suffice.
        context.route(re.compile(r'/assets/(wordnet|report|dictionary)\.bin\b'),intercept)
        home = context.new_page()
        home.goto(url)
        home.wait_for_selector('#analyze')
        assert not counts
        home.click('.senses [data-case="1"]')
        home.click('#analyze')
        expect(home.locator('#verdict .syn')).to_contain_text('depository_financial_institution.n.01')
        home.click('#pinWsd')
        home.click('#wsdForm [data-sample="0"]')
        expect(home.locator('.wsdReading')).to_have_count(2)
        assert not counts, 'Comparing the two fixed examples should not fetch the full lexicon'
        home.click('#mainnav a[href="#cross"]')
        home.click('#crossRun')
        home.wait_for_selector('#crossMatrix tbody tr')
        assert counts == {'report.bin':1},counts
        atlas_page = context.new_page()
        home.click('#mainnav a[href="#wsd"]')
        home.fill('#context','The bank was near the river.')
        home.click('#submitWsd')
        atlas_page.goto(url + 'atlas.html?sense=bank.n.01')
        atlas_page.wait_for_selector('#busy[hidden]',state='attached')
        expect(home.locator('#verdict .syn')).to_contain_text('bank.n.01',timeout=60_000)
        assert counts == {'wordnet.bin':1,'report.bin':1,'dictionary.bin':1},counts
        atlas_page.reload()
        atlas_page.wait_for_selector('#busy[hidden]',state='attached')
        assert counts['wordnet.bin'] == 1,counts
        print('PASS cold home, independent report, shared worker/atlas download, warm reload')

        # Alter one byte in the cache, then serve one further wrong network response.
        atlas_page.evaluate("""async () => {
          const cache=await caches.open('lexigraph-packs:'+new URL('./assets/',location.href).href)
          const key=(await cache.keys()).find(r=>r.url.includes('wordnet.bin'))
          const bytes=new Uint8Array(await (await cache.match(key)).arrayBuffer())
          bytes[0]^=1
          await cache.put(key,new Response(bytes))
        }""")
        inject.append(invalid)
        atlas_page.reload()
        atlas_page.wait_for_selector('#busy[hidden]',state='attached')
        assert counts['wordnet.bin'] == 3,counts
        assert atlas_page.evaluate('S[root().id][0]') == 'bank.n.01'
        print('PASS corrupt local and network bytes rejected, verified retry saved')
        atlas_page.evaluate('async () => {for(const name of await caches.keys()) await caches.delete(name)}')
        inject.extend([b'error', b'error'])
        atlas_page.reload()
        atlas_page.click('#busy button')
        atlas_page.wait_for_selector('#busy[hidden]',state='attached')
        assert counts == {'wordnet.bin':6,'report.bin':1,'dictionary.bin':2},counts
        context.close()
        print('PASS bounded retry and manual recovery. Bytes:',len(atlas),'atlas +',len(raw),'wordnet')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('site',type=Path,help='Local Pages build directory')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('BROWSER'),args=['--disable-gpu'])
        try:
            check(args.site,browser)
        finally:
            browser.close()
