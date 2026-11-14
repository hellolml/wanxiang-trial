import test from 'node:test';
import assert from 'node:assert/strict';
import {installDialogDismiss} from '../src/rts/dialog-dismiss.js';
function fixture(){
 const handlers=new Map(),doc={addEventListener:(n,f)=>handlers.set(n,f),removeEventListener:n=>handlers.delete(n)};
 const dialog={open:true,close(){this.open=false;},getBoundingClientRect:()=>({left:100,right:400,top:100,bottom:300})};
 dialog.closest=()=>dialog.open?dialog:null;
 const fire=(type,x,y,target=dialog)=>{const event={button:0,clientX:x,clientY:y,target,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};handlers.get(type)?.(event);return event;};
 const dispose=installDialogDismiss(doc);return{dialog,fire,dispose,handlers};
}
test('backdrop click closes dialog and consumes the click',()=>{const f=fixture();f.fire('pointerdown',50,50);const e=f.fire('click',50,50);assert.equal(f.dialog.open,false);assert.ok(e.prevented&&e.stopped);});
test('dialog padding and internal buttons stay open',()=>{const f=fixture();f.fire('pointerdown',120,120);f.fire('click',120,120);assert.ok(f.dialog.open);});
test('dragging from inside to outside does not close a dialog',()=>{const f=fixture();f.fire('pointerdown',200,200);f.fire('click',50,50);assert.ok(f.dialog.open);});
test('cancelled pointers and keyboard clicks do not dismiss; disposal removes listeners',()=>{const f=fixture();f.fire('pointerdown',50,50);f.fire('pointercancel',50,50);f.fire('click',50,50);assert.ok(f.dialog.open);f.dispose();assert.equal(f.handlers.size,0);});
