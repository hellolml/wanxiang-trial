import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {MAPS,createMapWorld,terrainLineClear} from '../src/rts/maps.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {mapSummary} from '../src/rts/map-picker.js';
const output=path.resolve(process.argv[2]??'../work/maps-v032/navigation-report.json');
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),percentile=(a,p)=>[...a].sort((a,b)=>a-b)[Math.min(a.length-1,Math.ceil(a.length*p)-1)];
const report={scope:'Node authoritative map generation and pathfinding only; not device FPS or Android performance',passed:false,maps:[],maxCells:43008,budgets:{maxTerrainCells:43008,spawns:32,routeCacheEntries:512,navigationMaxVisits:90000},observedAt:new Date().toISOString()};
for(const map of MAPS.filter(m=>m.generation===2)){
 const starts=[];for(let i=0;i<3;i++){const t=performance.now();createMapWorld(map.id,32);starts.push(performance.now()-t);}
 const sim=new BaseBattle({mapId:map.id,playerCount:32,ai:false}),w=sim.world,tank=sim.units.find(u=>u.kind==='tank'&&u.team===0),cold=[],cached=[];let totalPoints=0;
 for(let team=1;team<32;team++){
  const target=sim.spawnLocations[team],at=performance.now(),route=sim.navigationRoute(tank,target,sim.navigationObstacles());cold.push(performance.now()-at);assert.ok(route.length&&dist(route.at(-1),target)<8,`${map.id}: ${team} unreachable`);totalPoints+=route.length;
  for(let i=1;i<route.length;i++)assert.ok(terrainLineClear(w,route[i-1],route[i],'ground',sim.navigationClearance(tank.kind)));
  const t=performance.now(),again=sim.navigationRoute(tank,target,sim.navigationObstacles());cached.push(performance.now()-t);assert.deepEqual(again,route);
 }
 const preview=mapSummary(map.id,32);assert.ok(w.terrain.length<=report.maxCells);
 report.maps.push({id:map.id,name:map.name,width:w.maxX-w.minX,depth:w.maxZ-w.minZ,cells:w.terrain.length,spawnCount:w.spawnLocations.length,oilCount:w.oil.length,terrainTypes:[...new Set(w.terrain)].sort(),generationMs:{median:percentile(starts,.5),max:Math.max(...starts)},groundRoutes:{count:31,legal:true,totalPoints,p50Ms:percentile(cold,.5),p95Ms:percentile(cold,.95),maxMs:Math.max(...cold),cachedP95Ms:percentile(cached,.95)},previewBytes:Buffer.byteLength(preview.preview)});
}
report.passed=true;report.limits=['First long A* requests can take tens or hundreds of milliseconds; repeated same-goal paths use the existing cache. No navigation algorithm change in this map update.','World and China silhouettes are original simplified gameplay shapes with engineered sea crossings, not geographic or administrative boundary datasets.','Recommended player counts describe map pacing; all maps support 2–32 seats and deterministic scaling.'];
fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,path:output,maps:report.maps.map(m=>({id:m.id,cells:m.cells,generationMs:+m.generationMs.max.toFixed(2),routeP95Ms:+m.groundRoutes.p95Ms.toFixed(2),cacheP95Ms:+m.groundRoutes.cachedP95Ms.toFixed(3)}))},null,2));
