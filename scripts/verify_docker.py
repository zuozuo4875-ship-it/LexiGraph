"""Build an isolated Compose project and verify the actual published service twice."""
from __future__ import annotations

import hashlib
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.smoke import HOST, SmokeError, check, request
from server.service import HTML, VERSION, source_ids

SERVICE = 'lexigraph'
COUNTS = dict(demo=36, senseval2=1645, senseval3=1375, semeval2013=1152, semeval2015=745)
METHODS = ['first', 'gloss', 'local', 'extended', 'fallback', 'transfer', 'transformer']


def run(*args, capture=False, timeout=60):
    env = dict(os.environ, LEXIGRAPH_BIND=HOST, LEXIGRAPH_PUBLIC_ORIGIN='',
               COMPOSE_DISABLE_ENV_FILE='1')
    proc = subprocess.run(['docker', *args], cwd=ROOT, env=env, check=True,
                          stdin=subprocess.DEVNULL, stdout=subprocess.PIPE if capture else None,
                          encoding='utf-8', errors='replace', timeout=timeout)
    return proc.stdout.strip() if capture else None


def isolated_config(project):
    """Keep build and runtime settings, letting Docker atomically allocate a host port."""
    rendered = run('compose', '-p', project, '-f', 'compose.yaml', 'config', '--format', 'json',
                   capture=True)
    config = json.loads(rendered)
    check(set(config['services']) == {SERVICE}, 'expected one LexiGraph service')
    svc = config['services'][SERVICE]
    check('build' in svc and not any(k in svc for k in ('container_name', 'image', 'volumes')),
          'expected a project-local build without fixed container names, images or mounts')
    ports = svc['ports']
    check(len(ports) == 1 and ports[0]['target'] == 8765 and ports[0]['host_ip'] == HOST,
          'expected one loopback port mapped to container port 8765')
    ports[0].pop('published', None)
    return config


def wait_healthy(cid):
    deadline = time.monotonic() + 150
    while time.monotonic() < deadline:
        info = json.loads(run('inspect', '--type', 'container', cid, capture=True))[0]
        state = info['State']
        health = state['Health']['Status']
        check(state['Running'] and health != 'unhealthy',
              f"container state={state['Status']} health={health}")
        if health == 'healthy':
            check(info['HostConfig']['ReadonlyRootfs'], 'container root is writable')
            bindings = info['NetworkSettings']['Ports']['8765/tcp']
            check(len(bindings) == 1 and bindings[0]['HostIp'] == HOST,
                  'published port is not restricted to IPv4 loopback')
            port = int(bindings[0]['HostPort'])
            check(0 < port < 65536, 'invalid host port')
            uid = run('exec', cid, 'python', '-c', 'import os; print(os.geteuid())', capture=True)
            check(uid == '10001', 'expected unprivileged UID 10001')
            print(f'PASS healthy, read-only, UID {uid}, http://{HOST}:{port}/', flush=True)
            return port, state['StartedAt']
        time.sleep(2)
    raise SmokeError('timed out waiting for Docker HEALTHCHECK')


def check_service(port):
    """Use the host port, bypassing any system HTTP proxy."""
    health = request(port, 'health')
    check((health['status'], health['version'], health['wordnet'], health['senses'],
           health['pairs']) == ('ok', VERSION, '3.0', 117659, 999), 'service version or corpus')
    check(health['source_sha256'] == hashlib.sha256(HTML.read_bytes()).hexdigest(), 'WordNet HTML')
    check(health['lexicon_sha256'] == source_ids()['lexicon_sha256'], 'WordNet payload')
    bank = request(port,'senses',dict(word='银行'))['items'][0]
    check(bank['synset']=='depository_financial_institution.n.01' and
          '存款' in bank['gloss_zh'] and '支票' in bank['examples_zh'][0], 'Chinese dictionary')
    for route, path in [('/assets/corpus.js', ROOT/'web/corpus.js'),
                        ('/assets/study.js', ROOT/'web/study.js'),
                        ('/assets/lab.js', ROOT/'web/lab.js'),
                        ('/assets/notebook.js', ROOT/'web/notebook.js'),
                        ('/', ROOT/'web/index.html'), ('/assets/cross.js', ROOT/'web/cross.js'),
                        ('/assets/home.js', ROOT/'web/home.js'),
                        ('/assets/sense-map.js', ROOT/'web/sense-map.js'),
                        ('/assets/shell.css', ROOT/'web/shell.css'),
                        ('/assets/research.css', ROOT/'web/research.css'),
                        ('/atlas', HTML)]:
        conn = HTTPConnection(HOST, port, timeout=30)
        try:
            conn.request('GET', route)
            res = conn.getresponse()
            check(res.status == 200 and res.read() == path.read_bytes(), f'asset mismatch {route}')
        finally:
            conn.close()
    context = dict(target='bank', text='Our bank accepts cash deposits and lends money.', pos='n')
    request(port, 'context', context, 403, foreign=True)
    prediction = request(port, 'context', context)
    check(prediction['prediction'] == 'depository_financial_institution.n.01', 'bank prediction')
    check(request(port, 'pair', dict(a='dog.n.01', b='cat.n.01'))['distance'] == 4, 'dog/cat distance')
    walk = request(port, 'diffusion', dict(word='forest.n.01'))
    check((walk['nodes'], walk['edges']) == (234, 488), 'forest diffusion')
    print(f'PASS LexiGraph {VERSION}, corpus, assets, origin check, WSD, similarity, diffusion',
          flush=True)
    doc = request(port, 'cross', timeout=180)
    check(doc['version'] == VERSION and doc['source_sha256'] == health['source_sha256'],
          'cross report provenance')
    check(doc['lexicon_sha256'] == health['lexicon_sha256'], 'report lexicon mismatch')
    check(doc['methods'] == METHODS and len(doc['datasets']) == len(COUNTS), 'methods or datasets')
    check({d['id']: len(d['rows']) for d in doc['datasets']} == COUNTS, 'cross dataset counts')
    check(doc['transformer']['instances'] == 4953 and doc['transformer']['file_sha256'] ==
          hashlib.sha256((ROOT/'examples/minilm.json').read_bytes()).hexdigest(), 'model scores')
    tests = doc['inference']['tests']
    check(len(tests) == 24 and all(0 <= t['p'] <= t['p_holm'] <= 1 for t in tests),
          'Transformer pair tests or Holm adjustment')
    print('PASS verified MiniLM scores and 24 Holm-adjusted contrasts', flush=True)
    for d in doc['datasets']:
        check(d['id'] not in d['train'] and 'demo' not in d['train'], 'held-out labels in training')
        for method in METHODS:
            hits = sum(row['results'][method]['prediction'] in row['gold'] for row in d['rows'])
            check(hits == d['stats']['methods'][method]['correct'], f"{d['id']} {method} accuracy")
    digest = hashlib.sha256(json.dumps(doc, sort_keys=True, allow_nan=False).encode()).hexdigest()
    print('PASS seven methods, 36 reference cases + 4917 external instances. SHA-256', digest, flush=True)
    return digest


def verify():
    check(shutil.which('docker'), 'docker not found. Start Docker with Linux containers and Compose v2.')
    run('compose', 'version')
    check(run('info', '--format', '{{.OSType}}', capture=True) == 'linux',
          'a running Linux container engine is required')
    project = 'lexigraph-check-' + secrets.token_hex(6)
    print('Temporary project', project, flush=True)
    with tempfile.TemporaryDirectory(prefix=project) as tmp:
        file = Path(tmp) / 'compose.json'
        file.write_text(json.dumps(isolated_config(project)), encoding='utf-8')

        def compose(*args, **kwargs):
            return run('compose', '--project-directory', str(ROOT), '-p', project,
                       '-f', str(file), *args, **kwargs)

        try:
            compose('build', SERVICE, timeout=600)
            compose('up', '-d', '--no-build', SERVICE, timeout=120)
            cid = compose('ps', '-q', SERVICE, capture=True)
            check(cid and len(cid.splitlines()) == 1, 'expected one running container')
            first_port, started = wait_healthy(cid)
            before = check_service(first_port)
            compose('restart', '--timeout', '5', SERVICE)
            next_port, restarted = wait_healthy(cid)
            check(started != restarted, 'container did not restart')
            check(before == check_service(next_port), 'cross report changed after restart')
            print('PASS restarted container produced identical results', flush=True)
        except (Exception, KeyboardInterrupt):
            for args in [('ps', '-a'), ('logs', '--no-color', '--tail', '50', SERVICE)]:
                try:
                    compose(*args, timeout=20)
                except (OSError, subprocess.SubprocessError):
                    pass
            raise
        finally:
            compose('down', '--timeout', '5', '--rmi', 'local', timeout=120)
            check(not compose('ps', '-a', '-q', capture=True), 'temporary containers still present')
    print('PASS Docker verification and temporary project cleanup', flush=True)


if __name__ == '__main__':
    try:
        verify()
    except (OSError, HTTPException, SmokeError, subprocess.SubprocessError,
            ValueError, KeyError, IndexError, TypeError) as exc:
        print('FAIL Docker verification:', exc, file=sys.stderr)
        sys.exit(1)
