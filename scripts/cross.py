"""离线评测与复核。外部标注实例仅用于非商业研究，详见 docs/cross.md。"""
import argparse
import json
import math
import re
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.replicate import read_input
from server.context import ContextEngine
from server.cross import (ATTRIBUTION, METHODS, NAMES, PAIRS, SCOPES, contrasts, fingerprint,
                          load_data, report, summarize)
from server.service import HTML, VERSION, source_ids
from source.mathwn.cli import extract


def write_new(path, text):
    with path.open('x', encoding='utf8', newline='\n') as out:
        out.write(text)


def blind_inputs(data):
    """One assignment per instance. No reference labels or predictions in this file."""
    for name in NAMES:
        if name == 'demo':
            continue
        for row in data[name]:
            yield {k: row[k] for k in ('id','target','pos','text','surface','token_index')}


def predictions(path, data, engine):
    expected = {r['id']:r for r in blind_inputs(data)}
    if path.stat().st_size > 4*1024*1024:
        raise ValueError('预测 TSV 超过 4 MiB。')
    guesses = {}
    for n, line in enumerate(path.read_text(encoding='utf-8-sig').splitlines(), 1):
        fields = line.split('\t')
        if len(fields) != 2 or fields[0] not in expected or fields[0] in guesses:
            raise ValueError(f'预测第 {n} 行不是唯一的外部实例 ID 与预测值。')
        uid, choice = fields
        r = expected[uid]
        if choice != '-' and not any(engine.s[i][0] == choice and
                                     engine.s[i][1].replace('s', 'a') == r['pos']
                                     for i in engine.w[r['target']]):
            raise ValueError(f'{uid} 的预测不属于候选集合，弃答请写 -。')
        guesses[uid] = None if choice == '-' else choice
    if len(guesses) != len(expected):
        raise ValueError(f'缺少 {len(expected)-len(guesses)} 个外部预测，不能选择性计分。')
    return guesses


def score_submitted(doc, guesses, baseline, options):
    doc['datasets'] = [d for d in doc['datasets'] if d['id'] != 'demo']
    doc['methods'].append('submitted')
    doc['predictions_sha256'] = fingerprint(guesses)
    doc['protocol']['pairs'] = [[baseline, 'submitted']]
    for d in doc['datasets']:
        for row in d['rows']:
            label = guesses[row['id']]
            row['results']['submitted'] = dict(prediction=label, correct=label in row['gold'],
                                                tied=None, score=None, overlap=[])
        d['stats'] = summarize(d['rows'], doc['methods'])
        d['stats']['methods']['submitted']['tied'] = None
        d['contrasts'] = contrasts(d['rows'], [(baseline, 'submitted')], **options)


def mismatch(new, old, path='report'):
    """Compare every computed field, allowing only numeric round-off in scores."""
    if type(new) is float and type(old) in (float,int):
        return None if math.isclose(new, old, rel_tol=1e-12, abs_tol=1e-12) else path
    if type(new) is not type(old):
        return path
    if isinstance(new, dict):
        if new.keys() != old.keys():
            return path + '.' + sorted(new.keys() ^ old.keys())[0]
        for k in new:
            diff = mismatch(new[k], old[k], path+'.'+k)
            if diff:
                return diff
    elif isinstance(new, list):
        if len(new) != len(old):
            return path+'.length'
        for i, (a,b) in enumerate(zip(new, old)):
            label = a.get('id', i) if isinstance(a, dict) else i
            diff = mismatch(a, b, f'{path}[{label}]')
            if diff:
                return diff
    elif new != old:
        return path
    return None


# These exact tagged HTML builds were unpacked and checked independently.
# Do not infer a legacy data digest from a version string or a file name.
LEGACY_LEXICONS = dict.fromkeys((
    'd0dc74f8c8aec9e0f1365e55de88ebb312a0b6a14059a9f2b2ce3aa5e7a4c7fd',
    'd3c5b787860c59c5a94cc08cede53fd8b4719004f56b0ba0c53f6df06dea5248',
), '3c0299c2b6d3f439f0f81bece7570b8e22527e3e18545141e3c1781279d46bce')


def layers(doc):
    """Partition every field, including unknown fields, without trusting stored hashes."""
    if not isinstance(doc, dict) or not isinstance(doc.get('datasets'), list):
        raise ValueError('需要完整的跨库报告 JSON。')
    rest = dict(doc)
    rest.pop('hypothesis', None)

    def take(*keys):
        return {k: rest.pop(k) for k in keys if k in rest}

    build = take('version', 'source_sha256')
    if (not isinstance(build.get('version'), str)
            or not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?',build['version'])
            or not isinstance(build.get('source_sha256'), str)
            or not re.fullmatch('[0-9a-f]{64}', build['source_sha256'])):
        raise ValueError('报告缺少有效的发行版本或图谱 HTML 指纹。')
    data = take('wordnet', 'lexicon_sha256')
    if 'lexicon_sha256' not in data and build['version'] in ('3.4.0','3.4.1'):
        known = LEGACY_LEXICONS.get(build['source_sha256'])
        if known:
            data['lexicon_sha256'] = known
    inputs = take('cases_sha256', 'external_sha256')
    engine = take('methods', 'engine_sha256', 'protocol')
    model = take('transformer', 'predictions_sha256')
    stats = take('inference')
    cases, predictions, summaries = [], [], []
    for entry in rest.pop('datasets'):
        if not isinstance(entry, dict) or not isinstance(entry.get('rows'), list):
            raise ValueError('数据集缺少逐例结果。')
        dataset = dict(entry)
        summary = {k:dataset.pop(k) for k in ('stats', 'contrasts') if k in dataset}
        rows, outputs = [], []
        for row in dataset.pop('rows'):
            if not isinstance(row, dict) or 'results' not in row:
                raise ValueError('逐例结果字段不完整。')
            rows.append({k:v for k,v in row.items() if k != 'results'})
            outputs.append(dict(id=row.get('id'), results=row['results']))
        cases.append(dict(dataset, rows=rows))
        predictions.append(dict(id=dataset.get('id'), rows=outputs))
        summaries.append(dict(id=dataset.get('id'), **summary))
    return {'发行版本与图谱文件': build, '词库数据': data, '语料与逐例输入': dict(inputs, datasets=cases),
            '算法与参数': engine, '模型和分数文件': model, '逐例预测': predictions,
            '统计与检验': dict(stats, datasets=summaries), '格式与署名': rest}


def differences(new, old):
    current, recorded = layers(new), layers(old)
    return {name:mismatch(value, recorded[name], name) for name, value in current.items()}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out', type=Path, help='写入新 JSON，含原句和逐项结果')
    check = p.add_mutually_exclusive_group()
    check.add_argument('--verify', type=Path, help='严格复核，要求版本、文件和计算结果一致')
    check.add_argument('--compare', type=Path, help='分层复算，允许发行版本和图谱文件变化，词库与全部研究字段仍须一致')
    p.add_argument('--extra', type=Path, help='另加自有留出集，原形单标签 JSON，最多 100 条')
    p.add_argument('--extra-scores', type=Path, help='仅与 --extra 合用，由 scripts/minilm.py 对自有样本计算')
    p.add_argument('--scope', choices=SCOPES, default='all')
    p.add_argument('--pos', choices=('all','n','v','a','r'), default='all')
    p.add_argument('--pair', nargs=2, choices=METHODS, help='按 B 减 A 计算配对区间，依次填 A B')
    p.add_argument('--unit', choices=('target','sentence'), default='target')
    p.add_argument('--seed', type=int, default=42)
    p.add_argument('--repeats', type=int, default=2000)
    p.add_argument('--blind', type=Path, help='仅导出不含参考答案的四库 JSONL 及署名说明')
    p.add_argument('--predictions', type=Path, help='外部系统逐例预测 TSV，无表头，弃答写 -')
    p.add_argument('--baseline', choices=METHODS, help='外部系统的对照方法，默认 first')
    a = p.parse_args(argv)
    if not 0 <= a.seed < 2**32 or not 100 <= a.repeats <= 20000:
        p.error('seed 取 0 至 4294967295，repeats 取 100 至 20000。')
    if a.extra_scores and not a.extra:
        p.error('--extra-scores 需要同时提供 --extra。')
    if a.extra and not a.extra_scores and a.pair and 'transformer' in a.pair:
        p.error('自有集对比 Transformer 时，请先用 scripts/minilm.py 计算 --extra-scores。')
    if a.pair and a.pair[0] == a.pair[1]:
        p.error('请选择两种不同的方法。')
    if (a.baseline and not a.predictions) or (a.predictions and (a.pair or a.extra)):
        p.error('外部系统模式用 --predictions 搭配 --baseline，仅评测四套完整外部输入。')
    if a.blind and (a.out or a.verify or a.compare or a.predictions or a.extra or a.pair or a.pos != 'all' or a.scope != 'all'):
        p.error('--blind 仅单独用于导出全部四库输入。')
    try:
        if a.blind:
            lines = (json.dumps(dict(r, attribution=ATTRIBUTION), ensure_ascii=False)+'\n'
                     for r in blind_inputs(load_data()))
            write_new(a.blind, ''.join(lines))
            print('已导出 4917 个无参考答案的输入。仅限非商业使用。')
            return 0
        extra = read_input(a.extra)[0] if a.extra else None
        engine = ContextEngine(extract(HTML))
        options = dict(unit=a.unit, seed=a.seed, repeats=a.repeats)
        guesses = predictions(a.predictions, load_data(), engine) if a.predictions else None
        pairs = [] if guesses else [tuple(a.pair)] if a.pair else PAIRS
        ids = source_ids()
        doc = report(engine, VERSION, ids['source_sha256'], extra=extra, extra_scores=a.extra_scores,
                     scope=a.scope, pos=a.pos, pairs=pairs, **options)
        doc['lexicon_sha256'] = ids['lexicon_sha256']
        if guesses:
            score_submitted(doc, guesses, a.baseline or 'first', options)
        print('LexiGraph', VERSION, '样本 SHA-256', doc['cases_sha256'])
        print('范围', a.scope, '词性', a.pos, '聚类', a.unit, 'seed', a.seed, '重复', a.repeats)
        print('数据集  实例数  以下各方法按 命中/作答 排列，弃答在总体准确率中计错')
        print(' '.join(doc['methods']))
        for d in doc['datasets']:
            s = d['stats']
            print(d['name'], s['total'], *(f"{m['correct']}/{m['covered']}" for m in s['methods'].values()))
            if not s['total']:
                print('  无符合条件的实例，指标未定义。')
                continue
            for c in d['contrasts']:
                bounds = c['interval95_pp']
                ci = '[%+.2f, %+.2f]' % tuple(bounds) if bounds else '分组不足'
                print(f"  {c['b']} − {c['a']} {c['difference_pp']:+.2f} pp  95% {ci}  "
                      f"组数 {c['groups']}  获益/损失 {c['gain']}/{c['loss']}")
        print('Transformer', doc['transformer']['model'], doc['transformer']['revision'])
        print('候选得分 SHA-256', doc['transformer']['scores_sha256'])
        if extra and not a.extra_scores:
            print('自有留出集仅计六个基线，另用 --extra-scores 补充 Transformer。')
        print('双侧组符号翻转，Holm 校正 24 项，B = transformer')
        for t in doc['inference']['tests']:
            if a.pair and set(a.pair) != {t['a'], 'transformer'}:
                continue
            print(t['dataset'], 'A =', t['a'], '净获益率', t['net_benefit'],
                  'p', t['p'], 'Holm p', t['p_holm'], t['mode'])
        path = a.verify or a.compare
        if path:
            if path.stat().st_size > 48*1024*1024:
                raise ValueError('复核文件超过 48 MiB。')
            old = json.loads(path.read_text(encoding='utf-8-sig'))
            if isinstance(old, dict):
                old.pop('hypothesis', None)  # user-authored note, outside numerical verification
            diff = mismatch(doc, old)
            audit = differences(doc, old)
            for name, issue in audit.items():
                print(name, '差异 ' + issue if issue else '一致')
            if diff and (a.verify or any(v for k,v in audit.items() if k != '发行版本与图谱文件')):
                print('复核不一致，首处差异', diff, file=sys.stderr)
                return 3
            if diff:
                print('分层复算通过。词库、输入、算法、模型、预测和统计一致。严格复核存在版本或文件差异。')
            else:
                print('复核通过，样本、计算环境标识、逐例结果、分组统计与区间一致。')
        if a.out:
            write_new(a.out, json.dumps(doc, ensure_ascii=False, allow_nan=False, indent=2)+'\n')
    except FileExistsError:
        print('目标文件已存在，请换用新文件名。', file=sys.stderr)
        return 1
    except (OSError, ValueError, RecursionError, OverflowError) as e:
        print(str(e) if type(e) is ValueError else '无法读取或写入，请检查路径和文件格式。', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
