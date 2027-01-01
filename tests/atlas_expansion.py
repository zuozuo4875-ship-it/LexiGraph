"""Offline interaction and provenance checks against the assembled single file."""
import csv
import io
import json
import os
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

from playwright.sync_api import sync_playwright


def check(browser, url, mobile):
    width, height = (390, 844) if mobile else (1440, 900)
    page = browser.new_page(viewport=dict(width=width, height=height),
                            has_touch=mobile, offline=True, accept_downloads=True,
                            reduced_motion="no-preference")
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)
    # Record only visible canvas labels, not the offscreen text measurement
    # canvas. This catches 3D regressions that leave the SVG layer intact.
    page.add_init_script("""{
        const proto = CanvasRenderingContext2D.prototype, draw = proto.fillText;
        proto.fillText = function (s, ...args) {
            if (this.canvas.closest('#orbit')) (this.canvas.rendered ??= new Set()).add(s);
            return draw.call(this, s, ...args);
        };
    }""")
    page.goto(url)
    page.wait_for_selector("#busy[hidden]", state="attached", timeout=20000)
    js, click = page.evaluate, page.click

    def export(ext):
        click("#export")
        with page.expect_download() as download:
            click(f'[data-ext="{ext}"]')
        return download.value.path().read_bytes()

    def bilingual_nodes():
        assert js(r"""bilingual && nodes.every(n=>{
            const g=document.getElementById('n'+n.uid)
            const rendered=lang=>[...g.querySelectorAll('text[lang="'+lang+'"]')]
                .filter(t=>t.getComputedTextLength()>0).map(t=>t.textContent).join('')
            return rendered('en') && /\p{Script=Han}/u.test(rendered('zh-Hans')) &&
                g.getAttribute('aria-label').includes(gloss(n.id)) &&
                /\p{Script=Han}/u.test(meaningZh(n.id)) &&
                g.querySelector('desc').textContent.includes(meaningZh(n.id))
        })""")

    # Default map remains a tree. A known concept with non-tree edges is
    # accessible even from a sparse neighbourhood on a small screen.
    assert js("!showCross && !crossPairs.length && !document.querySelector('.atlas-cross')")
    if not mobile:
        assert js("nodes.length===17")
    assert js("getComputedStyle(document.documentElement).colorScheme==='light'")
    bilingual_nodes()
    click("#atlasList")
    assert page.locator("#atlasRows button").count() == js("nodes.length")
    page.fill("#atlasDirectory input", "橡树")
    page.locator("#atlasRows button").filter(has_text="oak").first.click()
    assert js("!modal.open && chosen().w==='oak' && document.querySelectorAll('#edges .on-path').length===2")
    click("#fit")
    click("#language")
    assert js("!bilingual && !document.querySelector('#nodes text[lang=zh-Hans]')")
    click("#language")
    bilingual_nodes()
    # Only the selected node gets a steady halo, with no ambient animation.
    assert js("""[...document.querySelectorAll('.node')].every(n=>{
        const glow=getComputedStyle(n.querySelector('.face')).filter!=='none'
        return glow===n.classList.contains('selected')
    }) && document.querySelectorAll('.node.selected').length===1""")
    assert js("!document.querySelector('#map').getAnimations({subtree:true}).some(a=>a.effect.getTiming().iterations===Infinity)")
    page.click("#n1")
    page.wait_for_selector("#n1.selected")
    assert js("""getComputedStyle(document.querySelector('#n1 .face')).filter!=='none' &&
        getComputedStyle(document.querySelector('#n0 .face')).filter==='none'""")
    click("#atlasCounts")
    click("#crossExample")
    assert js("S[root().id][0]==='cat.n.01' && showCross && crossPairs.length>0")
    original = js("nodes.map(n=>[n.uid,n.x,n.y])")
    click("#growAtlas")
    bilingual_nodes()
    assert js("nodes.map(n=>[n.uid,n.x,n.y])")[:len(original)] == original
    assert js("nodes.length") > len(original)
    assert js("""visibleCrossPairs().every(({a,b,edges})=>
        a.k!=='syn'&&b.k!=='syn'&&a.par!==b.uid&&b.par!==a.uid&&
        edges.every(e=>{
            const s=byID(e.source),t=byID(e.target)
            return S[s.id][5].some(([p,id,i,j])=>
                p===e.symbol && id===t.id && flags.includes(relmap[p][0]) &&
                (i<0 || S[s.id][2][i]===e.sourceLemma && norm(s.w)===norm(e.sourceLemma)) &&
                (j<0 || S[id][2][j]===e.targetLemma && norm(t.w)===norm(e.targetLemma)))
        }))""")
    arcs = js("visibleCrossPairs().length")
    evidence = js("visibleCrossPairs().flatMap(p=>p.edges)")
    assert 0 < arcs <= 32 and len(evidence) >= arcs
    assert page.locator(".atlas-cross").count() == arcs
    click("#atlasCounts")
    assert evidence[0]["symbol"] in page.locator("#inner pre").first.inner_text()
    uid = int(page.locator("[data-atlas-point]").first.get_attribute("data-atlas-point"))
    page.locator("[data-atlas-point]").first.click()
    assert js("chosen().uid") == uid
    click("#fit")
    if not mobile:
        data = json.loads(export("json"))
        by_uid = {node["uid"]: node for node in data["nodes"]}
        assert len(by_uid) == js("nodes.length")
        assert all(n["chinese"] and n["definition_zh"] and n["definition_zh_source"]
                   and n["depth"] >= 0 for n in data["nodes"])
        assert [e for e in data["edges"] if e["role"] == "cross"] == [
            dict(e, role="cross") for e in evidence]
        rows = list(csv.DictReader(io.StringIO(export("csv").decode("utf-8-sig"))))
        assert len(rows) == len(data["edges"])
        assert sum(r["role"] == "cross" for r in rows) == len(evidence)
        for row, edge in zip(rows, data["edges"], strict=True):
            for end in ("source", "target"):
                n = by_uid[edge[end]]
                assert row[end + "_zh"] == " / ".join(n["chinese"])
                assert row[end + "_definition_zh"] == n["definition_zh"]
                assert row[end + "_definition_zh_source"] == n["definition_zh_source"]
        graph = ET.fromstring(export("graphml"))
        assert len(graph.findall(".//{*}edge")) == len(rows)
        assert len(graph.findall(".//{*}node")) == len(by_uid)
        for element in graph.findall(".//{*}node"):
            n = by_uid[int(element.get("id")[1:])]
            assert element.find('{*}data[@key="gloss_zh"]').text == n["definition_zh"]
            assert element.find('{*}data[@key="gloss_zh_source"]').text == n["definition_zh_source"]
            assert int(element.find('{*}data[@key="depth"]').text) == n["depth"]
        svg = ET.fromstring(export("svg"))
        groups = svg.findall(".//{*}g[@data-uid]")
        assert len(groups) == len(by_uid)
        for group in groups:
            assert group.find('.//{*}text[@lang="zh-Hans"]') is not None
            assert by_uid[int(group.get("data-uid"))]["definition_zh"] in group.find("{*}desc").text
        assert len(svg.findall(".//{*}path[@class='atlas-cross']")) == arcs
        assert len(svg.findall(".//{*}circle[@class='aura']")) == 1
        assert len(svg.findall(".//{*}circle[@filter='url(#selectionGlow)']")) == 1
        assert export("png").startswith(b"\x89PNG")
    click("#spaceBtn")
    page.wait_for_selector("#orbit canvas")
    assert page.locator("#orbit button").get_attribute("aria-pressed") == "false"
    assert js("Lab.is3D() && document.querySelector('#orbit canvas').width>0")
    page.wait_for_function("document.querySelector('#orbit canvas').rendered?.has(gloss(root().id))")
    click("#atlasList")
    page.fill("#atlasDirectory input", "cat.n.01")
    page.press("#atlasDirectory input", "Enter")
    assert js("Lab.is3D() && !modal.open && chosen()===root()")
    click("#language")
    page.wait_for_function("document.querySelector('#orbit canvas').rendered?.has('cat')")
    assert js(r"""![...document.querySelector('#orbit canvas').rendered].some(t=>/\p{Script=Han}/u.test(t))""")
    click("#language")
    page.wait_for_function("document.querySelector('#orbit canvas').rendered?.has(gloss(root().id))")
    if not mobile:
        assert export("png").startswith(b"\x89PNG")
    click("#crossAtlas")
    assert js("!showCross && !document.querySelector('.atlas-cross')")
    click("#spaceBtn")
    if not mobile:
        tree = json.loads(export("json"))
        assert len(tree["edges"]) == len(tree["nodes"]) - 1
    click("#crossAtlas")
    click("#home")
    click("#prev")
    assert js("showCross && visibleCrossPairs().length") == arcs
    click("#home")
    for _ in range(7):
        click("#growAtlas")
    assert js("nodes.length") == (60 if mobile else 96)
    assert js("Math.max(...nodes.map(n=>n.d))>3")
    assert js("nodes.every(a=>nodes.every(b=>a===b||distance(a,b)>=a.r+b.r))")
    assert js("new Set(nodes.map(edgeKey)).size===nodes.length")
    bilingual_nodes()
    click("#atlasList")
    assert page.locator("#atlasRows button").count() == js("nodes.length")
    assert js("""nodes.every(n=>{
        const row=document.querySelector('[data-locate="'+n.uid+'"]')
        return row.textContent.includes(n.w)&&row.textContent.includes(gloss(n.id))&&
            row.textContent.includes(meaningZh(n.id))
    })""")
    last = page.locator("#atlasRows button").last
    uid = int(last.get_attribute("data-locate"))
    last.click()
    assert js("chosen().uid") == uid
    page.wait_for_function("pan.k >= 1")
    click("#crossAtlas")
    # A relation filter rebuilds the graph and clears stale cross-links.
    click('#legend [data-k="syn"]')
    assert js("!crossPairs.length && nodes.slice(1).every(n=>n.k==='syn')")
    assert not errors, errors
    print(f"PASS {width}x{height}, {arcs} cross-pairs, {len(evidence)} validated pointers")
    page.close()


if __name__ == "__main__":
    default = Path(__file__).resolve().parents[1] / "LexiGraph-Research.html"
    url = (Path(sys.argv[1]) if len(sys.argv) > 1 else default).resolve().as_uri()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("BROWSER"))
        for mobile in (False, True):
            check(browser, url, mobile)
        browser.close()
