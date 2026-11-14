import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {gunzipSync} from 'node:zlib';
import {createRTSServer,DESKTOP_WEB_ORIGIN} from '../server/rts-server.js';
import {createJSONResponder,negotiateJSONEncoding} from '../server/json-response.js';
import {NetworkClient} from '../src/rts/network-client.js';

function request(app,path,headers={}){return new Promise((resolve,reject)=>{const req=http.get({host:'127.0.0.1',port:app.address().port,path,headers},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>{const bytes=Buffer.concat(chunks),text=res.headers['content-encoding']==='gzip'?gunzipSync(bytes).toString():bytes.toString();resolve({status:res.statusCode,headers:res.headers,bytes,text,data:text?JSON.parse(text):null});});res.on('error',reject);});req.on('error',reject);});}
async function fixture(t){
 const app=createRTSServer({port:0});await app.start();t.after(()=>app.close());const baseUrl=`http://127.0.0.1:${app.address().port}`,clients=Array.from({length:5},()=>new NetworkClient({baseUrl,storage:null,pollMs:60000}));t.after(()=>clients.forEach(c=>c.disconnect()));const [host,enemy,ally,a,b]=clients;
 await host.create({maxPlayers:3,teamMode:'teams',sharedControl:true});await enemy.join({roomId:host.roomId});await ally.join({roomId:host.roomId});await a.spectate({roomId:host.roomId});await b.spectate({roomId:host.roomId});await enemy.ready();await ally.ready();await host.start();const room=app.rooms.get(host.roomId);room.sim.wallet=[1234,2468,4321];room.sim.result='draw';app.advance();
 const path=client=>`/api/rts/rooms/${host.roomId}/state?token=${client.token}&after=-1`;return{app,clients,room,path};
}

test('gzip negotiation honors absent headers, wildcard, explicit exclusions and identity preference',()=>{
 for(const value of [undefined,'','br','gzip;q=0','gzip;q=0, *;q=1','gzip ; q=0, *;q=1','gzip;q=0.2, identity;q=1','gzip;q=invalid'])assert.equal(negotiateJSONEncoding(value).encoding,'identity',String(value));
 for(const value of ['gzip','br, gzip','GZip;q=1','*;q=0.5','gzip;q=1, identity;q=0'])assert.equal(negotiateJSONEncoding(value).encoding,'gzip',value);
 for(const value of ['identity;q=0','gzip;q=0, identity;q=0','*;q=0'])assert.equal(negotiateJSONEncoding(value).encoding,null,value);
});

test('real HTTP state negotiates gzip, retains Origin and Accept-Encoding Vary, and supports identity clients',async t=>{
 const {app,clients,path}=await fixture(t),p=path(clients[0]),gzip=await request(app,p,{'accept-encoding':'gzip',origin:DESKTOP_WEB_ORIGIN});
 assert.equal(gzip.status,200);assert.equal(gzip.headers['content-encoding'],'gzip');assert.equal(Number(gzip.headers['content-length']),gzip.bytes.length);assert.equal(gzip.headers['access-control-allow-origin'],DESKTOP_WEB_ORIGIN);assert.match(gzip.headers.vary,/Origin/);assert.match(gzip.headers.vary,/Accept-Encoding/);assert.ok(gzip.bytes.length<Buffer.byteLength(gzip.text)*.4);assert.equal(gzip.data.snapshot.state.wallet[0],1234);
 for(const headers of [{},{'accept-encoding':'identity'},{'accept-encoding':'gzip;q=0, *;q=1'}]){const identity=await request(app,p,headers);assert.equal(identity.headers['content-encoding'],undefined);assert.equal(identity.text,gzip.text);assert.match(identity.headers.vary,/Accept-Encoding/);assert.equal(Number(identity.headers['content-length']),Buffer.byteLength(identity.text));}
 const unacceptable=await request(app,p,{'accept-encoding':'gzip;q=0, identity;q=0'});assert.equal(unacceptable.status,406);assert.equal(unacceptable.bytes.length,0);
 // Fetch/NetworkClient automatically decompress without a client protocol change.
 const decoded=await clients[0].request(`/rooms/${clients[0].roomId}/state?token=${clients[0].token}`);assert.equal(decoded.snapshot.state.wallet[0],1234);
});

test('serialized/gzip state is cached per authenticated player and reused across observers without tokens or private wallets',async t=>{
 const {app,clients,path}=await fixture(t),before=app.responseStats();const own=await request(app,path(clients[0]),{'accept-encoding':'gzip'}),again=await request(app,path(clients[0]),{'accept-encoding':'gzip'});assert.deepEqual(again.bytes,own.bytes);
 const ally=await request(app,path(clients[2]),{'accept-encoding':'gzip'});assert.equal(own.data.playerTeam,0);assert.equal(ally.data.playerTeam,2);assert.deepEqual(own.data.snapshot.state.wallet,[1234,0,0]);assert.deepEqual(ally.data.snapshot.state.wallet,[0,0,4321]);
 const [watcherA,watcherB]=await Promise.all([request(app,path(clients[3]),{'accept-encoding':'gzip'}),request(app,path(clients[4]),{'accept-encoding':'gzip'})]);assert.deepEqual(watcherA.bytes,watcherB.bytes);assert.equal(watcherA.data.playerTeam,null);assert.deepEqual(watcherA.data.snapshot.state.wallet,[0,0,0]);assert.equal(watcherA.data.token,undefined);for(const client of clients)assert.equal(watcherA.text.includes(client.token),false);
 const after=app.responseStats();assert.equal(after.serializations-before.serializations,3);assert.equal(after.compressions-before.compressions,3);assert.equal(after.cacheHits-before.cacheHits,2);assert.equal(after.gzipHits-before.gzipHits,2);assert.equal(after.entries,3);
});

test('a new room revision invalidates encoded data and cache identity includes the acknowledged command sequence',async t=>{
 const {app,clients,room,path}=await fixture(t),first=await request(app,path(clients[0]),{'accept-encoding':'gzip'});assert.equal(app.responseStats().entries,1);
 // A command may be accepted between ticks: its sequence must not be stale.
 room.players[0].lastSequence=7;const accepted=await request(app,path(clients[0]),{'accept-encoding':'gzip'});assert.equal(accepted.data.nextSequence,7);assert.equal(accepted.data.revision,first.data.revision);assert.equal(app.responseStats().entries,2);
 room.sim.wallet[0]=999;room.status='running';app.advance();assert.equal(app.responseStats().entries,0);const next=await request(app,path(clients[0]),{'accept-encoding':'gzip'});assert.ok(next.data.revision>first.data.revision);assert.equal(next.data.snapshot.state.wallet[0],999);assert.notDeepEqual(next.bytes,first.bytes);
 // Leaving/removing the room must release its response buffers immediately.
 await clients[0].leave();assert.equal(app.responseStats().entries,0);
});

function fakeResponse(){return{headers:{},destroyed:false,writableEnded:false,getHeader(key){return this.headers[key];},setHeader(key,value){this.headers[key]=value;},writeHead(status,headers){this.status=status;Object.assign(this.headers,headers);},end(body){this.body=body;this.writableEnded=true;}};}
test('response cache has bounded count/bytes, expires, clears room scope and does not resurrect expired async compression',async()=>{
 const response=createJSONResponder({maxEntries:2,maxBytes:8192,ttlMs:1000}),identity={headers:{}},gz={headers:{'accept-encoding':'gzip'}};for(let i=0;i<3;i++)await response.send(identity,fakeResponse(),200,()=>({id:i,text:'x'.repeat(1024)}),{key:`a:${i}`,scope:'a'});assert.equal(response.stats().entries,2);assert.ok(response.stats().cachedBytes<=8192);assert.ok(response.stats().evictions>0);response.clearScope('a');assert.equal(response.stats().cachedBytes,0);
 const pending=response.send(gz,fakeResponse(),200,()=>({text:'z'.repeat(4096)}),{key:'pending',scope:'a'});response.clearScope('a');await pending;assert.equal(response.stats().entries,0);assert.equal(response.stats().cachedBytes,0);assert.equal(response.stats().pendingJobs,0);await response.send(identity,fakeResponse(),200,()=>({text:'expires'}),{key:'expires',scope:'b'});response.prune(Date.now()+2000);assert.equal(response.stats().entries,0);response.close();
});


test('async gzip work is bounded and concurrent requests for one state reuse the same compression',async()=>{
 const responses=createJSONResponder({maxCompressionJobs:1}),req={headers:{'accept-encoding':'gzip'}},one=fakeResponse(),same=fakeResponse(),busy=fakeResponse();let builds=0;const make=()=>{builds++;return{text:'x'.repeat(256*1024)};};
 const a=responses.send(req,one,200,make,{key:'a',scope:'room'}),b=responses.send(req,same,200,make,{key:'a',scope:'room'});assert.equal(responses.stats().pendingJobs,1);await responses.send(req,busy,200,make,{key:'b',scope:'room'});assert.equal(busy.status,503);assert.equal(busy.headers['retry-after'],'1');assert.equal(JSON.parse(busy.body.toString()).ok,false);await Promise.all([a,b]);assert.equal(builds,2);assert.deepEqual(one.body,same.body);assert.equal(one.headers['content-encoding'],'gzip');assert.equal(responses.stats().compressions,1);assert.equal(responses.stats().pendingJobs,0);responses.close();assert.equal(responses.stats().cachedBytes,0);
});
