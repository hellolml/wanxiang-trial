import {BaseBattle,executeCommand} from './base-battle.js';
import {serializeBattle,deserializeBattle} from './serialization.js';
import {rebuildSpatial,updateVisibility} from './visibility.js';
import {MAX_IMPORT_BYTES} from './checkpoint.js';
import {WorkerViewEncoder} from './worker-view.js';

const STEP=.05;
const summary=values=>{if(!values.length)return{count:0,mean:0,p95:0,max:0};const sorted=[...values].sort((a,b)=>a-b);return{count:values.length,mean:values.reduce((a,b)=>a+b,0)/values.length,p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1)};};

// Scheduling is injectable so the exact worker clock/protocol can be exercised
// without depending on browser timers. A slow tick is atomic; all debt remains.
export class SimulationWorkerRuntime {
 constructor({post,now=()=>performance.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),snapshotHz=10,sliceMs=8,maxStepsPerSlice=4}={}){
  this.post=post;this.now=now;this.schedule=schedule;this.cancel=cancel;this.snapshotPeriod=1000/snapshotHz;this.sliceMs=sliceMs;this.maxStepsPerSlice=maxStepsPerSlice;this.generation=0;this.sequence=0;this.sim=null;this.running=false;this.disposed=false;this.timer=null;this.resetClock();
 }
 resetClock(){this.encoder=new WorkerViewEncoder();this.debt=0;this.lastNow=this.now();this.startTime=this.sim?.time??0;this.steps=0;this.tickSamples=[];this.tickTotal=0;this.tickMax=0;this.shots=0;this.impacts=0;this.eventCount=0;this.pendingEvents=[];this.eventSource=null;this.eventCursor=0;this.snapshotNumber=0;this.inflight=null;this.snapshotDue=0;this.snapshotDirty=false;this.needsKeyframe=true;this.controlReplies=[];this.snapshotSamples=[];this.lastBytes=0;this.lastPostMs=0;this.lastBuildMs=0;this.lastTransferMs=0;this.transferableBytes=0;this.acks=0;}
 accrue(){const now=this.now();if(this.running)this.debt+=Math.max(0,now-this.lastNow)/1000;this.lastNow=now;}
 metrics(){const ticks=summary(this.tickSamples),snapshot=summary(this.snapshotSamples);return{step:STEP,tickHz:20,steps:this.steps,simulatedTime:this.sim?.time??0,simulatedSeconds:(this.sim?.time??0)-this.startTime,backlog:this.debt,backlogSeconds:this.debt,running:this.running,ticks:{...ticks,count:this.steps,mean:this.steps?this.tickTotal/this.steps:0,max:this.tickMax,windowCount:ticks.count},snapshots:{...snapshot,count:this.snapshotNumber,encoding:'worker-columns-v1',bytesEstimate:this.lastBytes,transferableBytes:this.transferableBytes,lastPostMs:this.lastPostMs,lastBuildMs:this.lastBuildMs,lastTransferMs:this.lastTransferMs,acks:this.acks},shots:this.shots,impacts:this.impacts,rawEvents:this.eventCount};}
 collectEvents(){if(this.eventSource!==this.sim.events){this.eventSource=this.sim.events;this.eventCursor=0;}for(;this.eventCursor<this.sim.events.length;this.eventCursor++){const event=this.sim.events[this.eventCursor];this.pendingEvents.push(event);this.eventCount++;if(event.type==='shot')this.shots++;if(event.type==='impact')this.impacts++;}}
 queue(){if(this.timer!==null||!this.running||this.disposed)return;const delay=this.debt+1e-9>=STEP?0:Math.max(0,(STEP-this.debt)*1000);this.timer=this.schedule(()=>this.pump(),delay);}
 pump(){
  this.timer=null;if(this.disposed||!this.running||!this.sim)return;this.accrue();const start=this.now();let count=0;
  while(this.debt+1e-9>=STEP&&!this.sim.result){const tickStart=this.now();this.sim.tick(STEP);const ms=this.now()-tickStart;this.tickSamples.push(ms);if(this.tickSamples.length>1024)this.tickSamples.shift();this.tickTotal+=ms;this.tickMax=Math.max(this.tickMax,ms);this.steps++;count++;this.debt=Math.max(0,this.debt-STEP);this.collectEvents();if(count>=this.maxStepsPerSlice||this.now()-start>=this.sliceMs)break;}
  this.accrue();if(this.sim.result){this.running=false;this.snapshotDirty=true;}
  this.emitSnapshot();this.accrue();this.queue();
 }
 // A command needs prompt delivery, but can reuse an acknowledged dictionary.
 // Preserve a pending resync across commands queued behind the same ACK.
 emitSnapshot(immediate=false,keyframe=false){
  this.snapshotDirty||=immediate;this.needsKeyframe||=keyframe;
  if(!this.sim||this.inflight!==null||(!this.snapshotDirty&&this.now()<this.snapshotDue))return;
  const start=this.now(),{state,bytesEstimate,transfer,transferableBytes}=this.encoder.encode(this.sim,this.team,{keyframe:this.needsKeyframe}),events=this.pendingEvents;this.pendingEvents=[];this.lastBytes=bytesEstimate+events.length*240;this.transferableBytes=transferableBytes;this.lastBuildMs=this.now()-start;this.snapshotNumber++;this.inflight=this.snapshotNumber;this.snapshotDirty=false;this.needsKeyframe=false;this.snapshotDue=this.now()+this.snapshotPeriod;
  const generation=this.generation,id=this.inflight,metrics=this.metrics(),postStart=this.now();this.post({type:'snapshot',generation,id,state,events,metrics},transfer);this.lastTransferMs=this.now()-postStart;this.lastPostMs=this.now()-start;this.snapshotSamples.push(this.lastPostMs);if(this.snapshotSamples.length>256)this.snapshotSamples.shift();
  // Message ordering guarantees onSnapshot runs before these promises settle.
  const replies=this.controlReplies;this.controlReplies=[];for(const {sequence,result}of replies)this.post({type:'reply',generation,sequence,result,snapshotId:id});
 }
 reply(sequence,result){this.post({type:'reply',generation:this.generation,sequence,result});}
 afterSnapshot(sequence,result,keyframe=false){this.controlReplies.push({sequence,result});this.emitSnapshot(true,keyframe);}
 handle(message){
  if(this.disposed||!message||!Number.isSafeInteger(message.generation))return;
  if(message.type==='snapshotAck'){if(message.generation===this.generation&&message.id===this.inflight){this.inflight=null;this.acks++;if(this.snapshotDirty)this.emitSnapshot();}return;}
  const reset=message.type==='reset'||message.type==='load';
  if(message.generation!==this.generation&&!reset)return;if(reset&&message.generation<this.generation)return;
  if(!Number.isSafeInteger(message.sequence)||message.sequence<=0)return;
  if(message.generation===this.generation&&message.sequence<=this.sequence){this.reply(message.sequence,{ok:false,reason:'重复或过期的工作线程指令'});return;}
  try{
   if(reset){
    // Decode/validate before replacing a live authority. A bad import must not
    // destroy its existing match or leave a second simulation running.
    this.accrue();this.running=false;if(this.timer!==null)this.cancel(this.timer);this.timer=null;if(this.sim)this.sim.paused=true;
    let save=message.save;
    if(message.type==='load'){
     if(typeof save==='string'){
      if(save.length>MAX_IMPORT_BYTES)throw new Error('存档文件超过 160 MB');
      const parsed=JSON.parse(save);
      save=parsed?.snapshot??parsed;
     }
     if(save?.state?.networkView||save?.state?.workerView)throw new Error('联机视图无法作为单机存档');
    }
    const next=message.type==='load'?deserializeBattle(save):new BaseBattle(message.options);
    const team=message.team===null?null:message.team??0;if(team!==null&&!next.teams.includes(team))throw new Error('无效观察阵营');
    if(this.timer!==null)this.cancel(this.timer);this.timer=null;this.running=false;this.generation=message.generation;this.sequence=message.sequence;this.sim=next;this.sim.paused=true;this.team=team;this.resetClock();
    const backlog=save?.workerClock?.backlog;this.debt=message.type==='load'&&Number.isFinite(backlog)?Math.max(0,backlog):0;
    rebuildSpatial(this.sim);if(!this.sim.visibility)updateVisibility(this.sim);this.collectEvents();this.afterSnapshot(message.sequence,{ok:true});return;
   }
   this.sequence=message.sequence;if(!this.sim)throw new Error('尚未初始化模拟');this.accrue();
   if(message.type==='run'){this.running=!!message.running&&!this.sim.result;this.sim.paused=!this.running;if(this.timer!==null)this.cancel(this.timer);this.timer=null;this.lastNow=this.now();this.afterSnapshot(message.sequence,{ok:true,running:this.running},true);this.queue();}
   else if(message.type==='command'){const result=executeCommand(this.sim,{type:message.commandType,payload:message.payload},message.team??this.team??0);this.collectEvents();this.afterSnapshot(message.sequence,result??{ok:true});}
   else if(message.type==='save'||message.type==='saveRecord'||message.type==='saveText'){
    if(message.type==='saveRecord'&&(!Number.isFinite(message.savedAt)||!Number.isFinite(new Date(message.savedAt).getTime())))throw new Error('无效存档时间');
    const save=serializeBattle(this.sim,{storage:true});save.workerClock={step:STEP,backlog:this.debt};
    if(message.type==='save')this.reply(message.sequence,{ok:true,save});
    else if(message.type==='saveText'){
     const text=JSON.stringify(save);
     if(new TextEncoder().encode(text).length>MAX_IMPORT_BYTES)throw new Error('存档文件超过 160 MB');
     this.reply(message.sequence,{ok:true,text});
    }else{
     const {time,mapId,fogEnabled}=this.sim,savedAt=message.savedAt;
     const record=JSON.stringify({savedAt,snapshot:save});
     if(record.length>MAX_IMPORT_BYTES)throw new Error('存档文件超过 160 MB');
     this.reply(message.sequence,{ok:true,record,header:{savedAt,time,mapId,fogEnabled}});
    }
   }
   else throw new Error('未知工作线程请求');
  }catch(error){this.post({type:'reply',generation:message.generation,sequence:message.sequence,error:String(error?.message??error)});}
 }
 fail(error){this.running=false;if(this.timer!==null)this.cancel(this.timer);this.timer=null;this.post({type:'fatal',generation:this.generation,error:String(error?.message??error)});}
 dispose(){this.disposed=true;this.running=false;if(this.timer!==null)this.cancel(this.timer);this.timer=null;this.sim=null;this.pendingEvents=[];this.controlReplies=[];}
}
