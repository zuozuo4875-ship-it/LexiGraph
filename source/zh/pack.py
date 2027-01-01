"""Build the independent dictionary overlay. Standard library, no network."""
import argparse
import csv
import gzip
import hashlib
import json
import re
import sys
import tarfile
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT))
from source.mathwn.cli import extract, normalize
from source.wn.build import offsets_of, FILES, records, DIGEST

EC_DIGEST = 'd1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc'
COW_DIGEST = '93e9357dda50a38ce626904c2229479afa177df74d9c504aebfeba06ff2f241e'
HAN = re.compile('[一-鿿]')
NOISE = re.compile(r'[\ue000-\uf8ff�㼯⁇]|<unk>|(\w{2,5})\s*\1{2,}|Name|KDE|\\fn')
BAD_LABEL = re.compile(r'[A-Za-z]|[0-9]{4}|语法|缩略语|鼠标|扫描器|键盘|组合键|编译器|笔记本|胡说八道|鸡尾酒|滚开')
PUNCT = str.maketrans({',':'，',';':'；','?':'？','!':'！','(':'（',')':'）',':':'：'})
SKIP = {'一个','一种','其他','或','与','某种','用于','或因','和','其','使用','或与其有关','未命名','它',
        '这个','未知','缩略语','相关','有','可以','不','没有','任何','某一','的是','或与','缩略图'}
MANUAL = {'bobolinks':'包括稻米鸟在内的鸟属。','most quickly':'以最快的速度。',
          'like a coquette':'卖弄风情地。','caught as if in a mesh':'像被网住一样陷入困境的。',
          'something clearly established':'已经得到明确证实的事物。','eat by pecking at, like a bird':'像鸟一样啄食。'}
PRIORITY = {'河岸':'bank.n.01','银行':'depository_financial_institution.n.01','计算机':'computer.n.01',
            '电脑':'computer.n.01','森林':'forest.n.01','猫':'cat.n.01','狗':'dog.n.01','树':'tree.n.01',
            '苹果':'apple.n.01','书':'book.n.01','跑':'run.v.01','孩子':'child.n.01','光':'light.n.01',
            '大学':'university.n.03','花':'flower.n.02','老师':'teacher.n.01','学习':'learning.n.01',
            '人':'person.n.01','水':'water.n.01','植物':'plant.n.02','模型':'model.n.01'}

def checked(path, digest):
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError('Unexpected input bytes: '+str(path))
    return path

def wordnet(path):
    forms, tags, usage = {}, defaultdict(Counter), defaultdict(Counter)
    with zipfile.ZipFile(checked(path, DIGEST)) as z:
        ids = offsets_of(z)
        for line in records(z,'index.sense'):
            key, offset, _, count = line.split()
            word, sense = key.rsplit('%',1)
            pos=' nvara'[int(sense[0])]
            if int(count):
                tags[normalize(word)][pos]+=int(count)
                usage[ids[offset+'-'+pos]][normalize(word)]+=int(count)
        for pos,name in FILES.items():
            for line in records(z,name+'.exc'):
                form,*bases = [normalize(s) for s in line.split()]
                entries = forms.setdefault(form,{})
                for base in bases:
                    if pos not in entries.get(base,''):
                        entries[base] = entries.get(base,'')+pos
    return ids,forms,{word:freq.most_common(1)[0][0] for word,freq in tags.items()},usage

def cow(path, offsets):
    with tarfile.open(checked(path,COW_DIGEST)) as tar:
        tree = ET.fromstring(tar.extractfile('cow/cow-1.1.xml').read())
    labels, glosses = defaultdict(list), {}
    def resolve(key):
        return offsets.get(key.removeprefix('cow-').replace('-s','-a'))
    for entry in tree.iter('LexicalEntry'):
        term = entry.find('Lemma').get('writtenForm').strip()
        if HAN.search(term) and not re.search(r'[\s+]',term):
            for sense in entry.findall('Sense'):
                i = resolve(sense.get('synset'))
                if i is not None:
                    labels[i].append(term)
    for item in tree.iter('Synset'):
        i, gloss = resolve(item.get('id')), item.findtext('Definition')
        if i is not None and gloss and HAN.search(gloss):
            glosses[i] = gloss.strip()
    return labels, glosses

def ecdict(path, words):
    phonetic, options = {}, {}
    with checked(path,EC_DIGEST).open(encoding='utf-8',newline='') as file:
        for row in csv.DictReader(file):
            word = normalize(row['word'])
            if word not in words or (word in options and word!=row['word']):
                continue
            p = row['phonetic'].strip().strip('/').replace('ә','ə').replace("'",'ˈ').replace(':','ː')
            if p and len(p)<42 and not re.search(r'[\[\]<>\d一-鿿\\]',p):
                phonetic[word]='/'+p+'/'
            terms = []
            for segment in row['translation'].split('\\n'):
                if segment.startswith(('[人名]', '[地名]')):
                    continue
                web=segment.startswith('[网络]')
                prefix = re.match(r'^(n|v[ti]?|a|adj|adv)\.\s*',segment)
                pos = {'adj':'a','adv':'r','vt':'v','vi':'v'}.get(prefix[1],prefix[1]) if prefix else ''
                text = re.sub(r'^(\[[^]]+\]\s*)?([a-z]+\.\s*)?', '', segment.strip())
                text = re.sub(r'<[^>]*>|…|\.\.\.', '', text)
                text = re.sub(r'（[^）]*）|\([^)]*\)','',text)
                for term in re.split('[,，、;；]', text):
                    term = term.strip()
                    if re.fullmatch(r'[一-鿿·]{1,12}',term) and term not in SKIP:
                        terms.append(('web' if web else pos,term))
            options[word] = terms
    return phonetic,options

def clean(value):
    value = re.sub(r'(^[a-zA-Z]\.\s+)|Name\b|KDE\b','',value)
    value = re.sub(r'\{\\[^}]*\}|\\\s*N\b|#','',value)
    value = re.sub(r'^(?:\(\w\)|\d{1,2}\. |[aA] )\s*','',value.strip())
    value = re.sub(r'(?<=[一-鿿]) +(?=[一-鿿])','',value.translate(PUNCT))
    value = re.sub(r'\s*([，；！？：（）])\s*',r'\1',value).strip('。 .，；：、')
    value = re.sub(r'([一-鿿]{2,7})\1{2,}',r'\1',value)
    return value

def valid(value):
    return HAN.search(value) and not NOISE.search(value) and value not in SKIP

def translation(en, drafts):
    def score(x):
        chars = len(HAN.findall(x))
        return (int(bool(valid(x))), min(chars,max(len(en)//4,5)),
                -len(re.findall(r'[A-Za-z]{4,}|[一-鿿]的的|,',x)))
    choices = [clean(d[en]) for d in drafts if en in d]
    return max(choices,key=score) if choices else ''

def gloss_translation(en,drafts):
    """Handle recurrent taxonomic ambiguities: genus is not 'gene'."""
    m = re.fullmatch(r'type genus of (?:the )?(?:family )?([A-Z][a-z]+)',en)
    if m:
        return m[1]+' 的模式属'
    m = re.fullmatch(r'(?:a )?genus of (?:the )?(?:family )?([A-Z][a-z]+)',en)
    if m:
        return m[1]+' 中的一个属'
    result = translation(en,drafts)
    if 'genus' in en and 'gene ' not in en:
        result = result.replace('基因类型','模式属' if 'type genus' in en else '属').replace('基因','属')
        result = result.replace('家庭','科').replace('家族','科')
    if en.startswith(('of or relating to ','of or pertaining to ','relating to or ')):
        result = re.sub(r'^(?:的或|或与|的，或与|有关或与)','与',result)
    return result

def read_tsv(path):
    for line in path.read_text(encoding='utf-8').splitlines():
        if line.strip():
            yield line.split('\t')

def read_edits(s):
    index = {row[0]:i for i,row in enumerate(s)}
    edits,examples = {},{}
    for file in ('curated.tsv','additional.tsv','core.tsv','common.tsv','specialist.tsv','repairs.tsv','precision.tsv','noise.tsv'):
        for key,zh,df in read_tsv(HERE/file):
            i = index[key]
            if i in edits or not valid(df) or not all(HAN.search(t) for t in zh.split('|')):
                raise ValueError(key)
            edits[i] = zh.split('|'),df
    for key,num,text in read_tsv(HERE/'examples.tsv'):
        i,j = index[key],int(num)
        if not 0<=j<len(s[i][4]) or (i,j) in examples or not HAN.search(text):
            raise ValueError(key)
        examples[i,j] = text
    return edits,examples

def choose(i, row, data, terms, df, draft, contextual):
    _,pos,lemmas,*_ = row
    pos = 'a' if pos=='s' else pos
    suggestions, backup = [], []
    for lemma in lemmas:
        q = normalize(lemma)
        same = [j for j in data['w'].get(q,[]) if data['s'][j][1].replace('s','a')==pos]
        for tag,word in terms.get(q,[]):
            if tag=='web':
                if len(same)==1 and len(word)>1:
                    backup.append(word)
                continue
            if tag and tag!=pos:
                continue
            # A gloss match is much more reliable than the first translation
            # of a polysemous headword. Prefer the least ambiguous synonym.
            evidence = 4 if len(word)>1 and word in df else 3 if word==contextual else 0
            if evidence or len(same)==1:
                suggestions.append((evidence,int(bool(tag)),-len(data['w'].get(q,[])),word))
    if suggestions:
        return max(suggestions,key=lambda t:t[:-1])[-1],'e'
    if backup:
        return next((w for w in backup if w in (draft,contextual) or w in df),backup[0]),'e'
    first = clean(re.split(r'[，；：（。]',df)[0])
    first = re.sub('^(?:一种|一个|一类|一位|任何一种)','',first)
    poly = len(data['w'].get(normalize(lemmas[0]),[]))>1
    if valid(first) and 2<=len(first)<=11 and not BAD_LABEL.search(first) and (poly or not valid(draft) or len(first)<=6):
        return first,'m'
    for term in (contextual,draft):
        if (valid(term) and 1<len(term)<=13 and not BAD_LABEL.search(term)
            and not re.search(r'[（，；：？！）]',term)):
            return term,'m'
    if valid(first) and 2<=len(first)<=14 and not BAD_LABEL.search(first):
        return first,'m'
    # Use an excerpt of this sense's gloss instead of a generic POS/category.
    excerpt = re.sub('^（[^）]+）','',df).strip('，；')
    if not valid(excerpt[:10]):
        excerpt = df
    if not valid(excerpt[:10]):
        excerpt = excerpt[HAN.search(excerpt).start():]
    return excerpt[:10]+('…' if len(excerpt)>10 else ''),'s'

def build(data,args):
    s = data['s']
    offsets, forms, word_pos, usage = wordnet(args.wordnet)
    # Prefer a well-attested short alternative for multiword head entries.
    # Preserve canonical single-word labels and WordNet order on ties.
    heads = {}
    for i, freq in usage.items():
        lemmas = s[i][2]
        best = max(lemmas,key=lambda term:freq[normalize(term)])
        if ' ' in lemmas[0] and ' ' not in best:
            heads[i] = best
    word_pos = {w:p for w,p in word_pos.items() if w in data['w'] and
                s[data['w'][w][0]][1].replace('s','a')!=p}
    if len(offsets)!=len(s) or s[offsets['09213565-n']][0]!='bank.n.01':
        raise ValueError('WordNet ordering mismatch')
    labels, human = cow(args.cow,offsets)
    ipa, terms = ecdict(args.ecdict,data['w'])
    drafts = []
    for path in args.drafts:
        with path.open(encoding='utf-8') as f:
            drafts.append(dict(map(json.loads,f)))
    with args.context.open(encoding='utf-8') as f:
        contexts = dict(map(json.loads,f))
    edits, ex_edits = read_edits(s)
    examples, reviewed, definitions, z, origin, label_origin = {},{},[],[],[],[]
    for i,row in enumerate(s):
        key,_,lemmas,gloss,ex,_ = row
        if i in edits:
            names,df = edits[i]
            src,kind = 'l','l'
        else:
            df = human.get(i) or MANUAL.get(gloss) or gloss_translation(gloss,drafts)
            src = 'c' if i in human else 'l' if gloss in MANUAL else 'm'
            # Preserve preferred labels if still present after COW corrections.
            old = [w for w in (data['z'][i] or []) if HAN.search(w)]
            names = list(dict.fromkeys([w for w in old if w in labels[i]]+labels[i])) or old
            kind = 'c'
            if not names:
                context = clean(contexts.get(lemmas[0]+': '+gloss,''))
                term,kind = choose(i,row,data,terms,df,clean(drafts[0].get(lemmas[0],'')),
                                   context.partition('：')[0] if '：' in context else '')
                names = [term]
        if not HAN.search(df) or NOISE.search(df) or not all(HAN.search(w) for w in names):
            raise ValueError((key,df,names))
        if ex:
            seq = []
            for j,text in enumerate(ex):
                if (i,j) in ex_edits:
                    reviewed.setdefault(i,[]).append(j)
                    seq.append(ex_edits[i,j])
                else:
                    candidate = translation(text,drafts)
                    seq.append(candidate if valid(candidate) else '')
            if any(seq):
                examples[i] = seq
        z.append(list(dict.fromkeys(names)))
        definitions.append(df+('' if df[-1] in '。！？' else '。'))
        origin.append(src)
        label_origin.append(kind)
    return dict(z=z,definitions=definitions,examples=examples,reviewed=reviewed,ipa=ipa,wordPOS=word_pos,heads=heads,
                origin=''.join(origin),labelOrigin=''.join(label_origin),forms=forms,
                sources={'l':'项目编写','c':'中文开放词网','m':'机译参考'})

def apply_edits(data):
    """Reapply additions/corrections without model weights or raw upstream data."""
    with gzip.open(HERE/'dictionary.gz','rt',encoding='utf-8') as fp:
        out=json.load(fp)
    edits, examples = read_edits(data['s'])
    origins = list(out['origin'])
    kinds = list(out['labelOrigin'])
    if any(i not in edits for i,k in enumerate(kinds) if k=='l'):
        raise ValueError('Removing a term requires an upstream build')
    if any((int(i),j) not in examples for i,js in out['reviewed'].items() for j in js):
        raise ValueError('Removing a translated example requires an upstream build')
    for i,(terms,gloss) in edits.items():
        out['z'][i]=terms
        out['definitions'][i]=gloss+('' if gloss[-1] in '。！？' else '。')
        origins[i]=kinds[i]='l'
    out['origin']=''.join(origins)
    out['labelOrigin']=''.join(kinds)
    out['reviewed']={}
    for (i,j),text in sorted(examples.items()):
        out['examples'][str(i)][j]=text
        out['reviewed'].setdefault(str(i),[]).append(j)
    return out

def save(data,out,destination):
    s,z,origin,label_origin = data['s'],out['z'],out['origin'],out['labelOrigin']
    matches = defaultdict(list)
    for i,ls in enumerate(z):
        for term in dict.fromkeys(map(normalize,ls)):
            matches[term].append(i)
    def rank(term,i):
        return (s[i][0]!=PRIORITY.get(term),label_origin[i]!='l',
                term!=normalize(z[i][0]),'lcems'.index(label_origin[i]),
                -data['extra']['tags'][i],i)
    out['preferred'] = {term:sorted(ids,key=lambda i:rank(term,i)) for term,ids in matches.items() if len(ids)>1}
    raw = json.dumps(out,ensure_ascii=False,separators=(',',':')).encode('utf8')
    destination.write_bytes(gzip.compress(raw,compresslevel=7,mtime=0))
    print('definitions',Counter(origin),'terms',Counter(label_origin),'examples',
          sum(bool(t) for seq in out['examples'].values() for t in seq),'edited',sum(map(len,out['reviewed'].values())),
          'pronunciations',len(out['ipa']),'bytes',destination.stat().st_size)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('wordnet','ecdict','cow','context'):
        p.add_argument('--'+name,type=Path)
    p.add_argument('--apply-edits',action='store_true',help='Update the bundled dictionary locally from TSV files')
    p.add_argument('--output',type=Path,default=HERE/'dictionary.gz')
    p.add_argument('drafts',nargs='*',type=Path)
    args=p.parse_args()
    if not args.apply_edits and not all([args.wordnet,args.ecdict,args.cow,args.context,args.drafts]):
        p.error('Provide upstream inputs or use --apply-edits')
    data=extract(ROOT/'LexiGraph-Research.html')
    save(data,apply_edits(data) if args.apply_edits else build(data,args),args.output)
