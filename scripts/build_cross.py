"""Rebuild the compact benchmark from three pinned local files, without executing upstream code."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from source.wn.build import DIGEST, offsets_of
from source.mathwn.cli import extract

REVISION = '74ff055519b3c426330df9974a6603a0e638a3db'
SOURCES = {
    'ALLamended.data.xml': '7b91e0cccc6372b0482f63bf030321ed12688bc91a169d3ef81f73afcaad58b4',
    'ALLamended.gold.key.txt': 'c33cbc824dad5b5d5f0e2666ed308fe1a2ea05f5de7199d2f3c13f62f4a698ee',
    'wordnet.zip': DIGEST,
}
POS = {'NOUN':'n', 'VERB':'v', 'ADJ':'a', 'ADV':'r'}


def build(directory):
    for name, digest in SOURCES.items():
        if sha256((directory / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f'{name} 与固定来源不符。')
    data = extract(ROOT / 'LexiGraph-Research.html')
    with zipfile.ZipFile(directory / 'wordnet.zip') as z:
        offsets = offsets_of(z)
        senses = {}
        for line in z.read('wordnet/index.sense').decode().splitlines():
            key, offset, _, _ = line.split()
            pos = ' nvars'[int(key.split('%')[1][0])].replace('s', 'a')
            senses[key] = offsets[offset + '-' + pos]
    labels = {}
    for line in (directory / 'ALLamended.gold.key.txt').read_text('utf8').splitlines():
        uid, *keys = line.split()
        if uid in labels or not keys:
            raise ValueError(uid)
        labels[uid] = keys
    xml = ET.parse(directory / 'ALLamended.data.xml')
    for sentence in xml.iter('sentence'):
        # Keep the original word forms, including multiword instances.
        forms = [' '.join(t.text.split()) for t in sentence]
        tokens = 0
        for word, surface in zip(sentence, forms):
            start = tokens
            tokens += len(surface.split())
            if word.tag != 'instance':
                continue
            uid = word.attrib['id']
            target = word.attrib['lemma'].lower().replace('_', ' ')
            pos = POS[word.attrib['pos']]
            keys = labels.pop(uid)
            gold = []
            for key in keys:
                i = senses[key]
                synset, tag = data['s'][i][:2]
                if (i not in data['w'][target] or tag.replace('s', 'a') != pos
                        or key.split('%')[0].replace('_', ' ') != target):
                    raise ValueError(f'{uid} 的参考标注不属于候选集合。')
                if synset not in gold:
                    gold.append(synset)
            yield dict(id=uid, target=target, pos=pos, text=' '.join(forms),
                       surface=surface, token_index=start, gold=gold, sense_keys=keys)
    if labels:
        raise ValueError('存在无对应实例的标签。')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('directory', type=Path, help='目录中需包含两个 ALLamended 文件和 wordnet.zip')
    p.add_argument('--out', type=Path, help='写入新文件，省略则逐字节检查仓库副本')
    args = p.parse_args()
    rows = list(build(args.directory))
    raw = ''.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) + '\n' for r in rows).encode()
    print(Counter(r['id'].split('.')[0] for r in rows), len(rows), sha256(raw).hexdigest())
    if args.out:
        with args.out.open('xb') as out:
            out.write(raw)
    elif raw != (ROOT / 'examples/ALLamended.jsonl').read_bytes():
        raise SystemExit('与仓库中的评测数据不一致。')
    else:
        print('PASS byte-identical ALLamended projection')


if __name__ == '__main__':
    main()
