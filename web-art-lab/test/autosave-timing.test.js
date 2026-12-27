import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {battleFrameLimit} from '../src/rts/battle-render-budget.js';
import {createFrameLimiter} from '../src/rts/frame-limiter.js';
import {MOBILE_GRAPHICS_PROFILES} from '../src/rts/legion-settings.js';

const source=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8');
function clock(){
 const saves=[],context={disposed:false,sim:{},running:true,document:{hidden:false},active:true,isActive:()=>context.active,session:{online:false,save:(...args)=>saves.push(args)},saveTimer:0};
 const start=source.lastIndexOf('update(dt'),end=source.indexOf('\n  selected=',start),method=source.slice(start,end);
 vm.createContext(context);vm.runInContext('function '+method+'}',context);return{context,saves};
}

test('RTS automatic saves remain one minute apart at 10 and 5 FPS without increasing animation delta',()=>{
 for(const fps of [10,5]){const {context,saves}=clock();for(let frame=0;frame<fps*61;frame++)context.update(.05,1/fps);assert.equal(saves.length,1,`${fps} FPS must save after a minute`);assert.deepEqual(saves[0],['auto',true]);for(let frame=0;frame<fps*60;frame++)context.update(.05,1/fps);assert.equal(saves.length,2);}
});

test('hidden, inactive, paused, and online frames do not advance the local save interval',()=>{
 const {context,saves}=clock();context.update(.05,59);
 for(const mode of ['hidden','inactive','paused','online']){context.document.hidden=mode==='hidden';context.active=mode!=='inactive';context.running=mode!=='paused';context.session.online=mode==='online';context.update(.05,300);assert.equal(saves.length,0,mode);assert.equal(context.saveTimer,59,mode);}
 context.document.hidden=false;context.active=true;context.running=true;context.session.online=false;context.update(.05,1);assert.equal(saves.length,1);
});

test('one delayed frame requests at most one save, keeps fractional time, and rejects non-finite deltas',()=>{
 const {context,saves}=clock();context.update(.05,185);assert.equal(saves.length,1);assert.equal(context.saveTimer,5);for(const elapsed of [NaN,Infinity,-1])context.update(.05,elapsed);assert.equal(context.saveTimer,5);assert.equal(saves.length,1);context.update(.05,55);assert.equal(saves.length,2);
});

test('the render loop forwards real elapsed time, and visibility/mode transitions discard idle time',()=>{
 const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8'),handlers=new Map(),frames=[];let now=0,frame;
 const context={frameLimiter:createFrameLimiter(),battleFrameLimit,MOBILE_GRAPHICS_PROFILES,legionSettings:{quality:'balanced'},diagnostics:{suspend(){},stop(){}},diagnosticFrame:null,performance:{now:()=>now},document:{hidden:false,addEventListener:(type,callback)=>handlers.set(type,callback)},mode:'rts',started:true,mobile:false,phase:0,mobileUI:{closeDrawers(){}},battleMusic:{setBattle(){}},baseMode:{musicActive:true,update:(dt,elapsed)=>frames.push({dt,elapsed})},renderer:{setAnimationLoop:callback=>{frame=callback;}}};vm.createContext(context);
 vm.runInContext(main.slice(main.indexOf('let last=performance.now()'),main.indexOf('const modelCache=')),context);
 const start=main.indexOf('renderer.setAnimationLoop(now=>{if(document.hidden)'),end=main.indexOf('phase+=dt;',start)+'phase+=dt;'.length;
 const controllerCall=main.match(/else if\(mode==='rts'\)\{(baseMode\.update\([^;]+;)/)[1];vm.runInContext(main.slice(start,end)+controllerCall+'});',context);
 const modeStart=main.indexOf('function setMode(next){'),modeEnd=main.indexOf('camera.near=',modeStart);vm.runInContext(main.slice(modeStart,modeEnd)+'mode=next;}',context);
 now=100;frame(now);assert.equal(frames.at(-1).dt,.05);assert.equal(frames.at(-1).elapsed,.1);
 context.document.hidden=true;handlers.get('visibilitychange')();now+=300000;context.document.hidden=false;handlers.get('visibilitychange')();now+=100;frame(now);assert.equal(frames.at(-1).elapsed,.1,'background time is not counted');
 context.setMode('lobby');now+=300000;context.setMode('rts');now+=100;frame(now);assert.equal(frames.at(-1).elapsed,.1,'lobby time is not counted even if no animation callback ran there');
});
