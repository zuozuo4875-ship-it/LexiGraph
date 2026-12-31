"""External prediction example. No reference corpus or previous result is read."""
from collections import Counter
import json
import math
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from source.mathwn.cli import extract


def vector(text, excluded):
    return Counter(w for w in re.findall(r"[a-z]+", text.lower()) if w not in excluded)


def cosine(x, y):
    norm = math.sqrt(sum(v*v for v in x.values()) * sum(v*v for v in y.values()))
    return sum(x[w]*n for w,n in y.items())/norm if norm else 0.0


def predict(row, candidates):
    """Replace this function to test your own method. First in inventory wins ties."""
    words = row['text'].split()
    start = row['token_index']
    end = start + len(row['surface'].split())
    context = ' '.join(words[:start] + words[end:])
    excluded = set(row['target'].split())
    x = vector(context, excluded)
    scores = [(name,cosine(x, vector(gloss,excluded))) for name,gloss in candidates]
    return max(scores, key=lambda pair:pair[1])[0]


def main(source, destination):
    data = extract(ROOT / 'LexiGraph-Research.html')
    rows = []
    for line in source.read_text(encoding='utf-8-sig').splitlines():
        item = json.loads(line)
        features = {k:item[k] for k in ('target','pos','surface','token_index','text')}
        candidates = [(data['s'][i][0], data['s'][i][3]) for i in data['w'][features['target']]
                      if data['s'][i][1].replace('s', 'a') == features['pos']]
        choice = predict(features, candidates)
        rows.append(item['id'] + '\t' + (choice or '-') + '\n')
    with destination.open('x', encoding='utf8', newline='\n') as f:
        f.writelines(rows)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('python -B scripts/example_predictor.py inputs.jsonl predictions.tsv')
    main(Path(sys.argv[1]), Path(sys.argv[2]))
