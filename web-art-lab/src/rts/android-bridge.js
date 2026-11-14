import {androidNativeBridge} from './mobile-platform.js';

export async function saveAndroidFile(blob,name,host=globalThis.window){
 const native=androidNativeBridge(host);if(typeof native?.saveFile!=='function')return false;
 if(blob.size>25e6)throw new Error('存档文件超过 25 MB');
 const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';
 for(let offset=0;offset<bytes.length;offset+=16384)binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
 return native.saveFile(name,blob.type||'application/json',host.btoa(binary))===true;
}

/** All lifecycle work is serialized so a fast double-back cannot exit before saving. */
export function createAndroidBridge({host=globalThis.window,document=host?.document,getMode,closeDrawers=()=>false,
 cancelInput=()=>{},pauseAudio=async()=>{},resumeAudio=async()=>{},prepareReturn,routeToLobby,dispose,
 onError=()=>{},onFileResult=()=>{},onBusy=()=>{},confirmExit=()=>host.confirm('退出万象军团？当前单机战局将自动保存。')}={}){
 const native=androidNativeBridge(host);if(!native)return null;
 let queue=Promise.resolve(),ready=false,exited=false,exitTask=null,removed=false;
 const report=error=>{try{onError(error);}catch{}};
 const serialize=action=>{const task=queue.then(()=>removed||exited?false:action());queue=task.catch(report);return task;};
 const exit=()=>{
  if(exited)return Promise.resolve(true);if(exitTask)return exitTask;
  exitTask=serialize(async()=>{
   if(!confirmExit())return false;
   onBusy(true);
   try{cancelInput();await prepareReturn();await dispose();native.exit();exited=true;return true;}
   finally{onBusy(false);}
  }).catch(()=>false).finally(()=>{exitTask=null;});return exitTask;
 };
 const back=async()=>{
  if(removed||exited)return false;
  const dialogs=Array.from(document?.querySelectorAll?.('dialog[open]')??[]);
  if(dialogs.length){dialogs.at(-1).close();return true;}
  if(closeDrawers())return true;
  if(getMode()!=='lobby')return serialize(async()=>{cancelInput();await routeToLobby();return true;}).catch(()=>false);
  return exit();
 };
 const pause=()=>{
  if(removed||exited)return Promise.resolve();cancelInput();
  // Do not leave an online room just because Android opened a file picker.
  return serialize(async()=>{
   // AudioContext suspension may fail on interrupted devices. It must never
   // prevent the more important worker pause and durable battle backup.
   try{await pauseAudio();}catch(error){report(error);}
   await prepareReturn({background:true});
  }).catch(()=>{});
 };
 const resume=()=>removed||exited?Promise.resolve():serialize(resumeAudio).catch(()=>{});
 const fileResult=e=>onFileResult(e.detail??{});
 host.wanxiangAndroidBack=back;host.wanxiangAndroidPause=pause;host.wanxiangAndroidResume=resume;
 host.addEventListener('wanxiangandroidfile',fileResult);
 return{ready(){if(!ready&&!removed){ready=true;native.ready();}},exit,pause,resume,
  dispose(){removed=true;host.removeEventListener('wanxiangandroidfile',fileResult);for(const [name,fn] of [['wanxiangAndroidBack',back],['wanxiangAndroidPause',pause],['wanxiangAndroidResume',resume]])if(host[name]===fn)delete host[name];}
 };
}
