#!/usr/bin/env python3
"""Actual AppKit/WK single-window smoke; run only after the production app is closed."""
import json,os,pathlib,plistlib,shutil,signal,socket,subprocess,time
ROOT=pathlib.Path(__file__).resolve().parents[2]
WORK=ROOT/'work/integration-v029/standalone-smoke'
APP=WORK/'StandaloneSmoke.app'
NODE=pathlib.Path(os.environ.get('WANXIANG_NODE','/Users/mingliaoli/.nvm/versions/node/v22.22.1/bin/node'))

def alive(pid):
    try:os.kill(pid,0);return True
    except ProcessLookupError:return False

def wait_for(fn,timeout=40):
    until=time.monotonic()+timeout
    while time.monotonic()<until:
        value=fn()
        if value:return value
        time.sleep(.15)
    raise AssertionError('Timed out waiting for standalone native smoke')

def events():
    try:return [json.loads(line) for line in (WORK/'events.jsonl').read_text().splitlines()]
    except FileNotFoundError:return []

# Never replace or kill another application's local server.
with socket.socket() as probe:
    if probe.connect_ex(('127.0.0.1',19726))==0:raise SystemExit('Port 19726 is in use. Exit the previous game before this isolated smoke test.')
WORK.mkdir(parents=True,exist_ok=True)
for filename in ['status.json','events.jsonl','result.json','hero-arguments.txt']:(WORK/filename).unlink(missing_ok=True)
subprocess.run(['bash',str(ROOT/'desktop/build-native.sh'),str(APP)],check=True)
plist=APP/'Contents/Info.plist';metadata=plistlib.loads(plist.read_bytes());metadata['CFBundleIdentifier']='com.wanxiangtrial.standalone-smoke';plist.write_bytes(plistlib.dumps(metadata))
runtime=APP/'Contents/Resources/runtime';(runtime/'web/server').mkdir(parents=True,exist_ok=True)
shutil.copy2(NODE,runtime/'node');shutil.copy2(ROOT/'desktop/tests/standalone-smoke-server.mjs',runtime/'web/server/desktop.js');(runtime/'web/package.json').write_text('{"type":"module"}')
hero=APP/'Contents/Resources/HeroAdventure/WanxiangHero.app/Contents';(hero/'MacOS').mkdir(parents=True,exist_ok=True)
(hero/'Info.plist').write_bytes(plistlib.dumps({'CFBundleIdentifier':'com.wanxiangtrial.hero-smoke','CFBundleExecutable':'HeroSmoke','CFBundlePackageType':'APPL'}))
executable=hero/'MacOS/HeroSmoke'
source=WORK/'HeroSmoke.c'
source.write_text('#include <stdio.h>\n#include <unistd.h>\nint main(int argc,char**argv){FILE*f=fopen('+json.dumps(str(WORK/'hero-arguments.txt'))+',"w");if(!f)return 1;for(int i=1;i<argc;i++)fprintf(f,"%s\\n",argv[i]);fclose(f);sleep(1);return 0;}\n')
subprocess.run(['xcrun','clang','-target','arm64-apple-macos13',str(source),'-o',str(executable)],check=True)
subprocess.run(['codesign','--force','--deep','--sign','-',str(APP)],check=True)
host=None;node_pid=None
try:
    visits=[]
    for iteration in range(2):
        start=len(events())
        with (WORK/f'host-{iteration}.log').open('w') as log:
            host=subprocess.Popen([str(APP/'Contents/MacOS/WanxiangRTS'),'--standalone','--status-file',str(WORK/'status.json')],stdout=log,stderr=log)
            wait_for(lambda:host.poll() is not None or any(e.get('event')=='error' for e in events()[start:]))
            current=events()[start:]
            assert not [e for e in current if e.get('event')=='error'],current
            assert host.wait(5)==0,'Standalone main process did not exit cleanly'
        server=next(e for e in current if e['event']=='server');node_pid=server['nodePid'];wait_for(lambda:not alive(node_pid),8)
        ready=next(e for e in current if e['event']=='ready');visits.append(ready['visits'])
        assert ready['width']>=900 and ready['height']>=600 and ready['webgl2'] and ready['moduleWorker'],ready
        routes=[e for e in current if e['event']=='route'];assert len(routes)==8,routes
        identity={(e['native']['windowNumber'],e['native']['presentationID']) for e in [ready,*routes,next(e for e in current if e['event']=='hero-return')]}
        assert len(identity)==1 and next(iter(identity))[1],('RTS navigation or hero return replaced window/WebView',identity)
        assert all(e['native'].get('message')=='route:'+e['entry'] for e in routes),routes
        assert any(e['event']=='hero-return' and e['visible'] for e in current),'Hero did not restore main view'
        assert (WORK/'hero-arguments.txt').read_text().splitlines()==['--','--hero-adventure'],'Legacy hero launched with incorrect arguments'
        assert any(e['event']=='prepared' and e['saved']=='saved-before-exit' for e in current),'Quit skipped saving'
        assert server['parentPid']==host.pid,'Node watchdog did not follow main native process'
    assert visits[1]==visits[0]+1,'Standalone application lost persistent WebKit data after restart'
    report={'ok':True,'checks':['standalone lobby injection','WebGL2 readback and module Worker','visible initial content','one NSWindow and one WKWebView across eight routes','legacy hero launched only on explicit request','hero returns to original window/WebView','save completed before exit','Node follows native ownership and exits','persistent WebKit data across main-app restarts'],'events':events()}
    (WORK/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False))
except Exception as error:
    (WORK/'result.json').write_text(json.dumps({'ok':False,'reason':str(error),'events':events()},ensure_ascii=False,indent=2));raise
finally:
    if host and host.poll() is None:host.terminate();host.wait(5)
    if node_pid and alive(node_pid):os.kill(node_pid,signal.SIGTERM)
