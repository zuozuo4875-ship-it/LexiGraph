#!/usr/bin/env python3
"""LexiGraph offline WordNet scoring. Python 3.9+, standard library only."""
import argparse
import base64
from collections import Counter, deque
import csv
import functools
import gzip
import json
import math
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
METRICS = ('path', 'wup', 'lch', 'lchNorm', 'res', 'lin')
FIELDS = ('word1','word2','pos','score','ic','policy','synset1','synset2',
          'reason',*METRICS,'distance','via','lcs','mica','depthA','depthB',
          'depthL','maxDepth','icA','icB','icL','route')
POS = {'n':'n','noun':'n','名词':'n','v':'v','verb':'v','动词':'v',
       'a':'a','s':'a','adjective':'a','adj':'a','形容词':'a',
       'r':'r','adverb':'r','adv':'r','副词':'r','':''}


def packed_bytes(path):
    """Only read the data island. The HTML and JS are never executed."""
    raw = path.read_bytes()
    start = re.search(rb"""<script\b[^>]*?\bid\s*=\s*["']payload["'][^>]*>""",raw,re.I)
    if not start:
        raise ValueError('missing script id="payload"')
    end = raw.find(b'<',start.end())
    if end < 0:
        raise ValueError('incomplete payload')
    return base64.b64decode(b''.join(raw[start.end():end].split()), validate=True)


def extract(path):
    d = json.loads(gzip.decompress(packed_bytes(path)))
    if not isinstance(d,dict) or not {'s','w','extra'} <= d.keys():
        raise ValueError('this HTML does not contain the similarity data')
    if not {'taxonomy','mass','total','gold'} <= d['extra'].keys():
        raise ValueError('incomplete similarity data')
    return d


def open_data(path):
    if path:
        return extract(path)
    seen, candidates = set(), []
    for directory in [HERE, HERE.parent, Path.cwd()]:
        for name in sorted(directory.glob('*.html')):
            key = name.resolve()
            if key in seen or 'lexigraph' not in name.name.lower():
                continue
            seen.add(key)
            candidates.append(key)
    for name in candidates:
        try:
            return extract(name)
        except (OSError,ValueError,EOFError):
            continue
    raise ValueError('No compatible LexiGraph HTML found. Pass --html "path/to/file.html".')


def normalize(word):
    return re.sub(r'[_\s]+',' ',word.strip().lower()).replace('’',"'").replace('‘',"'")


class Scorer:
    def __init__(self, data, mode, policy):
        self.s, self.w = data['s'], data['w']
        self.mode, self.policy = mode, policy
        self.index = {r[0].lower():i for i,r in enumerate(self.s)}
        self.chinese = {}
        for i, words in enumerate(data.get('z') or []):
            for word in words or []:
                self.chinese.setdefault(normalize(word), []).append(i)
        ex = data['extra']
        t = ex['taxonomy']
        self.depth, self.axes = t['depth'], t['axes']
        self.ic = [
            (math.log(ex['total'][r[1]] / ex['mass'][i]) if mode=='tagged'
             else t['ic'][r[1]][str(t['count'][i])]) if r[1] in ('n','v') else None
            for i,r in enumerate(self.s)
        ]

    def pos(self, i):
        return POS[self.s[i][1]]

    def resolve(self, word, pos):
        key = word.strip().lower()
        q = normalize(word)
        ids = ([self.index[key]] if key in self.index
               else self.chinese.get(q) or self.w.get(q) or [])
        if not ids:
            return []
        wanted = pos or self.pos(ids[0])
        options = [i for i in ids if self.pos(i)==wanted]
        return options if self.policy == 'max' and q in self.w else options[:1]

    @functools.lru_cache(maxsize=4096)
    def ascend(self, start):
        steps, prev, queue = {start:0}, {}, deque([start])
        while queue:
            i = queue.popleft()
            for rel,j,*_ in self.s[i][5]:
                if rel in ('@','@i') and j not in steps:
                    steps[j] = steps[i]+1
                    prev[j] = i
                    queue.append(j)
        return steps,prev

    @staticmethod
    def branch(node, prev):
        path = [node]
        while node in prev:
            node = prev[node]
            path.append(node)
        return path

    def evaluate(self, word1, word2, tag='', score=None):
        p = POS.get(tag.strip().lower())
        out = dict(word1=word1,word2=word2,pos=tag,score=score,
                   ic=self.mode,policy=self.policy,reason='')
        def reject(msg):
            out['reason'] = msg
            return out
        if p is None:
            return reject('invalid_pos')
        left,right = self.resolve(word1,p), self.resolve(word2,p)
        if not left or not right:
            return reject('not_found')
        i,j = left[0],right[0]
        out.update(synset1=self.s[i][0],synset2=self.s[j][0])
        if self.pos(i)!=self.pos(j):
            return reject('different_pos')
        p = self.pos(i)
        out['pos'] = p
        if p not in self.axes:
            return reject('unsupported_pos')
        H,I = self.depth,self.ic
        best = -1
        for u in left:
            a,preva = self.ascend(u)
            for v in right:
                b,prevb = self.ascend(v)
                both = a.keys() & b.keys()
                if not both:
                    continue
                M = min(both,key=lambda x:(-I[x],-H[x],a[x]+b[x],x))
                den = I[u]+I[v]
                lin = 2*I[M]/den if den else 1
                if lin<=best:  # first in index order wins ties
                    continue
                best = lin
                L = min(both,key=lambda x:(-H[x],a[x]+b[x],x))
                mid = min(both,key=lambda x:(a[x]+b[x],-H[x],x))
                d = a[mid]+b[mid]
                D = self.axes[p]['D']
                da,db = H[L]+a[L],H[L]+b[L]
                lch = math.log(2*D/(d+1))
                route = self.branch(mid,preva)[::-1] + self.branch(mid,prevb)[1:]
                out.update(synset1=self.s[u][0],synset2=self.s[v][0],distance=d,
                           via=self.s[mid][0],lcs=self.s[L][0],mica=self.s[M][0],
                           route=[self.s[x][0] for x in route],path=1/(d+1),
                           depthA=da,depthB=db,depthL=H[L],maxDepth=D,
                           wup=2*H[L]/(da+db),lch=lch,lchNorm=lch/math.log(2*D),
                           icA=I[u],icB=I[v],icL=I[M],res=I[M],lin=lin)
        return out if best >= 0 else reject('disconnected')


def read_csv(file):
    with file.open('r',encoding='utf-8-sig',newline='') as f:
        rows = csv.DictReader(f)
        rows.fieldnames = [(name or '').strip().lower() for name in rows.fieldnames or []]
        if not {'word1','word2'} <= set(rows.fieldnames):
            raise ValueError('CSV needs the header word1,word2,pos,score')
        for row in rows:
            if None in row:
                raise ValueError(f'CSV line {rows.line_num}: too many columns')
            a,b,p,score = [(row.get(k) or '').strip() for k in ('word1','word2','pos','score')]
            if score:
                try:
                    score = float(score)
                    if not math.isfinite(score):
                        raise ValueError
                except ValueError:
                    raise ValueError(f'CSV line {rows.line_num}: invalid score') from None
            else:
                score = None
            yield a,b,p,score


def export(path,rows):
    def safe(value):
        if isinstance(value,list):
            value = ' -> '.join(value)
        if isinstance(value,str) and value.lstrip().startswith(('=','+','-','@')):
            return "'"+value
        return value
    with path.open('w',encoding='utf-8-sig',newline='') as f:
        writer = csv.DictWriter(f,fieldnames=FIELDS)
        writer.writeheader()
        for row in rows:
            writer.writerow({k:safe(v) for k,v in row.items()})


def ranks(vals):
    mapping, n = {}, 0
    for v,count in sorted(Counter(vals).items()):
        mapping[v] = n+(count+1)/2
        n += count
    return [mapping[v] for v in vals]


def corr(x,y):
    if len(x)<2:
        return None
    xx,yy = math.fsum(x)/len(x),math.fsum(y)/len(y)
    a,b = [i-xx for i in x], [i-yy for i in y]
    den = math.sqrt(math.fsum(i*i for i in a)*math.fsum(j*j for j in b))
    return max(-1,min(1,math.fsum(i*j for i,j in zip(a,b))/den)) if den else None


def summary(rows):
    valid = [x for x in rows if not x['reason']]
    scored = [x for x in valid if x['score'] is not None]
    human = [x['score'] for x in scored]
    metrics = {}
    for key in METRICS:
        pred = [x[key] for x in scored]
        metrics[key] = dict(spearman=corr(ranks(human),ranks(pred)),pearson=corr(human,pred))
    return dict(total=len(rows),valid=len(valid),scored=len(scored),
                excluded=dict(Counter(x['reason'] for x in rows if x['reason'])),metrics=metrics)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--html',type=Path,help='Path to offline HTML (auto-detect LexiGraph*.html by default)')
    action = p.add_mutually_exclusive_group(required=True)
    action.add_argument('--pair',nargs=2,metavar=('A','B'),help='words or synset names')
    action.add_argument('--simlex',action='store_true',help='evaluate embedded SimLex-999 word pairs')
    action.add_argument('--csv',type=Path,help='UTF-8 CSV: word1,word2,pos,score')
    p.add_argument('--pos',choices=['n','v','a','r'],help='restrict --pair or filter batch POS')
    p.add_argument('--policy',choices=['first','max'],default='first')
    p.add_argument('--ic',choices=['intrinsic','tagged'],default='intrinsic')
    p.add_argument('--out',type=Path,help='write detailed results to UTF-8 CSV')
    args = p.parse_args()
    try:
        if args.out and (args.out.suffix.lower()!='.csv' or
                         (args.csv and args.csv.resolve()==args.out.resolve())):
            raise ValueError('Choose a new CSV output path different from the input')
        data = open_data(args.html)
        scorer = Scorer(data,args.ic,args.policy)
        if args.pair:
            result = scorer.evaluate(*args.pair,args.pos or '')
            rows = [result]
        else:
            source = data['extra']['gold'] if args.simlex else read_csv(args.csv)
            rows = [scorer.evaluate(a,b,tag or args.pos or '',score)
                    for a,b,tag,score in source if not args.pos or not tag
                    or POS.get(tag.lower()) == args.pos]
            result = dict(ic=args.ic,policy=args.policy,**summary(rows))
        if args.out:
            export(args.out,rows)
        print(json.dumps(result,indent=2,ensure_ascii=False,allow_nan=False))
    except (OSError,EOFError,ValueError,KeyError,TypeError,csv.Error) as exc:
        p.error(str(exc))


if __name__ == '__main__':
    if hasattr(sys.stdout,'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    main()
