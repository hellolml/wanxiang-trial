import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {UNITS,BY_ID} from '../src/units/catalog.js';
import {BUILDINGS,BUILDING_BY_ID,REFITS,statsFor,canProduce,MODULE_BY_ID,RESEARCH} from '../src/rts/definitions.js';
import {makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';

test('complete roster has 50 distinct units, 21 buildings and two paid refits for every unit',()=>{
 assert.equal(UNITS.length,50);assert.equal(BUILDINGS.length,21);assert.equal(new Set([...UNITS,...BUILDINGS].map(d=>d.id)).size,71);
 assert.equal(Object.keys(REFITS).length,50);
 for(const d of UNITS){const r=REFITS[d.id];assert.equal(r.levels.length,2,d.id);assert.equal(r.names.length,2,d.id);assert.equal(r.notes.length,2,d.id);assert.ok(r.cost.every(n=>n>0),d.id);assert.ok(r.time.every(n=>n>0),d.id);
  for(const level of [1,2,3]){const effective=statsFor({kind:d.id,level});assert.ok(effective.hp>0);assert.ok(Number.isFinite(effective.speed));assert.equal(effective.level,level);assert.equal(effective.modelProfile,`${d.id}_mk${level}`);assert.ok(effective.effectProfile);if(level>1)assert.ok(effective.hp>d.hp,d.id);}
 }
 for(const d of BUILDINGS){assert.equal(d.upgradeCost.length,2,d.id);assert.equal(d.upgradeTime.length,2,d.id);assert.ok(statsFor({kind:d.id,level:3}).hp>statsFor({kind:d.id,level:2}).hp,d.id);}
});

test('all 213 model states have finite geometry, real tier equipment and retained articulated nodes',()=>{
 for(const d of [...UNITS,...BUILDINGS]){let previous=0;for(const level of [1,2,3]){
  const m=d.structure?makeBuildingModel(d.id,{level}):makeUnitModel(d.id,{battle:true,level});assert.ok(new T.Box3().setFromObject(m.root).min.y>-.101,`${d.id} initial export pose`);m.update(.6,true,.5,{heading:.7});m.root.updateMatrixWorld(true);let vertices=0,meshes=0;
  m.root.traverse(o=>{assert.ok(o.matrixWorld.elements.every(Number.isFinite),d.id);if(!o.isMesh)return;vertices+=o.geometry.attributes.position.count;meshes++;for(const n of o.geometry.attributes.position.array)assert.ok(Number.isFinite(n),d.id);});
  assert.ok(vertices>previous,`${d.id} Mk ${level} needs distinct equipment geometry`);assert.ok(meshes<110,`${d.id} mesh budget`);assert.equal(m.root.userData.level,level);assert.deepEqual(m.root.scale.toArray(),[1,1,1]);
  const bounds=new T.Box3().setFromObject(m.root);assert.ok(bounds.min.y>-.12,d.id);assert.ok(bounds.max.y<6,d.id);assert.ok(bounds.getSize(new T.Vector3()).x<8,d.id);
  if(level>1){let upgraded=!!m.root.getObjectByName(`Mk${level}_${d.structure?'Building':'Chassis'}Equipment`);m.root.traverse(o=>{if(o.userData.upgradeComponent)upgraded=true;});assert.ok(upgraded,d.id);}
  for(const muzzle of m.muzzles){let parent=muzzle;while(parent.parent)parent=parent.parent;assert.equal(parent,m.root,d.id);}
  previous=vertices;m.dispose();
 }}
});

test('every production source and specialist capability is reachable through non-circular technology',()=>{
 for(const d of UNITS)assert.ok(BUILDINGS.some(b=>canProduce(b,d)),`No production source for ${d.id}`);
 for(const id of ['bastion','mobile_fortress']){assert.ok(canProduce(BUILDING_BY_ID.experimental,BY_ID[id]));assert.equal(canProduce(BUILDING_BY_ID.mechworks,BY_ID[id]),false);assert.equal(REFITS[id].facility,'experimental');}
 assert.ok(BY_ID.carrier.requiresExperimental);assert.ok(canProduce(BUILDING_BY_ID.shipyard,BY_ID.carrier));assert.ok(canProduce(BY_ID.carrier,BY_ID.light_gunship));
 assert.equal(BUILDING_BY_ID.lab.requiresHQ,2);assert.equal(BUILDING_BY_ID.experimental.requiresHQ,3);assert.equal(BUILDING_BY_ID.experimental.requiresLab,3);
 for(const id of ['transport','air_transport','landing_craft']){const a=statsFor({kind:id,level:1}),b=statsFor({kind:id,level:3});assert.ok(b.transportSlots>a.transportSlots);assert.deepEqual(a.transportDomains,['ground']);assert.equal(a.transportMaxWeight,2);}
 for(const id of ['interceptor_mech','laser_interceptor']){const a=statsFor({kind:id,level:3});assert.ok(a.interceptEnergy>a.interceptCost);assert.ok(a.interceptRegen>0);assert.ok(a.interceptTargets.length>0);}
 for(const id of ['shield_generator','bastion','mobile_fortress'])assert.ok(statsFor({kind:id,level:3}).shieldPool>0);
 assert.ok(BY_ID.sonar_boat.sonarRange>0);assert.ok(BY_ID.recon_drone.detectsStealth);assert.ok(BY_ID.jammer.jammerRange>0);assert.ok(BY_ID.cryo.slow>0);
 assert.equal(BY_ID.base_vehicle.deploysTo,'forward_command');assert.ok(BY_ID.mobile_fortress.deploy>0);
});

test('escort ammunition remains separated by target layer at every mark',()=>{
 for(const level of [1,2,3]){const {weaponSlots}=statsFor({kind:'frigate',level});assert.equal(weaponSlots.length,2);assert.deepEqual(weaponSlots[0].targets,['air']);assert.equal(weaponSlots[0].fx,'missile');assert.ok(weaponSlots[1].targets.includes('submerged'));assert.equal(weaponSlots[1].fx,'torpedo');assert.notEqual(weaponSlots[0].muzzleSlot,weaponSlots[1].muzzleSlot);}
});

test('research and modules apply immutable equipment effects without cross-contaminating base profiles',()=>{
 for(const m of Object.values(MODULE_BY_ID))assert.ok(RESEARCH[m.requiresResearch],m.id);
 const plain=statsFor({kind:'tank',level:2}),equipped=statsFor({kind:'tank',level:2,modules:['overcharge']});assert.ok(equipped.damage>plain.damage);assert.ok(equipped.period>plain.period);assert.equal(statsFor({kind:'tank',level:2}),plain);
 const extractor=statsFor({kind:'extractor',level:3}),boosted=statsFor({kind:'extractor',level:3,modules:['high_yield']});assert.ok(boosted.income[2]>extractor.income[2]);assert.ok(boosted.hp<extractor.hp);assert.equal(extractor.income[2],28);
 const radar=statsFor({kind:'scout',level:2,modules:['radar']});assert.ok(radar.radarRange>statsFor({kind:'scout',level:2}).radarRange);
});

test('effective profiles refresh after mutable unit upgrades and module changes',()=>{
 const u={kind:'tank',level:1,modules:[]};const first=statsFor(u);assert.equal(statsFor(u),first);u.level=2;assert.ok(statsFor(u).hp>first.hp);const plain=statsFor(u);u.modules.push('overcharge');assert.ok(statsFor(u).damage>plain.damage);u.modules[0]='heat_armor';assert.equal(statsFor(u).damage,plain.damage);assert.equal(statsFor(u).burnDurationMultiplier,.5);u.modules=[{id:'overcharge'}];assert.ok(statsFor(u).damage>plain.damage);u.kind='scout';assert.equal(statsFor(u).id,'scout');u.modules=['radar',{id:'heat_armor'}];assert.equal(statsFor(u).burnDurationMultiplier,.5);assert.ok(statsFor(u).vision>BY_ID.scout.vision);
});
