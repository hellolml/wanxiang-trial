import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRuntimeGate} from '../src/rts/runtime-gate.js';
import {desktopInitialMode} from '../src/rts/desktop-bridge.js';

test('preheat and concurrent entry share one import and create one runtime',async()=>{
 let delivered,loads=0,mounts=0,disposed=0;
 const gate=createRuntimeGate(()=>{loads++;return new Promise(resolve=>{delivered=resolve;});},
  module=>{mounts++;return {module,dispose(){disposed++;}};});
 const preparation=gate.prepare();
 assert.equal(preparation,gate.prepare());
 const a=gate.open(),b=gate.open();
 assert.equal(mounts,0);await Promise.resolve();assert.equal(loads,1);
 delivered('models');await preparation;
 assert.equal(await a,await b);assert.equal(gate.current,await gate.open());assert.equal(mounts,1);
 await gate.dispose();await gate.dispose();
 assert.equal(disposed,1);await assert.rejects(gate.open(),/退出/);
});

test('failed imports allow retry and exiting mid-download cannot start a hidden game',async()=>{
 let count=0,mounts=0;
 const gate=createRuntimeGate(async()=>{if(!count++)throw new Error('offline');return {};},()=>{mounts++;return {};});
 await assert.rejects(gate.open(),/offline/);
 assert.equal(gate.current,null);await gate.open();
 assert.equal(count,2);assert.equal(mounts,1);
 let release;
 const exiting=createRuntimeGate(()=>new Promise(resolve=>{release=resolve;}),()=>{mounts++;});
 const request=exiting.open();await Promise.resolve();await exiting.dispose();release();
 await assert.rejects(request,/退出/);assert.equal(mounts,1);
});

const entry=readFileSync(new URL('../src/entry.js',import.meta.url),'utf8')
 .replace(/^import .*;$/gm,'').replace("import('./main.js')","loadGame()");
function harness(entryPoint=null){
 const calls=[],elements=new Map(),attributes=new Map();
 function element(id){
  if(!elements.has(id))elements.set(id,{dataset:{},classList:{add(){},remove(){},toggle(){}},insertAdjacentHTML(){},append(){},
   setAttribute(key,value){attributes.set(id+key,value);}});
  return elements.get(id);
 }
 let lobby,android,desktop,firstFrame;
 const document={body:element('body'),documentElement:element('html'),querySelector:element};
 const ready=new Promise(resolve=>{firstFrame=resolve;});
 const game={ready,mode:'rts',routeToLobby:async()=>calls.push('lobby'),routeFromLobby:(id,intent)=>calls.push([id,intent]),
  startFromLobby:async options=>{calls.push(options);return true;},dispose:async()=>calls.push('dispose'),
  pauseAudio:async()=>calls.push('pause'),resumeAudio:async()=>calls.push('resume'),closeDrawers:()=>true,
  baseMode:{prepareReturn:o=>calls.push(['save',o]),canResume:true,campaign:{id:'river-defense'},cancelMobileInput(){}}};
 const context={document,window:{},createRuntimeGate,desktopInitialMode,
  isMobileClient:()=>false,isAndroidClient:()=>false,configureViewportSafeArea(){},desktopContext:()=>entryPoint?{entry:entryPoint}:null,
  installDialogDismiss:()=>()=>calls.push('dismiss'),requestAnimationFrame:cb=>cb(),clearTimeout(){},setTimeout(){},
  createCommandLobby:options=>{lobby=options;return{show:b=>calls.push(['show',b])};},
  createDesktopBridge:opts=>{desktop=opts;return entryPoint?{reportRoute:name=>calls.push(['route',name]),ready:()=>calls.push('ready')}:null;},
  createAndroidBridge:opts=>{android=opts;return null;},
  loadGame:async()=>{calls.push('load');return {createGameRuntime:()=>{calls.push('mount');return game;}};}};
 vm.runInNewContext(entry,context);
 return {calls,lobby,android,desktop,firstFrame,document,element,context};
}

test('lobby, native return and preheat need no scene, all deployed routes share it afterwards',async()=>{
 const f=harness('lobby');
 assert.deepEqual(f.calls,[['show',true],['route','lobby'],'ready']);
 assert.equal(f.lobby.canResume(),false);assert.equal(f.android.getMode(),'lobby');
 assert.equal(f.document.documentElement.dataset.ready,'true');
 await f.lobby.onRoute('lobby');await f.desktop.prepareReturn();
 f.lobby.onPrepare('four-continents');await Promise.resolve();
 assert.equal(f.calls.at(-1),'load');assert.ok(!f.calls.includes('mount'));
 await f.lobby.onRoute('rooms','create');
 assert.equal(f.lobby.canResume(),true);assert.equal(f.lobby.getCampaign().id,'river-defense');
 assert.equal(f.element('#runtime-loading').hidden,true);
 assert.equal(f.android.getMode(),'rts');
 await f.lobby.onStart({mapId:'four-continents',fresh:true});
 await f.lobby.onResume();await f.lobby.onRoute('gallery');await f.lobby.onRoute('settings');
 assert.equal(f.calls.filter(x=>x==='mount').length,1);assert.equal(f.calls.filter(x=>x==='load').length,1);
 assert.ok(f.calls.some(args=>args[0]==='rooms'&&args[1]==='create'));
 assert.ok(f.calls.some(x=>x.fresh===false));
 await f.android.pauseAudio();await f.android.prepareReturn({background:true});await f.android.resumeAudio();
 assert.deepEqual(f.calls.slice(-3),['pause',['save',{background:true}],'resume']);
 await f.desktop.dispose();assert.deepEqual(f.calls.slice(-2),['dismiss','dispose']);
});

test('direct desktop shortcuts wait for the first rendered frame before reporting readiness',async()=>{
 for(const route of ['rts','practice','rooms','gallery','settings','arsenal','saves']){
  const f=harness(route);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(f.calls,['load','mount'],route);
  f.firstFrame();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(f.calls,['load','mount','ready']);
 }
});

test('a failed lobby action hides the load indicator and the user can retry',async()=>{
 const f=harness(),original=f.context.loadGame;
 f.context.loadGame=async()=>{throw new Error('offline');};
 await assert.rejects(f.lobby.onStart({}),/offline/);
 assert.equal(f.element('#runtime-loading').hidden,true);
 f.context.loadGame=original;
 assert.equal(await f.lobby.onStart({}),true);
});
