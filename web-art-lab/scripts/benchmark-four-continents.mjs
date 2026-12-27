// From web-art-lab, run: node scripts/benchmark-four-continents.mjs
// --ai runs reproducible 10-minute fogged matches. --march runs full crossings.
// --ports measures real opening builds and unopposed patrol travel to both reefs.
// --verify checks route clearance and measures each seat's first expansion.
// --ai --check-save verifies storage replay and the final result.
// Add --teams for alternating alliances, --straits for the optional hold clock.
// --wire compares JSON body sizes using the server's normal gzip responder.
// --players=16 selects one scale. --ai --players=2 --layout=encounter
// --seconds=3600 runs the longer match up to victory or the time limit.
// Times in first/seconds are simulated seconds, batch costs are milliseconds,
// and firstStep counts fixed 50 ms simulation steps from issuing an order.
import assert from 'node:assert/strict';
import {areEnemies} from '../src/rts/alliances.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {createJSONResponder} from '../server/json-response.js';
import {mapSummary} from '../src/rts/map-picker.js';
import {terrainLineClear} from '../src/rts/maps.js';
import {rebuildSpatial,updateVisibility,isVisibleTo} from '../src/rts/visibility.js';
import {WorkerViewEncoder,WorkerViewDecoder} from '../src/rts/worker-view.js';
import {clearRoute} from '../src/rts/navigation.js';
import {snapshotForTeam,serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {sameArchipelagoRegion} from '../src/rts/archipelago-navigation.js';
import {portPlans,selectPort} from '../src/rts/port-planner.js';
import {REEF_HARBORS} from '../src/rts/reef-harbors.js';
import {shores,islandBeaches} from '../src/rts/archipelago-shores.js';
import {ENTITIES,UNIT_CAP,statsFor} from '../src/rts/definitions.js';

const args=process.argv.slice(2),players=Number(args.find(a=>a.startsWith('--players='))?.split('=')[1]);
const seconds=Number(args.find(a=>a.startsWith('--seconds='))?.split('=')[1]??600);
const layout=args.find(a=>a.startsWith('--layout='))?.split('=')[1];
const checkSave=args.includes('--check-save'),teams=args.includes('--teams'),straits=args.includes('--straits');
assert.ok(Number.isInteger(seconds)&&seconds>0);
assert.ok(!checkSave||args.includes('--ai'),'--check-save requires --ai');
assert.ok(!args.some(a=>a.startsWith('--players='))||Number.isInteger(players)&&players>=2&&players<=16,'--players must be 2 to 16');
assert.ok(!layout||layout==='classic'||layout==='encounter');
assert.ok(layout!=='encounter'||!players||players<=4);
const mapId='four-continents',dt=.05,now=()=>performance.now(),round=n=>Number(n.toFixed(3));
const log=record=>console.log(JSON.stringify(record));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const pos=({x,z})=>({x,z});
function stats(samples){
 const a=[...samples].sort((x,y)=>x-y),at=p=>round(a[Math.ceil(a.length*p)-1]??0);
 let streak=0,worst=0;
 for(const t of samples){streak=t>50?streak+1:0;worst=Math.max(worst,streak);}
 return {n:a.length,p50:at(.5),p95:at(.95),p99:at(.99),max:at(1),over50:samples.filter(t=>t>50).length,longestOver50:worst};
}
function match(playerCount,options={}){
 const s=new BaseBattle({mapId,playerCount,ai:false,opening:'outpost',fogEnabled:true,...options});
 rebuildSpatial(s);updateVisibility(s);return s;
}

function preview(){
 for(const playerCount of [2,4,8,16,4]){
  const t=now(),info=mapSummary(mapId,playerCount),ms=round(now()-t);
  log({test:'preview',playerCount,ms,chars:info.preview.length,shapes:info.preview.match(/data-terrain=/g).length});
 }
 const s=match(16);
 for(const compact of [false,true]){
  const encode=[],decode=[];
  let bytes;
  for(let i=0;i<12;i++){
   const a=now(),text=JSON.stringify(snapshotForTeam(s,0,{compact})),b=now();
   const view=deserializeBattle(JSON.parse(text)),c=now();
   if(i){encode.push(b-a);decode.push(c-b);}
   bytes=Buffer.byteLength(text);assert.equal(view.playerCount,16);
  }
  log({test:'poll',compact,bytes,encode:stats(encode),decode:stats(decode)});
 }
}

async function wire(){
 const responder=createJSONResponder();
 try{
  for(const discoveries of [0,65000]){
   const s=match(16);
   for(let i=0;i<discoveries;i++)s.explored[0][(i%200-100)+','+(Math.floor(i/200)-175)]=true;
   const cold=snapshotForTeam(s,0,{compact:true,vision:{revision:1}});
   const confirmed=cold.state.visionRows.count;
   for(const variant of ['full','runs','rows','acknowledged']){
    const compact=variant!=='full',incremental=variant==='acknowledged';
    const body=variant==='rows'?cold:snapshotForTeam(s,0,{compact,vision:incremental?{revision:2,base:1,offset:confirmed}:null});
    const text=JSON.stringify(body),poll={roomId:'bench'},decode=[];
    for(let n=0;n<12;n++){
     if(incremental)deserializeBattle(cold,{poll});
     const start=now(),view=deserializeBattle(JSON.parse(text),{poll});
     if(n)decode.push(now()-start);
     if(!n){
      assert.deepEqual(view.explored[0],s.explored[0]);
      assert.deepEqual(view.visibilityCells[0],s.visibilityCells[0]);
     }
    }
    let compressed;
    await responder.send({headers:{'accept-encoding':'gzip'}},{
     getHeader(){},setHeader(){},
     writeHead(code,headers){assert.equal(code,200);assert.equal(headers['content-encoding'],'gzip');},
     end(buffer){compressed=buffer.byteLength;}
    },200,()=>body);
    log({test:'wire',discoveries,variant,compact,json:Buffer.byteLength(text),gzip:compressed,decode:stats(decode)});
   }
  }
 }finally{responder.close();}
}

function pressure(count,scenario){
 const s=match(count),moving=scenario==='march',mixed=scenario==='combined'||moving;
 const groups=[],ticks=[],enc=[],clones=[],dec=[],commands=[],wait=[],starts=new Map();
 const place=(kind,team,p)=>{
  assert.ok(s.isAccessible(kind,p),kind+' '+JSON.stringify(p));
  return s.spawn(kind,team,p);
 };
 for(const team of s.teams){
  const pair=Math.floor(team/2),side=team%2?1:-1,home=s.spawnLocations[moving?team:pair*2];
  const ground=[],sea=[],air=[];
  for(let j=0;j<(mixed?28:56);j++){
   const p=moving||scenario==='idle'
    ?{x:s.spawnLocations[team].x+(j%10-5)*3,z:s.spawnLocations[team].z-9-Math.floor(j/10)*3}
    :{x:home.x+side*(2+2*(j%4)),z:home.z-11-Math.floor(j/4)*2};
   ground.push(place(mixed?['tank','antiair','artillery','heavy_tank'][j%4]:'tank',team,p));
  }
  if(mixed){
   for(let j=0;j<12;j++)air.push(place(['light_gunship','interceptor','bomber'][j%3],team,
    {x:home.x+side*(3+3*(j%4)),z:home.z-15-Math.floor(j/4)*3}));
   for(let j=0;j<16;j++)sea.push(place(['frigate','missile_ship','patrol','submarine'][j%4],team,
    {x:side*((moving?28:3)+3*(j%4)),z:-1400+400*pair+3*Math.floor(j/4)}));
  }
  if(moving){
   const dest=s.spawnLocations[(team+2)%count],landGoal={x:dest.x,z:dest.z+50};
   groups.push([team,[...ground,...air],landGoal],[team,sea,{x:0,z:pair%2?1450:-1450}]);
  }
  assert.equal(s.population(team),UNIT_CAP);
 }
 rebuildSpatial(s);updateVisibility(s);
 const encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder();
 const first=encoder.encode(s,0,{keyframe:true});decoder.decode(structuredClone(first.state,{transfer:first.transfer}));
 if(scenario==='idle')for(let i=0;i<40;i++)s.tick(dt);
 for(const [team,group,goal] of groups){
  for(const u of group)starts.set(u,pos(u));
  const t=now(),result=s.order(group.map(u=>u.id),goal,team);commands.push(now()-t);
  assert.equal(result.count,group.length);
 }
 let shots=0,blocked=0,projectiles=0;
 for(let i=0;i<(scenario==='idle'?240:200);i++){
  const t=now();s.tick(dt);ticks.push(now()-t);
  for(const [u,start] of starts)if(dist(u,start)>.01){wait.push(i+1);starts.delete(u);}
  for(const e of s.events){if(e.type==='shot')shots++;if(e.type==='routeBlocked')blocked++;}
  projectiles=Math.max(projectiles,s.projectiles.length);
  if(i%2===0){
   const a=now(),p=encoder.encode(s,0),b=now(),copy=structuredClone(p.state,{transfer:p.transfer}),c=now();
   decoder.decode(copy);enc.push(b-a);clones.push(c-b);dec.push(now()-c);
  }
 }
 log({test:scenario,count,mobile:count*UNIT_CAP,shots,projectiles,tick:stats(ticks),encoder:stats(enc),clone:stats(clones),decoder:stats(dec),
  ...(moving?{command:stats(commands),unitsOrdered:groups.reduce((n,g)=>n+g[1].length,0),unmoved:starts.size,blocked,firstStep:stats(wait)}:{})});
}

function simulate(playerCount,deployment='classic',opening='outpost'){
 const s=match(playerCount,{deployment,opening,ai:true,aiTeams:Array.from({length:playerCount},(_,i)=>i),
  victoryMode:straits?'straits':'hq',allianceIds:teams?Array.from({length:playerCount},(_,i)=>i%2):undefined});
 const ticks=[],first={},events={},seen=new Set(),portTeams=new Set(),rigTeams=new Set(),landed=new Set();
 const capitals=s.units.filter(u=>u.kind==='hq');
 let branch=null,replayed=0,checks=0,peakStorage=0,longestControl=0;
 const mark=k=>{first[k]??=round(s.time);};
 for(let step=0;step<seconds/dt&&!s.result;step++){
  const t=now();s.tick(dt);ticks.push(now()-t);
  for(const e of s.events){
   events[e.type]=(events[e.type]??0)+1;mark(e.type);
   if(e.type==='unload')landed.add(s.units.find(u=>u.id===e.target)?.team);
  }
  if(s.straitVictory?.alliance!=null){mark('straitClock');longestControl=Math.max(longestControl,s.straitVictory.seconds);}
  if(checkSave){
   // The restored branch starts after step 12000 and is never timed.
   if(branch){
    branch.tick(dt);replayed++;
    if(replayed===600||s.result||step+1===seconds/dt){
     assert.deepEqual(serializeBattle(branch),serializeBattle(s));
     branch=null;
    }
   }
   if((step+1)%6000===0||s.result||step+1===seconds/dt){
    const saved=JSON.stringify(serializeBattle(s,{storage:true}));
    peakStorage=Math.max(peakStorage,Buffer.byteLength(saved));
    const copy=deserializeBattle(JSON.parse(saved));
    assert.deepEqual(copy.aiState,s.aiState);
    assert.equal(copy.result,s.result);assert.equal(copy.winnerTeam,s.winnerTeam);
    if(s.result){
     const time=copy.time;copy.tick(dt);
     assert.equal(copy.time,time);assert.equal(copy.result,s.result);
    }else if(step+1===12000)branch=copy;
    checks++;
   }
  }
  if(first.contact===undefined&&s.teams.some(team=>s.units.some(u=>areEnemies(s,team,u.team)&&isVisibleTo(s,team,u))))mark('contact');
  if(s.wave)mark('wave');
  if(first.hqDamage===undefined&&capitals.some(u=>u.hp<statsFor(u).hp))mark('hqDamage');
  if(step%5===0)for(const u of s.units){
   if(u.buildRemaining>0||seen.has(u.id))continue;
   seen.add(u.id);
   if(['patrol','landing_craft','amphibious_builder','frigate','shipyard','miner','recon_drone','bomber'].includes(u.kind))mark(u.kind);
   if(u.kind==='shipyard')portTeams.add(u.team);
   if(u.kind==='extractor'&&s.oil.some(p=>p.offshore&&p.x===u.x&&p.z===u.z)){mark('offshore');rigTeams.add(u.team);}
  }
 }
 log({test:'ai',playerCount,deployment,opening,seconds:round(s.time),result:s.result,winner:s.winnerTeam??null,
  ...(checkSave?{checkpoints:checks,replayedSteps:replayed,peakStorage}:{}),
  ...(straits?{longestControl:round(longestControl),straitVictory:s.straitVictory}:{}),
  ...(teams?{alliances:s.allianceIds}:{}),
  hqHealth:capitals.map(u=>round(u.hp)),first,events,waves:s.wave,teamsWithPorts:portTeams.size,
  teamsWithOffshore:rigTeams.size,teamsLanded:landed.size,banked:s.banked.map(round),pop:s.teams.map(t=>s.population(t)),tick:stats(ticks)});
}

// Issue every build at t=0 from the same initial view. An overlapping
// blueprint is retried manually in rank order, without charging a second time.
function ports(count,deployment,preference){
 const s=match(count,{deployment});
 const rows=s.teams.map(team=>{
  const base=s.units.find(u=>u.kind==='hq'&&u.team===team);
  const t=now(),plans=portPlans(s,team,base);
  assert.ok(plans.length);
  return {seat:team+1,elapsed:round(now()-t),candidates:plans.length,plans};
 });
 for(const [team,r] of rows.entries()){
  const wallet=s.wallet[team];
  for(let rank=0;rank<r.candidates;rank++){
   const p=selectPort(r.plans,preference,rank),build=s.build('shipyard',p.yard,team);
   if(build.ok){
    Object.assign(r,{rank:rank+1,yard:p.yard,construction:build.unit.id,estimates:[p.launch,p.north,p.south].map(round)});
    break;
   }
   assert.equal(build.reason,'与现有建筑重叠');
   assert.equal(s.wallet[team],wallet);
  }
  delete r.plans;
  assert.ok(r.construction,'No remaining shore for seat '+r.seat);
 }
 for(let tick=1;tick<=6500&&rows.some(r=>!r.patrol);tick++){
  s.tick(dt);
  for(const [team,r] of rows.entries()){
   if(r.patrol)continue;
   const yard=s.units.find(u=>u.id===r.construction);
   if(yard.buildRemaining>0)continue;
   if(!r.completed){
    r.completed=round(s.time);
    const result=s.enqueue(yard.id,'patrol',team);
    assert.ok(result.ok,result.reason);
   }
   if(s.units.some(u=>u.team===team&&u.kind==='patrol'))r.patrol=round(s.time);
  }
 }
 // Run each route separately from the same launch position with no combat.
 for(const [team,r] of rows.entries()){
  assert.ok(r.patrol,'Patrol not launched for seat '+r.seat);
  const source=s.units.find(u=>u.team===team&&u.kind==='patrol');
  r.harborArrival=REEF_HARBORS.map(target=>{
   const boat={...source,route:null,routeKey:null,goal:null};
   assert.ok(s.isAccessible('patrol',target),target.name);
   for(let tick=1;tick<=16000;tick++){
    s.time+=dt;
    if(s.move(boat,target,dt,1)){
     assert.ok(dist(boat,target)<1.01);
     return round(tick*dt+r.patrol);
    }
   }
   assert.fail('Patrol could not approach '+target.name);
  });
  r.bestArrival=Math.min(...r.harborArrival);
 }
 const times=rows.map(r=>r.patrol),earliest=Math.min(...times),latest=Math.max(...times);
 log({test:'ports',count,deployment,preference,earliest,latest,gap:round(latest-earliest),
  substitutions:rows.filter(r=>r.rank>1).length,slowestArrival:Math.max(...rows.map(r=>r.bestArrival)),rows});
}

function harborTrials(){
 for(const preference of ['launch','best','north','south']){
  if(layout!=='encounter')for(const n of players?[players]:[16,4])ports(n,'classic',preference);
  if(layout!=='classic'&&(!players||players<=4))for(const n of players?[players]:[4,2])ports(n,'encounter',preference);
 }
}

// Include both layouts and all published pier pairs. A different island is
// expected to require a transport, so report those pairs separately.
function verify(){
 for(const [deployment,count] of [['classic',16],['encounter',4]]){
  const s=match(count,{deployment}),world=s.world,nav=s.navigationObstacles(),samples=[];
  let disconnected=0;
  function check(unit,target){
   const kind=unit.kind,goal=s.project(kind,target),mobility=ENTITIES[kind].mobility;
   if(!sameArchipelagoRegion(world,unit,goal,mobility)){disconnected++;return;}
   const before=now(),path=s.navigationRoute(unit,goal,nav);
   samples.push(now()-before);
   const label=kind+' '+JSON.stringify([pos(unit),pos(goal)]);
   assert.ok(path.length&&dist(path.at(-1),goal)<=6,label);
   let a=unit;
   for(const b of path){
    assert.ok(clearRoute(a,b,nav.obstacles,.65),label);
    assert.ok(terrainLineClear(world,a,b,mobility,s.navigationClearance(kind)),label);
    a=b;
   }
  }
  for(const team of s.teams){
   const tank=s.units.find(u=>u.team===team&&u.kind==='tank');
   for(const p of s.spawnLocations)check(tank,{x:p.x,z:p.z+60});
   for(const p of [...s.frontlineSites,...s.oil])check(tank,p);
  }
  const waters=[...shores,...islandBeaches].map(p=>p.sea).concat(s.oil.filter(p=>p.offshore),{x:0,z:0});
  for(const pier of shores){
   for(const p of waters)check({...pier.sea,kind:'landing_craft'},p);
   for(const p of s.oil.filter(p=>p.contested))check({...pier.sea,kind:'amphibious_builder'},p);
  }
  log({test:'routes',deployment,connected:samples.length,disconnected,routeMs:stats(samples)});

  const fields=s.oil.filter(o=>o.tier==='expansion');
  const chosen=s.spawnLocations.map(h=>[...fields].sort((a,b)=>dist(h,a)-dist(h,b))[0]);
  assert.equal(new Set(chosen).size,count);
  const wells=chosen.map((p,team)=>{
   const result=s.build('extractor',p,team);
   assert.ok(result.ok,result.reason);
   return result.unit;
  });
  const ready=Array(count).fill(null);
  for(let i=1;i<=3000&&ready.includes(null);i++){
   s.tick(dt);
   wells.forEach((well,j)=>{if(!well.buildRemaining)ready[j]??=round(s.time);});
  }
  assert.ok(!ready.includes(null));
  const spread=round(Math.max(...ready)-Math.min(...ready));
  log({test:'expansion',deployment,wellIds:chosen.map(o=>o.id),ready,spread});
  assert.ok(spread<=10);
 }
}

// Advance the real movement method without other teams shooting the test unit.
// Verify swept clearance for every leg, not just its endpoints.
function crossings(){
 const s=match(4);
 for(const from of s.teams)for(const to of s.teams)if(from!==to){
  const tank=s.units.find(u=>u.kind==='tank'&&u.team===from),origin=pos(tank),home=s.spawnLocations[to];
  const goal={x:home.x,z:home.z+60},nav=s.navigationObstacles(),ticks=[];
  assert.equal(s.order([tank.id],goal,from).ok,true);
  let arrived=false;
  for(let step=0;step<35000&&!arrived;step++){
   const start=pos(tank),t=now();s.time+=dt;arrived=s.move(tank,goal,dt,.45);ticks.push(now()-t);
   assert.ok(terrainLineClear(s.world,start,tank,'ground',s.navigationClearance('tank')));
   assert.ok(clearRoute(start,tank,nav.obstacles,.65));
  }
  assert.ok(arrived&&dist(tank,goal)<.46);
  log({test:'crossing',from:from+1,to:to+1,arrived,seconds:round(ticks.length*dt),step:stats(ticks)});
  s.stop([tank.id],from);Object.assign(tank,origin);
 }
 for(const count of [12,60]){
  const sim=match(4,{allianceIds:[0,1,0,1]}),a=sim.spawnLocations[0],b=sim.spawnLocations[2],goal={x:b.x,z:b.z+60};
  const tanks=Array.from({length:count},(_,i)=>sim.spawn('tank',0,{x:a.x-6+i%4*4,z:a.z-12-Math.floor(i/4)*4}));
  const origins=tanks.map(pos),ticks=[],t=now();
  const result=sim.order(tanks.map(u=>u.id),goal,0),orderMs=round(now()-t);
  assert.equal(result.count,count);
  let allMoving;
  while(ticks.length<16000&&tanks.some(u=>u.orderQueue.length)){
   const prev=tanks.map(pos),before=now();sim.tick(dt);ticks.push(now()-before);
   if(!allMoving&&tanks.every((u,i)=>dist(u,origins[i])>.01))allMoving=ticks.length;
   for(const [i,u] of tanks.entries()){
    assert.ok(terrainLineClear(sim.world,prev[i],u,ENTITIES.tank.mobility,.65));
    assert.ok(clearRoute(prev[i],u,sim.navigationCache.obstacles,.65));
   }
   assert.ok(!sim.events.some(e=>e.type==='routeBlocked'));
  }
  const arrived=tanks.filter(u=>!u.orderQueue.length&&dist(u,goal)<14).length;
  assert.equal(arrived,count);
  log({test:'formation',count,arrived,orderMs,first:round(ticks[0]),allMoving,ticks:stats(ticks),seconds:round(ticks.length*dt)});
 }
}

log({node:process.version,platform:process.platform,arch:process.arch,mapId,hz:1/dt});
if(args.includes('--verify'))verify();
else if(args.includes('--ports'))harborTrials();
else if(args.includes('--wire'))await wire();
else if(args.includes('--ai')){
 for(const count of players?[players]:[2,4,8,16]){
  if(layout!=='encounter')simulate(count);
  if(count<=4&&layout!=='classic')simulate(count,'encounter');
  if(count===4&&!layout)simulate(count,'classic','standard');
 }
}else if(args.includes('--march'))crossings();
else{
 preview();
 for(const count of players?[players]:[4,8,16])for(const scenario of ['idle','duel','combined','march'])pressure(count,scenario);
}
