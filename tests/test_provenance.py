"""Protect strict replay and allow only known display-only changes in comparison mode."""
from copy import deepcopy
from hashlib import sha256
import unittest

from scripts.cross import differences, mismatch
from server.service import source_ids, HTML


class CheckReport(unittest.TestCase):
    def setUp(self):
        self.new = dict(source_ids(), version='3.5.0', wordnet='3.0', engine_sha256='v',
                        transformer={'revision':'pinned'}, protocol={'seed':42},
                        datasets=[{'id':'d', 'stats':{'total':1}, 'rows':[
                            {'id':'sentence.42', 'gold':['bank.n.01'], 'results':{'first':True}}]}])
        self.old = deepcopy(self.new)

    def test_verified_legacy(self):
        self.assertEqual(self.new['source_sha256'], sha256(HTML.read_bytes()).hexdigest())
        self.old.update(version='3.4.0', source_sha256='d0dc74f8c8aec9e0f1365e55de88ebb312a0b6a14059a9f2b2ce3aa5e7a4c7fd')
        del self.old['lexicon_sha256']
        self.assertIsNotNone(mismatch(self.new, self.old))
        self.assertEqual([k for k,v in differences(self.new,self.old).items() if v], ['发行版本与图谱文件'])
        self.old['source_sha256'] = '0'*64
        self.assertTrue(differences(self.new,self.old)['词库数据'])

    def test_multi_layer_change(self):
        self.old['protocol']['seed'] = 0
        self.old['transformer']['revision'] = 'other'
        self.old['datasets'][0]['rows'][0]['results']['first'] = False
        self.old['datasets'][0]['stats']['total'] = 2
        self.old['unexpected'] = True
        delta = differences(self.new, self.old)
        self.assertIn('sentence.42',delta['逐例预测'])
        for name in ('算法与参数','模型和分数文件','统计与检验','格式与署名'):
            self.assertTrue(delta[name])
        self.assertFalse(delta['词库数据'])

    def test_invalid(self):
        for empty in [None,{},dict(datasets=[{}]),dict(self.new,version=None),dict(self.new,source_sha256="")]:
            with self.assertRaises(ValueError):
                differences(self.new,empty)
