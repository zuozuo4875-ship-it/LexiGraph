"""Core services. There is no web or network dependency in this module."""
import copy
import gzip
import hashlib
import json
from functools import lru_cache
from threading import Lock
from pathlib import Path

from source.mathwn.cli import Scorer, extract, normalize, packed_bytes
from .context import ContextEngine
from .cross import report
from .diffusion import explore

ROOT = Path(__file__).resolve().parents[1]
VERSION = "3.6.0"
HTML = ROOT / 'LexiGraph-Research.html'
API = {
    "health": ("GET", "检查服务和词库版本", {}),
    "senses": ("POST", "查询单词、中文参考词或词义编号", {"word":"bank","pos":"n"}),
    "pair": ("POST", "计算五种层级相似度和连接路径", {"a":"dog.n.01","b":"cat.n.01","pos":"n","ic":"intrinsic","policy":"first"}),
    "diffusion": ("POST", "在有界有向子图计算个性化 PageRank", {"word":"forest.n.01","family":"all","depth":2,"restart":0.25}),
    "context": ("POST", "根据语境解析目标词义", {"target":"bank","text":"I took a check to the bank to deposit money.","pos":"n"}),
    "benchmark": ("GET", "重新评测内置语境例集", {}),
    "cross": ("GET", "七种方法的跨数据集验证、配对检验与逐例预测", {}),
}


def string(v, limit=120):
    if not isinstance(v, str) or len(v)>limit or not v.strip():
        raise ValueError("请检查输入内容及长度")
    return v.strip()


def number(v, minimum, maximum, *, integer=False):
    if type(v) not in ((int,) if integer else (int,float)) or not minimum<=v<=maximum:
        raise ValueError("数值超出允许范围")
    return v


def option(v, options):
    if not isinstance(v, str) or v not in options:
        raise ValueError("未知的参数选项")
    return v


def source_ids():
    """Record the offline distribution and its compressed data independently."""
    return dict(source_sha256=hashlib.sha256(HTML.read_bytes()).hexdigest(),
                lexicon_sha256=hashlib.sha256(packed_bytes(HTML)).hexdigest())


@lru_cache(maxsize=1)
def dictionary():
    """Display layer only. Do not feed translations into scoring or inference."""
    with gzip.open(ROOT / 'source/zh/dictionary.gz', 'rt', encoding='utf-8') as stream:
        lex = json.load(stream)
    reverse = {normalize(term):[i] for i,labels in enumerate(lex['z']) for term in labels}
    reverse.update(lex['preferred'])
    return lex, reverse


class Service:
    def __init__(self, *, data=None):
        self.data = data if data is not None else extract(HTML)
        self.scorer = Scorer(self.data,'intrinsic','first')
        self.modes = {}
        for ic in ('intrinsic','tagged'):
            base = self.scorer if ic=='intrinsic' else Scorer(self.data,ic,'first')
            for policy in ('first','max'):
                s = copy.copy(self.scorer)
                s.ic, s.mode, s.policy = base.ic, ic, policy
                self.modes[ic,policy] = s
        self.context = ContextEngine(self.data)
        self._cross_lock = Lock()
        self._cross = None
        self.health = dict(status="ok",version=VERSION,wordnet="3.0",
                           senses=len(self.data['s']),words=len(self.data['w']),
                           pointers=sum(len(s[5]) for s in self.data['s']),
                           pairs=len(self.data['extra']['gold']),
                           **source_ids())

    def lookup(self, word, pos):
        s = self.scorer
        lex, reverse = dictionary()
        name = normalize(word)
        ids = [s.index[word.lower()]] if word.lower() in s.index else reverse.get(name) or s.w.get(name) or []
        items = []
        for i in ids:
            if pos and s.pos(i)!=pos:
                continue
            sid, p, lemmas, gloss, examples, edges = s.s[i]
            term = next((w for w in lemmas if normalize(w)==name),lex['heads'].get(str(i),lemmas[0]))
            items.append(dict(synset=sid,pos=s.pos(i),lemmas=lemmas,gloss=gloss,
                             examples=examples, zh=lex['z'][i], degree=len(edges),
                             gloss_zh=lex['definitions'][i], source_zh=lex['sources'][lex['origin'][i]],
                             examples_zh=lex['examples'].get(str(i),[]), headword=term,
                             phonetic=lex['ipa'].get(normalize(term),'')))
        return {"word":word,"items":items}

    def call(self, name, p):
        if not isinstance(p,dict):
            raise ValueError("需要 JSON 对象")
        if name=='health':
            return self.health
        if name in ('senses','context','pair'):
            pos = option(p.get('pos',''), ('','n','v','a','r'))
        if name=='senses':
            return self.lookup(string(p.get('word')),pos)
        if name=='pair':
            ic = option(p.get('ic','intrinsic'), ('intrinsic','tagged'))
            policy = option(p.get('policy','first'), ('first','max'))
            return self.modes[ic,policy].evaluate(string(p.get('a')),string(p.get('b')),pos)
        if name=='diffusion':
            found=self.scorer.resolve(string(p.get('word')),'')
            if not found:
                raise ValueError("未找到对应词义，请先选择词义编号")
            return explore(self.data,found[0],option(p.get('family','all'),('all','taxonomy','structure')),
                           number(p.get('depth',2),1,4,integer=True),number(p.get('restart',.25),.05,.9),
                           number(p.get('limit',750),2,2500,integer=True))
        if name=='context':
            return self.context.predict(string(p.get('target'),80),string(p.get('text'),1800),pos)
        if name=='benchmark':
            return self.context.benchmark()
        if name=='cross':
            # One lazy computation per service, including simultaneous first visits.
            with self._cross_lock:
                if self._cross is None:
                    result = report(self.context, VERSION, self.health['source_sha256'])
                    result['lexicon_sha256'] = self.health['lexicon_sha256']
                    self._cross = result
                return self._cross
        raise KeyError(name)

