"""Portable CI entry point. Run from a clean checkout with Python 3.10+ and Git."""
import argparse
import subprocess
import sys
from pathlib import Path
import json
import shutil

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def run(*args):
    print('+',*args,flush=True)
    subprocess.run(args,cwd=ROOT,check=True)


def verify_challenges():
    from scripts.make_challenges import generate,extract
    graph=extract(ROOT/'LexiGraph-Research.html')
    built=generate(graph)
    stored=json.loads((ROOT/'web/challenges.json').read_text('utf-8'))
    assert stored==built
    assert len(stored['levels'])==24
    print('PASS all 24 challenge paths and constraints')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--full',action='store_true',help='Also run JS numerical reference checks (requires Node.js 18+).')
    parser.add_argument('--browser',action='store_true',help='Also run browser flows (requires Playwright Chromium).')
    opt=parser.parse_args()
    if not __debug__:
        sys.exit('Do not use python -O for verification.')
    if not shutil.which('git'):
        sys.exit('Git 2.28+ is required for the release tests.')
    py=sys.executable
    run(py,'-B','-m','unittest','discover','-s','tests','-v')
    run(py,'-B','scripts/smoke.py')
    run(py,'-B','source/assemble.py','--from-html')
    if (ROOT/'LexiGraph-Research.html').read_bytes()!=(ROOT/'source/LexiGraph-Research.html').read_bytes():
        sys.exit('Static page differs after rebuild. Check the UI sources and committed HTML.')
    print('PASS byte-for-byte offline assembly')
    verify_challenges()
    if opt.full:
        run(py,'-B','source/rebuild.py','--check')
    if opt.browser:
        run(py,'-B','tests/browser.py')
        run(py,'-B','tests/dictionary_browser.py')
        run(py,'-B','tests/atlas_expansion.py')
    print('PASS requested verification suite')

