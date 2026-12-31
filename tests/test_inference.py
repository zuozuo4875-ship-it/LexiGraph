"""Independent checks for clustered paired tests and the global comparison family."""
from itertools import product
import json
from random import Random
from unittest import TestCase

from server.inference import BASELINES, CORPORA, _flip, _holm, infer


def row(target, text, delta):
    results = {key: {'correct': delta < 0} for key in BASELINES}
    results['transformer'] = {'correct': delta > 0}
    return dict(target=target, text=text, results=results)


def run(rows, **options):
    return infer([dict(id='senseval2', rows=rows)], **options)['tests'][0]


class FlipTests(TestCase):
    def test_exact_matches_full_enumeration_with_zero_groups_and_tails(self):
        for deltas in ([2, 0, -1, 3, 3], [-2, -2, -2], [4, -4, 0], [0, 0]):
            expected = sum(abs(sum(x*s for x, s in zip(deltas, signs))) >= abs(sum(deltas))
                           for signs in product((1, -1), repeat=len(deltas)))
            result = _flip(deltas, 1, 100)
            self.assertEqual(result['mode'], 'exact')
            self.assertEqual(result['p'], expected / 2**len(deltas))
            self.assertEqual(result['draws'], 2**sum(bool(x) for x in deltas))
            self.assertEqual(result, _flip([-x for x in deltas], 999, 500))

    def test_monte_carlo_matches_uncompressed_swaps_and_plus_one(self):
        deltas = [1, 0, -2, 3, -1, 0] * 6
        rng = Random('test')
        repeats = 317
        expected = 0
        for _ in range(repeats):
            swaps = rng.getrandbits(len(deltas))
            total = sum(-v if swaps & (1 << i) else v for i, v in enumerate(deltas))
            expected += abs(total) >= abs(sum(deltas))
        result = _flip(deltas, 'test', repeats)
        self.assertEqual(result['mode'], 'monte_carlo')
        self.assertEqual(result['extreme'], expected)
        self.assertEqual(result['p'], (expected + 1) / (repeats + 1))
        self.assertEqual(result, _flip([-v for v in deltas], 'test', repeats))
        self.assertEqual(_flip([1] * 40, 42, 100)['p'], 1 / 101)

    def test_exact_threshold_counts_nonzero_group_totals(self):
        exact = _flip([1]*16 + [0]*50, 42, 2000)
        self.assertEqual((exact['mode'], exact['draws'], exact['extreme']), ('exact', 65536, 2))
        self.assertEqual(_flip([1]*17, 42, 2000)['mode'], 'monte_carlo')

    def test_empty_one_group_and_no_discordance(self):
        empty = run([])
        for key in ('p', 'p_holm', 'reject', 'difference_pp', 'net_benefit', 'extreme'):
            self.assertIsNone(empty[key])
        one = run([row('x', 'same', 1)]*3)
        self.assertEqual((one['difference_pp'], one['net_benefit']), (100, 1))
        self.assertEqual((one['mode'], one['draws'], one['p']), ('unavailable', 0, None))
        tied = run([row('x', 'one', 0), row('y', 'two', 0)])
        self.assertEqual((tied['p'], tied['p_holm'], tied['reject']), (1, 1, False))
        self.assertIsNone(tied['net_benefit'])
        cancelling = run([row('x', 'one', 1), row('x', 'two', -1), row('y', 'three', 0)])
        self.assertEqual((cancelling['nonzero_groups'], cancelling['net_benefit']), (0, 0))
        self.assertEqual((cancelling['p'], cancelling['draws']), (1, 1))

    def test_effect_denominators_grouping_and_normalized_sentences(self):
        rows = [row('bank', 'A.', 1), row('bank', 'B!', 1), row('bank', 'C', 1),
                row('book', 'D.', -1), row('set', ' d ', 0)]
        t, s = run(rows), run(rows, unit='sentence')
        self.assertEqual((t['gain'], t['loss'], t['difference_pp'], t['net_benefit']), (3, 1, 40, .5))
        self.assertEqual((t['groups'], s['groups']), (3, 4))
        self.assertEqual(t['difference_pp'], s['difference_pp'])
        self.assertEqual((t['p'], s['p']), (1, 10/16))


class FamilyTests(TestCase):
    def test_holm_running_max_ties_cap_and_unavailable_slots(self):
        tests = [dict(p=p) for p in (.012, .001, .012, .9, None, .013)]
        _holm(tests)
        self.assertEqual([t['p_holm'] for t in tests], [.06, .006, .06, 1, None, .06])
        self.assertEqual([t['reject'] for t in tests], [False, True, False, False, None, False])

    def test_corrects_across_corpora_and_methods(self):
        data = [dict(id='custom'), dict(id='demo')]
        for name, n in zip(CORPORA, [10, 11, 9, 8]):
            rows = [row(str(i), 'one', 1) for i in range(n)]
            for r in rows:
                for method in BASELINES[1:]:
                    r['results'][method]['correct'] = True
            data.append(dict(id=name, rows=rows))
        result = infer(data[::-1])
        self.assertEqual(result['family_size'], 24)
        tests = result['tests']
        self.assertEqual([(t['dataset'], t['a']) for t in tests], list(product(CORPORA, BASELINES)))
        self.assertTrue(all(t['b'] == 'transformer' for t in tests))
        self.assertEqual([t['p_holm'] for t in tests[::6]], [23/512, 24/1024, 22/256, 21/128])
        self.assertEqual([t['reject'] for t in tests[::6]], [True, True, False, False])
        self.assertEqual(result, json.loads(json.dumps(result, allow_nan=False)))
        # Empty corpora must not silently shrink the family to six tests.
        single = infer([data[2]])['tests'][0]
        self.assertEqual(single['p_holm'], 24/512)

    def test_reordering_preserves_monte_carlo_draws(self):
        rows = [row(str(i), 'X', -1 if i % 3 == 0 else 1) for i in range(25)]
        first = run(rows, seed=31, repeats=1500)
        second = run(rows[::-1], seed=31, repeats=1500)
        self.assertEqual(first, second)
        self.assertEqual((first['mode'], first['draws']), ('monte_carlo', 1500))

    def test_invalid_settings_and_pairs_fail_closed(self):
        for options in (dict(unit='token'), dict(seed=-1), dict(seed=2**32), dict(repeats=0)):
            with self.assertRaises(ValueError):
                infer([], **options)
        with self.assertRaises(ValueError):
            infer([dict(id='senseval2', rows=[])]*2)
        invalid = row('bank', 'A', 1)
        invalid['results']['first']['correct'] = None
        with self.assertRaises(ValueError):
            run([invalid])
