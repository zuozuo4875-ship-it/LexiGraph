"""离线复算首义与扩展 Lesk 的配对实验，不启动服务。"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import random
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server.context import ContextEngine
from server.service import VERSION, HTML, source_ids
from source.mathwn.cli import extract

DEFAULT = ROOT / 'examples/context_cases.json'
FORMAT = 'lexigraph-wsd-v1'
MAX_BYTES = 2 * 1024 * 1024


def read_input(path):
    if not path.is_file():
        raise ValueError('需要可读取的 JSON 文件。')
    with path.open('rb') as f:
        raw = f.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('输入不能超过 2 MiB。')
    doc = json.loads(raw.decode('utf-8-sig'))
    record = doc if isinstance(doc, dict) else None
    data = doc
    if record is not None:
        if record.get('format') != FORMAT or not isinstance(record.get('rows'), list):
            raise ValueError('请输入样本数组或网页导出的完整实验 JSON。')
        data = record.get('cases')
    if not isinstance(data, list) or not 1 <= len(data) <= 100:
        raise ValueError('需要 1 至 100 条样本。')
    if record is not None and len(data) != len(record['rows']):
        raise ValueError('原记录的样本数和结果数不一致。')
    seen, cases = set(), []
    for i, item in enumerate(data, 1):
        case = {}
        for k, limit in [('target',80), ('pos',1), ('text',1800), ('gold',120)]:
            v = item.get(k) if isinstance(item, dict) else None
            if (not isinstance(v, str) or not 1 <= len(v.strip()) <= limit or
                    re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]', v)):
                raise ValueError(f'第 {i} 句的 {k} 类型、内容或长度不符。')
            case[k] = v.strip()
        case['target'] = ' '.join(case['target'].lower().replace('_', ' ').split())
        if not case['target'] or case['pos'] not in 'nvar':
            raise ValueError(f'第 {i} 句的目标词或词性不合法。')
        key = case['target'], case['pos'], ' '.join(case['text'].split())
        if key in seen:
            raise ValueError(f'第 {i} 句重复，请核对。')
        seen.add(key)
        cases.append(case)
    return cases, record


def evaluate(engine, cases):
    rows = []
    for i, case in enumerate(cases, 1):
        # Neither the gold label nor a previous prediction is passed to the model.
        d = engine.predict(case['target'], case['text'], case['pos'])
        if not any(r['synset'] == case['gold'] for r in d['results']):
            raise ValueError(f'第 {i} 句的参考词义不属于当前目标词和词性。')
        row = {k:d[k] for k in ('baseline','prediction','abstain','tied','reason')}
        rows.append(dict(case, **row, id=i, score=d['results'][0]['score'],
                         overlap=d['results'][0]['overlap'], correct=d['prediction']==case['gold'],
                         baseline_correct=d['baseline']==case['gold']))
    return rows


def summarize(rows):
    n = len(rows)
    b = sum(r['baseline_correct'] for r in rows)
    c = sum(r['correct'] for r in rows)
    both = sum(r['baseline_correct'] and r['correct'] for r in rows)
    abstain = sum(r['abstain'] for r in rows)
    covered = n - abstain
    counts = dict(all=n, error=n-c, abstain=abstain, both=both, gain=c-both, loss=b-both,
                  neither=n-b-c+both, tied=sum(bool(r['tied']) for r in rows),
                  disagree=sum(r['baseline']!=r['prediction'] for r in rows))
    return dict(total=n, baseline_correct=b, correct=c, covered=covered,
                baseline_accuracy=b/n, accuracy=c/n, coverage=covered/n,
                conditional_accuracy=c/covered if covered else None,
                difference_pp=100*(c-b)/n, counts=counts)


def bootstrap(rows, seed, repeats):
    """Paired cluster bootstrap. Retain all sentences each time a target is drawn."""
    groups = {}
    for r in rows:
        group = groups.setdefault(r['target'], [0,0])
        group[0] += r['correct'] - r['baseline_correct']
        group[1] += 1
    values = [groups[k] for k in sorted(groups)]
    result = dict(unit='target', groups=len(values), seed=seed, repeats=repeats,
                  statistic='Lesk minus first-sense accuracy, percentage points',
                  method='paired cluster bootstrap, linear percentiles', interval95_pp=None)
    if len(values) < 2:
        return result
    rng = random.Random(seed)
    samples = []
    for _ in range(repeats):
        delta = total = 0
        for _ in values:
            change, n = rng.choice(values)
            delta += change
            total += n
        samples.append(100*delta/total)
    samples.sort()

    def quantile(p):
        x = (len(samples)-1)*p
        lo = int(x)
        return samples[lo] + (x-lo)*(samples[lo+1]-samples[lo])
    result['interval95_pp'] = [quantile(.025), quantile(.975)]
    return result


def compare(record, report):
    """Return differing field names only. Never copy old results into the computation."""
    def equal(a,b):
        if isinstance(a, float):
            return type(b) in (int,float) and math.isclose(a,b,rel_tol=1e-12,abs_tol=1e-12)
        if isinstance(a, dict):
            return isinstance(b, dict) and all(k in b and equal(v,b[k]) for k,v in a.items())
        return type(a) is type(b) and a==b

    def changed(new, old):
        if not isinstance(old, dict):
            raise ValueError('原记录的逐句结果或统计字段不完整。')
        return [k for k,v in new.items() if k not in old or not equal(v,old[k])]

    mismatches = []
    for new,old in zip(report['rows'],record['rows']):
        fields = changed(new,old)
        if fields:
            mismatches.append(dict(id=new['id'], fields=fields))
    return dict(rows=mismatches, stats=changed(report['stats'],record.get('stats')),
                environment=[k for k in ('version','wordnet','source_sha256','lexicon_sha256')
                             if (k != 'lexicon_sha256' or k in record) and report[k]!=record.get(k)])


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', nargs='?', type=Path, default=DEFAULT, help='样本数组或实验 JSON，默认 36 句')
    parser.add_argument('--out', type=Path, help='新建 UTF-8 实验 JSON，包含原句，不能覆盖已有文件')
    parser.add_argument('--seed', type=int, default=42)
    parser.add_argument('--repeats', type=int, default=2000)
    args = parser.parse_args(argv)
    if not 0 <= args.seed < 2**32 or not 100 <= args.repeats <= 50000:
        parser.error('seed 取 0 至 4294967295，repeats 取 100 至 50000。')
    try:
        cases, record = read_input(args.input)
        rows = evaluate(ContextEngine(extract(HTML)), cases)
        stats = summarize(rows)
        boot = bootstrap(rows, args.seed, args.repeats)
        canonical = json.dumps(cases, ensure_ascii=False, sort_keys=True, separators=(',',':')).encode()
        report = dict(format=FORMAT, version=VERSION, wordnet='3.0',
                      **source_ids(),
                      cases_sha256=hashlib.sha256(canonical).hexdigest(),
                      engine_sha256=hashlib.sha256((ROOT/'server/context.py').read_bytes()).hexdigest(),
                      cases=cases, rows=rows, stats=stats, bootstrap=boot)
        check = compare(record,report) if record is not None else None
        report['comparison'] = check
        if args.out:
            output = json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False)+'\n'
            with args.out.open('x', encoding='utf-8',newline='\n') as f:
                f.write(output)
    except FileExistsError:
        print('输出文件已存在，请换用新路径。',file=sys.stderr)
        return 1
    except (OSError, ValueError, RecursionError, EOFError, OverflowError) as e:
        print(str(e) if type(e) is ValueError else '复算失败，请检查 JSON、词库和文件路径。',file=sys.stderr)
        return 1
    print(f'LexiGraph {VERSION}  WordNet 3.0  样本 SHA-256 {report["cases_sha256"]}')
    print('首义 {baseline_correct}/{total}  Lesk {correct}/{total}  作答 {covered}/{total}  '
          '命中率差 {difference_pp:+.2f} 个百分点'.format(**stats))
    print('都命中 {both}  仅 Lesk {gain}  仅首义 {loss}  均未命中 {neither}  弃答 {abstain}'.format(**stats['counts']))
    ci = boot['interval95_pp']
    print('目标词 {groups} 组  seed={seed}  repeats={repeats}'.format(**boot),
          f'95% 描述区间 [{ci[0]:.2f}, {ci[1]:.2f}] 个百分点' if ci else '目标词不足两组，不报告区间。')
    if check:
        if check['environment']:
            print('环境差异',', '.join(check['environment']))
        for row in check['rows']:
            print('第',row['id'],'句差异',', '.join(row['fields']))
        if check['stats']:
            print('统计差异',', '.join(check['stats']))
        if any(check.values()):
            return 3
        print('原记录与复算结果一致。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
