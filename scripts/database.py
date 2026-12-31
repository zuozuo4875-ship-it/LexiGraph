#!/usr/bin/env python3
"""Back up, verify and restore a LexiGraph classroom database without overwriting."""
from __future__ import annotations

import argparse
import contextlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
from server.classroom import _SCHEMA

DEFAULT_DB = ROOT / "runtime" / "classroom.sqlite3"
TABLES = ("lg_rooms", "lg_items", "lg_people", "lg_ratings")
SIDE_FILES = ("-wal", "-shm", "-journal")


def _signature(db):
    # Strict match with the application's own DDL, including constraints, named
    # indexes, triggers and views. Internal SQLite statistics are not user schema.
    return db.execute(
        "SELECT name,type,tbl_name,sql FROM sqlite_master "
        "WHERE name NOT GLOB 'sqlite_*' ORDER BY name,type"
    ).fetchall()


def _expected():
    with contextlib.closing(sqlite3.connect(":memory:")) as db:
        db.executescript(_SCHEMA)
        return _signature(db)


def _check(db):
    if _signature(db) != _expected():
        raise ValueError("数据库结构与本版课堂不匹配，请确认文件及程序版本。")
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise ValueError("SQLite 完整性检查失败。")
    if db.execute("PRAGMA foreign_key_check").fetchone() is not None:
        raise ValueError("课堂数据库存在无效的外键引用。")
    # A structurally valid gap in the question indices would break the service's
    # zero-based score lookup even though all foreign keys might still be valid.
    bad = db.execute(
        "SELECT r.id FROM lg_rooms r LEFT JOIN lg_items i ON i.room=r.id "
        "GROUP BY r.id HAVING COUNT(i.idx) NOT BETWEEN 1 AND 100 "
        "OR MIN(i.idx)<>0 OR MAX(i.idx)<>COUNT(i.idx)-1 LIMIT 1"
    ).fetchone()
    if bad:
        raise ValueError("课堂题号必须从零起连续排列，每个课堂须有 1 至 100 题。")
    if db.execute(
        "SELECT 1 FROM lg_rooms WHERE typeof(teacher_hash)<>'blob' OR length(teacher_hash)<>32 "
        "UNION ALL SELECT 1 FROM lg_people WHERE typeof(student_hash)<>'blob' "
        "OR length(student_hash)<>32 LIMIT 1"
    ).fetchone():
        raise ValueError("课堂凭证摘要格式不匹配。")
    return {name[3:]: db.execute(f"SELECT count(*) FROM {name}").fetchone()[0]
            for name in TABLES}


@contextlib.contextmanager
def _reader(path):
    if not path.is_file():
        raise ValueError(f"找不到输入数据库文件：{path}")
    # mode=ro prevents sqlite3.connect from silently creating a new, empty file.
    # Do not use immutable=1: the live database can have committed WAL pages.
    with contextlib.closing(sqlite3.connect(path.resolve().as_uri()+"?mode=ro",
                                           uri=True, isolation_level=None, timeout=15)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        yield db


def verify(db_path=DEFAULT_DB):
    """Return counts only, never student information or access credentials."""
    with _reader(Path(db_path)) as db:
        return _check(db)


def _vacant(path):
    for p in (path, *(path.with_name(path.name+suffix) for suffix in SIDE_FILES)):
        # lexists includes dangling symlinks; never replace or follow one here.
        if os.path.lexists(p):
            raise FileExistsError(f"目标或其配套文件已存在，拒绝覆盖：{p}")


def _publish(temp, target):
    _vacant(target)
    try:
        # Same filesystem; publish the finished file in one no-clobber operation.
        os.link(temp, target)
        return
    except FileExistsError:
        raise
    except OSError:
        # Some removable media do not implement hard links. Reserve with O_EXCL
        # before copying an already verified snapshot, without replacing anything.
        _vacant(target)
    fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0), 0o600)
    stamp = os.fstat(fd)
    try:
        with os.fdopen(fd, "wb") as out, temp.open("rb") as src:
            shutil.copyfileobj(src, out)
            out.flush()
            os.fsync(out.fileno())
    except BaseException:
        # Remove only our incomplete new file, preserving any intervening replacement.
        with contextlib.suppress(OSError):
            if os.path.samestat(stamp, target.lstat()):
                target.unlink()
        raise


def _copy(source, target):
    source, target = Path(source), Path(target)
    if not target.name or target.name.endswith(SIDE_FILES):
        raise ValueError("请使用独立的数据库文件名，不能使用 WAL、SHM 或日志文件名。")
    _vacant(target)
    with _reader(source) as src:
        # Pin one snapshot through preflight, backup and post-copy verification.
        expected = _check(src)
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".lg-stage-", dir=target.parent) as work:
            temp = Path(work) / "snapshot.sqlite3"
            temp.touch(mode=0o600)
            deadline = time.monotonic() + 120

            def progress(status, remaining, total):
                if time.monotonic() > deadline:
                    raise ValueError("数据库备份等待超时，请稍后重试。")

            with contextlib.closing(sqlite3.connect(temp, isolation_level=None, timeout=15)) as dst:
                dst.execute("PRAGMA trusted_schema=OFF")
                src.backup(dst, pages=256, progress=progress, sleep=.05)
                # Portable single-file snapshot. Classroom enables WAL on startup.
                if dst.execute("PRAGMA journal_mode=DELETE").fetchone()[0] != "delete":
                    raise ValueError("无法将备份整合为单个数据库文件。")
            if verify(temp) != expected:
                raise ValueError("备份复核失败，目标文件未发布。")
            _publish(temp,target)
    return expected


def backup(db_path, out):
    """Take a consistent online snapshot, including committed WAL transactions."""
    return _copy(db_path, out)


def restore(source, db_path=DEFAULT_DB):
    """Copy a checked snapshot to a new path only. Never merge or overwrite."""
    return _copy(source, db_path)


def main(argv=None):
    p=argparse.ArgumentParser(description="LexiGraph 课堂数据库维护（所有写入均拒绝覆盖）")
    sub=p.add_subparsers(dest="action", required=True)
    for name,desc in (("backup","在线备份到新文件"),("verify","只读核验"),("restore","恢复到新文件")):
        cmd=sub.add_parser(name,help=desc,description=desc)
        cmd.add_argument("--db",type=Path,default=DEFAULT_DB,help="课堂库路径，默认为项目下 runtime/classroom.sqlite3")
        if name=="backup":
            cmd.add_argument("--out",type=Path,required=True,help="备份文件路径，须尚不存在")
        if name=="restore":
            cmd.add_argument("--from",dest="src",type=Path,required=True,help="输入备份文件")
    args=p.parse_args(argv)
    try:
        if args.action=="verify":
            result=verify(args.db)
        elif args.action=="backup":
            result=backup(args.db,args.out)
        else:
            result=restore(args.src,args.db)
    except (ValueError,sqlite3.Error,OSError) as err:
        print(f"操作失败：{err}",file=sys.stderr)
        return 1
    print(json.dumps(dict(action=args.action,ok=True,counts=result), ensure_ascii=False))
    return 0


if __name__=="__main__":
    raise SystemExit(main())
