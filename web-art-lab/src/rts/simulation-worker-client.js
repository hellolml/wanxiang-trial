import {WorkerViewDecoder} from './worker-view.js';

// Only this bridge owns the browser Worker. Failure stops this authority; it
// never starts a second main-thread simulation from a lossy presentation view.
export class SimulationWorkerClient {
 constructor({onSnapshot=()=>{},onError=()=>{},workerFactory=()=>new Worker(new URL('./simulation-worker.js',import.meta.url),{type:'module'}),requestTimeoutMs=20000}={}){
  this.onSnapshot=onSnapshot;this.onError=onError;this.workerFactory=workerFactory;this.requestTimeoutMs=requestTimeoutMs;this.worker=null;this.generation=0;this.nextGeneration=0;this.sequence=0;this.pending=new Map();this.sim=null;this.metrics=null;this.decoder=new WorkerViewDecoder();this.disposed=false;this.failed=false;
 }
 startWorker(){if(this.worker)return;const worker=this.workerFactory();this.worker=worker;this.failed=false;worker.onmessage=event=>{if(this.worker===worker)this.receive(event.data);};worker.onerror=event=>{event.preventDefault?.();if(this.worker===worker)this.fail(new Error(event.message??'模拟工作线程发生错误'));};worker.onmessageerror=()=>{if(this.worker===worker)this.fail(new Error('模拟工作线程消息无法解码'));};}
 rejectPending(error){for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(error);}this.pending.clear();}
 fail(error){this.failed=true;this.worker?.terminate();this.worker=null;this.rejectPending(error);this.onError(error);}
 request(type,fields={}){
  if(this.disposed)return Promise.reject(new Error('模拟工作线程已关闭'));if(this.failed)return Promise.reject(new Error('模拟工作线程已停止，请重开或读取存档'));
  try{this.startWorker();}catch(error){this.fail(error);return Promise.reject(error);}
  const sequence=++this.sequence,message={type,generation:this.generation,sequence,...fields};
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>this.fail(new Error('模拟工作线程响应超时')),this.requestTimeoutMs);this.pending.set(sequence,{resolve,reject,type,generation:this.generation,timer});try{this.worker.postMessage(message);}catch(error){this.fail(error);}});
 }
 replace(type,fields){
  if(this.disposed)return Promise.reject(new Error('模拟工作线程已关闭'));const previous={generation:this.generation,sim:this.sim,metrics:this.metrics,decoder:this.decoder,worker:this.worker,recoverable:!!this.worker&&!this.failed},generation=++this.nextGeneration;this.generation=generation;this.rejectPending(new Error('模拟已被新的对局替换'));this.sim=null;this.metrics=null;this.decoder=new WorkerViewDecoder();this.failed=false;
  return this.request(type,fields).then(result=>({...result,sim:this.sim,metrics:this.metrics})).catch(async error=>{
   if(!this.disposed&&!this.failed&&this.generation===generation){this.generation=previous.generation;this.sim=previous.sim;this.metrics=previous.metrics;this.decoder=previous.decoder;if(previous.recoverable&&this.worker===previous.worker&&previous.generation>0){try{await this.request('run',{running:false});}catch{}}else{this.worker?.terminate();this.worker=null;this.failed=true;}}
   throw error;
  });
 }
 reset(options={}, {team=0}={}){return this.replace('reset',{options,team});}
 load(save,{team=0}={}){return this.replace('load',{save,team});}
 setRunning(running){return this.request('run',{running:!!running}).then(result=>({...result,sim:this.sim,metrics:this.metrics}));}
 command(type,payload={},team=0){return this.request('command',{commandType:type,payload,team});}
 save(){return this.request('save').then(result=>result.save);}
 saveText(){return this.request('saveText').then(result=>result.text);}
 saveSlot(savedAt=Date.now()){return this.request('saveRecord',{savedAt}).then(result=>{if(typeof result.record!=='string'||!result.record.length)throw new Error('工作线程返回无效存档记录');return result;});}
 saveRecord(savedAt=Date.now()){return this.saveSlot(savedAt).then(result=>result.record);}
 receive(message){
  if(this.disposed)return;if(message?.generation!==this.generation){if(message?.type==='snapshot')this.worker?.postMessage({type:'snapshotAck',generation:message.generation,id:message.id});return;}
  if(message.type==='fatal'){this.fail(new Error(message.error));return;}
  if(message.type==='snapshot'){
   const start=performance.now();try{this.sim=this.decoder.decode(message.state);this.sim.events=message.events;this.metrics={...message.metrics,clientRestoreMs:performance.now()-start};this.onSnapshot(this.sim,message.events,this.metrics);this.worker?.postMessage({type:'snapshotAck',generation:message.generation,id:message.id});}catch(error){this.fail(error);}return;
  }
  if(message.type==='reply'){const p=this.pending.get(message.sequence);if(!p||p.generation!==message.generation)return;this.pending.delete(message.sequence);clearTimeout(p.timer);if(message.error)p.reject(new Error(message.error));else p.resolve(message.result);}
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.generation++;this.worker?.terminate();this.worker=null;this.rejectPending(new Error('模拟工作线程已关闭'));this.sim=null;this.decoder=null;}
}
