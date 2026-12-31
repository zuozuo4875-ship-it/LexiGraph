"""Paired, two-sided cluster sign flips for a fixed 4 x 6 family of WSD comparisons."""
from collections import defaultdict
from random import Random
import re


CORPORA = ('senseval2', 'senseval3', 'semeval2013', 'semeval2015')
BASELINES = ('first', 'gloss', 'local', 'extended', 'fallback', 'transfer')
EXACT_MAX = 16
ALPHA = 0.05


def sentence_key(text):
    return ' '.join(re.findall('[a-z0-9]+', text.lower()))


def _flip(deltas, seed, repeats):
    """Flip whole groups. The paired accuracy denominator is constant under flips."""
    values = [x for x in deltas if x]
    k = len(values)
    if len(deltas) < 2:
        return dict(nonzero_groups=k, mode='unavailable', draws=0, extreme=None, p=None)
    observed = sum(values)
    cutoff = abs(observed)
    if k <= EXACT_MAX:
        # Each zero group doubles both counts. For k=0 the only sum is zero.
        sums = [0]
        for x in values:
            sums = [t + x for t in sums] + [t - x for t in sums]
        extreme = sum(abs(t) >= cutoff for t in sums)
        return dict(nonzero_groups=k, mode='exact', draws=len(sums), extreme=extreme,
                    p=extreme / len(sums))

    # Bit i selects group i for a label swap. Grouping equal signed changes
    # into bit masks allows each draw to cost O(distinct deltas) bit counts.
    masks = defaultdict(int)
    for i, x in enumerate(deltas):
        if x:
            masks[x] |= 1 << i
    rng = Random(seed)
    extreme = 0
    for _ in range(repeats):
        swapped = rng.getrandbits(len(deltas))
        shift = sum(x * (mask & swapped).bit_count() for x, mask in masks.items())
        extreme += abs(observed - 2 * shift) >= cutoff
    return dict(nonzero_groups=k, mode='monte_carlo', draws=repeats, extreme=extreme,
                p=(extreme + 1) / (repeats + 1))


def _holm(tests):
    """Step-down family correction. Unavailable contrasts retain their slots."""
    observed = []
    for test in tests:
        test.update(p_holm=None, reject=None)
        if test['p'] is not None:
            observed.append(test)
    running = 0.0
    for i, test in enumerate(sorted(observed, key=lambda t: t['p'])):
        running = max(running, min(1.0, (len(tests) - i) * test['p']))
        test.update(p_holm=running, reject=running <= ALPHA)


def _comparisons(name, rows, unit, seed, repeats):
    keys = [r['target'] if unit == 'target' else sentence_key(r['text']) for r in rows]
    order = sorted(set(keys))
    for baseline in BASELINES:
        deltas = defaultdict(int)
        gain = loss = 0
        for key, row in zip(keys, rows):
            results = row['results']
            a, b = results[baseline]['correct'], results['transformer']['correct']
            if type(a) is not bool or type(b) is not bool:
                raise ValueError('配对检验要求每个位置都有两种方法的布尔命中标记。')
            delta = b - a
            deltas[key] += delta
            gain += delta > 0
            loss += delta < 0
        # Use the same sign vectors for all sampled comparisons within a dataset.
        stats = _flip([deltas[key] for key in order], f'{seed}:{name}:{unit}', repeats)
        yield dict(dataset=name, a=baseline, b='transformer', total=len(rows),
                   groups=len(order), gain=gain, loss=loss,
                   difference_pp=100 * (gain - loss) / len(rows) if rows else None,
                   net_benefit=(gain - loss) / (gain + loss) if gain + loss else None,
                   **stats)


def infer(datasets, *, unit='target', seed=42, repeats=2000):
    """Use the supplied (possibly filtered) paired rows, never demo or custom data."""
    if unit not in ('target', 'sentence'):
        raise ValueError('分组单位须为 target 或 sentence。')
    if type(seed) is not int or not 0 <= seed < 2**32 or type(repeats) is not int or repeats < 1:
        raise ValueError('需要非负 32 位整数种子与正整数模拟次数。')
    by_name = {}
    for data in datasets:
        name = data['id']
        if name in CORPORA:
            if name in by_name:
                raise ValueError('同一外部测试集只能计入一次。')
            by_name[name] = data['rows']
    tests = [test for name in CORPORA
             for test in _comparisons(name, by_name.get(name, []), unit, seed, repeats)]
    _holm(tests)
    return dict(method='cluster_sign_flip', alternative='two-sided', correction='holm',
                alpha=ALPHA, unit=unit, seed=seed, repeats=repeats, exact_max=EXACT_MAX,
                family_size=len(tests), tests=tests)
