"""Build the public browser edition from reviewed inputs only."""
import argparse
import base64
import gzip
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server.http import dumps, openapi
from server.service import API, HTML, Service

WEB = ('app.css app.js challenge.css challenge.js challenges.json cross.css cross.js '
       'guide.css guide.js lab.js mark.svg shared.js study.css study.js').split()
BROWSER = ('client.js', 'worker.js', 'packed.js', 'engine.js')
LICENSES = {'ALLamended': 'examples/ALLamended-LICENSE.txt',
            'WordNet': 'source/wn/LICENSE.txt', 'OMW': 'source/zh/LICENSE.txt'}


def relative(text):
    # A project site can sit under any prefix. Keep external references intact.
    return re.sub(r"""(?<=["'])/(atlas|assets/|openapi\.json)""",
                  lambda m: './atlas.html' if m[1] == 'atlas' else './' + m[1], text)


def build(out):
    out = out.absolute()
    targets = {'.nojekyll', 'index.html', 'atlas.html', 'openapi.json',
               'assets/metadata.json', 'assets/wordnet.bin', 'assets/report.bin', 'assets/sim.js'}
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

    web = ROOT / 'web'
    index = (web / 'index.html').read_text(encoding='utf-8')
    index = index.replace('<html ', '<html data-pages ', 1)
    index = index.replace('<head>', '<head><meta name="referrer" content="no-referrer">', 1)
    if '<html data-pages ' not in index:
        raise ValueError('The browser edition requires data-pages')
    emit('index.html', relative(index))
    emit('.nojekyll', b'')
    for name in WEB:
        asset = web / name
        emit('assets/' + name, relative(asset.read_text(encoding='utf-8'))
             if name.endswith('.js') else asset.read_bytes())
    for name in BROWSER:
        emit('assets/' + name, (ROOT / 'pages' / name).read_bytes())
    emit('assets/sim.js', (ROOT / 'source/mathwn/sim.js').read_bytes() + b'\nexport {Sim}\n')
    for name, src in LICENSES.items():
        emit('licenses/' + name + '.txt', (ROOT / src).read_bytes())

    atlas = HTML.read_bytes()
    payload = atlas.split(b'id="payload">', 1)[1].split(b'<', 1)[0].strip()
    emit('assets/wordnet.bin', base64.b64decode(payload, validate=True))
    emit('atlas.html', atlas.replace(b'<head>', b'<head><link rel="icon" href="./assets/mark.svg">', 1))
    emit('openapi.json', dumps(openapi()))
    service = Service()
    emit('assets/metadata.json', dumps(dict(health=service.health, catalog=API,
                                           benchmark=service.call('benchmark', {}))))
    report = service.call('cross', {})
    if report['source_sha256'] != service.health['source_sha256']:
        raise ValueError('Inconsistent report and WordNet source')
    emit('assets/report.bin', gzip.compress(dumps(report), mtime=0))
    if targets:
        raise ValueError(f'Missing outputs: {sorted(targets)}')
    print('Pages build:', out, 'instances:', [len(d['rows']) for d in report['datasets']])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / 'artifacts/site')
    build(parser.parse_args().out)
