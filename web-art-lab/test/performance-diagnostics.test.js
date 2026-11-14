import test from 'node:test';
import assert from 'node:assert/strict';
import {GpuTimer} from '../src/rts/gpu-timer.js';
import {PerformanceDiagnostics} from '../src/rts/performance-diagnostics.js';
import {exportPerformanceReport} from '../src/rts/performance-report.js';

function fakeGL(){
 const state={created:0,deleted:0,begun:0,ended:0,reads:0,available:false,disjoint:false,lost:false,external:false},extension={TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2};
 const gl={QUERY_RESULT_AVAILABLE:3,QUERY_RESULT:4,CURRENT_QUERY:5,getExtension:()=>extension,isContextLost:()=>state.lost,getParameter:()=>state.disjoint,getQuery:()=>state.external?{}:null,createQuery:()=>({id:++state.created}),deleteQuery(){state.deleted++;},beginQuery(){assert.equal(state.lost,false);state.begun++;},endQuery(){assert.equal(state.lost,false);state.ended++;},getQueryParameter(query,parameter){if(parameter===3)return state.available;assert.equal(state.available,true,'never read unavailable GPU results');state.reads++;return query.id*1e6;}};return{gl,state};
}

test('phase capture is opt in and pairs delayed intervals with the preceding frame work',()=>{
 let now=0,reads=0;const capture=new PerformanceDiagnostics({clock:()=>{reads++;return now;},durationMs:1e6});
 capture.beginFrame(0,{});capture.markPhase('modelMs');assert.equal(reads,0);capture.start();
 let frame=capture.beginFrame(0,{active:true});now=70;capture.markPhase('modelMs');now=73;capture.markPhase('hudMs');capture.endFrame(frame,{cpuMs:74,submitMs:1});
 now=200;frame=capture.beginFrame(200,{active:true});now=202;capture.markPhase('modelMs');capture.endFrame(frame,{cpuMs:3,submitMs:1});
 const report=capture.report(),stall=report.longFrames.find(entry=>entry.current.intervalMs===200);
 assert.equal(stall.previous.modelMs,70);assert.equal(stall.current.modelMs,2);assert.equal(report.summary.modelMs.p99,70);assert.equal(report.intervalsOver100Ms,1);
 capture.suspend();now=10000;frame=capture.beginFrame(10000,{active:true});now=10060;capture.markPhase('resourcesMs');capture.endFrame(frame,{cpuMs:61});
 assert.equal(capture.report().longFrames.find(entry=>entry.current.resourcesMs===60).previous,null);
 capture.stop();const stoppedReads=reads;capture.markPhase('modelMs');assert.equal(reads,stoppedReads);capture.dispose();
});

test('long frame details remain bounded and chronological predecessors survive ring wrap without false links',()=>{
 let now=0;const capture=new PerformanceDiagnostics({capacity:100,durationMs:1e9,clock:()=>now});capture.start();
 for(let index=0;index<140;index++){now=index*200;const frame=capture.beginFrame(now,{active:index%2===0});now+=index;capture.markPhase('fogMs');capture.markPhase('SECRET_PATH');capture.endFrame(frame,{cpuMs:index});}
 const report=capture.report();assert.equal(report.longFrames.length,64);assert.equal(report.overwrittenFrames,40);assert.equal(report.summary.fogMs.count,100);assert.ok(!JSON.stringify(report).includes('SECRET_PATH'));
 for(const entry of report.longFrames){if(entry.previous)assert.equal(entry.current.time-entry.previous.time,200);assert.equal(entry.current.fogMs,entry.current.time/200);}
 const small=new PerformanceDiagnostics({capacity:32,durationMs:1e9,clock:()=>now});small.start();
 for(let index=0;index<35;index++)small.endFrame(small.beginFrame(index*200,{}),{cpuMs:60});
 assert.equal(small.report().longFrames.find(entry=>entry.current.time===600).previous,null);capture.dispose();small.dispose();
});

test('GPU timings are asynchronous, correctly labelled, bounded and never wait on unavailable results',()=>{
 const {gl,state}=fakeGL(),timer=new GpuTimer(gl,{sampleEvery:1,maxPending:4});
 for(let index=0;index<10;index++){timer.poll();timer.begin({time:index,scopeId:index%2});timer.end();}
 assert.equal(state.created,4);assert.equal(state.reads,0);assert.equal(timer.pending.length,4);state.available=true;const values=timer.poll().values;assert.deepEqual(values.map(value=>value.milliseconds),[1,2,3,4]);assert.deepEqual(values.map(value=>value.scopeId),[0,1,0,1]);assert.equal(state.deleted,4);timer.dispose();assert.equal(state.deleted,4);
});

test('GPU profiling skips unsupported contexts and external queries and handles disjoint and context loss',()=>{
 const unsupported=new GpuTimer(null);assert.equal(unsupported.begin({}),false);assert.deepEqual(unsupported.poll().values,[]);unsupported.dispose();
 const {gl,state}=fakeGL(),timer=new GpuTimer(gl,{sampleEvery:1});state.external=true;assert.equal(timer.begin({}),false);assert.equal(state.created,0);assert.equal(state.ended,0);state.external=false;timer.begin({time:0,scopeId:0});timer.end();state.disjoint=true;assert.equal(timer.poll().invalidated,true);assert.equal(timer.disjointEvents,1);assert.equal(timer.discarded,1);
 state.disjoint=false;timer.begin({time:1,scopeId:0});state.lost=true;assert.equal(timer.poll().invalidated,true);assert.equal(timer.status,'context-lost');assert.equal(timer.active,null);timer.dispose();assert.equal(state.ended,1);
});

test('GPU query allocation failures do not leave active queries or stop the capture',()=>{
 const {gl,state}=fakeGL();gl.beginQuery=()=>{throw new Error('driver rejected query');};const timer=new GpuTimer(gl,{sampleEvery:1});assert.equal(timer.begin({}),false);assert.equal(timer.active,null);assert.equal(state.deleted,1);assert.equal(state.ended,0);assert.equal(timer.status,'error');timer.dispose();
});

test('capture is opt in, retains stalls, excludes background gaps and stops after foreground duration',()=>{
 let contexts=0;const capture=new PerformanceDiagnostics({getContext:()=>{contexts++;return null;},durationMs:1000});assert.equal(contexts,0);assert.equal(capture.beginFrame(0,{}),null);capture.start();assert.equal(contexts,1);
 for(const time of [0,100,200,800])capture.endFrame(capture.beginFrame(time,{active:true,frameCap:30}),{cpuMs:2,submitMs:1,drawCalls:100,triangles:200000,worker:{backlogSeconds:.2,clientRestoreMs:3,ticks:{mean:4,p95:7,max:9},secret:'DO_NOT_EXPORT'}});
 capture.suspend();capture.endFrame(capture.beginFrame(10000,{active:true,frameCap:30}),{cpuMs:2});assert.equal(capture.state.foregroundSeconds,.8);capture.endFrame(capture.beginFrame(10200,{active:true,frameCap:30}),{cpuMs:2});assert.equal(capture.recording,false);
 const report=capture.report();assert.equal(report.foregroundSeconds,1);assert.equal(report.summary.intervalMs.max,600);assert.equal(report.summary.intervalsOver50Ms,4);assert.equal(report.gpu.status,'unsupported');assert.equal(report.gpu.milliseconds.mean,null);assert.equal(report.temperature.measured,false);assert.ok(!JSON.stringify(report).includes('DO_NOT_EXPORT'));capture.dispose();assert.equal(capture.start(),false);
});

test('paused, resolution and session scopes remain separate without mislabelling transition gaps as steady cadence',()=>{
 const capture=new PerformanceDiagnostics({durationMs:1e6});capture.start();
 for(const [time,active,width,session]of [[0,true,1200,1],[33,true,1200,1],[66,true,1200,1],[166,false,1200,1],[266,false,1200,1],[299,true,1200,1],[332,true,1000,1],[365,true,1000,1],[398,true,1000,2],[431,true,1000,2]])capture.endFrame(capture.beginFrame(time,{active,width,sessionGeneration:session,frameCap:active?30:10}),{cpuMs:4});
 const report=capture.report();assert.equal(report.segments.length,4);assert.equal(report.summary.intervalMs.max,100);assert.equal(report.summary.transitionIntervals,4);assert.equal(report.segments.find(scope=>scope.active===false).observedFPS,10);assert.equal(report.segments[0].intervalMs.max,33);assert.equal(report.segments[1].intervalMs.count,1);capture.dispose();
});

test('frame rings, scope count and exported context are bounded and whitelist only diagnostic values',()=>{
 const capture=new PerformanceDiagnostics({capacity:32,durationMs:1e9});capture.start();
 for(let index=0;index<100;index++)capture.endFrame(capture.beginFrame(index*33,{quality:`scope-${index}`,save:'SECRET_SAVE',address:'SECRET_ADDRESS',x:123}),{cpuMs:index,entities:20+index,worker:{units:'SECRET_UNITS',backlogSeconds:0}});
 const report=capture.report({build:'test',userAgent:'test webview',save:'SECRET_SAVE',address:'SECRET_ADDRESS',unitPaths:'SECRET_PATHS'});assert.equal(report.retainedFrames,32);assert.equal(report.overwrittenFrames,68);assert.equal(report.summary.cpuMs.mean,83.5);assert.equal(report.summary.entities.max,119);assert.ok(report.segments.length<=64);assert.ok(report.scopeOverflow>0);assert.ok(!JSON.stringify(report).includes('SECRET_'));assert.ok(Object.values(capture.data).every(column=>column.length===32));capture.dispose();
});

test('a disjoint event invalidates previously captured GPU samples rather than inventing zero milliseconds',()=>{
 const {gl,state}=fakeGL(),capture=new PerformanceDiagnostics({getContext:()=>gl,durationMs:1e6});capture.start();let frame=capture.beginFrame(0,{active:true});capture.beginGpu(frame);capture.endGpu();capture.endFrame(frame,{cpuMs:4});state.available=true;capture.collectGpu();assert.equal(capture.report().gpu.milliseconds.mean,1);
 capture.gpu.frames=17;frame=capture.beginFrame(33,{active:true});capture.beginGpu(frame);capture.endGpu();capture.endFrame(frame,{cpuMs:4});state.disjoint=true;const report=capture.report();assert.equal(report.gpu.milliseconds.mean,null);assert.equal(report.gpu.invalidatedSamples,1);assert.equal(report.gpu.disjointEvents,1);capture.dispose();
});

test('diagnostic export uses the existing native picker and never falls back around a rejected Android save',async()=>{
 const report={schema:'wanxiang-performance-v1',totalFrames:30};let calls=0;const result=await exportPerformanceReport(report,{nativeRequired:true,nativeSave:async blob=>{calls++;assert.equal(blob.type,'application/json');assert.equal(JSON.parse(await blob.text()).totalFrames,30);return true;}});assert.equal(result.method,'native');assert.equal(calls,1);
 await assert.rejects(exportPerformanceReport(report,{nativeRequired:true,nativeSave:async()=>false}),/系统保存/);await assert.rejects(exportPerformanceReport(null),/没有战场采样/);
});

test('browser report export downloads a bounded JSON blob without external transmission',async()=>{
 let created=0,clicked=0,removed=0,appended=0;const anchor={click(){clicked++;},remove(){removed++;}},document={body:{append(value){assert.equal(value,anchor);appended++;}},createElement:()=>anchor};
 const result=await exportPerformanceReport({schema:'wanxiang-performance-v1',totalFrames:5},{nativeSave:async()=>false,document,downloadURLs:{create(blob,ms){created++;assert.equal(blob.type,'application/json');assert.equal(ms,30000);return'blob:local-only';}},now:()=>new Date('2026-10-20T12:00:00Z')});
 assert.equal(result.method,'download');assert.equal(anchor.href,'blob:local-only');assert.equal(anchor.download,'wanxiang-performance-2026-10-20T12-00-00-000Z.json');assert.equal(created,1);assert.equal(clicked,1);assert.equal(removed,1);assert.equal(appended,1);
});
