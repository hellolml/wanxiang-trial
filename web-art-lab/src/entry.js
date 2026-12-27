// The command desk is usable before WebGL, the model archive or a game exists.
// Keep the original stylesheet order, including overrides shared by the HUD.
import './style.css';
import './legion-shell.css';
import {createCommandLobby} from './rts/command-lobby.js';
import './rts/battle-ui.css';
import './rts/viewport-safe-area.css';
import './rts/mobile-ui.css';
import './command-refinement.css';
import './mobile-refinement.css';
import './command-glass.css';
import './tactical-command.css';
import './rts/reference-hud.css';
import './rts/command-design-v2.css';
import './rts/room-lobby.css';
import {installDialogDismiss} from './rts/dialog-dismiss.js';
import {createRuntimeGate} from './rts/runtime-gate.js';
import {createDesktopBridge,desktopContext,desktopInitialMode} from './rts/desktop-bridge.js';
import {createAndroidBridge} from './rts/android-bridge.js';
import {isAndroidClient,isMobileClient,configureViewportSafeArea} from './rts/mobile-platform.js';

const $=selector=>document.querySelector(selector);
const mobile=isMobileClient(window),android=isAndroidClient(window),desktop=desktopContext(window);
document.body.dataset.uiTheme='tactical';
document.body.classList.toggle('mobile-client',mobile);
configureViewportSafeArea(document,window);
document.title=android?'万象军团 · Android':'万象试炼 · 万象军团';
document.body.append($('#toast'));
let toastTimer;
function toast(text){
 const notice=$('#toast');
 notice.textContent=text;
 notice.classList.add('visible');
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>notice.classList.remove('visible'),2500);
}
const dismiss=installDialogDismiss(document);
const runtime=createRuntimeGate(()=>import('./main.js'),module=>
 module.createGameRuntime({commandLobby,desktopBridge,desktop,mobile,android,toast}));
const prepareReturn=options=>runtime.current?.baseMode.prepareReturn(options);
const dispose=async()=>{
 clearTimeout(toastTimer);dismiss();
 await runtime.dispose();
 androidBridge?.dispose();
};
const onError=error=>toast(error.message);
const onBusy=busy=>{document.body.inert=busy;};
const desktopBridge=createDesktopBridge({prepareReturn,dispose,onError,onReturning:onBusy});
const androidBridge=createAndroidBridge({
 getMode:()=>runtime.current?.mode??'lobby',
 closeDrawers:()=>runtime.current?.closeDrawers()??false,
 cancelInput:()=>runtime.current?.baseMode.cancelMobileInput(),
 pauseAudio:()=>runtime.current?.pauseAudio(),
 resumeAudio:()=>runtime.current?.resumeAudio(),
 routeToLobby:()=>runtime.current?.routeToLobby(),
 prepareReturn,dispose,onError,onBusy,
 onFileResult:result=>{
  const message=result.ok?'存档已导出到所选位置':result.cancelled?'已取消导出':result.error||'存档导出失败';
  if($('#session-dialog')?.open)$('#save-feedback').textContent=message;
  toast(message);
 }
});

async function enter(action){
 if(runtime.current)return action(runtime.current);
 const notice=$('#runtime-loading');
 notice.hidden=false;
 try{return await action(await runtime.open());}
 catch(error){
  if(!runtime.current)throw new Error('战场资源未能载入，请重试。'+error.message);
  throw error;
 }finally{notice.hidden=true;}
}

const commandLobby=createCommandLobby({
 onRoute:(next,intent)=>next==='lobby'&&!runtime.current?undefined:enter(game=>game.routeFromLobby(next,intent)),
 onStart:options=>enter(game=>game.startFromLobby(options)),
 onResume:()=>enter(game=>game.startFromLobby({fresh:false})),
 // Preload only after a deliberate map selection. The next explicit action
 // reports a loading error and can retry if a speculative request failed.
 onPrepare:()=>{void runtime.prepare().catch(()=>{});},
 canResume:()=>runtime.current?.baseMode.canResume??false,
 getCampaign:()=>runtime.current?.baseMode.campaign??null,
 onHero:async()=>{
  toast('经典英雄冒险已独立至 wanxiang-hero 仓库。');
 },
 onQuit:()=>androidBridge?androidBridge.exit():desktopBridge?.prepareReturn(),
 native:!!desktopBridge||android,heroAvailable:false,android,toast
});
$('#command-lobby').insertAdjacentHTML('beforeend','<div id="runtime-loading" hidden role="status">正在载入战场资源…</div>');
if(android)$('#lobby-hero').hidden=true;
if(desktopInitialMode(desktop)==='lobby'){
 document.body.dataset.mode='lobby';commandLobby.show(true);
 $('#loader').classList.add('done');$('#loader').setAttribute('aria-hidden','true');
 document.documentElement.dataset.ready='true';
 desktopBridge?.reportRoute('lobby');
 requestAnimationFrame(()=>{desktopBridge?.ready();androidBridge?.ready();});
}else{
 // Native shortcuts keep their existing first-render readiness contract.
 runtime.open().then(game=>game.ready).then(()=>desktopBridge?.ready()).catch(error=>{
  $('#loader p').textContent='启动失败，请重新打开游戏。'+error.message;
  onError(error);
 });
}
