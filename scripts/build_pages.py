"""Build the public browser edition from reviewed inputs only."""
import argparse
import base64
import gzip
from hashlib import sha256
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server.http import dumps, openapi
from server.service import API, HTML, Service

WEB = ('app.css app.js challenge.css challenge.js challenges.json cross.css cross.js '
       'figures.js figures.css notebook.js notebook.css home.js sense-map.js shell.css research.css '
       'guide.css guide.js lab.js mark.svg shared.js study.css study.js corpus.js').split()
BROWSER = ('client.js', 'worker.js', 'packed.js', 'engine.js')
LICENSES = {'MIT': 'LICENSE', 'Notices': 'THIRD_PARTY_NOTICES.md',
            'ALLamended': 'examples/ALLamended-LICENSE.txt',
            'WordNet': 'source/wn/LICENSE.txt', 'OMW': 'source/zh/LICENSE.txt',
            'Dictionary': 'source/zh/NOTICES.txt'}


def relative(text):
    # A project site can sit under any prefix. Keep external references intact.
    return re.sub(r"""(?<=["'])/(atlas|assets/|openapi\.json)""",
                  lambda m: './atlas.html' if m[1] == 'atlas' else './' + m[1], text)


def web_atlas(atlas, loader):
    # Keep the standalone file unchanged and fail closed if its boot sequence changes.
    for island in ('payload','lexiconZh'):
        start = atlas.index(f'<script type="application/octet-stream" id="{island}">')
        end = atlas.index('</script>', start) + len('</script>')
        atlas = atlas[:start] + atlas[end:]
    start = atlas.index("  if(!('DecompressionStream'in window))", atlas.index('async function boot(){'))
    end = atlas.index('bootIndex(all);Lab.init(all.extra)', start)
    atlas = atlas[:start] + f"""  const {{packed}} = await import('./assets/{loader}')
  const status=msg=>{{$('#busy b').textContent=msg}}
  const [all,dictionary]=await Promise.all([packed('wordnet.bin',status),packed('dictionary.bin',status)])
  all.dict=dictionary
  """ + atlas[end:]
    start = atlas.index(" }catch(e){console.error(e);$('#busy').innerHTML=")
    end = atlas.index('\n}', start)
    atlas = atlas[:start] + """ }catch(e){
   $('#busy').innerHTML='<b>词库打开失败</b><p>'+esc(e.message)+'</p><button type="button">重新加载词库</button>'
   $('#busy button').onclick=()=>location.reload()
 }""" + atlas[end:]
    if 'id="payload"' in atlas or 'id="lexiconZh"' in atlas:
        raise ValueError('Unexpected embedded data in Pages atlas')
    return atlas.replace('<head>', '<head><link rel="icon" href="./assets/mark.svg">'
                         f'<link rel="modulepreload" href="./assets/{loader}">', 1)


def build(out):
    out = out.absolute()
    targets = {'.nojekyll', 'index.html', 'atlas.html', 'openapi.json',
               'assets/metadata.json', 'assets/wordnet.bin', 'assets/dictionary.bin', 'assets/report.bin', 'assets/sim.js'}
    targets.update('assets/' + name for name in [*WEB, *BROWSER])
    targets.update('licenses/' + name + '.txt' for name in LICENSES)
    # Never upload a stray file or traverse a link left in a reused output directory.
    if out.is_symlink() or (out.exists() and not out.is_dir()):
        raise ValueError('Choose an empty output directory')
    for path in out.rglob('*'):
        name = path.relative_to(out).as_posix()
        if path.is_symlink() or path.resolve() != out.resolve() / name or not (
            (name in targets and path.is_file()) or (name in ('licenses', 'assets') and path.is_dir())
        ):
            raise ValueError(f'Unexpected item in output directory: {name}')

    def emit(name, value):
        if name not in targets:
            raise ValueError(name)
        path = out / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(value.encode('utf-8') if isinstance(value, str) else value)
        targets.remove(name)

    atlas = HTML.read_text(encoding='utf-8')
    payload = atlas.split('id="payload">', 1)[1].split('<', 1)[0].strip()
    dictionary = atlas.split('id="lexiconZh">', 1)[1].split('<', 1)[0].strip()
    if base64.b64decode(dictionary, validate=True) != (ROOT/'source/zh/dictionary.gz').read_bytes():
        raise ValueError('Reassemble the HTML with the current dictionary before publishing')
    service = Service()
    report = service.call('cross', {})
    if report['source_sha256'] != service.health['source_sha256']:
        raise ValueError('Inconsistent report and WordNet source')
    packs = {}
    for name, raw in [('wordnet.bin', base64.b64decode(payload, validate=True)),
                      ('dictionary.bin', base64.b64decode(dictionary, validate=True)),
                      ('report.bin', gzip.compress(dumps(report), mtime=0))]:
        packs[name] = dict(size=len(raw), sha256=sha256(raw).hexdigest())
        emit('assets/' + name, raw)
    if packs['wordnet.bin']['sha256'] != report['lexicon_sha256']:
        raise ValueError('WordNet data differs from the report')
    scripts = {name: (ROOT / 'pages' / name).read_text(encoding='utf-8') for name in BROWSER}
    marker = '/*BUILD_MANIFEST*/{}'
    if scripts['packed.js'].count(marker) != 1:
        raise ValueError('Missing binary manifest in packed.js')
    scripts['packed.js'] = scripts['packed.js'].replace(marker, dumps(packs).decode())
    web = ROOT / 'web'
    index = (web / 'index.html').read_text(encoding='utf-8')
    index = index.replace('<html ', '<html data-pages ', 1)
    index = index.replace('<head>', '<head><meta name="referrer" content="no-referrer">', 1)
    # Make the homepage and its two fixed examples usable before the large graph
    # arrives. These are service responses for exact inputs, never reference labels.
    preview = []
    for case in service.call('benchmark', {})['rows'][:2]:
        request = {k:case[k] for k in ('target', 'text', 'pos')}
        preview.append(service.call('context', request))
    bootstrap = dumps(dict(health=service.health, preview=preview)).decode().replace('<', '\\u003c')
    index = index.replace('<body>', '<body><script type="application/json" id="releaseData">' +
                          bootstrap + '</script>', 1)
    if '<html data-pages ' not in index:
        raise ValueError('The browser edition requires data-pages')
    # Give the HTML and module graph one release key, including the binary manifest.
    # An older cached module must not consume the current release's report schema.
    digest = sha256(index.encode())
    digest.update((ROOT / 'source/mathwn/sim.js').read_bytes())
    for name in WEB:
        digest.update((web / name).read_bytes())
    for source in scripts.values():
        digest.update(source.encode())
    key = digest.hexdigest()[:16]

    def versioned(text):
        return re.sub(r'''(?<=["'])(\./(?:assets/)?[A-Za-z0-9_-]+\.(?:js|css|json))(?=["'])''',
                      lambda match: match[1] + '?v=' + key, relative(text))

    emit('atlas.html', web_atlas(atlas, 'packed.js?v=' + key))
    for name, text in scripts.items():
        emit('assets/' + name, versioned(text))
    emit('index.html', versioned(index))
    emit('.nojekyll', b'')
    for name in WEB:
        asset = web / name
        emit('assets/' + name, versioned(asset.read_text(encoding='utf-8'))
             if name.endswith('.js') else asset.read_bytes())
    emit('assets/sim.js', (ROOT / 'source/mathwn/sim.js').read_bytes() + b'\nexport {Sim}\n')
    for name, src in LICENSES.items():
        emit('licenses/' + name + '.txt', (ROOT / src).read_bytes())

    emit('openapi.json', dumps(openapi()))
    emit('assets/metadata.json', dumps(dict(health=service.health, catalog=API,
                                           benchmark=service.call('benchmark', {}))))
    if targets:
        raise ValueError(f'Missing outputs: {sorted(targets)}')
    print('Pages build:', out, 'instances:', [len(d['rows']) for d in report['datasets']])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / 'artifacts/site')
    build(parser.parse_args().out)
