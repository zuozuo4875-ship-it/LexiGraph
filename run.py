"""Run the LexiGraph server. No pip, Node.js, or network download needed."""
import argparse
import hashlib
import ipaddress
import os
from pathlib import Path
import secrets
import socket
import sys
import threading
import webbrowser
from server.http import App, Service

ROOT=Path(__file__).resolve().parent


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port',type=int,default=8765)
    parser.add_argument('--lan',action='store_true',help='Listen on all IPv4 interfaces. For a trusted LAN or behind a TLS gateway.')
    parser.add_argument('--open',action=argparse.BooleanOptionalAction,default=False,
                        help='Open the default browser')
    parser.add_argument('--db',type=Path,default=ROOT/'runtime/classroom.sqlite3')
    args=parser.parse_args()
    if not 1<=args.port<=65535:
        parser.error("Port must be between 1 and 65535")
    wheel=ROOT/'vendor/waitress-3.0.2-py3-none-any.whl'
    if hashlib.sha256(wheel.read_bytes()).hexdigest()!='c56d67fd6e87c2ee598b76abdd4e96cfad1f24cacdea5078d382b1f9d7b5ed2e':
        sys.exit('Bundled Waitress checksum mismatch. Restore vendor/ first.')
    sys.path.insert(0,str(wheel))
    from waitress import create_server
    key=os.getenv('LEXIGRAPH_TEACHER_KEY') or None
    if key and (len(key)<12 or len(key)>256 or key!=key.strip()):
        parser.error('Set LEXIGRAPH_TEACHER_KEY to 12-256 characters without surrounding spaces')
    if args.lan and not key:
        key=secrets.token_urlsafe(16)
        print("临时教师创建密钥（请勿转发给学生）",key,flush=True)
    print('正在加载 WordNet 3.0 …',flush=True)
    app=App(Service(args.db,key),local=not args.lan)
    host='0.0.0.0' if args.lan else '127.0.0.1'
    try:
        server=create_server(app,host=host,port=args.port,threads=6,
                             max_request_body_size=150000,channel_timeout=45,expose_tracebacks=False)
    except OSError as exc:
        sys.exit(f'端口无法使用，请尝试 python run.py --port 8877。{exc}')
    url=f'http://127.0.0.1:{args.port}/'
    print('LexiGraph 已就绪',url,' | Ctrl+C 停止服务',flush=True)
    if args.lan:
        print('请在同一可信网络使用本机局域网 IP，学生入口为 /#class。',flush=True)
        try:
            ips=sorted({a for a in socket.gethostbyname_ex(socket.gethostname())[2]
                        if ipaddress.ip_address(a).is_private and not ipaddress.ip_address(a).is_loopback
                        and not ipaddress.ip_address(a).is_link_local})
            for ip in ips:
                print(f'http://{ip}:{args.port}/#class',flush=True)
            if args.open and len(ips)==1:
                url=f'http://{ips[0]}:{args.port}/#class'
        except OSError:
            pass
    if args.open:
        threading.Timer(.4, lambda:webbrowser.open(url)).start()
    try:
        server.run()
    finally:
        server.close()


if __name__=='__main__':
    main()

