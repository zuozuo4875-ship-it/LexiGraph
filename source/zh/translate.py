"""Optional one-off generation of an offline Mandarin draft from WordNet.

Run from the project root. Install ctranslate2 and sentencepiece separately.
The model directory is a local, converted OPUS-MT en-zh model, see README.
No network operations and no user text. Restartable by English source string.
"""
import argparse
import json
import re
import sys
import time
from pathlib import Path


def main():
    import ctranslate2 as ct
    import sentencepiece as sp
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from source.mathwn.cli import extract

    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('model', type=Path)
    p.add_argument('output', type=Path)
    p.add_argument('--device', choices=['cpu', 'cuda'], default='cuda')
    p.add_argument('--batch', type=int, default=192)
    p.add_argument('--beam', type=int, default=3)
    p.add_argument('--refine',type=Path,help='Generate alternatives for short or noisy initial translations.')
    p.add_argument('--context',action='store_true',help='Translate headword and gloss together for label selection.')
    args = p.parse_args()
    model = ct.Translator(str(args.model), device=args.device,
                          compute_type='float16' if args.device == 'cuda' else 'int8')
    src, tgt = (sp.SentencePieceProcessor(model_file=str(args.model / (key + '.spm')))
                for key in ('source', 'target'))
    data = extract(Path('LexiGraph-Research.html'))
    done = set()
    if args.output.exists():
        with args.output.open(encoding='utf-8') as cache:
            for line in cache:
                done.add(json.loads(line)[0])
    start = time.perf_counter()
    total = 0
    jobs = [
        ('gloss', (s[3] for s in data['s'])),
        ('example', (ex for s in data['s'] for ex in s[4])),
        ('label', (s[2][0] for i, s in enumerate(data['s']) if not data['z'][i])),
    ]
    if args.refine:
        initial = dict(map(json.loads,args.refine.read_text(encoding='utf-8').splitlines()))
        def retry(en):
            zh = initial[en]
            return (len(zh)<max(7,len(en)/4) or not re.search('[一-鿿]',zh) or
                    re.search(r'[\ue000-\uf8ff]|(.{1,4})\1\1|(^[a-zA-Z0-9]+[. ])|(\b[a-zA-Z]{7,}\b)|[㼯]',zh))
        jobs = [('refine',(x for _,texts in jobs[:2] for x in texts if retry(x)))]
    elif args.context:
        jobs = [('context',(r[2][0]+': '+r[3] for i,r in enumerate(data['s']) if not data['z'][i]))]
    for name, texts in jobs:
        inputs = sorted(set(texts) - done, key=lambda x: (len(x), x))
        with args.output.open('a', encoding='utf-8') as out:
            for offset in range(0, len(inputs), args.batch):
                chunk = inputs[offset:offset+args.batch]
                inputs_en = [q[0].upper()+q[1:].rstrip('.')+'.' for q in chunk] if args.refine else chunk
                tokens = [['>>cmn_Hans<<'] + src.encode(x, out_type=str) + ['</s>'] for x in inputs_en]
                limit = min(256, 2 * max(map(len, tokens)) + 12) if args.refine else min(256, max(24, 2 * max(map(len, tokens)) + 8))
                results = model.translate_batch(tokens, beam_size=args.beam,
                                                no_repeat_ngram_size=3, disable_unk=True,
                                                length_penalty=1.2 if args.refine else 1.0,
                                                max_decoding_length=limit)
                for text, result in zip(chunk, results, strict=True):
                    zh = tgt.decode(result.hypotheses[0])
                    out.write(json.dumps([text, zh], ensure_ascii=False) + '\n')
                    done.add(text)
                out.flush()
                total += len(chunk)
                if offset % (10 * args.batch) == 0 or offset + args.batch >= len(inputs):
                    print(name, offset+len(chunk), '/', len(inputs),
                          round(total / (time.perf_counter() - start), 1), 'texts/s', flush=True)


if __name__ == '__main__':
    main()
