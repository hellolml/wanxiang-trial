import {hudIcon} from '../src/rts/reference-hud.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {allianceLabel,allianceColor,resizeDeploymentAlliances,buildDeploymentAllianceIds,areAllied} from '../src/rts/alliances.js';
import {CAMPAIGNS} from '../src/rts/campaign.js';
import {DEFAULT_MAP_ID,mapPlayerLimit} from '../src/rts/maps.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {SimulationWorkerRuntime} from '../src/rts/simulation-worker-runtime.js';
import {WorkerViewDecoder} from '../src/rts/worker-view.js';
const source=readFileSync(new URL('../src/rts/command-lobby.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function createCommandLobby','function createCommandLobby');
const plain=value=>JSON.parse(JSON.stringify(value));
function fixture({campaign=null,resumable=false,yieldFrame=()=>Promise.resolve(),start=()=>true}={}){
 const elements=new Map(),calls=[],routes=[],storage=new Map(),notices=[],defaults={'deployment-mode':'skirmish','deployment-layout':'classic','deployment-teams':'ffa','deployment-opponents':'1','deployment-difficulty':'normal'};let html='';const get=id=>{if(!elements.has(id))elements.set(id,{value:defaults[id]??'',checked:id==='deployment-fog',hidden:false,disabled:false,open:false,innerHTML:'',textContent:'',dataset:{},attrs:{},parentElement:{hidden:false,parentElement:{hidden:false}},classList:{toggle(){}},setAttribute(name,value){this.attrs[name]=value;},removeAttribute(name){delete this.attrs[name];},querySelectorAll:()=>[],showModal(){this.open=true;},close(){this.open=false;},focus(){}});return elements.get(id);};
 get('deployment-opponents').options=Array.from({length:32},(_,n)=>({value:String(n),disabled:false}));
 const picker={value:DEFAULT_MAP_ID,players:2,layout:'classic',
  setPlayerCount(n,layout=this.layout){this.players=n;this.layout=layout;},
  select(id){this.value=id;this.onChange(id);}
 };
 const context={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},DEFAULT_MAP_ID,mapPlayerLimit,hudIcon,allianceLabel,allianceColor,resizeDeploymentAlliances,buildDeploymentAllianceIds,CAMPAIGNS,isAndroidClient:()=>false,createMapPicker:({onChange})=>{picker.onChange=onChange;return picker;},document:{getElementById:get,body:{insertAdjacentHTML(_where,text){html+=text;},classList:{toggle(){}}}}};vm.createContext(context);vm.runInContext(source,context);const ui=context.createCommandLobby({yieldFrame,onRoute:(...args)=>routes.push(args),getCampaign:()=>campaign,canResume:()=>resumable,onStart:async options=>{calls.push(plain(options));return start(options);},onResume(){},onHero(){},onQuit(){},toast:t=>notices.push(t)});
 const team=(seat,id)=>get('deployment-team-seats').onchange({target:{closest:()=>({dataset:{deploymentTeam:String(seat)},value:String(id)})}});return{get,team,ui,calls,routes,storage,notices,picker,get html(){return html;}};
}
function installInWorker(options){const messages=[],runtime=new SimulationWorkerRuntime({post:m=>messages.push(m),now:()=>0,schedule:()=>1,cancel(){}});runtime.handle({type:'reset',generation:1,sequence:1,options:{ai:true,playerCount:options.opponents+1,aiTeams:Array.from({length:options.opponents},(_,i)=>i+1),allianceIds:options.allianceIds,mapId:options.mapId,deployment:options.deployment,victoryMode:options.victoryMode,fogEnabled:options.fogEnabled}});const reply=messages.find(m=>m.type==='reply');assert.equal(reply?.error,undefined);const frame=messages.find(m=>m.type==='snapshot');return{runtime,view:new WorkerViewDecoder().decode(structuredClone(frame.state))};}

test('east crossing shows same-bank enemies and forwards optional control victory to both worker views',async()=>{
 const f=fixture();f.get('lobby-start').onclick();f.get('custom-local').onclick();
 f.picker.select('four-continents');
 for(const [id,value] of [['layout','encounter'],['opponents','3'],['victory','straits']]){
  const control=f.get('deployment-'+id);control.value=value;control.onchange();
 }
 assert.match(f.get('deployment-bank-hint').textContent,/同岸且互为敌军/);
 f.get('deployment-teams').value='teams';f.get('deployment-teams').onchange();
 assert.match(f.get('deployment-bank-hint').textContent,/隔东桥对抗/);
 await f.get('deployment-confirm').onclick();
 assert.equal(f.calls[0].victoryMode,'straits');
 const {runtime,view}=installInWorker(f.calls[0]);
 assert.deepEqual(view.straitVictory,{alliance:null,seconds:0});
 assert.deepEqual(runtime.sim.straitVictory,view.straitVictory);
 f.picker.select('jade-valley');
 assert.equal(f.get('deployment-victory').value,'hq');
});

test('changing a full 32-seat lobby to the archipelago updates seats, restores other maps and sends encounter into the worker',async()=>{
 const f=fixture(),count=f.get('deployment-opponents'),layout=f.get('deployment-layout');
 f.get('lobby-start').onclick();f.get('custom-local').onclick();
 count.value='31';count.onchange();
 f.picker.select('four-continents');
 assert.equal(f.get('deployment-layout-row').hidden,false);
 assert.equal(count.value,'15');assert.equal(f.picker.players,16);
 assert.equal(count.options[15].disabled,false);assert.equal(count.options[16].disabled,true);
 assert.match(f.get('deployment-feedback').textContent,/16 方/);
 layout.value='encounter';layout.onchange();
 assert.equal(count.value,'3');assert.equal(f.picker.players,4);assert.equal(f.picker.layout,'encounter');
 assert.equal(count.options[3].disabled,false);assert.equal(count.options[4].disabled,true);
 assert.match(f.get('deployment-team-summary').textContent,/4 席位/);
 await f.get('deployment-confirm').onclick();
 const options=f.calls[0];assert.equal(options.deployment,'encounter');assert.equal(options.allianceIds.length,4);
 const {runtime,view}=installInWorker(options);
 assert.equal(runtime.sim.world.deployment,'encounter');assert.equal(view.playerCount,4);
 f.picker.select(DEFAULT_MAP_ID);
 assert.equal(layout.value,'classic');assert.equal(f.get('deployment-layout-row').hidden,true);
 assert.equal(count.options[31].disabled,false);assert.equal(f.picker.layout,'classic');
});

test('deployment paints visible loading feedback before startup, blocks duplicates and retains errors for retry',async()=>{
 let paint;const frame=new Promise(resolve=>{paint=resolve;}),fixtureState=fixture({yieldFrame:()=>frame,start:()=>{throw new Error('加载测试失败');}});fixtureState.get('lobby-practice').onclick();
 const pending=fixtureState.get('deployment-confirm').onclick();assert.equal(fixtureState.calls.length,0);assert.equal(fixtureState.get('deployment-confirm').disabled,true);assert.match(fixtureState.get('deployment-confirm').innerHTML,/正在部署/);assert.match(fixtureState.get('deployment-feedback').textContent,/正在生成战场/);assert.equal(fixtureState.get('deployment-dialog').attrs['aria-busy'],'true');
 fixtureState.get('deployment-confirm').onclick();fixtureState.get('deployment-cancel').onclick();assert.equal(fixtureState.get('deployment-dialog').open,true);let prevented=false;fixtureState.get('deployment-dialog').oncancel({preventDefault(){prevented=true;}});assert.equal(prevented,true);
 paint();await pending;assert.equal(fixtureState.calls.length,1);assert.equal(fixtureState.get('deployment-confirm').disabled,false);assert.equal(fixtureState.get('deployment-dialog').attrs['aria-busy'],undefined);assert.match(fixtureState.get('deployment-feedback').textContent,/加载测试失败/);fixtureState.get('deployment-cancel').onclick();assert.equal(fixtureState.get('deployment-dialog').open,false);
});

test('single-player alliance builder supports all 32 numbered teams and rejects invalid or uncontested deployment',()=>{
 assert.deepEqual(buildDeploymentAllianceIds(3,'teams'),[0,1,0,1]);assert.deepEqual(buildDeploymentAllianceIds(3,'ffa'),[0,1,2,3]);const ids=[7,7,2,31],built=buildDeploymentAllianceIds(3,'custom',ids);assert.deepEqual(built,ids);assert.notEqual(built,ids);assert.equal(allianceLabel(31),'队伍 32');assert.equal(allianceColor(7),allianceColor(built[1]));
 const full=buildDeploymentAllianceIds(31,'ffa');assert.equal(full.length,32);assert.equal(new Set(full).size,32);assert.deepEqual(resizeDeploymentAlliances([7,7],3),[7,7,0,1]);assert.deepEqual(resizeDeploymentAlliances([7,7,31],1),[7,7]);assert.deepEqual(buildDeploymentAllianceIds(0,'custom',[7,7]),[0,1]);
 for(const run of [()=>buildDeploymentAllianceIds(32),()=>buildDeploymentAllianceIds(-1),()=>buildDeploymentAllianceIds(1.5),()=>buildDeploymentAllianceIds(2,'custom',[0,1]),()=>buildDeploymentAllianceIds(2,'custom',Array(3)),()=>buildDeploymentAllianceIds(2,'custom',[0,32,1]),()=>buildDeploymentAllianceIds(2,'custom',[0,'1',2]),()=>buildDeploymentAllianceIds(2,'custom',[7,7,7]),()=>buildDeploymentAllianceIds(2,'invalid')])assert.throws(run);
});

test('actual deployment UI passes edited human/AI assignments through worker and save restoration',async()=>{
 const f=fixture();f.get('lobby-start').onclick();f.get('custom-local').onclick();f.get('deployment-opponents').value='3';f.get('deployment-opponents').onchange();f.get('deployment-teams').value='custom';f.get('deployment-teams').onchange();f.team(0,7);f.team(1,7);f.team(2,2);f.team(3,31);assert.match(f.get('deployment-team-summary').textContent,/4 席位 · 3 支队伍/);assert.match(f.get('deployment-team-seats').innerHTML,/电脑 3/);assert.match(f.get('deployment-team-seats').innerHTML,/>队伍 32<\/option>/);await f.get('deployment-confirm').onclick();
 assert.equal(f.calls.length,1);const options=f.calls[0];assert.equal(options.teamMode,'custom');assert.deepEqual(options.allianceIds,[7,7,2,31]);assert.equal(options.opponents,3);const {runtime,view}=installInWorker(options);assert.deepEqual(runtime.sim.allianceIds,options.allianceIds);assert.deepEqual(view.allianceIds,options.allianceIds);assert.equal(areAllied(runtime.sim,0,1),true);assert.equal(areAllied(runtime.sim,0,2),false);const restored=deserializeBattle(serializeBattle(runtime.sim));assert.deepEqual(restored.allianceIds,options.allianceIds);assert.equal(areAllied(restored,0,1),true);
});

test('32-seat deployment preserves numbered assignments and quick presets replace them deliberately',async()=>{
 const f=fixture();f.get('lobby-start').onclick();f.get('custom-local').onclick();f.get('deployment-opponents').value='31';f.get('deployment-opponents').onchange();assert.equal(f.picker.players,32);assert.equal((f.get('deployment-team-seats').innerHTML.match(/data-deployment-team=/g)??[]).length,32);f.get('deployment-teams').value='teams';f.get('deployment-teams').onchange();f.team(31,31);assert.equal(f.get('deployment-teams').value,'custom');await f.get('deployment-confirm').onclick();assert.equal(f.calls[0].allianceIds.length,32);assert.equal(f.calls[0].allianceIds[31],31);assert.equal(f.calls[0].allianceIds[2],0);
 f.get('deployment-teams').value='ffa';f.get('deployment-teams').onchange();await f.get('deployment-confirm').onclick();assert.equal(new Set(f.calls[1].allianceIds).size,32);
});

test('deployment blocks a single friendly group and fixed campaign/practice configurations remain independent',async()=>{
 const f=fixture();f.get('lobby-start').onclick();f.get('custom-local').onclick();f.get('deployment-teams').value='custom';f.get('deployment-teams').onchange();f.team(1,0);assert.equal(f.get('deployment-confirm').disabled,true);await f.get('deployment-confirm').onclick();assert.equal(f.calls.length,0);assert.match(f.get('deployment-feedback').textContent,/两支敌对/);
 f.get('lobby-practice').onclick();assert.equal(f.get('deployment-alliance-config').hidden,true);assert.equal(f.get('deployment-teams').disabled,true);await f.get('deployment-confirm').onclick();assert.equal(f.calls[0].practice,true);assert.deepEqual(f.calls[0].allianceIds,[0,1]);
 f.get('lobby-campaign').onclick();f.get('campaign-select-'+CAMPAIGNS[0].id).onclick();assert.equal(f.get('deployment-teams').disabled,true);assert.equal(f.get('deployment-alliance-config').hidden,true);await f.get('deployment-confirm').onclick();assert.equal(f.calls[1].campaignId,CAMPAIGNS[0].id);assert.deepEqual(f.calls[1].allianceIds,[0,1]);
});


test('new skirmish and practice deployment reset campaign and prior map choices to the default valley',()=>{
 const f=fixture();f.get('lobby-campaign').onclick();f.get('campaign-select-'+CAMPAIGNS[0].id).onclick();assert.equal(f.picker.value,CAMPAIGNS[0].mapId);
 f.get('deployment-cancel').onclick();f.get('lobby-start').onclick();f.get('custom-local').onclick();assert.equal(f.picker.value,DEFAULT_MAP_ID);
 f.picker.select('azure-islands');f.get('deployment-cancel').onclick();f.get('lobby-practice').onclick();assert.equal(f.picker.value,DEFAULT_MAP_ID);
});


test('main lobby opens a route selector without starting a battle; campaigns have a separate task list',()=>{
 const f=fixture();f.get('lobby-start').onclick();assert.equal(f.get('custom-battle-dialog').open,true);assert.equal(f.get('deployment-dialog').open,false);assert.equal(f.calls.length,0);
 f.get('custom-local').onclick();assert.equal(f.get('custom-battle-dialog').open,false);assert.equal(f.get('deployment-dialog').open,true);assert.equal(f.get('deployment-mode').value,'skirmish');
 f.get('deployment-cancel').onclick();f.get('lobby-campaign').onclick();assert.equal(f.get('campaign-dialog').open,true);assert.equal(f.get('deployment-dialog').open,false);
 f.get('campaign-select-'+CAMPAIGNS[1].id).onclick();assert.equal(f.get('campaign-dialog').open,false);assert.equal(f.picker.value,CAMPAIGNS[1].mapId);assert.equal(f.get('deployment-mode').value,CAMPAIGNS[1].id);
});


test('create and join preserve explicit network intent and do not start a local battle',async()=>{
 const f=fixture();for(const [id,intent] of [['custom-create','create'],['custom-join','join']]){f.get('lobby-start').onclick();await f.get(id).onclick();assert.equal(f.get('custom-battle-dialog').open,false);assert.deepEqual(f.routes.at(-1),['rooms',intent]);assert.equal(f.calls.length,0);}
});

test('campaign overview records victories and only offers resume for an unfinished campaign',()=>{
 const won=fixture({campaign:{id:CAMPAIGNS[0].id,status:'won'}});won.get('lobby-campaign').onclick();assert.match(won.get('campaign-status-'+CAMPAIGNS[0].id).textContent,/已完成/);assert.deepEqual(JSON.parse(won.storage.get('wanxiang.rts.campaign-cleared')),[CAMPAIGNS[0].id]);assert.equal(won.get('campaign-resume').hidden,true);
 const live=fixture({campaign:{id:CAMPAIGNS[1].id,status:'running'},resumable:true});live.get('lobby-campaign').onclick();assert.match(live.get('campaign-status-'+CAMPAIGNS[1].id).textContent,/进行中/);assert.equal(live.get('campaign-resume').hidden,false);
 const skirmish=fixture({resumable:true});skirmish.get('lobby-campaign').onclick();assert.equal(skirmish.get('campaign-resume').hidden,true);
});
