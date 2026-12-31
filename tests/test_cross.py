"""Check corpus boundaries, baselines, resampling and anonymous prediction exchange."""
from collections import Counter
from fractions import Fraction
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from scripts.cross import blind_inputs, mismatch, predictions, score_submitted
from server.cross import (audit, contrasts, fit, load_data, prior, report, subset,
                          summarize, NAMES, METHODS)
from server.context import ContextEngine
from server.service import HTML, VERSION
from source.mathwn.cli import extract


class DesignTests(TestCase):
    def test_fractional_votes_and_ordered_ties(self):
        votes = fit([dict(target='bank', pos='n', gold=['b','a']),
                     dict(target='bank', pos='v', gold=['c'])])
        self.assertEqual(votes['bank','n'], {'a':Fraction(1,2), 'b':Fraction(1,2)})
        r = prior(votes, 'bank', 'n', ['a','b'])
        self.assertEqual((r['prediction'],r['support'],r['score'],r['tied']), ('a',1,0.5,True))
        self.assertEqual(prior(votes, 'bank', 'a', ['z'])['support'],0)

    def test_overlap_protection(self):
        a = dict(target='run', pos='n', text='Rain, Again!', gold=['a'], id='x')
        b = dict(a, text=' rain again ', id='y')
        with self.assertRaisesRegex(ValueError, '规范化'):
            audit({'one':[a],'two':[b]})
        with self.assertRaisesRegex(ValueError, '重复'):
            audit({'one':[a, a]})
        self.assertEqual(audit({'one':[a,b]}), {'run':{'one'}})

    def test_cluster_resampling_changes_group_and_preserves_point_estimate(self):
        def row(t,text,hit):
            return dict(target=t,text=text,results={'a':{'correct':False},'b':{'correct':hit}})
        rows = [row('x','one', True),row('x','two',True),row('y','three',False)]
        pair = [('a','b')]
        a = contrasts(rows,pair)[0]
        b = contrasts(rows,pair,unit='sentence')[0]
        self.assertEqual(a,contrasts(rows,pair)[0])
        self.assertEqual((a['groups'],b['groups']),(2,3))
        self.assertAlmostEqual(a['difference_pp'], 200/3)
        self.assertEqual(a['difference_pp'],b['difference_pp'])
        self.assertEqual(a['interval95_pp'], [0,100])
        self.assertIsNone(contrasts(rows[:2],pair)[0]['interval95_pp'])
        self.assertIsNone(contrasts([],pair)[0]['difference_pp'])
        self.assertIsNone(summarize([])['methods']['first']['accuracy'])

    def test_mismatch_including_data_and_stats(self):
        a = dict(rows=[dict(id='x',hit=True,score=1.0)],stats={'total':1})
        self.assertIsNone(mismatch(a,json.loads(json.dumps(a))))
        self.assertEqual(mismatch(a,dict(a,stats={'total':2})),'report.stats.total')
        self.assertEqual(mismatch(a,dict(a,rows=[dict(a['rows'][0],hit=1)])),'report.rows[x].hit')
        self.assertEqual(mismatch(a,dict(a,rows=[])),'report.rows.length')
        self.assertEqual(mismatch(a,dict(a,extra=2)),'report.extra')


class CorpusTests(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = ContextEngine(extract(HTML))
        cls.data = load_data()
        cls.doc = report(cls.engine, VERSION, 'test')
        cls.outputs = cls.doc['datasets']

    def test_data_integrity_and_multiple_labels(self):
        self.assertEqual([len(d['rows']) for d in self.outputs], [36,1645,1375,1152,745])
        rows = [r for d in self.outputs[1:] for r in d['rows']]
        self.assertEqual(len({r['id'] for r in rows}),4917)
        self.assertEqual(sum(len(r['gold'])>1 for r in rows),599)
        for r in rows:
            i = r['token_index']
            words = r['surface'].split()
            self.assertEqual(r['text'].split()[i:i+len(words)],words)
            for answer in r['results'].values():
                self.assertEqual(answer['correct'],answer['prediction'] in r['gold'])
        self.assertTrue(any(r['results']['extended']['prediction'] in r['gold'][1:] for r in rows))

    def test_frozen_counts_and_paired_denominators(self):
        counts = [(16,33,32,34,35,16,23), (1021,144,277,441,909,1076,705),
                  (860,95,228,381,686,804,589), (647,124,177,361,570,667,583), (467,65,122,222,435,466,405)]
        for d, hits in zip(self.outputs, counts):
            metrics = d['stats']['methods']
            self.assertEqual(tuple(metrics[k]['correct'] for k in METHODS),hits)
            for c in d['contrasts']:
                self.assertEqual(c['gain']-c['loss'], metrics[c['b']]['correct']-metrics[c['a']]['correct'])
            self.assertEqual(metrics['fallback']['covered'], len(d['rows']))
        d = self.outputs[1]
        self.assertEqual(d['stats']['methods']['extended']['covered'], 938)
        self.assertEqual([round(x,2) for x in d['contrasts'][0]['interval95_pp']],[-40.50,-29.71])

    def test_transformer_full_family(self):
        summary = self.doc['inference']
        self.assertEqual(self.doc['transformer']['instances'], 4953)
        self.assertEqual(summary['family_size'], 24)
        self.assertEqual({(t['dataset'],t['a']) for t in summary['tests']},
                         {(d['id'],m) for d in self.outputs[1:] for m in METHODS[:-1]})
        for d in self.outputs:
            self.assertEqual(d['stats']['methods']['transformer']['covered'], len(d['rows']))
        for t in summary['tests']:
            d = next(x for x in self.outputs if x['id'] == t['dataset'])
            c = next(x for x in d['contrasts'] if x['a'] == t['a'] and x['b'] == 'transformer')
            for k in ('groups','gain','loss','difference_pp'):
                self.assertEqual(t[k], c[k])
            self.assertLessEqual(t['p'], t['p_holm'])
            self.assertLessEqual(t['p_holm'], 1)

    def test_no_target_leakage_or_case_inflation(self):
        for d in self.outputs:
            train = set(NAMES) - {'demo',d['id']}
            self.assertEqual(set(d['train']),train)
            observed = Counter((r['target'],r['pos']) for k in train for r in self.data[k])
            for row in d['rows']:
                self.assertEqual(row['results']['transfer']['support'],observed[row['target'],row['pos']])
            unseen = subset(d['rows'],'unsupported','all')
            self.assertEqual(len(unseen)+d['stats']['supported'],len(d['rows']))
            for row in unseen:
                self.assertEqual(row['results']['first']['prediction'],row['results']['transfer']['prediction'])
            self.assertFalse(any(r['shared'] for r in subset(d['rows'],'unique','n')))

    def test_changing_heldout_labels_never_changes_its_predictions(self):
        # Bank's first two senses are both valid candidates. No other input changes.
        extra = [dict(target='bank', pos='n', text='Sunlight on the bank.',gold='bank.n.01')]
        before = report(self.engine, VERSION, 'test', extra=extra, pairs=[], repeats=100)
        extra[0]['gold'] = 'depository_financial_institution.n.01'
        after = report(self.engine, VERSION, 'test', extra=extra, pairs=[], repeats=100)
        self.assertNotEqual(before['cases_sha256'], after['cases_sha256'])
        self.assertEqual(before['datasets'][:-1], after['datasets'][:-1])
        for k in before['datasets'][-1]['stats']['methods']:
            a,b = [doc['datasets'][-1]['rows'][0]['results'][k] for doc in (before,after)]
            self.assertEqual(a['prediction'], b['prediction'])

    def test_blind_export_and_full_prediction_alignment(self):
        inputs = list(blind_inputs(self.data))
        self.assertEqual(len(inputs),4917)
        self.assertFalse(any({'gold','sense_keys','results'} & r.keys() for r in inputs))
        with TemporaryDirectory() as tmp:
            path = Path(tmp)/'answers.tsv'
            first = inputs[0]['id']
            for content in (first+'\t-\n',first+'\t-\n'+first+'\t-\n',first+'\tbogus.n.77',
                            'unknown\t-', first+'\t'):
                path.write_text(content,encoding='utf8')
                with self.assertRaises(ValueError):
                    predictions(path,self.data,self.engine)
            path.write_text(''.join(r['id']+'\t-\n' for r in reversed(inputs)),encoding='utf8')
            guesses = predictions(path,self.data,self.engine)
        # This copy does not affect the shared fixture.
        doc = json.loads(json.dumps(self.doc))
        score_submitted(doc, guesses, 'first', dict(repeats=100))
        self.assertEqual(len(doc['datasets']),4)
        for d in doc['datasets']:
            stats = d['stats']['methods']['submitted']
            self.assertIsNone(stats['conditional_accuracy'])
            self.assertEqual(stats['coverage'],0)
            self.assertEqual(stats['correct'],0)
            self.assertEqual(d['contrasts'][0]['loss'],d['stats']['methods']['first']['correct'])
