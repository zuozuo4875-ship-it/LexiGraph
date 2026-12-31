"""Explainable weighted Lesk disambiguation over the embedded WordNet data."""
from __future__ import annotations

from collections import Counter
from functools import lru_cache
import json
import math
from pathlib import Path
import re

_CASES = Path(__file__).resolve().parents[1] / 'examples' / 'context_cases.json'
_WORD = re.compile(r"[a-z]+(?:'[a-z]+)?")
_STOP = frozenset("""
a an and are as at be been being both but by can could did do does doing each
for from had has have having he her here hers him his how i if in into is it its
may me might more most much my near of on one or other our ours out over own
please she should so some than that the their them then there these they this
those through to under up upon us very was we were what when where which while
who whom whose why will with would you your yours someone somebody something
such etc especially usually often used using also any all
""".split())
_POS = {'':'', 'all':'', 'n':'n', 'v':'v', 'a':'a', 's':'a', 'r':'r',
        'noun':'n', 'verb':'v', 'adj':'a', 'adjective':'a', 'adv':'r', 'adverb':'r'}
# Expansion is one semantic hop, not one lexical relation. Do not include antonyms.
_RELATIONS = frozenset(('@','@i','~','~i','%p','%m','%s','#p','#m','#s','&','*','>'))
_SUFFIXES = (('ies','y'), ('ied','y'), ('ing',''), ('ing','e'),
             ('ed',''), ('ed','e'), ('es',''), ('s',''))


class ContextEngine:
    """Lookup is lazy. Construction references the existing in-memory dataset."""

    def __init__(self, data):
        self.s = data['s']
        self.w = data['w']
        self.ex = data.get('ex') or {}
        self.z = data.get('z') or []
        # Bound caches per live engine so launching a second dataset cannot reuse IDs.
        self._profile = lru_cache(maxsize=128)(self._make_profile)
        self._base = lru_cache(maxsize=8192)(self._lemma)

    def _lemma(self, token):
        """Conservative rule-based normalization, prioritizing exact headwords."""
        if token.endswith("'s"):
            token = token[:-2]
        if token in self.w:
            return token
        for candidate in self.ex.get(token, ()):
            if candidate in self.w:
                return candidate
        for ending,repl in _SUFFIXES:
            if len(token) <= len(ending)+1 or not token.endswith(ending):
                continue
            stem = token[:-len(ending)]+repl
            if stem in self.w:
                return stem
            if ending in ('ing','ed') and stem[-2:-1] == stem[-1:] and stem[:-1] in self.w:
                return stem[:-1]
        return token

    def _terms(self, text):
        for raw in _WORD.findall(text.lower().replace('’',"'")):
            t = self._base(raw)
            if len(t)>1 and t not in _STOP and ' ' not in t:
                yield t

    def _make_profile(self, i):
        # (weight, source, synset, link). The strongest source per token wins.
        profile = {}

        def collect(text, weight, source, name, link=''):
            for term in self._terms(text):
                if term not in profile or profile[term][0] < weight:
                    profile[term] = (weight,source,name,link)

        name,_,lemmas,definition,examples,edges = self.s[i]
        collect(' '.join(lemmas), 1.25, 'lemma', name)
        collect(definition, 1., 'gloss', name)
        collect(' '.join(examples), 0.8, 'example', name)
        for rel,j,src,dst in edges:
            if rel not in _RELATIONS or src != -1 or dst != -1:
                continue
            target = self.s[j]
            collect(' '.join(target[2]), 0.45, 'neighbor_lemma', target[0], rel)
            collect(target[3], 0.20, 'neighbor_gloss', target[0], rel)
        return profile

    def predict(self, target, text, pos=''):
        if not all(isinstance(x,str) for x in (target,text,pos)):
            raise ValueError('目标词、语境和词性须为字符串。')
        target = ' '.join(target.strip().lower().replace('_',' ').replace('’',"'").split())
        text = text.strip()
        p = _POS.get(pos.strip().lower())
        if p is None:
            raise ValueError('词性可留空或填写 n、v、a、r。')
        if len(target)>128 or len(text)>4000:
            raise ValueError('目标词最多 128 个字符，语境最多 4000 个字符。')
        found = target if target in self.w else self._base(target)
        ids = [i for i in self.w.get(found,()) if not p or _POS[self.s[i][1]]==p]
        excluded = set(self._terms(target + ' ' + found))
        words = list(dict.fromkeys(t for t in self._terms(text) if t not in excluded))
        answer = {'target':target, 'lemma':found, 'text':text, 'pos':p, 'tokens':words,
                  'results':[], 'prediction':None, 'baseline':self.s[ids[0]][0] if ids else None,
                  'abstain':True, 'reason':'', 'tied':[], 'margin':None}
        if not ids:
            answer['reason'] = '未找到该英文词或指定词性，请检查拼写或尝试原形。'
            return answer
        # IDF is local to the candidate senses. Only context tokens are needed.
        profiles = [self._profile(i) for i in ids]
        freq = Counter(t for profile in profiles for t in words if t in profile)
        results = answer['results']
        for rank,(i,profile) in enumerate(zip(ids,profiles),1):
            name,tag,lemmas,definition,examples,_ = self.s[i]
            evidence = []
            for term in words:
                if term not in profile:
                    continue
                weight,source,origin,rel = profile[term]
                idf = 1 + math.log((1+len(ids))/(1+freq[term]))
                evidence.append(dict(term=term,source=source,synset=origin,relation=rel,
                                     weight=weight,df=freq[term],idf=idf,contribution=weight*idf))
            evidence.sort(key=lambda e:-e['contribution'])
            zh = self.z[i] if i<len(self.z) else None
            results.append(dict(synset=name,pos=_POS[tag],gloss=definition,
                                zh=' · '.join((zh or [])[:2]),lemmas=list(lemmas),
                                examples=list(examples),index=rank,
                                score=math.fsum(e['contribution'] for e in evidence),
                                overlap=[e['term'] for e in evidence],evidence=evidence))
        results.sort(key=lambda x:-x['score'])
        best = results[0]['score']
        if best == 0:
            answer['reason'] = '未找到可区分词义的重合词，保留首义作为基线，不强行预测。'
            return answer
        top = [r for r in results if abs(r['score']-best)<=1e-12]
        if len(top)>1:
            top.sort(key=lambda x:x['index'])
            results[:len(top)] = top
            answer['tied'] = [r['synset'] for r in top]
            answer['reason'] = '最高分并列，按 WordNet 词义顺序选择最前的一项。'
        answer.update(prediction=results[0]['synset'],abstain=False)
        if len(results)>1:
            answer['margin'] = 0.0 if len(top)>1 else best - results[1]['score']
        return answer

    def benchmark(self):
        cases = json.loads(_CASES.read_text(encoding='utf-8'))
        rows = []
        for n,case in enumerate(cases,1):
            result = self.predict(case['target'],case['text'],case['pos'])
            if case['gold'] not in {x['synset'] for x in result['results']}:
                raise ValueError('示例 %s 的目标词、词性与金标准不匹配。' % n)
            first = result['results'][0]
            rows.append({**case, 'id':n,
                         'baseline':result['baseline'],'baseline_correct':result['baseline']==case['gold'],
                         'prediction':result['prediction'],'correct':result['prediction']==case['gold'],
                         'abstain':result['abstain'],'reason':result['reason'],'tied':result['tied'],
                         'score':first['score'],'overlap':first['overlap']})
        total = len(rows)
        correct = sum(r['correct'] for r in rows)
        baseline = sum(r['baseline_correct'] for r in rows)
        covered = sum(not r['abstain'] for r in rows)
        return dict(total=total, correct=correct, baseline_correct=baseline, covered=covered,
                    accuracy=correct/total, baseline_accuracy=baseline/total, coverage=covered/total,
                    conditional_accuracy=correct/covered if covered else None,
                    ties=sum(bool(r['tied']) for r in rows),
                    note='这是自编教学例句，仅用于检查算法行为，不能据此推断真实文本中的泛化表现。',
                    rows=rows)
