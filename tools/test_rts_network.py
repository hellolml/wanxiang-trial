#!/usr/bin/env python3
"""Two real Godot processes exercise the room UI, orders and authoritative battle."""
from pathlib import Path
import argparse,json,os,socket,subprocess,time
root=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--native',action='store_true');p.add_argument('--pack');args=p.parse_args()
out=root/'work/rts-v025'/('network-native' if args.native else 'network-headless');out.mkdir(parents=True,exist_ok=True)
with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
base=['/Applications/Godot.app/Contents/MacOS/Godot']
if not args.native:base+=['--headless']
base+=['--path',str(root/'game')]
if args.pack:base+=['--main-pack',args.pack]
base+=['--script',str(root/'tests/rts/test_network.gd'),'--',f'--port={port}',f'--shots={out}']
children=[];handles=[];start=time.monotonic()
try:
    for role in ['host','guest']:
        log=(out/(role+'.log')).open('w');handles.append(log)
        children.append(subprocess.Popen(base+[f'--role={role}',f'--profile=user://rts_v025_{role}_qa.json'],stdout=log,stderr=subprocess.STDOUT))
        if role=='host':
            deadline=time.monotonic()+20
            while 'HOST_READY' not in (out/'host.log').read_text() and time.monotonic()<deadline:
                if children[0].poll() is not None:break
                time.sleep(.1)
    while any(x.poll() is None for x in children) and time.monotonic()-start<145:time.sleep(.2)
finally:
    for child in children:
        if child.poll() is None:child.kill()
        child.wait()
    for log in handles:log.close()
results=[]
for role,child in zip(['host','guest'],children):
    lines=(out/(role+'.log')).read_text().splitlines()
    errors=[x for x in lines if 'ERROR:' in x or 'FAIL:' in x or 'SCRIPT ERROR' in x]
    results.append(dict(role=role,exit=child.returncode,errors=errors,summary=next((x for x in lines if x.startswith('RTS_NETWORK ')),'')))
report=dict(seconds=round(time.monotonic()-start,2),port=port,native=args.native,packed=bool(args.pack),peers=results)
(out/'results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False,indent=2))
raise SystemExit(int(any(x['exit'] or x['errors'] or not x['summary'] for x in results)))
