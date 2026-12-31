"""Run from the project root with python -m unittest tests.test_context."""
import json
import math
from pathlib import Path
import unittest

from server.context import ContextEngine
from source.mathwn.cli import extract

ROOT = Path(__file__).resolve().parents[1]


class IsolatedContextTests(unittest.TestCase):
    def setUp(self):
        # Tiny artificial fixture isolates IDF, single-hop expansion and ties.
        self.engine = ContextEngine({
            's': [
                ['bank.n.01','n',['bank','shore'],'river water water',['quiet river'],
                 [['@',2,-1,-1],['!',3,0,0]]],
                ['bank.n.02','n',['bank'],'money water',['cash loan'],[]],
                ['coast.n.01','n',['coast'],'tide shore',[],[['@',3,-1,-1]]],
                ['cloud.n.01','n',['cloud'],'mist',[],[]],
                ['bank.v.01','v',['bank'],'turn',[],[]],
                ['bright.s.01','s',['bright'],'color',[],[]]
            ],
            'w':{'bank':[0,1,4], 'bright':[5], 'river':[0], 'money':[1]},
            'ex':{'banks':['bank']}
        })

    def test_weighted_local_idf_and_best_evidence_only(self):
        x = self.engine.predict('bank','river coast water tide shore quiet','n')
        first = x['results'][0]
        self.assertEqual(first['synset'],'bank.n.01')
        facts = {t['term']:t for t in first['evidence']}
        self.assertEqual(facts['shore']['source'],'lemma')
        self.assertEqual(facts['shore']['weight'],1.25)
        self.assertEqual(facts['water']['df'],2)
        self.assertEqual(facts['tide']['relation'],'@')
        self.assertEqual(facts['tide']['synset'],'coast.n.01')
        self.assertEqual(facts['river']['source'],'gloss')
        self.assertAlmostEqual(first['score'],1 + (1+math.log(3/2))*(1+.45+.2+1.25+.8))
        self.assertAlmostEqual(x['results'][1]['score'],1.)

    def test_two_hop_and_antonyms_ignored(self):
        x = self.engine.predict('bank','The bank in a cloud of mist','n')
        self.assertFalse(x['prediction'])
        self.assertTrue(x['abstain'])
        self.assertFalse(x['tied'])

    def test_positive_tie_prefers_index_order(self):
        x = self.engine.predict('bank','water','n')
        self.assertEqual(x['tied'],['bank.n.01','bank.n.02'])
        self.assertEqual(x['baseline'],x['prediction'])
        self.assertEqual(x['margin'],0)
        self.assertFalse(x['abstain'])

    def test_zero_evidence_preserves_separate_baseline(self):
        x = self.engine.predict('bank','Bank bank the and a','noun')
        self.assertEqual(x['tokens'],[])
        self.assertIsNone(x['prediction'])
        self.assertEqual(x['baseline'],'bank.n.01')
        self.assertTrue(all(r['score']==0 for r in x['results']))

    def test_normalization_and_repetition(self):
        x = self.engine.predict('BANKS','Banks, MONEY money!','N')
        y = self.engine.predict('bank','money','n')
        self.assertEqual(x['lemma'],'bank')
        self.assertEqual(x['tokens'],['money'])
        self.assertEqual(x['results'],y['results'])
        self.assertEqual(x['prediction'],'bank.n.02')

    def test_pos_and_satellite(self):
        self.assertEqual(self.engine.predict('bank','turn')['prediction'],'bank.v.01')
        self.assertTrue(self.engine.predict('bank','turn','n')['abstain'])
        self.assertEqual(self.engine.predict('bright','color','a')['prediction'],'bright.s.01')
        self.assertEqual(self.engine.predict('bright','color','a')['results'][0]['pos'],'a')

    def test_unknown_and_invalid(self):
        for w in ('','inventedwordxyz'):
            x = self.engine.predict(w,'money','n')
            self.assertTrue(x['abstain'])
            self.assertEqual(x['results'],[])
            self.assertIsNone(x['baseline'])
        for args in [('bank','turn','unknown'), ('bank','x'*4001), (1,'test'),('a'*129,'')]:
            with self.assertRaises(ValueError):
                self.engine.predict(*args)


class EmbeddedContextTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = ContextEngine(extract(ROOT/'LexiGraph-Research.html'))

    def test_all_gold_senses_and_example_integrity(self):
        cases = json.loads((ROOT/'examples/context_cases.json').read_text(encoding='utf8'))
        self.assertEqual(len(cases),36)
        self.assertEqual(len({x['text'] for x in cases}),36)
        self.assertEqual(len({x['target'] for x in cases}),18)
        for case in cases:
            self.assertRegex(case['text'].lower(),r'\b'+case['target']+r'\b')
            pred = self.engine.predict(case['target'],case['text'],case['pos'])
            self.assertIn(case['gold'],{r['synset'] for r in pred['results']})
            self.assertGreater(len(pred['results']),1)
            for sense in pred['results']:
                self.assertNotIn(case['text'],sense['examples'])
                self.assertAlmostEqual(sense['score'],sum(t['contribution'] for t in sense['evidence']))
                self.assertNotIn(case['target'],sense['overlap'])

    def test_bank_sense_switch_and_explanation(self):
        water = self.engine.predict('bank','water beside the river','n')
        money = self.engine.predict('bank','accepts deposits of money','n')
        self.assertEqual(water['prediction'],'bank.n.01')
        self.assertEqual(money['prediction'],'depository_financial_institution.n.01')
        self.assertIn('money',money['results'][0]['overlap'])
        self.assertEqual(water['baseline'],money['baseline'])

    def test_manual_demo_regression(self):
        report = self.engine.benchmark()
        self.assertEqual((report['total'],report['covered'],report['correct'],
                          report['baseline_correct'],report['ties']),(36,35,34,16,1))
        self.assertAlmostEqual(report['conditional_accuracy'],34/35)
        self.assertEqual([r['id'] for r in report['rows'] if r['abstain']],[7])
        self.assertEqual([r['id'] for r in report['rows'] if r['tied']],[17])
        self.assertEqual([r['id'] for r in report['rows'] if not r['correct']],[7,27])
        self.assertEqual(report,self.engine.benchmark())
        json.dumps(report,allow_nan=False)


if __name__=='__main__':
    unittest.main()
