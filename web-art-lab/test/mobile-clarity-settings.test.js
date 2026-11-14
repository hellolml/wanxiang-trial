import test from 'node:test';
import assert from 'node:assert/strict';
import {AUDIO_PREFERENCE_KEY,SETTINGS_KEY,loadSettings,saveSettings,renderProfile,applyRenderSettings} from '../src/rts/legion-settings.js';

test('1080p Android balanced mode preserves physical screen resolution within a bounded pixel budget',()=>{
 const viewport={width:802,height:393},profile=renderProfile({quality:'balanced'},2.75,true,viewport);
 assert.equal(profile.pixelRatio,2.75);
 assert.ok(viewport.width*viewport.height*profile.pixelRatio**2<=2500000);
 assert.ok(profile.pixelRatio/1.25>2,'more than twice the old linear resolution');
 assert.equal(renderProfile({quality:'balanced'},1,true,viewport).pixelRatio,1,'do not supersample low density screens');
});

test('large tablet framebuffers stay bounded while high quality and performance remain separate choices',()=>{
 const viewport={width:1600,height:1000};
 for(const [quality,budget]of [['balanced',2500000],['high',4000000]]){
  const profile=renderProfile({quality},3,true,viewport);
  assert.ok(viewport.width*viewport.height*profile.pixelRatio**2<=budget+1);
 }
 assert.equal(renderProfile({quality:'performance'},3,true,viewport).pixelRatio,1);
 assert.equal(renderProfile({quality:'high'},3,false,viewport).pixelRatio,2,'desktop profile remains independently bounded');
});

test('renderer and both composer buffers resize to the same physical resolution when switching quality',()=>{
 let ratio=1.25,composerRatio=1.25,resized=0;
 const renderer={getPixelRatio:()=>ratio,setPixelRatio:r=>ratio=r,shadowMap:{}},sun={shadow:{mapSize:{x:2048,set(){}}}};
 const deps={renderer,composer:{setPixelRatio:r=>composerRatio=r},sun,ao:{},bloom:{},mobile:true,deviceRatio:2.75,viewport:{width:802,height:393},onResize:()=>resized++};
 applyRenderSettings({quality:'balanced'},deps);assert.equal(ratio,2.75);assert.equal(composerRatio,ratio);assert.equal(resized,1);
 applyRenderSettings({quality:'performance'},deps);assert.equal(ratio,1);assert.equal(composerRatio,ratio);assert.equal(resized,2);
});

test('legacy default mute migrates to audible; an explicit new mute choice survives restart and quality changes',()=>{
 const data=new Map([[SETTINGS_KEY,JSON.stringify({audio:false,quality:'high',volume:65})]]),storage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
 const migrated=loadSettings(storage);assert.equal(migrated.audio,true);assert.equal(migrated.quality,'high');assert.equal(migrated.volume,65);
 saveSettings({...migrated,audio:false},storage);assert.equal(data.get(AUDIO_PREFERENCE_KEY),'off');
 const muted=loadSettings(storage);assert.equal(muted.audio,false);saveSettings({...muted,quality:'balanced'},storage);assert.equal(loadSettings(storage).audio,false);
 saveSettings({...muted,audio:true},storage);assert.equal(loadSettings(storage).audio,true);
});
