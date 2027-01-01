"""Exhaustive coverage checks on the actual standalone dictionary bytes."""
import ast
import base64
from collections import Counter, defaultdict
import gzip
import json
import re
import unittest

from server.service import HTML, ROOT, dictionary
from source.mathwn.cli import extract, normalize
from source.zh.pack import PRIORITY, read_edits


class DictionaryTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = extract(HTML)
        cls.rows = cls.data['s']
        cls.zh,cls.lookup = dictionary()

    def test_pack_and_license(self):
        page = HTML.read_text(encoding='utf8')
        raw = base64.b64decode(page.split('id="lexiconZh">')[1].split('<')[0],validate=True)
        self.assertEqual(raw,(ROOT/'source/zh/dictionary.gz').read_bytes())
        self.assertEqual(json.loads(gzip.decompress(raw)),self.zh)
        for notice in ('Chinese Open Wordnet 1.1','Copyright (c) 2025 Linwei','Helsinki-NLP'):
            self.assertIn(notice,page)

    def test_every_wordnet_sense_and_example(self):
        d = self.zh
        han = re.compile('[一-鿿]')
        noise = re.compile(r'[\ue000-\uf8ff�㼯⁇]|<unk>|Name|\\fn')
        self.assertEqual(len(self.rows),117659)
        for key in ('z','definitions','origin','labelOrigin'):
            self.assertEqual(len(d[key]),len(self.rows),key)
        self.assertNotIn('s',d['labelOrigin'],'Fix truncated excerpts with a sense-specific label')
        reverse = defaultdict(list)
        examples = 0
        for i,(sid,_,lemmas,_,sentences,_) in enumerate(self.rows):
            labels, definition = d['z'][i],d['definitions'][i]
            translated = d['examples'].get(str(i),[])
            self.assertTrue(labels,sid)
            self.assertNotIn('…',labels[0][-1:],sid)
            self.assertIn(d['origin'][i],d['sources'],sid)
            self.assertEqual(len(translated),len(sentences),sid)
            self.assertTrue(lemmas,sid)
            for v in [*labels,definition,*translated]:
                self.assertTrue(han.search(v) and not noise.search(v),(sid,v))
            for alias in dict.fromkeys(map(normalize,labels)):
                reverse[alias].append(i)
            examples += len(translated)
        self.assertEqual(examples,48247)
        self.assertEqual(reverse.keys(),self.lookup.keys())
        for alias,ids in reverse.items():
            self.assertEqual(sorted(ids),sorted(self.lookup[alias]),alias)
        for key in self.data['w']:
            self.assertTrue(all(d['z'][i] for i in self.data['w'][key]),key)
        print('Dictionary: all senses and examples covered.', Counter(d['origin']),Counter(d['labelOrigin']))

    def test_synset_alignment(self):
        d = self.zh
        edits,examples = read_edits(self.rows)
        for i,(names,gloss) in edits.items():
            self.assertEqual(d['z'][i],names)
            self.assertEqual(d['definitions'][i].rstrip('。'),gloss.rstrip('。'))
            self.assertEqual(d['origin'][i],'l')
        for (i,j),text in examples.items():
            self.assertIn(j,d['reviewed'][str(i)])
            self.assertEqual(d['examples'][str(i)][j],text)
        for label,sid in PRIORITY.items():
            self.assertEqual(self.rows[self.lookup[label][0]][0],sid,label)
        self.assertEqual(d['wordPOS']['run'],'v')
        self.assertEqual(d['forms']['ran']['run'],'v')
        for key,label in d['heads'].items():
            self.assertIn(label,self.rows[int(key)][2])
        self.assertIn('æ',d['ipa']['bank'])
        bank = self.data['w']['bank']
        self.assertNotIn(str(self.data['w']['forest'][0]),d['heads'])
        self.assertEqual(d['heads'][str(bank[1])],'bank')
        self.assertEqual(self.lookup['银行'],[bank[1]])
        self.assertEqual(self.lookup['苹果'],[self.data['w']['apple'][0]])
        self.assertEqual(len(bank),18)
        self.assertEqual(len({d['z'][i][0] for i in bank}),18)
        self.assertTrue(all(d['origin'][i]=='l' for i in bank))
        self.assertNotIn('银行', d['examples'][str(bank[0])][0])
        self.assertIn('银行', d['examples'][str(bank[1])][0])
        # The independent graph overlay must not displace research inputs.
        self.assertEqual(sum(bool(row) for row in self.data['z']),42331)

    def test_lightweight_preview(self):
        js = (ROOT/'web/sense-map.js').read_text(encoding='utf8')
        branches = ast.literal_eval(js.split('const branches=')[1].split('const types=')[0].strip())
        titles = ast.literal_eval(js.split('const translations=')[1].split('const chinese=')[0].strip())
        ids = {r[0]:i for i,r in enumerate(self.rows)}
        self.assertEqual(len(branches),20)
        self.assertEqual(titles,[self.zh['z'][ids[sid]][0] for _,_,sid in branches])
