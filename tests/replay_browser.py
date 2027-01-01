"""Exercise private replay, public comparison links and case navigation."""
import argparse
import os
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

from pages_browser import ASSET_TIMEOUT, serve


def exercise(page, url):
    def check_view(tab):
        expect(tab.locator('#crossMatrix tbody tr')).to_have_count(5, timeout=ASSET_TIMEOUT)
        for field, value in settings.items():
            expect(tab.locator('#cross' + field)).to_have_value(value)
        expect(tab.locator('#crossRestore')).to_contain_text('分母 544 一致')
        expect(tab.locator('#crossRestore')).to_contain_text('样本指纹一致')
        expect(tab.locator('.cxWarning')).to_have_count(0)

    def link():
        field = page.locator('#crossURL')
        expect(field).to_be_visible()
        result = field.input_value()
        page.click('#crossClose')
        parts = urlsplit(result)
        assert not parts.query and result.startswith(url + '#cross/view?')
        assert 'private' not in result and 'entry=' not in result
        params = parse_qs(parts.fragment.split('?', 1)[1])
        assert set(params) <= {'v', 'set', 'scope', 'pos', 'metric', 'a', 'b', 'filter',
                               'id', 'n', 'hash', 'version'}
        assert params['n'] == ['544'] and len(params['hash'][0]) == 64
        return result

    page.goto(url + '?private=avoid#cross')
    secret = 'private <img src=x> 请勿分享'
    page.fill('#crossHypothesis', secret)
    page.click('#crossRun')
    expect(page.locator('#crossMatrix tbody tr')).to_have_count(5, timeout=ASSET_TIMEOUT)
    settings = dict(Dataset='semeval2013', Scope='supported', Pos='n', Metric='coverage',
                    A='transfer', B='extended', Filter='loss')
    for field, value in settings.items():
        page.select_option('#cross' + field, value)
    page.fill('#crossSearch', 'private')
    page.click('#crossShare')
    shared = link()
    assert 'id=' not in shared
    page.fill('#crossSearch', 'd000')
    page.click('#crossNext')
    selected = page.locator('#crossCases article').first
    sample_id = selected.get_attribute('data-instance')
    assert sample_id.startswith('semeval2013.d000.')
    selected.locator('[data-share-case]').click()
    case = link()
    assert 'id=' + sample_id in case
    page.click('#crossNotebook')
    expect(page.locator('.notice')).to_contain_text('已存入工作区')
    page.click('#mainnav a[href="#notebook"]')

    with page.expect_popup() as opened:
        page.click('.nbSnapshot a[href^="#cross/replay"]')
    local = opened.value
    check_view(local)
    expect(local.locator('#crossQuestion')).to_contain_text(secret)
    expect(local.locator('#crossQuestion img')).to_have_count(0)
    expect(local.locator('#crossSearch')).to_have_value('d000')
    expect(local.locator('#crossRange')).to_contain_text('9–')
    expect(local.locator('#crossCases article').first).to_have_attribute('data-instance', sample_id)
    local.close()

    page.click('#nbCases summary')
    page.fill('#nbCaseQuery', sample_id)
    with page.expect_popup() as opened:
        page.click('#nbIds a')
    target = opened.value
    check_view(target)
    expect(target.locator('.cxLocated')).to_have_attribute('data-instance', sample_id)
    target.close()

    # Older v1 snapshots stored scope, POS and metric, but not list navigation.
    page.evaluate("""() => {
        const key = 'lexigraph.notebook.v1'
        const workspace = JSON.parse(localStorage.getItem(key))
        const snap = workspace.entries[0].snapshot
        const params = JSON.parse(snap.parameters)
        delete params['逐例复核']
        delete params['词库数据 SHA-256']
        snap.parameters = JSON.stringify(params)
        snap.version = '3.4.1'
        localStorage.setItem(key, JSON.stringify(workspace))
    }""")
    with page.expect_popup() as opened:
        page.click('.nbSnapshot a[href^="#cross/replay"]')
    legacy = opened.value
    expect(legacy.locator('.cxWarning')).to_contain_text('程序版本已变化', timeout=ASSET_TIMEOUT)
    expect(legacy.locator('#crossRestore')).to_contain_text('样本指纹一致')
    expect(legacy.locator('#crossFilter')).to_have_value('all')
    expect(legacy.locator('#crossA')).to_have_value('transfer')
    expect(legacy.locator('#crossMetric')).to_have_value('coverage')
    legacy.close()

    # Open the public route in a fresh browser context, without any notebook.
    public = page.context.browser.new_page(viewport={'width': 375, 'height': 812})
    public.goto(shared)
    check_view(public)
    expect(public.locator('#crossHypothesis')).to_have_value('')
    expect(public.locator('#crossSearch')).to_have_value('')
    expect(public.locator('#crossRange')).to_contain_text('221 条')
    public.goto(case)
    expect(public.locator('.cxLocated')).to_have_attribute('data-instance', sample_id)
    check_view(public)
    expect(public.locator('.cxLocated details[open] tbody tr')).to_have_count(7)
    expect(public.locator('.cxLocated a[href^="#wsd/cross"]')).to_have_attribute(
        'href', '#wsd/cross?id=' + sample_id)
    assert public.locator('.cxLocated .cxGold a').first.get_attribute('href').startswith('./atlas.html?sense=')
    assert public.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    with public.expect_popup() as popup:
        public.click('.cxLocated a[href^="#wsd/cross"]')
    wsd = popup.value
    expect(wsd.locator('#wsdSource')).to_contain_text(sample_id, timeout=ASSET_TIMEOUT)
    expect(wsd.locator('#target')).to_have_value('one')
    expect(wsd.locator('#pinWsd')).to_be_enabled(timeout=ASSET_TIMEOUT)
    with wsd.expect_popup() as popup:
        wsd.click('.wsdCross')
    word = popup.value
    expect(word.locator('#crossWord')).to_contain_text('精确匹配 one', timeout=ASSET_TIMEOUT)
    word.close()
    wsd.close()
    public.goto(shared.replace('n=544', 'n=543'))
    expect(public.locator('.cxWarning')).to_contain_text('分母从 543 变为 544')
    public.goto(shared.replace('hash=' + parse_qs(urlsplit(shared).fragment.split('?', 1)[1])['hash'][0],
                               'hash=' + '0' * 64))
    expect(public.locator('.cxWarning')).to_contain_text('样本指纹不符')
    public.goto(shared + '&query=private')
    expect(public.locator('#crossStatus')).to_contain_text('分享链接无效')
    public.goto(url + '#cross/word?target=bank&pos=n')
    expect(public.locator('#crossDataset')).to_have_value('semeval2013')
    expect(public.locator('#crossWord')).to_contain_text('精确匹配 bank')
    public.click('[data-same-word="demo"]')
    expect(public.locator('#crossCases article')).to_have_count(2)
    public.goto(url + '#cross/word?target=nonexistentwordtest&pos=n')
    expect(public.locator('#crossWord')).to_contain_text('未找到')
    expect(public.locator('#crossCases article')).to_have_count(0)
    public.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target', help='Pages build directory or deployed HTTPS URL')
    args = parser.parse_args()
    with serve(args.target) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.getenv('BROWSER'))
        try:
            exercise(browser.new_page(), url)
        finally:
            browser.close()
    print('PASS cross-corpus replay, private notebook, public links, case evidence, mobile, word review')


if __name__ == '__main__':
    main()
