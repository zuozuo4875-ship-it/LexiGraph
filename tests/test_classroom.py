"""Service tests. Run from the project root with python -m unittest tests.test_classroom."""
import concurrent.futures
import json
import math
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from server.classroom import Classroom


PAIRS = [["dog","cat","n",7.5], ["happy","sad","a",0],
         ["laugh","smile","v",8], ["cat","bird","n",None]]


class ClassroomTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)/"demo/class.sqlite"
        self.c = Classroom(self.path,{})
        self.room = self.c.create("参考课堂",PAIRS,42)
        self.t = self.room["teacher_token"]
        self.code = self.room["code"]
        self.a = self.c.join(self.code.lower(),"小王")["student_token"]
        self.b = self.c.join(self.code,"Alice")["student_token"]

    def test_blind_revise_and_release(self):
        self.assertRegex(self.code, r'^[A-Z2-9]{8}$')
        self.assertEqual(len({self.a,self.b,self.t}),3)
        f=self.c.teacher(self.t)
        self.assertEqual((f['size'], f['state'], f['summary']['submitted']),(4,'open',0))
        for k in ['min','max','mean','std']:
            self.assertIsNone(f['items'][0][k])
        self.assertIsNone(f['summary']['rho'])
        self.assertIsNone(f['summary']['alpha'])
        self.c.rate(self.a,0,0)
        self.c.rate(self.a,0,2.25)
        a=self.c.rate(self.a,1,0)
        self.assertEqual(a['done'],2)
        self.assertEqual(self.c.student(self.b)['done'],0)
        self.assertEqual({i['idx']:i['score'] for i in a['items']},{0:2.25,1:0,2:None,3:None})
        self.c.rate(self.b,0,4.75)
        for state in ('open','closed'):
            out=self.c.change(self.t,state)
            self.assertEqual(out['summary']['submitted'],3)
            self.assertEqual(out['items'][0]['mean'],3.5)
            self.assertEqual(out['items'][0]['std'],1.25)
            self.assertEqual([out['items'][0][k] for k in ['min','max','n']],[2.25,4.75,2])
            s=self.c.student(self.a)
            self.assertEqual(set(s),{'state','title','alias','size','done','items'})
            for item in s['items']:
                self.assertEqual(set(item),{'idx','word1','word2','pos','score'})
        with self.assertRaises(ValueError): self.c.rate(self.a,2,9)
        with self.assertRaises(ValueError): self.c.join(self.code,'新同学')
        self.c.change(self.t,'open')
        self.c.rate(self.a,2,9)
        self.c.rate(self.a,3,10)
        self.c.rate(self.a,3,8)
        f=self.c.change(self.t,'released')
        self.assertEqual(f['summary']['complete'],1)
        self.assertEqual(f['summary']['rho'],1)
        for item in self.c.student(self.b)['items']:
            t=f['items'][item['idx']]
            for k in ('gold','mean','n'):self.assertEqual(item[k],t[k])
        with self.assertRaises(ValueError): self.c.change(self.t,'open')
        with self.assertRaises(ValueError): self.c.change(self.t,'closed')
        with self.assertRaises(ValueError): self.c.rate(self.a,1,5)
        exp=self.c.export(self.t)
        self.assertEqual(len(exp['ratings']),8)
        self.assertEqual(sum(r['score'] is None for r in exp['ratings']),3)
        self.assertEqual(exp['ratings'][0]['score'],2.25)
        self.assertEqual(exp['ratings'][1]['score'],0)
        json.dumps(exp,allow_nan=False)

    def test_role_and_room_boundaries(self):
        other=self.c.create("另一间",PAIRS[:1],42)
        u=self.c.join(other["code"],"Alice")['student_token']
        for bad in [self.a,self.b,u,None,"","invalid","a"*43]:
            with self.assertRaises(ValueError):self.c.export(bad)
            with self.assertRaises(ValueError):self.c.teacher(bad)
            with self.assertRaises(ValueError):self.c.change(bad,"released")
        for bad in [other["teacher_token"],self.t,None,"","x"*43]:
            with self.assertRaises(ValueError):self.c.student(bad)
            with self.assertRaises(ValueError):self.c.rate(bad,0,10)
        self.c.rate(u,0,5)
        with self.assertRaises(ValueError):self.c.rate(u,1,6)
        self.assertEqual(self.c.teacher(self.t)['summary']['submitted'],0)
        self.c.change(self.t,'released')
        self.assertEqual(self.c.student(u)['state'],'open')
        self.assertEqual(self.c.teacher(other['teacher_token'])['summary']['submitted'],1)

    def test_persistence_and_anonymous_tokens(self):
        self.c.rate(self.a,3,7)
        prev=self.c.student(self.a)
        prevt=self.c.teacher(self.t)
        restarted=Classroom(self.path,{})
        self.assertEqual(restarted.student(self.a),prev)
        self.assertEqual(restarted.teacher(self.t),prevt)
        self.assertEqual(restarted.student(self.b)['done'],0)
        for token in (self.a,self.b,self.t):
            for path in self.path.parent.glob('*'):
                self.assertNotIn(token.encode(),path.read_bytes())
            self.assertNotIn(token,json.dumps(restarted.export(self.t)))

    def test_deterministic_order(self):
        ps=[[str(i),'cat','n',None] for i in range(24)]
        def order(seed,alias):
            code=self.c.create('排序',ps,seed)['code']
            token=self.c.join(code,alias)['student_token']
            return [i['idx'] for i in self.c.student(token)['items']]
        a=order(42,'Alice')
        self.assertEqual(sorted(a),list(range(24)))
        self.assertEqual(a,order(42,'alice'))
        self.assertNotEqual(a,order(43,'Alice'))
        self.assertNotEqual(a,order(42,'Bob'))

    def test_validation_and_collision(self):
        for score in (None,True,False,math.inf,-math.inf,math.nan,11,-0.01,'4',[],10**1000):
            with self.assertRaises(ValueError):self.c.rate(self.a,0,score)
        for idx in (-1,True,4,5,1.,'1',None):
            with self.assertRaises(ValueError):self.c.rate(self.a,idx,2)
        for pairs in (None,[],PAIRS*26,[[]],[['a','b','n',math.nan]],
                      [['','b','n',1]],[['a','b','p',None]]):
            with self.assertRaises(ValueError):self.c.create('c',pairs,0)
        for seed in (None,-1,True,2**32,0.5,'1'):
            with self.assertRaises(ValueError):self.c.create('c',PAIRS,seed)
        for alias in ('alice','ＡＬＩＣＥ',' 小王 ','\n',None,'x'*33):
            with self.assertRaises(ValueError):self.c.join(self.code,alias)
        with self.assertRaises(ValueError): self.c.join('00000000','x')
        with self.assertRaises(ValueError): self.c.change(self.t,'invalid')
        with patch('server.classroom.secrets.choice',side_effect=list(self.code)*16):
            with self.assertRaises(ValueError):self.c.create('duplicate',PAIRS,10)
        self.assertEqual(len(self.c.teacher(self.t)['participants']),2)
        self.assertEqual(self.c.teacher(self.t)['summary']['submitted'],0)

    def test_stats_with_ties_missing_and_alpha(self):
        student=self.c.join(self.code,'third')['student_token']
        # Item 3 has non-null responses but missing gold. Item 2 has one response.
        groups=[[2,4],[0,0,0],[3],[5,9]]
        for i,values in enumerate(groups):
            for t,v in zip([self.a,self.b,student],values):
                self.c.rate(t,i,v)
        sm=self.c.teacher(self.t)['summary']
        self.assertAlmostEqual(sm['rho'],math.sqrt(3)/2)
        self.assertEqual((sm['rho_n'],sm['alpha_n']),(3,3))
        # Independent check via ordered-pair coincidence sums.
        def dis(g):return sum((a-b)**2 for a in g for b in g)/(len(g)-1)
        valid=[g for g in groups if len(g)>1]
        alpha=1-sum(dis(g) for g in valid)/dis(sum(valid,[]))
        self.assertAlmostEqual(sm['alpha'],alpha)
        for t in (self.a,self.b,student):
            for i in range(4):self.c.rate(t,i,6)
        sm=self.c.teacher(self.t)['summary']
        self.assertIsNone(sm['alpha'])
        self.assertIsNone(sm['rho'])
        for t in (self.a,self.b,student): self.c.rate(t,0,7)
        self.assertEqual(self.c.teacher(self.t)['summary']['alpha'],1)

    def test_concurrent_joins_ratings_and_close(self):
        count=12
        lock=threading.Barrier(count)
        def enter(i):
            lock.wait(timeout=10)
            try:return self.c.join(self.code,'竞态')["student_token"]
            except ValueError as exc:
                self.assertIn('昵称',str(exc))
                return None
        with concurrent.futures.ThreadPoolExecutor(max_workers=count) as pool:
            self.assertEqual(sum(bool(t) for t in pool.map(enter,range(count))),1)
            def submit(i):
                t=self.c.join(self.code,f'user-{i}')['student_token']
                for j in range(4):self.c.rate(t,j,j+1)
                return t
            tokens=list(pool.map(submit,range(count)))
            sm=self.c.teacher(self.t)['summary']
            self.assertEqual((sm['complete'],sm['submitted']),(count,4*count))
            list(pool.map(lambda i:self.c.rate(tokens[0],0,i%11),range(36)))
            self.assertEqual(self.c.teacher(self.t)['summary']['submitted'],4*count)
            lock.reset()
            def race(i):
                lock.wait(timeout=10)
                if i==0:return self.c.change(self.t,'closed')
                try:self.c.rate(tokens[i],0,10)
                except ValueError as exc:self.assertIn('停止收分',str(exc))
            at_close=list(pool.map(race,range(count)))[0]
            self.assertEqual(self.c.teacher(self.t),at_close)


if __name__=='__main__':
    unittest.main()
