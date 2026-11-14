import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {CAMPAIGNS,initializeCampaign,updateCampaign,campaignProgress,validateCampaignState} from '../src/rts/campaign.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {shorePoint} from '../src/rts/maps.js';

const mission=id=>new BaseBattle({campaignId:id,ai:false});
const own=(s,k,t=0)=>s.units.find(u=>u.kind===k&&u.team===t&&u.hp>0);
const advance=(s,seconds)=>{for(let i=0;i<Math.ceil(seconds*10)&&!s.result;i++)s.tick(.1);};
const defeatWave=s=>{for(const id of s.campaign.waveIds)s.units.find(u=>u.id===id).hp=0;updateCampaign(s);};

test('three campaigns select their own map and expose snapshot-readable actual objectives',()=>{
 for(const def of CAMPAIGNS){
  const s=new BaseBattle({campaignId:def.id,mapId:'red-canyon',playerCount:8});
  assert.equal(s.mapId,def.mapId);assert.equal(s.playerCount,2);assert.deepEqual(s.allianceIds,[0,1]);
  assert.equal(campaignProgress(s).name,def.name);assert.equal(campaignProgress(s).status,'running');
  assert.ok(campaignProgress(s).objectives.length>=3);assert.doesNotThrow(()=>validateCampaignState(s));
  const count=s.units.length,wallet=[...s.wallet];initializeCampaign(s,def.id);
  assert.equal(s.units.length,count);assert.deepEqual(s.wallet,wallet);
  for(const u of s.units)if(ENTITIES[u.kind].category!=='naval')assert.ok(s.isAccessible(u.kind==='hq'?'tank':u.kind,u),`${def.id}:${u.kind}`);
 }
});

test('economic task requires constructed oil, earned income and both defeated waves',()=>{
 const s=mission('oil-frontier');
 assert.equal(s.build('extractor',s.oil[2],0).ok,true);advance(s,25);
 assert.equal(campaignProgress(s).objectives.find(o=>o.id==='oil').done,true);
 s.time=155;updateCampaign(s);assert.equal(s.campaign.nextWave,2);assert.ok(s.campaign.waveIds.length===7);
 s.earned[0]=s.campaign.earnedBaseline+3000;updateCampaign(s);assert.equal(s.result,null);
 defeatWave(s);assert.equal(s.result,'player');assert.equal(campaignProgress(s).status,'won');
});

test('waves spawn once at their simulation timestamp and pause with the battle',()=>{
 const s=mission('oil-frontier');s.time=79.95;s.paused=true;s.tick(.1);assert.equal(s.campaign.nextWave,0);
 s.paused=false;s.tick(.1);assert.equal(s.campaign.nextWave,1);const ids=[...s.campaign.waveIds],length=s.units.length;
 updateCampaign(s);updateCampaign(s);assert.equal(s.units.length,length);assert.deepEqual(s.campaign.waveIds,ids);
 assert.ok(ids.every(id=>s.units.find(u=>u.id===id).orderQueue?.length||s.units.find(u=>u.id===id).attackGoal));
});

test('campaign save during an approaching wave resumes without duplicate reinforcements',()=>{
 const s=mission('river-defense');advance(s,44);
 const restored=deserializeBattle(serializeBattle(s));assert.deepEqual(restored.campaign,s.campaign);
 advance(s,8);advance(restored,8);assert.equal(restored.campaign.nextWave,1);
 assert.deepEqual(restored.campaign,s.campaign);assert.deepEqual(restored.units,s.units);
 const again=deserializeBattle(serializeBattle(restored)),count=again.units.length;updateCampaign(again);
 assert.equal(again.units.length,count);assert.deepEqual(again.campaign.waveIds,restored.campaign.waveIds);
});

test('defense needs five cleared waves and a live outpost after 300 seconds',()=>{
 const s=mission('river-defense');s.time=299;updateCampaign(s);defeatWave(s);
 assert.equal(campaignProgress(s).objectives.find(o=>o.id==='waves').current,5);assert.equal(s.result,null);
 s.time=300;updateCampaign(s);assert.equal(s.result,'player');
 const failed=mission('river-defense');failed.units.find(u=>u.id===failed.campaign.defendId).hp=0;failed.tick(.1);
 assert.equal(failed.result,'enemy');assert.match(campaignProgress(failed).hint,/失守/);
});

test('destroying the enemy HQ does not bypass economic or defense objectives',()=>{
 for(const id of ['oil-frontier','river-defense']){
  const s=mission(id);own(s,'hq',1).hp=0;s.tick(.1);assert.equal(s.result,null);
  own(s,'hq').hp=0;s.tick(.1);assert.equal(s.result,'enemy');
 }
});

test('island task has legal shores, real paid naval/air production and a destroy-HQ objective',()=>{
 const s=mission('island-offensive');s.ai=false;
 const yard=own(s,'shipyard'),air=own(s,'airfield');assert.ok(shorePoint(s.world,yard,12));
 const before=s.wallet[0];assert.equal(s.enqueue(yard.id,'patrol',0).ok,true);assert.equal(s.enqueue(air.id,'light_gunship',0).ok,true);
 assert.equal(s.wallet[0],before-ENTITIES.patrol.cost-ENTITIES.light_gunship.cost);
 advance(s,12);assert.equal(s.campaign.navalProduced,true);assert.equal(s.campaign.airProduced,true);assert.equal(s.result,null);
 own(s,'hq',1).hp=0;s.tick(.1);assert.equal(s.result,'player');
});

test('all tasks fail on their real deadline or loss of their own headquarters',()=>{
 for(const def of CAMPAIGNS){
  const timed=mission(def.id);timed.time=def.duration;updateCampaign(timed);assert.equal(timed.result,'enemy',def.id);
  const killed=mission(def.id);own(killed,'hq').hp=0;updateCampaign(killed);assert.equal(killed.result,'enemy',def.id);
 }
});

test('scripted initial grants are explicit and remain in the normal wallet ledger',()=>{
 for(const id of ['river-defense','island-offensive']){
  const s=mission(id);for(const t of [0,1])assert.equal(s.wallet[t],1800+s.earned[t]-s.spent[t]);
  assert.ok(s.campaign.grants[0]>0);assert.equal(s.campaign.earnedBaseline,s.earned[0]);
 }
 const s=new BaseBattle({ai:false});assert.equal(s.campaign,undefined);assert.deepEqual(s.wallet,[1800,1800]);
});

test('campaign loader rejects unknown/mismatched scenarios and forged duplicate wave cursors',()=>{
 assert.throws(()=>new BaseBattle({campaignId:'not-a-mission'}),/未知/);
 const legacy=new BaseBattle({ai:false});assert.doesNotThrow(()=>validateCampaignState(legacy));
 assert.throws(()=>initializeCampaign(legacy,'river-defense'),/不匹配/);
 const s=mission('oil-frontier');s.campaign.nextWave=1;
 assert.throws(()=>validateCampaignState(s),/波次/);
});

test('passive players lose actual economic/defense battles before the timer, so missions require play',()=>{
 for(const id of ['oil-frontier','river-defense']){
  const s=mission(id);advance(s,400);
  assert.equal(s.campaign.status,'lost',id);assert.ok(s.time<s.campaign.deadline,id);
  assert.ok(s.campaign.nextWave>=2,id);
 }
});
