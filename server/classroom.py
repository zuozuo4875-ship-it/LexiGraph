"""SQLite-backed, token-scoped blind rating sessions. Python 3.10+, no external deps."""
from __future__ import annotations

import hashlib
import math
import secrets
import sqlite3
import statistics
import unicodedata
from contextlib import contextmanager
from pathlib import Path


_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_SCHEMA = """
CREATE TABLE IF NOT EXISTS lg_rooms (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    teacher_hash BLOB NOT NULL UNIQUE,
    state TEXT NOT NULL CHECK (state IN ('open','closed','released')),
    seed INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS lg_items (
    room INTEGER NOT NULL REFERENCES lg_rooms(id),
    idx INTEGER NOT NULL,
    word1 TEXT NOT NULL, word2 TEXT NOT NULL, pos TEXT NOT NULL,
    gold REAL CHECK (gold BETWEEN 0 AND 10),
    PRIMARY KEY (room, idx)
);
CREATE TABLE IF NOT EXISTS lg_people (
    id INTEGER PRIMARY KEY,
    room INTEGER NOT NULL REFERENCES lg_rooms(id),
    alias TEXT NOT NULL, alias_key TEXT NOT NULL,
    student_hash BLOB NOT NULL UNIQUE,
    UNIQUE (room,alias_key), UNIQUE (room,id)
);
CREATE TABLE IF NOT EXISTS lg_ratings (
    room INTEGER NOT NULL, person INTEGER NOT NULL, idx INTEGER NOT NULL,
    score REAL NOT NULL CHECK (score BETWEEN 0 AND 10),
    PRIMARY KEY (room, person, idx),
    FOREIGN KEY (room, person) REFERENCES lg_people(room,id),
    FOREIGN KEY (room, idx) REFERENCES lg_items(room,idx)
);
"""


def _text(value, name, limit):
    if not isinstance(value, str):
        raise ValueError(f"{name}须为文本。")
    value = unicodedata.normalize("NFC", value).strip()
    if not value or len(value) > limit or any(unicodedata.category(c) in ("Cc", "Cs") for c in value):
        raise ValueError(f"{name}须为 1 至 {limit} 个字符，且不能包含控制字符。")
    return value


def _score(value):
    if type(value) not in (float, int) or not 0 <= value <= 10:
        raise ValueError("分数须为 0 至 10 的有限数值。")
    return float(value)


def _credential(token, role):
    if not isinstance(token, str) or len(token) != 43 or not token.isascii():
        raise ValueError("访问凭证无效。")
    return hashlib.sha256((role + ":" + token).encode("ascii")).digest()


def _rank(values):
    """Average ranks, starting at 1. Input consists of finite floats."""
    order = sorted(range(len(values)), key=values.__getitem__)
    result = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i + 1
        while j < len(order) and values[order[j]] == values[order[i]]:
            j += 1
        rank = (i + 1 + j) / 2
        for k in order[i:j]:
            result[k] = rank
        i = j
    return result


def _rho(pairs):
    if len(pairs) < 2:
        return None
    x, y = (_rank(x) for x in zip(*pairs))
    m = (len(x) + 1) / 2
    denom = math.sqrt(sum((u - m) ** 2 for u in x) * sum((v - m) ** 2 for v in y))
    if not denom:
        return None
    return sum((u - m) * (v - m) for u, v in zip(x, y)) / denom


def _alpha(groups):
    """Krippendorff's interval alpha, using the equivalent variance formula."""
    groups = [g for g in groups if len(g) > 1]
    values = [v for g in groups for v in g]
    if not values:
        return None
    denominator = statistics.variance(values)
    if not denominator:
        return None
    numerator = math.fsum(len(g) * statistics.variance(g) for g in groups) / len(values)
    return 1.0 - numerator / denominator


class Classroom:
    """Use one instance per database or share one instance across HTTP threads."""

    def __init__(self, db_path: Path, data: dict):
        # The web tier selects the corpus and pairs. Persist a standalone item
        # snapshot to keep historical sessions reproducible after a data change.
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._db(setup=True) as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript(_SCHEMA)

    @contextmanager
    def _db(self, *, write=False, setup=False):
        # Each operation has its own connection and a single coherent snapshot.
        # Acquire the write lock BEFORE checking the room state, avoiding
        # a check/insert race between 'rate'/'join' and 'change'.
        db = None
        try:
            db = sqlite3.connect(self.db_path, timeout=15, isolation_level=None)
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            if not setup:
                db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db
            db.commit()
        except sqlite3.Error as e:
            raise ValueError("课堂数据读写失败，请检查存储空间或稍后重试。") from e
        finally:
            if db is not None:
                db.close()  # rolls back any uncommitted changes on failure

    def create(self, title, pairs, seed):
        title = _text(title, "课堂标题", 100)
        if type(seed) is not int or not 0 <= seed <= 4294967295:
            raise ValueError("随机种子须为 0 至 4294967295 的整数。")
        if not isinstance(pairs, (list, tuple)) or not 1 <= len(pairs) <= 100:
            raise ValueError("每个课堂须包含 1 至 100 个词对。")
        rows = []
        for i, pair in enumerate(pairs):
            if not isinstance(pair, (list, tuple)) or len(pair) != 4:
                raise ValueError("每个词对须包含两个词、词性和可为空的参考分。")
            x, y, pos, gold = pair
            if not isinstance(pos, str) or pos.lower().strip() not in ("n", "v", "a", "s", "r", ""):
                raise ValueError("词性仅支持 n、v、a、s、r 或空字符串。")
            rows.append((i, _text(x, "词一", 200), _text(y, "词二", 200),
                         pos.lower().strip(), None if gold is None else _score(gold)))
        token = secrets.token_urlsafe(32)
        with self._db(write=True) as db:
            for _ in range(16):
                code = "".join(secrets.choice(_ALPHABET) for _ in range(8))
                cur = db.execute(
                    "INSERT INTO lg_rooms(title,code,teacher_hash,state,seed) "
                    "VALUES(?,?,?,'open',?) ON CONFLICT(code) DO NOTHING",
                    (title, code, _credential(token, "teacher"), seed))
                if cur.rowcount == 1:
                    break
            else:
                raise ValueError("未能生成可用的邀请码，请重试。")
            room = cur.lastrowid
            db.executemany("INSERT INTO lg_items(room,idx,word1,word2,pos,gold) "
                           "VALUES(?,?,?,?,?,?)", ((room, *r) for r in rows))
        return {"teacher_token": token, "code": code}

    def join(self, code, alias):
        code = _text(code, "邀请码", 8).upper()
        alias = _text(alias, "昵称", 32)
        key = unicodedata.normalize("NFKC", alias).casefold()
        if not key.strip():
            raise ValueError("昵称不能为空。")
        token = secrets.token_urlsafe(32)
        with self._db(write=True) as db:
            room = db.execute("SELECT id,state FROM lg_rooms WHERE code=?", (code,)).fetchone()
            if room is None:
                raise ValueError("邀请码无效，请重新核对。")
            if room["state"] != "open":
                raise ValueError("课堂当前不接受新成员。")
            cur = db.execute(
                "INSERT INTO lg_people(room,alias,alias_key,student_hash) VALUES(?,?,?,?) "
                "ON CONFLICT(room,alias_key) DO NOTHING",
                (room["id"], alias, key, _credential(token, "student")))
            if not cur.rowcount:
                raise ValueError("该昵称已被使用，请换一个昵称或使用原学生凭证。")
        return {"student_token": token}

    @staticmethod
    def _teacher_room(db, token):
        r = db.execute("SELECT id,title,code,state,seed FROM lg_rooms WHERE teacher_hash=?",
                       (_credential(token, "teacher"),)).fetchone()
        if r is None:
            raise ValueError("教师凭证无效。")
        return r

    @staticmethod
    def _student_room(db, token):
        r = db.execute("SELECT r.id,r.title,r.state,r.seed,p.id AS person,p.alias,p.alias_key "
                       "FROM lg_people AS p JOIN lg_rooms AS r ON p.room=r.id "
                       "WHERE p.student_hash=?", (_credential(token, "student"),)).fetchone()
        if r is None:
            raise ValueError("学生凭证无效。")
        return r

    @staticmethod
    def _student_view(db, room):
        released = room["state"] == "released"
        fields = ",i.gold" if released else ""
        rows = db.execute("SELECT i.idx,i.word1,i.word2,i.pos,r.score" + fields +
                          " FROM lg_items AS i LEFT JOIN lg_ratings AS r ON r.room=i.room "
                          "AND r.idx=i.idx AND r.person=? WHERE i.room=? ORDER BY i.idx",
                          (room["person"],room["id"]))
        items = [dict(r) for r in rows]
        if released:
            groups = [[] for _ in items]
            for idx,score in db.execute("SELECT idx,score FROM lg_ratings WHERE room=?",(room["id"],)):
                groups[idx].append(score)
            for item, values in zip(items,groups):
                item.update(mean=statistics.mean(values) if values else None, n=len(values))
        base = (str(room["seed"]) + "\0" + room["alias_key"] + "\0").encode("utf-8")
        items.sort(key=lambda it: hashlib.sha256(base + str(it["idx"]).encode("ascii")).digest())
        return {"title":room["title"],"state":room["state"],"alias":room["alias"],
                "size":len(items),"done":sum(r["score"] is not None for r in items),"items":items}

    def student(self, token):
        with self._db() as db:
            return self._student_view(db, self._student_room(db, token))

    def rate(self, token, idx, score):
        if type(idx) is not int or not 0 <= idx < 100:
            raise ValueError("题号须为课堂内有效的整数编号。")
        score = _score(score)
        with self._db(write=True) as db:
            r = self._student_room(db, token)
            if r["state"] != "open":
                raise ValueError("课堂已停止收分，无法提交或修改评分。")
            if not db.execute("SELECT 1 FROM lg_items WHERE room=? AND idx=?",
                              (r["id"],idx)).fetchone():
                raise ValueError("该题号不属于本课堂。")
            db.execute("INSERT INTO lg_ratings(room,person,idx,score) VALUES(?,?,?,?) "
                       "ON CONFLICT(room,person,idx) DO UPDATE SET score=excluded.score",
                       (r["id"],r["person"],idx,score))
            return self._student_view(db, r)

    @staticmethod
    def _teacher_view(db, room, export=False):
        room_id = room["id"]
        items = [dict(r) for r in db.execute("SELECT idx,word1,word2,pos,gold FROM lg_items "
                                              "WHERE room=? ORDER BY idx", (room_id,))]
        people = {r["id"]:{"alias":r["alias"],"done":0} for r in db.execute(
            "SELECT id,alias FROM lg_people WHERE room=? ORDER BY id",(room_id,))}
        groups = [[] for _ in items]
        cell = {}
        for r in db.execute("SELECT person,idx,score FROM lg_ratings WHERE room=? "
                            "ORDER BY person,idx",(room_id,)):
            people[r["person"]]["done"] += 1
            groups[r["idx"]].append(r["score"])
            if export:
                cell[r["person"],r["idx"]] = r["score"]
        for item, values in zip(items, groups):
            item.update(n=len(values),mean=statistics.mean(values) if values else None,
                        std=statistics.pstdev(values) if values else None,
                        min=min(values,default=None),max=max(values,default=None))
        # Decimal inputs such as 0.1 and 0.2 should tie with 0.15 after averaging.
        overlap = [(round(it["mean"],12),it["gold"]) for it in items
                   if it["n"] and it["gold"] is not None]
        count = len(items)
        summary = {"submitted":sum(map(len,groups)),
                   "complete":sum(p["done"]==count for p in people.values()),
                   "rho":_rho(overlap),"rho_n":len(overlap),"alpha":_alpha(groups),
                   "alpha_n":sum(len(v)>1 for v in groups)}
        out = {"title":room["title"],"state":room["state"],"code":room["code"],
               "participants":list(people.values()),"size":count,"items":items,"summary":summary,
               "seed":room["seed"]}
        if export:
            out["ratings"] = [{"alias":p["alias"],"idx":it["idx"],"word1":it["word1"],
                               "word2":it["word2"],"pos":it["pos"],"gold":it["gold"],
                               "score":cell.get((pid,it["idx"]))}
                              for pid,p in people.items() for it in items]
        return out

    def teacher(self, token):
        with self._db() as db:
            return self._teacher_view(db,self._teacher_room(db,token))

    def change(self, token, state):
        if state not in ("open", "closed", "released"):
            raise ValueError("课堂状态须为 open、closed 或 released。")
        with self._db(write=True) as db:
            room = self._teacher_room(db,token)
            if room["state"]=="released" and state!="released":
                raise ValueError("评分已公布，不能重新启用盲评。请另建课堂。")
            db.execute("UPDATE lg_rooms SET state=? WHERE id=?", (state,room["id"]))
            return self._teacher_view(db,dict(room,state=state))

    def export(self, token):
        with self._db() as db:
            return self._teacher_view(db,self._teacher_room(db,token),export=True)
