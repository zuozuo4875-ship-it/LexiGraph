#!/usr/bin/env python3
"""Build the offline lexical index using only the Python 3 standard library.

Run python build.py next to wordnet.zip from NLTK. If missing, the exact
archive is downloaded once and checked against its SHA-256.
Output schema
  s[id] = [synset.name, pos, lemmas, definition, examples, edges]
  edge = [raw symbol, target id, zero-based source and target lemma indices]
         Source and target indices of -1 denote a synset-level edge.
  w[lowercase phrase] = synset ids in POS (n,v,a,r) and WordNet sense order
  ex[irregular form] = lowercase base forms
  offsets.json maps WordNet 3.0 offset-POS (including 'a' for 's') to id.
"""
from collections import Counter
from pathlib import Path
import gzip, hashlib, json, re, urllib.request, zipfile

ROOT = Path(__file__).resolve().parent
URL = 'https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip'
DIGEST = 'cbda5ea6eef7f36a97a43d4a75f85e07fccbb4f23657d27b4ccbc93e2646ab59'
FILES = dict(zip('nvar', ('noun', 'verb', 'adj', 'adv')))
MARKER = re.compile(r'\((?:p|a|ip)\)$')


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8')


def obtain():
    file = ROOT / 'wordnet.zip'
    data = file.read_bytes() if file.exists() else urllib.request.urlopen(URL, timeout=90).read()
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError('Please use the original NLTK WordNet 3.0 zip specified in build.py')
    if not file.exists():
        file.write_bytes(data)
    return zipfile.ZipFile(file)


def records(z, name):
    with z.open('wordnet/' + name) as stream:
        for raw in stream:
            if raw.startswith(b' ') or not raw.strip():
                continue
            yield raw.decode('utf-8').strip()


def gloss(text):
    # WordNet uses a semicolon followed by a double quote to begin an
    # example. Other semicolons may separate definitions or occur in quotes.
    pieces = re.split(r';\s*(?=")', text.strip())
    examples = [p.strip().strip('"').strip() for p in pieces[1:]]
    return pieces[0].strip(), [e for e in examples if e]


def offsets_of(z):
    result = {}
    for pos, name in FILES.items():
        for row in records(z, 'data.' + name):
            k = row[:8] + '-' + pos
            assert k not in result
            result[k] = len(result)
    return result


def load(z):
    offsets = offsets_of(z)
    synsets, words, exceptions = [], {}, {}
    for pos, name in FILES.items():
        for r in records(z, name + '.exc'):
            terms = r.lower().split()
            form, *lemmas = (x.replace('_', ' ') for x in terms)
            forms = exceptions.setdefault(form, [])
            for lemma in lemmas:
                if lemma not in forms:
                    forms.append(lemma)
        index = {}
        for r in records(z, 'index.' + name):
            fields = r.split()
            assert fields[1] == pos
            key, count = fields[0], int(fields[2])
            ids = [offsets[o + '-' + pos] for o in fields[-count:]]
            index[key] = ids
            words.setdefault(key.replace('_', ' '), []).extend(ids)

        for row in records(z, 'data.' + name):
            raw, meaning = row.split('|', 1)
            f = raw.split()
            uid = len(synsets)
            assert offsets[f[0] + '-' + pos] == uid
            tag = f[2]
            assert tag == pos or (tag == 's' and pos == 'a')
            end = 4 + 2 * int(f[3], 16)
            labels = [MARKER.sub('', w) for w in f[4:end:2]]
            first = labels[0].lower()
            sense = index[first].index(uid) + 1
            canonical = f'{first}.{tag}.{sense:02}'
            labels = [w.replace('_', ' ') for w in labels]
            links = []
            for j in range(int(f[end])):
                k = end + 1 + j * 4
                symbol, offset, target_pos, lexical = f[k:k+4]
                target = offsets[offset + '-' + target_pos]
                i = int(lexical[:2], 16) - 1
                t = int(lexical[2:], 16) - 1
                links.append([symbol, target, i, t])
            definition, examples = gloss(meaning)
            synsets.append([canonical, tag, labels, definition, examples, links])
    return offsets, {'s': synsets, 'w': words, 'ex': exceptions}


def verify(data):
    s, w = data['s'], data['w']
    assert len(s) == len({r[0] for r in s}) == 117659
    types, labels = Counter(), set()
    for uid, (key, pos, names, definition, examples, edges) in enumerate(s):
        assert names and definition, key
        for name in names:
            labels.add(name.lower())
            assert uid in w[name.lower()], (name, key)
        for rel, idx, i, j in edges:
            assert 0 <= idx < len(s)
            assert (i == j == -1) or (0 <= i < len(names) and 0 <= j < len(s[idx][2])), (key, rel, idx, i, j)
            types[rel] += 1
    assert set(w) == labels
    assert all(len(v) == len(set(v)) for v in w.values())
    def edge(src, rel, tgt):
        a, b = w[src][0], w[tgt][0]
        assert any(e[0] == rel and e[1] == b for e in s[a][5]), (src, rel, tgt)
    assert s[w['dog'][0]][0] == 'dog.n.01'
    assert s[w['domestic dog'][0]][0] == 'dog.n.01'
    assert s[w['entity'][0]][0] == 'entity.n.01'
    assert 'mouse' in data['ex']['mice']
    edge('dog','~','puppy')
    print('Synsets by POS', dict(Counter(r[1] for r in s)))
    print('Search terms:', len(w), 'Exceptions:', len(data['ex']))
    print('Pointer counts:', dict(sorted(types.items())), 'Total:', sum(types.values()))


def main():
    with obtain() as z:
        offsets, data = load(z)
        notice = z.read('wordnet/LICENSE') + b'\n\n' + z.read('wordnet/citation.bib')
    verify(data)
    notice += ('\nSource: Princeton WordNet 3.0 (NLTK Data)\n' + URL
               + '\nSHA-256: ' + DIGEST + '\n'
               'Adaptation: indexed lexical and semantic links and glosses for offline use.\n').encode('utf-8')
    (ROOT / 'LICENSE.txt').write_bytes(notice)
    (ROOT / 'offsets.json').write_bytes(encode(offsets))
    with open(ROOT / 'data.json.gz', 'wb') as out:
        with gzip.GzipFile(filename='', mode='wb', fileobj=out, mtime=0, compresslevel=7) as compressed:
            compressed.write(encode(data))


if __name__ == '__main__':
    main()
