import {zoomDistance,zoomPosition,installZoomScrub} from '../src/rts/zoom-control.js';
import test from 'node:test';
import {salvageAt,straitMessage} from '../src/rts/strait-ui.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as T from 'three';
import {createRTSTouchInput} from '../src/rts/mobile-input.js';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {ENTITIES,isFactory,statsFor} from '../src/rts/definitions.js';
import {clampRTSCamera} from '../src/rts/camera-framing.js';
import {tacticalStatus} from '../src/rts/tactical-systems.js';
import {areAllied,canControl} from '../src/rts/alliances.js';
import {dismissStructureSelection,contextCommand,groupMembers,groupShortcut,ORDER_NAMES} from '../src/rts/command-intent.js';
import {minimapToWorld} from '../src/rts/minimap-terrain.js';
import {buildPurchaseReason} from '../src/rts/reference-hud.js';

function fixture(){
 const handlers=new Map(),captures=new Set(),timers=new Map(),calls=[];let active=true,box=false,longAllowed=true,twoFingerAllowed=true,nextTimer=0;
 const view={addEventListener(type,fn,options){if(type!=='contextmenu'){assert.equal(options.capture,true);assert.equal(options.passive,false);}handlers.set(type,fn);},removeEventListener(type,fn,capture){assert.equal(capture,true);if(handlers.get(type)===fn)handlers.delete(type);},setPointerCapture:id=>captures.add(id),hasPointerCapture:id=>captures.has(id),releasePointerCapture:id=>captures.delete(id)};
 const input=createRTSTouchInput({view,isActive:()=>active,isBoxMode:()=>box,canLongPress:()=>longAllowed,canTwoFingerBox:()=>twoFingerAllowed,schedule:fn=>{timers.set(++nextTimer,fn);return nextTimer;},unschedule:id=>timers.delete(id),onTap:p=>calls.push(['tap',p]),onLongPress:p=>calls.push(['long',p]),onBox:(a,b)=>calls.push(['box',a,b]),onBoxPreview:(a,b)=>calls.push(['preview-box',a,b]),onCamera:value=>calls.push(['camera',value]),onPreview:p=>calls.push(['preview',p]),onReset:()=>calls.push(['reset'])});
 const event=(type,id=1,x=100,y=100,pointerType='touch',timeStamp,coalesced=[])=>{const e={pointerId:id,clientX:x,clientY:y,pointerType,timeStamp,getCoalescedEvents:()=>coalesced,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};handlers.get(type)?.(e);return e;};
 return{view,input,event,calls,captures,handlers,get timers(){return timers.size;},fire(){const pending=[...timers.values()];timers.clear();pending.forEach(fn=>fn());},set active(value){active=value;},set box(value){box=value;},set longAllowed(value){longAllowed=value;},set twoFingerAllowed(value){twoFingerAllowed=value;}};
}
const actions=f=>f.calls.filter(([type])=>['tap','long','box','camera'].includes(type));

test('touch tap tolerates finger jitter, captures the pointer and runs exactly once',()=>{
 const f=fixture(),down=f.event('pointerdown');assert.equal(down.prevented,true);assert.equal(down.stopped,true);assert.equal(f.input.active,true);assert.ok(f.captures.has(1));f.event('pointermove',1,104,102);f.event('pointerup',1,105,103);f.fire();assert.deepEqual(actions(f),[['tap',{x:105,y:103}]]);assert.equal(f.input.active,false);assert.equal(f.timers,0);
});

test('single-finger dragging pans; returning to the start never issues a tap or long press',()=>{
 const f=fixture();f.event('pointerdown');f.event('pointermove',1,140,125);f.event('pointermove',1,100,100);f.fire();f.event('pointerup');assert.equal(actions(f).length,2);assert.ok(actions(f).every(([type])=>type==='camera'));assert.deepEqual(actions(f)[0][1],{from:{x:100,y:100},to:{x:140,y:125},scale:1});
});

test('explicit box mode previews selection and does not pan or long-press',()=>{
 const f=fixture();f.box=true;f.event('pointerdown');f.event('pointermove',1,240,190);f.fire();f.event('pointerup',1,260,210);assert.deepEqual(actions(f),[['box',{x:100,y:100},{x:260,y:210}]]);assert.ok(f.calls.some(([type,a,b])=>type==='preview-box'&&a?.x===100&&b?.x===240));
});

test('holding arms rectangle selection and dragging completes it without panning or issuing a tap',()=>{
 const f=fixture();f.event('pointerdown');f.fire();f.event('pointermove',1,120,100);f.fire();f.event('pointerup',1,120,100);assert.deepEqual(actions(f),[['long',{x:100,y:100}],['box',{x:100,y:100},{x:120,y:100}]]);assert.ok(f.calls.some(([type,a,b])=>type==='preview-box'&&b?.x===120));
 const build=fixture();build.longAllowed=false;build.event('pointerdown');build.fire();build.event('pointerup');assert.deepEqual(actions(build),[['tap',{x:100,y:100}]]);
});

test('queued long-hold events arm selection from their original timestamps before the timer gets a turn',()=>{
 const f=fixture();f.event('pointerdown',1,100,100,'touch',1000);f.event('pointermove',1,160,145,'touch',1480);f.event('pointerup',1,210,180,'touch',1600);
 assert.deepEqual(actions(f),[['long',{x:100,y:100}],['box',{x:100,y:100},{x:210,y:180}]]);assert.equal(f.timers,0);f.fire();assert.equal(actions(f).length,2,'the delayed timer cannot repeat the held selection');
 for(const [duration,expected]of [[419,'tap'],[420,'box'],[900,'box']]){const held=fixture();held.event('pointerdown',1,100,100,'touch',0);held.event('pointerup',1,100,100,'touch',duration);assert.equal(actions(held).at(-1)[0],expected,`${duration} ms stationary hold`);assert.equal(held.timers,0);}
 const upOnly=fixture();upOnly.event('pointerdown',1,100,100,'touch',1000);upOnly.event('pointerup',1,160,140,'touch',1480);assert.deepEqual(actions(upOnly),[['long',{x:100,y:100}],['box',{x:100,y:100},{x:160,y:140}]],'captured release still finishes a held box without a preceding move delivery');
});

test('timestamp hold recovery distinguishes fast drags from deliberate two-finger selection',()=>{
 const drag=fixture();drag.event('pointerdown',1,100,100,'touch',1000);drag.event('pointermove',1,140,125,'touch',1100);drag.event('pointermove',1,100,100,'touch',1500);drag.event('pointerup',1,100,100,'touch',1800);assert.ok(actions(drag).every(([type])=>type==='camera'));assert.equal(actions(drag).length,2);
 const batched=fixture();batched.event('pointerdown',1,100,100,'touch',1000);batched.event('pointermove',1,180,150,'touch',1600,[{clientX:105,clientY:100,timeStamp:1100},{clientX:140,clientY:125,timeStamp:1150},{clientX:180,clientY:150,timeStamp:1600}]);batched.event('pointerup',1,180,150,'touch',1700);assert.deepEqual(actions(batched).map(([type])=>type),['camera'],'coalesced samples retain the true start of a fast drag');
 const pair=fixture();pair.event('pointerdown',1,100,100,'touch',1000);pair.event('pointerdown',2,200,100,'touch',1100);pair.event('pointermove',2,260,100,'touch',1600);pair.event('pointerup',2,260,100,'touch',1700);pair.event('pointerup',1,100,100,'touch',1800);assert.deepEqual(actions(pair),[['box',{x:100,y:100},{x:260,y:100}]]);
});

test('queued holds preserve construction taps, explicit box mode and fallback for missing timestamps',()=>{
 for(const dragged of [false,true]){const build=fixture();build.longAllowed=false;build.event('pointerdown',1,100,100,'touch',1000);if(dragged)build.event('pointermove',1,140,130,'touch',1500);build.event('pointerup',1,dragged?140:100,dragged?130:100,'touch',1600);assert.deepEqual(actions(build).map(([type])=>type),[dragged?'camera':'tap']);}
 const box=fixture();box.box=true;box.event('pointerdown',1,100,100,'touch',1000);box.event('pointermove',1,160,140,'touch',1500);box.event('pointerup',1,160,140,'touch',1600);assert.deepEqual(actions(box).map(([type])=>type),['box']);
 for(const times of [[undefined,1600],[1000,undefined],[1000,999],[NaN,1600]]){const missing=fixture();missing.event('pointerdown',1,100,100,'touch',times[0]);missing.event('pointerup',1,100,100,'touch',times[1]);assert.equal(actions(missing).at(-1)[0],'tap','uncomparable event times leave the normal timer responsible');}
});

test('two fingers preview opposite selection corners and first release commits once without camera motion or a tap',()=>{
 for(const firstLift of [1,2]){const f=fixture();f.event('pointerdown',1,100,100);f.event('pointerdown',2,200,180);f.fire();f.event('pointermove',2,300,220);f.event('pointermove',1,70,80);
 assert.deepEqual(f.calls.filter(([type])=>type==='preview-box').at(-1),['preview-box',{x:70,y:80},{x:300,y:220}]);
 f.event('pointerup',firstLift,firstLift===1?60:310,firstLift===1?75:230);
 assert.deepEqual(actions(f),[['box',{x:firstLift===1?60:70,y:firstLift===1?75:80},{x:firstLift===2?310:300,y:firstLift===2?230:220}]]);
 assert.equal(f.input.active,true);f.event('pointermove',3-firstLift,400,350);f.event('pointerup',3-firstLift,400,350);assert.equal(actions(f).length,1);assert.equal(f.timers,0);assert.equal(f.input.active,false);
 f.event('pointerdown',firstLift,80,90);f.event('pointerup',firstLift,80,90);assert.equal(actions(f).at(-1)[0],'tap','pointer IDs can be reused after all fingers lift');}
});

test('a second finger cancels an in-progress selection rectangle and three fingers do not become taps',()=>{
 const f=fixture();f.box=true;f.event('pointerdown',1);f.event('pointermove',1,160,160);f.event('pointerdown',2,300,160);f.event('pointerdown',3,350,160);f.event('pointermove',3,370,160);f.event('pointerup',1,160,160);f.event('pointermove',2,320,180);f.event('pointerup',3,370,160);f.event('pointerup',2,320,180);assert.deepEqual(actions(f),[]);assert.ok(f.calls.some(([type,a])=>type==='preview-box'&&a===null));
});

test('two-finger gestures blocked by construction, target modes or minimap never place or order on release',()=>{
 for(const changeAfterDown of [false,true]){const f=fixture();f.twoFingerAllowed=changeAfterDown;f.longAllowed=false;f.event('pointerdown',1,90,80);f.event('pointerdown',2,250,200);f.twoFingerAllowed=false;f.event('pointermove',2,350,240);f.event('pointerup',2,350,240);f.event('pointermove',1,110,90);f.event('pointerup',1,110,90);assert.deepEqual(actions(f),[]);assert.equal(f.timers,0);}
});

test('cancelled pairs and an extra finger after committing cannot submit another rectangle',()=>{
 for(const reason of ['pointercancel','lostpointercapture','reset','inactive']){const f=fixture();f.event('pointerdown',1,80,90);f.event('pointerdown',2,250,200);if(reason==='reset')f.input.reset();else if(reason==='inactive')f.active=false;else f.event(reason,2);f.event('pointerup',1,80,90);f.event('pointerup',2,250,200);assert.deepEqual(actions(f),[],reason);assert.equal(f.input.active,false);}
 const f=fixture();f.event('pointerdown',1,80,90);f.event('pointerdown',2,250,200);f.event('pointerup',2,250,200);f.event('pointerdown',2,300,250);f.event('pointermove',1,100,100);f.event('pointerup',1,100,100);f.event('pointerup',2,300,250);assert.equal(actions(f).length,1);assert.equal(actions(f)[0][0],'box');
});

test('pointer cancellation, lost capture, reset on suspension, and deactivation cannot finish pending actions',()=>{
 for(const mode of ['pointercancel','lostpointercapture','reset','inactive']){const f=fixture();f.event('pointerdown');if(mode==='reset')f.input.reset();else if(mode==='inactive'){f.active=false;f.event('pointermove',1,105,100);}else f.event(mode);f.fire();f.event('pointerup');assert.deepEqual(actions(f),[],mode);assert.equal(f.input.active,false);assert.equal(f.timers,0);assert.equal(f.captures.size,0);}
});

test('mouse, pen, and inactive touch remain unconsumed; dispose removes every capture listener',()=>{
 const f=fixture();for(const type of ['mouse','pen']){const event=f.event('pointerdown',1,0,0,type);assert.equal(event.prevented,undefined);assert.equal(event.stopped,undefined);}f.active=false;assert.equal(f.event('pointerdown').prevented,undefined);assert.deepEqual(f.calls,[]);f.active=true;f.event('pointerdown');f.input.dispose();f.input.dispose();assert.equal(f.handlers.size,0);assert.equal(f.captures.size,0);assert.equal(f.timers,0);f.fire();assert.deepEqual(actions(f),[]);
});

// Exercise actual controller decisions against the real simulation, rather
// than accepting an isolated recognizer that never reaches game commands.
const source=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8');
const functions=source.slice(source.indexOf('async function mobileOrder('),source.indexOf(' mobileInput=createRTSTouchInput('));
const buildFunction=source.slice(source.indexOf('async function buildAt('),source.indexOf("\n $('#cancel-placement')"));
const selectionFeedback=source.slice(source.indexOf('function playSelectionFeedback('),source.indexOf(' function playCompletionFeedback('));
function battleFixture(){
 const sim=new BaseBattle({mapId:'legacy-frontier',ai:false,opening:'outpost',fogEnabled:false}),commands=[],notices=[];let rendered=0;
 const elements=new Map(),pans=[];const element=id=>{if(!elements.has(id))elements.set(id,{hidden:false,style:{},attrs:{},dataset:{},checked:false,setAttribute(k,v){this.attrs[k]=v;},click(){this.onclick?.();}});return elements.get(id);};
 const context={sim,localTeam:0,selected:new Set(),blueprint:null,targetOrder:null,queueOrders:false,lastGroup:null,desktopLastTap:null,drag:null,mobileInput:null,mobileBoxMode:false,mobileAddMode:false,mobileLastTap:null,audio:{play(){}},controls:{target:{}},view:{getBoundingClientRect:()=>({left:0,top:0,width:1600,height:900})},document:{dispatchEvent(){},querySelector:()=>null,activeElement:null},CustomEvent:class{constructor(type,options={}){this.type=type;this.detail=options.detail;}},$:element,performance:{now:()=>1000},panTo:(x,z)=>pans.push({x,z}),isActive:()=>true,toggle(){},ENTITIES,isFactory,statsFor,areAllied,canControl,dismissStructureSelection,contextCommand,groupMembers,groupShortcut,ORDER_NAMES,tacticalStatus,own:u=>canControl(sim,0,u.team)&&u.hp>0,ground:p=>({x:p.wx??p.x,z:p.wz??p.y}),toast:s=>notices.push(s),setMobileBoxMode(value){context.mobileBoxMode=value;},render(){rendered++;},mobileSelectionNotice(){},getSelected:()=>sim.units.find(u=>context.selected.has(u.id)),cancel(){context.blueprint=null;context.targetOrder=null;},async issue(type,payload){commands.push({type,payload});return executeCommand(sim,{type,payload},0);},hitAt(p,filter=()=>true){return sim.units.filter(filter).map(u=>({id:u.id,x:u.id*100,y:100})).sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y));}};
 context.mobileHits=(p,filter)=>context.hitAt(p,filter).filter(hit=>Math.hypot(hit.x-p.x,hit.y-p.y)<38);
 Object.assign(context,{disposed:false,localEpoch:0,buildRevision:0,buildPending:null,placementPoint:null,placementFailure:'',buildFeedback:null,buildPurchaseReason,world:()=>sim.world,terrainElevation:()=>0,ghost:{visible:false,position:{set(){}},scale:{setScalar(){}},material:{color:{set(){}}}}});context.document.body={classList:{contains:()=>true}};
 const placementFunction=source.slice(source.indexOf('function updatePlacement('),source.indexOf(' function chooseBuild('));
 vm.createContext(context);vm.runInContext(selectionFeedback+'\n'+placementFunction+'\n'+buildFunction+'\n'+functions+'\n'+source.slice(source.indexOf('function selectMobileKind('),source.indexOf(' function mobileBoxPreview('))+'\n'+source.slice(source.indexOf('function all(){'),source.indexOf(" $('#rts-orders')"))+'\n'+source.slice(source.indexOf('async function applyTargetOrder('),source.indexOf(' async function mobileOrder(')),context);return{context,sim,commands,notices,element,pans,get rendered(){return rendered;}};
}

test('touch selecting a friendly unit then tapping ground produces a real movement order; dragging is camera-only',async()=>{
 const f=battleFixture(),unit=f.sim.units.find(u=>u.team===0&&!ENTITIES[u.kind].structure);assert.ok(unit);await f.context.mobileTap({x:unit.id*100,y:100});assert.equal(f.context.selected.has(unit.id),true);assert.equal(f.commands.length,0);await f.context.mobileTap({x:0,y:0,wx:unit.x+5,wz:unit.z+4});assert.equal(f.commands.at(-1).type,'move');assert.ok(unit.goal);assert.equal(unit.hold,true);assert.ok(f.rendered>0);
});

test('touch ground cancels buildings; explicit rally mode still sets the factory destination',async()=>{
 const f=battleFixture(),factory=f.sim.units.find(u=>u.team===0&&u.kind==='factory'),extractor=f.sim.units.find(u=>u.team===0&&u.kind==='extractor');
 for(const unit of [factory,extractor]){await f.context.mobileTap({x:unit.id*100,y:100});await f.context.mobileTap({x:0,y:0});assert.equal(f.commands.length,0);assert.equal(f.context.selected.size,0);}
 await f.context.mobileTap({x:factory.id*100,y:100});f.context.beginOrder('rally');
 await f.context.mobileTap({x:0,y:0,wx:factory.x+10,wz:factory.z+4});
 assert.equal(f.commands.at(-1).type,'order');assert.ok(factory.rally);assert.equal(f.context.targetOrder,null);
});

test('touch construction prioritizes the blueprint and reaches actual build validation without issuing movement',async()=>{
 const f=battleFixture(),deposit=f.sim.oil.find(p=>f.sim.placement('extractor',p,0).ok);assert.ok(deposit);f.context.blueprint='extractor';const count=f.sim.units.length;await f.context.mobileTap({x:0,y:0,wx:deposit.x,wz:deposit.z});assert.equal(f.commands.length,1);assert.equal(f.commands[0].type,'build');assert.equal(f.sim.units.length,count+1);assert.equal(f.context.blueprint,null);assert.equal(f.sim.units.at(-1).kind,'extractor');
});

test('single-finger pan and continuous zoom preserve direction and large-map camera bounds',()=>{
 const camera=new T.PerspectiveCamera(42,16/9,1,3000);camera.position.set(0,40,26);
 const controls={target:new T.Vector3(),minDistance:19,maxDistance:200,addEventListener(){},update(){camera.lookAt(this.target);camera.updateMatrixWorld();}};controls.update();
 const nodes=new Map(),query=id=>{if(!nodes.has(id))nodes.set(id,{value:'',setAttribute(){}});return nodes.get(id)};
 const context={T,V:()=>new T.Vector3(),camera,controls,world:()=>({minX:-250,maxX:250,minZ:-250,maxZ:250}),clampRTSCamera,plane:new T.Plane(new T.Vector3(0,1,0),0),ray:new T.Raycaster(),zoomDistance,zoomPosition,installZoomScrub,document:{addEventListener(){}},$:query,isActive:()=>true,touchBattleActive:()=>true,resetTouchGestures(){}};vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function cameraGround('),source.indexOf(' function mobilePreview(')),context);
 const from={x:620,y:320,w:1280,h:720},to={x:725,y:355,w:1280,h:720},anchor=context.cameraGround(from).clone(),before=camera.position.distanceTo(controls.target);context.mobileCamera({from,to,scale:.72});const projected=anchor.project(camera);assert.ok(Math.abs((projected.x+1)*640-to.x)<.001);assert.ok(Math.abs((1-projected.y)*360-to.y)<.001);assert.ok(Math.abs(camera.position.distanceTo(controls.target)-before)<.001);
 const target=controls.target.clone(),direction=camera.position.clone().sub(target).normalize();
 for(const value of [0,500,1000,250]){context.onZoomInput({target:{id:'battle-zoom-slider',value}});assert.ok(Math.abs(camera.position.distanceTo(controls.target)-zoomDistance(value/1000,controls.minDistance,controls.maxDistance))<.001);assert.ok(camera.position.clone().sub(controls.target).normalize().distanceTo(direction)<.001);assert.equal(query('#battle-zoom-slider').value,String(value));}
 controls.maxDistance=1500;context.world=()=>({minX:-2048,maxX:2048,minZ:-1536,maxZ:1536});context.onZoomInput({target:{id:'battle-zoom-slider',value:0}});assert.ok(Math.abs(camera.position.distanceTo(controls.target)-controls.maxDistance)<.001);
});

test('minimap touch tapping and dragging navigate camera, clamp captured fingers outside the map, and suppress duplicate click',()=>{
 const f=fixture(),positions=[];f.input.dispose();f.view.getBoundingClientRect=()=>({left:10,top:20,width:200,height:100});let now=1000;
 const context={createRTSTouchInput,minimapToWorld,$:()=>f.view,disposed:false,isActive:()=>true,sim:{},targetOrder:null,queueOrders:false,world:()=>({minX:-100,maxX:100,minZ:-50,maxZ:50}),panTo:(x,z)=>positions.push([x,z]),clampRTSCamera(){},camera:{},controls:{},Date:{now:()=>now},document:{hidden:false,querySelector:()=>null}};vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function touchBattleActive('),source.indexOf(' const coords=e=>')),context);
 f.event('pointerdown',1,50,45);f.event('pointerup',1,50,45);assert.deepEqual(positions,[[-60,-25]]);f.view.onclick({pointerType:'touch',clientX:160,clientY:45});f.view.onclick({pointerType:'mouse',clientX:160,clientY:45});assert.equal(positions.length,1,'synthesized click must not duplicate the touch');
 f.event('pointerdown',1,50,45);f.event('pointermove',1,250,140);f.event('pointerup',1,250,140);assert.deepEqual(positions.at(-1),[100,50]);assert.equal(positions.length,2);
 f.event('pointerdown',1,50,45);f.event('pointerdown',2,110,65);f.event('pointermove',2,160,85);f.event('pointerup',2,160,85);f.event('pointermove',1,100,60);f.event('pointerup',1,100,60);assert.equal(positions.length,2,'two fingers on the minimap neither zoom nor pan nor become a command');
 now+=1000;f.view.onclick({pointerType:'mouse',clientX:110,clientY:70});assert.deepEqual(positions.at(-1),[0,0]);assert.equal(positions.length,3);context.minimapInput.dispose();
});

test('touch minimap navigation and target orders use the same centered map rectangle on a tall drawer',async()=>{
 const f=fixture(),positions=[],commands=[];f.input.dispose();f.view.getBoundingClientRect=()=>({left:10,top:20,width:200,height:200});
 const context={createRTSTouchInput,minimapToWorld,ORDER_NAMES,$:()=>f.view,disposed:false,isActive:()=>true,sim:{},targetOrder:null,queueOrders:false,selected:new Set([7]),world:()=>({minX:-200,maxX:200,minZ:-50,maxZ:50}),panTo:(x,z)=>positions.push([x,z]),issue:(type,payload)=>{commands.push({type,payload});return{ok:true};},cancel(){context.targetOrder=null;},clampRTSCamera(){},camera:{},controls:{},Date,document:{hidden:false,querySelector:()=>null}};vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function touchBattleActive('),source.indexOf(' const coords=e=>')),context);
 f.event('pointerdown',1,60,120);f.event('pointerup',1,60,120);assert.deepEqual(positions,[[-100,0]],'a point in the letterboxed map maps to the world at a uniform scale');
 f.event('pointerdown',1,110,25);f.event('pointerup',1,110,25);assert.deepEqual(positions.at(-1),[0,-50],'touches in the top margin clamp to the actual map edge');
 context.targetOrder={type:'attackMove'};f.event('pointerdown',1,160,132.5);f.event('pointerup',1,160,132.5);await Promise.resolve();assert.equal(commands.length,1);assert.equal(commands[0].type,'attackMove');assert.deepEqual({...commands[0].payload.point},{x:100,z:25});assert.equal(context.targetOrder,null);assert.equal(positions.length,2,'targeting from the map does not also pan the camera');context.minimapInput.dispose();
});

function minimapBattleFixture(){
 const battle=battleFixture(),touch=fixture();touch.input.dispose();touch.view.getBoundingClientRect=()=>({left:0,top:0,width:200,height:100});
 const context=battle.context;Object.assign(context,{createRTSTouchInput,minimapToWorld,Date,disposed:false,camera:{},clampRTSCamera(){},world:()=>({minX:-100,maxX:100,minZ:-50,maxZ:50})});
 const query=context.$;context.$=id=>id==='#base-minimap'?touch.view:query(id);
 vm.runInContext(source.slice(source.indexOf('function touchBattleActive('),source.indexOf(' const coords=e=>')),context);
 return{...battle,touch};
}

test('explicit factory rally on the minimap sets a real destination without moving the camera',async()=>{
 const f=minimapBattleFixture(),factory=f.sim.units.find(unit=>unit.team===0&&unit.kind==='factory');
 f.context.selected=new Set([factory.id]);f.context.targetOrder={type:'rally',payload:{ids:[factory.id]}};
 await f.context.minimapTap({x:110,y:60,w:200,h:100});
 assert.equal(f.commands.at(-1)?.type,'order');assert.ok(factory.rally);assert.equal(f.pans.length,0);assert.equal(f.context.targetOrder,null);
 f.context.minimapInput.dispose();
});

test('minimap targeting retains rejected orders and does not cancel a newer order while awaiting a response',async()=>{
 const f=minimapBattleFixture(),order={type:'attackMove',payload:{ids:[7]}};f.context.targetOrder=order;
 f.context.issue=async()=>({ok:false});await f.context.minimapTap({x:100,y:50,w:200,h:100});assert.equal(f.context.targetOrder,order);
 let respond;f.context.issue=()=>new Promise(resolve=>{respond=resolve;});const pending=f.context.minimapTap({x:100,y:50,w:200,h:100});
 const next={type:'patrol',payload:{ids:[8]}};f.context.targetOrder=next;respond({ok:true});await pending;assert.equal(f.context.targetOrder,next);
 f.context.minimapInput.dispose();
});

test('minimap queued patrol uses the original selected IDs and leaves targeting active',async()=>{
 const f=minimapBattleFixture(),order={type:'patrol',payload:{ids:[7]}};f.context.targetOrder=order;f.context.selected=new Set([8]);
 let issued;f.context.issue=async(type,payload)=>{issued={type,payload};return{ok:true};};
 await f.context.minimapTap({x:120,y:60,w:200,h:100},true);
 assert.equal(issued.type,'patrol');assert.deepEqual([...issued.payload.ids],[7]);assert.equal(issued.payload.append,true);assert.deepEqual({...issued.payload.points[0]},{x:20,z:10});assert.equal(f.context.targetOrder,order);assert.equal(f.pans.length,0);
 f.context.minimapInput.dispose();
});

test('idle gesture reset after zoom preserves immediate minimap clicks while real touch still suppresses synthetic mouse clicks',()=>{
 const f=fixture(),positions=[];f.input.dispose();f.view.getBoundingClientRect=()=>({left:10,top:20,width:200,height:100});let now=1000;
 const context={createRTSTouchInput,minimapToWorld,ORDER_NAMES,$:()=>f.view,disposed:false,isActive:()=>true,sim:{},targetOrder:null,queueOrders:false,selected:new Set(),world:()=>({minX:-100,maxX:100,minZ:-50,maxZ:50}),panTo:(x,z)=>positions.push([x,z]),clampRTSCamera(){},camera:{},controls:{},Date:{now:()=>now},document:{hidden:false,querySelector:()=>null}};
 vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function touchBattleActive('),source.indexOf(' const coords=e=>')),context);
 const mouse=()=>f.view.onclick({pointerType:'mouse',clientX:110,clientY:70});
 context.minimapInput.reset();mouse();assert.equal(positions.length,1,'external idle reset must not swallow the next click');
 f.event('pointerdown',1,110,70);f.event('pointerup',1,110,70);assert.equal(positions.length,2);mouse();assert.equal(positions.length,2,'the click synthesized after a real touch remains suppressed');
 context.minimapInput.reset();mouse();assert.equal(positions.length,2,'idle reset must not prematurely lift existing touch protection');
 now+=1000;context.minimapInput.reset();mouse();assert.equal(positions.length,3);context.minimapInput.dispose();
});

test('hidden or inactive battles discard presentation events without retaining a background backlog',()=>{
 const context={pendingEvents:[{type:'old'}],document:{hidden:true},isActive:()=>true,straitMessage,sim:{},localTeam:0};vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function queuePresentationEvents('),source.indexOf(' function ensureBattle(')),context);
 for(let i=0;i<100;i++)context.queuePresentationEvents(Array.from({length:1000},()=>({type:'shot'})));assert.equal(context.pendingEvents.length,0);context.document.hidden=false;context.queuePresentationEvents([{type:'current'}]);assert.equal(context.pendingEvents.length,1);assert.equal(context.pendingEvents[0].type,'current');context.isActive=()=>false;context.queuePresentationEvents([{type:'offscreen'}]);assert.equal(context.pendingEvents.length,0);
});

test('only local road closures notify the player and ordinary events still reach presentation',()=>{
 const notices=[],context={pendingEvents:[],document:{hidden:false},isActive:()=>true,straitMessage,sim:{},localTeam:0,toast:text=>notices.push(text)};
 vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function queuePresentationEvents('),source.indexOf(' function ensureBattle(')),context);
 context.queuePresentationEvents([{type:'routeBlocked',team:1}]);assert.equal(notices.length,0);
 context.queuePresentationEvents([{type:'routeBlocked',team:0},{type:'routeBlocked',team:0},{type:'shot'}]);
 assert.equal(notices.length,1);assert.match(notices[0],/道路受阻/);
 assert.equal(context.pendingEvents.length,1);assert.equal(context.pendingEvents[0].type,'shot');
});

test('network snapshots while hidden do not redraw the DOM and minimap',()=>{
 const context={sim:{},document:{hidden:true},getSelected(){throw new Error('background UI work');}};vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function render(force='),source.indexOf(" $('#base-unit-select').onchange")),context);assert.doesNotThrow(()=>context.render(true));
});

test('a modal or inactive view observed by the hold timer permanently cancels that gesture',()=>{
 const f=fixture();f.event('pointerdown');f.active=false;f.fire();f.active=true;f.event('pointerup');assert.deepEqual(actions(f),[]);assert.equal(f.input.active,false);assert.equal(f.captures.size,0);
});

test('touching an enemy aircraft locks its identity for pursuit instead of ordering to the ground behind its silhouette',async()=>{
 const f=battleFixture(),unit=f.sim.spawn('antiair',0,{x:0,z:0}),enemy=f.sim.spawn('interceptor',1,{x:14,z:2});f.context.selected.add(unit.id);
 await f.context.mobileTap({x:enemy.id*100,y:100,wx:14,wz:-12});const command=f.commands.at(-1);assert.equal(command.type,'attack');assert.equal(command.payload.targetId,enemy.id);assert.equal(command.payload.point,undefined);assert.equal(unit.orderQueue[0].targetId,enemy.id);
});

function targetFixture(){
 const f=battleFixture();f.context.tacticalStatus=tacticalStatus;f.context.salvageAt=salvageAt;
 vm.runInContext(source.slice(source.indexOf('async function applyTargetOrder('),source.indexOf(' async function mobileOrder(')),f.context);return f;
}

test('touch loading ignores the carrier and already embarked passengers when their silhouettes overlap a boarding unit',async()=>{
 const f=targetFixture(),carrier=f.sim.spawn('transport',0,{x:0,z:8}),passenger=f.sim.spawn('scout',0,{x:1,z:8}),cargo=f.sim.spawn('scout',0,{x:0,z:8});cargo.embarkedIn=carrier.id;carrier.cargoIds=[cargo.id];
 f.context.targetOrder={type:'load',payload:{id:carrier.id}};
 const hits=[carrier,cargo,passenger].map((u,i)=>({id:u.id,x:100+i*4,y:100}));f.context.hitAt=(p,filter=f.context.own)=>hits.filter(h=>filter(f.sim.units.find(u=>u.id===h.id)));
 await f.context.applyTargetOrder({x:100,y:100},{x:carrier.x,z:carrier.z});assert.equal(passenger.embarkedIn,carrier.id);assert.deepEqual(f.commands.map(c=>c.type),['load']);assert.equal(f.context.targetOrder.type,'load','continuous load remains active');
});

test('touch reclaiming a building ignores nearby troops, but preserves an invalid or absent target for retry',async()=>{
 const f=targetFixture(),builder=f.sim.units.find(u=>u.team===0&&u.kind==='builder'),factory=f.sim.units.find(u=>u.team===0&&u.kind==='factory');f.context.targetOrder={type:'reclaim',payload:{id:builder.id}};
 const hits=[{id:builder.id,x:100,y:100},{id:factory.id,x:104,y:100}];f.context.hitAt=(p,filter=f.context.own)=>hits.filter(h=>filter(f.sim.units.find(u=>u.id===h.id)));
 await f.context.applyTargetOrder({x:100,y:100},{x:factory.x,z:factory.z});assert.equal(builder.reclaimJob?.targetId,factory.id);assert.equal(f.context.targetOrder,null);
 f.context.targetOrder={type:'reclaim',payload:{id:builder.id}};f.context.hitAt=()=>[];await f.context.applyTargetOrder({x:100,y:100},{x:25,z:20});assert.equal(f.commands.length,1);assert.equal(f.context.targetOrder.type,'reclaim');assert.match(f.notices.at(-1),/没有可回收/);
});

test('opening another control cancels held touches without breaking the box-selection toggle',()=>{
 const main=fixture(),map=fixture(),selection={hidden:false};let mode=true;
 main.view.contains=t=>t==='battle';map.view.contains=t=>t==='map';
 const context={audio:{},mobileInput:main.input,minimapInput:map.input,drag:{},$:()=>selection,setMobileBoxMode(value){mode=value;},view:main.view,minimapCanvas:map.view};vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf('function resetTouchGestures('),source.indexOf(' function mobileToolbarClick(')),context);
 main.event('pointerdown');context.touchOutsideBattle({pointerType:'touch',target:'settings'});main.fire();main.event('pointerup');assert.deepEqual(actions(main),[]);assert.equal(selection.hidden,true);assert.equal(context.drag,null);assert.equal(mode,true,'cancel the old gesture, not the pending toolbar toggle');
 // A pinch spanning the minimap and main scene is never a second independent order.
 for(const [held,target]of [[main,'map'],[map,'battle']]){held.event('pointerdown');const event={pointerType:'touch',target,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};context.touchOutsideBattle(event);assert.equal(event.prevented,true);assert.equal(event.stopped,true);held.fire();held.event('pointerup');assert.deepEqual(actions(held),[]);}
});

test('minimap ignores held input and synthetic clicks while a modal is open or the app is hidden',()=>{
 const f=fixture(),positions=[];f.input.dispose();f.view.getBoundingClientRect=()=>({left:0,top:0,width:200,height:100});let modal=false;
 const context={createRTSTouchInput,minimapToWorld,$:()=>f.view,disposed:false,isActive:()=>true,sim:{},targetOrder:null,queueOrders:false,world:()=>({minX:-100,maxX:100,minZ:-50,maxZ:50}),panTo:(x,z)=>positions.push([x,z]),clampRTSCamera(){},camera:{},controls:{},Date,document:{hidden:false,querySelector:()=>modal?{}:null}};vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function touchBattleActive('),source.indexOf(' const coords=e=>')),context);
 f.event('pointerdown');modal=true;f.event('pointerup');f.view.onclick({clientX:80,clientY:40,pointerType:'mouse'});assert.equal(positions.length,0);
 modal=false;context.document.hidden=true;assert.equal(f.event('pointerdown').prevented,undefined);f.view.onclick({clientX:80,clientY:40,pointerType:'mouse'});assert.equal(positions.length,0);context.minimapInput.dispose();
});

test('finishing an older asynchronous target order cannot cancel a newly selected target mode',async()=>{
 const f=targetFixture(),hq=f.sim.units.find(u=>u.kind==='hq'&&u.team===0);let finish;
 f.context.targetOrder={type:'scan',payload:{id:hq.id}};f.context.issue=()=>new Promise(resolve=>finish=resolve);
 const pending=f.context.applyTargetOrder({x:0,y:0},{x:1,z:2}),next={type:'strategicStrike',payload:{id:999}};f.context.targetOrder=next;finish({ok:true});await pending;assert.equal(f.context.targetOrder,next);
});

test('selection tracks a moving unit at its displayed network position and still excludes hidden or embarked targets',()=>{
 const camera=new T.PerspectiveCamera(42,16/9,1,1000);camera.position.set(0,30,25);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const units=[{id:1,kind:'scout',x:16,z:4,hp:100,team:0},{id:2,kind:'scout',x:0,z:0,hp:100,team:1},{id:3,kind:'scout',x:0,z:0,hp:100,team:0,embarkedIn:9}],display={...units[0],x:1,z:0};
 const context={V:(...args)=>new T.Vector3(...args),sim:{units},own:u=>u.team===0,localTeam:0,isVisibleTo:(sim,team,u)=>u.team===0&&!u.embarkedIn,ENTITIES,domain:()=> 'ground',terrainElevation:()=>0,world:()=>({}),camera,battle:{visualById:new Map([[1,display]])}};vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function hitAt('),source.indexOf('\n function setMobileBoxMode(')),context);
 const projected=new T.Vector3(display.x,.8,display.z).project(camera),p={x:(projected.x+1)*640,y:(1-projected.y)*360,w:1280,h:720},hits=context.hitAt(p,()=>true);assert.equal(hits.length,1);assert.equal(hits[0].id,1);assert.ok(Math.hypot(hits[0].x-p.x,hits[0].y-p.y)<.001);
});

test('double tapping a unit selects only the same type currently on screen',async()=>{
 const f=battleFixture(),unit=f.sim.units.find(u=>u.team===0&&u.kind==='tank'),inside=f.sim.spawn('tank',0,{x:1,z:8}),outside=f.sim.spawn('tank',0,{x:2,z:8}),other=f.sim.spawn('scout',0,{x:3,z:8});
 const w=(inside.id+.5)*100,p={x:unit.id*100,y:100,w,h:600};await f.context.mobileTap(p);assert.deepEqual([...f.context.selected],[unit.id]);await f.context.mobileTap(p);assert.equal(f.context.selected.has(unit.id),true);assert.equal(f.context.selected.has(inside.id),true);assert.equal(f.context.selected.has(outside.id),false);assert.equal(f.context.selected.has(other.id),false);assert.equal(f.commands.length,0);
});

test('double-tap timing follows original pointer timestamps through delayed or batched rendering',()=>{
 for(const [label,eventTimes,handlingTimes,expected]of [
  ['fast taps separated by a slow frame',[1000,1200],[10000,10600],2],
  ['slow taps delivered together',[1000,1500],[10000,10001],1],
  ['window includes exactly 340 ms',[1000,1340],[10000,11000],2],
  ['window excludes 341 ms',[1000,1341],[10000,10001],1],
  ['a reversed timestamp starts a fresh gesture',[1000,999],[10000,10001],1],
  ['zero is a valid DOM timestamp',[0,200],[10000,10600],2],
 ]){
  const f=battleFixture(),unit=f.sim.units.find(u=>u.team===0&&u.kind==='tank'),other=f.sim.spawn('tank',0,{x:1,z:8}),touch=fixture();touch.input.dispose();let now=handlingTimes[0];
  f.context.Date={now:()=>now};f.context.view.getBoundingClientRect=()=>({left:10,top:20,width:(other.id+.5)*100,height:600});
  vm.runInContext(source.slice(source.indexOf(' const coords=e=>'),source.indexOf(' const ground=p=>'))+'\nglobalThis.touchCoords=coords;',f.context);
  const input=createRTSTouchInput({view:touch.view,isActive:()=>true,pointForEvent:f.context.touchCoords,canLongPress:()=>false,onTap:f.context.mobileTap});
  for(let i=0;i<2;i++){now=handlingTimes[i];touch.event('pointerdown',1,unit.id*100+10,120,'touch',eventTimes[i]-30);touch.event('pointerup',1,unit.id*100+10,120,'touch',eventTimes[i]);}
  assert.equal(f.context.selected.size,expected,label);assert.equal(f.commands.length,0,label);input.dispose();
 }
});

test('legacy tap fallback works without mixing DOM and wall-clock time origins',async()=>{
 for(const [label,eventTimes,handlingTimes,expected]of [
  ['both timestamps missing',[undefined,undefined],[1000,1200],2],
  ['DOM timestamp then fallback',[1000,undefined],[1000,1200],1],
  ['fallback then DOM timestamp',[undefined,1200],[1000,1200],1],
  ['invalid timestamp uses fallback',[NaN,Infinity],[1000,1200],2],
  ['negative timestamp uses fallback',[-1,undefined],[1000,1200],2],
 ]){
  const f=battleFixture(),unit=f.sim.units.find(u=>u.team===0&&u.kind==='tank'),other=f.sim.spawn('tank',0,{x:1,z:8});let now=handlingTimes[0];f.context.Date={now:()=>now};
  for(let i=0;i<2;i++){now=handlingTimes[i];await f.context.mobileTap({x:unit.id*100,y:100,w:(other.id+.5)*100,h:600,timeStamp:eventTimes[i]});}
  assert.equal(f.context.selected.size,expected,label);assert.equal(f.commands.length,0,label);
 }
});

test('add selection toggles individual units and ignores empty ground instead of moving the army',async()=>{
 const f=battleFixture(),units=f.sim.units.filter(u=>u.team===0&&!ENTITIES[u.kind].structure).slice(0,2);f.context.mobileAddMode=true;
 for(const unit of units)await f.context.mobileTap({x:unit.id*100,y:100,w:1600,h:900});assert.equal(f.context.selected.size,2);
 await f.context.mobileTap({x:units[0].id*100,y:100,w:1600,h:900});assert.deepEqual([...f.context.selected],[units[1].id]);await f.context.mobileTap({x:0,y:0,wx:20,wz:10,w:1600,h:900});assert.equal(f.commands.length,0);assert.equal(f.context.selected.size,1);
});

test('held rectangle selection and additive boxes select troops but never buildings or issue movement',()=>{
 const f=battleFixture(),troops=f.sim.units.filter(u=>u.team===0&&!ENTITIES[u.kind].structure),first=troops[0],second=troops[1];f.context.selectMobileBox({x:first.id*100-10,y:90},{x:first.id*100+10,y:110,w:1600,h:900});assert.deepEqual([...f.context.selected],[first.id]);f.context.mobileAddMode=true;f.context.selectMobileBox({x:second.id*100-10,y:90},{x:second.id*100+10,y:110,w:1600,h:900});assert.equal(f.context.selected.has(first.id),true);assert.equal(f.context.selected.has(second.id),true);assert.equal(f.commands.length,0);
});

test('actual controller two-finger hookup selects units with visible rectangle feedback, without move/build side effects',()=>{
 for(const mode of ['select','add','build','target']){const f=battleFixture(),touch=fixture();touch.input.dispose();const troops=f.sim.units.filter(u=>u.team===0&&!ENTITIES[u.kind].structure),a=troops[0],b=troops[1],extra=troops[2];
 Object.assign(f.context,{view:touch.view,createRTSTouchInput,touchBattleActive:()=>true,coords:e=>({x:e.clientX,y:e.clientY,w:1600,h:900,timeStamp:e.timeStamp}),mobilePreview(){},mobileCamera(){assert.fail('multi-touch cannot move the camera');}});
 if(mode==='add'){f.context.mobileAddMode=true;f.context.selected.add(extra.id);}if(mode==='build')f.context.blueprint='extractor';if(mode==='target')f.context.targetOrder={type:'attackMove',payload:{ids:[extra.id]}};
 vm.runInContext(source.slice(source.indexOf('function mobileBoxPreview('),source.indexOf(' function cameraGround('))+'\n'+source.slice(source.indexOf(' mobileInput=createRTSTouchInput('),source.indexOf(" view.addEventListener('contextmenu'")),f.context);
 touch.event('pointerdown',1,a.id*100-20,75,'touch',1000);touch.event('pointerdown',2,b.id*100+20,125,'touch',1050);touch.event('pointermove',2,b.id*100+25,130,'touch',1100);
 if(mode==='select'||mode==='add'){const box=f.element('#selection-box');assert.equal(box.hidden,false);assert.equal(box.dataset.count,'2');assert.equal(box.style.left,`${a.id*100-20}px`);assert.equal(box.style.height,'55px');}
 touch.event('pointerup',1,a.id*100-20,75,'touch',1200);touch.event('pointermove',2,1500,800,'touch',1220);touch.event('pointerup',2,1500,800,'touch',1250);
 assert.deepEqual([...f.context.selected].sort((a,b)=>a-b),mode==='select'?[a.id,b.id]:mode==='add'?[a.id,b.id,extra.id]:[]);assert.equal(f.commands.length,0,mode);assert.equal(f.element('#selection-box').hidden,true);if(mode==='build')assert.equal(f.context.blueprint,'extractor');if(mode==='target')assert.equal(f.context.targetOrder.type,'attackMove');f.context.mobileInput.dispose();}
});

test('continuous zoom resets held gestures, retains selection and pending target, never issuing commands',()=>{
 const f=battleFixture(),unit=f.sim.units.find(u=>u.team===0&&u.kind==='tank');let resets=0;
 const camera=new T.PerspectiveCamera();camera.position.set(0,40,30);const controls={target:new T.Vector3(),minDistance:19,maxDistance:300,update(){},addEventListener(){}};
 f.context.document.addEventListener=()=>{};f.context.selected.add(unit.id);f.context.targetOrder={type:'attackMove',payload:{ids:[unit.id]}};Object.assign(f.context,{camera,controls,zoomDistance,zoomPosition,installZoomScrub,touchBattleActive:()=>true,isActive:()=>true,clampRTSCamera(){},world:()=>({}),resetTouchGestures:()=>resets++});
 vm.runInContext(source.slice(source.indexOf('function syncZoom('),source.indexOf(' function mobilePreview(')),f.context);
 for(const value of [0,600,1000])f.context.onZoomInput({target:{id:'battle-zoom-slider',value}});
 assert.equal(resets,3);assert.equal(f.context.selected.has(unit.id),true);assert.equal(f.context.targetOrder.type,'attackMove');assert.equal(f.commands.length,0);assert.ok(Math.abs(camera.position.distanceTo(controls.target)-19)<.001);
 f.context.touchBattleActive=()=>false;f.context.onZoomInput({target:{id:'battle-zoom-slider',value:0}});assert.equal(resets,3,'modal and inactive views cannot zoom the battlefield');
});

test('the real selection notice publishes observer state and excludes previously selected player units',()=>{
 const f=battleFixture(),notices=[];f.context.selected.add(f.sim.units.find(u=>u.team===0&&u.kind==='tank').id);f.context.localTeam=null;f.context.own=u=>u.hp>0&&canControl(f.sim,f.context.localTeam,u.team);f.context.mobileSelectionKey='';f.context.document.dispatchEvent=e=>notices.push(e.detail);
 vm.runInContext(source.slice(source.indexOf('function mobileSelectionNotice('),source.indexOf(' function selectMobileKind(')),f.context);f.context.mobileSelectionNotice();assert.equal(notices.length,1);assert.equal(notices[0].observer,true);assert.equal(notices[0].count,0);assert.equal(notices[0].movable,false);assert.match(notices[0].prompt,/只读观战/);
 f.context.localTeam=0;f.context.mobileSelectionNotice();assert.equal(notices.at(-1).observer,false);assert.equal(notices.at(-1).count,1);assert.equal(notices.at(-1).movable,true);
});

test('a second finger replaces the held rectangle with its two current corners, never committing the stale origin',()=>{
 const f=fixture();f.event('pointerdown');f.fire();f.event('pointermove',1,150,160);f.event('pointerdown',2,300,200);f.event('pointermove',2,340,210);f.event('pointerup',2,340,210);f.event('pointerup',1,150,160);assert.deepEqual(actions(f),[['long',{x:100,y:100}],['box',{x:150,y:160},{x:340,y:210}]]);
});

test('stationary holding releases as selection rather than an accidental move order',()=>{
 const f=fixture();f.event('pointerdown');f.fire();f.event('pointerup');assert.deepEqual(actions(f),[['long',{x:100,y:100}],['box',{x:100,y:100},{x:100,y:100}]]);
});

test('the clear command actually deselects troops, cancels pending targets and disables additive selection',()=>{
 const f=battleFixture(),unit=f.sim.units.find(u=>u.team===0&&!ENTITIES[u.kind].structure);f.context.selected.add(unit.id);f.context.mobileAddMode=true;f.context.targetOrder={type:'scan',payload:{id:unit.id}};f.context.touchBattleActive=()=>true;f.context.cancelMobileInput=()=>{};
 vm.runInContext(source.slice(source.indexOf('function mobileToolbarClick('),source.indexOf(" document.addEventListener('click',mobileToolbarClick)")),f.context);f.context.mobileToolbarClick({target:{closest:()=>({id:'mobile-cancel'})}});assert.equal(f.context.selected.size,0);assert.equal(f.context.targetOrder,null);assert.equal(f.context.mobileAddMode,false);assert.equal(f.commands.length,0);
});

function installDesktopRoutes(f){
 const handlers=new Map(),keys=new Map();Object.assign(f.context.view,{focus(){},setPointerCapture(){},addEventListener:(type,fn)=>handlers.set(type,fn)});f.context.window={addEventListener:(type,fn)=>keys.set(type,fn)};
 vm.runInContext(source.slice(source.indexOf(' const coords=e=>'),source.indexOf(' const ground=p=>'))+'\n'+source.slice(source.indexOf(" view.addEventListener('contextmenu'"),source.indexOf("\n document.addEventListener('visibilitychange'")),f.context);
 const event=(extra={})=>({clientX:10,clientY:8,pointerId:1,pointerType:'mouse',button:0,timeStamp:1000,shiftKey:false,preventDefault(){this.prevented=true;},...extra});
 return{async click(extra){const e=event(extra);handlers.get('pointerdown')(e);await handlers.get('pointerup')(e);return e;},async key(code,extra={}){const e=event({code,...extra});await keys.get('keydown')(e);await Promise.resolve();return e;}};
}

test('A requests an attack-move destination; desktop Shift right-click appends real movement and target clicks carry identity',async()=>{
 const f=battleFixture(),unit=f.sim.units.find(u=>u.team===0&&u.kind==='tank'),friend=f.sim.units.find(u=>u.team===0&&u.kind==='builder'),enemy=f.sim.spawn('tank',1,{x:13,z:2}),desktop=installDesktopRoutes(f);f.context.selected.add(unit.id);
 await desktop.key('KeyA');assert.equal(f.commands.length,0,'A alone cannot attack an assumed enemy base');assert.equal(f.context.targetOrder.type,'attackMove');assert.equal(f.element('#order-prompt').hidden,false);
 await desktop.click({clientX:5,clientY:6});assert.equal(f.commands.at(-1).type,'attackMove');assert.equal(f.context.targetOrder,null);assert.deepEqual({...unit.orderQueue[0].point},{x:5,z:6});
 await desktop.click({button:2,shiftKey:true,clientX:10,clientY:8});assert.equal(f.commands.at(-1).payload.append,true);assert.equal(unit.orderQueue.length,2);assert.equal(unit.orderQueue[1].type,'move');
 await desktop.click({button:2,clientX:enemy.id*100,clientY:100});assert.equal(f.commands.at(-1).type,'attack');assert.equal(f.commands.at(-1).payload.targetId,enemy.id);assert.equal(unit.orderQueue[0].type,'attack');
 await desktop.click({button:2,clientX:friend.id*100,clientY:100});assert.equal(f.commands.at(-1).type,'guard');assert.equal(unit.orderQueue[0].targetId,friend.id);
});

test('Android attack and continuous-order controls wait for chosen map targets and append through the simulation',async()=>{
 const f=battleFixture(),unit=f.sim.units.find(u=>u.team===0&&u.kind==='tank');f.context.selected.add(unit.id);f.context.touchBattleActive=()=>true;
 vm.runInContext(source.slice(source.indexOf('function mobileToolbarClick('),source.indexOf(" document.addEventListener('click',mobileToolbarClick)")),f.context);
 f.context.mobileToolbarClick({target:{closest:()=>({id:'mobile-resume'})}});assert.equal(f.commands.length,0);assert.equal(f.context.targetOrder.type,'attackMove');
 await f.context.mobileTap({x:0,y:0,wx:5,wz:7,w:1600,h:900});assert.equal(f.commands.at(-1).type,'attackMove');assert.deepEqual({...unit.orderQueue[0].point},{x:5,z:7});
 f.context.queueOrders=true;f.context.beginOrder('patrol');await f.context.mobileTap({x:0,y:0,wx:10,wz:8,w:1600,h:900});assert.equal(f.commands.at(-1).payload.append,true);assert.equal(unit.orderQueue[1].type,'patrol');assert.equal(f.context.targetOrder.type,'patrol','continuous ordering remains active');
 const before=unit.orderQueue.length;await f.context.mobileTap({x:0,y:0,wx:15,wz:6,w:1600,h:900});assert.equal(unit.orderQueue.length,before+1);
});

test('Ctrl-number saves a real control group, number recalls it and double-number focuses without issuing orders',async()=>{
 const f=battleFixture(),units=f.sim.units.filter(u=>u.team===0&&!ENTITIES[u.kind].structure).slice(0,2),desktop=installDesktopRoutes(f);f.context.selected=new Set(units.map(u=>u.id));
 const save=await desktop.key('Digit3',{ctrlKey:true});assert.equal(save.prevented,true);assert.equal(f.commands.at(-1).type,'controlGroup');assert.deepEqual([...f.sim.controlGroups[0][3]],units.map(u=>u.id));
 f.context.selected.clear();await desktop.key('Digit3');assert.deepEqual([...f.context.selected],units.map(u=>u.id));assert.equal(f.pans.length,0);
 f.context.performance.now=()=>1150;await desktop.key('Digit3');assert.equal(f.pans.length,1);assert.equal(f.commands.length,1,'group recall and camera focus are not movement commands');
 const extra=f.sim.units.find(u=>u.team===0&&u.kind==='scout');f.context.selected=new Set([extra.id]);await desktop.key('Digit3',{shiftKey:true});assert.equal(f.context.selected.size,3);
 const before=[...f.context.selected];f.context.document.activeElement={tagName:'INPUT'};await desktop.key('Digit1');assert.deepEqual([...f.context.selected],before,'typing numbers in a form does not change army selection');
});
