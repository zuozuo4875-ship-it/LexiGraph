"""Checks for blind input construction, candidate alignment and frozen inference."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase

from server.transformer import SPEC, digest, inputs, load_scores, prepare, rank


class TransformerTests(TestCase):
    def setUp(self):
        self.engine = SimpleNamespace(
            w={'odd': [0, 1, 2]},
            s=[['one', 'a', [], 'first', ['the odd one']],
               ['two', 's', [], 'second', []], ['three', 'n', [], 'noun', []]])
        self.case = dict(id='custom.001', text='Odd!', target='odd', pos='a', gold=['two'])
        self.data = {'custom': [self.case]}
        self.prompts = prepare(self.engine, self.data)
        self.scores = {'custom.001': [-.04, .27]}

    def save(self, path):
        path.write_text(json.dumps(dict(spec=SPEC, inputs_sha256=digest(self.prompts),
                                        scores=self.scores, scores_sha256=digest(self.scores),
                                        runtime={})), encoding='utf8')

    def test_only_target_pos_and_sentence_determine_inputs(self):
        self.case.update(gold=['one'], sense_keys=['secret'], results={'first': 'one'})
        self.assertEqual(prepare(self.engine, self.data), self.prompts)
        self.assertEqual(self.prompts['custom.001'],
                         ('odd: Odd!', [('one', 'odd: first. the odd one'), ('two', 'odd: second')]))
        with self.assertRaises(ValueError):
            inputs(self.engine, 'odd', 'v', 'Odd!')

    def test_rank_and_tie_rule(self):
        candidates = self.prompts['custom.001'][1]
        answer = rank(candidates, [.5, .5])
        self.assertEqual((answer['prediction'], answer['runner_up'], answer['margin'], answer['tied']),
                         ('one', 'two', 0, True))
        self.assertIsNone(rank(candidates[:1], [-.2])['margin'])
        self.assertEqual(rank(candidates, [-.4, -.3])['prediction'], 'two')

    def test_malformed_cosines(self):
        for scores in ([], [0], [True, 0], [1.1, 0], [float('nan'), 0], None):
            with self.assertRaises(ValueError):
                rank(self.prompts['custom.001'][1], scores)

    def test_order_sentence_and_integrity(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / 'scores.json'
            self.save(path)
            meta, actual = load_scores(self.engine, self.data, path)
            self.assertEqual(actual['custom.001']['margin'], .31)
            self.assertEqual(meta['instances'], 1)
            self.case['gold'] = ['one']
            self.assertEqual(load_scores(self.engine, self.data, path)[1], actual)
            self.engine.w['odd'].reverse()
            with self.assertRaisesRegex(ValueError, '候选顺序'):
                load_scores(self.engine, self.data, path)
            self.engine.w['odd'].reverse()
            self.case['text'] = 'New context.'
            with self.assertRaisesRegex(ValueError, '输入'):
                load_scores(self.engine, self.data, path)
            self.case['text'] = 'Odd!'
            altered = json.loads(path.read_bytes())
            altered['scores']['custom.001'][1] = -.8
            path.write_text(json.dumps(altered), encoding='utf8')
            with self.assertRaisesRegex(ValueError, '校验'):
                load_scores(self.engine, self.data, path)
            self.scores.clear()
            self.save(path)
            with self.assertRaisesRegex(ValueError, '缺失'):
                load_scores(self.engine, self.data, path)
