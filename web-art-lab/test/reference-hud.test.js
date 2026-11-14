import {UNIT_PURCHASE_SUMMARIES,purchaseSummary} from '../src/rts/purchase-summaries.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {productionMarkup,buildPurchaseMarkup,constructionReadout,incomeMarkup} from '../src/rts/reference-hud.js';
import {UNITS,BY_ID} from '../src/units/catalog.js';
import {ENTITIES,REFITS,canProduce} from '../src/rts/definitions.js';

test('reference purchase cards cover every factory option, preserving real refit prices and refund orders',()=>{
 const sim=new BaseBattle({ai:false});sim.wallet[0]=100000;for(const kind of ['lab','repair_bay','airfield','shipyard','experimental'])sim.spawn(kind,0,{x:-20,z:15}).level=3;
 for(const kind of ['hq','factory','airfield','mechworks','shipyard','experimental']){
  const factory=sim.units.find(u=>u.kind===kind&&u.team===0)??sim.spawn(kind,0,{x:-20,z:15});factory.level=3;factory.autoRefit=2;
  const available=UNITS.filter(n=>canProduce(ENTITIES[kind],n)),html=productionMarkup(factory,available);
  const offered=[...html.matchAll(/data-produce="([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(new Set(offered),new Set(available.map(n=>n.id)));assert.equal(offered.length,available.length);
  const first=available[0],before=sim.wallet[0];const result=sim.enqueue(factory.id,first.id);assert.equal(result.ok,true,result.reason);
  const queued=productionMarkup(factory,available);assert.match(queued,/data-cancel-job="0"/);assert.match(queued,/id="job-progress-0"/);assert.match(queued,/取消生产 /);assert.match(queued,/factory-rally-preview/);
  assert.equal(before-sim.wallet[0],BY_ID[first.id].cost+REFITS[first.id].cost[0]);assert.equal(sim.cancelQueue(factory.id,0).ok,true);assert.equal(sim.wallet[0],before);
 }
});

test('every purchasable unit has visible role guidance and every building card includes a model portrait',()=>{
 for(const u of UNITS){assert.ok(UNIT_PURCHASE_SUMMARIES[u.id],u.id+' missing purchase guidance');const description=purchaseSummary(u);assert.ok(description.length>=6&&description.length<=22,u.id);const html=productionMarkup({queue:[],autoRefit:1},[u]);assert.ok(html.includes(`<small class="produce-function">${description}</small>`));assert.ok(html.includes(`data-unit-portrait="${u.id}"`));}
 for(const building of Object.values(ENTITIES).filter(d=>d.structure)){const html=buildPurchaseMarkup(building);assert.ok(html.includes(`data-unit-portrait="${building.id}"`));assert.ok(html.includes('class="build-function"'));assert.ok(!html.includes('building-symbol'));}
});

test('construction feedback distinguishes travel, active work and abandoned work without inventing an arrival countdown',()=>{
 const sim=new BaseBattle({ai:false}),built=sim.build('shipyard',sim.world.harbors[0],0);assert.ok(built.ok,built.reason);
 const site=built.unit,readout=constructionReadout(sim,site);assert.equal(readout.state,'waiting');assert.equal(readout.percent,0);assert.match(readout.detail,/已指派/);assert.match(readout.detail,/秒工作量/);
 const builder=sim.units.find(unit=>unit.buildJobs.includes(site.id));builder.x=site.x;builder.z=site.z+3;site.buildRemaining=7;
 const active=constructionReadout(sim,site);assert.equal(active.state,'active');assert.equal(active.progress,.5);assert.equal(active.percent,50);assert.match(active.detail,/1 辆到场/);
 builder.hp=0;const abandoned=constructionReadout(sim,site);assert.equal(abandoned.state,'paused');assert.equal(abandoned.action,'指派工程车');assert.match(abandoned.detail,/尚无工程车接手/);assert.equal(site.buildRemaining,7);
 site.buildRemaining=0;assert.equal(constructionReadout(sim,site),null);assert.equal(constructionReadout(sim,null),null);
});

test('extractor panel labels unfinished income as future income and switches only when construction finishes',()=>{
 const sim=new BaseBattle({ai:false}),oil=sim.oil.find(point=>sim.placement('extractor',point,0).ok),before=sim.income(0),built=sim.build('extractor',oil,0);assert.ok(built.ok,built.reason);
 const site=built.unit,definition=ENTITIES.extractor,pending=incomeMarkup(site,definition);assert.match(pending,/完工后每秒收入/);assert.match(pending,/当前不产生收入/);assert.equal(sim.income(0),before);
 site.buildRemaining=0;const finished=incomeMarkup(site,definition);assert.match(finished,/<small>每秒收入<\/small>/);assert.doesNotMatch(finished,/完工后|当前不产生收入/);assert.equal(sim.income(0),before+8);
 site.level=2;assert.match(incomeMarkup(site,definition),/<strong>\+16<\/strong>/);site.level=3;assert.match(incomeMarkup(site,definition),/<strong>\+28<\/strong>/);
});

test('unfinished factories explain why production is unavailable without removing their existing command bindings',()=>{
 const factory={kind:'shipyard',level:1,buildRemaining:14,queue:[],autoRefit:1},pending=productionMarkup(factory,[BY_ID.patrol]);
 assert.match(pending,/<p class="factory-construction-note">设施施工中，完工后开放生产与集结。<\/p>/);assert.match(pending,/id="factory-catalog"/);assert.match(pending,/id="factory-rally"/);
 factory.buildRemaining=0;assert.match(productionMarkup(factory,[BY_ID.patrol]),/<p class="factory-construction-note" hidden>/);
});
