import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {MAPS,createMapWorld,buildableGround,terrainPassable,terrainLineClear,terrainAt,shorePoint} from '../src/rts/maps.js';
import {EXPANDED_MAPS,expandedTerrain,WORLD_LAND_SHAPES,CHINA_LAND_SHAPES} from '../src/rts/expanded-map-layouts.js';
import {mapSummary,mapPreviewSVG} from '../src/rts/map-picker.js';
import {minimapTerrain} from '../src/rts/minimap-terrain.js';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {runStrategicAI} from '../src/rts/strategic-ai.js';
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const index=(w,p)=>Math.floor((p.z-w.minZ)/4)*w.cols+Math.floor((p.x-w.minX)/4);
function component(w,p,mobility='ground'){
 const seen=new Uint8Array(w.terrain.length),stack=[index(w,p)];
 while(stack.length){const i=stack.pop();if(i<0||i>=seen.length||seen[i])continue;const at={x:w.minX+(i%w.cols+.5)*4,z:w.minZ+(Math.floor(i/w.cols)+.5)*4};if(!terrainPassable(w,at,mobility,1))continue;seen[i]=1;if(i%w.cols)stack.push(i-1);if(i%w.cols<w.cols-1)stack.push(i+1);stack.push(i-w.cols,i+w.cols);}
 return seen;
}
const legacyHashes={
 'jade-plains':['ee4d2b6e4932eee8234ef2a730b7ce934a9a04331774e9f8c878718e7444eef1','633e65131200f29699aa97328eda5891516d333514065696c7edda50bf3e6467'],
 'red-canyon':['639ec1f6446072c2d4df8bb7a8892260ba01e8e4c9daa227073031422187cf22','8655953d12d6da6a3ebc519f4983d6eee631c34c2899219e6f3230df3dc2a180'],
 'frost-frontier':['01df5396f7f9360c7642da2f2b5af05f13caac5d6cf7ccd58a49f9dc9f28734c','2d086aa81a4ef61af06365213efa0aa140465c05b03c98e67dd065e5bf20e261'],
 'river-crossing':['21f342fae482102230038c3cad9305d1cc1212036ad046cdba56819880d7fb68','0fe796fd2481db89b079548fd22c88ea01b6441411439c35eb11018b833ee226'],
 'azure-islands':['62317a364792d913b28e6dd047dfec28f14704d18f3cdc6fb0b40958af0e50d3','7c368419026081089cf23b970e6e3af163ec3cbea2187ae37cf0e2d63d5e70b2'],
 'ember-basin':['ec123e29918dfa71070adc4f96a53fb9102923b563a49e2a981b020dcaad22ca','354dd9929f89f01220c59699af5fe9484cff87c938719d81c03fb7faee8dfa16']
};
test('original six worlds remain byte-identical for duel and 32-seat saves and campaigns',()=>{
 assert.ok(Object.keys(legacyHashes).every(id=>MAPS.some(map=>map.id===id)));assert.equal(EXPANDED_MAPS.length,8);
 for(const [id,hashes] of Object.entries(legacyHashes))for(const [i,n]of [2,32].entries())assert.equal(digest(createMapWorld(id,n)),hashes[i],`${id}/${n} changed old geography`);
});
test('eight new terrains have distinct physical barriers and authored geography without boundary datasets',()=>{
 const shapes=new Set();for(const map of EXPANDED_MAPS){const cells=[];for(let z=-.95;z<=.95;z+=.025)for(let x=-.95;x<=.95;x+=.025)cells.push(expandedTerrain(map.id,x,z));shapes.add(digest(cells));assert.ok(cells.filter(v=>v!==0).length>cells.length*.10,map.id);assert.equal(map.generation,2);assert.ok(map.recommendedPlayers.length===2);}
 assert.equal(shapes.size,8);assert.ok(WORLD_LAND_SHAPES.length>=7);assert.ok(CHINA_LAND_SHAPES.length>=3);
 const world=createMapWorld('world-frontiers',32),china=createMapWorld('china-horizons',32);assert.equal(world.maxX-world.minX,1024);assert.equal(china.maxZ-china.minZ,768);
 for(const map of EXPANDED_MAPS.filter(m=>m.geography))assert.ok(map.geographyNotice.includes('游戏')||map.geographyNotice.includes('战术'));
 // Recognizable ocean/land landmarks refer only to the original game shapes.
 assert.equal(expandedTerrain('world-frontiers',-.67,-.48),0);assert.equal(expandedTerrain('world-frontiers',.72,.58),0);assert.equal(expandedTerrain('world-frontiers',-.38,-.10),1);
 assert.equal(expandedTerrain('china-horizons',.59,.57),0);assert.equal(expandedTerrain('china-horizons',.22,.80),0);assert.equal(expandedTerrain('china-horizons',.87,.50),1);
});
test('every 2–32-player expansion has level valid starts, equal home resources and connected routes',()=>{
 for(const map of EXPANDED_MAPS)for(let n=2;n<=32;n++){
  const w=createMapWorld(map.id,n);assert.equal(w.spawnLocations.length,n);assert.ok(w.terrain.length<=43008);const reachable=component(w,w.spawnLocations[0]);
  for(const [team,home]of w.spawnLocations.entries()){
   assert.ok(buildableGround(w,home,ENTITIES.hq.radius+.4),`${map.id}/${n} headquarters`);assert.ok(buildableGround(w,{x:home.x-7,z:home.z},ENTITIES.factory.radius+.4));
   assert.equal(distance(home,w.oil[team]),12);assert.equal(distance(home,w.oil[n+team]),Math.hypot(14,12));assert.equal(w.nodes[team].amount,2400);
   for(const p of [home,w.oil[team],w.oil[n+team]])assert.ok(reachable[index(w,p)],`${map.id}/${n} disconnected starting resource`);
   for(let j=0;j<team;j++)assert.ok(distance(home,w.spawnLocations[j])>=56,`${map.id}/${n} overlapping pads`);
  }
  for(const oil of w.oil)assert.ok(buildableGround(w,oil,ENTITIES.extractor.radius+.4),`${map.id}/${n} unbuildable oil`);
 }
});
test('real large-map deployments, ground orders and save restoration retain legal coordinates',()=>{
 for(const map of EXPANDED_MAPS){
  for(const n of [2,32]){
   const sim=new BaseBattle({mapId:map.id,playerCount:n,ai:false});for(const unit of sim.units)assert.ok(sim.isAccessible(unit.kind,unit),`${map.id}/${n}/${unit.kind}`);
   const tank=sim.units.find(u=>u.team===0&&u.kind==='tank'),goal=sim.spawnLocations[1],path=sim.navigationRoute(tank,goal,sim.navigationObstacles());assert.ok(path.length>0,`${map.id}/${n} no route`);assert.ok(distance(path.at(-1),goal)<8);
   for(let i=1;i<path.length;i++)assert.ok(terrainLineClear(sim.world,path[i-1],path[i],'ground',sim.navigationClearance(tank.kind)),`${map.id}/${n} illegal corner`);
   assert.equal(executeCommand(sim,{type:'attackMove',payload:{ids:[tank.id],point:goal}},0).ok,true);
   const restored=deserializeBattle(serializeBattle(sim));assert.deepEqual(restored.world,sim.world);assert.deepEqual(restored.units.find(u=>u.id===tank.id).orderQueue,tank.orderQueue);
   const start={...tank};for(let i=0;i<80;i++)restored.tick(.1);const moved=restored.units.find(u=>u.id===tank.id);assert.ok(distance(start,moved)>5,`${map.id} resumed order did not move`);assert.ok(restored.isAccessible(moved.kind,moved));
  }
 }
});
test('coastal expansions expose legal shores and continuous water routes under game bridges',()=>{
 for(const map of EXPANDED_MAPS.filter(m=>m.naval)){
  const w=createMapWorld(map.id,32),ground=component(w,w.spawnLocations[0]);
  let p=null,water=null,largest=0;const checked=new Uint8Array(w.terrain.length);
  for(let i=0;i<w.terrain.length;i++)if(w.terrain[i]===3&&!checked[i]){const at={x:w.minX+(i%w.cols+.5)*4,z:w.minZ+(Math.floor(i/w.cols)+.5)*4},part=component(w,at,'naval');let size=0;for(let j=0;j<part.length;j++)if(part[j]){checked[j]=1;size++;}if(size>largest){largest=size;water=part;p=at;}}
  assert.ok(largest>300,`${map.id} no substantial bridge-connected waterway`);let shore=null;
  for(let row=2;row<w.rows-2&&!shore;row++)for(let col=2;col<w.cols-2&&!shore;col++){const p={x:w.minX+(col+.5)*4,z:w.minZ+(row+.5)*4};if(!ground[row*w.cols+col]||!buildableGround(w,p,3.5))continue;const sea=shorePoint(w,p,12);if(sea&&water[index(w,sea)])shore=p;}
  assert.ok(shore,`${map.id} has no reachable shipyard shore for its bridge waterway`);assert.ok(terrainPassable(w,p,'naval',.65));assert.ok(terrainPassable(w,p,'ground',.65));
 }
});
test('map cards use the actual selected player topology, recommended counts and stable preview cache',()=>{
 for(const map of EXPANDED_MAPS){const summary=mapSummary(map.id,32);assert.equal(summary,mapSummary(map.id,32));assert.deepEqual(summary.world.terrain,createMapWorld(map.id,32).terrain);assert.equal((summary.preview.match(/data-spawn=/g)||[]).length,32);assert.ok(summary.recommendation.includes(map.recommendedPlayers[1]));assert.ok(summary.caption.includes(String(summary.size.width)));assert.ok(summary.preview.includes('真实地形'));}
 const w=createMapWorld('world-frontiers',32),m=minimapTerrain(w);assert.equal(m.width,160);assert.equal(m.height,100);assert.equal(m.cells.length,16000);assert.equal(minimapTerrain(w),m);assert.ok(mapPreviewSVG(w).length<200000);
});
test('new naval map metadata lets strategic AI propose a shipyard after its paid development prerequisites',()=>{
 const sim=new BaseBattle({mapId:'twin-straits',ai:false}),team=1,home=sim.spawnLocations[team];sim.time=210;
 for(const kind of ['factory','aa_tower','turret','airfield','repair_bay','lab','mechworks','shipyard'])for(const u of sim.units.filter(u=>u.team===team&&u.kind===kind))u.hp=0;
 const own=sim.units.filter(u=>u.team===team);const hq=own.find(u=>u.kind==='hq');hq.level=2;
 for(const [i,kind] of ['extractor','factory','aa_tower','turret','airfield','repair_bay','lab','mechworks'].entries()){const u=sim.spawn(kind,team,{x:home.x+(i%4)*6,z:home.z+30+Math.floor(i/4)*8});u.level=2;}
 for(let i=0;i<7;i++)sim.spawn('tank',team,{x:home.x+i,z:home.z+3});
 // Isolate only the decision gate; placement still supplies an actual shore,
 // and no wallet or unit is fabricated by the AI under test.
 let proposed=0;const original=sim.placement.bind(sim);sim.placement=(kind,p,t)=>{if(kind==='shipyard')proposed++;return original(kind,p,t);};
 const coastal=sim.units.find(u=>u.team===team&&u.kind==='repair_bay');let at=null;
 for(let z=sim.world.minZ+8;z<sim.world.maxZ-8&&!at;z+=4)for(let x=sim.world.minX+8;x<sim.world.maxX-8&&!at;x+=4)if(buildableGround(sim.world,{x,z},4)&&shorePoint(sim.world,{x,z},12))at={x,z};
 Object.assign(coastal,at);const before=sim.wallet[team];runStrategicAI(sim,team);assert.ok(proposed>0,'AI ignored a naval map outside the old two-map whitelist');assert.ok(sim.wallet[team]<=before);
});
