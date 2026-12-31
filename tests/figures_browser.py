"""Verify the rendered cross-corpus matrix and its three publication exports."""
import argparse
import json
import os
import re
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright
from pages_browser import serve, TIMEOUT, ASSET_TIMEOUT

CORPORA = ('senseval2', 'senseval3', 'semeval2013', 'semeval2015')


def verify_pdf(payload, labels):
    assert payload.startswith(b'%PDF-1.4') and b'/Subtype /Image' not in payload
    assert payload.count(b'/Type /Page ') == 1 and b'/BaseFont /Helvetica' in payload
    # Validate byte offsets even on machines without a PDF renderer.
    offset = int(payload.split(b'startxref\n')[1].splitlines()[0])
    xref = payload[offset:].splitlines()
    assert xref[0] == b'xref'
    for index in range(1, int(xref[1].split()[1])):
        start = int(xref[index + 2][:10])
        assert payload[start:].startswith(f'{index} 0 obj\n'.encode())
    size, stream = re.search(rb'/Length (\d+) >>\nstream\n(.*?)endstream', payload, re.S).groups()
    assert len(stream) == int(size)
    texts = re.findall(rb'Td \((.*?)\) Tj ET', stream)
    assert [s.decode('ascii').replace(r'\(', '(').replace(r'\)', ')') for s in texts] == labels


def exercise(page, base):
    def download(selector):
        with page.expect_download() as d:
            page.locator(selector).click()
        return d.value.suggested_filename, d.value.path().read_bytes()

    page.goto(base + '#cross')
    page.locator('#crossRun').click()
    expect(page.locator('#crossMatrix tbody tr')).to_have_count(5, timeout=ASSET_TIMEOUT)
    _, raw = download('#crossJSON')
    report = json.loads(raw)
    assert len(report['methods']) == 7 and 'transformer' in report['methods']
    page.locator('.lxFigures summary').click()
    for metric, scope, pos in [('accuracy', 'all', 'all'), ('coverage', 'unique', 'n'),
                               ('conditional', 'all', 'v')]:
        page.select_option('#crossScope', scope)
        page.select_option('#crossPos', pos)
        page.select_option('#crossMetric', metric)
        preview = page.locator('.lxFigures svg')
        expect(preview).to_be_visible()
        # Keep all title, axis, measurement and source labels inside the viewBox.
        assert preview.evaluate("""svg => {
            const boxes = [...svg.querySelectorAll('text')].map(t => t.getBBox())
            const {width, height} = svg.viewBox.baseVal
            return boxes.every((b, i) => b.x >= 0 && b.y >= 0 &&
                b.x+b.width <= width && b.y+b.height <= height &&
                boxes.slice(i+1).every(a => Math.min(b.x+b.width, a.x+a.width) <= Math.max(b.x, a.x)
                    || Math.min(b.y+b.height, a.y+a.height) <= Math.max(b.y, a.y)+2))
        }""")
        rows = page.locator('#crossMatrix tbody tr').evaluate_all("""rows => Object.fromEntries(rows.map(row => [
            row.querySelector('[data-cross-set]').dataset.crossSet,
            [...row.querySelectorAll('td small')].map(el => el.innerText.split('/').map(Number))
        ]))""")
        values, denominators, retained = [], [], []
        for key in CORPORA:
            assert len(rows[key]) == 7
            # First sense always answers, so its denominator is N for all three metrics.
            retained.append(rows[key][report['methods'].index('first')][1])
            for hits, denominator in rows[key]:
                values.append(100 * hits / denominator if denominator else None)
                if retained[-1]:
                    denominators.append(denominator)
        exports = {}
        for ext in ('svg', 'tex', 'pdf'):
            name, exports[ext] = download(f'[data-figure="{ext}"]')
            assert name.endswith('.' + ext) and '-'+scope+'-'+pos+'-' in name
            for digest in (report['engine_sha256'], report['cases_sha256'], report['transformer']['scores_sha256']):
                assert digest.encode() in exports[ext]
        xml = ElementTree.fromstring(exports['svg'])
        labels = [t.text for t in xml.findall('{*}text')]
        assert labels == preview.locator('text').all_text_contents()
        assert [int(s[2:]) for s in labels if s.startswith('N=')] == retained
        if scope == pos == 'all':
            assert retained == [1645, 1375, 1152, 745]
        rates = [s for s in labels if re.fullmatch(r'(\d+\.\d\d|--)', s)]
        assert len(rates) == len(values)
        for actual, expected in zip(rates, values):
            if expected is None:
                assert actual == '--'
            else:
                assert abs(float(actual) - expected) <= .00500001
        if metric == 'conditional':
            assert '--' in rates  # the noun-only corpus has no retained verbs
            counts = [int(s[1:-1]) for s in labels if re.fullmatch(r'\(\d+\)', s)]
            assert counts == denominators
        verify_pdf(exports['pdf'], labels)
        table = exports['tex'].decode()
        assert r'\begin{table*}' in table and r'\end{table*}' in table
        lines = [s for s in table.splitlines() if s.count('&') == 4][2:]
        assert len(lines) == 7
        for i, line in enumerate(lines):
            assert [v.strip().split()[0] for v in line.split('&')[1:]] == rates[i::7]
    page.set_viewport_size({'width': 390, 'height': 844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    assert page.locator('.lxFigureFrame').evaluate('el => el.scrollWidth > el.clientWidth')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target', help='Build directory or deployed HTTPS project URL')
    args = parser.parse_args()
    with serve(args.target) as base, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('BROWSER'), headless=True)
        page = browser.new_page(accept_downloads=True)
        page.set_default_timeout(TIMEOUT)
        page.set_default_navigation_timeout(ASSET_TIMEOUT)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        try:
            exercise(page, base)
            assert not errors, errors
        finally:
            browser.close()
    print('PASS SVG, vector PDF, LaTeX, metric filters, undefined denominators and mobile layout')


if __name__ == '__main__':
    main()
