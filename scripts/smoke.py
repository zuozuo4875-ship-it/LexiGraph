#!/usr/bin/env python3
"""Launch Waitress in local and LAN modes and test both over IPv4 loopback."""
from __future__ import annotations

from contextlib import contextmanager
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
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


def request(port, route, body=None, expected=200, *, foreign=False, timeout=12, host=None):
    """Always connect to loopback, including when testing a different Host header."""
    conn=HTTPConnection(HOST,port,timeout=timeout)
    headers={'Origin':'https://invalid.example' if foreign else f'http://{HOST}:{port}'}
    if host:
        headers['Host']=host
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
def service(tmp, *, lan=False):
    with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as sock:
        sock.bind(('0.0.0.0' if lan else HOST,0))
        port=sock.getsockname()[1]
    env=os.environ.copy()
    env.update(LEXIGRAPH_PUBLIC_ORIGIN=f'http://{HOST}:{port}',
               PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1')
    command=[sys.executable,'-B',str(ROOT/'run.py'),'--port',str(port)]
    if lan:
        command.append('--lan')
    # Check the ready message before making requests on the ephemeral port.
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
                    check(status.get('status')=='ok', 'service health')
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
        with service(tmp) as p:
            request(p,'health',host='demo.invalid',expected=403)
            catalog=request(p,'catalog')
            check({'health','senses','context','pair','diffusion','benchmark'} <= catalog.keys(),
                  'core endpoints')
            print('PASS 1/4  Local startup, host check and corpus inventory',flush=True)
            args={'target':'bank','text':'Our bank accepts cash deposits and lends money.','pos':'n'}
            request(p,'context',args,403,foreign=True)
            request(p,'context',dict(args,pos='x'),400)
            pred=request(p,'context',args)
            check(pred['prediction']=='depository_financial_institution.n.01','context prediction')
            check('money' in pred['results'][0]['overlap'],'word evidence')
            before=request(p,'benchmark')
            check((before['total'],before['covered'],before['correct'])==(36,35,34),
                  'demonstration benchmark')
            print('PASS 2/4  Origin check, validation, WSD evidence and benchmark',flush=True)
        with service(tmp,lan=True) as p:
            request(p,'health',host='demo.invalid')
            request(p,'context',args,403,foreign=True)
            check(request(p,'context',args)==pred,'context repeatability')
            check(request(p,'benchmark')==before,'benchmark repeatability')
            print('PASS 3/4  LAN startup, origin check and repeatability',flush=True)
            senses=request(p,'senses',{'word':'森林'})['items']
            check(any(item['synset']=='forest.n.01' for item in senses),'Chinese lookup')
            pair=request(p,'pair',{'a':'dog.n.01','b':'cat.n.01'})
            check(pair['distance']==4 and pair['lcs']=='carnivore.n.01','pair similarity')
            walk=request(p,'diffusion',{'word':'forest.n.01'})
            check(walk['results'][0]['synset']=='tree.n.01','diffusion ranking')
    check(not tmp.exists(),'temporary directory cleanup')
    print('PASS 4/4  Sense lookup, pair similarity, diffusion and cleanup',flush=True)


def main():
    try:
        smoke()
    except SmokeError as exc:
        print('FAIL  '+str(exc),file=sys.stderr)
        return 1
    except Exception as exc:
        print('FAIL  HTTP smoke test stopped ('+type(exc).__name__+')',file=sys.stderr)
        return 1
    return 0


if __name__=='__main__':
    raise SystemExit(main())
