import test from 'node:test';
import assert from 'node:assert/strict';
import {NetworkClient,normalizeServerOrigin} from '../src/rts/network-client.js';
import {createRTSServer,DESKTOP_WEB_ORIGIN} from '../server/rts-server.js';

test('server origins accept only explicit HTTP origins and reject hidden credentials or path/query payloads',()=>{
 for(const [input,expected] of [['',''],['  http://192.168.1.8:19727/  ','http://192.168.1.8:19727'],['https://HOST.example:443/','https://host.example'],['http://[::1]:19727','http://[::1]:19727']])assert.equal(normalizeServerOrigin(input),expected);
 for(const input of ['192.168.1.8:19727','file:///tmp/a','javascript:alert(1)','data:text/plain,a','https://user:secret@host','https://host/api','https://host/.','https://host/../','https://host?token=secret','https://host?','https://host#','http://host\\evil','http://ho\nst','https://host/path%2Fmore',{},7])assert.throws(()=>normalizeServerOrigin(input),String(input));
 const client=new NetworkClient({storage:null,baseUrl:'http://old'});client.setServer('http://new/');assert.equal(client.baseUrl,'http://new');client.roomId='ROOM';assert.throws(()=>client.setServer('http://elsewhere'),/先离开/);assert.equal(client.baseUrl,'http://new');
});

test('native remote room CORS permits only the exact embedded origin, GET/POST and content-type, without cookies',async t=>{
 const service=createRTSServer({port:0});await service.start();t.after(()=>service.close());const origin=`http://127.0.0.1:${service.address().port}`,url=origin+'/api/rts/rooms';
 const preflight=await fetch(url,{method:'OPTIONS',headers:{origin:DESKTOP_WEB_ORIGIN,'access-control-request-method':'POST','access-control-request-headers':'content-type'}});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),DESKTOP_WEB_ORIGIN);assert.equal(preflight.headers.get('access-control-allow-methods'),'GET, POST');assert.equal(preflight.headers.get('access-control-allow-headers'),'content-type');assert.equal(preflight.headers.get('access-control-allow-credentials'),null);assert.equal(preflight.headers.get('set-cookie'),null);
 for(const headers of [{origin:'http://evil.invalid','access-control-request-method':'POST'},{origin:'http://localhost:19726','access-control-request-method':'POST'},{origin:DESKTOP_WEB_ORIGIN,'access-control-request-method':'DELETE'},{origin:DESKTOP_WEB_ORIGIN,'access-control-request-method':'POST','access-control-request-headers':'authorization'}]){const denied=await fetch(url,{method:'OPTIONS',headers});assert.equal(denied.status,403);assert.equal(denied.headers.get('access-control-allow-credentials'),null);}
 for(const foreign of ['null','http://evil.invalid','http://127.0.0.1:19726.attacker.invalid']){const denied=await fetch(url,{method:'POST',headers:{origin:foreign,'content-type':'application/json'},body:'{}'});assert.equal(denied.status,403);assert.equal(denied.headers.get('access-control-allow-origin'),null);}
 assert.equal(service.rooms.size,0);
 const same=await fetch(origin+'/api/rts/health',{headers:{origin}});assert.equal(same.status,200);
 const calls=[],nativeFetch=async(url,options)=>{calls.push(options);const response=await fetch(url,{...options,headers:{...options.headers,origin:DESKTOP_WEB_ORIGIN}});assert.equal(response.headers.get('access-control-allow-origin'),DESKTOP_WEB_ORIGIN);return response;};
 const host=new NetworkClient({baseUrl:origin,storage:null,pollMs:60000}),remote=new NetworkClient({baseUrl:origin,storage:null,pollMs:60000,fetchImpl:nativeFetch});t.after(()=>{host.disconnect();remote.disconnect();});const created=await host.create({maxPlayers:2});await remote.join({roomId:created.room.id,name:'Native remote'});await remote.ready();await host.start();const state=await remote.request(`/rooms/${remote.roomId}/state?token=${remote.token}`);assert.equal(state.playerTeam,1);assert.equal(state.snapshot.state.playerCount,2);assert.equal(state.room.players[1].name,'Native remote');assert.ok(calls.every(options=>options.credentials==='omit'&&options.redirect==='error'));
 await assert.rejects(remote.reconnect({roomId:remote.roomId,token:remote.token,baseUrl:'http://elsewhere:19727'}),/先离开/);await remote.leave();remote.setServer('http://elsewhere:19727');assert.equal(remote.baseUrl,'http://elsewhere:19727');
});
