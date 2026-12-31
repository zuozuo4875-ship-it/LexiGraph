"""Build optional Chinese labels for WordNet 3.0 from Chinese Open WordNet.
Run with Python 3.9+; download the corpus once or supply omw-1.4.zip.
See LICENSE.txt for the source, authors, license and required notice.
"""
import hashlib
import json
from pathlib import Path
import re
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent
ARCHIVE = ROOT / 'omw-1.4.zip'
URL = 'https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/omw-1.4.zip'
SHA256 = '3b941e664852f3297b6040236626065796a2aaf7d7f9eec8779a3beaa1096c2d'
# Prefer a familiar, concise original Chinese lemma for common demonstration terms.
# This map reorders available labels only and never supplies new translations.
FIRST = {
    "00015388-n": "动物", "02958343-n": "汽车", "08420278-n": "银行",
    "09213565-n": "河边", "01503061-n": "鸟", "08524735-n": "城市",
    "14145501-n": "感冒", "03082979-n": "计算机", "13983515-n": "黑暗",
    "02084071-n": "狗", "00021265-n": "食物", "13987423-n": "幸福",
    "03544360-n": "房屋", "02129165-n": "狮子", "02330245-n": "老鼠",
    "00002684-n": "物体", "13279262-n": "报酬", "02113335-n": "贵宾狗",
    "09411430-n": "河流", "02157557-n": "尾巴", "13104059-n": "树",
    "04574999-n": "轮子", "09466280-n": "宇宙", "00001740-v": "呼吸",
    "02001858-v": "追踪", "01835496-v": "移动", "02251743-v": "支付",
    "01072949-v": "玩", "02129289-v": "看见", "00915830-v": "耳语",
    "02440617-a": "较高的", "01247240-a": "热的", "01186408-a": "轻的",
    "00381097-a": "红色的", "02551380-a": "干燥的", "01251128-a": "寒冷的",
    "03518445-n": "高脚椅", "13985818-n": "情绪状态", "02685365-n": "安全气囊",
    "02930766-n": "出租车", "03100240-n": "敞篷车", "03141065-n": "警车",
    "02548066-a": "泥泞的", "02549032-a": "湿透的", "02549691-a": "闷热的",
    "02549393-a": "潮湿的", "02550517-a": "充满蒸汽的", "02075049-v": "逃跑",
    "07676602-n": "法兰克福香肠", "13384557-n": "钱",
}

def build():
    if not ARCHIVE.is_file():
        urllib.request.urlretrieve(URL, ARCHIVE)
    if hashlib.sha256(ARCHIVE.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Archive checksum changed. Inspect source and permission before updating.")
    with zipfile.ZipFile(ARCHIVE) as f:
        raw = f.read("omw-1.4/cow/wn-data-cmn.tab").decode("utf-8")
        license_text = f.read("omw-1.4/cow/LICENSE").decode("utf-8")
        bib = f.read("omw-1.4/cow/citation.bib").decode("utf-8")
    data = {}
    for row in raw.splitlines():
        if not row or row.startswith('#'):
            continue
        key, tag, word = row.split('\t')
        assert tag == 'cmn:lemma' and re.fullmatch(r'\d{8}-[anrv]', key)
        # COW uses "+" as a token/segmentation boundary in the tab data.
        word = word.strip().replace('+', '')
        if word and word not in data.setdefault(key, []):
            data[key].append(word)
    assert len(data) == 42312
    for key, word in FIRST.items():
        data[key].remove(word)
        data[key].insert(0, word)
    (ROOT / 'map.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (ROOT / 'LICENSE.txt').write_text(
        'Chinese Open WordNet (COW) • Chinese labels only\n'
        'Source: Open Multilingual Wordnet 1.4, omw-1.4/cow/wn-data-cmn.tab\n'
        'https://omwn.org/omw1.html\n' + URL + '\n\n'
        'Changes: segmentation markers removed, unique labels grouped by synset,\n'
        'selected original labels moved to the front, only matched Princeton\n'
        'WordNet 3.0 senses displayed. Coverage is partial.\n\n' + license_text +
        '\n\n' + bib + '\nOpen Multilingual Wordnet reference:\n'
        'Francis Bond and Ryan Foster (2013). Linking and Extending an Open\n'
        'Multilingual Wordnet. ACL 2013, pages 1352–1362.\n'
        'https://aclanthology.org/P13-1133/\n', encoding='utf-8')
    print(len(data), 'records,', sum(map(len, data.values())), 'labels')

if __name__ == '__main__':
    build()
