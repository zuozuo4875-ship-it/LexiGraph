#!/usr/bin/env python3
"""Offline graph export from LexiGraph Research. Python 3.9+, standard library.
See EXPORT.md for field names and matching rules. No JavaScript is executed.
"""
import argparse
import base64
import csv
import gzip
import json
from pathlib import Path
import re
from xml.sax.saxutils import escape

NODE = [('id', 'int'), ('synset', 'string'), ('pos', 'string'), ('label', 'string')]
PTR = [('symbol', 'string'), ('source_lemma_index', 'int'), ('target_lemma_index', 'int'),
       ('source_lemma', 'string'), ('target_lemma', 'string')]


def load(path):
    html = path.read_bytes()
    def island(name):
        found = re.search(rb"""<script\b[^>]*?\bid\s*=\s*["']""" + name +
                          rb"""["'][^>]*>(.*?)</script>""", html, re.I | re.S)
        if not found:
            raise ValueError(f'missing {name.decode()} in HTML')
        return found[1]
    notices = island(b'notices').decode('utf-8')
    if 'WordNet Release 3.0' not in notices:
        raise ValueError('WordNet copyright notice missing')
    license_text = notices[notices.index('WordNet Release 3.0'):].split('Chinese Open WordNet (COW)')[0].rstrip()
    packed = base64.b64decode(b''.join(island(b'payload').split()), validate=True)
    rows = json.loads(gzip.decompress(packed))['s']
    return rows, license_text + '\nExport: LexiGraph Research graph projection.\n'


def nodes(rows):
    for i, r in enumerate(rows):
        yield (i, r[0], r[1], r[2][0])


def edges(rows, view):
    if view == 'raw':
        for i,r in enumerate(rows):
            for sym,j,left,right in r[5]:
                yield (i,j,sym,left,right,r[2][left] if left>=0 else '',
                       rows[j][2][right] if right>=0 else '')
    else:
        # Sort in numeric order so the same graph has the same export order.
        pairs = {(min(i,e[1]),max(i,e[1])) for i,r in enumerate(rows) for e in r[5]
                 if i!=e[1] and (view=='all' or e[0] in ('@','@i'))}
        yield from sorted(pairs)


def write_csv(path, nodepath, rows, view, license_text):
    with nodepath.open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow([k for k,_ in NODE])
        w.writerows(nodes(rows))
    with path.open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow(['edge_id','source','target','source_synset','target_synset',
                    'source_pos','target_pos'] + ([k for k,_ in PTR] if view=='raw' else []))
        n=0
        for i,j,*data in edges(rows,view):
            w.writerow([n,i,j,rows[i][0],rows[j][0],rows[i][1],rows[j][1],*data])
            n+=1
    path.with_suffix('.LICENSE.txt').write_text(license_text,encoding='utf-8')
    return n


def write_graphml(path, rows, view, license_text):
    def fields(scope,spec):
        return ''.join(f'<key id="{scope[0]}{k}" for="{scope}" attr.name="{name}" attr.type="{typ}"/>\n'
                       for k,(name,typ) in enumerate(spec))
    def attrs(prefix,values):
        return ''.join(f'<data key="{prefix}{k}">{escape(str(v))}</data>' for k,v in enumerate(values))
    with path.open('w',encoding='utf-8',newline='\n') as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n')
        f.write('<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n')
        f.write(fields('graph',[('license','string'),('view','string')]))
        f.write(fields('node',NODE))
        if view=='raw':
            f.write(fields('edge',PTR))
        direction='directed' if view=='raw' else 'undirected'
        f.write(f'<graph id="{view}" edgedefault="{direction}">\n')
        f.write(attrs('g',[license_text,view])+'\n')
        for record in nodes(rows):
            f.write(f'<node id="{record[0]}">'+attrs('n',record)+'</node>\n')
        n=0
        for i,j,*data in edges(rows,view):
            tag=f'<edge id="e{n}" source="{i}" target="{j}"'
            f.write(tag+('>'+attrs('e',data)+'</edge>\n' if data else '/>\n'))
            n+=1
        f.write('</graph>\n</graphml>\n')
    return n


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--html', type=Path, required=True, help='LexiGraph-Research.html')
    p.add_argument('--view',choices=['all','tax','raw'],default='all')
    p.add_argument('--out',type=Path,required=True,help='output .graphml or .csv')
    p.add_argument('--force',action='store_true',help='replace existing output files')
    args=p.parse_args()
    out=args.out
    is_csv=out.suffix.lower()=='.csv'
    nodepath=out.with_suffix('.nodes.csv')
    paths=[out]
    if is_csv:
        paths += [nodepath,out.with_suffix('.LICENSE.txt')]
    elif out.suffix.lower()!='.graphml':
        p.error('choose a .graphml or .csv output path')
    for path in paths:
        if path.resolve()==args.html.resolve():
            p.error('input and output must differ')
        if path.exists() and not args.force:
            p.error(f'{path} exists; select another name or use --force')
    try:
        rows,license_text=load(args.html)
        out.parent.mkdir(parents=True,exist_ok=True)
        if is_csv:
            count=write_csv(out,nodepath,rows,args.view,license_text)
        else:
            count=write_graphml(out,rows,args.view,license_text)
    except (OSError, ValueError, KeyError, IndexError, EOFError) as err:
        p.error(str(err))
    print(f'{args.view}: {len(rows)} nodes, {count} edges')
    for path in paths:
        print(path)


if __name__=='__main__':
    main()
