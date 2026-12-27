import {mapSummary} from '../src/rts/map-picker.js';
import {AI_DIFFICULTIES} from '../src/rts/strategic-ai.js';
import {allianceLabel,allianceColor} from '../src/rts/alliances.js';
import {MAPS,DEFAULT_MAP_ID,getMapDefinition} from '../src/rts/maps.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {normalizeServerOrigin} from '../src/rts/network-client.js';
import {MAX_IMPORT_BYTES} from '../src/rts/checkpoint.js';
import {createDownloadURLs} from '../src/rts/download-urls.js';

// Execute the actual UI orchestration with a small DOM/transport harness. No
// browser rendering or real server is required to exercise late async replies.
const panelSource=readFileSync(new URL('../src/rts/session-panel.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function createSessionPanel','function createSessionPanel');
const controllerSource=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8');
const restartSource=controllerSource.slice(controllerSource.indexOf('async function restartLocal('),controllerSource.indexOf('async function pauseLocal('));

function panelFixture({desktop=null,deferConnect=false,android=false,snapshot=null,androidSave=true,getSave=null,getSaveRecord=null,nativeHost=null,slots=null,restore=()=>{}}={}){
 const elements=new Map(),clients=[],networks=[],notices=[],savedFiles=[],storage=new Map();let leaves=0;
 const element=selector=>{if(!elements.has(selector))elements.set(selector,{value:selector==='#room-capacity'?'2':selector==='#room-ai'?'0':selector==='#room-create-difficulty'?'normal':'',open:false,hidden:false,dataset:{},insertAdjacentHTML(){},textContent:'',innerHTML:'',showModal(){this.open=true;},close(){this.open=false;}});return elements.get(selector);};
 class Client {
  constructor(callbacks){this.callbacks=callbacks;this.baseUrl=callbacks.baseUrl??'';this.roomId=null;clients.push(this);}
  async create(options){this.createdOptions=options;if(deferConnect)await new Promise(resolve=>{this.finishConnect=resolve;});this.roomId=`room-${clients.indexOf(this)}`;this.room={id:this.roomId,status:'lobby',players:[{id:'p',team:0,name:'Commander',ready:false,connected:true}],hostId:'p',maxPlayers:2,aiCount:1};this.callbacks.onState({room:this.room,playerTeam:0});}
  ready(){return new Promise(resolve=>{this.finishReady=()=>{this.callbacks.onState({room:{...this.room,status:'running'},playerTeam:0,snapshot:{time:42}});resolve();};});}
  async join(options){this.joinedOptions=options;await this.create();}
  setServer(origin){if(this.roomId)throw new Error('请先离开');this.baseUrl=normalizeServerOrigin(origin);}
  async leave(){this.roomId=null;this.left=true;}
  disconnect(){this.disconnected=true;}
 }
 const context={MAX_IMPORT_BYTES,indexedDB:slots,createSaveSlots:factory=>factory,createAndroidRoomHost:()=>nativeHost,mapSummary,AI_DIFFICULTIES,allianceLabel,allianceColor,isAndroidClient:()=>false,MAPS,DEFAULT_MAP_ID,getMapDefinition,nextMapId:DEFAULT_MAP_ID,nextFogEnabled:true,document:{body:{insertAdjacentHTML(){}},querySelector:element,querySelectorAll:selector=>selector.startsWith('#lobby-current select')?['#room-start','#room-ready','#room-current-mode','#room-current-shared','#room-current-difficulty','#room-add-ai','#room-remove-ai'].map(element):[]},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},NetworkClient:Client,normalizeServerOrigin,createDownloadURLs,URL,Blob,saveAndroidFile:async(blob,name)=>{savedFiles.push({blob,name});return androidSave;},serializeBattle:s=>s,deserializeBattle:s=>s};vm.createContext(context);vm.runInContext(panelSource,context);
 const panel=context.createSessionPanel({getSim:()=>snapshot,getSave:getSave??(async()=>snapshot),getSaveRecord,restore,onNetwork:(...args)=>networks.push(args),onLeave:()=>leaves++,toast:s=>notices.push(s),desktop,android});
 return{panel,clients,networks,notices,savedFiles,element,storage,context,get leaves(){return leaves;}};
}

test('a late room reply or error cannot revive a departed client or overwrite its replacement',async()=>{
 const f=panelFixture();await f.element('#room-create').onclick();const departed=f.clients[0],waiting=f.element('#room-ready').onclick();
 await f.element('#room-leave').onclick();assert.equal(f.leaves,1);assert.equal(f.panel.online,false);departed.finishReady();await waiting;
 assert.equal(f.networks.length,0);assert.equal(f.panel.room,null);
 const feedback=f.element('#network-feedback').textContent;departed.callbacks.onError(new Error('late disconnect'));assert.equal(f.element('#network-feedback').textContent,feedback);assert.equal(f.notices.length,0);
 await f.element('#room-create').onclick();const current=f.clients[1],currentRoom=f.panel.room;
 departed.callbacks.onState({room:departed.room,playerTeam:0,snapshot:{time:99}});assert.equal(f.panel.room,currentRoom);assert.equal(f.networks.length,0);
 current.callbacks.onState({room:current.room,playerTeam:0,snapshot:{time:7}});assert.equal(f.networks.length,1);assert.equal(f.networks[0][0].time,7);
});

function restartFixture({saved,online=false,sim={time:12}}={}){
 const calls=[],notices=[],context={sim,session:{online,async save(id,quiet){calls.push(['save',id,quiet]);return saved;}},async pauseLocal(){calls.push('pause');},async reset(){calls.push('reset');},toast:s=>notices.push(s)};
 vm.createContext(context);vm.runInContext(restartSource,context);return{calls,notices,restart:()=>context.restartLocal()};
}

test('restart preserves the existing match when its complete backup fails',async()=>{
 const f=restartFixture({saved:false});await f.restart();assert.deepEqual(f.calls,['pause',['save','auto',true]]);assert.match(f.notices[0],/当前对局已保留/);
});

test('restart replaces a match only after a successful backup and does not reset online rooms',async()=>{
 const success=restartFixture({saved:true});await success.restart();assert.deepEqual(success.calls,['pause',['save','auto',true],'reset']);
 const online=restartFixture({saved:true,online:true});await online.restart();assert.deepEqual(online.calls,[]);assert.match(online.notices[0],/先离开房间/);
 const initial=restartFixture({sim:null,saved:false});await initial.restart();assert.deepEqual(initial.calls,['pause','reset']);
});

test('native room UI joins the selected remote origin and locks it until leaving',async()=>{
 const f=panelFixture({desktop:{entry:'rooms'}});f.panel.open();assert.match(f.element('#desktop-server-info').textContent,/本机服务器/);
 f.element('#desktop-server-address').value='http://192.168.1.9:19727/';f.element('#room-code').value='ABCDEF';await f.element('#room-join').onclick();
 const client=f.clients[0];assert.equal(client.baseUrl,'http://192.168.1.9:19727');assert.equal(client.joinedOptions.roomId,'ABCDEF');assert.equal(f.panel.online,true);assert.equal(f.element('#desktop-server-address').disabled,true);assert.equal(f.element('#desktop-enable-lan').disabled,true);assert.match(f.element('#desktop-server-info').textContent,/远端服务器/);
 f.element('#desktop-server-address').value='http://other:19727';f.element('#desktop-server-apply').onclick();assert.match(f.element('#network-feedback').textContent,/先离开/);assert.equal(client.baseUrl,'http://192.168.1.9:19727');
 await f.element('#room-leave').onclick();assert.equal(f.element('#desktop-server-address').disabled,false);f.element('#desktop-server-local').onclick();assert.equal(f.element('#desktop-server-address').value,'');assert.equal(f.element('#desktop-enable-lan').disabled,false);assert.match(f.element('#desktop-server-info').textContent,/本机服务器/);
 f.element('#desktop-server-address').value='http://user:secret@other:19727';await f.element('#room-join').onclick();assert.equal(f.clients.length,1);assert.equal(f.panel.online,false);assert.match(f.element('#network-feedback').textContent,/账号/);
});

test('native return can wait for an in-flight room join and then explicitly release the new seat',async()=>{
 const f=panelFixture({desktop:{entry:'rooms'},deferConnect:true});f.element('#room-code').value='ABCDEF';const joining=f.element('#room-join').onclick();while(!f.clients.length)await Promise.resolve();const client=f.clients[0];assert.equal(f.element('#desktop-server-address').disabled,true);
 let settled=false;const wait=f.panel.settleConnection().then(()=>{settled=true;});await Promise.resolve();assert.equal(settled,false);client.finishConnect();await joining;await wait;assert.equal(f.panel.online,true);await f.panel.leave({reset:false});assert.equal(client.roomId,null);assert.equal(f.panel.online,false);assert.equal(f.leaves,0);
});


test('save and room menus focus their own section and cannot export an uncreated single-player match',async()=>{
 const f=panelFixture({desktop:{entry:'saves'}});f.panel.open('saves');assert.equal(f.element('#session-dialog').dataset.section,'saves');assert.equal(f.element('#session-title').textContent,'作战存档');assert.equal(f.element('#save-export').disabled,true);assert.match(f.element('#save-context').textContent,/读取已有战局/);assert.match(f.element('#save-slots').innerHTML,/data-save="0" disabled/);assert.equal(await f.panel.save('auto',true),false);
 f.panel.open('rooms');assert.equal(f.element('#session-dialog').dataset.section,'rooms');assert.equal(f.element('#session-title').textContent,'联机大厅');assert.equal(f.panel.online,false);assert.equal(f.clients.length,0);
});


test('room creation sends the selected map and fog rule to the host unchanged',async()=>{
 const f=panelFixture();f.element('#room-map').value='azure-islands';f.element('#room-fog').value='off';await f.element('#room-create').onclick();
 assert.equal(f.clients[0].createdOptions.mapId,'azure-islands');assert.equal(f.clients[0].createdOptions.fogEnabled,false);
});


test('Android previews without the native host bridge require an external host',async()=>{
 const f=panelFixture({android:true});f.panel.open('rooms');assert.match(f.element('#desktop-server-info').textContent,/本机／局域网/);
 await f.element('#room-create').onclick();assert.equal(f.clients.length,0);assert.match(f.element('#network-feedback').textContent,/Android 本机/);
 for(const origin of ['', 'http://127.0.0.1:19726','http://localhost:19727','https://appassets.androidplatform.net']){
  f.element('#desktop-server-address').value=origin;await f.element('#room-join').onclick();assert.equal(f.clients.length,0,origin);assert.match(f.element('#network-feedback').textContent,/Android 本机/);
 }
 f.element('#desktop-server-address').value='http://192.168.1.55:19727';f.element('#room-code').value='ANDROID';await f.element('#room-join').onclick();assert.equal(f.clients.length,1);assert.equal(f.clients[0].baseUrl,'http://192.168.1.55:19727');assert.equal(f.clients[0].joinedOptions.roomId,'ANDROID');assert.equal(f.panel.online,true);assert.equal(f.element('#desktop-enable-lan').disabled,true);
});


test('Android can create a remote mixed human and AI room with shared team rules',async()=>{
 const f=panelFixture({android:true});f.element('#desktop-server-address').value='http://192.168.1.55:19727';
 f.element('#room-capacity').value='8';f.element('#room-ai').value='3';f.element('#room-team-mode').value='teams';f.element('#room-map').value=DEFAULT_MAP_ID;
 await f.element('#room-create').onclick();assert.equal(f.panel.online,true);
 const c=f.clients[0];assert.equal(c.baseUrl,'http://192.168.1.55:19727');assert.equal(c.createdOptions.aiCount,3);assert.equal(c.createdOptions.maxPlayers,8);assert.equal(c.createdOptions.teamMode,'teams');assert.equal(c.createdOptions.mapId,'jade-valley');
 assert.match(panelSource,/<div id="room-create-options"[^>]*hidden/);f.element('#room-new').onclick();assert.equal(f.element('#room-create-options').hidden,false);
});


test('Android exports the complete save through the native document picker without blob navigation',async()=>{
 const snapshot={version:7,state:{time:39,mapId:'river-crossing',fogEnabled:false,units:[{id:17}]}};
 const f=panelFixture({android:true,snapshot});await f.element('#save-export').onclick();assert.equal(f.savedFiles.length,1);assert.equal(f.savedFiles[0].name,'万象-军团-v0.32-存档.json');assert.equal(f.savedFiles[0].blob.type,'application/json');assert.deepEqual(JSON.parse(await f.savedFiles[0].blob.text()),snapshot);assert.match(f.element('#save-feedback').textContent,/请选择存档保存位置/);assert.equal(f.element('#save-export').disabled,false);
 const unavailable=panelFixture({android:true,snapshot,androidSave:false});await unavailable.element('#save-export').onclick();assert.match(unavailable.element('#save-feedback').textContent,/无法打开 Android 保存窗口/);assert.equal(unavailable.element('#save-export').disabled,false);
 const empty=panelFixture({android:true});await empty.element('#save-export').onclick();assert.equal(empty.savedFiles.length,0);
});


test('corrupt save slots remain visible but cannot break valid slots or the entire save menu',async()=>{
 const f=panelFixture({snapshot:{state:{time:45}}});
 const prefix='wanxiang.rts06.save.';
 f.storage.set(prefix+'0','{"savedAt":9,"snapshot":{}}');
 f.storage.set(prefix+'1','{partial-json');
 f.storage.set(prefix+'2',JSON.stringify({savedAt:1777000000000,snapshot:{state:{time:120,mapId:'river-crossing',fogEnabled:false}}}));
 f.storage.set(prefix+'auto',JSON.stringify({savedAt:1e100,snapshot:{state:{time:0}}}));
 assert.doesNotThrow(()=>f.panel.open('saves'));
 const html=f.element('#save-slots').innerHTML;
 assert.equal((html.match(/存档损坏/g)??[]).length,3);
 assert.match(html,/data-load="0" disabled/);assert.match(html,/data-load="1" disabled/);assert.match(html,/data-load="auto" disabled/);
 assert.match(html,/九曲河湾/);assert.match(html,/data-load="2" >/);
 assert.equal(await f.panel.save('0'),true);assert.equal(JSON.parse(f.storage.get(prefix+'0')).snapshot.state.time,45);
 assert.equal((f.element('#save-slots').innerHTML.match(/存档损坏/g)??[]).length,2);
});

test('storage quota failure leaves the previous complete save intact and does not report success',async()=>{
 const f=panelFixture({snapshot:{state:{time:45}}}),key='wanxiang.rts06.save.auto',previous=JSON.stringify({savedAt:1,snapshot:{state:{time:20}}});f.storage.set(key,previous);
 f.context.localStorage.setItem=()=>{throw new Error('QuotaExceededError');};
 assert.equal(await f.panel.save('auto'),false);assert.equal(f.storage.get(key),previous);assert.match(f.element('#save-feedback').textContent,/保存失败/);
});

test('worker-encoded records are stored unchanged without serializing the snapshot on the UI thread',async()=>{
 const record=JSON.stringify({savedAt:1777000000000,snapshot:{state:{time:45}}}),timestamps=[];let fallback=0;
 const f=panelFixture({snapshot:{state:{time:45}},getSave:async()=>{fallback++;throw new Error('object save must not be requested');},getSaveRecord:async savedAt=>{timestamps.push(savedAt);return record;}});
 f.context.JSON={parse:JSON.parse,stringify(){throw new Error('main thread stringify must not run');}};
 assert.equal(await f.panel.save('auto',true),true);assert.equal(f.storage.get('wanxiang.rts06.save.auto'),record);assert.equal(fallback,0);assert.equal(timestamps.length,1);assert.ok(Number.isFinite(timestamps[0]));f.panel.dispose();
});

test('encoded save failures never overwrite a valid slot or fall back to blocking object serialization',async()=>{
 for(const kind of ['quota','worker','empty','object']){
  const previous=JSON.stringify({savedAt:1,snapshot:{state:{time:20}}}),key='wanxiang.rts06.save.auto';let fallback=0;
  const f=panelFixture({snapshot:{state:{time:45}},getSave:async()=>{fallback++;return{};},getSaveRecord:async()=>{if(kind==='worker')throw new Error('worker failed');return kind==='empty'?'':kind==='object'?{}:previous;}});f.storage.set(key,previous);
  if(kind==='quota')f.context.localStorage.setItem=()=>{throw new Error('QuotaExceededError');};
  assert.equal(await f.panel.save('auto'),false);assert.equal(f.storage.get(key),previous);assert.equal(fallback,0);assert.match(f.element('#save-feedback').textContent,/保存失败/);f.panel.dispose();
 }
});


test('disposing during join releases its eventual seat instead of restarting an orphan poller',async()=>{
 const f=panelFixture({deferConnect:true});const joining=f.element('#room-join').onclick();while(!f.clients.length)await Promise.resolve();const client=f.clients[0];
 f.panel.dispose();assert.equal(client.disconnected,true);client.finishConnect();await joining;await Promise.resolve();
 assert.equal(client.left,true);assert.equal(client.roomId,null);assert.equal(f.panel.online,false);assert.equal(f.networks.length,0);
});

test('disposing while the pre-network backup is pending cannot launch a new connection',async()=>{
 let finishBackup;const f=panelFixture({snapshot:{state:{time:12}},getSave:()=>new Promise(resolve=>{finishBackup=()=>resolve({state:{time:12}});})});
 const joining=f.element('#room-join').onclick();while(!finishBackup)await Promise.resolve();f.panel.dispose();finishBackup();await joining;
 assert.equal(f.clients.length,0);assert.equal(f.panel.online,false);assert.match(f.element('#network-feedback').textContent,/联机界面已关闭/);
});

const teamSelect=(html,id)=>html.match(new RegExp(`<select[^>]*data-player-team="${id}"[^>]*>`))?.[0];
function customRoom(){return{id:'TEAMS32',status:'lobby',teamMode:'custom',players:[{id:'host',name:'Host',team:0,allianceId:7,ready:true,connected:true},{id:'guest',name:'Guest',team:1,allianceId:2,ready:true,connected:true}],aiPlayers:[{id:'ai:0',name:'电脑 1',team:2,allianceId:7,ready:true,connected:true},{id:'ai:1',name:'电脑 2',team:3,allianceId:31,ready:true,connected:true}],hostId:'host',maxPlayers:4,aiCount:2,observers:[]};}
test('room groups allied humans and AI together and refreshes groups after reassignment',async()=>{
 const f=panelFixture();await f.element('#room-create').onclick();const c=f.clients[0],room=customRoom();
 c.callbacks.onState({room,playerTeam:0});
 const squads=()=>[...f.element('#room-players').innerHTML.matchAll(/<section class="room-squad">(.*?)<\/section>/g)].map(m=>m[1]);
 assert.equal(squads().length,3);
 const allied=squads().find(s=>s.includes('data-player-team="host"'));
 assert.match(allied,/2 席位/);assert.match(allied,/data-player-team="ai:0"/);assert.doesNotMatch(allied,/data-player-team="guest"/);
 room.aiPlayers[0].allianceId=2;c.callbacks.onState({room,playerTeam:0});
 const regrouped=squads().find(s=>s.includes('data-player-team="guest"'));
 assert.match(regrouped,/data-player-team="ai:0"/);assert.doesNotMatch(regrouped,/data-player-team="host"/);
 assert.match(f.element('#room-map-preview').innerHTML,/svg/);
});
test('room UI exposes each human and computer team and sends host AI edits using stable participant IDs',async()=>{
 const f=panelFixture();await f.element('#room-create').onclick();const c=f.clients[0],room=customRoom(),edits=[];c.setTeam=async(...args)=>edits.push(args);c.callbacks.onState({room,playerTeam:0});const html=f.element('#room-players').innerHTML;assert.match(html,/电脑 1/);assert.match(html,/电脑 2/);assert.match(html,/value="31" selected>队伍 32/);assert.doesNotMatch(teamSelect(html,'ai:0'),/disabled/);assert.doesNotMatch(teamSelect(html,'guest'),/disabled/);assert.match(f.element('#room-status').textContent,/3 支队伍/);assert.equal(f.element('#room-start').disabled,false);
 f.element('#room-players').onchange({target:{closest:()=>({value:'31',dataset:{playerTeam:'ai:0'}})}});await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(edits,[[31,'ai:0']]);
 c.callbacks.onState({room:{...room,status:'running'},playerTeam:0});assert.match(teamSelect(f.element('#room-players').innerHTML,'ai:0'),/disabled/);assert.equal(f.element('#room-transfer').hidden,false);assert.match(f.element('#room-transfer-to').innerHTML,/value="2">电脑 1 · 队伍 8/);
});

test('room controls only allow self-team selection for members and lock every participant for observers or running battles',async()=>{
 const f=panelFixture();await f.element('#room-create').onclick();const c=f.clients[0],room=customRoom();c.callbacks.onState({room,playerTeam:1});let html=f.element('#room-players').innerHTML;assert.doesNotMatch(teamSelect(html,'guest'),/disabled/);assert.match(teamSelect(html,'host'),/disabled/);assert.match(teamSelect(html,'ai:0'),/disabled/);assert.equal(f.element('#room-current-mode').disabled,true);
 c.callbacks.onState({room,playerTeam:null});html=f.element('#room-players').innerHTML;for(const id of ['guest','host','ai:0','ai:1'])assert.match(teamSelect(html,id),/disabled/);assert.equal(f.element('#room-start').hidden,true);assert.equal(f.element('#room-ready').hidden,true);
 c.callbacks.onState({room:{...room,teamMode:'ffa'},playerTeam:0});for(const id of ['guest','host','ai:0','ai:1'])assert.match(teamSelect(f.element('#room-players').innerHTML,id),/disabled/);
 const onlyFriends={...room,players:room.players.map(p=>({...p,allianceId:7})),aiPlayers:room.aiPlayers.map(p=>({...p,allianceId:7}))};c.callbacks.onState({room:onlyFriends,playerTeam:0});assert.equal(f.element('#room-start').disabled,true);assert.match(f.element('#room-team-summary').textContent,/两支敌对/);
});


test('pending team changes lock start and preserve selected preset until the server acknowledges it',async()=>{
 const f=panelFixture();await f.element('#room-create').onclick();const c=f.clients[0],room=customRoom();c.callbacks.onState({room,playerTeam:0});let finish;c.setTeam=()=>new Promise(resolve=>finish=resolve);f.element('#room-players').onchange({target:{closest:()=>({value:'31',dataset:{playerTeam:'ai:0'}})}});assert.equal(f.element('#room-start').disabled,true);assert.equal(f.element('#room-current-mode').disabled,true);assert.equal(f.element('#room-current-difficulty').disabled,true);finish();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.element('#room-start').disabled,false);
 const requests=[];c.configure=async options=>requests.push(options);f.element('#room-current-mode').value='teams';await f.element('#room-current-mode').onchange();assert.equal(requests[0].teamMode,'teams');
});

test('room UI manages bot seats and difficulty with host-only controls, capacity and battle locks',async()=>{
 const f=panelFixture();await f.element('#room-create').onclick();const c=f.clients[0],room={...customRoom(),maxPlayers:6,aiDifficulty:'hard'},requests=[];
 c.configure=async options=>requests.push(options);c.callbacks.onState({room,playerTeam:0});
 assert.match(f.element('#room-vacancies').textContent,/2 真人 · 2 人机 · 2 空位/);
 assert.equal(f.element('#room-add-ai').disabled,false);assert.equal(f.element('#room-current-difficulty').value,'hard');
 await f.element('#room-add-ai').onclick();await f.element('#room-remove-ai').onclick();
 f.element('#room-current-difficulty').onchange({target:{value:'easy'}});await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(JSON.parse(JSON.stringify(requests)),[{aiCount:3},{aiCount:1},{aiDifficulty:'easy'}]);
 c.callbacks.onState({room:{...room,maxPlayers:4},playerTeam:0});assert.equal(f.element('#room-add-ai').disabled,true);
 for(const playerTeam of [1,null]){c.callbacks.onState({room,playerTeam});for(const id of ['#room-add-ai','#room-remove-ai','#room-current-difficulty'])assert.equal(f.element(id).disabled,true);}
 c.callbacks.onState({room:{...room,status:'running'},playerTeam:0});for(const id of ['#room-add-ai','#room-remove-ai','#room-current-difficulty'])assert.equal(f.element(id).disabled,true);
});

test('a pending difficulty change retains the edited selection, locks setup and renders the server reply afterward',async()=>{
 const f=panelFixture();await f.element('#room-create').onclick();const c=f.clients[0],room=customRoom();c.callbacks.onState({room,playerTeam:0});
 let finish;c.configure=()=>new Promise(resolve=>finish=()=>{c.callbacks.onState({room:{...room,aiDifficulty:'hard'},playerTeam:0});resolve();});
 f.element('#room-current-difficulty').value='hard';f.element('#room-current-difficulty').onchange({target:{value:'hard'}});
 assert.equal(f.element('#room-current-difficulty').value,'hard');assert.equal(f.element('#room-start').disabled,true);
 finish();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.element('#room-current-difficulty').value,'hard');assert.equal(f.element('#room-start').disabled,false);
});

 test('Android native hosting needs no IP and serializes repeated create presses',async()=>{
 let finish,startCount=0;const host={origin:'',start(){startCount++;return new Promise(resolve=>{finish=()=>{this.origin='http://127.0.0.1:19727';resolve({origin:this.origin,urls:['http://192.168.1.8:19727']});};});},dispose(){},async discover(){return [];}};
 const f=panelFixture({android:true,nativeHost:host});const creating=f.element('#room-create').onclick();await f.element('#room-create').onclick();assert.equal(startCount,1);assert.equal(f.clients.length,0);finish();await creating;assert.equal(f.clients.length,1);assert.equal(f.clients[0].baseUrl,host.origin);assert.equal(f.panel.online,true);
 });
 test('closing the panel during Android host startup prevents a late room creation',async()=>{
 let finish;const f=panelFixture({android:true,nativeHost:{start:()=>new Promise(resolve=>{finish=()=>resolve({origin:'http://127.0.0.1:19727',urls:[]});}),dispose(){}}});const creating=f.element('#room-create').onclick();f.panel.dispose();finish();await creating;assert.equal(f.clients.length,0);assert.equal(f.panel.online,false);
 });

test('a legacy 50 MB import is read once as worker input and a file beyond the bound is never read',async()=>{
 const restores=[],f=panelFixture({restore:(view,raw)=>restores.push([view,raw])});
 let reads=0;
 const file={size:50_221_235,text:async()=>{reads++;return '{"format":"wanxiang-rts"}';}};
 const target={value:'sample',files:[file]};
 f.panel.open('saves');
 await f.element('#save-file').onchange({target});
 assert.deepEqual(restores,[[null,'{"format":"wanxiang-rts"}']]);assert.equal(reads,1);
 assert.equal(target.value,'');assert.equal(f.element('#session-dialog').open,false);
 f.panel.open('saves');file.size=MAX_IMPORT_BYTES+1;
 await f.element('#save-file').onchange({target});
 assert.equal(reads,1);assert.equal(f.element('#session-dialog').open,true);
 assert.match(f.element('#save-feedback').textContent,/160 MB/);
 f.panel.dispose();
});

test('a verified slot does not read a legacy body and a failed automatic write leaves the old save available',async()=>{
 const reads=[],saved=[],key='wanxiang.rts06.save.0',header={time:120,savedAt:1234,mapId:'four-continents'};
 const slots={headers:async()=>[header,null,null,null],read:async()=>{throw Error('unexpected read');},
  write:async(id,h,body)=>{if(id==='auto')throw new Error('disk full');saved.push([id,h,body]);}};
 const f=panelFixture({slots,snapshot:{time:120},getSaveRecord:async()=>({record:'worker body',header})});
 f.storage.set(key,'old save');
 f.context.localStorage.getItem=k=>{reads.push(k);return f.storage.get(k);};
 f.panel.open('saves');await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads.includes(key),false);assert.match(f.element('#save-slots').innerHTML,/沧溟四洲/);
 assert.equal(await f.panel.save('0'),true);assert.deepEqual(saved,[['0',header,'worker body']]);
 assert.equal(await f.panel.save('auto',true),false);assert.match(f.notices.at(-1),/自动备份失败/);
 assert.equal(f.storage.get(key),'old save');f.panel.dispose();
});
