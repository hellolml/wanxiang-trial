import {androidNativeBridge} from './mobile-platform.js';
export function createAndroidRoomHost(host=globalThis.window){
 const native=androidNativeBridge(host);if(typeof native?.startRoomHost!=='function')return null;
 let worker=null,info=null,starting=null,disposed=false;
 const request=e=>{if(worker)worker.postMessage(e.detail);};host.addEventListener('wanxiangroomrequest',request);
 const stop=()=>{native.stopRoomHost();worker?.terminate();worker=null;info=null;};
 return{get origin(){return info?.origin??'';},async start(){
  if(info)return info;if(starting)return starting;
  starting=(async()=>{
   if(disposed)throw new Error('联机服务已关闭');
   worker=new Worker(new URL('./android-room-worker.js',import.meta.url),{type:'module'});
   await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('房主初始化超时')),15000);worker.onmessage=e=>{if(e.data.ready){clearTimeout(timeout);resolve();return;}native.completeRoomRequest(e.data.id,e.data.status,JSON.stringify(e.data.data));};worker.onerror=()=>{clearTimeout(timeout);stop();reject(new Error('房主计算服务无法启动'));};});
   if(disposed)throw new Error('联机服务已关闭');
   info=JSON.parse(native.startRoomHost());if(!info.ok){const error=new Error(info.reason);info=null;throw error;}return info;
  })().catch(error=>{stop();throw error;}).finally(()=>{starting=null;});return starting;
 },async discover(){return JSON.parse(native.discoverRoomHosts());},dispose(){disposed=true;host.removeEventListener('wanxiangroomrequest',request);stop();}};
}
