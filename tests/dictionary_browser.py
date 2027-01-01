"""Exercise the bilingual atlas and its dictionary on desktop and mobile."""
import os
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


def check(browser, url, mobile):
    width, height = (360, 800) if mobile else (1366, 768)
    offline = url.startswith("file:")
    page = browser.new_page(viewport=dict(width=width, height=height),
                            offline=offline, has_touch=mobile, locale="zh-CN",
                            reduced_motion="reduce")
    page.set_default_timeout(9000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if offline:
        page.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)
    page.goto(url, timeout=90000)
    page.wait_for_selector("#busy[hidden]", state="attached", timeout=90000)
    js, click = page.evaluate, page.click
    search = page.locator("#query")

    def find(word, expected):
        search.fill(word)
        search.press("Enter")
        assert js("S[root().id][0]") == expected, (word, js("S[root().id][0]"))
        assert not page.locator("#results").is_visible()

    def fit():
        assert js("""['#details','#results','#popup'].every(sel=>{
          const box=document.querySelector(sel)
          return box.hidden || box.scrollWidth<=box.clientWidth+1
        }) && document.body.scrollWidth<=innerWidth+1""")

    assert js("bilingual && S[root().id][0]==='forest.n.01'")
    search.fill("bank")
    assert js("matches.filter(e=>e.exact).length===18")
    assert js("""matches.filter(e=>e.exact).every(({id},i)=>{
        const item=document.getElementById('match-'+i)
        return item.querySelector('strong').textContent===gloss(id) &&
           item.textContent.includes(meaningZh(id)) && item.textContent.includes(S[id][3])
    })""")
    assert "河岸" in page.locator("#match-0").inner_text()
    assert "银行" in page.locator("#match-1").inner_text()
    fit()
    click('[data-match-pos="动词"]')
    assert js("matches.length===8 && matches.every(e=>S[e.id][1]==='v')")
    search.press("Enter")
    assert js("S[root().id][1]==='v'")
    search.fill("bank")
    search.press("ArrowDown")
    search.press("Enter")
    assert js("S[root().id][0]==='depository_financial_institution.n.01'")
    if mobile:
        assert page.locator(".def-zh").is_visible()
        click("#fold")
    else:
        page.hover("#n0")
        page.wait_for_selector("#tooltip .tip-zh")
        assert page.locator("#tooltip .tip-zh").inner_text() == js("meaningZh(root().id)")
    assert "存款" in page.locator(".def-zh").inner_text()
    assert "deposits" in page.locator(".def-en").inner_text()
    assert page.locator(".provenance small").inner_text()
    assert page.locator(".example").first.is_visible()
    click(".examples-more summary")
    assert page.locator(".example").nth(1).is_visible()
    assert js("""[...document.querySelectorAll('.example')].every((el,i)=>{
      const t=exampleZh(root().id,i)
      return !t || el.textContent.includes(t) && el.textContent.includes(exampleSourceZh(root().id,i))
    })""")
    assert js("!ipaOf('bank') || document.querySelector('.ipa').textContent===ipaOf('bank')")
    assert js("""document.querySelector('.topline .listen').hidden===
      !window.speechSynthesis?.getVoices().some(v=>v.localService && /^en([-_]|$)/i.test(v.lang))""")
    click("#save")
    click("#senses")
    assert page.locator("#popup .choice").count() == 18
    assert "银行" in page.locator("#popup .choice.on").inner_text()
    click('#popup [data-pos="名词"]')
    fit()
    assert page.locator("#popup .choice").count() == 10
    page.locator("#popup .choice").first.click()
    assert "河岸" in page.locator(".hero .zh").inner_text()
    if mobile:
        assert js("info.classList.contains('open')")
    click("#after")
    assert "银行" in page.locator(".hero .zh").inner_text()
    page.locator(".grouphead").first.click()
    assert page.locator(".listitems .item small").first.inner_text() == "金融机构"
    fit()
    if mobile:
        click("#fold")
    click("#book")
    assert "存款" in page.locator("#popup .choice").first.inner_text()
    page.locator("#popup .choice").first.click()
    find("河岸", "bank.n.01")
    find("银行", "depository_financial_institution.n.01")
    search.fill("吸收存款")
    assert js("""matches.some(e=>S[e.id][0]==='depository_financial_institution.n.01' &&
            e.sub==='释义匹配' && !e.exact)""")
    search.press("Escape")
    # The dictionary promotes frequent parts of speech. Research data and
    # sense numbering must still use WordNet's original order.
    find("run", "run.v.01")
    assert js("S[W.run[0]][0]==='run.n.01'")
    assert js("""document.getElementById('senses').textContent.includes(
        (W.run.indexOf(root().id)+1)+' / '+W.run.length)""")
    find("good", "good.a.01")
    find("be", "be.v.01")
    find("Be", "beryllium.n.01")
    find("children", "child.n.01")
    find("mice", "mouse.n.01")
    find("women", "woman.n.01")
    find("ran", "run.v.01")
    if mobile:
        click("#fold")
    click('[data-lookup="running"]')
    assert search.input_value() == "running"
    assert js("""matches.some(e=>S[e.id][0]==='run.v.01' && e.sub.includes('原形'))""")
    search.press("Escape")
    find("dog.n.01", "dog.n.01")
    assert page.locator('[data-lookup="dogged"]').count() == 0
    find("depository_financial_institution.n.01", "depository_financial_institution.n.01")
    fit()
    click("#language")
    assert not js("bilingual")
    assert page.locator("#info .zh,#info .def-zh,#info .example-zh").count() == 0
    assert page.locator(".def-en").is_visible()
    search.fill("bank")
    assert page.locator("#results .entry-zh").count() == 0
    search.press("Escape")
    click("#language")
    assert page.locator(".def-zh").is_visible()
    click('[data-page="pair"]')
    assert page.locator(".pairZh").count() == 2
    assert js("""[...document.querySelectorAll('#routeVector [data-at]')].every(
        g=>/[\u3400-\u9fff]/.test(g.querySelector('text:last-child').textContent))""")
    click('[data-at="1"]')
    assert js(r"/[\u3400-\u9fff]/.test(document.querySelector('#stepInfo p').textContent)")
    page.fill("#inA", "银行")
    assert "银行" in page.locator(".pickerMenu:visible .choice").first.inner_text()
    page.press("#inA", "Enter")
    assert "存款" in page.locator(".pairZh").first.inner_text()
    assert not errors, errors
    print(f"PASS {width}x{height} bilingual lookup, POS, forms, definitions, saved senses and comparison")
    page.close()


if __name__ == "__main__":
    default = Path(__file__).resolve().parents[1] / "LexiGraph-Research.html"
    target = sys.argv[1] if len(sys.argv) > 1 else str(default)
    url = target if target.startswith(("http://", "https://")) else Path(target).resolve().as_uri()
    with sync_playwright() as pl:
        browser = pl.chromium.launch(executable_path=os.environ.get("BROWSER"))
        for mobile in (False, True):
            check(browser, url, mobile)
        browser.close()
