# Data and third-party notices · 第三方许可

[MIT](LICENSE) covers the original LexiGraph software and its original documentation. Third-party data, dictionaries, model resources, bundled packages and their respective notices remain under their own terms. The repository, downloadable archives, Pages application and Docker image combine resources with different terms. Keep the applicable notices with copies. The complete research bundle includes non-commercial material.

## 数据、衍生材料与分发

| 资源 | 来源与处理 | 适用条款 |
|---|---|---|
| Princeton WordNet 3.0 | Copyright 2006 by Princeton University. Extracted senses, glosses, examples, pointers and derived hierarchy weights. [Source](https://wordnet.princeton.edu/) | [WordNet license and disclaimer](source/wn/LICENSE.txt) |
| Chinese Open WordNet | Copyright 2013, 2014 Francis Bond and Shan Wang. Chinese labels from [OMW 1.4](https://omwn.org/omw1.html), regrouped and deduplicated with partial coverage. LexiGraph adds some labels. | [COW license and attribution](source/zh/LICENSE.txt) |
| Bilingual dictionary | [Chinese Open Wordnet 1.1](https://github.com/bond-lab/cow/releases/tag/v1.1) labels and definitions matched by sense. Selected translations and phonetic spellings from [ECDICT](https://github.com/skywind3000/ECDICT) (Copyright 2025 Linwei). [Build notes](docs/dictionary.md) | [COW 1.1 attribution and ECDICT MIT notice](source/zh/NOTICES.txt) |
| Chinese translation drafts | [Helsinki-NLP OPUS-MT English to Chinese](https://huggingface.co/Helsinki-NLP/opus-mt-en-zh) via [Sams200](https://huggingface.co/Sams200/opus-mt-en-zh). Draft translations were normalized, selected and edited. No weights included. | [Attribution](source/zh/NOTICES.txt) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| SimLex-999 | Felix Hill, Roi Reichart & Anna Korhonen (2015). [Paper](https://doi.org/10.1162/COLI_a_00237) · [Authors’ dataset page](https://fh295.github.io/simlex.html). Word pairs, normalized POS and similarity ratings used for evaluation. | Retain attribution and cite the authors. No additional redistribution or commercial license is granted here. Verify your intended use with the rights holders. See [source notes](source/r2/SOURCES.txt). |
| ALLamended | Marco Maru, Simone Conia, Michele Bevilacqua & Roberto Navigli (ACL 2022). [Paper](https://aclanthology.org/2022.acl-long.324/) · [Pinned data](https://github.com/SapienzaNLP/wsd-hard-benchmark/tree/74ff055519b3c426330df9974a6603a0e638a3db). Senseval-2/3 and SemEval-2013/2015 tokens joined by sentence, IDs and multiple labels retained, sense keys mapped to WordNet 3.0. | [CC BY-NC 4.0](examples/ALLamended-LICENSE.txt) · [license](https://creativecommons.org/licenses/by-nc/4.0/). Non-commercial use only. Retain credit, link, license and change notice, including in adapted excerpts and reports. |

ALLamended 原文与改编内容仅限非商业使用，包含原文的报告、无答案输入、网页数据包与容器内语料同样需要保留署名及变更说明。SimLex-999 的项目内材料保留作者要求的引用，未另行授予使用权。单文件图谱内嵌词库许可及数据来源。转发 ZIP 或容器时请一并保留相应文件。使用自有语料前请确认有权处理与共享，避免公开个人数据。

## Software and model resources

- [Waitress 3.0.2](https://github.com/Pylons/waitress) is bundled as an unmodified wheel. Keep [its ZPL license](vendor/WAITRESS-LICENSE.txt).
- The fixed MiniLM candidate scores were produced with [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache-2.0). No model weights, tokenizer packages or inference runtime are bundled. [Model revision and workflow](docs/transformer.md). Downloaded components keep their original licenses.
- On the static site, see [original code](https://zuozuo4875-ship-it.github.io/LexiGraph/licenses/MIT.txt), [English dictionary](https://zuozuo4875-ship-it.github.io/LexiGraph/licenses/WordNet.txt), [Chinese dictionary](https://zuozuo4875-ship-it.github.io/LexiGraph/licenses/OMW.txt) and [external examples](https://zuozuo4875-ship-it.github.io/LexiGraph/licenses/ALLamended.txt).
