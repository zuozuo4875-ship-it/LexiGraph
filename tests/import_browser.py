"""Exercise local corpus import, correction, drafts and replay in real Chromium."""
import argparse
from io import BytesIO
import json
import os
from zipfile import ZIP_DEFLATED, ZipFile

from playwright.sync_api import expect, sync_playwright
from pages_browser import ASSET_TIMEOUT, TIMEOUT, serve


def workbook(*, formula=False, oversized=False):
    """Generate shared and inline strings with a deliberately sparse row."""
    doc = BytesIO()
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    with ZipFile(doc, 'w', ZIP_DEFLATED) as archive:
        strings = ['word', 'pos', 'context', 'synset', 'noun', 'bank.n.01']
        values = ''.join(f'<si><t>{s}</t></si>' for s in strings)
        archive.writestr('xl/sharedStrings.xml', f'<sst {ns}>{values}</sst>')
        head = ''.join(f'<c r="{c}1" t="s"><v>{i}</v></c>' for i, c in enumerate('ABDE'))
        control = '<f>1+2</f>' if formula else ''
        padding = ' ' * (2 * 1024 * 1024) if oversized else ''
        archive.writestr('xl/worksheets/sheet1.xml', f'''<worksheet {ns}><sheetData>
          <row r="1">{head}</row>
          <row r="2">
           <c r="A2" t="inlineStr"><is><t>bank</t></is></c>
           <c r="B2" t="s">{control}<v>4</v></c>
           <c r="D2" t="inlineStr"><is><t>The river reached the bank.</t></is></c>
           <c r="E2" t="s"><v>5</v></c>
          </row>{padding}</sheetData></worksheet>''')
    return doc.getvalue()


def exercise(page, url):
    def upload(name, data):
        page.set_input_files('#studyImport', dict(name=name, mimeType='application/octet-stream',
                                                  buffer=data if isinstance(data, bytes) else data.encode()))

    def download(button):
        with page.expect_download() as result:
            page.click(button)
        return result.value.path().read_bytes()

    def accept_next():
        page.once('dialog', lambda dialog: dialog.accept())

    def mobile():
        page.set_viewport_size(dict(width=360, height=760))
        page.wait_for_function('document.documentElement.scrollWidth <= innerWidth + 1', timeout=4000)
        page.set_viewport_size(dict(width=1440, height=900))

    page.goto(url + '#study/custom')
    run = page.locator('#studyRun')
    checks = page.locator('#studyCheckText')
    status = page.locator('#studyStatus')
    cover = page.locator('#studyList')
    page.click('#studyPastePanel summary')
    page.fill('#studyPaste', '目标词\t语境\t词性\t参考词义\tprediction\n'
              'bank\tThe river lapped <img src=x> at the bank.\tn\tcat.n.01\twrong\n'
              'bank\tThe river lapped <img src=x> at the bank.\t名词\tbank.n.01\twrong\n'
              'bank\tThe bank handles money.\tN\t\twrong')
    page.click('#studyParse')
    expect(checks).to_contain_text('3 句待修正', timeout=ASSET_TIMEOUT)
    expect(cover).to_contain_text('重复')
    expect(cover).to_contain_text('不属于')
    expect(cover.locator('img')).to_have_count(0)
    expect(run).to_be_disabled()
    expect(page.locator('#studySaveCases')).to_be_disabled()
    assert 'river lapped' not in page.evaluate('JSON.stringify(localStorage)')
    mobile()
    page.click('[data-remove="1"]')
    expect(checks).to_contain_text('2 句待修正')
    for sense in ['bank.n.01', 'depository_financial_institution.n.01']:
        page.click('#studyFirstIssue')
        expect(page.locator('#studyGold')).to_be_enabled()
        expect(page.locator('#studyGold')).to_have_value('')
        page.select_option('#studyGold', sense)
        expect(page.locator('#studyGloss')).not_to_be_empty()
        mobile()
        page.click('#studyAdd')
    expect(checks).to_contain_text('预检通过')
    page.fill('#studyHypothesis', '独立假设')
    page.click('#studyDraft')
    expect(status).to_contain_text('手动保存')
    page.reload()
    expect(run).to_be_disabled()
    page.click('#studyRestore')
    expect(page.locator('#studyHypothesis')).to_have_value('独立假设')
    expect(run).to_be_enabled(timeout=ASSET_TIMEOUT)
    accept_next()
    page.click('#studyForget')
    assert 'river lapped' not in page.evaluate('JSON.stringify(localStorage)')
    page.click('#studyRun')
    expect(page.locator('#studyTable tbody tr')).to_have_count(2)
    report = json.loads(download('#studyJSON'))
    assert len(report['lexicon_sha256']) == 64 and len(report['source_sha256']) == 64
    assert all(set(row) == {'target', 'pos', 'text', 'gold'} for row in report['cases'])
    del report['lexicon_sha256']
    accept_next()
    upload('legacy.json', json.dumps(report))
    expect(status).to_contain_text('原记录')
    page.click('#studyRun')
    expect(page.locator('#studyReplay')).to_contain_text('缺少独立词库摘要')
    expect(page.locator('#studyReplay')).to_contain_text('均与复算结果一致')
    accept_next()
    upload('my.csv', '\ufeffgold,text,part_of_speech,lemma\r\n'
                     'bank.n.01,"I said, ""Watch the bank.""\r\nThen it fell.",noun,bank')
    expect(page.locator('#studyCount')).to_contain_text('1 / 100')
    expect(run).to_be_enabled()
    assert json.loads(download('#studySaveCases'))[0]['text'] == 'I said, "Watch the bank."\nThen it fell.'
    upload('invalid.csv', 'target,text,gold,gold\nbank,x,y,z')
    expect(status).to_contain_text('表头重复')
    upload('large.tsv', 'target\ttext\n' + 'bank\ttext\n' * 101)
    expect(status).to_contain_text('最多 100')
    upload('formula.xlsx', workbook(formula=True))
    expect(status).to_contain_text('公式')
    upload('bomb.xlsx', workbook(oversized=True))
    expect(status).to_contain_text('XLSX')
    accept_next()
    upload('table.xlsx', workbook())
    expect(cover).to_contain_text('The river reached the bank.')
    expect(run).to_be_enabled()
    assert json.loads(download('#studySaveCases'))[0]['gold'] == 'bank.n.01'
    accept_next()
    upload('template.csv', download('#studyCSVTemplate'))
    expect(page.locator('#studyCount')).to_contain_text('2 / 100')
    expect(checks).to_contain_text('预检通过')
    mobile()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target', help='Pages build directory or deployed HTTPS URL')
    args = parser.parse_args()
    with serve(args.target) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('BROWSER'), args=['--disable-gpu'])
        page = browser.new_page(accept_downloads=True, locale='zh-CN')
        page.set_default_timeout(TIMEOUT)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: errors.append(r.url)
                if r.method != 'GET' or not r.url.startswith((url, 'blob:', 'data:')) else None)
        try:
            exercise(page, url)
            assert not errors, errors
        finally:
            browser.close()
    print('PASS CSV, TSV paste, XLSX, batch repair, draft privacy, replay and mobile', url)


if __name__ == '__main__':
    main()
