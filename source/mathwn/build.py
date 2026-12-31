"""Build per-synset metadata from the bundled WordNet data. Standard library only."""
from pathlib import Path
import argparse
import json
import gzip
import math

HERE = Path(__file__).resolve().parent


def load(path):
    with gzip.open(path, 'rt', encoding='utf-8') as src:
        return json.load(src)['s']


def analyze(s):
    # Python builder walks upward over hypernym and instance-hypernym links.
    # Memoized heights also reject cycles before counting reachable descendants.
    tax = {i for i, r in enumerate(s) if r[1] in ('n', 'v')}
    up = {i: {e[1] for e in s[i][5] if e[0] in ('@', '@i')} for i in tax}
    assert all(t in tax and s[i][1] == s[t][1] for i, parents in up.items() for t in parents)
    depth, count = [0] * len(s), [0] * len(s)

    def visit(i):
        if depth[i] == -1:
            raise ValueError('Taxonomy contains a cycle at ' + s[i][0])
        if not depth[i]:
            depth[i] = -1
            depth[i] = 1 + max((visit(t) for t in up[i]), default=0)
        return depth[i]

    for i in tax:
        visit(i)
        # Every descendant contributes once to each ancestor, even in a DAG.
        stack, seen = [i], set()
        while stack:
            x = stack.pop()
            if x not in seen:
                seen.add(x)
                stack.extend(up[x])
                count[x] += 1

    axes = {}
    for pos in 'nv':
        ids = [i for i in tax if s[i][1] == pos]
        n = len(ids)
        axes[pos] = {'n': n, 'D': max(depth[i] for i in ids), 'roots': sum(not up[i] for i in ids)}
    # A value table indexed by subtree cardinality keeps all precomputed
    # double-precision IC values without repeating identical numbers.
    tables = {pos: {str(c): math.log(axes[pos]['n'] / c)
                    for c in sorted({count[i] for i in tax if s[i][1] == pos})}
              for pos in 'nv'}
    return {'axes': axes, 'depth': depth, 'count': count, 'ic': tables}


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('payload', type=Path, nargs='?', default=HERE.parent / 'payload.gz')
    p.add_argument('-o', type=Path, default=HERE / 'extra.json')
    args = p.parse_args()
    extra = analyze(load(args.payload))
    args.o.write_text(json.dumps(extra, separators=(',', ':'), allow_nan=False), encoding='utf-8')
    print('taxonomy:', extra['axes'])
    print('metadata:', args.o.stat().st_size, 'bytes')
