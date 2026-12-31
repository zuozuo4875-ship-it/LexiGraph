"""Exercise WSGI directly. Real offline dictionary, disposable SQLite, no port."""
from io import BytesIO
import json
from pathlib import Path
from statistics import correlation
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch
from wsgiref.util import setup_testing_defaults

from server.http import App, MAX_BODY
from server.service import Service


def spearman(x, y):
    """Independent midranks for small classroom examples."""
    def midranks(v):
        return [sum(t<q for t in v)+(1+v.count(q))/2 for q in v]
    return correlation(midranks(x),midranks(y))


class APIIntegration(TestCase):
    KEY = 'local-test-classroom-key'
    HOST = '127.0.0.1:8765'

    @classmethod
    def setUpClass(cls):
        tmp = TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.svc = Service(Path(tmp.name)/'test.sqlite3', cls.KEY)

    def setUp(self):
        self.app = App(self.svc)

    def request(self, name, obj=None, *, raw=None, fn=None, host=None, origin=None,
                scheme='http', mime='application/json; charset=utf-8',
                method=None, expected=200, length=None, ip='127.0.0.1'):
        env = {}
        setup_testing_defaults(env)
        url = name if name.startswith('/') else '/api/v1/'+name
        method = method or ('GET' if obj is None and raw is None else 'POST')
        if raw is None:
            raw = b'' if obj is None else json.dumps(obj,ensure_ascii=False).encode('utf8')
        env.update({'wsgi.url_scheme':scheme,'PATH_INFO':url,'REQUEST_METHOD':method,
                    'HTTP_HOST':host or self.HOST,'REMOTE_ADDR':ip,'CONTENT_TYPE':mime,
                    'CONTENT_LENGTH':str(len(raw) if length is None else length),
                    'wsgi.input':BytesIO(raw)})
        if origin is not None:
            env['HTTP_ORIGIN'] = origin
        sent = []
        response = (fn or self.app)(env,lambda status,headers:sent.append((status,dict(headers))))
        binary = b''.join(response)
        self.assertEqual(len(sent),1)
        status,headers = sent[0]
        self.assertEqual(int(status[:3]),expected,(url,status,binary[:160]))
        if method=='HEAD':
            self.assertFalse(binary)
            return headers
        self.assertEqual(len(binary),int(headers['Content-Length']))
        if url.startswith('/api/'):
            self.assertEqual(headers['Cache-Control'],'no-store')
            self.assertTrue(headers['Content-Type'].startswith('application/json'))
        if not headers['Content-Type'].startswith('application/json'):
            return binary
        data = json.loads(binary)
        if expected!=200:
            self.assertIsInstance(data['error'],str)
            self.assertNotIn(self.KEY,data['error'])
        return data

    def create(self,**kw):
        return self.request('class/create',{'title':'临时课堂','key':self.KEY,'size':3,
                                            'pos':'n','seed':42,**kw})

    def join(self,room,alias):
        return self.request('class/join',{'code':room['code'],'alias':alias})['student_token']

    def rate(self,student,idx,score,expected=200):
        return self.request('class/rate',dict(token=student,idx=idx,score=score),expected=expected)

    def test_health_catalog_and_openapi(self):
        health = self.request('health')
        self.assertEqual(health['status'],'ok')
        self.assertTrue(health['protected'])
        self.assertEqual((health['senses'],health['words'],health['pointers'],health['pairs']),
                         (117659,147306,377592,999))
        self.assertEqual(health['wordnet'],'3.0')
        self.assertNotIn(self.KEY,json.dumps(health))
        self.assertGreater(int(self.request('health',method='HEAD')['Content-Length']),0)
        catalog = self.request('catalog')
        spec = self.request('/openapi.json')
        for key,(method,_,_) in catalog.items():
            self.assertIn(method.lower(),spec['paths']['/api/v1/'+key])
        self.assertIn('class/export',catalog)
        self.assertNotIn(self.KEY,json.dumps(spec))

    def test_methods_static_assets_and_unknown_routes(self):
        self.assertIn(b'<html',self.request('/').lower())
        self.assertGreater(int(self.request('/atlas',method='HEAD')['Content-Length']),1000000)
        self.request('/server/service.py',expected=404)
        self.request('does-not-exist',expected=404)
        self.request('health',{},expected=405)
        self.request('senses',expected=405)

    def test_origin_host_and_scheme(self):
        self.request('health',host='demo.invalid',expected=403)
        self.request('senses',{'word':'cat'},origin='http://'+self.HOST)
        self.request('senses',{'word':'cat'},scheme='https',origin='https://'+self.HOST)
        for origin in ('null','http://demo.invalid','http://127.0.0.1:8000','https://'+self.HOST):
            with self.subTest(origin=origin):
                self.request('senses',{'word':'cat'},origin=origin,expected=403)

    def test_public_origin_behind_reverse_proxy(self):
        with patch.dict('os.environ',{'LEXIGRAPH_PUBLIC_ORIGIN':'https://example.invalid/'}):
            lan = App(self.svc,local=False)
            local = App(self.svc,local=True)
        for app,source,status in [
            (lan,'https://example.invalid',200),
            (lan,'http://example.invalid',403),
            (lan,'http://'+self.HOST,403),
            (local,'https://example.invalid',403),
            (local,'http://'+self.HOST,200),
        ]:
            self.request('senses',{'word':'bank'},fn=app,origin=source,expected=status)

    def test_json_encoding_mime_and_size(self):
        self.request('senses',{'word':'dog'},mime='text/plain',expected=415)
        for raw in (b'{',b'false',b'[]',b'null',b'{"word":NaN}',b'{"word":1e500}',b'\xff'):
            with self.subTest(raw=raw):
                self.request('senses',raw=raw,expected=400)
        self.request('senses',raw=b'',expected=413)
        data=b'{"word":"dog"}'.ljust(MAX_BODY,b' ')
        self.assertTrue(self.request('senses',raw=data)['items'])
        self.request('senses',raw=data+b' ',expected=413)
        self.request('senses',raw=b'{}',length='bad',expected=400)

    def test_search_and_sense_filter(self):
        bank = self.request('senses',{'word':'BANK','pos':'n'})['items']
        self.assertEqual(bank[0]['synset'],'bank.n.01')
        self.assertIn('depository_financial_institution.n.01',{x['synset'] for x in bank})
        self.assertTrue(all(x['pos']=='n' for x in bank))
        self.assertEqual(self.request('senses',{'word':'entity.n.01'})['items'][0]['synset'],'entity.n.01')
        self.assertEqual(self.request('senses',{'word':'bright.s.02','pos':'a'})['items'][0]['pos'],'a')
        self.assertTrue(self.request('senses',{'word':'森林'})['items'])
        self.assertFalse(self.request('senses',{'word':'missingzzzz123'})['items'])

    def test_pair_modes_and_unscorable(self):
        args = dict(a='dog.n.01',b='cat.n.01')
        r = self.request('pair',args)
        self.assertEqual(r['distance'],4)
        self.assertEqual(r['lcs'],'carnivore.n.01')
        self.assertAlmostEqual(r['lin'],.7890353562990988)
        tagged = self.request('pair',{**args,'ic':'tagged'})
        self.assertEqual(tagged['route'],r['route'])
        self.assertAlmostEqual(tagged['lin'],.820250906110664)
        first = self.request('pair',dict(a='bank',b='money',pos='n'))
        best = self.request('pair',dict(a='bank',b='money',pos='n',policy='max'))
        self.assertGreaterEqual(best['lin'],first['lin'])
        for a,b in [('good.a.01','bad.a.01'),('dog.n.01','walk.v.01'),('sleep.v.01','snore.v.01')]:
            row = self.request('pair',dict(a=a,b=b))
            self.assertTrue(row['reason'])
            self.assertIsNone(row.get('lin'))

    def test_diffusion_context_and_examples(self):
        q = self.request('diffusion',{'word':'forest.n.01'})
        self.assertEqual(q['results'][0]['synset'],'tree.n.01')
        self.assertAlmostEqual(q['mass'],1.)
        self.assertTrue(self.request('diffusion',dict(word='forest.n.01',depth=4,limit=3))['capped'])
        self.request('diffusion',dict(word='missingzzzz123'),expected=400)
        c = self.request('context',dict(target='bank',text='Cash deposits bring money to the bank.',pos='n'))
        self.assertEqual(c['prediction'],'depository_financial_institution.n.01')
        self.assertIn('money',c['results'][0]['overlap'])
        self.assertTrue(self.request('context',dict(target='bank',text='The bank.'))['abstain'])
        b = self.request('benchmark')
        self.assertEqual((b['total'],b['covered'],b['correct']),(36,35,34))

    def test_type_and_boundary_validation(self):
        for endpoint,valid,invalid in [
            ('senses',dict(word='cat'),[dict(word=42),dict(pos=[]),dict(word=' '),dict(word='a'*121)]),
            ('pair',dict(a='dog',b='cat'),[dict(ic=None),dict(policy=['first']),dict(pos=1)]),
            ('diffusion',dict(word='dog'),[dict(depth=True),dict(depth=1.5),dict(limit=2501),
                 dict(restart='0.25'),dict(restart=False),dict(family={})]),
            ('context',dict(target='bank',text='cash'),[dict(text='a'*1801),dict(target='a'*81),dict(text=False)]),
            ('class/create',dict(title='临时课堂',key=self.KEY),[dict(size=0),dict(size=101),dict(seed=True),
                 dict(size=1.0),dict(seed=2**32),dict(pairs=[]),dict(pairs=[['a','b','n',False]]),
                 dict(pairs=[['a','b']]),dict(pairs=[['a','b','n',12]])]),
        ]:
            for change in invalid:
                with self.subTest(endpoint=endpoint,fields=tuple(change)):
                    self.request(endpoint,{**valid,**change},expected=400)
        room = self.create(size=1,seed=0)
        s = self.join(room,'边界学生')
        for idx,score in [(0,True),(0,'5'),(True,3),(0,-.01),(0,10.1),(-1,4),(1,4)]:
            self.rate(s,idx,score,expected=400)
        for boundary in (0,10):
            self.assertEqual(self.rate(s,0,boundary)['items'][0]['score'],boundary)

    def test_quota_window_is_scoped_by_route_and_client(self):
        with patch('server.http.time.monotonic',return_value=100.):
            for _ in range(30):
                self.request('class/create',dict(title='无密钥'),expected=403)
            self.request('class/create',dict(title='无密钥'),expected=429)
            self.request('class/create',dict(title='无密钥'),ip='127.0.0.2',expected=403)
            self.assertEqual(self.request('health')['status'],'ok')
        with patch('server.http.time.monotonic',return_value=161.):
            self.request('class/create',dict(title='无密钥'),expected=403)

    def test_creation_key_role_isolation_and_room_separation(self):
        for body in [dict(title='测试'),dict(title='测试',key='incorrect')]:
            self.request('class/create',body,expected=403)
        room1,room2 = self.create(),self.create()
        t = room1['teacher_token']
        s = self.join(room1,'A')
        self.join(room2,'A')
        for endpoint in ('teacher','change','export'):
            self.request('class/'+endpoint,dict(token=s,state='closed'),expected=400)
        self.request('class/student',dict(token=t),expected=400)
        self.rate(t,0,10,expected=400)
        self.rate(s,0,4.5)
        a = self.request('class/teacher',dict(token=t))
        b = self.request('class/teacher',dict(token=room2['teacher_token']))
        self.assertEqual([row['word1'] for row in a['items']],[row['word1'] for row in b['items']])
        self.assertEqual((a['summary']['submitted'],b['summary']['submitted']),(1,0))
        self.assertIsNone(b['summary']['rho'])
        self.assertEqual(b['models']['n'],0)
        self.assertTrue(all(v is None for v in b['models']['rho'].values()))

    def test_two_students_rate_publish_and_export(self):
        pairs = [['dog','cat','n',7.0], ['dog','car','n',1.0],
                 ['car','automobile','n',9.5],['good','bad','a',2.0],['wolf','dog','n',None]]
        room = self.create(pairs=pairs)
        t = room['teacher_token']
        a,b = [self.join(room,name) for name in ('甲','乙')]
        self.request('class/join',dict(code=room['code'],alias='甲'),expected=400)
        scores = [[7,1,10,2,6],[9,3,9,2,10]]
        self.rate(a,0,0)
        for who,values in zip([a,b],scores):
            for idx,v in enumerate(values):
                reply = self.rate(who,idx,v)
                self.assertFalse({'models','ratings','participants','teacher_token'} & reply.keys())
                for it in reply['items']:
                    self.assertFalse({'gold','n','mean','model'} & it.keys())
            self.assertEqual(reply['done'],len(pairs))
        for who,values in zip([a,b],scores):
            view = self.request('class/student',dict(token=who))
            self.assertEqual([x['score'] for x in sorted(view['items'],key=lambda r:r['idx'])],values)
        closed = self.request('class/change',dict(token=t,state='closed'))
        self.assertEqual(closed['state'],'closed')
        self.rate(a,1,4,expected=400)
        self.request('class/join',dict(code=room['code'],alias='丙'),expected=400)
        self.assertTrue(all('gold' not in r for r in self.request('class/student',dict(token=b))['items']))
        view = self.request('class/change',dict(token=t,state='released'))
        self.assertEqual(view['state'],'released')
        self.request('class/change',dict(token=t,state='open'),expected=400)
        self.rate(a,2,1,expected=400)
        student = self.request('class/student',dict(token=a))
        self.assertFalse({'participants','ratings','models'} & student.keys())
        means = [8,2,9.5,2,8]
        for item in student['items']:
            self.assertEqual((item['mean'],item['gold'],item['n']),
                             (means[item['idx']],pairs[item['idx']][3],2))
        out = self.request('class/export',dict(token=t))
        self.assertFalse(any(tok in json.dumps(out) for tok in [a,b,t,self.KEY]))
        self.assertEqual(len(out['ratings']),10)
        for cell in out['ratings']:
            self.assertEqual(cell['score'],scores[['甲','乙'].index(cell['alias'])][cell['idx']])
        summary = out['summary']
        self.assertEqual((summary['submitted'],summary['complete'],summary['rho_n'],summary['alpha_n']),(10,2,4,5))
        self.assertAlmostEqual(summary['rho'],spearman(means[:4],[7,1,9.5,2]))
        self.assertEqual(out['models']['n'],4)
        self.assertEqual(out['models']['policy'],'first')
        self.assertEqual(out['models']['ic'],'intrinsic')
        common = [0,1,2,4]
        for m in ['path','wup','lch','res','lin']:
            vals = [out['items'][i]['model'][m] for i in common]
            self.assertAlmostEqual(out['models']['rho'][m],spearman([means[i] for i in common],vals))
        self.assertAlmostEqual(out['items'][0]['model']['path'],.2)
        self.assertTrue(out['items'][3]['model']['reason'])
        self.assertEqual(view['models'],out['models'])

    def test_model_and_reference_rho_match_for_tied_decimal_means(self):
        r = self.create(pairs=[['dog','cat','n',1],['dog','car','n',0]])
        for name,vals in [('甲',[.1,.15]),('乙',[.2,.15])]:
            token = self.join(r,name)
            for i,v in enumerate(vals):
                self.rate(token,i,v)
        view = self.request('class/teacher',dict(token=r['teacher_token']))
        self.assertIsNone(view['summary']['rho'])
        self.assertEqual(view['models']['n'],2)
        self.assertTrue(all(value is None for value in view['models']['rho'].values()))


if __name__ == '__main__':
    main()
