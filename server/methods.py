"""Compare five WSD rules on the same candidate inventory, without labels."""
from collections import Counter
import math

METHODS = ('first', 'gloss', 'local', 'extended', 'fallback')


def _answer(prediction=None, score=None, tied=False, overlap=()):
    return dict(prediction=prediction, score=score, tied=tied, overlap=list(overlap))


def _winner(rows):
    """Rows are in WordNet index order, even if extended Lesk ranked them differently."""
    best = max(score for _, score, _ in rows)
    if best == 0:
        return _answer(score=0.0)
    top = [row for row in rows if abs(row[1] - best) <= 1e-12]
    name, score, overlap = top[0]
    return _answer(name, score, len(top) > 1, overlap)


def _gloss(engine, candidates, tokens):
    rows = []
    for item in candidates:
        # Retokenize the definition. A term also present in the lemma list
        # would be labelled 'lemma' in the weighted engine's evidence.
        terms = set(engine._terms(item['gloss']))
        overlap = [t for t in tokens if t in terms]
        rows.append((item['synset'], len(overlap), overlap))
    return _winner(rows)


def _local(candidates, tokens):
    # All own-source weights exceed both neighbor weights. Removing neighbor
    # evidence therefore recovers exactly the strongest own match per term.
    profiles = [{e['term']: e['weight'] for e in item['evidence']
                 if e['source'] in ('lemma', 'gloss', 'example')}
                for item in candidates]
    df = Counter(t for profile in profiles for t in profile)
    idf = {t: 1 + math.log((1 + len(candidates)) / (1 + n)) for t, n in df.items()}
    rows = []
    for item, profile in zip(candidates, profiles):
        contributions = {t: profile[t] * idf[t] for t in tokens if t in profile}
        overlap = sorted(contributions, key=contributions.get, reverse=True)
        rows.append((item['synset'], math.fsum(contributions.values()), overlap))
    return _winner(rows)


def predict_methods(engine, target, text, pos):
    """Return predictions and winning evidence. Unscored choices have score None."""
    result = engine.predict(target, text, pos)
    if not result['results']:
        return {key: _answer() for key in METHODS}
    best = result['results'][0]
    first = _answer(result['baseline'])
    extended = _answer(result['prediction'], best['score'], bool(result['tied']), best['overlap'])
    fallback = first if result['abstain'] else extended
    candidates = sorted(result['results'], key=lambda item: item['index'])
    return dict(first=first, gloss=_gloss(engine, candidates, result['tokens']),
                local=_local(candidates, result['tokens']), extended=extended,
                fallback=_answer(**fallback))
