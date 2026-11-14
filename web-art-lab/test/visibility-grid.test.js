import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {statsFor} from '../src/rts/definitions.js';
import {jammerStrength,rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';

// Original per-tick circle/row union, deliberately independent of the geometry
// cache. Also compare serialized key order so saved fog remains deterministic.
function referenceGrid(sim,explored){
 const rows={},cells=Object.fromEntries([...new Set(sim.units.map(u=>u.team))].map(team=>[team,{}]));
 function reveal(team,p,r){rows[team]??={};for(let z=Math.floor((p.z-r)/4);z<=Math.floor((p.z+r)/4);z++){const dz=z*4+2-p.z,rr=r*r-dz*dz;if(rr<0)continue;const dx=Math.sqrt(rr),lo=Math.ceil((p.x-dx-2)/4),hi=Math.floor((p.x+dx-2)/4);if(lo<=hi){rows[team][z]??=[];rows[team][z].push([lo,hi]);}}}
 for(const u of sim.units){if(u.hp<=0||u.embarkedIn||u.buildRemaining>0)continue;const d=statsFor(u),jam=1-jammerStrength(sim,u.team,u),disabled=u.empUntil>sim.time,sensorOnly=!(d.damage>0)&&(d.radarRange??d.detection??0)>0,vision=(d.vision??Math.max(12,(d.range??0)+2))*(disabled?.55:sensorOnly?jam:1),radar=disabled?0:(d.radarRange??d.detection??0)*jam;reveal(u.team,u,Math.max(vision,radar));}
 for(const scan of sim.scans??[])if(scan.until>sim.time)reveal(scan.team,scan,scan.radius);
 for(const [team,teamRows]of Object.entries(rows)){explored[team]??={};cells[team]??={};for(const [z,spans]of Object.entries(teamRows)){spans.sort((a,b)=>a[0]-b[0]);let edge=-Infinity;for(const [lo,hi]of spans){for(let x=Math.max(lo,edge+1);x<=hi;x++){const key=`${x},${z}`;cells[team][key]=true;explored[team][key]=true;}edge=Math.max(edge,hi);}}}
 return cells;
}

test('cached fog exactly matches every-tick rasterization across movement, sensor changes and disappearing sources',()=>{
 const sim=new BaseBattle({playerCount:4,ai:false,opening:'standard'}),units=[];
 for(let team=0;team<4;team++)for(const [i,kind]of ['radar','jammer','scout','sonar_boat','tank'].entries())units.push(sim.spawn(kind,team,{x:team*11-17+i*.37,z:i*3-7}));
 let expectedExplored={};
 for(let tick=0;tick<85;tick++){
  sim.time=tick*.05;
  if(tick>=4&&tick<40)for(const [i,u]of units.entries()){u.x+=((i%3)-1)*.071;u.z+=((i%5)-2)*.043;}
  if(tick===10)units[0].empUntil=.9;
  if(tick===15)units[1].empUntil=1.4;
  if(tick===20)units[2].embarkedIn=10000;
  if(tick===25)units[3].buildRemaining=1;
  if(tick===30)units[4].hp=0;
  if(tick===32)sim.scans=[{team:0,x:-33.9,z:7.7,radius:27,until:2.1},{team:3,x:31,z:-9,radius:14,until:2.9}];
  if(tick===35)units[5].level=3;
  if(tick===45){units[2].embarkedIn=null;units[3].buildRemaining=0;}
  if(tick===50){sim.explored={};expectedExplored={};}
  if(tick===55)sim.units=sim.units.filter(u=>u.team!==2);
  if(tick===60)units[0].team=1;
  if(tick===65)sim.units.reverse();
  rebuildSpatial(sim);updateVisibility(sim);const expectedCells=referenceGrid(sim,expectedExplored);
  assert.equal(JSON.stringify(sim.visibilityCells),JSON.stringify(expectedCells),`visible cells on tick ${tick}`);
  assert.equal(JSON.stringify(sim.explored),JSON.stringify(expectedExplored),`explored cells on tick ${tick}`);
 }
});

test('unchanged team coverage reuses immutable cells and removing its last observer clears current vision',()=>{
 const sim=new BaseBattle({ai:false,opening:'standard'});updateVisibility(sim);const cells=sim.visibilityCells[0];updateVisibility(sim);assert.equal(sim.visibilityCells[0],cells);
 const frozen=JSON.stringify(cells);for(const u of sim.units)if(u.team===0)u.x+=20;rebuildSpatial(sim);updateVisibility(sim);assert.notEqual(sim.visibilityCells[0],cells);assert.equal(JSON.stringify(cells),frozen,'a published cell map must not mutate after replacement');
 for(const u of sim.units)if(u.team===0)u.hp=0;rebuildSpatial(sim);updateVisibility(sim);assert.deepEqual(sim.visibilityCells[0],{});assert.ok(Object.keys(sim.explored[0]).length>0);
});

test('row union retains separated gaps and exactly merges nested, touching and bridging scan intervals',()=>{
 const sim=new BaseBattle({ai:false,opening:'standard'});for(const u of sim.units)u.hp=0;let seed=43121;const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),explored={};
 for(let tick=0;tick<60;tick++){
  sim.time=tick*.05;sim.scans=Array.from({length:40},(_,i)=>({team:i%2,x:random()*220-110,z:random()*36-18,radius:random()*19,until:10}));
  sim.scans.push(...[[-18,8],[-6,4],[6,4],[18,8],[0,24]].map(([x,radius])=>({team:0,x,z:2,radius,until:10})));
  rebuildSpatial(sim);updateVisibility(sim);assert.equal(JSON.stringify(sim.visibilityCells),JSON.stringify(referenceGrid(sim,explored)),`scan union ${tick}`);assert.equal(JSON.stringify(sim.explored),JSON.stringify(explored));
 }
});
