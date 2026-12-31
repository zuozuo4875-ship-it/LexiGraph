"""Same-origin WSGI adapter with explicit asset and API allowlists."""
from collections import defaultdict, deque
import json
import logging
import os
import threading
import time
from .service import ROOT, Service, API, HTML, VERSION

MAX_BODY = 128 * 1024
ASSETS = {'.css':'text/css','.js':'text/javascript','.json':'application/json',
          '.html':'text/html','.svg':'image/svg+xml','.ico':'image/x-icon'}
LOG = logging.getLogger('lexigraph')


def dumps(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()


def validate_json(binary):
    def bad(_):
        raise ValueError("请使用有限数字")
    try:
        obj=json.loads(binary.decode(),parse_constant=bad)
        if not isinstance(obj,dict):
            raise ValueError("需要 JSON 对象")
        dumps(obj)
        return obj
    except (UnicodeError,RecursionError,ValueError) as e:
        raise ValueError("请检查 UTF-8 编码及 JSON 数据格式") from e


def openapi():
    paths={}
    for route,(method,summary,sample) in API.items():
        op={"summary":summary,"operationId":route.replace('/','_'),
            "responses":{"200":{"description":"结果","content":{"application/json":{"schema":{"type":"object"}}}},
                         "400":{"description":"输入或课堂操作无效"},"403":{"description":"来源或权限错误"}}}
        if method=='POST':
            fields={k:{"type":"string" if isinstance(v,str) else "integer" if type(v)==int else "number"}
                    for k,v in sample.items()}
            if route=='class/create':
                fields.update(key={"type":"string","writeOnly":True},pairs={"type":"array","items":{"type":"array","items":{}}})
            if route=='diffusion':
                fields.update(limit={"type":"integer","minimum":2,"maximum":2500})
            op["requestBody"]={"required":True,"content":{"application/json":{"schema":{"type":"object","properties":fields},"example":sample}}}
        paths['/api/v1/'+route]={method.lower():op}
    return {"openapi":"3.1.0","info":{"title":"LexiGraph API","version":VERSION},"paths":paths}


class App:
    def __init__(self, service: Service, local=True):
        self.service=service
        self.local=local
        self.origin=None if local else os.getenv('LEXIGRAPH_PUBLIC_ORIGIN','').rstrip('/').lower()
        self.lock=threading.Lock()
        self.buckets=defaultdict(deque)
        self.files={'/':ROOT/'web/index.html','/atlas':HTML}
        for path in (ROOT/'web').iterdir():
            if path.is_file() and path.suffix in ASSETS:
                self.files['/assets/'+path.name]=path

    def limited(self, ip, route):
        threshold={'class/create':30,'class/join':200,'diffusion':100,'benchmark':60,
                   'class/export':50}.get(route,1800)
        with self.lock:
            t=time.monotonic()
            if len(self.buckets)>8192:
                for key in list(self.buckets):
                    if self.buckets[key][-1]<t-60:
                        del self.buckets[key]
                if len(self.buckets)>8192 and (ip,route) not in self.buckets:
                    return True
            bucket=self.buckets[ip,route]
            while bucket and bucket[0]<t-60:
                bucket.popleft()
            if len(bucket)>=threshold:
                return True
            bucket.append(t)
            return False

    def __call__(self, env, start):
        path=env.get('PATH_INFO','/')
        method=env.get('REQUEST_METHOD','GET')
        def send(code, body, mime='application/json'):
            if not isinstance(body,bytes):
                body=dumps(body)
            headers=[('Content-Type',mime+'; charset=utf-8'),('Content-Length',str(len(body))),
                     ('Cache-Control','no-store' if path.startswith('/api/') else 'no-cache'),
                     ('X-Content-Type-Options','nosniff'),('X-Frame-Options','DENY'),
                     ('Referrer-Policy','no-referrer'),
                     ('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
                     "script-src 'self' " + ("'unsafe-inline' " if path=='/atlas' else "") +
                     "; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")]
            start(code,headers)
            return [] if method=='HEAD' else [body]

        def error(status,message):
            return send(status,{"error":message})
        try:
            host=env.get('HTTP_HOST','').lower()
            if self.local and host.split(':')[0] not in ('127.0.0.1','localhost'):
                return error("403 Forbidden","此实例只接受本机访问")
            if method in ('GET','HEAD'):
                if path in self.files:
                    file=self.files[path]
                    return send('200 OK',file.read_bytes(),ASSETS[file.suffix])
                if path=='/openapi.json':
                    return send('200 OK',openapi())
                if path=='/api/v1/catalog':
                    return send('200 OK',API)
            if not path.startswith('/api/v1/') or path[8:] not in API:
                return error("404 Not Found","未找到资源")
            route=path[8:]
            if ('GET' if method=='HEAD' else method)!=API[route][0]:
                return error("405 Method Not Allowed","请求方法不匹配")
            user=env.get('REMOTE_ADDR','unknown')
            if self.limited(user,route):
                return error("429 Too Many Requests","请求过于频繁，请稍后再试")
            obj={}
            if method=='POST':
                origin=env.get('HTTP_ORIGIN')
                allowed=self.origin or env.get('wsgi.url_scheme','http')+'://'+host
                if origin and origin.lower()!=allowed:
                    return error("403 Forbidden","仅接受同源请求")
                if env.get('CONTENT_TYPE','').split(';')[0].strip().lower()!='application/json':
                    return error("415 Unsupported Media Type","需要 application/json")
                length=int(env.get('CONTENT_LENGTH') or '0')
                if not 0<length<=MAX_BODY:
                    return error("413 Payload Too Large","请求体为空或超过 128 KiB")
                obj=validate_json(env['wsgi.input'].read(length))
            return send('200 OK',self.service.call(route,obj))
        except PermissionError as e:
            return error('403 Forbidden',str(e))
        except ValueError as e:
            return error('400 Bad Request',str(e)[:250])
        except Exception:
            LOG.exception('request failed on %s',path)
            return error('500 Internal Server Error','服务内部错误，请查看服务端日志')

