#!/usr/bin/env python3
"""Publish only the LexiGraph distribution to an empty, user-specified Gitee repository."""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
# No globbing or local manifest discovery. A new file must be reviewed and added here.
FILES = frozenset("""\
.dockerignore
.gitattributes
.github/workflows/ci.yml
.github/workflows/docker.yml
.github/workflows/pages.yml
.github/workflows/minilm.yml
.gitignore
Dockerfile
LexiGraph-Research.html
Makefile
README.md
README_EN.md
LICENSE
THIRD_PARTY_NOTICES.md
CHANGELOG.md
CONTRIBUTING.md
CITATION.cff
SECURITY.md
.github/ISSUE_TEMPLATE/bug.md
.github/ISSUE_TEMPLATE/experiment.md
.github/pull_request_template.md
docs/comparison.md
docs/import.md
docs/roadmap.md
docs/experiments.md
docs/guide-3.5.pdf
docs/compare.png
web/corpus.js
tests/import_browser.py
tests/replay_browser.py
tests/compare_browser.py
tests/test_provenance.py
scripts/pack_release.py
compose.yaml
docs/LexiGraph-科研版使用说明.pdf
docs/README-研究版.txt
docs/cache.md
docs/figures.md
docs/inference.md
docs/notebook.md
docs/transformer.md
docs/api.md
examples/minilm.json
scripts/minilm.py
server/transformer.py
server/inference.py
tests/notebook_browser.py
tests/cache_browser.py
tests/figures_browser.py
tests/test_inference.py
tests/test_transformer.py
web/home.js
web/sense-map.js
web/shell.css
web/research.css
tests/explore_browser.py
tests/atlas_expansion.py
docs/atlas.md
docs/atlas.png
docs/selection.png
web/figures.css
web/figures.js
web/notebook.js
web/notebook.css
docs/architecture.md
docs/context.md
docs/cross.md
docs/cross.png
docs/demo.md
docs/diffusion.md
docs/diffusion.png
docs/gitee.md
docs/docker.md
docs/pages.md
docs/home.png
docs/quest.png
docs/quickstart.pdf
docs/study.png
docs/research.md
docs/verification.md
docs/wsd.png
docs/部署与演示.pdf
examples/ALLamended-LICENSE.txt
examples/ALLamended.jsonl
examples/SimLex-同样本四组.csv
examples/SimLex-首义基线.csv
examples/context_cases.json
examples/dog-cat.svg
examples/forest.graphml
examples/演示实验记录.json
examples/词对导入模板.csv
examples/验收记录.txt
requirements.txt
run.py
pages/client.js
pages/engine.js
pages/packed.js
pages/worker.js
scripts/build_cross.py
scripts/build_pages.py
scripts/verify_docker.py
tests/pages_browser.py
tests/pages_engine.mjs
scripts/check.py
scripts/cross.py
scripts/example_predictor.py
scripts/make_challenges.py
scripts/push_gitee.py
scripts/python.cmd
scripts/replicate.py
scripts/smoke.py
server/__init__.py
server/context.py
server/cross.py
server/diffusion.py
server/http.py
server/methods.py
server/service.py
source/assemble.py
source/benchdata/simlex.zip
source/csr/EXPORT.md
source/csr/README.md
source/csr/check.py
source/csr/export_graph.py
source/csr/test.cjs
source/csr/worker.js
source/map_test.py
source/mathwn/CLI.md
source/mathwn/README.md
source/mathwn/build.py
source/mathwn/cli.py
source/mathwn/paired.json
source/mathwn/paired.py
source/mathwn/sim.js
source/mathwn/simlex.py
source/mathwn/simlex_summary.json
source/mathwn/verify.py
source/orbit/orbit.js
source/r2/SOURCES.txt
source/r2/app/base.js
source/r2/app/dictionary.js
source/r2/app/graph.css
source/r2/app/detail.js
source/r2/app/events.js
source/r2/app/graph.js
source/r2/app/io.js
source/r2/app/land.js
source/r2/app/layout.html
source/r2/app/style.css
source/r2/app/supplement.json
source/r2/prepare.py
source/r2/suite/batch.js
source/r2/suite/compare.js
source/r2/suite/core.js
source/r2/suite/end.js
source/r2/suite/journal.js
source/r2/suite/lab.css
source/r2/suite/near.js
source/r2/suite/network.css
source/r2/suite/network.js
source/r2/suite/paired.js
source/rebuild.py
source/rebuild_from_upstream.py
source/research_check.py
source/wn/LICENSE.txt
source/wn/build.py
source/zh/LICENSE.txt
source/zh/NOTICES.txt
source/zh/dictionary.gz
source/zh/translate.py
source/zh/pack.py
source/zh/curated.tsv
source/zh/additional.tsv
source/zh/common.tsv
source/zh/core.tsv
source/zh/examples.tsv
source/zh/specialist.tsv
source/zh/precision.tsv
source/zh/repairs.tsv
source/zh/noise.tsv
tests/dictionary_browser.py
tests/test_dictionary.py
docs/dictionary.md
source/zh/build.py
tests/__init__.py
tests/browser.py
tests/test_api.py
tests/test_context.py
tests/test_cross.py
tests/test_diffusion.py
tests/test_methods.py
tests/test_publish.py
tests/test_replicate.py
vendor/WAITRESS-LICENSE.txt
vendor/waitress-3.0.2-py3-none-any.whl
web/app.css
web/app.js
web/challenge.css
web/challenge.js
web/challenges.json
web/cross.css
web/cross.js
web/guide.css
web/guide.js
web/index.html
web/lab.js
web/mark.svg
web/shared.js
web/study.css
web/study.js
发布到Gitee.cmd
启动.cmd
""".splitlines())
# Match retired files only by exact content in older commits.
RETIRED = {
    'docs/classroom.md': (b'7e2cc8ac8a32b9315cb1f924306f78f78c26be60',),
    'docs/classroom.png': (b'e333505b2e647057f7c299f24c0940f4e132e1d2', b'22ffe593802c73c968b923a30a321ee9c7a97a04'),
    'docs/storage.md': (b'bc0b5cf230fcaff10eac58477d6e660ddc937355',),
    'examples/SpMM-示例计时.csv': (b'33d9b7e8476f032bdd8a428e5b351d6ee8db2cd9',),
    'scripts/database.py': (b'84e66d72164ba7026f7a4692efa1f8e4ca944dca',),
    'server/classroom.py': (b'7b3ad8910f689c552abe3056d72143fc235eec2c',),
    'tests/test_classroom.py': (b'97e0a54d2c625fe7dfeec0defaff0348698d0ddb',),
    'tests/test_database.py': (b'a04e42eb8f8c2098767c871b262787862cc8e8ae',),
    'web/rooms.js': (b'd743861080a93deee45409f0a7a0890b2ce35fa6',),
    '启动课堂.cmd': (b'2223bc1bcdb255974b0211a0d70604e183c7d9b3', b'c99ec9be092a73b69c6c67f75073b325bd458612'),
}
REQUIRED = frozenset({
    "LICENSE", "THIRD_PARTY_NOTICES.md", "web/corpus.js",
    "run.py", ".gitignore", "LexiGraph-Research.html", "server/service.py", "server/cross.py", "server/methods.py",
    "server/transformer.py", "server/inference.py", "examples/minilm.json", "web/notebook.js", "web/figures.js",
    "examples/ALLamended.jsonl", "examples/ALLamended-LICENSE.txt", "web/cross.js",
    "web/index.html", "web/app.js", "web/home.js", "web/sense-map.js", "web/shell.css", "web/research.css",
    "source/wn/LICENSE.txt", "source/zh/LICENSE.txt",
    "vendor/waitress-3.0.2-py3-none-any.whl", "vendor/WAITRESS-LICENSE.txt",
})
_URL = re.compile(
    r"(?:https://gitee\.com/|git@gitee\.com:|ssh://git@gitee\.com/)"
    r"([A-Za-z0-9_][A-Za-z0-9_-]{0,99})/([A-Za-z0-9_][A-Za-z0-9_.-]{0,103})"
)
_TAG = re.compile(r"v[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}(?:-[A-Za-z0-9-]+)?")
# Supplemental defensive checks, in addition to the exact path list.
_SENSITIVE = re.compile(
    rb"-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----"
    rb"|(?:https?://)[^/\s]{1,150}:[^/@\s]{1,150}@gitee\.com"
    rb"|(?:teacher_token|student_token|LEXIGRAPH_TEACHER_KEY|access_token)"
    rb"""["']?\s*[:=]\s*["']?[A-Za-z0-9_-]{12,}"""
    rb"""|["']teacher_hash["']\s*:|["']student_hash["']\s*:""",
    re.I,
)


class PublishError(ValueError):
    pass


def destination(url: str) -> str:
    """Only canonical HTTPS and Git-over-SSH addresses; no query, port or user credentials."""
    match = _URL.fullmatch(url)
    if not match:
        raise PublishError("地址无效。请复制 gitee.com 的 HTTPS 或 SSH 克隆地址，勿填写口令或令牌。")
    name = match.group(2).removesuffix(".git")
    if (not name or '..' in name or name.endswith(('.', '.git', '.lock'))
            or len(name)>100 or name.endswith('.bundle')):
        raise PublishError("请使用规范的仓库名称。")
    return url if url.endswith(".git") else url+".git"


def _git(root, *args, pipe=None, codes=(0,), interactive=False):
    env = os.environ.copy()
    for var in ("GIT_DIR","GIT_WORK_TREE","GIT_INDEX_FILE","GIT_OBJECT_DIRECTORY",
                "GIT_COMMON_DIR","GIT_ALTERNATE_OBJECT_DIRECTORIES","GIT_NAMESPACE"):
        if env.get(var):
            raise PublishError(f"检测到外部 Git 目录配置 {var}，请在普通终端运行。")
    env["GIT_NO_REPLACE_OBJECTS"]="1"
    cmd = ["git","-c","http.followRedirects=false","-c","credential.helper=",
           "-c","push.followTags=false","-c","push.recurseSubmodules=no",*args]
    result = subprocess.run(cmd, cwd=root, input=pipe, env=env, shell=False,
                            stdout=subprocess.PIPE, stderr=None if interactive else subprocess.PIPE)
    if result.returncode not in codes:
        raise PublishError("Git 操作未完成（"+args[0]+"），请检查 Git 版本、仓库状态和访问权限。")
    return result.stdout


def _check_contents(path, raw):
    if raw.startswith(b"SQLite format 3\x00") or _SENSITIVE.search(raw):
        raise PublishError(f"疑似数据库、凭证或私密记录，已停止：{path}")


def _files(root):
    chosen=[]
    for name in sorted(FILES):
        f=root/name
        if not os.path.lexists(f):
            continue
        # Checking each component also rejects symlinks to another in-project path.
        if f.resolve()!=f or not f.is_file() or f.is_symlink():
            raise PublishError(f"项目文件须为普通文件且不可跨目录链接：{name}")
        _check_contents(name,f.read_bytes())
        chosen.append(name)
    if not REQUIRED.issubset(chosen):
        raise PublishError("请从完整工程目录运行，缺少："+", ".join(sorted(REQUIRED-set(chosen))))
    return chosen


def _check_routes(root):
    # Do not let local, system or global Git configuration substitute another URL.
    settings=_git(root,"config","--name-only","--get-regexp",
                  r"^(url\..*\.(insteadof|pushinsteadof)|remote\.(https://|git@|ssh://).*)$",
                  codes=(0,1))
    if settings:
        raise PublishError("检测到 Git 地址重写配置，已取消。请在无地址重写的 Git 环境运行。")


def _snapshot(root, chosen):
    _git(root,"init","-b","main",".")
    _git(root,"add","--",*chosen)
    staged=set(_git(root,"ls-files","-z").decode("utf-8").rstrip("\0").split("\0"))
    if staged!=set(chosen):
        raise PublishError("待提交文件与核对列表不同，已停止。")
    _git(root,"-c","user.name=LexiGraph Engineering","-c","user.email=lexigraph@localhost",
         "commit","-m","Import LexiGraph distribution")


def _history(root):
    if _git(root,"symbolic-ref","--quiet","HEAD",codes=(0,1)).strip()!=b"refs/heads/main":
        raise PublishError("请先切换到 main 分支。")
    if _git(root,"status","--porcelain","--untracked-files=no"):
        raise PublishError("已跟踪文件有未提交的变动。请人工核对并提交或使用原始完整包。")
    if _git(root,"rev-parse","--is-shallow-repository").strip()!=b"false":
        raise PublishError("无法检查浅克隆的完整历史，请使用完整仓库。")
    head=_git(root,"rev-parse","--verify","refs/heads/main^{commit}").strip().decode("ascii")
    _check_contents("提交说明",_git(root,"log","--format=%B",head))
    trees = list(dict.fromkeys(_git(root,"log","--format=%T",head).decode("ascii").splitlines()))
    blobs = {}
    for n,tree in enumerate(trees):
        paths=set()
        for entry in _git(root,"ls-tree","-rz",tree).split(b"\0"):
            if not entry:
                continue
            hdr,rawname=entry.split(b"\t",1)
            mode,kind,key=hdr.split()
            name=rawname.decode("utf-8",errors="replace")
            archived = n > 0 and key in RETIRED.get(name, ())
            if (name not in FILES and not archived) or kind!=b"blob" or mode not in (b"100644",b"100755"):
                raise PublishError("main 历史含未批准的路径或链接。请使用已核对的原始发布包。")
            paths.add(name)
            blobs[key]=name
        if n==0 and not REQUIRED.issubset(paths):
            raise PublishError("main 中缺少核心项目文件，已停止。")
    # Scan each historical blob once, including renamed or later-deleted files.
    payload=_git(root,"cat-file","--batch",pipe=b"\n".join(blobs)+b"\n")
    cursor=0
    for key,name in blobs.items():
        end=payload.index(b"\n",cursor)
        oid,kind,size=payload[cursor:end].split()
        if oid!=key or kind!=b"blob":
            raise PublishError("Git 历史对象异常。")
        start=end+1
        cursor=start+int(size)+1
        _check_contents(name,payload[start:cursor-1])
    return head


def _refs(root,head,tag):
    refs=[head+":refs/heads/main"]
    if tag:
        if not _TAG.fullmatch(tag):
            raise PublishError("标签仅接受 v3.0.0 等已有版本标签。")
        name='refs/tags/'+tag
        ref=_git(root,"rev-parse","--verify",name).strip().decode("ascii")
        _git(root,"merge-base","--is-ancestor",name+"^{commit}",head)
        _check_contents("标签说明",_git(root,"cat-file","-p",ref))
        refs.append(ref+":"+name)
    return refs


def _send(root,url,refs):
    url=destination(url)
    _check_routes(root)
    if _git(root,"ls-remote","--refs","--",url,interactive=True).strip():
        raise PublishError("远端已有分支或标签。请新建空仓库，不要勾选初始化选项。")
    _git(root,"push","--no-follow-tags","--",url,*refs,interactive=True)


def publish(root, url=None, tag=None, check=False, confirm=input):
    root=Path(root).resolve()
    if url is not None:
        url=destination(url)
    if tag and not _TAG.fullmatch(tag):
        raise PublishError("标签仅接受 v3.0.0 等已有版本标签。")
    if not shutil.which("git"):
        raise PublishError("请先安装 Git，并重新打开终端。")
    repo=root/".git"
    if os.path.lexists(repo) and (repo.is_symlink() or not repo.is_dir()):
        raise PublishError("请在独立 Git 仓库或无 .git 的完整解压目录操作。")
    existing=repo.is_dir()
    if existing:
        head=_history(root)
        refs=_refs(root,head,tag)
        print("已核对 main 分支和完整提交历史，当前提交",head[:12])
    else:
        if tag:
            raise PublishError("普通解压目录没有已有标签。请先从 Git bundle 克隆，或省略 --tag。")
        chosen=_files(root)
        print(f"已核对 {len(chosen)} 个发行文件。白名单外的文件均不加入提交。")
    if check:
        print("本地检查通过。未创建提交，未连接远端。")
        return
    if not url:
        url=destination(confirm("请粘贴本人所有的空 Gitee 仓库的克隆地址：").strip())
    print("目标",url)
    print("将推送 main"+(" 和 "+tag if tag else "")+"。仅用于您有权写入的空仓库。")
    if confirm("核对仓库所有者及可见性，确认后输入 PUSH，按回车取消：").strip()!="PUSH":
        print("已取消。")
        return
    if not existing:
        _snapshot(root,chosen)
        head=_history(root)
        refs=_refs(root,head,None)
    _send(root,url,refs)
    print("推送成功。未修改 origin。")


def main(argv=None):
    parser=argparse.ArgumentParser(description="安全发布 LexiGraph 到本人的空 Gitee 仓库")
    parser.add_argument("--url",help="不含口令的 Gitee HTTPS 或 SSH 地址")
    parser.add_argument("--tag",help="同时发送 main 历史中的一个已有版本标签，例如 v3.0.0")
    parser.add_argument("--check","--dry-run",action="store_true",help="只做本地检查，不联网、不提交")
    args=parser.parse_args(argv)
    try:
        publish(ROOT,args.url,args.tag,args.check)
    except (PublishError, OSError, EOFError, KeyboardInterrupt) as exc:
        print("未完成发布。",str(exc),file=sys.stderr)
        return 1
    return 0


if __name__=="__main__":
    raise SystemExit(main())
