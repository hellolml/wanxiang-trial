import test from 'node:test';
import assert from 'node:assert/strict';
import {zoomDistance,zoomPosition} from '../src/rts/zoom-control.js';
test('zoom slider has exact far/near endpoints and uniform proportional steps',()=>{
 assert.equal(zoomDistance(0,12,300),300);assert.ok(Math.abs(zoomDistance(1,12,300)-12)<1e-10);
 const d=[0,.25,.5,.75,1].map(t=>zoomDistance(t,12,300));
 for(let i=1;i<d.length;i++){assert.ok(d[i]<d[i-1]);assert.ok(Math.abs(d[i]/d[i-1]-d[1]/d[0])<1e-10);}
});
test('wheel distance and slider position round-trip at map-specific camera bounds',()=>{
 for(const [near,far] of [[12,300],[20,1250],[80,80]])for(const value of [0,.001,.25,.5,.9,1]){
 const distance=zoomDistance(value,near,far);assert.ok(Math.abs(zoomPosition(distance,near,far)-(near===far?0:value))<1e-10);
 }
 assert.equal(zoomPosition(1,12,300),1);assert.equal(zoomPosition(5000,12,300),0);
 assert.equal(zoomDistance(-2,12,300),300);assert.ok(Math.abs(zoomDistance(2,12,300)-12)<1e-10);
 assert.throws(()=>zoomDistance(.5,0,300),RangeError);
});

import {installZoomScrub} from '../src/rts/zoom-control.js';
function scrubFixture(){
 const handlers=new Map(),windowHandlers=new Map(),values=[];let active=true,captured=null;
 const document={hidden:false,defaultView:{addEventListener:(k,v)=>windowHandlers.set(k,v),removeEventListener:k=>windowHandlers.delete(k)},addEventListener:(k,v)=>handlers.set(k,v),removeEventListener:k=>handlers.delete(k)};
 const input={id:'battle-zoom-slider',min:'0',max:'1000',value:'500',getBoundingClientRect:()=>({left:20,width:120}),setPointerCapture:id=>captured=id,hasPointerCapture:id=>captured===id,releasePointerCapture:()=>captured=null};
 const dispose=installZoomScrub(document,()=>active,e=>values.push(Number(e.target.value)));
 const fire=(type,x,id=1)=>handlers.get(type)?.({target:input,clientX:x,pointerId:id,button:0,preventDefault(){},stopPropagation(){}});
 return{fire,values,handlers,windowHandlers,document,dispose,setActive:v=>active=v,capture:()=>captured};
}
test('track press responds immediately and captured drag reaches both endpoints',()=>{
 const f=scrubFixture();f.fire('pointerdown',50);assert.deepEqual(f.values,[250]);assert.equal(f.capture(),1);
 f.fire('pointermove',80);f.fire('pointermove',180);f.fire('pointerup',0);
 assert.deepEqual(f.values,[250,500,1000,0]);assert.equal(f.capture(),null);
 f.fire('pointermove',100);assert.equal(f.values.length,4);f.dispose();assert.equal(f.handlers.size,0);
});
test('zoom ignores secondary fingers, cancels cleanly, and respects modal/inactive state',()=>{
 const f=scrubFixture();f.setActive(false);f.fire('pointerdown',50);assert.equal(f.values.length,0);
 f.setActive(true);f.fire('pointerdown',50);f.fire('pointermove',140,2);assert.deepEqual(f.values,[250]);
 f.fire('pointercancel',140);f.fire('pointermove',140);assert.deepEqual(f.values,[250]);
 f.fire('pointerdown',80);f.setActive(false);f.fire('pointermove',140);assert.equal(f.capture(),null);assert.deepEqual(f.values,[250,500]);f.dispose();
});

test('backgrounding or leaving the window cancels zoom scrubbing before input resumes',()=>{
 for(const event of ['visibilitychange','blur','pagehide']){
  const f=scrubFixture();f.fire('pointerdown',50);assert.equal(f.capture(),1);
  if(event==='visibilitychange'){f.document.hidden=true;f.handlers.get(event)?.();f.document.hidden=false;f.handlers.get(event)?.();}
  else f.windowHandlers.get(event)?.();
  assert.equal(f.capture(),null,event);f.fire('pointermove',140);f.fire('pointerup',140);assert.deepEqual(f.values,[250]);
  f.fire('pointerdown',80);assert.deepEqual(f.values,[250,500]);f.dispose();assert.equal(f.handlers.size,0);assert.equal(f.windowHandlers.size,0);
 }
});
