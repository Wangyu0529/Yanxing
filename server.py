"""Local dashboard. Only /web assets are public. Optional LAN access requires explicit pairing."""
import argparse, base64, datetime, hmac, ipaddress, json, mimetypes, os, re, secrets
import subprocess, threading
from http.cookies import SimpleCookie
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from tools.meals_common import valid_estimate

ROOT=Path(__file__).resolve().parent
WEB=ROOT/'web'
INBOX=ROOT/'我的餐照'
DEMO_HISTORY=ROOT/'demo/history.json'
PORT=18361
ID=re.compile(r'[a-f0-9]{32}')
FILES={'index.html','icon.png','style.css','app.js','data.js','qr.js','icons.js','app.webmanifest','mark.svg','lake.svg','LICENSES.txt'}
lock=threading.RLock()
pair=None
remote=None

def lan_ip():
    for name in ('en0','en1','en2','en3','bridge100'):
        r=subprocess.run(['/usr/sbin/ipconfig','getifaddr',name],capture_output=True,text=True)
        addr=r.stdout.strip()
        if addr and ipaddress.ip_address(addr).is_private: return addr
    raise ValueError('未找到局域网，请先连接个人热点或可信 Wi-Fi')

def pairing(start):
    global pair,remote
    with lock:
        if start and not pair:
            addr=lan_ip()
            port=PORT+1
            remote=ThreadingHTTPServer((addr,port),Handler)
            remote.is_phone=True
            pair={'base':f'http://{addr}:{port}','key':secrets.token_hex(20)}
            threading.Thread(target=remote.serve_forever,daemon=True).start()
        if not start and pair:
            old=remote
            pair=remote=None
            old.shutdown()
            old.server_close()
        return pair

def receive(item):
    ident=item.get('id','')
    if not ID.fullmatch(ident): raise ValueError('餐次 ID 无效')
    day=datetime.date.fromisoformat(item['date']).isoformat()
    if item['slot'] not in ['早餐','午餐','晚餐','加餐','饮料']: raise ValueError('餐次类型无效')
    photo=item.get('image','')
    content=b''
    if photo:
        fmt='data:image/jpeg;base64,'
        if not photo.startswith(fmt): raise ValueError('仅支持 JPEG 照片')
        content=base64.b64decode(photo[len(fmt):],validate=True)
        if not content.startswith(b'\xff\xd8\xff') or len(content)>3_500_000: raise ValueError('请换一张较小的照片')
    desc=str(item.get('desc',''))[:700]
    if not desc and not content: raise ValueError('缺少餐照或说明')
    folder=INBOX/'待分析'/day/ident
    meta=dict(id=ident,date=day,slot=item['slot'],desc=desc,photo='餐照.jpg' if content else None)
    with lock:
        folder.mkdir(parents=True,exist_ok=True,mode=0o700)
        note=folder/'餐次.json'
        if note.exists():
            if json.loads(note.read_text())!=meta: raise ValueError('记录已存在，请重新保存')
            return
        if content: (folder/'餐照.jpg').write_bytes(content)
        note.with_suffix('.tmp').write_text(json.dumps(meta,ensure_ascii=False,indent=2))
        note.with_suffix('.tmp').replace(note)

def results(ids):
    if not isinstance(ids,list) or len(ids)>500: raise ValueError('请分批读取')
    data={}
    for ident in ids:
        if not ID.fullmatch(ident): raise ValueError('无效的餐次 ID')
        p=INBOX/'分析结果'/(ident+'.json')
        if not p.is_file(): continue
        obj=json.loads(p.read_text())
        data[ident]=valid_estimate(obj)
    return data

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def setup(self):
        super().setup()
        self.connection.settimeout(15)
    def send(self,obj,status=200,mime='application/json'):
        body=obj if isinstance(obj,bytes) else json.dumps(obj,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',mime)
        if getattr(self,'session_key',None):
            self.send_header('Set-Cookie','yx='+self.session_key+'; Path=/; HttpOnly; SameSite=Strict')
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def trusted(self,post=False):
        host='%s:%s'%self.server.server_address
        return self.headers.get('Host')==host and (not post or self.headers.get('Origin','http://'+host)=='http://'+host)
    def do_GET(self):
        if not self.trusted(): return self.send({},403)
        if self.server.is_phone:
            session = pair
            if not session: return self.send({},403)
            jar=SimpleCookie()
            jar.load(self.headers.get('Cookie',''))
            auth=parse_qs(urlparse(self.path).query).get('auth',[''])[0]
            if auth.isascii() and hmac.compare_digest(auth,session['key']):
                self.session_key=auth
            elif 'yx' not in jar or not jar['yx'].value.isascii() or not hmac.compare_digest(jar['yx'].value,session['key']):
                return self.send('请在 Mac 上重新打开连接手机并扫描二维码。',403)
        f=urlparse(self.path).path[1:] or 'index.html'
        if f not in FILES: return self.send({},404)
        mt='text/javascript' if f.endswith('.js') else mimetypes.guess_type(f)[0] or 'application/octet-stream'
        self.send((WEB/f).read_bytes(),mime=mt)
    def do_POST(self):
        phone=self.server.is_phone
        if not self.trusted(True) or self.headers.get('Content-Type')!='application/json':return self.send({},403)
        session=pair
        token=self.headers.get('X-Yanxing','')
        if phone and (not session or not token.isascii() or not hmac.compare_digest(token,session['key'])):
            return self.send({'error':'配对已结束，请重新扫描 Mac 的连接码'},403)
        try:
            n=int(self.headers.get('Content-Length',0))
            if n<=0 or n>5_000_000: return self.send({'error':'文件过大'},413)
            body=json.loads(self.rfile.read(n))
            if not isinstance(body,dict):raise ValueError('数据无效')
            if self.path=='/meal':
                receive(body)
                return self.send({'ok':True})
            if self.path=='/results': return self.send(results(body['ids']))
            if phone:return self.send({},404)
            if self.path=='/offlineResults':
                ids=[f.stem for f in sorted((INBOX/'分析结果').glob('*.json')) if ID.fullmatch(f.stem)]
                reply={}
                for pos in range(0,len(ids),500):reply.update(results(ids[pos:pos+500]))
                return self.send(reply)
            if self.path=='/history':return self.send(DEMO_HISTORY.read_bytes())
            if self.path=='/pair':return self.send(pairing(body['start']) if 'start' in body else pair)
            if self.path=='/folder':
                subprocess.Popen(['/usr/bin/open',str(INBOX/'待分析')])
                return self.send({'ok':True})
            self.send({},404)
        except (KeyError,TypeError,AttributeError,ValueError,OSError) as e:
            self.send({'error':str(e) if isinstance(e,ValueError) else '请检查待分析目录、网络或服务端口'},400)
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--open',action='store_true')
    parser.add_argument('--port',type=int,default=PORT)
    args=parser.parse_args()
    os.umask(0o077)
    PORT=args.port
    url='http://127.0.0.1:'+str(PORT)+'/'
    for f in ('待分析','分析结果'): (INBOX/f).mkdir(parents=True,exist_ok=True)
    try: server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    except OSError:
        import urllib.request
        if args.open and b'icons.js' in urllib.request.urlopen(url,timeout=2).read():
            subprocess.Popen(['/usr/bin/open',url])
            raise SystemExit()
        raise
    server.is_phone=False
    print('燕行已启动',url,'\n保留这个窗口。按 Control + C 关闭服务。',flush=True)
    if args.open: subprocess.Popen(['/usr/bin/open',url])
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:
        pairing(False)
        server.server_close()
