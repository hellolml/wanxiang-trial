import test from 'node:test';
import assert from 'node:assert/strict';
import {androidNativeBridge,isAndroidClient,isMobileClient,configureViewportSafeArea} from '../src/rts/mobile-platform.js';
import {createAndroidBridge,saveAndroidFile} from '../src/rts/android-bridge.js';
import {renderProfile,applyRenderSettings} from '../src/rts/legion-settings.js';

function fixture(){
 const calls=[],listeners=new Map();let mode='lobby',dialogs=[],drawer=false,confirm=true;
 const host={location:{search:''},document:{querySelectorAll:()=>dialogs},btoa,
  confirm:()=>confirm,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),
  WanxiangAndroidBridge:{getPlatform:()=> 'Android',ready:()=>calls.push('ready'),exit:()=>calls.push('exit'),saveFile:(...args)=>{calls.push(args);return true;}}
 };
 const options={host,getMode:()=>mode,closeDrawers:()=>{const had=drawer;drawer=false;return had;},cancelInput:()=>calls.push('cancel'),pauseAudio:async()=>calls.push('mute'),resumeAudio:async()=>calls.push('unmute'),
  prepareReturn:async options=>calls.push(options?.background?'background-save':'save'),routeToLobby:async()=>{calls.push('lobby');mode='lobby';},dispose:async()=>calls.push('dispose'),onError:error=>calls.push(error.message),onFileResult:r=>calls.push(r),onBusy:value=>calls.push(value)};
 return{host,calls,listeners,options,setMode:v=>mode=v,setDrawer:v=>drawer=v,setConfirm:v=>confirm=v,setDialogs:v=>dialogs=v};
}
test('mobile preview flag never grants native Android capability',()=>{
 const preview={location:{search:'?platform=android'}};
 assert.equal(isAndroidClient(preview),true);assert.equal(isMobileClient(preview),true);assert.equal(androidNativeBridge(preview),null);assert.equal(createAndroidBridge({host:preview}),null);
 assert.equal(isAndroidClient({}),false);assert.equal(isMobileClient({matchMedia:()=>({matches:true})}),true);assert.equal(androidNativeBridge({WanxiangAndroidBridge:{getPlatform(){throw Error('old bridge');}}}),null);
});
test('only a real padded Android viewport disables browser cutout margins, and preview resets stale ownership',()=>{
 const document={body:{dataset:{}}};
 assert.equal(configureViewportSafeArea(document,{location:{search:'?platform=android'}}),'browser');
 assert.equal(document.body.dataset.safeAreaOwner,'browser');
 assert.equal(configureViewportSafeArea(document,fixture().host),'native');
 assert.equal(document.body.dataset.safeAreaOwner,'native');
 assert.equal(configureViewportSafeArea(document,{navigator:{userAgent:'WanxiangAndroid/0.45'}}),'browser');
 assert.equal(document.body.dataset.safeAreaOwner,'browser');
 assert.equal(configureViewportSafeArea(document,{WanxiangAndroidBridge:{getPlatform(){throw Error('unavailable');}}}),'browser');
 assert.equal(configureViewportSafeArea(null,fixture().host),'native');
});
test('Android back first dismisses modal, then drawer, then returns from battle, with no premature exit',async()=>{
 const f=fixture();createAndroidBridge(f.options);let closed=0;
 f.setDialogs([{close(){closed++;}}]);await f.host.wanxiangAndroidBack();assert.equal(closed,1);assert.deepEqual(f.calls,[]);
 f.setDialogs([]);f.setDrawer(true);await f.host.wanxiangAndroidBack();assert.deepEqual(f.calls,[]);
 f.setMode('rts');await f.host.wanxiangAndroidBack();assert.deepEqual(f.calls,['cancel','lobby']);
 f.setConfirm(false);await f.host.wanxiangAndroidBack();assert.equal(f.calls.includes('exit'),false);
});
test('exit waits for save and disposal, and concurrent back cannot double-exit',async()=>{
 const f=fixture();let release;f.options.prepareReturn=()=>new Promise(resolve=>{f.calls.push('save');release=resolve;});const bridge=createAndroidBridge(f.options);
 bridge.ready();bridge.ready();assert.deepEqual(f.calls,['ready']);
 const first=bridge.exit(),second=bridge.exit();assert.equal(first,second);await Promise.resolve();assert.equal(f.calls.includes('exit'),false);release();assert.equal(await first,true);
 assert.deepEqual(f.calls,['ready',true,'cancel','save','dispose','exit',false]);bridge.dispose();assert.equal(f.host.wanxiangAndroidBack,undefined);assert.equal(f.listeners.size,0);
});
test('save failure prevents native exit and restores interaction',async()=>{
 const f=fixture();f.options.prepareReturn=async()=>{throw Error('存档空间不足');};const bridge=createAndroidBridge(f.options);assert.equal(await bridge.exit(),false);assert.equal(f.calls.includes('exit'),false);assert.equal(f.calls.includes('dispose'),false);assert.equal(f.calls.includes(false),true);
 assert.equal(f.calls.filter(call=>call==='存档空间不足').length,1,'one failure is reported once');
});
test('interrupted audio suspension cannot prevent background autosave, and a failed save can be retried',async()=>{
 const f=fixture();let attempts=0;f.options.pauseAudio=async()=>{throw Error('AudioContext closed');};
 f.options.prepareReturn=async()=>{f.calls.push('save');if(++attempts===1)throw Error('Storage full');};
 const bridge=createAndroidBridge(f.options);await bridge.pause();await bridge.pause();
 assert.equal(attempts,2);assert.equal(f.calls.filter(call=>call==='Storage full').length,1);assert.equal(f.calls.filter(call=>call==='AudioContext closed').length,2);
 assert.equal(f.calls.includes('exit'),false);
});
test('queued lifecycle callbacks cannot touch a disposed runtime after a successful exit',async()=>{
 const f=fixture();let release;f.options.prepareReturn=()=>new Promise(resolve=>{release=resolve;});const bridge=createAndroidBridge(f.options);
 const exit=bridge.exit();await Promise.resolve();const resume=bridge.resume(),pause=bridge.pause();release();await exit;await resume;await pause;
 assert.equal(f.calls.includes('unmute'),false);assert.equal(f.calls.includes('mute'),false);assert.equal(f.calls.filter(call=>call==='exit').length,1);
});
test('background saves are serialized with resume audio and do not close file dialogs',async()=>{
 const f=fixture();let closed=0;f.setDialogs([{close(){closed++;}}]);const bridge=createAndroidBridge(f.options);
 await bridge.pause();await bridge.resume();assert.deepEqual(f.calls,['cancel','mute','background-save','unmute']);assert.equal(closed,0);
 f.listeners.get('wanxiangandroidfile')({detail:{ok:true,name:'存档.json'}});assert.deepEqual(f.calls.at(-1),{ok:true,name:'存档.json'});
});
test('Android file export preserves UTF-8 and refuses unavailable or oversized payloads',async()=>{
 const f=fixture(),json=JSON.stringify({地图:'澄江油田',level:3});assert.equal(await saveAndroidFile(new Blob([json],{type:'application/json'}),'存档.json',f.host),true);
 assert.deepEqual(f.calls[0].slice(0,2),['存档.json','application/json']);assert.equal(Buffer.from(f.calls[0][2],'base64').toString('utf8'),json);
 assert.equal(await saveAndroidFile(new Blob(['{}']),'save.json',{}),false);await assert.rejects(saveAndroidFile({size:25e6+1},'big.json',f.host),/25 MB/);
});
test('phone quality caps framebuffer cost independently of unchanged desktop profiles',()=>{
 const mobile=renderProfile({quality:'balanced'},3,true),high=renderProfile({quality:'high'},3,true);
 assert.equal(mobile.pixelRatio,3);assert.equal(mobile.samples,0);assert.equal(mobile.maxFPS,30);assert.equal(high.pixelRatio,3);assert.equal(high.samples,2);assert.equal(high.maxFPS,60);assert.equal(high.shadowSize,2048);assert.equal(high.ao,false);assert.equal(renderProfile({quality:'balanced'},3).pixelRatio,2);assert.equal(renderProfile({quality:'high'},3).shadowSize,4096);
 const ao={},bloom={},renderer={getPixelRatio:()=>1,setPixelRatio(){},shadowMap:{}},sun={shadow:{mapSize:{x:2048,set(){}}}};
 applyRenderSettings({quality:'high'},{renderer,composer:{setPixelRatio(){}},sun,ao,bloom,mode:'arsenal',night:true,hdrSupported:false});assert.equal(ao.enabled,false);assert.equal(bloom.enabled,false);
});
