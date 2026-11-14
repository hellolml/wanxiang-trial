import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleClock} from '../src/rts/frame-stepper.js';
import {BaseBattle} from '../src/rts/base-battle.js';

test('slow rendering retains time and catches up to the same battle state',()=>{
 const slow=new BaseBattle({ai:false}),steady=new BaseBattle({ai:false});
 const a=new BattleClock(),b=new BattleClock();
 const frame=a.advance(slow,1);
 assert.equal(frame.steps,5);assert.ok(Math.abs(frame.backlog-.75)<1e-8);
 for(let i=0;i<20;i++)b.advance(steady,.05);
 while(a.accumulator>.049)a.advance(slow,0);
 assert.equal(slow.time,steady.time);assert.deepEqual(slow.wallet,steady.wallet);
 assert.deepEqual(slow.units.map(u=>[u.id,u.x,u.z,u.hp]),steady.units.map(u=>[u.id,u.x,u.z,u.hp]));
});
test('catch-up carries every substep event and stops on a completed battle',()=>{
 const sim={time:0,events:[],tick(dt){this.time+=dt;this.events=[{time:this.time}];if(this.time>=.15)this.result='win';}};
 const clock=new BattleClock(),frame=clock.advance(sim,1);
 assert.equal(frame.steps,3);assert.equal(frame.events.length,3);assert.equal(frame.backlog,0);
 assert.ok(frame.events[0].time<frame.events[2].time);
});
