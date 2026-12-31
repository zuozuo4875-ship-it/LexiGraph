"""Storage checks. All operations run against disposable private classrooms."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch

from scripts import database as tool
from server.classroom import Classroom


class StorageTests(TestCase):
    def setUp(self):
        tmp=TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.db=self.root / "课堂 #1.sqlite3"
        self.back=self.root / "copies/test.sqlite3"
        self.target=self.root / "restored/new.sqlite3"
        self.c=Classroom(self.db,{})
        room=self.c.create("Blind test",[["dog","cat","n",8.1],["green","blue","a",None]],42)
        self.t=room['teacher_token']
        self.s=self.c.join(room['code'],"离线测试")['student_token']
        self.c.rate(self.s,0,4.5)
        self.counts={"rooms":1,"people":1,"items":2,"ratings":1}

    def test_online_wal_and_roundtrip(self):
        with closing(sqlite3.connect(self.db)) as live:
            self.assertEqual(live.execute("PRAGMA journal_mode").fetchone()[0],"wal")
            live.execute("PRAGMA wal_autocheckpoint=0")
            live.execute("UPDATE lg_ratings SET score=7 WHERE idx=0")
            live.commit()
            self.assertGreater(Path(str(self.db)+"-wal").stat().st_size,0)
            live.execute("UPDATE lg_ratings SET score=1 WHERE idx=0")
            self.assertEqual(tool.backup(self.db,self.back),self.counts)
            live.rollback()
        self.assertEqual(tool.verify(self.back),self.counts)
        self.assertFalse(any(Path(str(self.back)+s).exists() for s in tool.SIDE_FILES))
        self.assertEqual(tool.restore(self.back,self.target),self.counts)
        restored=Classroom(self.target,{})
        self.assertEqual(restored.student(self.s),self.c.student(self.s))
        self.assertEqual(restored.teacher(self.t)['items'][0]['mean'],7)
        self.c.rate(self.s,1,9)
        self.assertEqual(restored.teacher(self.t)['summary']['submitted'],1)
        self.assertEqual(tool.verify(self.back)['ratings'],1)

    def test_existing_outputs_refused(self):
        for out in (self.db,self.root,self.root/'existing',self.root/'empty'):
            if out.name in ('existing','empty'):
                out.write_bytes(b'keep me' if out.name=='existing' else b'')
            before=out.read_bytes() if out.is_file() else None
            for fn in (tool.backup,tool.restore):
                with self.assertRaises(FileExistsError):fn(self.db,out)
            if before is not None:
                self.assertEqual(out.read_bytes(),before)
        for suffix in tool.SIDE_FILES:
            dst=self.root/('backup'+suffix+'.sqlite3')
            side=Path(str(dst)+suffix)
            side.write_bytes(b'unrelated')
            with self.assertRaises(FileExistsError):tool.restore(self.db,dst)
            self.assertEqual(side.read_bytes(),b'unrelated')
            self.assertFalse(dst.exists())
        with self.assertRaises(ValueError):tool.backup(self.db,self.root/'other-wal')

    def test_dangling_symlink_is_not_a_new_path(self):
        dst=self.root/'link'
        try:dst.symlink_to(self.target)
        except OSError:self.skipTest('symlink creation unavailable')
        with self.assertRaises(FileExistsError):tool.restore(self.db,dst)
        self.assertTrue(dst.is_symlink())
        self.assertFalse(self.target.exists())

    def test_wrong_schema_and_unrelated_tables(self):
        with closing(sqlite3.connect(self.db)) as db:
            db.execute("CREATE TABLE ignored(id INTEGER PRIMARY KEY)")
            db.commit()
        with self.assertRaisesRegex(ValueError,'结构'):tool.verify(self.db)
        with self.assertRaisesRegex(ValueError,'结构'):tool.restore(self.db,self.target)
        self.assertFalse(self.target.exists())

    def test_broken_foreign_key(self):
        with closing(sqlite3.connect(self.db)) as db:
            db.execute('PRAGMA foreign_keys=OFF')
            db.execute("UPDATE lg_ratings SET person=301")
            db.commit()
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0],"ok")
        with self.assertRaisesRegex(ValueError,'外键'):tool.backup(self.db,self.back)
        self.assertFalse(self.back.exists())

    def test_semantic_validation(self):
        with closing(sqlite3.connect(self.db)) as db:
            db.execute('UPDATE lg_items SET idx=7 WHERE idx=1')
            db.commit()
        with self.assertRaisesRegex(ValueError,'题号'):tool.verify(self.db)

    def test_missing_or_truncated(self):
        with self.assertRaises(ValueError):tool.verify(self.back)
        self.assertFalse(self.back.exists())
        self.back.parent.mkdir()
        self.back.write_bytes(self.db.read_bytes()[:105])
        with self.assertRaises((ValueError,sqlite3.Error)):tool.restore(self.back,self.target)
        self.assertFalse(self.target.exists())

    def test_concurrent_exclusive_publish(self):
        def publish(i):
            try:
                tool.backup(self.db,self.back)
                return 'done'
            except FileExistsError:
                return 'exists'
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(list(pool.map(publish,range(4))).count('done'),1)
        self.assertEqual(tool.verify(self.back),self.counts)
        self.assertFalse(list(self.back.parent.glob('.lg-stage-*')))

    def test_without_hardlinks_and_interrupted_copy(self):
        with patch.object(tool.os,'link',side_effect=OSError('no links')):
            self.assertEqual(tool.backup(self.db,self.back),self.counts)
            with patch.object(tool.shutil,'copyfileobj',side_effect=OSError('disk full')):
                with self.assertRaises(OSError):tool.restore(self.back,self.target)
            self.assertFalse(self.target.exists())
            self.assertEqual(tool.verify(self.back),self.counts)

    def test_cli_no_identity_disclosure(self):
        def cli(*args):
            return subprocess.run([sys.executable,'-B',str(Path(tool.__file__).resolve()),*args],
                                  cwd=self.root,capture_output=True)
        a=cli('backup','--db',str(self.db),'--out',str(self.back))
        b=cli('verify','--db',str(self.back))
        c=cli('restore','--from',str(self.back),'--db',str(self.target))
        for res in (a,b,c):
            self.assertEqual(res.returncode,0,res.stderr)
            self.assertEqual(json.loads(res.stdout)['counts'],self.counts)
            self.assertNotIn(self.t.encode(),res.stdout)
            self.assertNotIn(self.s.encode(),res.stdout)
            self.assertNotIn('离线测试'.encode(),res.stdout)
        self.assertNotEqual(cli('restore','--from',str(self.back),'--db',str(self.db)).returncode,0)


if __name__=='__main__':
    main()
