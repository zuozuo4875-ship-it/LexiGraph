"""Run frozen Transformer inference locally. No task labels enter either encoder."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server.context import ContextEngine
from server.cross import load_data, single_gold
from server.service import HTML
from server.transformer import FILES, MODEL, REVISION, SCORES, SPEC, digest, encode, prepare, rank
from source.mathwn.cli import extract


def model_files(folder, download=False):
    for name, expected in FILES.items():
        path = folder / Path(name).name
        if not path.exists() and download:
            folder.mkdir(exist_ok=True, parents=True)
            url = f'https://huggingface.co/{MODEL}/resolve/{REVISION}/{name}'
            print('Downloading', name, flush=True)
            with urlopen(url, timeout=180) as stream:
                raw = stream.read(100_000_000)
            if hashlib.sha256(raw).hexdigest() != expected:
                raise ValueError('下载文件校验失败 ' + name)
            with path.open('xb') as f:
                f.write(raw)
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            raise ValueError('缺少固定版本或 SHA-256 不符 ' + str(path))


def run(prompts, folder, threads):
    import numpy as np
    import onnxruntime as ort
    import tokenizers

    tokenizer = tokenizers.Tokenizer.from_file(str(folder / 'tokenizer.json'))
    tokenizer.enable_truncation(max_length=SPEC['max_tokens'])
    tokenizer.no_padding()
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = threads
    opts.inter_op_num_threads = 1
    session = ort.InferenceSession(str(folder / 'model.onnx'), sess_options=opts,
                                   providers=['CPUExecutionProvider'])
    texts = sorted({text for context, candidates in prompts.values()
                    for text in [context, *(t for _, t in candidates)]})
    sequences = tokenizer.encode_batch(texts)
    by_length = sorted(range(len(texts)), key=lambda i: len(sequences[i].ids))
    vectors = np.empty((len(texts), SPEC['dimensions']), dtype=np.float32)
    print('MiniLM', len(prompts), 'instances,', len(texts), 'unique inputs', flush=True)
    for start in range(0, len(by_length), 32):
        batch = by_length[start:start+32]
        ids = np.zeros((len(batch), len(sequences[batch[-1]].ids)), dtype=np.int64)
        mask = np.zeros_like(ids)
        for i, index in enumerate(batch):
            tokens = sequences[index].ids
            ids[i, :len(tokens)] = tokens
            mask[i, :len(tokens)] = 1
        hidden, = session.run(['last_hidden_state'], dict(input_ids=ids, attention_mask=mask,
                                                         token_type_ids=np.zeros_like(ids)))
        pooled = (hidden * mask[:, :, None].astype(np.float32)).sum(axis=1)
        pooled /= mask.sum(axis=1, keepdims=True).astype(np.float32)
        vectors[batch] = pooled / np.linalg.norm(pooled, axis=1, keepdims=True)
        if start % 2048 == 0:
            print('Encoded', start+len(batch), '/', len(by_length), flush=True)
    index = {s: v for s, v in zip(texts, vectors)}
    scores = {uid: [round(float(np.dot(index[context], index[gloss])), 7) for _, gloss in candidates]
              for uid, (context, candidates) in prompts.items()}
    runtime = dict(onnxruntime=ort.__version__, tokenizers=tokenizers.__version__,
                   numpy=np.__version__, provider=session.get_providers()[0], batch_size=32)
    return dict(spec=SPEC, inputs_sha256=digest(prompts), scores_sha256=digest(scores),
                runtime=runtime, scores=scores)


def compare(prompts, actual, path):
    reference = json.loads(path.read_bytes())
    if reference['inputs_sha256'] != actual['inputs_sha256'] or reference['spec'] != SPEC:
        raise ValueError('模型或输入不一致')
    saved = reference['scores']
    if set(saved) != set(prompts) or digest(saved) != reference['scores_sha256']:
        raise ValueError('逐例记录不完整')
    max_diff = 0
    for uid, (_, candidates) in prompts.items():
        a, b = saved[uid], actual['scores'][uid]
        if rank(candidates, a)['prediction'] != rank(candidates, b)['prediction']:
            raise ValueError('预测发生变化 ' + uid)
        max_diff = max(max_diff, max(abs(x-y) for x, y in zip(a, b)))
    print('All predictions matched:', len(prompts), 'max cosine difference:', max_diff)
    if max_diff > 1e-5:
        raise ValueError('候选得分偏差超过 1e-5')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model-dir', type=Path, default=ROOT / 'artifacts/minilm')
    parser.add_argument('--download', action='store_true', help='仅下载缺少的官方文件，并核对散列')
    parser.add_argument('--threads', type=int, default=4)
    parser.add_argument('--extra', type=Path, help='仅编码自有语料，供 cross.py --extra-scores 使用')
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--out', type=Path, help='写入一个新得分文件')
    action.add_argument('--verify', type=Path, help='重新执行模型，与指定得分文件比较')
    args = parser.parse_args()
    if args.threads < 1 or args.threads > 64 or (args.extra and not (args.out or args.verify)):
        parser.error('线程数为 1 至 64，自有语料需指定 --out 或 --verify。')
    model_files(args.model_dir, args.download)
    if args.extra:
        from scripts.replicate import read_input
        data = {'custom': single_gold(read_input(args.extra)[0], 'custom')}
    else:
        data = load_data()
    prompts = prepare(ContextEngine(extract(HTML)), data)
    result = run(prompts, args.model_dir, args.threads)
    print(result['runtime'], result['scores_sha256'])
    if args.out:
        with args.out.open('xb') as f:
            f.write(encode(result) + b'\n')
    else:
        compare(prompts, result, args.verify or SCORES)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, ImportError, KeyError) as exc:
        sys.exit(str(exc))
