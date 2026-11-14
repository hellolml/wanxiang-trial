import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {ENTITIES,statsFor,isFactory} from '../src/rts/definitions.js';
import * as hud from '../src/rts/reference-hud.js';

const source=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8');
function controllerFunction(name){
 const match=source.match(new RegExp(`^ (?:async )?function ${name}\\(`,'m'));assert.ok(match,`${name} exists`);
 const start=match.index,firstLine=source.indexOf('\n',start),end=source.slice(start,firstLine).endsWith('}')?firstLine:source.indexOf('\n }',start)+3;
 return source.slice(start,end);
}
function fixture({online=false,mobile=false}={}){
 const sim=new BaseBattle({mapId:'legacy-frontier',ai:false,opening:'standard'}),requests=[],notices=[],sounds=[],events=[],elements=new Map();let renders=0;
 const element=selector=>{if(!elements.has(selector))elements.set(selector,{hidden:false,textContent:'',disabled:false,dataset:{},setAttribute(){}});return elements.get(selector);};
 const command=(type,payload)=>new Promise((resolve,reject)=>requests.push({type,payload,resolve,reject}));
 const context={...hud,ENTITIES,statsFor,isFactory,sim,localTeam:0,localEpoch:0,disposed:false,blueprint:null,targetOrder:null,selected:new Set(),pendingSelect:null,placement:null,placementPoint:null,placementFailure:'',buildFeedback:null,buildRevision:0,buildPending:null,mobileInput:null,mobileLastTap:null,mobileBoxMode:false,mobileAddMode:false,mobileSelectionKey:'',queueOrders:false,workerBusy:false,uiKey:'',worker:{command},session:{online,playing:true,command},audio:{play:event=>sounds.push(event)},controls:{target:{}},getSelected:()=>null,render:()=>renders++,toast:message=>notices.push(message),setMobileBoxMode(){},own:unit=>unit.team===0,ORDER_NAMES:{move:'移动'},ground:point=>point,world:()=>sim.world,terrainElevation:()=>0,ghost:{visible:false,position:{set(){}},scale:{setScalar(){}},material:{color:{set(){}}}},$:element,$$:()=>[],document:{body:{classList:{contains:()=>mobile}},dispatchEvent:event=>events.push(event)},CustomEvent:class{constructor(type,{detail}={}){this.type=type;this.detail=detail;}}};
 vm.createContext(context);
 for(const name of['issue','cancel','chooseBuild','buildAt','mobilePreview','mobileSelectionNotice'])vm.runInContext(controllerFunction(name),context);
 vm.runInContext(controllerFunction('updatePlacement'),context);
 return{context,sim,requests,notices,sounds,events,element,get renders(){return renders;},finish(index=0,result){const request=requests[index];request.resolve(result??executeCommand(sim,{type:request.type,payload:request.payload},0));}};
}

test('one blueprint submits once while its authoritative build reply is pending',async()=>{
 for(const online of[false,true]){
  const fixtureState=fixture({online}),{context,sim,requests,element}=fixtureState;context.chooseBuild('factory');const before=sim.wallet[0];
  const first=context.buildAt({x:-24,z:5}),second=context.buildAt({x:-19,z:11});
  assert.equal(requests.length,1);assert.equal(element('#build-suggested').disabled,true);assert.equal(context.buildFeedback.state,'pending');
  fixtureState.finish();await Promise.all([first,second]);assert.equal(sim.wallet[0],before-ENTITIES.factory.cost);assert.equal(context.blueprint,null);
 }
});

test('late build success preserves a newer blueprint even when the same building was reselected',async()=>{
 for(const kind of['extractor','factory']){
  const fixtureState=fixture(),{context}=fixtureState;context.chooseBuild('factory');const pending=context.buildAt({x:-24,z:5});context.chooseBuild(kind);context.selected=new Set([987]);
  fixtureState.finish();await pending;assert.equal(context.blueprint,kind);assert.deepEqual([...context.selected],[987]);assert.equal(context.pendingSelect,null);assert.equal(context.buildPending,null);
 }
});

test('late build success does not cancel a newer target mode or restore an explicitly cancelled selection',async()=>{
 for(const targeting of[false,true]){
  const fixtureState=fixture(),{context}=fixtureState;context.chooseBuild('factory');const pending=context.buildAt({x:-24,z:5});context.cancel();const target=targeting?{type:'move',payload:{ids:[123]}}:null;context.targetOrder=target;context.selected.clear();
  fixtureState.finish();await pending;assert.equal(context.targetOrder,target);assert.equal(context.selected.size,0);assert.equal(context.pendingSelect,null);
 }
});

test('starting a new operation clears deferred selection of a build whose snapshot has not arrived',async()=>{
 const fixtureState=fixture({online:true}),{context}=fixtureState;context.chooseBuild('factory');const pending=context.buildAt({x:-24,z:5});fixtureState.finish(0,{ok:true,unitId:801});await pending;
 assert.equal(context.pendingSelect,801);context.chooseBuild('extractor');assert.equal(context.pendingSelect,null);assert.equal(context.blueprint,'extractor');
});

test('failed build stays in placement mode, shows its rejection and can be retried',async()=>{
 const fixtureState=fixture(),{context,requests,element}=fixtureState;context.chooseBuild('factory');const pending=context.buildAt({x:-24,z:5});
 fixtureState.finish(0,{ok:false,reason:'没有工程车能到达此处施工'});await pending;
 assert.equal(context.blueprint,'factory');assert.equal(context.buildPending,null);assert.equal(context.buildFeedback.state,'invalid');assert.match(element('#placement-help').textContent,/没有工程车/);assert.equal(element('#build-suggested').disabled,false);
 const retry=context.buildAt({x:-24,z:5});assert.equal(requests.length,2);fixtureState.finish(1);await retry;assert.equal(context.blueprint,null);
});

test('transport errors release the submission lock without clearing the blueprint or charging funds',async()=>{
 const fixtureState=fixture(),{context,sim,requests}=fixtureState;context.chooseBuild('factory');const before=sim.wallet[0],pending=context.buildAt({x:-24,z:5});requests[0].reject(new Error('连接已断开'));await pending;
 assert.equal(sim.wallet[0],before);assert.equal(context.buildPending,null);assert.equal(context.blueprint,'factory');assert.match(context.buildFeedback.message,/连接已断开/);
});

test('placement feedback refreshes when available funds change without another pointer move',()=>{
 const fixtureState=fixture(),{context,sim}=fixtureState;context.chooseBuild('factory');context.mobilePreview({x:-24,z:5});assert.equal(context.buildFeedback.state,'valid');
 sim.wallet[0]=ENTITIES.factory.cost-10.5;context.updatePlacement();assert.equal(context.buildFeedback.state,'invalid');assert.match(context.buildFeedback.message,/还需 11/);
 sim.wallet[0]=ENTITIES.factory.cost;context.updatePlacement();assert.equal(context.buildFeedback.state,'valid');
});

test('invalid placement is explained before submission and never charges the player',async()=>{
 const fixtureState=fixture(),{context,sim,requests,element,events}=fixtureState;context.chooseBuild('factory');const before=sim.wallet[0];
 const pending=context.buildAt({x:-31,z:5});if(requests.length)fixtureState.finish();await pending;assert.equal(requests.length,0);assert.equal(sim.wallet[0],before);assert.equal(context.blueprint,'factory');assert.match(element('#placement-help').textContent,/重叠/);
 const latest=events.filter(event=>event.type==='wanxiang:mobile-selection').at(-1);assert.equal(latest.detail.buildFeedback.state,'invalid');assert.match(latest.detail.buildFeedback.message,/重叠/);
});

test('pointer preview reports both rejection and recovery through the shared visible feedback',()=>{
 const fixtureState=fixture({mobile:true}),{context,events}=fixtureState;context.chooseBuild('factory');context.mobilePreview({x:-31,z:5});
 assert.equal(context.buildFeedback.state,'invalid');assert.match(context.buildFeedback.message,/重叠/);context.mobilePreview({x:-24,z:5});assert.equal(context.buildFeedback.state,'valid');assert.match(context.buildFeedback.message,/轻点/);
 assert.equal(events.at(-1).detail.buildFeedback.state,'valid');
});

test('a reply from a replaced match or disposed controller has no UI, sound or selection effects',async()=>{
 for(const disposed of[false,true]){
  const fixtureState=fixture(),{context,sounds,notices}=fixtureState;context.chooseBuild('factory');const pending=context.buildAt({x:-24,z:5});
  if(disposed)context.disposed=true;else context.localEpoch++;
  const before={renders:fixtureState.renders,sounds:sounds.length,notices:notices.length};fixtureState.finish();await pending;
  assert.equal(fixtureState.renders,before.renders);assert.equal(sounds.length,before.sounds);assert.equal(notices.length,before.notices);assert.equal(context.selected.size,0);assert.equal(context.pendingSelect,null);
 }
});

test('an old match reply cannot release or overwrite the new match build request',async()=>{
 const fixtureState=fixture(),{context,requests}=fixtureState;context.chooseBuild('factory');const old=context.buildAt({x:-24,z:5});context.localEpoch++;context.cancel();context.chooseBuild('factory');const current=context.buildAt({x:-24,z:5});
 assert.equal(requests.length,2);const currentRequest=context.buildPending;fixtureState.finish(0,{ok:false,reason:'旧对局已退出'});await old;assert.equal(context.buildPending,currentRequest);assert.equal(context.buildFeedback.state,'pending');
 fixtureState.finish(1);await current;assert.equal(context.buildPending,null);assert.equal(context.blueprint,null);
});

test('building purchase reasons show the exact funding shortage while preserving technology and control restrictions',()=>{
 assert.equal(typeof hud.buildPurchaseReason,'function');const sim=new BaseBattle({ai:false});sim.wallet[0]=ENTITIES.factory.cost-12.25;
 assert.equal(hud.buildPurchaseReason(sim,'factory',0),'资金不足，还需 13');assert.match(hud.buildPurchaseReason(sim,'experimental',0),/需要总部/);
 sim.wallet[0]=ENTITIES.factory.cost;assert.equal(hud.buildPurchaseReason(sim,'factory',0),'');assert.match(hud.buildPurchaseReason(sim,'factory',null),/观战/);sim.result='player';assert.match(hud.buildPurchaseReason(sim,'factory',0),/结束/);
});

test('the live build card displays the funding reason rather than only disabling silently',()=>{
 const sim=new BaseBattle({ai:false});sim.wallet[0]=0;const label={textContent:''},button={dataset:{build:'factory'},querySelector:()=>label};
 const loop=source.match(/^  for\(const b of \$\$\('\[data-build\]'\)\).*$/m)[0];vm.runInNewContext(loop,{...hud,sim,localTeam:0,ENTITIES,$$:()=>[button]});
 assert.equal(button.disabled,true);assert.equal(label.textContent,`资金不足，还需 ${ENTITIES.factory.cost}`);assert.equal(button.title,label.textContent);
});
