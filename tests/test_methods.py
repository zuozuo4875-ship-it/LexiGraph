"""Isolate the information available to each disambiguation rule."""
import json
import math
from pathlib import Path
import unittest

from server.context import ContextEngine
from server.methods import METHODS, predict_methods
from source.mathwn.cli import extract

ROOT = Path(__file__).resolve().parents[1]


class MethodTests(unittest.TestCase):
    def setUp(self):
        self.engine = ContextEngine({
            's': [
                ['bank.n.01', 'n', ['bank', 'shore'], 'shore river water river',
                 ['quiet stream'], [['@', 2, -1, -1]]],
                ['bank.n.02', 'n', ['bank'], 'money budget water',
                 ['cash money'], [['~', 3, -1, -1]]],
                ['coast.n.01', 'n', ['coast'], 'tide money', [], []],
                ['fund.n.01', 'n', ['fund'], 'credit', [], []],
                ['bank.v.01', 'v', ['bank'], 'turn', [], []],
            ],
            'w': {'bank': [0, 1, 4]},
            'ex': {'banks': ['bank']},
        })

    def run_case(self, text):
        return predict_methods(self.engine, 'BANKS', text, 'n')

    def test_gloss_counts_distinct_terms_in_definition_even_if_also_lemmas(self):
        result = self.run_case('Banks shore river RIVER quiet stream coast tide')
        self.assertEqual(tuple(result), METHODS)
        self.assertEqual(result['gloss'], dict(prediction='bank.n.01', score=2,
                                               tied=False, overlap=['shore', 'river']))
        self.assertEqual(result['local']['overlap'], ['shore', 'river', 'quiet', 'stream'])
        self.assertAlmostEqual(result['local']['score'], (1.25 + 1 + .8 + .8) * (1 + math.log(1.5)))
        self.assertEqual(result['extended']['overlap'][-2:], ['coast', 'tide'])

    def test_removing_neighbors_recomputes_idf(self):
        # Money occurs in one definition and in the other candidate's neighbor.
        result = self.run_case('money')
        self.assertAlmostEqual(result['extended']['score'], 1.0)
        self.assertAlmostEqual(result['local']['score'], 1 + math.log(1.5))
        self.assertEqual(result['extended'], result['fallback'])
        self.assertEqual(result['first']['prediction'], 'bank.n.01')
        self.assertEqual(result['local']['prediction'], 'bank.n.02')

    def test_index_order_breaks_ties_independently_of_extended_ranking(self):
        result = self.run_case('water credit')
        self.assertEqual(result['extended']['prediction'], 'bank.n.02')
        self.assertFalse(result['extended']['tied'])
        for method in ('gloss', 'local'):
            self.assertTrue(result[method]['tied'])
            self.assertEqual(result[method]['prediction'], 'bank.n.01')
        self.assertTrue(self.run_case('water')['fallback']['tied'])

    def test_abstention_pos_and_fallback(self):
        result = self.run_case('the bank and banks turn')
        for method in ('gloss', 'local', 'extended'):
            self.assertEqual(result[method], dict(prediction=None, score=0, tied=False, overlap=[]))
        self.assertEqual(result['fallback'], result['first'])
        self.assertIsNone(result['first']['score'])
        self.assertEqual(result['fallback']['prediction'], 'bank.n.01')
        verbs = predict_methods(self.engine, 'bank', 'turn', 'v')
        self.assertTrue(all(row['prediction'] == 'bank.v.01' for row in verbs.values()))
        missing = predict_methods(self.engine, 'bank', 'turn', 'r')
        self.assertTrue(all(row['prediction'] is None and row['score'] is None
                            for row in missing.values()))

    def test_own_example_and_neighbor_only(self):
        own = self.run_case('cash')
        self.assertIsNone(own['gloss']['prediction'])
        self.assertEqual(own['local']['prediction'], 'bank.n.02')
        neighbor = self.run_case('credit')
        self.assertIsNone(neighbor['local']['prediction'])
        self.assertEqual(neighbor['fallback']['prediction'], 'bank.n.02')


class EmbeddedMethodTests(unittest.TestCase):
    def test_legacy_predictions_and_graph_ablation(self):
        data = extract(ROOT / 'LexiGraph-Research.html')
        engine = ContextEngine(data)
        # Independent reference for local Lesk: run the original engine with
        # every edge removed, preserving definitions, examples and lemma order.
        ablated = ContextEngine(dict(data, s=[[*s[:5], []] for s in data['s']]))
        cases = json.loads((ROOT / 'examples/context_cases.json').read_text(encoding='utf-8'))
        for case in cases:
            with self.subTest(target=case['target'], text=case['text']):
                args = case['target'], case['text'], case['pos']
                result = predict_methods(engine, *args)
                for method, reference in [('extended', engine), ('local', ablated)]:
                    legacy = reference.predict(*args)
                    best = legacy['results'][0]
                    self.assertEqual(result[method], dict(prediction=legacy['prediction'],
                                     score=best['score'], tied=bool(legacy['tied']),
                                     overlap=best['overlap']))
                expected = result['extended'] if result['extended']['prediction'] else result['first']
                self.assertEqual(result['fallback'], expected)


if __name__ == '__main__':
    unittest.main()
