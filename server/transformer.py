"""Label-free MiniLM inputs and verification of frozen candidate scores. No ML dependency."""
import hashlib
import json
import math
from pathlib import Path

SCORES = Path(__file__).resolve().parents[1] / 'examples/minilm.json'
FROZEN_SHA = '715e207cda3251ca81bd0d60f95165a91b2515f847a21b131f5513f660d0196a'
MODEL = 'sentence-transformers/all-MiniLM-L6-v2'
REVISION = '1110a243fdf4706b3f48f1d95db1a4f5529b4d41'
FILES = {'onnx/model.onnx': '6fd5d72fe4589f189f8ebc006442dbb529bb7ce38f8082112682524616046452',
         'tokenizer.json': 'be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037'}
SPEC = dict(model=MODEL, revision=REVISION, files=FILES, dimensions=384, max_tokens=256,
            protocol='lemma-sentence-vs-lemma-definition-examples-v1',
            pooling='attention-mask mean, L2', similarity='cosine', precision='float32')


def encode(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False,
                      separators=(',', ':'), allow_nan=False).encode()


def digest(value):
    return hashlib.sha256(encode(value)).hexdigest()


def inputs(engine, target, pos, text):
    """The only linguistic inputs. Never condition on a sense key, a label or a corpus."""
    prefix = target.replace('_', ' ') + ': '
    candidates = {}
    for i in engine.w.get(target, ()):
        key, tag, _, gloss, examples = engine.s[i][:5]
        if tag.replace('s', 'a') == pos:
            candidates[key] = prefix + '. '.join([gloss, *examples])
    if not candidates:
        raise ValueError('无同词性候选 ' + target)
    return prefix + text, list(candidates.items())


def prepare(engine, data):
    return {r['id']: inputs(engine, r['target'], r['pos'], r['text'])
            for cases in data.values() for r in cases}


def rank(candidates, scores):
    if not isinstance(scores, list) or len(candidates) != len(scores) or not scores or any(
            type(x) not in (int, float) or not -1.00001 <= x <= 1.00001 or not math.isfinite(x)
            for x in scores):
        raise ValueError('MiniLM 的候选数或余弦得分无效。')
    order = sorted(range(len(scores)), key=lambda i: -scores[i])
    first = order[0]
    second = order[1] if len(order) > 1 else None
    gap = scores[first] - scores[second] if second is not None else None
    return dict(prediction=candidates[first][0], score=scores[first], tied=gap == 0, overlap=[],
                runner_up=candidates[second][0] if second is not None else None,
                margin=round(gap, 7) if second is not None else None)


def load_scores(engine, data, path=SCORES):
    """Reconstruct decisions from every cosine, checking prompt text and sense order."""
    if path.stat().st_size > 4 * 1024 * 1024:
        raise ValueError('MiniLM 得分文件超过 4 MiB。')
    raw = path.read_bytes()
    if path == SCORES and hashlib.sha256(raw).hexdigest() != FROZEN_SHA:
        raise ValueError('内置 MiniLM 固定得分文件已改变，请核对版本。')
    saved = json.loads(raw)
    if not isinstance(saved, dict) or not isinstance(saved.get('scores'), dict) or not isinstance(saved.get('runtime'), dict):
        raise ValueError('无效的 MiniLM 得分文件。')
    prompts = prepare(engine, data)
    if saved.get('spec') != SPEC or saved.get('inputs_sha256') != digest(prompts):
        raise ValueError('MiniLM 输入、候选顺序或模型版本不匹配。请重建完整得分文件。')
    scores = saved['scores']
    if set(scores) != set(prompts) or saved.get('scores_sha256') != digest(scores):
        raise ValueError('MiniLM 得分缺失或文件校验失败。')
    answers = {uid: rank(pair[1], scores[uid]) for uid, pair in prompts.items()}
    meta = dict(**SPEC, inputs_sha256=saved['inputs_sha256'], predictions_sha256=digest(answers),
                scores_sha256=saved['scores_sha256'], file_sha256=hashlib.sha256(raw).hexdigest(),
                runtime=saved['runtime'], instances=len(answers))
    return meta, answers
