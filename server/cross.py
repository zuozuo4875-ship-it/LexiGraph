"""Frozen-corpus WSD evaluation, leave-one-corpus-out priors and paired resampling."""
from collections import Counter, defaultdict
from fractions import Fraction
from hashlib import sha256
import json
from pathlib import Path
import random

from .inference import infer, sentence_key
from .transformer import load_scores
from .methods import METHODS as FIXED, predict_methods

ROOT = Path(__file__).resolve().parents[1]
CORPUS = ROOT / 'examples/ALLamended.jsonl'
DIGEST = '818d194f65bbb0e4db697a01ddb2a579f7bc6d544341a42e58cf51f6f3ce48b5'
NAMES = dict(demo='自编样例', senseval2='Senseval-2', senseval3='Senseval-3',
             semeval2013='SemEval-2013', semeval2015='SemEval-2015')
BASELINES = (*FIXED, 'transfer')
METHODS = (*BASELINES, 'transformer')
PAIRS = (('first', 'extended'), ('local', 'extended'), ('first', 'fallback'), ('first', 'transfer')) + tuple((m, 'transformer') for m in BASELINES)
SCOPES = ('all', 'unseen', 'unique', 'supported', 'unsupported')
ATTRIBUTION = ('外部实例据 Maru, Conia, Bevilacqua & Navigli (ACL 2022) ALLamended 改编，'
               '保留原始 ID 与多参考标签，按句拼接并映射至 WordNet 3.0。'
               'https://github.com/SapienzaNLP/wsd-hard-benchmark/tree/74ff055519b3c426330df9974a6603a0e638a3db '
               'CC BY-NC 4.0，仅限非商业使用 https://creativecommons.org/licenses/by-nc/4.0/')


def fingerprint(value):
    raw = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)
    return sha256(raw.encode()).hexdigest()


def single_gold(cases, prefix):
    return [dict(r, gold=[r['gold']], id=f'{prefix}.{i:03}', surface='', token_index=None)
            for i, r in enumerate(cases, 1)]


def load_data():
    raw = CORPUS.read_bytes()
    if sha256(raw).hexdigest() != DIGEST:
        raise ValueError('外部语料校验未通过，请复核 examples/ALLamended.jsonl 的字节与换行。')
    data = {k: [] for k in NAMES}
    data['demo'] = single_gold(json.loads((ROOT / 'examples/context_cases.json').read_text('utf8')), 'demo')
    for line in raw.splitlines():
        r = json.loads(line)
        data[r['id'].split('.')[0]].append(r)
    return data


def audit(data):
    """No inference-time sentence context shared between independent sets."""
    words, sentences = defaultdict(set), defaultdict(set)
    ids = set()
    for name, cases in data.items():
        if not cases:
            raise ValueError(f'{name} 为空。')
        for r in cases:
            if r['id'] in ids or not r['gold'] or len(set(r['gold'])) != len(r['gold']):
                raise ValueError(f'{name} 存在重复编号或无效参考集合。')
            ids.add(r['id'])
            words[r['target']].add(name)
            sentences[sentence_key(r['text'])].add(name)
    if any(len(names) > 1 for names in sentences.values()):
        raise ValueError('不同数据集存在相同的规范化句子，请先隔离重叠样本。')
    return words


def fit(training):
    """Each labelled token contributes a total weight of 1 regardless of ambiguity."""
    votes = defaultdict(Counter)
    for r in training:
        counts = votes[r['target'], r['pos']]
        for key in r['gold']:
            counts[key] += Fraction(1, len(r['gold']))
    return votes


def prior(votes, target, pos, candidates):
    counts = votes.get((target, pos))
    if not counts:
        return dict(prediction=candidates[0], support=0, score=None, tied=False, overlap=[])
    top = max(counts.values())
    winners = [s for s in candidates if counts[s] == top]
    support = sum(counts.values())
    if not winners or support.denominator != 1:
        raise ValueError('迁移标签或频次与词库不一致。')
    return dict(prediction=winners[0], support=int(support), score=float(top/support),
                tied=len(winners)>1, overlap=[])


def evaluate(engine, cases, votes, words, neural):
    rows = []
    for r in cases:
        target, pos = r['target'], r['pos']
        candidates = [engine.s[i][0] for i in engine.w.get(target, ())
                      if engine.s[i][1].replace('s', 'a') == pos]
        if not candidates or not set(r['gold']).issubset(candidates):
            raise ValueError(f"{r['id']} 的参考标注不属于目标词与词性，请使用原形。")
        answers = predict_methods(engine, target, r['text'], pos)
        answers['transfer'] = prior(votes, target, pos, candidates)
        if neural is not None:
            answers['transformer'] = dict(neural[r['id']])
        for answer in answers.values():
            answer['correct'] = answer['prediction'] in r['gold']
        rows.append(dict(r, results=answers, candidates=len(candidates),
                         seen_demo='demo' in words[target] and not r['id'].startswith('demo.'),
                         shared=len(words[target])>1))
    return rows


def subset(rows, scope, pos):
    predicates = {
        'all': lambda r: True, 'unseen': lambda r: not r['seen_demo'],
        'unique': lambda r: not r['shared'],
        'supported': lambda r: r['results']['transfer']['support'] > 0,
        'unsupported': lambda r: r['results']['transfer']['support'] == 0,
    }
    return [r for r in rows if (pos == 'all' or r['pos'] == pos) and predicates[scope](r)]


def summarize(rows, methods=METHODS):
    metrics = {}
    n = len(rows)
    for name in methods:
        answers = [r['results'][name] for r in rows]
        hit = sum(a['correct'] for a in answers)
        covered = sum(a['prediction'] is not None for a in answers)
        metrics[name] = dict(correct=hit, covered=covered, tied=sum(bool(a['tied']) for a in answers),
                             accuracy=hit/n if n else None, coverage=covered/n if n else None,
                             conditional_accuracy=hit/covered if covered else None)
    return dict(total=n, targets=len({r['target'] for r in rows}),
                sentences=len({sentence_key(r['text']) for r in rows}),
                multi_gold=sum(len(r['gold'])>1 for r in rows),
                supported=len(subset(rows, 'supported', 'all')), methods=metrics)


def contrasts(rows, pairs=PAIRS, *, unit='target', seed=42, repeats=2000):
    """Paired cluster bootstrap on fixed predictions, micro accuracy B minus A."""
    groups = defaultdict(Counter)
    gains, losses = Counter(), Counter()
    for r in rows:
        key = r['target'] if unit == 'target' else sentence_key(r['text'])
        group = groups[key]
        group['n'] += 1
        for pair in pairs:
            a, b = pair
            delta = r['results'][b]['correct'] - r['results'][a]['correct']
            group[pair] += delta
            gains[pair] += delta > 0
            losses[pair] += delta < 0
    by_key = [groups[k] for k in sorted(groups)]
    n = len(by_key)
    rng = random.Random(seed)
    draws = [[] for _ in pairs]
    if n >= 2 and pairs:
        # Use the same cluster indices for every contrast, retaining cluster sizes.
        sizes = [g['n'] for g in by_key]
        effects = [[g[p] for g in by_key] for p in pairs]
        for _ in range(repeats):
            idx = rng.choices(range(n), k=n)
            count = sum(map(sizes.__getitem__, idx))
            for samples, changes in zip(draws, effects):
                samples.append(100 * sum(map(changes.__getitem__, idx)) / count)
    result = []
    for pair, samples in zip(pairs, draws):
        samples.sort()

        def quantile(p):
            location = (len(samples)-1)*p
            left = int(location)
            return samples[left] + (location-left)*(samples[left+1]-samples[left])

        result.append(dict(a=pair[0], b=pair[1], groups=n, unit=unit, repeats=repeats, seed=seed,
                           gain=gains[pair], loss=losses[pair],
                           difference_pp=100*(gains[pair]-losses[pair])/len(rows) if rows else None,
                           interval95_pp=[quantile(.025), quantile(.975)] if samples else None))
    return result


def report(engine, version, source_sha256, *, extra=None, extra_scores=None, scope='all', pos='all',
           pairs=PAIRS, unit='target', seed=42, repeats=2000):
    data = load_data()
    transformer, neural = load_scores(engine, data)
    names = dict(NAMES)
    custom_neural = None
    if extra:
        data['custom'] = single_gold(extra, 'custom')
        names['custom'] = '自有留出集'
        if extra_scores is not None:
            transformer['custom'], custom_neural = load_scores(engine, {'custom': data['custom']}, extra_scores)
    words = audit(data)
    datasets = []
    for name, cases in data.items():
        # Only the four external pools can supply training observations.
        train = [k for k in NAMES if k not in (name, 'demo')]
        votes = fit(row for k in train for row in data[k])
        model = custom_neural if name == 'custom' else neural
        methods = METHODS if model is not None else BASELINES
        available = [p for p in pairs if set(p).issubset(methods)]
        rows = subset(evaluate(engine, cases, votes, words, model), scope, pos)
        datasets.append(dict(id=name, name=names[name], train=train, rows=rows,
                             stats=summarize(rows, methods),
                             contrasts=contrasts(rows, available, unit=unit, seed=seed, repeats=repeats)))
    engine_hash = sha256()
    for name in ('context.py', 'methods.py', 'cross.py', 'transformer.py', 'inference.py'):
        engine_hash.update(Path(__file__).with_name(name).read_bytes())
    return dict(format='lexigraph-cross-v1', version=version, wordnet='3.0',
                source_sha256=source_sha256, cases_sha256=fingerprint(data),
                engine_sha256=engine_hash.hexdigest(), external_sha256=DIGEST,
                transformer=transformer, inference=infer(datasets, unit=unit, seed=seed, repeats=repeats),
                attribution=ATTRIBUTION, methods=list(METHODS), datasets=datasets,
                protocol=dict(scope=scope, pos=pos, unit=unit, seed=seed, repeats=repeats,
                              pairs=[list(pair) for pair in pairs], extra=bool(extra)))
