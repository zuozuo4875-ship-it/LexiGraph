#!/usr/bin/env python3
"""Re-evaluate all five scores on the same SimLex-999 sample in each of four runs.

Place this file next to cli.py. From a terminal:
  python paired.py --html LexiGraph-Research.html --out paired.json --csv long.csv

Python 3.9+, standard library only. No network calls or web runtime.
"""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import cli

METHODS = ('path','wup','lch','res','lin')
RUNS = [('first','intrinsic'),('first','tagged'),('max','intrinsic'),('max','tagged')]


def usable(row):
    return not row['reason'] and all(
        row.get(k) is not None and math.isfinite(row[k]) for k in ('score',*METHODS))


def evaluate(data):
    source = data['extra']['gold']
    if len(source) != 999:
        raise ValueError('Expected the 999 embedded SimLex pairs.')
    runs = {}
    # The row index is the identity. Even repeated pairs stay separate.
    for policy,mode in RUNS:
        engine = cli.Scorer(data,mode,policy)
        runs[policy+'_'+mode] = [engine.evaluate(*entry) for entry in source]
        engine.ascend.cache_clear()
    common = [all(usable(row) for row in group) for group in zip(*runs.values())]
    digest = hashlib.sha256(json.dumps(source, ensure_ascii=False, separators=(',',':')).encode()).hexdigest()
    result = {
        'dataset':'SimLex-999', 'sourceRowsSHA256':digest,
        'sample':'Intersection by original row number. Finite human rating and all five measures required in all four runs.',
        'selection':'first = first listed sense for supplied POS. max = one pair maximizing Lin, keeping first on ties.',
        'statistics':'Spearman uses average ranks recomputed within each common subset. Pearson uses raw scores. LCH is unnormalized.',
        'groups':{}
    }
    for group in ('all','n','v'):
        idx = [i for i,entry in enumerate(source) if group=='all' or entry[2]==group]
        selected = [i for i in idx if common[i]]
        rating = [source[i][3] for i in selected]
        human_rank = cli.ranks(rating)
        stats = {}
        for key,table in runs.items():
            scores = {}
            for m in METHODS:
                y = [table[i][m] for i in selected]
                scores[m] = {'spearman':cli.corr(human_rank,cli.ranks(y)),
                             'pearson':cli.corr(rating,y)}
            stats[key] = {'validBeforeIntersection':sum(usable(table[i]) for i in idx),
                          'metrics':scores}
        result['groups'][group] = {'total':len(idx), 'common':len(selected),
                                   'excluded':len(idx)-len(selected), 'runs':stats}
    return result, runs, common


def long_csv(path,runs,common):
    cols = ['row_id','common','word1','word2','pos','score','policy','ic',
            'synset1','synset2',*METHODS,'reason']
    with path.open('w',encoding='utf-8-sig',newline='') as fp:
        writer = csv.DictWriter(fp,fieldnames=cols)
        writer.writeheader()
        for i,flag in enumerate(common):
            for table in runs.values():
                entry = {field:table[i].get(field) for field in cols}
                for k,v in entry.items():
                    if isinstance(v,str) and v.lstrip().startswith(('=','+','-','@')):
                        entry[k] = "'"+v
                entry.update(row_id=i+1,common=int(flag))
                writer.writerow(entry)


def main():
    arg = argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
    arg.add_argument('--html',type=Path,help='Offline HTML. Defaults to searching for LexiGraph*.html next to the script.')
    arg.add_argument('--out',type=Path,help='Save the aggregate report as a JSON file. Default: print JSON.')
    arg.add_argument('--csv',type=Path,help='Optionally save all 999 x 4 rows as a UTF-8 CSV with a common-sample indicator.')
    args = arg.parse_args()
    try:
        for path,suffix in [(args.out,'.json'),(args.csv,'.csv')]:
            if path is not None and (path.suffix.lower() != suffix or (args.html and path.resolve()==args.html.resolve())):
                raise ValueError('Choose a separate output file ending in '+suffix)
        report,runs,common = evaluate(cli.open_data(args.html))
        text = json.dumps(report,indent=2,ensure_ascii=False,allow_nan=False)
        if args.csv:
            long_csv(args.csv,runs,common)
        if args.out:
            args.out.write_text(text+'\n',encoding='utf-8')
            for key,g in report['groups'].items():
                print(key,'common',g['common'],'of',g['total'])
        else:
            print(text)
    except (OSError,EOFError,ValueError,KeyError,TypeError,csv.Error) as exc:
        arg.error(str(exc))


if __name__ == '__main__':
    main()
