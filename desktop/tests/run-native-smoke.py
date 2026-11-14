#!/usr/bin/env python3
"""Native WKWebView capability + process lifecycle smoke, using an isolated fixture app."""
import json, os, pathlib, plistlib, shutil, signal, subprocess, time
ROOT=pathlib.Path(__file__).resolve().parents[2]
WORK=ROOT/'work/integration-v029/native-smoke'
APP=WORK/'NativeSmoke.app'
NODE=pathlib.Path(os.environ.get('WANXIANG_NODE','/Users/mingliaoli/.nvm/versions/node/v22.22.1/bin/node'))

def wait_for(fn,timeout=30):
    until=time.monotonic()+timeout
    while time.monotonic()<until:
        result=fn()
        if result:return result
        time.sleep(.15)
    raise AssertionError('Timed out waiting for native integration fixture')

def alive(pid):
    try: os.kill(pid,0);return True
    except ProcessLookupError:return False

def read_status():
    try:return json.loads((WORK/'status.json').read_text())
    except (FileNotFoundError,json.JSONDecodeError):return {}

def events():
    try:return [json.loads(line) for line in (WORK/'smoke-events.jsonl').read_text().splitlines()]
    except FileNotFoundError:return []

def control(seq,entry):
    tmp=WORK/'control.tmp';tmp.write_text(json.dumps({'sequence':seq,'action':'open','entry':entry}));tmp.replace(WORK/'control.json')

WORK.mkdir(parents=True,exist_ok=True)
for name in ['status.json','control.json','smoke-events.jsonl','result.json']:
    (WORK/name).unlink(missing_ok=True)
subprocess.run(['bash',str(ROOT/'desktop/build-native.sh'),str(APP)],check=True)
plist=APP/'Contents/Info.plist'
metadata=plistlib.loads(plist.read_bytes());metadata['CFBundleIdentifier']='com.wanxiangtrial.native-smoke';plist.write_bytes(plistlib.dumps(metadata))
runtime=APP/'Contents/Resources/runtime';(runtime/'web/server').mkdir(parents=True,exist_ok=True)
if not (runtime/'node').exists():shutil.copy2(NODE,runtime/'node')
shutil.copy2(ROOT/'desktop/tests/smoke-server.mjs',runtime/'web/server/desktop.js')
(runtime/'web/package.json').write_text('{"type":"module"}')
subprocess.run(['codesign','--force','--deep','--sign','-',str(APP)],check=True)
parent=subprocess.Popen(['/bin/sleep','120'])
log=(WORK/'host.log').open('w')
host=None;node_pid=None
try:
    control(1,'rts')
    host=subprocess.Popen([str(APP/'Contents/MacOS/WanxiangRTS'),'--parent-pid',str(parent.pid),'--control-file',str(WORK/'control.json'),'--status-file',str(WORK/'status.json')],stdout=log,stderr=log)
    wait_for(lambda:read_status().get('state') in ['ready','error'])
    assert read_status()['state']=='ready',read_status()
    wait_for(lambda:read_status().get('state')=='lobby')
    entries=events();assert not [e for e in entries if e.get('event')=='error'],entries
    first=next(e for e in entries if e.get('event')=='capabilities');node_pid=first['nodePid']
    assert alive(node_pid) and host.poll() is None,'Return to lobby stopped a required process'
    assert any(e.get('event')=='prepared' for e in entries),'Return cleanup did not execute'
    control(2,'gallery')
    wait_for(lambda:read_status().get('sequence')==2 and read_status().get('state') in ['ready','error'])
    assert read_status()['state']=='ready',read_status()
    wait_for(lambda:any(e.get('event')=='ready' and e.get('entry')=='gallery' for e in events()))
    second=next(e for e in events() if e.get('event')=='capabilities' and e.get('entry')=='gallery')
    assert second['nodePid']==node_pid,'Returning to lobby restarted the server'
    assert second['visits']==first['visits']+1,'WK persistent data store did not retain localStorage'
    assert second['parentPid']==host.pid,'Node watchdog watches incorrect process'
    parent.terminate();parent.wait(5);host.wait(8);wait_for(lambda:not alive(node_pid),5)
    report={'ok':True,'checks':['WK WebGL2 readback','module Worker ES import','first visible requestAnimationFrame before ready','nonzero visible viewport after loading cover removal','cross-origin HTTP fetch with preflight','native LAN authenticated callback','save/return callback','server survives lobby return','reentry preserves localStorage','helper parent PID propagated to Node','parent death terminates helper and Node'],'events':events()}
    (WORK/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False))
except Exception as error:
    report={'ok':False,'reason':str(error),'status':read_status(),'events':events()}
    (WORK/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    raise
finally:
    if parent.poll() is None:parent.terminate();parent.wait(5)
    if host and host.poll() is None:host.terminate();host.wait(5)
    if node_pid and alive(node_pid):os.kill(node_pid,signal.SIGTERM)
    log.close()
