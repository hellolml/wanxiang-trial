import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {buildDockMarkup,selectionDockMarkup,battlefieldMarkup,missionGuidance} from '../src/rts/battle-ui.js';
import {DEFAULT_MAP_ID,getMapDefinition,mapPlayerLimit} from '../src/rts/maps.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {buildDeploymentAllianceIds,resizeDeploymentAlliances} from '../src/rts/alliances.js';

// The old command selectors remain functional when their DOM moves into a HUD.
test('HUD has exactly one of every build, economy, selection, and lifecycle control',()=>{
 const markup=buildDockMarkup({economy:'经济',production:'生产',support:'科研',defence:'防御'},'economy',20)+selectionDockMarkup()+battlefieldMarkup();
 const ids=[...markup.matchAll(/id="([^"]+)"/g)].map(match=>match[1]);assert.equal(new Set(ids).size,ids.length);
 for(const id of ['base-opening','base-opponent','base-owned','base-unit-select','build-list','blueprint-actions','build-suggested','cancel-placement','rts-selection','rts-progress','rts-production','rts-tactics','base-start','base-reset','base-all','base-attack','base-stop','base-session','base-audio','base-hud','base-money','base-income','base-pop','base-minimap','base-home','base-overview','battle-lobby','base-objective','objective-title'])assert.ok(ids.includes(id),id);
 assert.equal((markup.match(/data-build-group=/g)||[]).length,4);assert.match(markup,/option value="2">2 名电脑/);assert.match(markup,/生产、升级和战术指令/);
 const computerOptions=markup.match(/<select id="base-opponent"[^>]*>(.*?)<\/select>/s)[1];assert.deepEqual([...computerOptions.matchAll(/value="(\d+)"/g)].map(m=>Number(m[1])),Array.from({length:32},(_,i)=>i));assert.match(markup,/电脑参战者/);
});

test('mission help guides actual missing infrastructure, factory production and combat',()=>{
 const standard=new BaseBattle({opening:'standard'});assert.match(missionGuidance(standard,0).title,/资源/);
 const outpost=new BaseBattle();assert.match(missionGuidance(outpost,0).hint,/点击陆军工厂/);
 const factory=outpost.units.find(unit=>unit.team===0&&unit.kind==='factory');assert.match(missionGuidance(outpost,0,factory).hint,/生产队列/);
 outpost.units=outpost.units.filter(unit=>unit!==factory);assert.match(missionGuidance(outpost,0).title,/兵工厂/);
 const core=outpost.units.find(unit=>unit.team===0&&unit.kind==='hq');core.lastHitAt=outpost.time;assert.match(missionGuidance(outpost,0).title,/攻击/);core.hp=0;assert.match(missionGuidance(outpost,0).title,/失守/);
 const army=new BaseBattle();for(let i=0;i<7;i++)army.spawn('tank',0,{x:-20+i,z:12});assert.match(missionGuidance(army,0).title,/摧毁/);army.ai=false;army.aiTeams=[];assert.match(missionGuidance(army,0).title,/自由建设/);army.networkView=true;assert.match(missionGuidance(army,0).title,/摧毁/);
 army.result='victory';army.winnerTeam=0;assert.match(missionGuidance(army,0).title,/胜利/);
});

test('construction progress and engineer assignment stay outside the production/upgrade tab content',()=>{
 const html=selectionDockMarkup(),status=html.indexOf('id="construction-status"'),tabs=html.indexOf('class="inspector-tabs"'),scroll=html.indexOf('id="rts-command-scroll"');
 assert.ok(status>=0&&status<tabs&&tabs<scroll);assert.equal((html.match(/id="construction-progress"/g)??[]).length,1);
 assert.match(html,/<progress id="construction-bar"[^>]+aria-label="建筑施工进度"/);assert.match(html,/id="construction-assign" data-command="assignBuilder"/);
});

const source=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8');
const startSource=source.slice(source.indexOf('function setOpponentLimit('),source.indexOf('async function install('))
 +source.slice(source.indexOf('async function start(options='),source.indexOf('async function restartLocal('));
function startFixture({sim=null,saved=true,pending=false,online=false}={}){
 const calls=[],elements=new Map([['#base-opponent',{value:'1',options:Array.from({length:32},(_,value)=>({value}))}]]);
 const context={getMapDefinition,mapPlayerLimit,nextMapId:DEFAULT_MAP_ID,nextDeployment:'classic',buildDeploymentAllianceIds,resizeDeploymentAlliances,sim,disposed:false,running:false,workerBusy:pending,pendingInitialization:null,$:id=>elements.get(id),toast:text=>calls.push(['toast',text]),render(){},session:{online,open(tab){calls.push(['open',tab]);},async save(id,quiet){calls.push(['save',id,quiet]);return saved;}},worker:{async setRunning(value){calls.push(['run',value]);}},async pauseLocal(){context.running=false;calls.push(['pause']);},async reset(){const count=Number(elements.get('#base-opponent').value);context.sim={time:0,ai:count>0,aiTeams:Array.from({length:count},(_,i)=>i+1)};context.workerBusy=false;calls.push(['reset',count]);return true;}};
 vm.createContext(context);vm.runInContext(startSource,context);
 return{context,calls,elements,start:options=>context.start(options)};
}

test('one start click initializes and runs the exact configured number of opponents',async()=>{
 for(const opponents of [0,1,2,3,4,7,15,31]){const f=startFixture();assert.equal(await f.start({opponents,practice:opponents===0}),true);assert.deepEqual(f.calls,[['reset',opponents],['run',true]]);assert.equal(f.context.running,true);}
 const practice=startFixture();await practice.start({practice:true,opponents:7});assert.equal(practice.calls[0][1],0);
});

test('new-match action preserves previous save first and never starts after save failure',async()=>{
 const f=startFixture({sim:{time:30,ai:true,aiTeams:[1]}});assert.equal(await f.start({fresh:true,opponents:3}),true);assert.deepEqual(f.calls,[['pause'],['save','auto',true],['reset',3],['run',true]]);
 const denied=startFixture({sim:{time:30},saved:false});assert.equal(await denied.start({fresh:true}),false);assert.equal(denied.calls.some(call=>call[0]==='reset'||call[0]==='run'),false);assert.equal(denied.context.sim.time,30);
 const resume=startFixture({sim:{time:30,ai:true,aiTeams:[1,2,3]}});assert.equal(await resume.start({fresh:false}),true);assert.deepEqual(resume.calls,[['run',true]]);assert.equal(resume.context.sim.time,30);
});

test('late default initialization is replaced before practice starts; active network room is never reset',async()=>{
 const f=startFixture({pending:true});f.context.pendingInitialization=Promise.resolve().then(()=>{f.context.workerBusy=false;f.context.sim={time:0,ai:true,aiTeams:[1]};return true;});assert.equal(await f.start({practice:true}),true);assert.deepEqual(f.calls,[['reset',0],['run',true]]);
 const network=startFixture({online:true,sim:{time:12}});assert.equal(await network.start({fresh:true}),false);assert.deepEqual(network.calls,[['open','rooms']]);
 const completed=startFixture({sim:{result:'victory',time:90}});assert.equal(await completed.start({fresh:false}),false);assert.deepEqual(completed.calls,[]);
});
