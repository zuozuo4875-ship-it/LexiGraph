"""Exercise WSGI directly against the bundled offline dictionary, without a port."""
from io import BytesIO
import json
from unittest import TestCase, main
from unittest.mock import patch
from wsgiref.util import setup_testing_defaults

from server.http import App, MAX_BODY
from server.service import Service


class APIIntegration(TestCase):
    HOST = '127.0.0.1:8765'

    @classmethod
    def setUpClass(cls):
        cls.svc = Service()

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
        return data

    def test_health_catalog_and_openapi(self):
        health = self.request('health')
        self.assertEqual(health['status'],'ok')
        self.assertEqual((health['senses'],health['words'],health['pointers'],health['pairs']),
                         (117659,147306,377592,999))
        self.assertEqual(health['wordnet'],'3.0')
        self.assertRegex(health['lexicon_sha256'], r'^[a-f0-9]{64}$')
        self.assertRegex(health['source_sha256'], r'^[a-f0-9]{64}$')
        self.assertGreater(int(self.request('health',method='HEAD')['Content-Length']),0)
        catalog = self.request('catalog')
        spec = self.request('/openapi.json')
        for key,(method,_,_) in catalog.items():
            self.assertIn(method.lower(),spec['paths']['/api/v1/'+key])
        self.assertEqual(set(spec['paths']), {'/api/v1/'+k for k in catalog})
        self.assertEqual(spec['info']['version'], health['version'])
        self.assertEqual(set(catalog),{'senses','context','benchmark','diffusion','pair','health','cross'})

    def test_retired_endpoints_are_unavailable(self):
        for route in ('create','join','student','rate','teacher','change','export'):
            self.request('class/'+route,{},expected=404)
        self.request('/assets/rooms.js',expected=404)
        self.request('cross',{},expected=405)

    def test_cross_is_read_only_and_computed_once(self):
        with patch('server.service.report',return_value={'datasets':[]}) as compute:
            self.addCleanup(setattr,self.svc,'_cross',None)
            for _ in range(2):
                self.assertEqual(self.request('cross'),{'datasets':[], 'lexicon_sha256':self.svc.health['lexicon_sha256']})
            compute.assert_called_once()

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
        for label,key in [('计算机','computer.n.01'),('河岸','bank.n.01'),('银行','depository_financial_institution.n.01')]:
            item=self.request('senses',{'word':label})['items'][0]
            self.assertEqual(item['synset'],key)
            self.assertRegex(item['gloss_zh'],'[一-鿿]')
            self.assertIn(item['headword'],item['lemmas'])
            self.assertEqual(len(item['examples_zh']),len(item['examples']))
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
        ]:
            for change in invalid:
                with self.subTest(endpoint=endpoint,fields=tuple(change)):
                    self.request(endpoint,{**valid,**change},expected=400)

    def test_quota_window_is_scoped_by_route_and_client(self):
        with patch('server.http.time.monotonic',return_value=100.):
            for _ in range(100):
                self.request('diffusion',{},expected=400)
            self.request('diffusion',{},expected=429)
            self.request('diffusion',{},ip='127.0.0.2',expected=400)
            self.assertEqual(self.request('health')['status'],'ok')
        with patch('server.http.time.monotonic',return_value=161.):
            self.request('diffusion',{},expected=400)


if __name__ == '__main__':
    main()
