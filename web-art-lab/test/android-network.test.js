import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDesktopServer} from '../server/desktop.js';
import {DESKTOP_WEB_ORIGIN} from '../server/rts-server.js';
import {NetworkClient} from '../src/rts/network-client.js';
import {deserializeBattle} from '../src/rts/serialization.js';
import {getMapDefinition} from '../src/rts/maps.js';

const nativeSource=await readFile(new URL('../../android/legion/src/local/wanxiang/legion/LocalAssetServer.java',import.meta.url),'utf8');
const nativePort=Number(nativeSource.match(/\bGAME_PORT\s*=\s*(\d+)\s*;/)?.[1]);
const androidOrigin=`http://127.0.0.1:${nativePort}`;
const storage=()=>{const values=new Map();return{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};};

async function fixture(t){
 // Both listeners are the real packaged PC entrypoints. Port zero isolates the
 // test from the user's running game and still exercises the 0.0.0.0 LAN proxy.
 const service=createDesktopServer({port:0,lanPort:0,networkInterfaces:()=>({en0:[{family:'IPv4',address:'192.168.50.8',internal:false}]})});
 const clients=[];t.after(async()=>{for(const client of clients)client.disconnect();await service.close();});
 const ready=await service.start(),response=await fetch(`${ready.origin}/api/desktop/lan`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${ready.controlToken}`},body:'{}'});
 assert.equal(response.status,200);const enabled=await response.json();assert.equal(enabled.enabled,true);assert.equal(service.proxy.address().address,'0.0.0.0');
 const lan=`http://127.0.0.1:${enabled.port}`,calls=[];
 const androidFetch=async(url,options)=>{
  if(options.method==='POST'){
   const preflight=await fetch(url,{method:'OPTIONS',headers:{origin:androidOrigin,'access-control-request-method':'POST','access-control-request-headers':'content-type'}});
   assert.equal(preflight.status,204,url);assert.equal(preflight.headers.get('access-control-allow-origin'),androidOrigin);assert.equal(preflight.headers.get('access-control-allow-methods'),'GET, POST');assert.equal(preflight.headers.get('access-control-allow-headers'),'content-type');assert.equal(preflight.headers.get('access-control-allow-credentials'),null);
  }
  calls.push({url,method:options.method,credentials:options.credentials,redirect:options.redirect});
  const result=await fetch(url,{...options,headers:{...options.headers,origin:androidOrigin}});
  assert.equal(result.headers.get('access-control-allow-origin'),androidOrigin,url);assert.equal(result.headers.get('set-cookie'),null);return result;
 };
 const client=(mobile=false,saved=null)=>{const value=new NetworkClient({baseUrl:mobile?lan:ready.origin,pollMs:60000,storage:saved,...mobile?{fetchImpl:androidFetch}:{}});clients.push(value);return value;};
 return{service,ready,lan,calls,client};
}

test('Android packaged origin matches the published desktop room CORS contract without widening it',async t=>{
 assert.equal(nativePort,19726);assert.equal(androidOrigin,DESKTOP_WEB_ORIGIN);
 const f=await fixture(t),url=f.lan+'/api/rts/rooms';
 const allowed=await fetch(url,{method:'OPTIONS',headers:{origin:androidOrigin,'access-control-request-method':'POST','access-control-request-headers':'content-type'}});assert.equal(allowed.status,204);assert.equal(allowed.headers.get('access-control-allow-origin'),androidOrigin);
 for(const origin of ['http://127.0.0.1:19729','http://localhost:19726','null','https://untrusted.invalid']){const denied=await fetch(url,{method:'OPTIONS',headers:{origin,'access-control-request-method':'POST','access-control-request-headers':'content-type'}});assert.equal(denied.status,403,origin);assert.equal(denied.headers.get('access-control-allow-origin'),null);}
 const desktopControl=await fetch(f.lan+'/api/desktop/lan',{method:'POST',headers:{origin:androidOrigin,'content-type':'application/json'},body:'{}'});assert.equal(desktopControl.status,404,'phone access never exposes PC native control routes');assert.equal(f.service.app.rooms.size,0);
});

for(const [mapId,fogEnabled]of [['azure-islands',false],['river-crossing',true]]){
 test(`Android joins a PC LAN room, plays and reconnects with ${mapId} / fog=${fogEnabled}`,async t=>{
  const f=await fixture(t),saved=storage(),host=f.client(),phone=f.client(true,saved);
  const created=await host.create({name:'电脑版房主',maxPlayers:32,opening:'standard',mapId,fogEnabled}),roomId=created.room.id;
  const joined=await phone.join({roomId,name:'安卓指挥官'});assert.equal(joined.playerTeam,1);assert.equal(joined.room.mapId,mapId);assert.equal(joined.room.fogEnabled,fogEnabled);assert.equal(joined.room.maxPlayers,32);assert.equal(joined.room.players.length,2);
  await assert.rejects(phone.start(),/仅房主/);await phone.ready();const started=await host.start();assert.equal(started.room.status,'running');assert.equal(started.room.playerCount,2);
  const read=()=>phone.request(`/rooms/${roomId}/state?token=${encodeURIComponent(phone.token)}`),initial=await read(),state=deserializeBattle(initial.snapshot),definition=getMapDefinition(mapId);
  for(const data of [started,initial]){assert.equal(data.room.mapId,mapId);assert.equal(data.room.fogEnabled,fogEnabled);assert.equal(data.snapshot.state.mapId,mapId);assert.equal(data.snapshot.state.fogEnabled,fogEnabled);assert.equal(data.snapshot.state.world.maxX-data.snapshot.state.world.minX,definition.width);assert.equal(data.snapshot.state.world.maxZ-data.snapshot.state.world.minZ,definition.depth);}
  assert.equal(state.units.some(unit=>unit.team===0),!fogEnabled,'fog/no-fog determines which distant enemies reach Android');assert.equal(state.wallet[0],0,'no-fog still keeps enemy finances private');
  const scout=state.units.find(unit=>unit.team===phone.playerTeam&&unit.kind==='scout');assert.ok(scout);const from={x:scout.x,z:scout.z};
  const movement=await phone.command('order',{ids:[scout.id],point:{x:scout.x+5,z:scout.z+6}});assert.equal(movement.ok,true);assert.ok(movement.tick>0);
  let moved;const deadline=Date.now()+2500;
  while(Date.now()<deadline){const current=deserializeBattle((await read()).snapshot);moved=current.units.find(unit=>unit.id===scout.id);if(Math.hypot(moved.x-from.x,moved.z-from.z)>.05)break;await new Promise(resolve=>setTimeout(resolve,30));}
  assert.ok(Math.hypot(moved.x-from.x,moved.z-from.z)>.05,'authoritative simulation advances the Android movement command');
  const deposit=state.oil.find(point=>state.placement('extractor',point,phone.playerTeam).ok);assert.ok(deposit,'starting Android economy has a reachable oil site');
  const construction=await phone.command('build',{kind:'extractor',point:{x:deposit.x,z:deposit.z}});assert.equal(construction.ok,true);assert.ok(Number.isInteger(construction.unitId));
  const authority=f.service.app.rooms.get(roomId).sim,spent=authority.spent[phone.playerTeam];
  const replay=await phone.request(`/rooms/${roomId}/command`,{token:phone.token,sequence:construction.sequence,command:{type:'build',payload:{kind:'extractor',point:{x:deposit.x,z:deposit.z}}}});assert.deepEqual(replay,construction);assert.equal(authority.spent[phone.playerTeam],spent,'retrying a mobile command cannot charge twice');
  const seat=phone.playerTeam,identity=phone.room.players.find(player=>player.team===seat).id,sequence=phone.sequence;phone.disconnect();
  const resumed=f.client(true,saved),reconnected=await resumed.reconnect();assert.equal(reconnected.playerTeam,seat);assert.equal(reconnected.nextSequence,sequence);assert.equal(reconnected.room.players.length,2);assert.equal(reconnected.room.players.find(player=>player.team===seat).id,identity);assert.equal(reconnected.room.mapId,mapId);assert.equal(reconnected.room.fogEnabled,fogEnabled);
  const recovered=deserializeBattle(reconnected.snapshot);assert.equal(recovered.world.mapId,mapId);assert.equal(recovered.fogEnabled,fogEnabled);assert.equal(recovered.spent[seat],spent);assert.ok(recovered.units.find(unit=>unit.id===construction.unitId)?.buildRemaining>0,'construction survives Android reconnect');
  const stop=await resumed.command('stop',{ids:[scout.id]});assert.equal(stop.ok,true);assert.equal(stop.sequence,sequence+1);assert.equal(f.service.app.rooms.size,1);
  assert.ok(f.calls.length>=10);assert.ok(f.calls.every(call=>call.credentials==='omit'&&call.redirect==='error'),'all Android requests retain the cookie-free protocol and reject redirects');assert.ok(f.calls.some(call=>call.url.endsWith('/reconnect')));
 });
}
