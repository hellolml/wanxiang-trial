import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld,terrainAt,terrainPassable,terrainLineClear,buildableGround,shorePoint} from '../src/rts/maps.js';
import {jadeWaterDistance} from '../src/rts/jade-valley.js';
import {VALLEY_ISLANDS,hasValleySea} from '../src/rts/valley-maritime.js';
import {terrainElevation} from '../src/rts/terrain-elevation.js';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {runStrategicAI} from '../src/rts/strategic-ai.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {WorkerViewEncoder,WorkerViewDecoder} from '../src/rts/worker-view.js';
import {riverProfileGLSL} from '../src/rts/river-shore.js';
import {createValleyWater} from '../src/rts/valley-water.js';

const distance=(first,second)=>Math.hypot(first.x-second.x,first.z-second.z);
const until=(sim,predicate,seconds=100)=>{for(let step=0;step<seconds*10&&!predicate()&&!sim.result;step++)sim.tick(.1);assert.ok(predicate(),`condition not reached at ${sim.time}`);};
const own=(sim,kind,team=0)=>sim.units.find(unit=>unit.team===team&&unit.kind===kind&&unit.hp>0);

test('the current revision retains the mainland battle while adding substantial real navigable sea and six islands',()=>{
 const world=createMapWorld('jade-valley',2);assert.equal(world.layoutRevision,18);assert.equal(world.naval,true);
 assert.equal(world.maxX-world.minX,768);assert.equal(world.maxZ-world.minZ,640);
 const waterArea=world.terrain.filter(tile=>tile===1||tile===3).length*16;assert.ok(waterArea>280000);assert.ok(waterArea>12032*20);
 for(const z of[-112,0,112])assert.ok(terrainLineClear(world,{x:-160,z},{x:160,z},'ground',1.5));
 assert.deepEqual(world.spawnLocations,[{x:-44,z:-98},{x:44,z:-98}]);
 for(const island of VALLEY_ISLANDS){assert.equal(terrainAt(world,island),'rock');assert.ok(terrainPassable(world,{x:island.x+island.rx*.65,z:island.z},'ground',.65));}
 for(let index=0;index<world.terrain.length;index++){const point={x:world.minX+(index%world.cols+.5)*4,z:world.minZ+(Math.floor(index/world.cols)+.5)*4};assert.equal(jadeWaterDistance(world,point)<0,[1,3].includes(world.terrain[index]),`${point.x},${point.z}`);}
});

test('every 2–32-seat deployment has flat accessible shipyard reservations without losing home resources',()=>{
 for(let count=2;count<=32;count++){
  const world=createMapWorld('jade-valley',count);assert.equal(world.harbors.length,count);
  for(const harbor of world.harbors){assert.ok(buildableGround(world,harbor,3));assert.ok(shorePoint(world,harbor,12));for(let index=0;index<8;index++){const angle=index*Math.PI/4,point={x:harbor.x+Math.cos(angle)*2.6,z:harbor.z+Math.sin(angle)*2.6};assert.ok(Math.abs(terrainElevation(world,point)-terrainElevation(world,harbor))<=.12);}}
  for(const point of[...world.spawnLocations,...world.oil])assert.ok(buildableGround(world,point,3));
 }
 for(const team of[0,1]){const sim=new BaseBattle({ai:false});assert.ok(sim.placement('shipyard',sim.world.harbors[team],team).ok);}
});

test('the outer sea joins both estuaries and bypasses the preserved southern ford with heavy fleet clearance',()=>{
 const world=createMapWorld('jade-valley',2),seen=new Uint8Array(world.terrain.length),start={x:-350,z:0},index=point=>Math.floor((point.z-world.minZ)/4)*world.cols+Math.floor((point.x-world.minX)/4),queue=[index(start)];seen[queue[0]]=1;
 for(let cursor=0;cursor<queue.length;cursor++){const at=queue[cursor],col=at%world.cols,row=Math.floor(at/world.cols);for(const [dc,dr]of[[1,0],[-1,0],[0,1],[0,-1]]){const nextCol=col+dc,nextRow=row+dr,next=nextRow*world.cols+nextCol;if(nextCol<0||nextCol>=world.cols||nextRow<0||nextRow>=world.rows||seen[next])continue;const point={x:world.minX+(nextCol+.5)*4,z:world.minZ+(nextRow+.5)*4};if(!terrainPassable(world,point,'naval',3))continue;seen[next]=1;queue.push(next);}}
 assert.ok(queue.length*16>240000);
 for(const point of[{x:350,z:0},{x:0,z:-300},{x:0,z:300},{x:0,z:96},{x:0,z:132},{x:-280,z:-80},{x:280,z:80}])assert.equal(seen[index(point)],1,JSON.stringify(point));
 assert.equal(terrainPassable(world,{x:0,z:112},'naval',.65),false);
});

test('all ten naval platforms find legal routes around a physical offshore island',()=>{
 const sim=new BaseBattle({ai:false}),goal={x:-314,z:78};
 for(const kind of['patrol','missile_ship','frigate','submarine','battleship','repair_ship','landing_craft','carrier','sonar_boat','amphibious_builder']){
  const unit=sim.spawn(kind,0,{x:-314,z:-78}),path=sim.navigationRoute(unit,goal,sim.navigationObstacles());assert.ok(path.length>0,kind);assert.ok(distance(path.at(-1),goal)<3,kind);
  for(let index=1;index<path.length;index++)assert.ok(terrainLineClear(sim.world,path[index-1],path[index],ENTITIES[kind].mobility,sim.navigationClearance(kind)),kind);
  if(kind==='carrier')for(let step=0;step<1600&&distance(unit,goal)>.3;step++){sim.time+=.1;sim.move(unit,goal,.1);assert.ok(sim.isAccessible(kind,unit));}
  if(kind==='carrier')assert.ok(distance(unit,goal)<.3);
 }
});

test('paid shore construction produces actual naval and air units without free funds or offshore ground spawns',()=>{
 const sim=new BaseBattle({ai:false,fogEnabled:false}),spent=sim.spent[0],built=sim.build('shipyard',sim.world.harbors[0],0);assert.ok(built.ok,built.reason);const shipyard=built.unit;
 until(sim,()=>sim.finished(shipyard));assert.ok(sim.enqueue(shipyard.id,'patrol',0).ok);until(sim,()=>own(sim,'patrol'));const patrol=own(sim,'patrol');assert.ok(sim.isAccessible('patrol',patrol));assert.equal(terrainAt(sim.world,patrol),'water');
 assert.ok(sim.enqueue(shipyard.id,'landing_craft',0).ok);until(sim,()=>own(sim,'landing_craft'));assert.ok(sim.isAccessible('landing_craft',own(sim,'landing_craft')));
 const home=sim.spawnLocations[0];let airfield=null;
 for(let row=-3;row<=3&&!airfield;row++)for(let col=-3;col<=3&&!airfield;col++){const point={x:home.x+col*7,z:home.z+row*7};if(sim.placement('airfield',point,0).ok)airfield=sim.build('airfield',point,0).unit;}
 assert.ok(airfield);until(sim,()=>sim.finished(airfield));assert.ok(sim.enqueue(airfield.id,'light_gunship',0).ok);until(sim,()=>own(sim,'light_gunship'));
 const aircraft=own(sim,'light_gunship');assert.ok(sim.order([aircraft.id],{x:-350,z:-80},0).ok);until(sim,()=>distance(aircraft,{x:-350,z:-80})<1);
 assert.equal(terrainAt(sim.world,aircraft),'water');assert.ok(sim.isAccessible(aircraft.kind,aircraft));
 assert.ok(sim.spent[0]-spent>=ENTITIES.shipyard.cost+ENTITIES.patrol.cost+ENTITIES.landing_craft.cost+ENTITIES.airfield.cost+ENTITIES.light_gunship.cost);assert.ok(Math.abs(sim.wallet[0]-(1800+sim.earned[0]-sim.spent[0]))<1e-5);
});

test('landing craft boards a mainland tank, sails around the coast and unloads on a real island beach',()=>{
 const sim=new BaseBattle({ai:false,fogEnabled:false});
 const beach=(minX,maxX,z)=>{for(let x=minX;x<maxX;x+=.5){const sea={x,z},land={x:x+4,z};if(sim.isAccessible('landing_craft',sea)&&sim.isAccessible('tank',land))return{sea,land};}throw new Error('no accessible beach');};
 const origin=beach(-262,-236,-80),island=beach(-186,-166,-268),craft=sim.spawn('landing_craft',0,origin.sea),tank=sim.spawn('tank',0,origin.land);
 assert.ok(executeCommand(sim,{type:'transportLoad',payload:{id:craft.id,ids:[tank.id]}},0).ok);assert.equal(tank.embarkedIn,craft.id);
 assert.ok(sim.order([craft.id],island.sea,0).ok);until(sim,()=>distance(craft,island.sea)<.6&&!craft.goal,160);
 assert.ok(executeCommand(sim,{type:'transportUnload',payload:{id:craft.id,point:island.land}},0).ok);assert.equal(tank.embarkedIn,undefined);assert.ok(sim.isAccessible('tank',tank));assert.ok(distance(tank,VALLEY_ISLANDS[0])<31);assert.ok(distance(tank,origin.land)>150);
});

test('sea combat, fleet anti-air and ship-to-shore fire all resolve over the new outer sea',()=>{
 const sim=new BaseBattle({ai:false,fogEnabled:false}),patrol=sim.spawn('patrol',0,{x:-350,z:-160}),target=sim.spawn('repair_ship',1,{x:-350,z:-150}),frigate=sim.spawn('frigate',0,{x:-350,z:-100}),air=sim.spawn('light_gunship',1,{x:-350,z:-90}),ship=sim.spawn('missile_ship',1,{x:-262,z:-80}),ground=sim.spawn('tank',0,{x:-246,z:-80}),before=[target.hp,air.hp,ground.hp],fired=new Set();
 assert.ok(sim.isAccessible('tank',ground));for(let step=0;step<150;step++){sim.tick(.1);for(const event of sim.events)if(event.type==='shot')fired.add(event.source);}
 for(const unit of[patrol,frigate,ship])assert.ok(fired.has(unit.id),unit.kind);for(const [index,unit]of[target,air,ground].entries())assert.ok(unit.hp<before[index],unit.kind);
});

test('both AI sides pay for a legal shipyard once their ordinary development prerequisites are ready',()=>{
 for(const team of[0,1]){
  const sim=new BaseBattle({ai:false}),home=sim.spawnLocations[team];sim.time=210;
  for(const unit of sim.units.filter(unit=>unit.team===team))if(['hq','factory','extractor'].includes(unit.kind))unit.level=2;
  sim.spawn('extractor',team,sim.oil[2+team]).level=2;
  for(const [index,kind]of['aa_tower','turret','airfield','repair_bay','lab','mechworks'].entries())sim.spawn(kind,team,{x:home.x+(index%3-1)*7,z:home.z-25-Math.floor(index/3)*8}).level=2;
  for(let index=0;index<7;index++)sim.spawn('tank',team,{x:home.x+index,z:home.z+3});
  const before=sim.wallet[team];for(let attempt=0;attempt<12&&!own(sim,'shipyard',team);attempt++){sim.time+=4;runStrategicAI(sim,team);}
  const shipyard=own(sim,'shipyard',team);assert.ok(shipyard,`team ${team}`);assert.ok(buildableGround(sim.world,shipyard,3));assert.ok(shorePoint(sim.world,shipyard,12));assert.ok(sim.wallet[team]<=before-ENTITIES.shipyard.cost);assert.ok(shipyard.buildRemaining>0);
 }
});

test('world, harbor metadata and commands survive save/worker roundtrips without growing legacy saves',()=>{
 const sim=new BaseBattle({ai:false}),saved=serializeBattle(sim),loaded=deserializeBattle(saved);assert.deepEqual(loaded.world,sim.world);
 const encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder(),worker=decoder.decode(structuredClone(encoder.encode(sim,0).state));assert.deepEqual(worker.world,sim.world);
 const old=structuredClone(saved),oldWorld=old.state.world;oldWorld.layoutRevision=16;oldWorld.minX=-256;oldWorld.maxX=256;oldWorld.minZ=-192;oldWorld.maxZ=192;oldWorld.cols=128;oldWorld.rows=96;oldWorld.terrain=Array.from({length:128*96},(_,index)=>sim.world.terrain[(Math.floor(index/128)+32)*192+index%128+32]);delete oldWorld.harbors;delete oldWorld.naval;
 const legacy=deserializeBattle(old);assert.equal(hasValleySea(legacy.world),false);assert.equal(legacy.world.maxX,256);assert.deepEqual(legacy.world.terrain,oldWorld.terrain);assert.equal(legacy.world.harbors,undefined);assert.ok(!riverProfileGLSL(legacy.world).includes('valleyMaritimeDistance'));
});

test('water and shore shader profiles share all actual sea and island boundaries while retaining legacy shaders',()=>{
 const world=createMapWorld('jade-valley',2),source=riverProfileGLSL(world);assert.ok(source.includes('valleyMaritimeDistance'));assert.ok(source.includes('(abs(z)-196.)/40.'));
 for(const island of VALLEY_ISLANDS)assert.ok(source.includes(`vec2(${island.x.toFixed(1)},${island.z.toFixed(1)})`));
 const material=createValleyWater(world),shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};material.onBeforeCompile(shader);assert.ok(shader.fragmentShader.includes(source));assert.equal(shader.uniforms.valleyBounds.value.z,768);assert.equal(shader.uniforms.valleyBounds.value.w,640);material.dispose();
});
test('maritime distance pruning is numerically identical to all-island evaluation across and beyond the map',async()=>{
 const {maritimeWaterDistance,VALLEY_ISLANDS}=await import('../src/rts/valley-maritime.js');
 const reference=(point,riverDistance)=>{const x=Math.abs(point.x)-224,z=Math.abs(point.z)-180,mainland=Math.hypot(Math.max(x,0),Math.max(z,0))+Math.min(Math.max(x,z),0)-28;let distance=Math.min(riverDistance,-mainland+4*Math.sin(Math.abs(point.z)*.045)+3*Math.cos(Math.abs(point.x)*.037));for(const island of VALLEY_ISLANDS){const normalized=Math.hypot((point.x-island.x)/island.rx,(point.z-island.z)/island.rz);distance=Math.max(distance,(1-normalized)*Math.min(island.rx,island.rz));}return distance;};
 for(let index=0;index<20000;index++){const point={x:Math.sin(index*1.739)*600,z:Math.cos(index*2.71)*500},riverDistance=Math.sin(index*.173)*300;assert.equal(maritimeWaterDistance(point,riverDistance),reference(point,riverDistance));}
});
