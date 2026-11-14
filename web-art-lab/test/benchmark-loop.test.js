import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the actual browser orchestration without pretending this stub is a
// WebGL performance test. Real rendering is measured only by benchmark.html.
const source=readFileSync(new URL('../src/benchmark.js',import.meta.url),'utf8');
const loop=source.slice(source.indexOf('function tickFrame('),source.indexOf('function fail('));
function fixture(){
 let clock=0;const calls=[],r={phase:'running',startedAt:0,lastSample:0,statsAt:0,debt:0,maxDebt:0,steps:0,shots:0,hits:0,longFrames:0,rawEvents:0,dispatchedEvents:0,visibleEvents:0};
 for(const field of ['frames','main','ticks','simulationFrames','stepCounts','eventCollection','eventDispatch','gpuPolling','otherWork','view','render','calls','triangles','actors','strategic','projectiles','alive'])r[field]=[];
 const sim={time:0,events:[],tick(dt){clock+=2;this.time+=dt;this.events=[{type:'shot',source:1},{type:'impact',source:1}];calls.push('tick');}},battle={presentation:{fullActors:1,strategicCount:0,projectileCount:0,visibleCount:1},update(_sim,dt){clock+=5;calls.push(['update',dt]);},eventBatch(events){clock+=3;calls.push(['events',events.length]);return{raw:events.length,dispatched:events.length,visible:events.length};}},context={execution:'main',active:r,sim,battle,performance:{now:()=>clock},document:{hidden:false},disposed:false,lastFrame:0,previewElapsed:0,selected:new Set(),camera:{},STEP:.05,MAX_STEPS_PER_FRAME:8,DURATION_MS:15000,MODES:{advance:'推进'},CAMERAS:{local:'局部'},mode:'advance',cameraMode:'local',pendingGPU:[],collectGPU(){clock+=4;},render(){clock+=8;calls.push('render');return 8;},renderer:{info:{render:{calls:10,triangles:100}}},$:()=>({}),setStatus(){},finish(){throw new Error('unexpected finish');}};
 vm.createContext(context);vm.runInContext(loop,context);
 return{r,sim,calls,context,frame(ms){clock=ms;context.tickFrame(ms);return clock;}};
}

test('slow-frame benchmark keeps fixed ticks/debt and submits all substep events once after ageing old FX',()=>{
 const f=fixture(),end=f.frame(1000);assert.equal(f.r.steps,8);assert.equal(f.sim.time,.39999999999999997);assert.ok(Math.abs(f.r.debt-.6)<1e-9);assert.equal(f.r.shots,8);assert.equal(f.r.hits,8);assert.equal(f.r.rawEvents,16);
 assert.deepEqual(f.calls.slice(-3),[['update',1],['events',16],'render']);assert.equal(f.r.simulationFrames[0],16);assert.equal(f.r.gpuPolling[0],4);assert.equal(f.r.eventDispatch[0],3);assert.equal(f.r.main[0],36);assert.equal(f.r.otherWork[0],0);assert.ok(Math.abs(f.r.maxDebt-(end/1000-f.sim.time))<1e-9,'debt must include final-frame work');
 f.frame(1050);f.frame(1100);assert.equal(f.r.steps,22,'catch-up work must preserve every .05 s tick');assert.ok(Math.abs(f.sim.time-1.1)<1e-9);assert.ok(f.r.stepCounts.every(n=>n<=8));assert.equal(f.calls.filter(c=>Array.isArray(c)&&c[0]==='events').length,3);
});

test('the 15-second benchmark stops sampling after a complete bounded frame without discarding pending debt',()=>{
 const f=fixture();f.frame(15000);assert.equal(f.r.phase,'draining');assert.equal(f.r.steps,8);assert.ok(f.r.debt>14);assert.equal(f.r.endedAt,15036);assert.ok(Math.abs(f.r.maxDebt-(15.036-f.sim.time))<1e-9);assert.equal(f.r.frames.length,1);
});
