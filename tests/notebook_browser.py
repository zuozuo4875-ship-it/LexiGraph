"""Exercise the research workspace through the real study and cross-corpus controls."""
import argparse
import json
import os
from playwright.sync_api import expect, sync_playwright
from pages_browser import serve, ASSET_TIMEOUT


def exercise(page, url):
    def backup():
        with page.expect_download() as download:
            page.click('#nbExport')
        return json.loads(download.value.path().read_text('utf-8'))

    def restore(doc, msg):
        page.set_input_files('#nbFile', dict(name='notebook.json', mimeType='application/json',
                                            buffer=json.dumps(doc, ensure_ascii=False).encode()))
        expect(page.locator('.notice')).to_contain_text(msg)

    def save(selector):
        page.click(selector)
        expect(page.locator('.notice')).to_contain_text('已存入工作区')
        page.click('#mainnav a[href="#notebook"]')

    def start_cross():
        page.click('#crossRun')
        page.wait_for_function("""() => !document.querySelector('#crossResults').hidden ||
            !document.querySelector('#crossRun').disabled""", timeout=ASSET_TIMEOUT)
        assert not page.locator('#crossResults').is_hidden(), page.locator('#crossStatus').inner_text()
        page.select_option('#crossDataset', 'senseval2')
        page.select_option('#crossA', 'first')

    def mobile():
        page.set_viewport_size({'width': 390, 'height': 844})
        page.wait_for_function('innerWidth===390 && document.documentElement.scrollWidth<=391',
                               timeout=5000)
        page.set_viewport_size({'width': 1440, 'height': 923})

    items = page.locator('#nbHistory button')
    page.goto(url+'#notebook')
    page.fill('#nbTitle', '原假设')
    marker = '<img src=x onerror=alert(1)> & 词义'
    page.fill('#nbHypothesis', marker)
    page.click('#nbSave')
    page.reload()
    expect(page.locator('#nbHypothesis')).to_have_value(marker)

    page.click('#mainnav a[href="#study"]')
    sample = dict(target='bank', text='The bank handles money and credit cards.', pos='n',
                  gold='depository_financial_institution.n.01')
    page.set_input_files('#studyImport', dict(name='case.json', mimeType='application/json',
                                              buffer=json.dumps([sample]).encode()))
    expect(page.locator('#studyCount')).to_contain_text('1 / 100')
    page.click('#studyRun')
    page.wait_for_selector('#studyTable tbody tr', timeout=ASSET_TIMEOUT)
    page.fill('#studyNotes', '只保留摘要')
    save('#studyNotebook')
    expect(items).to_have_count(2)
    expect(page.locator('#nbNotes')).to_have_value('只保留摘要')
    study = backup()
    assert sample['text'] not in json.dumps(study)
    snap = study['entries'][0]['snapshot']
    assert snap['kind'] == 'study' and snap['set'] == 'custom' and snap['n'] == 1
    assert len(snap['sampleHash']) == 64

    page.click('#mainnav a[href="#cross"]')
    page.fill('#crossHypothesis', marker)
    start_cross()
    page.select_option('#crossB', 'extended')
    save('#crossNotebook')
    expect(items).to_have_count(3)
    doc = backup()
    entry = doc['entries'][0]
    result = entry['snapshot']
    assert result['n'] == 1645 and result['hitA'] == 1021 and result['hitB'] == 441
    assert result['gain'] == 136 and len(result['losses']) == 716
    assert result['a'] == 'first' and result['b'] == 'extended'
    expect(page.locator('#nbHypothesis')).to_have_value(marker)
    page.click('#nbCases summary')
    case_id = result['losses'][-1]
    page.fill('#nbCaseQuery', case_id)
    page.click('[data-case-id]')
    expect(page.locator('#nbCounter')).to_have_value(case_id+'　')
    page.fill('#nbHypothesis', '修订说明')
    page.fill('#nbNotes', '重新检查参考义')
    page.click('#nbSave')
    expect(items).to_have_count(4)
    revised = backup()['entries'][0]
    assert revised['parent'] == entry['id'] and revised['snapshot'] == result
    page.select_option('#nbCompare', entry['id'])
    expect(page.locator('#nbDiff')).to_contain_text('样本指纹与基线名称一致')
    expect(page.locator('#nbDiff')).to_contain_text(marker)
    expect(page.locator('#nbDiff img')).to_have_count(0)
    mobile()
    page.fill('#nbSearch', '重新检查参考义')
    expect(items).to_have_count(1)
    page.fill('#nbSearch', '')

    archive = backup()
    page.once('dialog', lambda d: d.dismiss())
    page.click('#nbDelete')
    expect(items).to_have_count(4)
    page.once('dialog', lambda d: d.accept())
    page.click('#nbDelete')
    expect(items).to_have_count(3)
    restore(archive, '合并 1 条')
    restore(archive, '重复项')
    expect(items).to_have_count(4)
    archive['entries'][0]['title'] = '冲突版本'
    restore(archive, '不同内容')
    archive['entries'][0]['snapshot']['hitA'] = -1
    restore(archive, '计数有误')
    page.reload()
    expect(items).to_have_count(4)
    expect(page.locator('#nbNotes')).to_have_value('重新检查参考义')
    assert sample['text'] not in json.dumps(backup())

    # A frozen test of the unfiltered corpus must not follow a narrower subset.
    page.click('#mainnav a[href="#cross"]')
    start_cross()
    page.select_option('#crossB', 'transformer')
    page.click('#crossNotebook')
    expect(page.locator('.notice')).to_contain_text('已存入工作区 · 1645')
    page.select_option('#crossPos', 'n')
    page.click('#crossNotebook')
    expect(page.locator('.notice')).not_to_contain_text('1645 个实例')
    page.click('#mainnav a[href="#notebook"]')
    expect(items).to_have_count(6)
    subset, full = [r['snapshot'] for r in backup()['entries'][:2]]
    assert subset['n'] < full['n'] and subset['sampleHash'] != full['sampleHash']
    assert 'all-MiniLM' in full['parameters'] and 'p_holm' in full['parameters']
    assert 'p_holm' not in subset['parameters'] and '95%' not in subset['parameters']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target', help='Pages build directory or deployed HTTPS URL')
    args = parser.parse_args()
    with serve(args.target) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.getenv('BROWSER'))
        context = browser.new_context(accept_downloads=True, locale='zh-CN')
        errors = []
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda r: errors.append(r.url)
                if r.method != 'GET' or not r.url.startswith((url, 'blob:', 'data:')) else None)
        try:
            exercise(page, url)
        finally:
            browser.close()
            if errors:
                print(*errors, sep='\n')
        assert not errors, 'Unexpected requests or page errors'
        print('PASS notebook persistence, experiments, privacy, versions, counterexamples, '
              'comparison, search, backup merge and rejection, deletion, mobile')


if __name__ == '__main__':
    main()
