#!/usr/bin/env python3
from pathlib import Path
import json,socket,subprocess,time
root=Path(__file__).resolve().parents[1];out=root/'work/rts-v025/network-edges';out.mkdir(parents=True,exist_ok=True)
results=[]
for scenario in ['version','full','guest_drop','host_drop','load_timeout','unreachable']:
    with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
    roles=['guest'] if scenario=='unreachable' else ['host','guest','extra'] if scenario=='full' else ['host','guest']
    procs=[];logs=[]
    try:
        for role in roles:
            path=out/f'{scenario}-{role}.log';log=path.open('w');logs.append(log)
            cmd=['/Applications/Godot.app/Contents/MacOS/Godot','--headless','--path',str(root/'game'),'--script',str(root/'tests/rts/test_network_edges.gd'),'--',f'--role={role}',f'--scenario={scenario}',f'--port={port}',f'--profile=user://rts_edge_{role}_qa.json']
            procs.append(subprocess.Popen(cmd,stdout=log,stderr=subprocess.STDOUT))
            marker='HOST_READY' if role=='host' else 'GUEST_READY'
            if role=='host' or (scenario=='full' and role=='guest'):
                deadline=time.monotonic()+12
                while marker not in path.read_text() and time.monotonic()<deadline:
                    if procs[-1].poll() is not None:break
                    time.sleep(.05)
        deadline=time.monotonic()+35
        while any(p.poll() is None for p in procs) and time.monotonic()<deadline:time.sleep(.1)
    finally:
        for p in procs:
            if p.poll() is None:p.kill()
            p.wait()
        for f in logs:f.close()
    for role,p in zip(roles,procs):
        lines=(out/f'{scenario}-{role}.log').read_text().splitlines()
        record=dict(scenario=scenario,role=role,exit=p.returncode,errors=[x for x in lines if 'ERROR:' in x or 'FAIL:' in x],summary=next((x for x in lines if x.startswith('RTS_NETWORK_EDGE ')),''));results.append(record);print(json.dumps(record,ensure_ascii=False),flush=True)
    (out/'results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
raise SystemExit(int(any(x['exit'] or x['errors'] or not x['summary'] for x in results)))
