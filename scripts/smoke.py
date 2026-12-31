#!/usr/bin/env python3
"""Exercise the real Waitress service and a restart with disposable classroom data.

The service is launched twice in LAN mode on ephemeral ports. Every test request
goes directly to IPv4 loopback, bypassing proxies. No real login is used.
"""
from __future__ import annotations

from contextlib import contextmanager
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
HOST = '127.0.0.1'


class SmokeError(RuntimeError):
    """A safe-to-display test failure that never contains a request or response body."""


def check(ok, name):
    if not ok:
        raise SmokeError(name)


def request(port, route, body=None, expected=200, *, foreign=False, timeout=12):
    """Do not put tokens into URLs, stdout or exception details."""
    conn=HTTPConnection(HOST,port,timeout=timeout)
    headers={'Origin':'https://invalid.example' if foreign else f'http://{HOST}:{port}'}
    try:
        if body is None:
            conn.request('GET','/api/v1/'+route,headers=headers)
        else:
            headers['Content-Type']='application/json; charset=utf-8'
            data=json.dumps(body,ensure_ascii=False,allow_nan=False).encode('utf-8')
            conn.request('POST','/api/v1/'+route,body=data,headers=headers)
        response=conn.getresponse()
        check(response.status==expected,f'{route} expected HTTP {expected}, got {response.status}')
        check(response.getheader('Cache-Control')=='no-store',f'{route} cache policy')
        answer=json.loads(response.read())
        check(isinstance(answer,dict),f'{route} JSON object')
        if expected!=200:
            check('error' in answer,f'{route} error response')
        return answer
    finally:
        conn.close()


@contextmanager
def service(tmp,db,key):
    # Reserve an ephemeral port long enough to pick a free LAN listener.
    with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as sock:
        sock.bind(('0.0.0.0',0))
        port=sock.getsockname()[1]
    env=os.environ.copy()
    env.update(LEXIGRAPH_TEACHER_KEY=key,LEXIGRAPH_PUBLIC_ORIGIN=f'http://{HOST}:{port}',
               PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1')
    command=[sys.executable,'-B',str(ROOT/'run.py'),'--lan','--port',str(port),'--db',str(db)]
    # An isolated log in the disposable directory also lets us detect readiness
    # without guessing a fixed sleep or mixing child diagnostics with credentials.
    with (tmp/'service.log').open('wb') as sink:
        proc=subprocess.Popen(command,cwd=ROOT,env=env,stdin=subprocess.DEVNULL,
                              stdout=sink,stderr=subprocess.STDOUT)
        try:
            deadline=time.monotonic()+75
            mark=f'http://{HOST}:{port}/'.encode()
            while time.monotonic()<deadline:
                check(proc.poll() is None,'server exited before readiness')
                if mark in (tmp/'service.log').read_bytes():
                    try:
                        status=request(port,'health',timeout=2)
                    except (HTTPException,OSError):
                        time.sleep(.15)
                        continue
                    check(status.get('protected') is True and status.get('status')=='ok',
                          'LAN protection or health')
                    check(status.get('senses')==117659 and status.get('pairs')==999,
                          'bundled WordNet or SimLex corpus')
                    break
                time.sleep(.15)
            else:
                raise SmokeError('startup timeout')
            yield port
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=10)


def smoke():
    with tempfile.TemporaryDirectory(prefix='lexigraph-http-') as tmp_name:
        tmp=Path(tmp_name)
        db=tmp/'smoke.sqlite3'
        key=secrets.token_urlsafe(32)
        with service(tmp,db,key) as p:
            print('PASS 1/4  LAN startup, protected health and corpus checks',flush=True)
            spec={'title':'HTTP 盲评测试','seed':42,
                  'pairs':[['dog','cat','n',8.0],['dog','car','n',1.0]]}
            request(p,'class/create',spec,403)
            request(p,'class/create',dict(spec,key=secrets.token_urlsafe(24)),403)
            request(p,'class/create',dict(spec,key=key),403,foreign=True)
            room=request(p,'class/create',dict(spec,key=key))
            teacher={'token':room['teacher_token']}
            def join(alias):
                return {'token':request(p,'class/join',{'code':room['code'],'alias':alias})['student_token']}
            a,b=join('测试甲'),join('测试乙')
            request(p,'class/teacher',a,400)
            request(p,'class/export',b,400)
            request(p,'class/rate',dict(teacher,idx=0,score=5),400)
            request(p,'class/rate',dict(a,idx=1,score=11),400)
            print('PASS 2/4  Create key, origin, student/teacher roles and score range',flush=True)
            for token,values in [(a,[7.0,1.0]),(b,[9.0,3.0])]:
                for i,score in enumerate(values):
                    state=request(p,'class/rate',dict(token,idx=i,score=score))
                    check(state['done']==i+1 and all(not {'gold','mean','n'} & item.keys()
                            for item in state['items']),'blind ratings')
            before=request(p,'class/student',a)
            result=request(p,'class/change',dict(teacher,state='closed'))
            check(result['summary']['complete']==2 and result['summary']['submitted']==4,
                  'completed rating counts')
            check([row['mean'] for row in result['items']]==[8,2] and result['summary']['rho']==1,
                  'teacher statistics')
            request(p,'class/rate',dict(a,idx=1,score=9),400)
            print('PASS 3/4  Two blind raters, means and closed-room write lock',flush=True)
        check(db.is_file(),'temporary database creation')
        # A fresh port avoids relying on immediate address reuse on Windows.
        with service(tmp,db,key) as p:
            check(request(p,'class/student',a)==dict(before,state='closed'),
                  'blind answers and order after restart')
            check(request(p,'class/teacher',teacher)==result,'teacher report after restart')
            request(p,'class/change',dict(teacher,state='released'))
            published=request(p,'class/student',b)
            items=sorted(published['items'],key=lambda x:x['idx'])
            check([(q['gold'],q['mean'],q['n']) for q in items]==[(8,8,2),(1,2,2)],'released results')
            request(p,'class/change',dict(teacher,state='open'),400)
            export=request(p,'class/export',teacher)
            check(len(export['ratings'])==4 and export['state']=='released','teacher export')
    check(not tmp.exists(),'temporary directory cleanup')
    print('PASS 4/4  Restart persistence, release, export and cleanup',flush=True)


def main():
    try:
        smoke()
    except SmokeError as exc:
        print('FAIL  '+str(exc),file=sys.stderr)
        return 1
    except Exception as exc:
        # In particular, never display URLs, response fragments or key material.
        print('FAIL  HTTP smoke test stopped ('+type(exc).__name__+')',file=sys.stderr)
        return 1
    return 0


if __name__=='__main__':
    raise SystemExit(main())
