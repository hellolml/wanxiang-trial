import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {ENTITIES,REFITS,statsFor} from '../src/rts/definitions.js';
const own=(s,kind,team=0)=>s.units.find(u=>u.kind===kind&&u.team===team&&u.hp>0);
const units=(s,kind,team=0)=>s.units.filter(u=>u.kind===kind&&u.team===team&&u.hp>0);
function until(s,predicate,seconds=300,message='condition timed out'){for(let n=0;n<seconds*10&&!predicate()&&!s.result;n++)s.tick(.1);assert.ok(predicate(),`${message}; t=${s.time.toFixed(1)} wallet=${s.wallet[0].toFixed(1)}`);}
function act(s,type,payload,team=0){const r=executeCommand(s,{type,payload},team);assert.equal(r.ok,true,`${type}: ${r.reason}`);return r;}
function funds(s,cost,team=0){until(s,()=>s.wallet[team]>=cost,500,`income did not fund ${cost}`);}
function build(s,kind,point,team=0){funds(s,ENTITIES[kind].cost,team);const u=act(s,'build',{kind,point},team).unit;until(s,()=>s.finished(u),70,`${kind} construction blocked`);return u;}
function upgrade(s,u){const level=u.level;funds(s,ENTITIES[u.kind].upgradeCost[level-1],u.team);act(s,'upgradeBuilding',{id:u.id},u.team);until(s,()=>u.level>level,65,`${u.kind} upgrade blocked`);}
function recruit(s,f,kind,count=1){const before=new Set(s.units.map(u=>u.id));for(let i=0;i<count;i++){funds(s,ENTITIES[kind].cost,f.team);act(s,'enqueue',{id:f.id,kind},f.team);}until(s,()=>units(s,kind,f.team).filter(u=>!before.has(u.id)).length>=count,180,`${kind} production blocked`);return units(s,kind,f.team).filter(u=>!before.has(u.id));}
function start(){return new BaseBattle({mapId:'legacy-frontier',ai:false,opening:'standard'});}
function economy(s,team=0){const x=team?1:-1;build(s,'extractor',s.oil[team],team);const f=build(s,'factory',{x:x*24,z:5},team);build(s,'extractor',s.oil[team?3:2],team);return f;}
function account(s){for(const team of s.teams){assert.ok(s.wallet[team]>=0);assert.ok(Math.abs(s.wallet[team]-(1800+s.earned[team]-s.spent[team]))<1e-5);}}

test('strategy: fast expansion uses two oil pads, mining deposits and income upgrades with earned funds',()=>{
 const s=start(),f=economy(s);const [miner]=recruit(s,f,'miner');until(s,()=>s.banked[0]>=90,70,'miner failed to return crystal');const extractor=own(s,'extractor');upgrade(s,extractor);assert.equal(extractor.level,2);assert.equal(s.income(0),26);assert.ok(miner.hp>0);assert.ok(s.earned[0]>90);account(s);
});

test('strategy: ground production and advance orders defeat a legally produced defended HQ',()=>{
 const s=start(),f=economy(s),enemy=build(s,'factory',{x:24,z:5},1);recruit(s,enemy,'tank',1);recruit(s,enemy,'antiair',1);const tanks=recruit(s,f,'tank',6);const core=own(s,'hq',1),before=core.hp;act(s,'resume',{ids:tanks.map(u=>u.id)});until(s,()=>core.hp<before,150,'ground army never reached HQ');until(s,()=>core.hp<=0,180,'ground army could not finish HQ');assert.equal(s.result,'player');account(s);
});

test('strategy: defensive technology has a legal research path through experimental production and Mk refit',()=>{
 const s=start();economy(s);build(s,'turret',{x:-17,z:0});build(s,'aa_tower',{x:-26,z:-1});const core=own(s,'hq');upgrade(s,core);const lab=build(s,'lab',{x:-35,z:-2});upgrade(s,lab);upgrade(s,core);upgrade(s,lab);assert.equal(s.tech(0,'hq'),3);assert.equal(s.tech(0,'lab'),3);
 const experimental=build(s,'experimental',{x:-9,z:8});const [bastion]=recruit(s,experimental,'bastion');funds(s,400);act(s,'research',{id:lab.id,researchId:'field_engineering'});until(s,()=>s.research[0].includes('field_engineering'),30);funds(s,180);act(s,'installModule',{id:bastion.id,moduleId:'heat_armor'});until(s,()=>bastion.modules.includes('heat_armor'),20);funds(s,REFITS.bastion.cost[0]);act(s,'refitUnit',{id:bastion.id});until(s,()=>bastion.level===2,80,'experimental refit did not complete');assert.ok(statsFor(bastion).burnDurationMultiplier<1);account(s);
});

test('strategy: air transition upgrades headquarters and airfield, then produces an actual mixed air group',()=>{
 const s=start();economy(s);const airfield=build(s,'airfield',{x:-30,z:-5});const [light]=recruit(s,airfield,'light_gunship');assert.equal(s.enqueue(airfield.id,'gunship').ok,false);upgrade(s,own(s,'hq'));upgrade(s,airfield);const [gunship]=recruit(s,airfield,'gunship'),[fighter]=recruit(s,airfield,'interceptor');const enemy=build(s,'factory',{x:24,z:5},1);recruit(s,enemy,'tank');act(s,'order',{ids:[light.id,gunship.id,fighter.id],point:{x:12,z:7}});until(s,()=>gunship.x>8,40,'air group failed to cross battlefield');act(s,'resume',{ids:[light.id,gunship.id]});until(s,()=>own(s,'hq',1).hp<ENTITIES.hq.hp,60,'air attack never reached HQ');assert.ok(fighter.hp>0);account(s);
});

test('strategy: naval landing pays for a shipyard and landing craft, boards produced vehicles and unloads across the coast',()=>{
 const s=start(),factory=economy(s),shipyard=build(s,'shipyard',{x:-20,z:-8.5});const [landing]=recruit(s,shipyard,'landing_craft'),[tank]=recruit(s,factory,'tank');const scout=own(s,'scout');act(s,'order',{ids:[landing.id],point:{x:-11,z:-14}});act(s,'order',{ids:[tank.id,scout.id],point:{x:-11,z:-10}});until(s,()=>!landing.goal&&!tank.goal&&!scout.goal,60,'boarding formation failed');act(s,'transportLoad',{id:landing.id,ids:[tank.id,scout.id]});assert.equal(tank.embarkedIn,landing.id);act(s,'order',{ids:[landing.id],point:{x:8,z:-14}});until(s,()=>!landing.goal,30,'landing craft failed crossing');act(s,'transportUnload',{id:landing.id,point:{x:8,z:-10}});until(s,()=>!tank.embarkedIn&&!scout.embarkedIn,10);assert.ok(tank.x>2&&scout.x>2);assert.equal(s.isAccessible(tank.kind,tank),true);assert.equal(s.population(0),5);account(s);
});

test('AI legally expands, produces and advances through fog to attack the opposing headquarters',()=>{
 const s=new BaseBattle({mapId:'legacy-frontier',opening:'standard'}),hq=own(s,'hq');until(s,()=>hq.hp<ENTITIES.hq.hp&&s.spent[1]>1800,350,'AI must attack HQ and continue paid development after the scout makes early contact');assert.ok(units(s,'extractor',1).length>=2);assert.ok(own(s,'factory',1));assert.ok(s.spent[1]>1800);account(s);
});
