import {GpuTimer} from './gpu-timer.js';

const phases=['selectionMs','visibilityMs','modelMs','lodMs','fogMs','resourcesMs','effectsMs','prewarmMs','eventsMs','hudMs','sceneMs'];
const columns=['time','intervalMs','cpuMs','submitMs','drawCalls','triangles','backlogMs','restoreMs','entities','visibleEntities','fullActors','tacticalActors','tacticalTriangles','projectiles',...phases];
const numeric=value=>Number.isFinite(value)?value:null;
const stats=values=>{const valid=values.filter(Number.isFinite).sort((left,right)=>left-right),count=valid.length;return{count,mean:count?valid.reduce((sum,value)=>sum+value,0)/count:null,p95:count?valid[Math.ceil(count*.95)-1]:null,p99:count?valid[Math.ceil(count*.99)-1]:null,max:count?valid[count-1]:null};};
const scopeFields=['platform','mapId','sessionGeneration','online','active','quality','width','height','pixelRatio','renderScale','samples','shadowSize','shadows','frameCap'];
const publicScope=scope=>Object.fromEntries(scopeFields.filter(key=>['string','number','boolean'].includes(typeof scope[key])&&(typeof scope[key]!=='number'||Number.isFinite(scope[key]))).map(key=>[key,typeof scope[key]==='string'?scope[key].slice(0,100):scope[key]]));
const publicContext=context=>Object.fromEntries(['build','userAgent','webglVersion','devicePixelRatio','totalEntities','visibleEntities','fullActors','tacticalActors','tacticalTriangles','projectileCount','detailedEffectDraws','strategicEffectDraws'].filter(key=>['string','number','boolean'].includes(typeof context[key])&&(typeof context[key]!=='number'||Number.isFinite(context[key]))).map(key=>[key,typeof context[key]==='string'?context[key].slice(0,512):context[key]]));
const workerSummary=worker=>worker?{steps:numeric(worker.steps),backlogSeconds:numeric(worker.backlogSeconds),clientRestoreMs:numeric(worker.clientRestoreMs),ticks:Object.fromEntries(['count','mean','p95','max'].map(key=>[key,numeric(worker.ticks?.[key])])),snapshots:Object.fromEntries(['count','bytesEstimate','transferableBytes','lastPostMs','lastBuildMs','lastTransferMs'].map(key=>[key,numeric(worker.snapshots?.[key])]))}:null;

export class PerformanceDiagnostics {
 constructor({getContext=()=>null,capacity=4096,durationMs=60000,clock=()=>performance.now()}={}){
  this.clock=clock;this.currentFrame=null;
  this.getContext=getContext;this.capacity=Math.max(32,Math.min(16384,Number.isFinite(capacity)?Math.trunc(capacity):4096));this.durationMs=Number.isFinite(durationMs)&&durationMs>0?durationMs:60000;this.recording=false;this.totalFrames=0;this.gpu=null;this.scopes=[];this.disposed=false;
 }
 start(){
  if(this.disposed)return false;this.gpu?.dispose();this.data=Object.fromEntries(columns.map(key=>[key,new Float64Array(this.capacity)]));this.scopeIds=new Uint8Array(this.capacity);this.transitions=new Uint8Array(this.capacity);this.scopes=[];this.scopeKeys=new Map();this.totalFrames=0;this.elapsedMs=0;this.previous=null;this.previousScope=null;this.worker=null;this.gpuValues=[];this.invalidatedGpuSamples=0;this.scopeOverflow=0;this.startedAt=new Date().toISOString();this.endedAt=null;
  let context=null;try{context=this.getContext();}catch{}this.gpu=new GpuTimer(context);this.recording=true;return true;
 }
 suspend(){this.previous=null;this.previousScope=null;this.currentFrame=null;}
 markPhase(name){const frame=this.currentFrame;if(!this.recording||!frame||!phases.includes(name))return;const now=this.clock();frame[name]=(frame[name]??0)+Math.max(0,now-frame.phaseTime);frame.phaseTime=now;}
 beginFrame(now,scope,cpuStart=null){
  if(!this.recording||!Number.isFinite(now))return null;
  cpuStart??=this.clock();
  const visible=publicScope(scope),key=JSON.stringify(visible);let scopeId=this.scopeKeys.get(key);
  if(scopeId===undefined){if(this.scopes.length>=63){scopeId=63;this.scopes[63]={mixed:true};this.scopeOverflow++;}else{scopeId=this.scopes.length;this.scopes.push(visible);this.scopeKeys.set(key,scopeId);}}
  const interval=this.previous===null||now<this.previous?NaN:now-this.previous,transition=this.previousScope!==null&&this.previousScope!==scopeId;this.previous=now;this.previousScope=scopeId;const frame={time:now,scopeId,intervalMs:interval,transition,phaseTime:cpuStart};for(const phase of phases)frame[phase]=0;this.currentFrame=frame;return frame;
 }
 collectGpu(){const result=this.gpu?.poll();if(!result)return;if(result.invalidated){this.invalidatedGpuSamples+=this.gpuValues.length;this.gpuValues=[];}this.gpuValues.push(...result.values);if(this.gpuValues.length>1024)this.gpuValues.splice(0,this.gpuValues.length-1024);}
 beginGpu(frame){if(!frame)return;this.collectGpu();this.gpu.begin({time:frame.time,scopeId:frame.scopeId});}
 endGpu(){this.gpu?.end();}
 endFrame(frame,metrics={}){
  if(!frame||!this.recording)return;const index=this.totalFrames%this.capacity;this.scopeIds[index]=frame.scopeId;this.transitions[index]=frame.transition?1:0;
  const worker=metrics.worker,values={...frame,...metrics,backlogMs:worker?.backlogSeconds*1000,restoreMs:worker?.clientRestoreMs};for(const key of columns)this.data[key][index]=Number.isFinite(values[key])?values[key]:NaN;
  this.currentFrame=null;this.totalFrames++;if(Number.isFinite(frame.intervalMs)&&frame.intervalMs>=0)this.elapsedMs+=frame.intervalMs;this.worker=workerSummary(worker);if(this.elapsedMs>=this.durationMs)this.stop();
 }
 stop(){if(!this.recording)return;this.collectGpu();this.gpu.dispose();this.recording=false;this.previous=null;this.currentFrame=null;this.endedAt=new Date().toISOString();}
 get state(){return{recording:this.recording,frames:this.totalFrames,foregroundSeconds:(this.elapsedMs??0)/1000,available:this.totalFrames>0};}
 report(context={}){
  if(!this.data)return null;this.collectGpu();const count=Math.min(this.capacity,this.totalFrames),rows=Array.from({length:count},(_,offset)=>(Math.max(0,this.totalFrames-this.capacity)+offset)%this.capacity),firstTime=count?this.data.time[rows[0]]:Infinity;
  const summarize=(indices,segmented=false)=>{const intervals=segmented?indices.filter(index=>!this.transitions[index]):indices,summary=Object.fromEntries(columns.filter(key=>key!=='time').map(key=>[key,stats((key==='intervalMs'?intervals:indices).map(index=>this.data[key][index]))]));return{frames:indices.length,...summary,observedFPS:summary.intervalMs.mean>0?1000/summary.intervalMs.mean:null,intervalsOver50Ms:intervals.filter(index=>this.data.intervalMs[index]>50).length,transitionIntervals:indices.filter(index=>this.transitions[index]).length};};
  const gpu=this.gpuValues.filter(entry=>entry.time>=firstTime),segments=this.scopes.map((scope,scopeId)=>({...scope,...summarize(rows.filter(index=>this.scopeIds[index]===scopeId),true),gpuMs:stats(gpu.filter(entry=>entry.scopeId===scopeId).map(entry=>entry.milliseconds))})).filter(segment=>segment.frames>0);
  const frameValues=index=>({scopeId:this.scopeIds[index],scopeTransition:!!this.transitions[index],...Object.fromEntries(columns.map(key=>[key,numeric(this.data[key][index])]))});
  const longFrames=rows.map((index,offset)=>({index,offset})).filter(({index})=>this.data.intervalMs[index]>50||this.data.cpuMs[index]>50).sort((left,right)=>Math.max(this.data.intervalMs[right.index]||0,this.data.cpuMs[right.index]||0)-Math.max(this.data.intervalMs[left.index]||0,this.data.cpuMs[left.index]||0)).slice(0,64).map(({index,offset})=>({current:frameValues(index),previous:offset>0&&Number.isFinite(this.data.intervalMs[index])?frameValues(rows[offset-1]):null}));
  const detail={phases,intervalsOver100Ms:rows.filter(index=>this.data.intervalMs[index]>100).length,longFrames,longFrameLimit:64,longFrameNotes:['intervalMs ends at the current frame start; examine previous frame CPU phases for work that may have delayed it.','Unmeasured time between frames can include browser scheduling, worker callbacks, GC or GPU waits; phase timings alone cannot identify the cause.','Phase values measure synchronous main-thread work only; submission is not GPU execution and asynchronous saves are not timed end-to-end.']};
  return{schema:'wanxiang-performance-v1',startedAt:this.startedAt,endedAt:this.endedAt,recording:this.recording,...detail,foregroundSeconds:this.elapsedMs/1000,totalFrames:this.totalFrames,retainedFrames:count,overwrittenFrames:Math.max(0,this.totalFrames-this.capacity),scopeOverflow:this.scopeOverflow,summary:summarize(rows),segments,gpu:{status:this.gpu.status,sampleEveryFrames:this.gpu.sampleEvery,discardedQueries:this.gpu.discarded,invalidatedSamples:this.invalidatedGpuSamples,disjointEvents:this.gpu.disjointEvents,milliseconds:stats(gpu.map(entry=>entry.milliseconds))},worker:this.worker,context:publicContext(context),temperature:{measured:false},notes:['Only foreground RTS frames are captured; pauses, quality, resolution and sessions are segmented.','CPU submission time is not GPU time. Unsupported/disjoint GPU samples are not invented as zero.','Samples and raw arrays are bounded; percentiles describe the retained frame window.','Scope-transition intervals remain in the global summary but not steady-state segment cadence.','Worker restore/backlog values are sampled at render cadence, not independent worker ticks.','No save contents, unit paths, player names, addresses or automatic network upload.']};
 }
 dispose(){if(this.disposed)return;this.stop();this.gpu?.dispose();this.disposed=true;}
}
