import test from 'node:test';import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';import {ENTITIES} from '../src/rts/definitions.js';
import {startingCompound,hasValleyCompound,hasCompactValleyCompound} from '../src/rts/valley-base-layout.js';
import {buildableGround} from '../src/rts/maps.js';import {terrainSurfaceElevation} from '../src/rts/terrain-elevation.js';
import {basePavingRects,basePavingOutline,baseSurfaceClearance} from '../src/rts/base-paving.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {battleModelScale} from '../src/units/model-scale.js';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
test('every 2–32-seat start has buildable level foundations, free troops and reachable expansion oil',()=>{
 for(let n=2;n<=32;n++){
  const sim=new BaseBattle({mapId:'jade-valley',playerCount:n,ai:false});
  for(const u of sim.units){const d=ENTITIES[u.kind];assert.ok(sim.isAccessible(u.kind,u),`${n}/${u.team}/${u.kind}`);
   if(d.structure){assert.ok(buildableGround(sim.world,u,d.radius+.4));for(let i=0;i<8;i++)assert.equal(terrainSurfaceElevation(sim.world,{x:u.x+Math.cos(i*Math.PI/4)*d.radius,z:u.z+Math.sin(i*Math.PI/4)*d.radius}),0);}
   else for(const v of sim.units.filter(v=>v.team===u.team&&ENTITIES[v.kind].structure))assert.ok(distance(u,v)>d.radius+ENTITIES[v.kind].radius,`${n}: troop overlaps structure`);
  }
  for(let team=0;team<n;team++)assert.equal(sim.placement('extractor',sim.oil[n+team],team).ok,true);
 }
});
test('revised factory, oil and headquarters pads form a connected compound with grass gaps and exterior curbs',()=>{
 const sim=new BaseBattle({mapId:'jade-valley',ai:false});for(const b of sim.spawnLocations){const layout=startingCompound(sim.world,b),pads=basePavingRects(sim.world,b);
  for(const p of [layout.hq,layout.factory,layout.oil])assert.ok(pads.some(r=>p.x>r.minX&&p.x<r.maxX&&p.z>r.minZ&&p.z<r.maxZ));
  assert.ok(layout.factory.x>b.x&&layout.factory.z>b.z+8);assert.ok(layout.oil.x<b.x&&layout.oil.z>b.z+12);
  const seen=new Set([0]);for(let pass=0;pass<pads.length;pass++)for(let i=0;i<pads.length;i++)if(!seen.has(i)&&[...seen].some(j=>pads[i].minX<=pads[j].maxX&&pads[i].maxX>=pads[j].minX&&pads[i].minZ<=pads[j].maxZ&&pads[i].maxZ>=pads[j].minZ))seen.add(i);
  assert.equal(seen.size,pads.length);assert.ok(baseSurfaceClearance(sim.world)({x:b.x-5,z:b.z+8})>1,'grass remains between the headquarters and oil courtyard');
  for(const {a,b:end} of basePavingOutline(sim.world,b)){const p={x:(a.x+end.x)/2,z:(a.z+end.z)/2};assert.ok(pads.every(r=>!(p.x>r.minX+r.cut&&p.x<r.maxX-r.cut&&p.z>r.minZ+r.cut&&p.z<r.maxZ-r.cut)));}
 }
});
test('compact compounds reduce facility spread while revision 13–15 and crowded saved layouts retain their coordinates',()=>{
 for(const count of [2,4,8,9,16,32]){
  const sim=new BaseBattle({mapId:'jade-valley',playerCount:count,ai:false}),b=sim.spawnLocations[0];
  assert.equal(sim.world.layoutRevision,18);assert.equal(hasCompactValleyCompound(sim.world),count<=8);
  const now=startingCompound(sim.world,b);
  if(count<=8){
   assert.deepEqual(now.factory,{x:b.x+8,z:b.z+9});assert.deepEqual(now.oil,{x:b.x-8,z:b.z+15});
   for(const revision of [13,14,15]){
    const savedWorld={...sim.world,layoutRevision:revision},old=startingCompound(savedWorld,b);
    assert.deepEqual(old.factory,{x:b.x+10,z:b.z+11});assert.deepEqual(old.oil,{x:b.x-11,z:b.z+18});
    assert.deepEqual(old.expansionOil,{x:b.x+16,z:b.z+18});
    assert.ok(distance(now.factory,now.oil)<distance(old.factory,old.oil)*.82);
   }
  }else{
   assert.deepEqual(now.factory,{x:b.x-7,z:b.z});assert.deepEqual(now.oil,{x:b.x,z:b.z+12});
  }
 }
});
test('new-base construction really finishes and produces income; save/load does not relocate earlier facilities',()=>{
 for(const seats of [2,8]){
  const sim=new BaseBattle({mapId:'jade-valley',playerCount:seats,ai:false});const result=sim.build('extractor',sim.oil[seats]);assert.equal(result.ok,true,result.reason);
  for(let i=0;i<800&&result.unit.buildRemaining;i++)sim.tick(.1);assert.equal(result.unit.buildRemaining,0);assert.equal(sim.income(0),18);
  const saved=serializeBattle(sim);saved.state.world.layoutRevision=12;const loaded=deserializeBattle(saved);assert.deepEqual(loaded.units.map(u=>[u.id,u.x,u.z]),sim.units.map(u=>[u.id,u.x,u.z]));assert.equal(hasValleyCompound(loaded.world),false);
  const b=loaded.spawnLocations[0],old=startingCompound(loaded.world,b);assert.deepEqual(old.factory,{x:b.x-7,z:b.z});
 }
});

test('each compact seat can produce a paid tank and drive from its loading lane onto a crossing approach',()=>{
 for(let count=2;count<=8;count++){
  const sim=new BaseBattle({mapId:'jade-valley',playerCount:count,ai:false,fogEnabled:false}),firstId=sim.nextId;
  for(const factory of sim.units.filter(u=>u.kind==='factory'))assert.equal(sim.enqueue(factory.id,'tank',factory.team).ok,true);
  for(let step=0;step<80;step++)sim.tick(.1);
  const recruits=sim.units.filter(u=>u.id>=firstId&&u.kind==='tank');assert.equal(recruits.length,count);
  for(const u of recruits){
   const home=sim.spawnLocations[u.team],crossing=[-112,0,112].sort((a,b)=>Math.abs(a-home.z)-Math.abs(b-home.z))[0],goal={x:Math.sign(home.x)*28,z:crossing};
   assert.ok(sim.isAccessible('tank',u));
   for(let step=0;step<800&&distance(u,goal)>.35;step++){
    sim.time+=.1;sim.move(u,goal,.1);assert.ok(sim.isAccessible('tank',u));
    for(const building of sim.units.filter(v=>ENTITIES[v.kind].structure&&v.hp>0))assert.ok(distance(u,building)>=ENTITIES[building.kind].radius+.55,`${count}/${u.team}: recruit clips a building`);
   }
   assert.ok(distance(u,goal)<.35,`${count}/${u.team}: factory loading lane cannot reach the bridge approach`);
  }
 }
});


test('actual new opening models clear reference HUD, minimap and production panel on desktop and phone landscape',async()=>{
 const T=await import('three'),{frameRTSHome}=await import('../src/rts/camera-framing.js'),{makeBuildingModel}=await import('../src/rts/building-models.js'),{makeUnitModel}=await import('../src/units/models.js');
 const models=new Map(),overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
 try{for(const n of [2,4,8])for(const [width,height,dock,mapWidth,mapHeight,edge]of [[896,414,190,148,104,7],[1280,720,256,192,138,14],[1672,941,334,250,180,14]]){
  const sim=new BaseBattle({mapId:'jade-valley',playerCount:n,ai:false});
  for(const team of [0,n-1]){const camera=new T.PerspectiveCamera(34,width/height,.1,600),controls={target:new T.Vector3(),update(){camera.lookAt(this.target);camera.updateMatrixWorld();}};frameRTSHome(camera,controls,sim.world,sim.spawnLocations[team]);
   for(const u of sim.units.filter(u=>u.team===team)){
    const d=ENTITIES[u.kind];if(!models.has(u.kind))models.set(u.kind,d.structure?makeBuildingModel(u.kind):makeUnitModel(u.kind,{battle:true}));const model=models.get(u.kind);model.root.position.set(u.x,0,u.z);model.root.scale.setScalar(battleModelScale(u.kind,d.structure));model.root.rotation.y=d.structure?0:u.heading;
    const box=new T.Box3().setFromObject(model.root),points=[];for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){const p=new T.Vector3(x,y,z).project(camera);points.push({x:(p.x+1)*width/2,y:(1-p.y)*height/2});}
    const left=Math.min(...points.map(p=>p.x)),right=Math.max(...points.map(p=>p.x)),top=Math.min(...points.map(p=>p.y)),bottom=Math.max(...points.map(p=>p.y)),rect={x:left,y:top,w:right-left,h:bottom-top},label=`${n}/${team}/${width}/${u.kind}`;
    assert.ok(left>edge&&right<width-edge&&top>edge+34&&bottom<height-edge,label+' full model in view');
    assert.equal(overlap(rect,{x:edge,y:height-edge-34-mapHeight,w:mapWidth,h:mapHeight+34}),false,label+' clears minimap');
    assert.equal(overlap(rect,{x:width-edge-dock,y:height<560?49:62,w:dock,h:height-70}),false,label+' clears factory panel');
   }
  }
 }}finally{for(const model of models.values())model.dispose();}
});
