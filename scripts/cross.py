"""离线评测与复核。外部标注实例仅用于非商业研究，详见 docs/cross.md。"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.replicate import read_input
from server.context import ContextEngine
from server.cross import (ATTRIBUTION, METHODS, NAMES, PAIRS, SCOPES, contrasts, fingerprint,
                          load_data, report, summarize)
from server.service import HTML, VERSION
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


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out', type=Path, help='写入新 JSON，含原句和逐项结果')
    p.add_argument('--verify', type=Path, help='重跑后核对 JSON，请沿用原计算参数和输入')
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
    if a.blind and (a.out or a.verify or a.predictions or a.extra or a.pair or a.pos != 'all' or a.scope != 'all'):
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
        doc = report(engine, VERSION, sha256(HTML.read_bytes()).hexdigest(), extra=extra, extra_scores=a.extra_scores,
                     scope=a.scope, pos=a.pos, pairs=pairs, **options)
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
        if a.verify:
            if a.verify.stat().st_size > 48*1024*1024:
                raise ValueError('复核文件超过 48 MiB。')
            old = json.loads(a.verify.read_text(encoding='utf-8-sig'))
            if isinstance(old, dict):
                old.pop('hypothesis', None)  # user-authored note, outside numerical verification
            diff = mismatch(doc, old)
            if diff:
                print('复核不一致，首处差异', diff, file=sys.stderr)
                return 3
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
