import test from 'node:test';
import assert from 'node:assert/strict';
import {createDownloadURLs} from '../src/rts/download-urls.js';

function fixture(desktop){
 const callbacks=new Map(),listeners=new Map(),revoked=[],created=[];let nextTimer=0;
 const manager=createDownloadURLs({desktop,host:{addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name,fn){if(listeners.get(name)===fn)listeners.delete(name);}},urlAPI:{createObjectURL(blob){const url=`blob:save-${created.length}`;created.push({url,blob});return url;},revokeObjectURL(url){revoked.push(url);}},schedule(fn,ms){callbacks.set(++nextTimer,{fn,ms});return nextTimer;},cancel(id){callbacks.delete(id);}});
 return{manager,callbacks,listeners,revoked,created,advance(ms){for(const [id,item] of [...callbacks])if(item.ms<=ms){callbacks.delete(id);item.fn();}}};
}

test('native save panel may remain open beyond the old one-second timeout without losing its blob',()=>{
 const f=fixture(true),save=f.manager.create({json:'full battle'}),model=f.manager.create({glb:'unit model'},2000);
 assert.equal(f.callbacks.size,0);f.advance(60_000);assert.deepEqual(f.revoked,[]);assert.equal(f.created.length,2);
 f.manager.dispose();assert.deepEqual(f.revoked,[save,model]);assert.equal(f.listeners.size,0);f.manager.dispose();assert.deepEqual(f.revoked,[save,model]);assert.throws(()=>f.manager.create({}),/已关闭/);
});

test('leaving the native page releases all retained export blobs',()=>{
 const f=fixture(true),url=f.manager.create({json:'battle'});f.listeners.get('pagehide')();assert.deepEqual(f.revoked,[url]);assert.equal(f.listeners.size,0);
});

test('ordinary browser exports keep their timed cleanup and page exit cancels outstanding timers',()=>{
 const f=fixture(false),save=f.manager.create({}),model=f.manager.create({},2000);f.advance(999);assert.deepEqual(f.revoked,[]);f.advance(1000);assert.deepEqual(f.revoked,[save]);assert.equal(f.callbacks.size,1);f.listeners.get('pagehide')();assert.deepEqual(f.revoked,[save,model]);assert.equal(f.callbacks.size,0);f.advance(5000);assert.equal(f.revoked.length,2);
});
