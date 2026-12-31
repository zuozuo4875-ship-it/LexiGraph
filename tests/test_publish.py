"""No public network access. Git transport is restricted to temporary local files."""
import contextlib
import io
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from scripts import push_gitee as pub


URL = "https://gitee.com/lexigraph_example/course-kit.git"


class AddressTests(unittest.TestCase):
    def test_canonical(self):
        self.assertEqual(pub.destination(URL.removesuffix('.git')),URL)
        self.assertEqual(pub.destination(URL),URL)
        self.assertEqual(pub.destination("git@gitee.com:example/a-b"),"git@gitee.com:example/a-b.git")
        self.assertEqual(pub.destination("ssh://git@gitee.com/foo/bar.git"),"ssh://git@gitee.com/foo/bar.git")

    def test_no_credentials_query_or_substitution(self):
        for url in ("", "http://gitee.com/a/b", "https://gitee.com.example/a/b",
                    "https://example.com/a/b", "https://gitee.com@evil.example/x/y",
                    "git@gitee.com:../b", "git@gitee.com:foo/../b", "https://gitee.com/a/b.git#token",
                    "https://gitee.com/a/b.git?key=q", "ssh://other@gitee.com/a/b",
                    "ssh://git@gitee.com:22/a/b", "https://gitee.com/a/b%20c", "ext::whoami",
                    "https://gitee.com/a/.git", "https://gitee.com/a/b\nx", "file:///tmp/target",
                    "https://gitee.com/a/b --force", "https://gitee.com/a/b.lock",
                    "https://name@gitee.com/foo/bar", "-f"):
            with self.subTest(address=url):
                with self.assertRaises(pub.PublishError):
                    pub.destination(url)

    def test_approved_names(self):
        self.assertTrue(pub.REQUIRED<=pub.FILES)
        self.assertIn('scripts/python.cmd',pub.FILES)
        self.assertIn('vendor/waitress-3.0.2-py3-none-any.whl',pub.FILES)
        for path in ('.env','.git/config','runtime/classroom.sqlite3','runtime/backups/copy.sqlite3',
                     'web/private.js','source/research.gz','credentials.json','docs/grades.csv'):
            self.assertNotIn(path,pub.FILES)


@unittest.skipUnless(os.name=='nt','Windows launchers require cmd.exe')
class WindowsLaunchTests(unittest.TestCase):
    def test_launch_from_another_directory_without_starting_a_server(self):
        # Keep a working interpreter on PATH even when the registered py is stale.
        env=dict(os.environ,PATH=str(Path(sys.executable).parent)+os.pathsep+os.environ['PATH'])
        with tempfile.TemporaryDirectory() as workdir:
            for name in ('启动.cmd','启动课堂.cmd'):
                with self.subTest(name=name):
                    result=subprocess.run([env['COMSPEC'],'/d','/c','call',str(pub.ROOT/name),'--no-open','--help'],
                        cwd=workdir,env=env,stdin=subprocess.DEVNULL,timeout=20,
                        stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
                    self.assertEqual(result.returncode,0,result.stdout)
                    self.assertIn(b'--no-open',result.stdout)


@unittest.skipUnless(shutil.which("git"),"Git is required for local publication tests")
class IntegrationTests(unittest.TestCase):
    def setUp(self):
        sandbox=tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.addCleanup(sandbox.cleanup)
        self.base=Path(sandbox.name)
        self.root=self.base/'源码'
        self.bare=self.base/'destination.git'
        self.root.mkdir()
        # Keep injected Git settings out of temporary repositories. On Windows,
        # restoring os.environ may also drop empty GIT_CONFIG_VALUE_* entries.
        env=patch.dict(os.environ,{'GIT_ALLOW_PROTOCOL':'file','GIT_CONFIG_NOSYSTEM':'1',
                'GIT_CONFIG_COUNT':'0',
                'GIT_CONFIG_GLOBAL':os.devnull,'GIT_TERMINAL_PROMPT':'0','GIT_AUTHOR_NAME':'Local Test',
                'GIT_AUTHOR_EMAIL':'test@localhost','GIT_COMMITTER_NAME':'Local Test',
                'GIT_COMMITTER_EMAIL':'test@localhost'})
        env.start();self.addCleanup(env.stop)
        quiet=contextlib.redirect_stdout(io.StringIO())
        quiet.__enter__();self.addCleanup(quiet.__exit__,None,None,None)
        for name in pub.REQUIRED|{'测试.txt','docs/other.pdf','.env','runtime/personal.db','tests/private.py'}:
            dst=self.root/name
            dst.parent.mkdir(parents=True,exist_ok=True)
            dst.write_bytes(b'# demo\n')
        self.git('init','--bare','-b','main',str(self.bare))
        self.calls=[]

    def git(self,*args):
        return subprocess.check_output(['git',*args],cwd=self.root,stderr=subprocess.PIPE).decode().strip()

    def send(self,tag=None):
        local_git=pub._git
        def transport(root,*args,**options):
            if args[0] in ('ls-remote','push'):
                self.assertIn(URL,args)
                self.calls.append(args)
                args=tuple(str(self.bare) if a==URL else a for a in args)
                options['interactive']=False
            return local_git(root,*args,**options)
        with patch.object(pub,'_git',side_effect=transport):
            pub.publish(self.root,URL,tag=tag,confirm=lambda _: 'PUSH')

    def test_check_and_abort_never_touch_git(self):
        pub.publish(self.root,check=True)
        pub.publish(self.root,URL,confirm=lambda _: '')
        self.assertFalse((self.root/'.git').exists())

    def test_snapshot_local_push_and_remote_protection(self):
        self.send()
        tracked=self.git('--git-dir='+str(self.bare),'ls-tree','-r','--name-only','main')
        self.assertEqual(set(tracked.splitlines()),pub.REQUIRED)
        self.assertEqual(self.git('remote'),'')
        self.assertEqual(self.calls[1][0],'push')
        self.assertFalse(any(a in ('-f','--force','--all','--tags') or a.startswith('+')
                             for a in self.calls[1]))
        with self.assertRaisesRegex(pub.PublishError,'远端已有'):self.send()
        self.assertEqual([c[0] for c in self.calls].count('push'),1)

    def test_preserves_existing_origin_and_history_from_bundle(self):
        pub._snapshot(self.root,pub._files(self.root))
        self.git('tag','v2.0.0')
        self.git('commit','--allow-empty','-m','Second commit')
        self.git('tag','v3.0.0')
        bundle=self.base/'all.bundle'
        self.git('bundle','create',str(bundle),'--all')
        clone=self.base/'copy'
        self.git('clone','-b','main',str(bundle),str(clone))
        self.root=clone
        original=self.git('remote','get-url','origin')
        self.send(tag='v3.0.0')
        self.assertEqual(original,self.git('remote','get-url','origin'))
        self.assertEqual(self.git('--git-dir='+str(self.bare),'rev-list','--count','main'),'2')
        self.assertEqual(self.git('--git-dir='+str(self.bare),'tag'),'v3.0.0')

    def test_unknown_history_blocks_even_after_deletion(self):
        pub._snapshot(self.root,pub._files(self.root))
        self.git('add','runtime/personal.db')
        self.git('commit','-m','private')
        self.git('rm','runtime/personal.db')
        self.git('commit','-m','removed')
        with self.assertRaisesRegex(pub.PublishError,'未批准'):self.send()
        self.assertFalse(self.calls)

    def test_credentials_and_sqlite_rejected_even_on_approved_paths(self):
        for data in [b'SQLite format 3\x00'+bytes(20),b'teacher_token = "'+b'x'*43+b'"',
                     b'-----BEGIN '+'PRIVATE KEY-----'.encode()]:
            (self.root/'run.py').write_bytes(data)
            with self.assertRaisesRegex(pub.PublishError,'私密'):self.send()
        self.assertFalse(self.calls)

    def test_existing_project_must_be_clean_main(self):
        pub._snapshot(self.root,pub._files(self.root))
        (self.root/'run.py').write_text('edit',encoding='utf-8')
        with self.assertRaisesRegex(pub.PublishError,'未提交'):self.send()
        self.git('switch','-c','branch-two')
        with self.assertRaisesRegex(pub.PublishError,'main'):self.send()
        self.assertFalse(self.calls)

    def test_address_rewrite_is_blocked(self):
        pub._snapshot(self.root,pub._files(self.root))
        self.git('config','url.file:///example/.pushInsteadOf','https://gitee.com/')
        with self.assertRaisesRegex(pub.PublishError,'重写'):self.send()
        self.assertFalse(self.calls)

    def test_symbolic_link_not_published(self):
        file=self.root/'run.py'
        file.unlink()
        try:file.symlink_to(self.root/'.env')
        except OSError:self.skipTest('symlink creation unavailable')
        with self.assertRaisesRegex(pub.PublishError,'链接'):self.send()
        self.assertFalse(self.calls)


if __name__=="__main__":
    unittest.main()
