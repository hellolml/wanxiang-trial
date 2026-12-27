import {mapSummary} from '../src/rts/map-picker.js';
import {AI_DIFFICULTIES} from '../src/rts/strategic-ai.js';
import {createCompletionFeedback} from '../src/rts/completion-feedback.js';
import {MAPS,DEFAULT_MAP_ID,getMapDefinition,mapPlayerLimit} from '../src/rts/maps.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {NetworkClient,normalizeServerOrigin} from '../src/rts/network-client.js';
import {createDownloadURLs} from '../src/rts/download-urls.js';
import {buildDeploymentAllianceIds,resizeDeploymentAlliances,allianceColor,allianceLabel} from '../src/rts/alliances.js';

// Run the real room leave button, real autosave code and actual controller
// teardown together: a mock transport is enough to reproduce the overwrite.
const controller=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8');
const lifecycleSource=controller.slice(controller.indexOf('function clearNetworkMatch('),controller.indexOf('async function dispose('));
const startSource=controller.slice(controller.indexOf('function setOpponentLimit('),controller.indexOf('async function install('))
 +controller.slice(controller.indexOf('async function start(options='),controller.indexOf('async function restartLocal('));
const panelSource=readFileSync(new URL('../src/rts/session-panel.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function createSessionPanel','function createSessionPanel');

function fixture({runningRoom=true,serverFails=false,deferredConnection=false}={}){
 const elements=new Map(),storage=new Map(),calls=[];let client,resolveConnection,connectionStarted;
 const pendingConnection=new Promise(resolve=>{connectionStarted=resolve;});
 const localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>{storage.set(key,value);calls.push(key==='wanxiang.rts.session'?'write-session':'write-save');},removeItem:key=>storage.delete(key)};
 const element=id=>{if(!elements.has(id))elements.set(id,{value:id==='#room-capacity'?'2':id==='#room-ai'?'0':id==='#base-opponent'?'1':'',dataset:{},options:[],open:false,hidden:false,insertAdjacentHTML(){},showModal(){this.open=true;},close(){this.open=false;},textContent:'',innerHTML:''});return elements.get(id);};
 class Client {
  constructor(options){this.options=options;this.baseUrl='';client=this;}
  async create(){this.roomId='test-room';this.options.onState({room:{id:this.roomId,status:'lobby',players:[{id:'me',name:'Commander',team:0,connected:true,ready:false}],hostId:'me',maxPlayers:2,aiCount:1},playerTeam:0});}
  async leave(){this.roomId=null;calls.push('leave');if(serverFails)throw new Error('server offline');}
 }
 class DelayedClient extends NetworkClient {
  constructor(options){super({...options,storage:localStorage,pollMs:60000,fetchImpl:async(url,request)=>{
   calls.push(['http',url]);
   if(url.endsWith('/join')||url.endsWith('/reconnect')){
    const reconnect=url.endsWith('/reconnect'),response={ok:true,token:reconnect?'saved-token':'joined-token',playerTeam:0,nextSequence:reconnect?7:0,room:{id:'test-room',status:runningRoom?'running':'lobby',players:[{id:'me',name:'Commander',team:0,connected:true,ready:true}],hostId:'me',maxPlayers:2,aiCount:1},...runningRoom?{snapshot:{state:{time:42,marker:'filtered-network-snapshot'}}}:{}};
    return new Promise(resolve=>{resolveConnection=()=>resolve(new Response(JSON.stringify(response),{status:200}));connectionStarted();});
   }
   if(url.endsWith('/leave')){calls.push('leave');return new Response('{"ok":true}');}
   throw new Error('unexpected request '+url);
  }});client=this;}
 }
 const makeWorker=()=>({dispose(){calls.push('dispose-worker');},async setRunning(value){calls.push(['running',value]);}});
 const context={mapSummary,AI_DIFFICULTIES,completionFeedback:createCompletionFeedback(),isAndroidClient:()=>false,MAPS,DEFAULT_MAP_ID,getMapDefinition,mapPlayerLimit,nextDeployment:'classic',nextMapId:DEFAULT_MAP_ID,nextFogEnabled:true,sim:{time:314,marker:'single-player-A',ai:true,aiTeams:[1]},running:false,disposed:false,networkStarted:false,netTime:0,localEpoch:0,selected:new Set([1]),pendingSelect:1,pendingEvents:[{}],pendingInitialization:null,workerNeedsReset:false,workerMetrics:{},saveTimer:44,uiKey:'old',workerBusy:false,worker:makeWorker(),battle:{group:{visible:true}},cancel(){calls.push('cancel');},async onLobby(){calls.push('lobby');},render(){},toast:text=>calls.push(['notice',text]),async pauseLocal(){context.running=false;},async reset(){calls.push('reset');context.sim={time:0,marker:'single-player-B',ai:true,aiTeams:[1]};context.worker=makeWorker();return true;},document:{body:{insertAdjacentHTML(){}},querySelector:element,querySelectorAll:()=>[]},localStorage,NetworkClient:deferredConnection?DelayedClient:Client,normalizeServerOrigin,createDownloadURLs,serializeBattle:sim=>({state:sim}),deserializeBattle:snapshot=>snapshot.state??snapshot};
 Object.assign(context,{buildDeploymentAllianceIds,resizeDeploymentAlliances,allianceColor,allianceLabel});vm.createContext(context);vm.runInContext(panelSource+'\n'+lifecycleSource+'\n'+startSource,context);
 context.session=context.createSessionPanel({getSim:()=>context.sim,getSave:async()=>({state:context.sim}),restore(){},onNetwork:loaded=>{context.sim=loaded;context.networkStarted=true;context.worker?.dispose();context.worker=null;},onLeave:context.leaveNetworkToLobby,toast:context.toast});
 return{context,element,calls,storage,pendingConnection,resolveConnection:()=>resolveConnection(),disconnect:()=>client?.disconnect?.(),async join(){await element('#room-create').onclick();if(runningRoom)client.options.onState({room:{id:client.roomId,status:'running',players:[{id:'me',name:'Commander',team:0,connected:true,ready:true}],hostId:'me',maxPlayers:2,aiCount:1},playerTeam:0,snapshot:{state:{time:42,marker:'filtered-network-snapshot'}}});},saved:()=>storage.get('wanxiang.rts06.save.auto')};
}

test('room leave button preserves pre-network autosave through same-page lobby and later native quit',async()=>{
 assert.match(controller,/onLeave:leaveNetworkToLobby/);
 const f=fixture();await f.join();const original=f.saved();assert.equal(JSON.parse(original).snapshot.state.marker,'single-player-A');
 f.context.session.open('rooms');await f.element('#room-leave').onclick();
 assert.equal(f.context.sim,null);assert.equal(f.context.worker,null);assert.equal(f.context.pendingInitialization,null);assert.equal(f.context.selected.size,0);assert.equal(f.context.networkStarted,false);assert.equal(f.element('#session-dialog').open,false);assert.equal(f.calls.filter(call=>call==='lobby').length,1);assert.equal(f.calls.includes('reset'),false);
 await f.context.prepareReturn();await f.context.prepareReturn();assert.equal(f.saved(),original);assert.equal(f.calls.filter(call=>call==='write-save').length,1);
 assert.equal(await f.context.start({fresh:true,opponents:1}),true);assert.equal(f.calls.filter(call=>call==='reset').length,1);assert.equal(f.context.sim.marker,'single-player-B');assert.equal(f.saved(),original);
});

test('leaving a waiting room also clears a retained single-player worker without replacing its backup',async()=>{
 const f=fixture({runningRoom:false});await f.join();const original=f.saved();assert.ok(f.context.worker);await f.element('#room-leave').onclick();assert.equal(f.context.worker,null);assert.equal(f.context.sim,null);assert.equal(f.calls.includes('reset'),false);await f.context.prepareReturn();assert.equal(f.saved(),original);assert.equal(f.calls.filter(call=>call==='write-save').length,1);
});

test('offline server still returns safely to lobby; native reset:false departure never recursively routes',async()=>{
 const f=fixture({serverFails:true});await f.join();const original=f.saved();await f.element('#room-leave').onclick();assert.equal(f.calls.filter(call=>call==='lobby').length,1);assert.equal(f.context.sim,null);await f.context.prepareReturn();assert.equal(f.saved(),original);
 const native=fixture();await native.join();const backup=native.saved();await native.context.prepareReturn();assert.equal(native.context.sim,null);assert.equal(native.calls.filter(call=>call==='lobby').length,0);assert.equal(native.calls.includes('reset'),false);await native.context.prepareReturn();assert.equal(native.saved(),backup);
});

for(const action of ['join','reconnect'])test(`backgrounding a pending ${action} preserves the eventual online seat, identity and pre-network backup`,async t=>{
 const f=fixture({deferredConnection:true});t.after(f.disconnect);f.element('#room-code').value='test-room';
 if(action==='reconnect')f.storage.set('wanxiang.rts.session',JSON.stringify({roomId:'test-room',token:'saved-token',baseUrl:'',sequence:7}));
 const connecting=f.element('#room-'+action).onclick();await f.pendingConnection;assert.equal(f.context.session.online,false);const backup=f.saved();assert.equal(JSON.parse(backup).snapshot.state.marker,'single-player-A');
 let settled=false;const background=f.context.prepareReturn({background:true}).then(()=>{settled=true;});await Promise.resolve();assert.equal(settled,false,'background preparation waits for the in-flight connection');
 f.resolveConnection();await connecting;await background;assert.equal(f.context.session.online,true);assert.equal(f.context.networkStarted,true);assert.equal(f.context.sim.marker,'filtered-network-snapshot');assert.equal(f.context.worker,null);assert.equal(f.calls.includes('leave'),false);assert.equal(f.calls.includes('cancel'),false);assert.equal(f.saved(),backup);
 const identity=JSON.parse(f.storage.get('wanxiang.rts.session'));assert.equal(identity.roomId,'test-room');assert.equal(identity.token,action==='reconnect'?'saved-token':'joined-token');assert.equal(identity.sequence,action==='reconnect'?7:0);
 await f.context.prepareReturn({background:true});assert.equal(f.context.session.online,true);assert.equal(f.storage.get('wanxiang.rts.session'),JSON.stringify(identity));
 await f.context.prepareReturn();assert.equal(f.context.session.online,false);assert.equal(f.context.sim,null);assert.equal(f.context.networkStarted,false);assert.equal(f.calls.filter(call=>call==='leave').length,1);assert.equal(f.storage.has('wanxiang.rts.session'),false);assert.equal(f.saved(),backup,'an explicit return still leaves the room without replacing the single-player save');
});

test('backgrounding an offline local battle still pauses and saves it',async()=>{
 const f=fixture();await f.context.prepareReturn({background:true});assert.equal(f.context.session.online,false);assert.ok(f.calls.some(call=>Array.isArray(call)&&call[0]==='running'&&call[1]===false));assert.equal(JSON.parse(f.saved()).snapshot.state.marker,'single-player-A');assert.equal(f.calls.includes('leave'),false);
});
