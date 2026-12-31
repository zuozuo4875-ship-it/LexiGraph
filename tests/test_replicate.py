"""Offline paired WSD checks. No service, user records or network access required."""
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts import replicate as rep


class PairedTests(unittest.TestCase):
    def test_real_benchmark_and_cluster_interval(self):
        cases, old = rep.read_input(rep.DEFAULT)
        self.assertIsNone(old)
        rows = rep.evaluate(rep.ContextEngine(rep.extract(rep.HTML)), cases)
        s = rep.summarize(rows)
        self.assertEqual((s['baseline_correct'],s['correct'],s['covered']), (16,34,35))
        self.assertEqual([s['counts'][k] for k in ('both','gain','loss','neither')],[14,20,2,0])
        self.assertEqual(s['difference_pp'],50)
        b = rep.bootstrap(rows,42,2000)
        self.assertEqual(b['groups'],18)
        self.assertEqual(b,rep.bootstrap(list(reversed(rows)),42,2000))
        self.assertEqual([round(v,2) for v in b['interval95_pp']],[38.89,61.11])

    def test_resampling_keeps_each_targets_pair_together(self):
        # Every word has one gain and one loss. Sampling individual sentences
        # independently would give a spurious nonzero interval.
        rows = [dict(target=t,correct=hit,baseline_correct=not hit)
                for t in ['x','y'] for hit in (True,False)]
        self.assertEqual(rep.bootstrap(rows,7,100)['interval95_pp'],[0,0])
        self.assertIsNone(rep.bootstrap(rows[:2],7,100)['interval95_pp'])


class RecordTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name)/'样本.json'
        self.out = self.path.with_name('新报告.json')
        self.example = dict(target='bank',pos='n',text='Private example: money',gold='bank.n.02')
        self.write([self.example])
        data = {'w':{'bank':[0,1]},'s':[
            ['bank.n.01','n',['bank'],'river',[],[]],
            ['bank.n.02','n',['bank'],'money',[],[]]]}
        fake = patch.object(rep,'extract',return_value=data)
        fake.start()
        self.addCleanup(fake.stop)

    def write(self,data):
        self.path.write_text(json.dumps(data),encoding='utf-8-sig')

    def invoke(self,expected,*args):
        log = StringIO()
        with redirect_stdout(log),redirect_stderr(log):
            result = rep.main([str(self.path),*map(str,args)])
        self.assertEqual(result,expected,log.getvalue())
        self.assertNotIn('Private example',log.getvalue())
        return log.getvalue()

    def test_json_roundtrip_detects_reference_prediction_and_summary_changes(self):
        self.invoke(0,'--out',self.out)
        old = json.loads(self.out.read_text('utf-8'))
        self.assertEqual(old['rows'][0]['prediction'],'bank.n.02')
        self.assertIsNone(old['bootstrap']['interval95_pp'])
        old['notes'] = 'Private example notes'
        self.write(old)
        self.invoke(0)
        old['rows'][0].update(gold='bank.n.01',prediction=None,score=999)
        old['stats']['correct'] = 12
        self.write(old)
        target = self.path.with_name('重新计算.json')
        log = self.invoke(3,'--out',target)
        self.assertIn('gold',log)
        self.assertIn('prediction',log)
        self.assertIn('score',log)
        fresh = json.loads(target.read_text('utf-8'))
        self.assertEqual(fresh['stats']['correct'],1)
        self.assertEqual(fresh['rows'][0]['gold'],'bank.n.02')
        self.assertNotIn('notes',fresh)

    def test_all_abstain_and_no_overwrite(self):
        self.write([dict(self.example,text='The bank.')])
        self.invoke(0,'--out',self.out)
        saved = self.out.read_bytes()
        stats = json.loads(saved)['stats']
        self.assertIsNone(stats['conditional_accuracy'])
        self.assertEqual(stats['counts']['abstain'],1)
        self.assertEqual(stats['accuracy'],0)
        self.invoke(1,'--out',self.out)
        self.assertEqual(self.out.read_bytes(),saved)
        self.invoke(1,'--out',self.path)

    def test_invalid_cases_and_records_are_rejected(self):
        case = self.example
        for data in (None, [], [case]*101, [case,dict(case,target=' BANK ')],
                     [dict(case,text=' ')], [dict(case,text='x'*1801)], [dict(case,pos='noun')],
                     [dict(case,target='unknown')], [dict(case,gold='bank.n.03')],
                     dict(format=rep.FORMAT,cases=[case],rows=[]), [False]):
            self.write(data)
            self.invoke(1,'--out',self.out)
            self.assertFalse(self.out.exists())
        self.path.write_bytes(b'{bad json')
        self.invoke(1)
        self.path.write_bytes(b'x'*(rep.MAX_BYTES+1))
        self.invoke(1)

    def test_bootstrap_argument_bounds(self):
        for flag,n in [('--repeats',99),('--repeats',50001),('--seed',-1),('--seed',2**32)]:
            with self.assertRaises(SystemExit) as exc,redirect_stderr(StringIO()):
                rep.main([flag,str(n)])
            self.assertEqual(exc.exception.code,2)


if __name__=='__main__':
    unittest.main()
