"""Run with Python standard library; exercises actual loopback HTTP server."""
import http.client, json, re, subprocess, sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
for disabled in (False,True):
    args=[sys.executable,'-u',str(root/'tools/start_local_server.py'),'--port','0','--open','none','--no-control-prompt']
    if disabled: args.append('--no-control-api')
    p=subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        port=int(re.search(r'127\.0\.0\.1:(\d+)',p.stdout.readline()).group(1)); origin=f'http://127.0.0.1:{port}'
        headers={'Origin':origin,'X-CLI-Control':'1','Content-Type':'application/json'}
        def req(method,path,body=None,h=None):
            c=http.client.HTTPConnection('127.0.0.1',port,timeout=5)
            try:
                c.request(method,path,body=body,headers=h or {}); r=c.getresponse(); return r.status,r.read(),dict(r.getheaders())
            finally:c.close()
        assert req('GET','/index.html')[0]==200
        assert req('GET','/js/config/builtin-commands.json')[0]==200
        for path in ['/tools/start_local_server.py','/docs/original_uploaded_source.html','/js/','/js/../README.md','/js/%2e%2e/README.md']:
            assert req('GET',path)[0]==404,path
        assert req('GET','/index.html',h={'Host':'evil.test'})[0]==404
        assert req('GET','/__server__/status')[0]==405
        assert req('POST','/__server__/command','{"command":"shutdown"}',{'Content-Type':'application/json'})[0]==403
        assert req('POST','/__server__/command','{"command":"status"}',dict(headers,Origin='http://evil.test'))[0]==403
        def post(data):return req('POST','/__server__/command',json.dumps(data),headers)
        if disabled: assert post({'command':'status'})[0]==403; continue
        assert post({'command':'status'})[0]==200
        assert post({'command':'echo','payload':{'x':1}})[0]==200
        assert post({'command':'open','payload':{'mode':[]}})[0]==400
        assert post({'command':'nonsense'})[0]==400
        assert req('POST','/__server__/command','{"command":"echo","payload":{"x":NaN}}',headers)[0]==400
        assert req('POST','/__server__/command','x'*65537,headers)[0]==413
        assert post({'command':'shutdown'})[0]==200
        assert p.wait(timeout=5)==0
    finally:
        if p.poll() is None:p.terminate();p.wait(timeout=5)
print('server HTTP regression checks passed')
