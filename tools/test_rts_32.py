#!/usr/bin/env python3
"""32 separate real UDP peers plus a rejected 33rd connection; no fake roster."""
from pathlib import Path
import argparse,json,socket,subprocess,time
root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--pack');parser.add_argument('--native-host',action='store_true');args=parser.parse_args()
out=root/'work/rts-v025'/(('network32-packed' if args.pack else 'network32')+('-native' if args.native_host else ''));out.mkdir(parents=True,exist_ok=True)
with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
base=['/Applications/Godot.app/Contents/MacOS/Godot','--headless','--path',str(root/'game')]
if args.pack:base+=['--main-pack',args.pack]
base+=['--script',str(root/'tests/rts/test_network_32.gd'),'--',f'--port={port}']
processes=[];files=[];start=time.monotonic()
def launch(role,index):
    path=out/f'{index:02d}-{role}.log';log=path.open('w');files.append(log)
    cmd=[arg for arg in base if not (arg=='--headless' and args.native_host and role=='host')]+[f'--role={role}',f'--index={index}',f'--output={out}/{index:02d}-{role}.json',f'--shots={out}',f'--profile=user://rts32_{index}_qa.json']
    child=subprocess.Popen(cmd,stdout=log,stderr=subprocess.STDOUT);processes.append((role,index,child,path))
    return path
def wait_marker(path,marker,timeout):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        if marker in path.read_text():return True
        if processes[0][2].poll() is not None:return False
        time.sleep(.1)
    return False
try:
    hostlog=launch('host',0)
    if not wait_marker(hostlog,'HOST_READY',15):raise RuntimeError('host startup failed')
    for i in range(1,32):launch('guest',i);time.sleep(.15)
    if not wait_marker(hostlog,'HOST_FULL',80):raise RuntimeError('32 peers did not join')
    launch('extra',32)
    deadline=time.monotonic()+100
    while any(p.poll() is None for _,_,p,_ in processes) and time.monotonic()<deadline:time.sleep(.2)
finally:
    for _,_,child,_ in processes:
        if child.poll() is None:child.kill()
        child.wait()
    for f in files:f.close()
records=[]
for role,index,child,path in processes:
    lines=path.read_text().splitlines();saved=out/f'{index:02d}-{role}.json'
    record=json.loads(saved.read_text()) if saved.exists() else dict(role=role,index=index,checks=0,failures=['missing result'])
    record['exit']=child.returncode;record['errors']=[line for line in lines if 'ERROR:' in line or 'FAIL:' in line]
    records.append(record)
report=dict(seconds=round(time.monotonic()-start,2),port=port,packed=bool(args.pack),native_host=args.native_host,process_count=len(records),checks=sum(r['checks'] for r in records),failures=sum(bool(r['exit'] or r['errors'] or r['failures']) for r in records),peers=records)
(out/'results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps({k:v for k,v in report.items() if k!='peers'},ensure_ascii=False),flush=True)
for r in records:
    if r['errors'] or r['failures'] or r['role']=='host':print(json.dumps(r,ensure_ascii=False),flush=True)
raise SystemExit(int(report['failures']!=0 or len(records)!=33))
