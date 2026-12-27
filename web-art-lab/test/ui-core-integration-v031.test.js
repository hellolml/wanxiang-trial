import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {SimulationWorkerRuntime} from '../src/rts/simulation-worker-runtime.js';
import {WorkerViewDecoder} from '../src/rts/worker-view.js';
import {groupMembers,ORDER_NAMES} from '../src/rts/command-intent.js';
import {CAMPAIGNS} from '../src/rts/campaign.js';
import {DEFAULT_MAP_ID,getMapDefinition,mapPlayerLimit} from '../src/rts/maps.js';
import {serializeBattle} from '../src/rts/serialization.js';
import {missionGuidance} from '../src/rts/battle-ui.js';
import {minimapToWorld} from '../src/rts/minimap-terrain.js';
import {buildDeploymentAllianceIds,resizeDeploymentAlliances,areAllied} from '../src/rts/alliances.js';

function workerHarness(){
 const decoder=new WorkerViewDecoder(),messages=[];let sequence=0,generation=0,view;
 const runtime=new SimulationWorkerRuntime({post:message=>{messages.push(message);if(message.type==='snapshot')view=decoder.decode(structuredClone(message.state));},now:()=>0,schedule:()=>1,cancel(){}});
 const send=(type,fields={})=>{if(type==='reset'||type==='load')generation++;runtime.handle({type,sequence:++sequence,generation,...fields});const result=messages.findLast(m=>m.type==='reply'&&m.sequence===sequence);const frame=messages.findLast(m=>m.type==='snapshot'&&m.generation===generation);if(frame)runtime.handle({type:'snapshotAck',id:frame.id,generation});if(result?.error)throw new Error(result.error);return result?.result;};
 return{runtime,send,get view(){return view;}};
}

test('real worker snapshots expose allied control, queued orders and groups, and full saves restore them',()=>{
 const h=workerHarness();h.send('reset',{options:{ai:false,aiTeams:[],aiDifficulty:'hard',playerCount:4,mapId:'legacy-frontier',fogEnabled:false,allianceIds:[0,1,0,1],sharedControl:true}});
 const unit=h.runtime.sim.units.find(u=>u.team===2&&u.kind==='tank'),friend=h.runtime.sim.units.find(u=>u.team===0&&u.kind==='tank');
 assert.equal(h.send('command',{commandType:'guard',payload:{ids:[unit.id],targetId:friend.id},team:0}).ok,true);
 assert.equal(h.send('command',{commandType:'patrol',payload:{ids:[unit.id],points:[{x:-5,z:0},{x:5,z:8}],append:true},team:0}).ok,true);
 assert.equal(h.send('command',{commandType:'controlGroup',payload:{slot:4,ids:[unit.id,friend.id]},team:0}).ok,true);
 assert.equal(h.view.sharedControl,true);assert.equal(h.view.aiDifficulty,'hard');assert.deepEqual(h.view.allianceIds,[0,1,0,1]);assert.deepEqual(groupMembers(h.view,0,4),[unit.id,friend.id]);
 assert.deepEqual(h.view.units.find(u=>u.id===unit.id).orderQueue,h.runtime.sim.units.find(u=>u.id===unit.id).orderQueue);
 const save=h.send('save').save;h.send('reset',{options:{ai:false}});h.send('load',{save});
 assert.equal(h.view.sharedControl,true);assert.equal(h.view.aiDifficulty,'hard');assert.deepEqual(groupMembers(h.view,0,4),[unit.id,friend.id]);assert.deepEqual(h.view.units.find(u=>u.id===unit.id).orderQueue.map(o=>o.type),['guard','patrol']);
});

const controller=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8');
function startupHarness(){
 const h=workerHarness(),elements=new Map([['#base-opponent',{value:'1',options:Array.from({length:32},(_,value)=>({value}))}],['#base-opening',{value:'outpost'}]]),calls=[];
 const context={CAMPAIGNS,DEFAULT_MAP_ID,getMapDefinition,mapPlayerLimit,nextDeployment:'classic',serializeBattle,buildDeploymentAllianceIds,resizeDeploymentAlliances,sim:null,disposed:false,localEpoch:0,localTeam:0,running:false,workerBusy:false,workerNeedsReset:false,pendingEvents:[],workerMetrics:null,nextMapId:DEFAULT_MAP_ID,nextFogEnabled:true,nextCampaignId:null,nextDifficulty:'normal',nextTeamMode:'ffa',nextAllianceIds:null,pendingInitialization:null,cancel(){},render(){},toast:message=>calls.push(['toast',message]),$:id=>elements.get(id),session:{online:false,async save(){calls.push(['save']);return true;}}};
 const client={async reset(options){calls.push(['reset',structuredClone(options)]);h.send('reset',{options});context.sim=h.view;},async load(save){h.send('load',{save});context.sim=h.view;},async setRunning(value){calls.push(['run',value]);h.send('run',{running:value});context.sim=h.view;}};
 context.worker=client;context.ensureWorker=()=>client;vm.createContext(context);vm.runInContext(controller.slice(controller.indexOf('async function replaceLocal('),controller.indexOf('function all(){')),context);
 return{h,context,elements,calls};
}

test('actual fresh-start controller passes difficulty, team rules and campaign selection into the worker',async()=>{
 const f=startupHarness();assert.equal(await f.context.start({fresh:true,opponents:3,mapId:'jade-plains',fogEnabled:false,difficulty:'hard',teamMode:'teams'}),true);
 assert.equal(f.h.runtime.sim.playerCount,4);assert.equal(f.h.runtime.sim.aiDifficulty,'hard');assert.deepEqual(f.h.runtime.sim.allianceIds,[0,1,0,1]);assert.equal(f.h.runtime.sim.fogEnabled,false);
 const mission=CAMPAIGNS.find(c=>c.id==='river-defense');assert.equal(await f.context.start({fresh:true,campaignId:mission.id,mapId:mission.mapId,opponents:1,difficulty:mission.difficulty,fogEnabled:true}),true);
 assert.equal(f.calls.filter(c=>c[0]==='save').length,1);assert.equal(f.h.runtime.sim.playerCount,2);assert.equal(f.h.view.campaignId,mission.id);assert.equal(f.h.view.campaign.status,'running');assert.match(missionGuidance(f.h.view,0).title,new RegExp(mission.name));assert.ok(missionGuidance(f.h.view,0).hint.includes('下一波'));
 const saved=f.h.send('save').save;await f.context.install(f.h.runtime.sim,saved);assert.equal(f.context.nextCampaignId,mission.id);assert.equal(f.context.nextMapId,mission.mapId);assert.equal(f.h.view.campaignId,mission.id);assert.equal(f.context.running,false,'loading restores a paused battle');
});

test('spectator controller blocks commands before contacting either network or local authority',async()=>{
 let contacted=false;const context={disposed:false,localEpoch:0,session:{online:true,playing:true,async command(){contacted=true;}},localTeam:null,workerBusy:false,worker:{async command(){contacted=true;}},toast(){},audio:{play(){}},controls:{target:{}},render(){},uiKey:''};vm.createContext(context);vm.runInContext(controller.slice(controller.indexOf('async function issue('),controller.indexOf('function cancel(){')),context);
 assert.equal((await context.issue('move',{ids:[1],point:{x:0,z:0}})).ok,false);assert.equal(contacted,false);
});

test('custom five-seat deployment reaches real worker alliances and survives save/load/restart',async()=>{
 const f=startupHarness(),allianceIds=[4,4,12,12,31];
 assert.equal(await f.context.start({fresh:true,opponents:4,mapId:'china-horizons',teamMode:'custom',allianceIds}),true);
 assert.equal(f.h.runtime.sim.playerCount,5);assert.deepEqual([...f.h.runtime.sim.aiTeams],[1,2,3,4]);
 assert.deepEqual(f.h.runtime.sim.allianceIds,allianceIds);assert.ok(areAllied(f.h.runtime.sim,0,1));assert.equal(areAllied(f.h.runtime.sim,0,2),false);
 const saved=f.h.send('save').save;await f.context.install(f.h.runtime.sim,saved);
 assert.equal(f.elements.get('#base-opponent').value,'4');assert.deepEqual(f.h.runtime.sim.allianceIds,allianceIds);
 assert.equal(await f.context.restartLocal(),true);assert.equal(f.h.runtime.sim.mapId,'china-horizons');assert.deepEqual(f.h.runtime.sim.allianceIds,allianceIds);
});

test('all 32 deployment seats and eight alliances reach world-map simulation without opponent fallback',async()=>{
 const f=startupHarness(),allianceIds=Array.from({length:32},(_,i)=>Math.floor(i/4));
 assert.equal(await f.context.start({fresh:true,opponents:31,mapId:'world-frontiers',fogEnabled:false,teamMode:'custom',allianceIds}),true);
 assert.equal(f.h.runtime.sim.playerCount,32);assert.equal(f.h.runtime.sim.aiTeams.length,31);assert.deepEqual(f.h.runtime.sim.allianceIds,allianceIds);
 assert.equal(f.h.runtime.sim.mapId,'world-frontiers');assert.equal(f.h.runtime.sim.fogEnabled,false);
});

test('island deployments preserve the selected layout through worker reset, save and restart',async()=>{
 const f=startupHarness(),mapId='four-continents',selection=f.elements.get('#base-opponent');
 for(const [deployment,limit] of [['encounter',4],['classic',16]]){
  assert.equal(await f.context.start({fresh:true,mapId,deployment,opponents:limit-1}),true);
  const initial=f.h.runtime.sim;
  assert.equal(initial.world.deployment,deployment);
  assert.equal(selection.options[limit].disabled,true);assert.equal(selection.options[limit-1].disabled,false);
  await assert.rejects(f.context.start({fresh:true,mapId,deployment,opponents:limit}),/最多支持/);
  assert.equal(f.h.runtime.sim,initial);
  await f.context.install(initial,f.h.send('save').save);
  assert.equal(await f.context.restartLocal(),true);
  assert.equal(f.h.runtime.sim.playerCount,limit);
  assert.deepEqual(f.h.runtime.sim.spawnLocations,initial.spawnLocations);
 }
 assert.equal(await f.context.start({fresh:true,mapId:'world-frontiers',opponents:31}),true);
 assert.equal(selection.options[31].disabled,false);
});

test('invalid deployment counts or one-alliance matches cannot replace the current battle',async()=>{
 const f=startupHarness();await f.context.start({fresh:true,opponents:1,mapId:'jade-plains'});const original=f.h.runtime.sim;
 for(const opponents of [-1,32,1.5])await assert.rejects(f.context.start({fresh:true,opponents}),/0—31/);
 await assert.rejects(f.context.start({fresh:true,opponents:2,teamMode:'custom',allianceIds:[3,3,3]}),/至少/);
 assert.equal(f.h.runtime.sim,original);assert.equal(f.calls.filter(c=>c[0]==='save').length,0);
});

test('Shift target orders from the actual minimap handler append instead of replacing the existing route',async()=>{
 const h=workerHarness();h.send('reset',{options:{ai:false,mapId:'legacy-frontier',fogEnabled:false}});const unit=h.runtime.sim.units.find(u=>u.team===0&&u.kind==='scout');h.send('command',{commandType:'move',payload:{ids:[unit.id],point:{x:-10,z:0}}});
 const canvas={getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),addEventListener(){}};
 const context={minimapToWorld,$:()=>canvas,touchBattleActive:()=>true,world:()=>h.runtime.sim.world,queueOrders:false,targetOrder:{type:'attackMove',payload:{ids:[unit.id]}},selected:new Set([unit.id]),ORDER_NAMES,cancel(){context.targetOrder=null;},panTo(){},clampRTSCamera(){},createRTSTouchInput:()=>({}),issue:(type,payload)=>h.send('command',{commandType:type,payload}),minimapInput:null};vm.createContext(context);vm.runInContext(controller.slice(controller.indexOf("const minimapCanvas=$("),controller.indexOf('function hitAt(')),context);
 await canvas.onclick({clientX:50,clientY:50,shiftKey:true,pointerType:'mouse'});assert.deepEqual(h.runtime.sim.units.find(u=>u.id===unit.id).orderQueue.map(o=>o.type),['move','attackMove']);assert.ok(context.targetOrder,'Shift keeps target mode available for additional waypoints');
 await canvas.onclick({clientX:60,clientY:55,shiftKey:false,pointerType:'mouse'});assert.deepEqual(h.runtime.sim.units.find(u=>u.id===unit.id).orderQueue.map(o=>o.type),['attackMove']);assert.equal(context.targetOrder,null);
});

test('worker-backed practice guidance remains distinct from a live AI skirmish',()=>{
 for(const ai of [false,true]){
  const h=workerHarness();h.send('reset',{options:{ai,aiTeams:ai?[1]:[],mapId:'legacy-frontier'}});for(let i=0;i<7;i++)h.runtime.sim.spawn('tank',0,{x:-20+i,z:12});h.send('run',{running:false});
  assert.equal(h.view.workerView,true);assert.equal(h.view.ai,ai);assert.deepEqual(h.view.aiTeams,ai?[1]:[]);assert.match(missionGuidance(h.view,0).title,ai?/摧毁敌方总部/:/自由建设/);
 }
});
