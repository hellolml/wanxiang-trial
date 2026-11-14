import {performance} from 'node:perf_hooks';
import {BaseBattle} from '../src/rts/base-battle.js';
import {snapshotForTeam} from '../src/rts/serialization.js';
import {UNIT_CAP} from '../src/rts/definitions.js';
const sim=new BaseBattle({playerCount:32,opening:'standard',ai:false});
for(const team of sim.teams){const home=sim.spawnLocations[team];for(let i=sim.population(team);i<UNIT_CAP;i++){const u=sim.spawn(['tank','scout','antiair','destroyer'][i%4],team,{x:home.x-15+(i%10)*3,z:-4+Math.floor(i/10)*4});u.hold=true;}}
const count=sim.units.filter(u=>u.hp>0&&!['hq'].includes(u.kind)).length;
for(let i=0;i<5;i++)sim.tick(.05);
const samples=[];for(let i=0;i<60;i++){const start=performance.now();sim.tick(.05);samples.push(performance.now()-start);}
const sorted=[...samples].sort((a,b)=>a-b),snapshotStart=performance.now(),snapshots=sim.teams.map(team=>JSON.stringify(snapshotForTeam(sim,team))),snapshotMs=performance.now()-snapshotStart;
console.log(JSON.stringify({players:32,armyPerPlayer:UNIT_CAP,armyTotal:count,structures:32,ticks:samples.length,simulationSeconds:samples.length*.05,meanTickMs:samples.reduce((a,b)=>a+b,0)/samples.length,p50TickMs:sorted[Math.floor(sorted.length*.5)],p95TickMs:sorted[Math.floor(sorted.length*.95)],maxTickMs:sorted.at(-1),all32SnapshotsMs:snapshotMs,snapshotBytes:snapshots.reduce((n,s)=>n+Buffer.byteLength(s),0),renderingMeasured:false,scenario:'32 coast armies at cap, stationary distributed units; simulation only, not a rendering FPS claim'},null,2));
