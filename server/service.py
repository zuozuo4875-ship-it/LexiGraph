"""Core services. There is no web or network dependency in this module."""
import copy
import hashlib
import math
import random
import secrets
from pathlib import Path

from source.mathwn.cli import Scorer, extract, normalize, ranks, corr
from .classroom import Classroom
from .context import ContextEngine
from .diffusion import explore

ROOT = Path(__file__).resolve().parents[1]
VERSION = "3.1.0"
HTML = ROOT / 'LexiGraph-Research.html'
API = {
    "health": ("GET", "检查服务和词库版本", {}),
    "senses": ("POST", "查询单词、中文参考词或词义编号", {"word":"bank","pos":"n"}),
    "pair": ("POST", "计算五种层级相似度和连接路径", {"a":"dog.n.01","b":"cat.n.01","pos":"n","ic":"intrinsic","policy":"first"}),
    "diffusion": ("POST", "在有界有向子图计算个性化 PageRank", {"word":"forest.n.01","family":"all","depth":2,"restart":0.25}),
    "context": ("POST", "根据语境解析目标词义", {"target":"bank","text":"I took a check to the bank to deposit money.","pos":"n"}),
    "benchmark": ("GET", "重新评测内置语境例集", {}),
    "class/create": ("POST", "创建盲评任务，联网部署须提供教师创建密钥", {"title":"课堂词义实验","size":10,"seed":42,"pos":"n"}),
    "class/join": ("POST", "按邀请码加入课堂", {"code":"","alias":""}),
    "class/student": ("POST", "取回自己的评分进度", {"token":""}),
    "class/rate": ("POST", "提交或修订 0 至 10 分，题号从 0 开始", {"token":"","idx":0,"score":6.5}),
    "class/teacher": ("POST", "查看班级进度及一致性统计", {"token":""}),
    "class/change": ("POST", "切换 open、closed 或 released 状态", {"token":"","state":"closed"}),
    "class/export": ("POST", "导出逐人逐题的评分、参考与模型对照", {"token":""}),
}


def string(v, limit=120, optional=False):
    if not isinstance(v, str) or len(v)>limit or (not optional and not v.strip()):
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


def rho(pairs):
    if len(pairs)<2:
        return None
    a,b=zip(*pairs)
    return corr(ranks(a),ranks(b))


class Service:
    def __init__(self, db_path, create_key=None, *, data=None):
        self.key = create_key
        self.data = data if data is not None else extract(HTML)
        self.scorer = Scorer(self.data,'intrinsic','first')
        self.modes = {}
        for ic in ('intrinsic','tagged'):
            base = self.scorer if ic=='intrinsic' else Scorer(self.data,ic,'first')
            for policy in ('first','max'):
                s = copy.copy(self.scorer)
                s.ic, s.mode, s.policy = base.ic, ic, policy
                self.modes[ic,policy] = s
        self.classrooms = Classroom(Path(db_path),self.data)
        self.context = ContextEngine(self.data)
        self.health = dict(status="ok",version=VERSION,wordnet="3.0",
                           senses=len(self.data['s']),words=len(self.data['w']),
                           pointers=sum(len(s[5]) for s in self.data['s']),
                           pairs=len(self.data['extra']['gold']),
                           protected=bool(self.key),source_sha256=hashlib.sha256(HTML.read_bytes()).hexdigest())

    def lookup(self, word, pos):
        s = self.scorer
        name = normalize(word)
        ids = [s.index[word.lower()]] if word.lower() in s.index else s.chinese.get(name) or s.w.get(name) or []
        items = []
        for i in ids:
            if pos and s.pos(i)!=pos:
                continue
            sid, p, lemmas, gloss, examples, edges = s.s[i]
            items.append(dict(synset=sid,pos=s.pos(i),lemmas=lemmas,gloss=gloss,
                             examples=examples, zh=self.data['z'][i] or [],degree=len(edges)))
        return {"word":word,"items":items}

    def report(self, state):
        # Keep identical rows across measures so changing coverage is explicit.
        measures = ['path','wup','lch','res','lin']
        good = []
        for item in state['items']:
            sc = self.scorer.evaluate(item['word1'],item['word2'],item['pos'])
            item['model'] = {k:sc.get(k) for k in measures+['synset1','synset2','reason']}
            if not sc['reason'] and item['mean'] is not None:
                good.append(item)
        results = {}
        for met in measures:
            results[met] = rho([(round(r['mean'],12),r['model'][met]) for r in good])
        state['models'] = {'n':len(good),'rho':results,'policy':'first','ic':'intrinsic'}
        return state

    def call(self, name, p):
        if not isinstance(p,dict):
            raise ValueError("需要 JSON 对象")
        if name=='health':
            return self.health
        if name in ('senses','context','pair','class/create'):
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
        c=self.classrooms
        if name=='class/create':
            if self.key and not secrets.compare_digest(self.key.encode(),string(p.get('key',''),256,True).encode()):
                raise PermissionError("创建密钥不正确")
            seed=number(p.get('seed',42),0,2**32-1,integer=True)
            if p.get('pairs') is not None:
                pairs=p['pairs']
                if not isinstance(pairs,list) or not 1<=len(pairs)<=100:
                    raise ValueError("请给出 1 至 100 对词")
                for row in pairs:
                    if not isinstance(row,list) or len(row)!=4:
                        raise ValueError("请按词一、词二、词性、参考分排列")
                    string(row[0]);string(row[1]);option(row[2],('','n','v','a','r'))
                    if row[3] is not None:
                        number(row[3],0,10)
            else:
                pop=[row for row in self.data['extra']['gold'] if not pos or row[2]==pos]
                size=number(p.get('size',10),1,min(100,len(pop)),integer=True)
                pairs=random.Random(seed).sample(pop,size)
            return c.create(string(p.get('title'),100),pairs,seed)
        if name=='class/join':
            return c.join(string(p.get('code'),10),string(p.get('alias'),32))
        token=string(p.get('token'),90)
        if name=='class/student':
            return c.student(token)
        if name=='class/teacher':
            return self.report(c.teacher(token))
        if name=='class/rate':
            return c.rate(token,number(p.get('idx'),0,99,integer=True),number(p.get('score'),0,10))
        if name=='class/change':
            return self.report(c.change(token,option(p.get('state'),('open','closed','released'))))
        if name=='class/export':
            return self.report(c.export(token))
        raise KeyError(name)

