# LexiGraph 3.6.0

A WordNet workbench for investigating word sense disambiguation, inspecting semantic graphs and reproducing NLP experiments.

[Open the workbench](https://zuozuo4875-ship-it.github.io/LexiGraph/) · [中文](README.md) · [Current source ZIP](https://github.com/zuozuo4875-ship-it/LexiGraph/archive/refs/heads/main.zip) · [Past releases](https://github.com/zuozuo4875-ship-it/LexiGraph/releases) · [Gitee](https://gitee.com/minizuo/lexigraph)

## Try a counterexample

1. Open [two senses of bank](https://zuozuo4875-ship-it.github.io/LexiGraph/#wsd/0). Pin the sentence with **固定原句并改写**, then select **bank · 银行**. Compare the same candidate across sentences. Each difference is the new score minus the old one. Scores reflect weighted lexical evidence, not confidence.
2. Open [model disagreements for child](https://zuozuo4875-ship-it.github.io/LexiGraph/#cross/word?target=child&pos=n&b=transformer&filter=disagree). Check the context and all acceptable labels. Follow a synset into [Atlas](https://zuozuo4875-ship-it.github.io/LexiGraph/atlas.html?sense=child.n.01). Rewriting a sentence runs extended Lesk, even if you came from a MiniLM example.
3. Save a comparison locally or share a public instance. Generated links include public settings and optionally the instance ID. The recipient reads the current public report. Keep the original JSON for versioned replay.

![Comparing two senses of bank](docs/compare.png)

Open the [forest graph](https://zuozuo4875-ship-it.github.io/LexiGraph/atlas.html?sense=forest.n.01) to follow relationships from forest to tree to oak. Search for [bank](https://zuozuo4875-ship-it.github.io/LexiGraph/atlas.html?sense=bank.n.01) or 银行 to explore individual senses, example translations and related words. All 117,659 WordNet senses have Chinese labels and definitions. Most definitions are machine translated. Check the English gloss and identifier before citing a sense. The [bilingual dictionary](docs/dictionary.md) is independent of model scoring.

![Bilingual graph and dictionary entry](docs/selection.png)

The interface is in Chinese. The system disambiguates English text with WordNet 3.0. No cloud credentials are needed. The two original homepage examples and fixed cross-corpus results are computed at build time. In the public web app, new sentences are processed in your browser. In self-hosted mode they go to your chosen server.

## Run locally

Use Python 3.10+ with the bundled Waitress wheel, or Docker Compose v2.

```bash
git clone --branch main https://github.com/zuozuo4875-ship-it/LexiGraph.git
cd LexiGraph
python run.py --open
```

For Docker, use `docker compose up --build`, open [localhost](http://127.0.0.1:8765/) and stop with `docker compose down`. The separate command `python -B scripts/verify_docker.py` builds and restarts an isolated test container, compares both reports and cleans up. Opening `LexiGraph-Research.html` directly provides the offline graph and similarity tools.

## Reproduce or extend

```bash
python -B scripts/cross.py --out report.json
python -B scripts/cross.py --verify report.json
python -B scripts/cross.py --compare report.json
python -B scripts/cross.py --blind inputs.jsonl
python -B scripts/example_predictor.py inputs.jsonl predictions.tsv
python -B scripts/cross.py --predictions predictions.tsv --out external.json
```

Strict verification checks the whole report except the free-form hypothesis. Comparison mode permits release and Atlas file changes only if the dictionary digest and every research field agree. Reuse the original options. Each output needs a fresh filename.

The four external sets contain 4,917 annotated instances. In this frozen gloss retrieval setup MiniLM gets 2,282 correct versus 2,995 for the first-sense baseline. These are descriptive pooled counts. For inference inspect each dataset, paired effects and the 24 Holm-adjusted tests. The 36 internal cases are separate. [Protocol](docs/cross.md) · [Rerun MiniLM](docs/transformer.md)

For [your own samples](https://zuozuo4875-ship-it.github.io/LexiGraph/#study/custom), paste UTF-8 CSV or a table with columns `target,pos,text,gold`. For example, `bank,n,The river overflowed its bank.,bank.n.01`. Verify the reference sense independently. The editor compares two methods. The CLI can evaluate the six baselines with `--extra` and optionally MiniLM with locally produced `--extra-scores`. Keep sensitive drafts and exports private.

## Attribution

Maintained by [zuozuo4875-ship-it](https://github.com/zuozuo4875-ship-it). [Cite](CITATION.cff) · [Contribute](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

Original code is [MIT](LICENSE). Dictionaries, data and dependencies retain [their own terms](THIRD_PARTY_NOTICES.md). ALLamended and redistributed text are **non-commercial only** under [CC BY-NC 4.0](examples/ALLamended-LICENSE.txt). Cite the datasets separately.
