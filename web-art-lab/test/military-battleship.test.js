import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {statsFor} from '../src/rts/definitions.js';
test('heavy battleship retains stepped deck guns and independently articulated barrels matching each upgrade salvo',()=>{
 const costs=[];
 for(const level of[1,2,3]){
  const m=makeUnitModel('battleship',{level}),turrets=[],guns=[];
  assert.equal(m.root.userData.navalHull,'flared-heavy-with-superfiring-guns');
  assert.equal(m.muzzles.length,statsFor({kind:'battleship',level}).burst);
  m.root.traverse(o=>{if(o.name==='IndependentHeavyTurret')turrets.push(o);if(o.name==='HeavyGunRecoil')guns.push(o);});
  assert.equal(turrets.length,m.muzzles.length);assert.equal(guns.length,m.muzzles.length);
  for(const name of['FlaredHeavyHull','ArmouredCommandBridge','HeavyFireControlMast','VentilatedEngineHouse','ArmouredFunnel','Lifeboat','FactionIdentification'])assert.ok(m.root.getObjectByName(name),name);
  if(level>1)assert.ok(m.root.getObjectByName('OpticalRangefinder'));if(level===3)assert.ok(m.root.getObjectByName('HeavyPhasedArray'));
  const bounds=new T.Box3().setFromObject(m.root),size=bounds.getSize(new T.Vector3());assert.ok(bounds.min.y>=0);assert.ok(size.x<2.3&&size.z>6&&size.z<6.4&&size.y<3.3);
  const poses=m.muzzles.map(o=>o.getWorldPosition(new T.Vector3()));for(let i=1;i<poses.length;i++)assert.ok(poses[i].y>poses[i-1].y+.2,'superfiring barrel clears the preceding turret');
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<24000);costs.push(m.battleCost.triangles);
  m.root.rotation.y=.5;m.turret.rotation.y=.4;m.update(1,true,1);assert.equal(m.root.rotation.y,.5);for(const t of turrets)assert.equal(t.rotation.y,.4);for(const g of guns)assert.ok(Math.abs(g.position.z-.09)<1e-9);
  m.root.updateMatrixWorld(true);for(const socket of m.muzzles)assert.ok(socket.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));m.update(2,false,0);for(const g of guns)assert.equal(g.position.z,.24);m.dispose();
 }
 assert.ok(costs[1]>costs[0]&&costs[2]>costs[1]);
});

test('battle weapon slots bind distinct heavy turrets and aim each complete housing rather than rotating its barrel alone',async()=>{
 const {BattleView}=await import('../src/units/battle-view.js');
 for(const level of[1,2,3]){
  const m=makeUnitModel('battleship',{level}),d=statsFor({kind:'battleship',level});packBattleModel(m);
  const mounts=BattleView.prototype.weaponMounts(m,d);assert.equal(mounts.length,m.muzzles.length);assert.ok(mounts.every(Boolean));assert.equal(new Set(mounts.map(x=>x.yaw)).size,mounts.length);
  for(let i=0;i<mounts.length;i++){assert.equal(d.weaponSlots[i].muzzleSlot,i);assert.equal(mounts[i].yaw.name,'IndependentHeavyTurret');assert.equal(mounts[i].recoil.name,'HeavyGunRecoil');}
  m.battleMounts=mounts;const actor={model:m,slotRecoils:[1,0,.5]},unit={weaponState:mounts.map((_,i)=>({heading:.3+i*.2}))};
  BattleView.prototype.aimSlots(actor,unit,.1);for(let i=0;i<mounts.length;i++){assert.ok(Math.abs(mounts[i].yaw.rotation.y-(.2+i*.2))<1e-9);assert.ok(Math.abs(mounts[i].recoil.position.z-(.24-actor.slotRecoils[i]*.17))<1e-9);}
  m.dispose();
 }
});
