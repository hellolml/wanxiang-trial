import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameLimiter} from '../src/rts/frame-limiter.js';

test('mobile frame caps retain their average rate across common display refresh rates',()=>{
 for(const refresh of [60,90,120,144,165])for(const cap of [30,60]){
  const limiter=createFrameLimiter();let rendered=0;
  for(let frame=0;frame<refresh*10;frame++)if(limiter.shouldRender(frame*1000/refresh,cap))rendered++;
  assert.ok(Math.abs(rendered-cap*10)<=1,`${refresh} Hz / ${cap} FPS: ${rendered/10} FPS`);
 }
});

test('low-refresh displays render every available frame without catch-up bursts after stalls',()=>{
 const limiter=createFrameLimiter();
 for(let frame=0;frame<100;frame++)assert.equal(limiter.shouldRender(frame*50,60),true);
 assert.equal(limiter.shouldRender(10000,60),true);
 assert.equal(limiter.shouldRender(10000,60),false);
 assert.equal(limiter.shouldRender(10001,60),false);
 assert.equal(limiter.shouldRender(10050,60),true);
});

test('quality changes, visibility resets and clock restarts resume immediately',()=>{
 const limiter=createFrameLimiter();
 assert.equal(limiter.shouldRender(0,30),true);
 assert.equal(limiter.shouldRender(10,30),false);
 assert.equal(limiter.shouldRender(11,60),true);
 assert.equal(limiter.shouldRender(12,60),false);
 limiter.reset();assert.equal(limiter.shouldRender(13,60),true);
 assert.equal(limiter.shouldRender(0,60),true);
 for(const now of [1,2,3])assert.equal(limiter.shouldRender(now,0),true);
 assert.equal(limiter.shouldRender(4,30),true);
 assert.equal(limiter.shouldRender(NaN,30),false);
 assert.equal(limiter.shouldRender(5,30),true);
});
