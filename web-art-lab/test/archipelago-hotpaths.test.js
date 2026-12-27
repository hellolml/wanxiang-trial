import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {handleTacticalTask,tickTactical} from '../src/rts/tactical-systems.js';
import {tickUnitOrders} from '../src/rts/orders.js';
import {rebuildSpatial,updateVisibility,visibilityAt,packedCoverage} from '../src/rts/visibility.js';
import {WorkerViewEncoder,WorkerViewDecoder} from '../src/rts/worker-view.js';
import {CoastFogRaster} from '../src/rts/coast-fog.js';
import {watchExploration,revealCell} from '../src/rts/exploration-log.js';
import {MinimapRaster,minimapTerrain,updateMinimapPixels} from '../src/rts/minimap-terrain.js';

const mapId='four-continents';
const fresh=(options={})=>new BaseBattle({mapId,ai:false,playerCount:4,allianceIds:[0,1,0,1],...options});

test('idle patrols skip whole-roster target lookups and equal range targets still prefer the lower ID',()=>{
 const s=fresh({fogEnabled:false}),tank=s.units.find(v=>v.team===0&&v.kind==='tank');
 s.units=[tank];rebuildSpatial(s);
 const setAttack=()=>{tank.orderQueue=[{type:'attackMove',point:{x:tank.x+20,z:tank.z}}];};
 setAttack();s.move=()=>false;s.attack=()=>{};
 s.units.find=()=>{throw new Error('unexpected roster scan for an absent target ID');};
 assert.equal(tickUnitOrders(s,tank,.05),true);
 delete s.units.find;
 const make=(team,offset)=>s.spawn('tank',team,{x:tank.x+offset,z:tank.z});
 const low=make(1,6),high=make(3,-6),friend=make(2,1);
 s.units=[tank,friend,high,low];rebuildSpatial(s);setAttack();tickUnitOrders(s,tank,.05);
 assert.equal(tank.targetId,low.id);
 low.hp=0;tickUnitOrders(s,tank,.05);
 assert.equal(tank.targetId,high.id);
});

test('equal-distance ore and wrecks retain the same tie-break while distant debris and sealed salvage stay untouched',()=>{
 const site={id:'deposit',amount:100,x:5,z:0},scrap={id:'a',amount:12,x:0,z:-5};
 const chosen=[],inspected=[];
 const sim={
  nodes:[site],wrecks:[{id:'0',x:1,z:0,amount:80,salvage:true},{id:'far',x:55,z:1,amount:20},scrap],
  isAccessible:(kind,p)=>{inspected.push(p.id);return true;},
  move:(u,p)=>chosen.push(p.id),time:12
 };
 const miner={kind:'miner',x:0,z:0,hp:100,cargo:0};
 handleTacticalTask(sim,miner,.05);
 assert.deepEqual(inspected,['deposit','a']);
 assert.deepEqual(chosen,['a']);
});

test('transport lookups handle reordered rosters and a casualty clears orders just once',()=>{
 const s=fresh();
 const ship=s.spawn('landing_craft',0,{x:0,z:0}),tank=s.units.find(u=>u.kind==='tank'&&u.team===0);
 ship.cargoIds=[tank.id];tank.embarkedIn=ship.id;
 s.units.reverse();
 tickTactical(s,.05);
 assert.equal(tank.x,ship.x);assert.equal(tank.z,ship.z);
 ship.orderQueue=[{type:'move',point:{x:100,z:0}}];ship.hp=0;
 s.tick(.05);
 assert.equal(tank.hp,0);assert.deepEqual(ship.orderQueue,[]);
 assert.equal(s.events.filter(e=>e.type==='destroy'&&e.target===tank.id).length,1);
 const empty=ship.orderQueue;
 s.tick(.05);
 assert.equal(ship.orderQueue,empty);
 assert.equal(s.events.filter(e=>e.type==='destroy'&&e.target===tank.id).length,0);
});

test('typed visibility covers overlapping allies, map borders and seat changes without expanding a cell table',()=>{
 const s=fresh(),w=s.world,encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder();
 const width=(w.maxX-w.minX)/4,height=(w.maxZ-w.minZ)/4,terrain=minimapTerrain(w);
 const fog=()=>new CoastFogRaster(w,width,height,new Uint8Array(width*height*4));
 const mini=()=>({data:new Uint8ClampedArray(terrain.width*terrain.height*4)});
 const actual=fog(),reference=fog(),pixels=mini(),expected=mini();
 const near=s.spawn('scout',2,{x:w.minX+1,z:w.maxZ-1});
 const remote=s.spawn('scout',0,{x:w.maxX-1,z:w.minZ+1});
 let previous;
 s.scans=[{team:2,x:-3,z:-16,radius:45,until:240},{team:0,x:10,z:-22,radius:45,until:240}];
 for(const [n,team] of [0,0,2,1,3,0].entries()){
  near.z-=n*19;remote.x-=n*15;s.time+=.2;s.scans[0].x-=n*16;
  rebuildSpatial(s);updateVisibility(s);
  const packet=encoder.encode(s,team);
  assert.ok(packet.state.coverage instanceof Int16Array);
  assert.ok(packet.transfer.includes(packet.state.coverage.buffer));
  assert.deepEqual(packet.state.visibilityCells,{});
  const view=decoder.decode(structuredClone(packet.state,{transfer:packet.transfer}));
  const cover=packedCoverage(view,team);
  assert.ok(cover);assert.equal(packet.state.coverage.byteLength,0);
  const contacts=[near,remote,{x:-49,z:-33},...s.units.slice(0,18)];
  for(const p of contacts)assert.equal(visibilityAt(view,team,p),visibilityAt(s,team,p));
  for(const grid of [actual,reference]){grid.clearContacts();grid.markPoint(1+n*4,-40);}
  actual.update(cover.packed,view.explored[team]);
  reference.update(s.visibilityCells[team],view.explored[team]);
  assert.deepEqual(actual.pixels,reference.pixels);
  updateMinimapPixels(pixels,terrain,view,team);
  updateMinimapPixels(expected,terrain,s,team);
  assert.deepEqual(pixels.data,expected.data);
  assert.equal(packedCoverage(view,team),cover);
  assert.equal(JSON.stringify(view.visibilityCells[team]),JSON.stringify(s.visibilityCells[team]));
  assert.equal(packedCoverage(view,team),null);
  if(previous)assert.equal(JSON.stringify(previous.cells),previous.json);
  previous={cells:view.visibilityCells[team],json:JSON.stringify(s.visibilityCells[team])};
 }
 const spectator=encoder.encode(s,null);
 assert.equal(spectator.state.coverage,undefined);
 assert.deepEqual(spectator.state.visibilityCells,{});
});

test('a tracked minimap updates duplicate samples from discoveries and forgets them when the view changes',()=>{
 const terrain={cells:[-1,0,3,8].map(x=>({point:{x,z:-1},color:[100,100,100]}))};
 const pixels=new Uint8ClampedArray(16),raster=new MinimapRaster(terrain,pixels);
 let reads=0;
 const cells=new Proxy({'-1,-1':true},{get(t,k){reads++;return t[k];}});
 const log=watchExploration(cells);
 const red=()=>[pixels[0],pixels[4],pixels[8],pixels[12]];
 raster.update({},cells);
 assert.deepEqual(red(),[48,14,14,14]);
 revealCell(cells,0,-1,log);reads=0;
 raster.update({},cells);
 assert.deepEqual(red(),[48,48,48,14]);assert.equal(reads,0);
 raster.update({},cells,true);
 revealCell(cells,2,-1,log);
 raster.update({'-1,-1':true},cells);
 assert.deepEqual(red(),[100,48,48,48]);
 const freshCells={};watchExploration(freshCells);
 raster.update({},freshCells);assert.deepEqual(red(),[14,14,14,14]);
 const editable={};raster.update({},editable);
 editable['0,-1']=true;
 raster.update({},editable);assert.deepEqual(red(),[14,48,48,14]);
});

test('bad coverage is rejected, explicit replacement is respected and the next keyframe recovers',()=>{
 const s=fresh();rebuildSpatial(s);updateVisibility(s);
 const tx=new WorkerViewEncoder(),rx=new WorkerViewDecoder();
 for(const bad of [new Int16Array([3]),new Int16Array([1,1,0]),new Int16Array([1100,0,9])]){
  const p=tx.encode(s,0,{keyframe:true}).state;
  p.coverage=bad;assert.throws(()=>rx.decode(p),/视野帧/);
 }
 const view=rx.decode(tx.encode(s,0,{keyframe:true}).state);
 assert.ok(packedCoverage(view,0));
 view.visibilityCells[0]={'0,0':true};assert.equal(packedCoverage(view,0),null);
 assert.equal(visibilityAt(view,0,{x:1,z:1}),2);
});
