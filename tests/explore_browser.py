"""Check real WordNet pointers, user controls, mobile and static project links."""
from pathlib import Path
import os
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from pages_browser import serve

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from source.mathwn.cli import extract


def verify_edges(page):
    graph = extract(ROOT/'LexiGraph-Research.html')['s']
    senses = {'bank.n.01', 'depository_financial_institution.n.01'}
    truth = {(s[0], symbol, graph[dest][0]) for s in graph if s[0] in senses
             for symbol, dest, *_ in s[5]}
    tips = page.locator('.relationList a').evaluate_all("""nodes => nodes.map(n =>
        [n.dataset.source, n.dataset.pointer, n.dataset.synset, n.href])""")
    assert len(tips) == len(truth) == 20
    assert {(src, rel, dst) for src, rel, dst, _ in tips} == truth
    for _, _, synset, uri in tips:
        assert parse_qs(urlsplit(uri).query) == {'sense': [synset]}
    print('PASS all direct pointers of the two illustrated bank senses')


def check(browser, url):
    errors = []
    ctx = browser.new_context(locale='zh-CN', reduced_motion='no-preference')
    ctx.set_default_timeout(60_000)
    ctx.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
    page = ctx.new_page()
    page.goto(url, timeout=120_000)
    page.wait_for_selector('#analyze')
    verify_edges(page)
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme==='light'")
    expect(page.locator('.researchStart a[href="#cross"]')).to_be_visible()
    expect(page.locator('.shortcuts a')).to_have_count(4)
    page.click('.researchStart a[href*="target=child"]')
    expect(page.locator('#crossSearch')).to_have_value('child',timeout=60_000)
    expect(page.locator('#crossB')).to_have_value('transformer')
    expect(page.locator('#crossFilter')).to_have_value('disagree')
    page.click('#mainnav a[href="#home"]')
    page.wait_for_selector('#analyze')
    for width in (320, 390, 768, 1024, 1280, 1440, 1920):
        page.set_viewport_size({'width': width, 'height': 900})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
        if width <= 700:
            assert page.locator("#mainnav").evaluate("nav=>nav.scrollWidth<=nav.clientWidth"), width
    expect(page.locator('.neighbor .kind')).to_have_count(6)
    assert page.locator('.neighbor .previewZh').all_text_contents()==[
        '斜坡','河岸','水边','金融机构','信用合作社','商业银行']
    assert page.locator('.senseDiagram .neighbor').count() == 6
    assert page.locator('#senseMap canvas').count() == 0
    assert page.evaluate("!document.querySelector('#senseMap').getAnimations({subtree:true}).some(a=>a.effect.getTiming().iterations===Infinity)")
    page.click('#showRelations')
    expect(page.locator('#neighbors')).to_be_visible()
    expect(page.locator('#neighbors [data-synset="deposit.v.02"]')).to_contain_text('派生关系')
    page.keyboard.press('Escape')
    page.click('#zoomMap')
    page.locator('dialog[open] g[data-case="1"]').press('Enter')
    page.keyboard.press('Escape')
    expect(page.locator('.wideMap')).not_to_be_visible()
    expect(page.locator('#which')).to_have_text('银行')
    expect(page.locator('.sentence')).to_contain_text('cash deposits')
    assert page.locator('.nucleus').get_attribute('href').endswith('depository_financial_institution.n.01')
    page.locator('g[data-case="0"]').click()
    expect(page.locator('.sentence')).to_contain_text('river rose')
    page.locator('.neighbor[href*="riverbank.n.01"]').focus()
    expect(page.locator('.edgeHint')).to_contain_text('下位词')
    page.set_viewport_size({'width': 390, 'height': 844})
    expect(page.locator('.compact .neighbor')).to_have_count(6)
    expect(page.locator('.compact .neighbor .previewZh')).to_have_count(6)
    page.click('#showRelations')
    assert page.evaluate('document.querySelector("#neighbors").scrollWidth <= document.querySelector("#neighbors").clientWidth')
    page.keyboard.press('Escape')
    page.keyboard.press('/')
    expect(page.locator('#queryLex')).to_be_focused()
    page.fill('#queryLex', 'nonexistent-lexigraph-231472')
    page.press('#queryLex', 'Enter')
    expect(page.locator('#matches')).to_contain_text('未找到', timeout=180_000)
    for key, name in [('dog.n.01', 'dog.n.01'), ('银行', 'depository_financial_institution.n.01'),
                      ('forest', 'forest.n.01')]:
        page.fill('#queryLex', key)
        page.press('#queryLex', 'Enter')
        expect(page.locator('.match').first).to_contain_text(name)
        if key=='银行':
            expect(page.locator('.match strong').first).to_contain_text('bank')
            expect(page.locator('.lookupDefinition').first).to_contain_text('吸收存款')
    with ctx.expect_page() as opened:
        page.locator('.match').first.click()
    atlas = opened.value
    atlas.wait_for_selector('#busy[hidden]', state='attached', timeout=180_000)
    assert atlas.url == url + 'atlas.html?sense=forest.n.01'
    assert atlas.evaluate('S[root().id][0]') == 'forest.n.01'
    atlas.click('#atlasCounts')
    atlas.click('#crossExample')
    atlas.click('#growAtlas')
    assert atlas.locator('.atlas-cross').count() > 0
    atlas.close()
    page.keyboard.press('Escape')
    page.click('#analyze')
    expect(page.locator('#verdict .syn')).to_contain_text('bank.n.01', timeout=60_000)
    page.click('#mainnav a[href="#home"]')
    expect(page.locator('#senseMap svg.senseDiagram')).to_have_count(1)
    assert not errors, errors
    ctx.close()
    print('PASS still overview, keyboard, context switching, lookup, deep links and mobile expansion', url)


if __name__ == '__main__':
    with serve(sys.argv[1]) as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('BROWSER'), args=['--disable-gpu'])
        check(browser, base)
        browser.close()
