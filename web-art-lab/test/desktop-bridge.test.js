import {createCompletionFeedback} from '../src/rts/completion-feedback.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createDesktopBridge,desktopContext,desktopInitialMode} from '../src/rts/desktop-bridge.js';
function host(){const messages=[];return{messages,WanxiangDesktop:{entry:'rts',version:'0.26',integration:1},webkit:{messageHandlers:{wanxiang:{postMessage:message=>messages.push(message)}}}};}
test('desktop integration requires the native marker and bridge; browser mode remains untouched',()=>{
 assert.equal(desktopContext({}),null);assert.equal(desktopContext({WanxiangDesktop:{entry:'rts',integration:1}}),null);for(const entry of ['lobby','rts','practice','gallery','rooms','arsenal','saves','settings']){const native=host();native.WanxiangDesktop.entry=entry;assert.equal(desktopContext(native).entry,entry);}const native=host();native.WanxiangDesktop.entry='https://elsewhere.invalid';assert.equal(desktopContext(native),null);
 const ordinary={};assert.equal(createDesktopBridge({host:ordinary}),null);assert.equal(ordinary.wanxiangPrepareReturn,undefined);
});
test('return waits for pause/full-save before disposing or notifying native and deduplicates concurrent close requests',async()=>{
 const native=host(),calls=[];let release;const pending=new Promise(resolve=>{release=resolve;}),bridge=createDesktopBridge({host:native,prepareReturn:async()=>{calls.push('prepare');await pending;calls.push('saved');},dispose:async()=>{calls.push('disposed');},onReturning:busy=>calls.push(busy)});
 bridge.ready();bridge.ready();assert.deepEqual(native.messages,[{type:'ready'}]);const first=native.wanxiangPrepareReturn(),second=bridge.prepareReturn();assert.equal(first,second);assert.deepEqual(calls,[true,'prepare']);assert.equal(native.messages.length,1);release();assert.equal(await first,true);assert.deepEqual(calls,[true,'prepare','saved','disposed']);assert.deepEqual(native.messages.at(-1),{type:'return'});assert.equal(await bridge.prepareReturn(),true);assert.equal(native.messages.length,2);
});
test('save failure preserves the window/runtime and native LAN replies are matched by request identity',async()=>{
 const native=host(),errors=[],busy=[];let disposed=false;const bridge=createDesktopBridge({host:native,prepareReturn:async()=>{throw new Error('quota');},dispose(){disposed=true;},onError:error=>errors.push(error.message),onReturning:value=>busy.push(value)});
 assert.equal(await bridge.prepareReturn(),false);assert.equal(disposed,false);assert.deepEqual(native.messages,[]);assert.deepEqual(errors,['quota']);assert.deepEqual(busy,[true,false]);
 const request=bridge.enableLAN(),message=native.messages.at(-1);assert.equal(message.type,'enableLAN');assert.equal(Object.hasOwn(message,'controlToken'),false);native.wanxiangNativeResult('old-request',{ok:true});native.wanxiangNativeResult(message.requestId,{ok:true,urls:['http://10.0.0.2:19727/']});assert.deepEqual((await request).urls,['http://10.0.0.2:19727/']);
 const failed=bridge.enableLAN();native.wanxiangNativeResult(native.messages.at(-1).requestId,{ok:false,reason:'occupied'});await assert.rejects(failed,/occupied/);
});

const source=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8'),prepareSource=source.slice(source.indexOf('function clearNetworkMatch('),source.indexOf('async function dispose('));
function returnFixture({online=false,saved=true,sim={},pendingInitialization=null}={}){const calls=[],context={completionFeedback:createCompletionFeedback(),pendingInitialization,sim,running:true,networkStarted:online,netTime:4,localEpoch:1,selected:new Set([7]),pendingSelect:7,pendingEvents:[{}],workerNeedsReset:false,workerMetrics:{},saveTimer:30,uiKey:'selected',workerBusy:false,battle:{group:{visible:true}},cancel(){},session:{online,async settleConnection(){},async leave(options){calls.push(['leave',options.reset]);},async save(id,quiet){calls.push(['save',id,quiet]);return saved;}},worker:{dispose(){},async setRunning(value){calls.push(['run',value]);}}};vm.createContext(context);vm.runInContext(prepareSource,context);return{calls,context,prepare:()=>context.prepareReturn()};}
test('actual controller return saves authoritative paused state and never saves a filtered online preview',async()=>{
 const local=returnFixture();await local.prepare();assert.deepEqual(local.calls,[['run',false],['save','auto',true]]);assert.equal(local.context.running,false);
 const failed=returnFixture({saved:false});await assert.rejects(failed.prepare(),/自动保存失败/);
 const online=returnFixture({online:true,pendingInitialization:Promise.resolve(false)});await online.prepare();assert.deepEqual(online.calls,[['leave',false]]);assert.equal(online.context.sim,null);assert.equal(online.context.worker,null);assert.equal(online.context.networkStarted,false);assert.equal(online.context.selected.size,0);assert.equal(online.context.battle.group.visible,false);
 const gallery=returnFixture({sim:null});await gallery.prepare();assert.deepEqual(gallery.calls,[]);
});

test('rooms entry starts without a local battle so lobby-only visits preserve previous autosaves',()=>{
 assert.equal(desktopInitialMode({entry:'rooms'}),'gallery');assert.equal(desktopInitialMode({entry:'gallery'}),'gallery');assert.equal(desktopInitialMode({entry:'practice'}),'rts');assert.equal(desktopInitialMode({entry:'rts'}),'rts');assert.equal(desktopInitialMode(null),'lobby');for(const entry of ['saves','settings'])assert.equal(desktopInitialMode({entry}),'gallery');assert.equal(desktopInitialMode({entry:'arsenal'}),'arsenal');
 const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');assert.match(source,/setMode\(desktopInitialMode\(desktop\)\)/);
});

test('return waits for an in-flight join before choosing leave versus local autosave',async()=>{
 const f=returnFixture();let release;f.context.session.settleConnection=()=>new Promise(resolve=>{release=()=>{f.context.session.online=true;resolve();};});const returning=f.prepare();assert.deepEqual(f.calls,[]);release();await returning;assert.deepEqual(f.calls,[['leave',false]]);
});

test('standalone opens the same-window lobby and keeps native exit separate from routing',async()=>{const native=host();native.WanxiangDesktop={entry:'lobby',version:'0.32',integration:1,standalone:true};assert.equal(desktopContext(native).standalone,true);assert.equal(desktopInitialMode(desktopContext(native)),'lobby');let disposed=false;const bridge=createDesktopBridge({host:native,prepareReturn:async()=>{},dispose:()=>{disposed=true;}});bridge.reportRoute('rts');bridge.reportRoute('lobby');assert.equal(disposed,false);assert.deepEqual(native.messages.map(m=>m.type),['route','route']);const hero=bridge.heroAdventure();const request=native.messages.at(-1);assert.equal(request.type,'heroAdventure');native.wanxiangNativeResult(request.requestId,{ok:true});await hero;assert.equal(disposed,false);await bridge.prepareReturn();assert.equal(disposed,true);assert.equal(native.messages.at(-1).type,'return');});
