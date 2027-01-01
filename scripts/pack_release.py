"""Build the public files of a clean, tagged release without copying local QA or user data."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.push_gitee import FILES
from server.service import VERSION, Service


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def main():
    tag = 'v' + VERSION
    head = git('rev-parse', 'HEAD').decode().strip()
    if git('rev-parse', tag+'^{commit}').decode().strip() != head or git('status', '--porcelain', '--untracked-files=no'):
        sys.exit('Run from a clean checkout at '+tag)
    tracked = set(git('ls-files', '-z').decode().strip('\0').split('\0'))
    if not tracked <= FILES:
        sys.exit('Review unlisted release paths first.')
    out = ROOT / 'artifacts' / tag
    out.mkdir(parents=True, exist_ok=False)
    prefix = 'LexiGraph-'+tag+'/'
    source = out / ('LexiGraph-'+tag+'.zip')
    source.write_bytes(git('archive','--format=zip','--prefix='+prefix,head))
    with ZipFile(source) as archive:
        if archive.testzip() or {p[len(prefix):] for p in archive.namelist() if not p.endswith('/')} != tracked:
            sys.exit('Unexpected release archive structure')
        def blob(name):
            return archive.read(prefix+name)
        (out/'LexiGraph-Atlas-Offline.html').write_bytes(blob('LexiGraph-Research.html'))
        (out/'LexiGraph-Research-Guide.pdf').write_bytes(blob('docs/guide-3.5.pdf'))
        doc = Service().call('cross', {})
        if doc['version'] != VERSION or doc['source_sha256'] != sha256(blob('LexiGraph-Research.html')).hexdigest():
            sys.exit('Report and offline sources differ')
        with ZipFile(out/'LexiGraph-Reproduction.zip','x',compression=ZIP_DEFLATED) as pack:
            pack.writestr('cross-report.json', json.dumps(doc, ensure_ascii=False, allow_nan=False))
            pack.writestr('README.txt', tag+'  '+head+'\nhttps://github.com/zuozuo4875-ship-it/LexiGraph/tree/'+tag+
                          '\npython -B scripts/cross.py --verify cross-report.json\n'+doc['attribution']+'\n')
            for name in ('LICENSE','THIRD_PARTY_NOTICES.md','docs/experiments.md','docs/transformer.md',
                         'examples/ALLamended-LICENSE.txt','source/wn/LICENSE.txt','source/zh/LICENSE.txt','source/zh/NOTICES.txt'):
                pack.writestr(name, blob(name))
    sums = ''.join(sha256(p.read_bytes()).hexdigest()+'  '+p.name+'\n' for p in sorted(out.iterdir()))
    (out/'SHA256SUMS.txt').write_text(sums,encoding='ascii',newline='\n')
    print(out, head, sums, sep='\n')


if __name__ == '__main__':
    main()
