import test from 'node:test';
import assert from 'node:assert/strict';
import {buildingDossier,BUILDINGS,buildingGroup} from '../src/rts/arsenal-data.js';
import {DEFAULT_SETTINGS,normalizeSettings,loadSettings,saveSettings,renderProfile,applyRenderSettings} from '../src/rts/legion-settings.js';
import {BattleAudio} from '../src/rts/battle-audio.js';

test('arsenal dossiers expose all 21 actual facilities and their upgrade economy',()=>{
 assert.equal(BUILDINGS.length,21);for(const b of BUILDINGS){const dossier=buildingDossier(b.id,3);assert.equal(dossier.base,b);assert.equal(dossier.levels.length,3);assert.equal(dossier.levels[2].hp,dossier.stats.hp);assert.ok(dossier.levels.every(item=>item.hp>0));assert.ok(['command','production','defense','technology'].includes(buildingGroup(b.id)));}
 assert.deepEqual(buildingDossier('extractor').levels.map(item=>item.income),[8,16,28]);assert.equal(buildingDossier('hq').levels[2].requirement,'研究院 T2');assert.equal(buildingDossier('extractor').levels[2].requirement,'总部 T2');assert.deepEqual(buildingDossier('experimental').requirements,['总部 T3','研究院 T3']);assert.throws(()=>buildingDossier('unknown'));
});

test('arsenal production respects actual factory categories, exclusions and tier permissions',()=>{
 const low=buildingDossier('factory',1),high=buildingDossier('factory',3);assert.equal(low.production.find(unit=>unit.id==='tank').available,true);assert.equal(low.production.find(unit=>unit.id==='heavy_tank').available,false);assert.equal(high.production.find(unit=>unit.id==='heavy_tank').available,true);assert.equal(high.production.some(unit=>unit.id==='amphibious_builder'),false);
 assert.deepEqual(buildingDossier('experimental',1).production.map(unit=>unit.id).sort(),['bastion','mobile_fortress']);assert.ok(buildingDossier('experimental',1).production.every(unit=>unit.available));assert.equal(buildingDossier('shipyard',3).production.find(unit=>unit.id==='carrier').experimental,true);assert.equal(buildingDossier('turret').production.length,0);assert.equal(buildingDossier('lab',1).research.filter(r=>r.available).length,1);assert.equal(buildingDossier('lab',3).research.flatMap(r=>r.modules).length,7);
});

test('legion preferences survive reload, clamp invalid values and recover corrupted storage',()=>{
 const data=new Map(),storage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};assert.deepEqual(loadSettings(storage),DEFAULT_SETTINGS);const saved=saveSettings({quality:'high',audio:true,volume:83,metrics:true},storage);assert.deepEqual(loadSettings(storage),saved);assert.deepEqual(normalizeSettings({quality:'ultra',volume:200,audio:'yes',metrics:1}),{...DEFAULT_SETTINGS,volume:100});assert.equal(normalizeSettings({volume:-5}).volume,0);assert.deepEqual(loadSettings({getItem(){throw new Error('unavailable');}}),DEFAULT_SETTINGS);assert.deepEqual(loadSettings({getItem:()=>'{bad json'}),DEFAULT_SETTINGS);assert.equal(renderProfile({quality:'performance'},2).pixelRatio,1);
});

test('quality choices update actual render ratio, shadows and postprocessing without resetting the battle',()=>{
 let ratio=1.6,resized=0,disposed=0,composerRatio;const renderer={getPixelRatio:()=>ratio,setPixelRatio:value=>{ratio=value;},shadowMap:{enabled:true}},sun={castShadow:true,shadow:{mapSize:{x:2048,set(x,y){this.x=x;this.y=y;}},map:{dispose(){disposed++;}}}},ao={},bloom={},metrics={},deps={renderer,sun,ao,bloom,metrics,composer:{setPixelRatio:value=>{composerRatio=value;}},deviceRatio:2,onResize:()=>resized++,mode:'arsenal',night:true};
 applyRenderSettings({quality:'performance'},deps);assert.equal(ratio,1);assert.equal(composerRatio,1);assert.equal(renderer.shadowMap.enabled,false);assert.equal(sun.castShadow,false);assert.equal(disposed,1);assert.equal(ao.enabled,false);assert.equal(bloom.enabled,false);assert.equal(metrics.hidden,true);
 applyRenderSettings({quality:'high',metrics:true},deps);assert.equal(ratio,2);assert.equal(sun.shadow.mapSize.x,4096);assert.equal(ao.enabled,true);assert.equal(bloom.enabled,true);assert.equal(metrics.hidden,false);assert.equal(resized,2);applyRenderSettings({quality:'high'},{...deps,mode:'rts'});assert.equal(ao.enabled,false);assert.equal(bloom.enabled,false);assert.equal(resized,2);
});

test('audio preferences configure the real audio engine and zero volume stays silent',async()=>{
 const audio=new BattleAudio();await audio.configure({enabled:true,volume:75});assert.equal(audio.enabled,true);assert.equal(audio.volume,.75);assert.equal(audio.context,null);await audio.configure({enabled:true,volume:0});audio.context={state:'running',createGain(){throw new Error('zero volume must never emit');}};audio.play({type:'shot'});await audio.configure({enabled:false,volume:50});assert.equal(audio.enabled,false);assert.equal(audio.volume,.5);
});
