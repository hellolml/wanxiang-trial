import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDesktopServer,watchParent} from '../server/desktop.js';
import {NetworkClient} from '../src/rts/network-client.js';
async function fixture(t){const directory=await mkdtemp(join(tmpdir(),'wanxiang-desktop-')),readyFile=join(directory,'ready.json'),staticDir=join(directory,'public');await mkdir(staticDir);await writeFile(join(staticDir,'index.html'),'desktop-fixture');const service=createDesktopServer({port:0,lanPort:0,staticDir,readyFile,networkInterfaces:()=>({en0:[{family:'IPv4',address:'192.168.50.8',internal:false}],lo0:[{family:'IPv4',address:'127.0.0.1',internal:true}]})});t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});const ready=await service.start();return{service,ready,directory,readyFile};}
const control=(origin,token,body={})=>fetch(`${origin}/api/desktop/lan`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${token}`},body:JSON.stringify(body)});
test('desktop readiness is private; LAN requires its token and never exposes desktop controls through the proxy',async t=>{
 const {service,ready,readyFile}=await fixture(t);assert.equal(ready.version,'0.32');assert.equal(service.proxy,null);assert.equal((await stat(readyFile)).mode&0o777,0o600);assert.deepEqual(JSON.parse(await readFile(readyFile,'utf8')),ready);
 assert.equal((await fetch(ready.origin)).status,200);const health=await(await fetch(`${ready.origin}/api/rts/health`)).json();assert.equal(health.maxPlayers,32);assert.equal(JSON.stringify(health).includes(ready.controlToken),false);
 assert.equal((await control(ready.origin,'wrong')).status,403);assert.equal(service.proxy,null);assert.equal((await fetch(`${ready.origin}/api/desktop/lan`,{headers:{authorization:`Bearer ${ready.controlToken}`}})).status,405);
 const enabled=await(await control(ready.origin,ready.controlToken)).json();assert.equal(enabled.ok,true);assert.deepEqual(enabled.urls,[`http://192.168.50.8:${enabled.port}/`]);const lan=`http://127.0.0.1:${enabled.port}`;assert.equal(await(await fetch(lan)).text(),'desktop-fixture');
 for(const path of ['/api/desktop/lan','/api/desktop/unknown','/%61pi/desktop/lan'])assert.equal((await fetch(lan+path,{method:'POST',headers:{authorization:`Bearer ${ready.controlToken}`},body:'{}'})).status,404);
 assert.equal((await control(ready.origin,ready.controlToken)).status,200);assert.equal(service.proxy.address().port,enabled.port);
 const sameOrigin=await fetch(lan+'/api/rts/rooms',{method:'POST',headers:{origin:lan,'content-type':'application/json'},body:JSON.stringify({name:'Browser LAN',maxPlayers:2})});assert.equal(sameOrigin.status,201);assert.equal((await sameOrigin.json()).room.players[0].name,'Browser LAN');
 const foreign=await fetch(lan+'/api/rts/rooms',{method:'POST',headers:{origin:'http://attacker.invalid','content-type':'application/json','x-forwarded-host':'attacker.invalid'},body:'{}'});assert.equal(foreign.status,403);assert.equal(service.app.rooms.size,1);assert.equal((await fetch(`${lan}/%2e%2e%2foutside-secret`)).status,403);
});
test('occupied desktop port reports failure without reusing or stopping the existing server',async t=>{
 const {service,ready,directory}=await fixture(t),failedFile=join(directory,'failed.json'),other=createDesktopServer({port:service.app.address().port,readyFile:failedFile});await assert.rejects(other.start(),error=>error.code==='EADDRINUSE');const failed=JSON.parse(await readFile(failedFile,'utf8'));assert.equal(failed.ok,false);assert.equal(failed.controlToken,undefined);assert.match(failed.reason,/占用/);assert.equal((await fetch(`${ready.origin}/api/rts/health`)).status,200);
});
test('private readiness cannot be written into static assets, and vanished native parent closes its server once',async()=>{
 assert.throws(()=>createDesktopServer({staticDir:'/tmp/public',readyFile:'/tmp/public/ready.json'}),/outside/);
 let check,cancelled=0,closed=0,alive=true;watchParent(123,async()=>{closed++;},{probe(){if(!alive)throw Object.assign(new Error('gone'),{code:'ESRCH'});},schedule(fn,ms){assert.equal(ms,1000);check=fn;return{unref(){}};},cancel(){cancelled++;}});check();assert.equal(closed,0);alive=false;check();check();await Promise.resolve();assert.equal(closed,1);assert.equal(cancelled,1);
});
test('32 real local/LAN clients share the same authoritative room and returning one player leaves others running',async t=>{
 const {service,ready}=await fixture(t),enabled=await(await control(ready.origin,ready.controlToken)).json(),lan=`http://127.0.0.1:${enabled.port}`,clients=[];
 const client=baseUrl=>{const c=new NetworkClient({baseUrl,pollMs:60000,storage:null});clients.push(c);return c;};t.after(()=>clients.forEach(c=>c.disconnect()));
 const host=client(ready.origin),created=await host.create({name:'desktop',maxPlayers:32,aiCount:0});const others=Array.from({length:31},()=>client(lan));await Promise.all(others.map((c,i)=>c.join({roomId:created.room.id,name:`LAN ${i}`})));await Promise.all(others.map(c=>c.ready(true)));await assert.rejects(others[0].start(),/房主/);const started=await host.start();assert.equal(started.room.playerCount,32);assert.equal(service.app.rooms.size,1);
 // Concurrent joins can be accepted in a different order from the client array.
 const last=others.at(-1),lastTeam=last.playerTeam;assert.equal(new Set(clients.map(c=>c.playerTeam)).size,32);
 const state=await last.request(`/rooms/${created.room.id}/state?token=${last.token}`),unit=state.snapshot.state.units.find(u=>u.team===lastTeam&&u.kind==='scout');assert.ok(unit);assert.equal((await last.command('stop',{ids:[unit.id]})).ok,true);
 const restored=client(lan);await restored.reconnect({roomId:last.roomId,token:last.token,baseUrl:lan,sequence:last.sequence});assert.equal(restored.playerTeam,lastTeam);await host.leave();const after=await restored.request(`/rooms/${created.room.id}/state?token=${restored.token}`);assert.equal(after.room.status,'running');assert.equal(after.room.players.find(p=>p.team===0).eliminated,true);assert.equal(service.app.rooms.size,1);
});
