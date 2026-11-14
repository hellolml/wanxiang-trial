import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {ORDER_QUEUE_CAP,PATROL_POINT_CAP,canReachConstruction} from '../src/rts/orders.js';
import {statsFor} from '../src/rts/definitions.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';
import {TERRAIN} from '../src/rts/maps.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';

const command=(sim,type,payload,team=0)=>executeCommand(sim,{type,payload},team);
function battle(options={}){const sim=new BaseBattle({mapId:'legacy-frontier',ai:false,opening:'standard',fogEnabled:false,...options});sim.units=sim.units.filter(u=>u.kind==='hq');rebuildSpatial(sim);return sim;}
function advance(sim,seconds){const events=[];for(let t=0;t<seconds-1e-8;t+=.1){sim.tick(.1);events.push(...sim.events);}return events;}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('move queues execute successive destinations; stop clears every pending task and cannot be undone by the next tick',()=>{
 const sim=battle(),u=sim.spawn('scout',0,{x:-12,z:0});
 assert.equal(command(sim,'move',{ids:[u.id],point:{x:0,z:0}}).ok,true);
 assert.equal(command(sim,'move',{ids:[u.id],point:{x:8,z:8},append:true}).ok,true);
 assert.equal(u.orderQueue.length,2);advance(sim,1);assert.equal(u.orderQueue.length,2);assert.ok(u.x>-12&&u.z<1);
 advance(sim,4);assert.ok(dist(u,{x:8,z:8})<.7);assert.equal(u.orderQueue.length,0);
 command(sim,'move',{ids:[u.id],point:{x:-10,z:0}});command(sim,'patrol',{ids:[u.id],point:{x:10,z:0},append:true});
 assert.equal(command(sim,'stop',{ids:[u.id]}).ok,true);const at={...u};advance(sim,1);assert.equal(u.orderQueue.length,0);assert.equal(u.goal,null);assert.ok(dist(u,at)<.01);
});

test('explicit attack keeps following its chosen moving enemy and finishes when that enemy dies',()=>{
 const sim=battle(),u=sim.spawn('tank',0,{x:-12,z:0}),target=sim.spawn('tank',1,{x:8,z:0});target.hp=10000;
 assert.equal(command(sim,'attack',{ids:[u.id],targetId:target.id}).ok,true);advance(sim,1);const first=u.x;
 sim.order([target.id],{x:19,z:3},1);const events=advance(sim,6);assert.ok(u.x>first+3,'attacker pursues the new target position');assert.ok(events.some(e=>e.type==='shot'&&e.source===u.id&&e.target===target.id));
 command(sim,'move',{ids:[u.id],point:{x:-8,z:5},append:true});target.hp=0;advance(sim,6);assert.ok(dist(u,{x:-8,z:5})<.7);assert.equal(u.orderQueue.length,0);
});

test('attack-move engages enemies on the route, then continues to the requested location',()=>{
 const sim=battle(),u=sim.spawn('tank',0,{x:-14,z:0}),target=sim.spawn('scout',1,{x:0,z:0});target.hp=10000;
 command(sim,'attackMove',{ids:[u.id],point:{x:13,z:0}});const events=advance(sim,1);
 assert.ok(events.some(e=>e.type==='shot'&&e.source===u.id));assert.ok(u.x<0,'combat interrupts forward travel');assert.equal(u.orderQueue[0].type,'attackMove');
 target.hp=0;advance(sim,8);assert.ok(dist(u,{x:13,z:0})<.8);assert.equal(u.orderQueue.length,0);assert.equal(u.attackGoal,null);
});

test('attack order does not track an enemy through fog after losing sight',()=>{
 const sim=battle({fogEnabled:true}),u=sim.spawn('tank',0,{x:-10,z:0}),target=sim.spawn('tank',1,{x:3,z:0});rebuildSpatial(sim);updateVisibility(sim);
 command(sim,'attack',{ids:[u.id],targetId:target.id});advance(sim,.2);const known={...u.orderQueue[0].lastKnownPoint};target.x=34;target.z=-7;
 advance(sim,7);assert.ok(dist(u,known)<1);assert.equal(u.orderQueue.length,0);assert.ok(dist(u,target)>25);
});

test('single-point patrol travels out and back, remains active, and can finish its lap before an appended order',()=>{
 const sim=battle(),u=sim.spawn('scout',0,{x:-10,z:0});command(sim,'patrol',{ids:[u.id],point:{x:5,z:0}});
 advance(sim,1.9);assert.ok(u.x>3);advance(sim,2.1);assert.ok(u.x<-6);assert.equal(u.orderQueue[0].type,'patrol');
 command(sim,'move',{ids:[u.id],point:{x:-3,z:8},append:true});advance(sim,6);assert.equal(u.orderQueue.length,0);assert.ok(dist(u,{x:-3,z:8})<.8);
});

test('multi-point patrol visits its specified route and engages a discovered enemy without losing the route',()=>{
 const sim=battle(),u=sim.spawn('tank',0,{x:-14,z:0});command(sim,'patrol',{ids:[u.id],points:[{x:-10,z:0},{x:3,z:0},{x:3,z:7}]});advance(sim,2);
 const target=sim.spawn('scout',1,{x:0,z:3});target.hp=10000;const waypoint=u.orderQueue[0].waypoint,events=advance(sim,1);assert.ok(events.some(e=>e.type==='shot'&&e.source===u.id));assert.equal(u.orderQueue[0].waypoint,waypoint);
 target.hp=0;let nearest=Infinity;for(let i=0;i<65;i++){sim.tick(.1);nearest=Math.min(nearest,dist(u,{x:3,z:7}));}assert.equal(u.orderQueue[0].type,'patrol');assert.ok(nearest<1,'patrol reaches the third route point after combat');
});

test('an appended patrol returns to its actual start after earlier movement, not the old click-time location',()=>{
 const sim=battle(),u=sim.spawn('scout',0,{x:-10,z:0});command(sim,'move',{ids:[u.id],point:{x:5,z:0}});command(sim,'patrol',{ids:[u.id],point:{x:5,z:7},append:true});advance(sim,2.4);
 assert.equal(u.orderQueue[0].type,'patrol');assert.ok(dist(u.orderQueue[0].points[0],{x:5,z:0})<.7);let minimumX=u.x;for(let i=0;i<50;i++){sim.tick(.1);minimumX=Math.min(minimumX,u.x);}assert.ok(minimumX>4,'the patrol does not return to the old starting base');
});

test('formation orders space teammates apart, preserve lone-unit precision and project each movement domain',()=>{
 const sim=battle(),tanks=Array.from({length:9},(_,i)=>sim.spawn('tank',0,{x:-12+i*2,z:0}));
 command(sim,'move',{ids:tanks.map(u=>u.id),point:{x:8,z:8}});for(const a of tanks)for(const b of tanks)if(a!==b)assert.ok(dist(a.orderQueue[0].point,b.orderQueue[0].point)>=1.5);
 command(sim,'move',{ids:[tanks[0].id],point:{x:6,z:7}});assert.deepEqual(tanks[0].orderQueue[0].point,{x:6,z:7});
 command(sim,'patrol',{ids:tanks.map(u=>u.id),points:[{x:5,z:0},{x:10,z:8}]});for(const a of tanks)for(const b of tanks)if(a!==b)for(let i=0;i<2;i++)assert.ok(dist(a.orderQueue[0].points[i],b.orderQueue[0].points[i])>=1.5);
 const ship=sim.spawn('patrol',0,{x:0,z:-18}),air=sim.spawn('interceptor',0,{x:0,z:0});command(sim,'move',{ids:[tanks[0].id,ship.id,air.id],point:{x:2,z:5}});assert.ok(ship.orderQueue[0].point.z<=sim.world.waterMaxZ);assert.equal(tanks[0].orderQueue[0].point.z,5);assert.equal(air.orderQueue[0].point.z,5);
 command(sim,'move',{ids:tanks.map(u=>u.id),point:{x:1000,z:1000}});for(const a of tanks)for(const b of tanks)if(a!==b)assert.ok(dist(a.orderQueue[0].point,b.orderQueue[0].point)>1.4,'clamped map edges cannot collapse the formation');
});

test('guard escorts a moving ally, responds to nearby threats, then advances the queue when the ally is lost',()=>{
 const sim=battle(),escort=sim.spawn('tank',0,{x:-14,z:0}),protectedUnit=sim.spawn('builder',0,{x:-8,z:0});
 assert.equal(command(sim,'guard',{ids:[escort.id],targetId:protectedUnit.id}).ok,true);sim.order([protectedUnit.id],{x:6,z:0});advance(sim,3);assert.ok(escort.x>-8);
 const attacker=sim.spawn('scout',1,{x:8,z:2});attacker.hp=10000;assert.ok(advance(sim,1).some(e=>e.type==='shot'&&e.source===escort.id));
 attacker.hp=0;command(sim,'move',{ids:[escort.id],point:{x:-4,z:7},append:true});protectedUnit.hp=0;advance(sim,5);assert.ok(dist(escort,{x:-4,z:7})<.8);assert.equal(escort.orderQueue.length,0);
});

test('follow stays with its ally instead of pursuing distant enemies, while guard actively intercepts them',()=>{
 const setup=type=>{const sim=battle(),u=sim.spawn('tank',0,{x:0,z:0}),ally=sim.spawn('builder',0,{x:0,z:3}),enemy=sim.spawn('scout',1,{x:15,z:0});enemy.hp=10000;assert.equal(command(sim,type,{ids:[u.id],targetId:ally.id}).ok,true);return{sim,u,ally,enemy};};
 const following=setup('follow'),guarding=setup('guard');advance(following.sim,1);advance(guarding.sim,1);
 assert.equal(following.u.orderQueue[0].type,'follow');assert.equal(following.u.x,0);assert.ok(guarding.u.x>2,'guard approaches the threat outside weapon range');
 following.enemy.x=10;const events=advance(following.sim,.2);assert.ok(events.some(e=>e.type==='shot'&&e.source===following.u.id));assert.equal(following.u.x,0,'in-range retaliation never changes the follow position');
 following.enemy.hp=0;command(following.sim,'move',{ids:[following.ally.id],point:{x:10,z:3}});advance(following.sim,3);assert.ok(following.u.x>5,'following still tracks an ally that moves away');
 command(following.sim,'move',{ids:[following.u.id],point:{x:-5,z:6},append:true});const restored=deserializeBattle(serializeBattle(following.sim)),unit=restored.units.find(u=>u.id===following.u.id);assert.deepEqual(unit.orderQueue.map(o=>o.type),['follow','move']);
 restored.units.find(u=>u.id===following.ally.id).hp=0;advance(restored,6);assert.equal(unit.orderQueue.length,0);assert.ok(dist(unit,{x:-5,z:6})<.8);
 const invalid=serializeBattle(following.sim);invalid.state.units.find(u=>u.id===following.u.id).orderQueue[0].targetId=-1;assert.throws(()=>deserializeBattle(invalid),/目标标识/);
});

test('follow never silently assigns engineer repair or construction, and validates friendly targets',()=>{
 const sim=battle(),builder=sim.spawn('builder',0,{x:0,z:0}),ally=sim.spawn('tank',0,{x:0,z:3}),enemy=sim.spawn('tank',1,{x:12,z:0});ally.hp=100;
 assert.equal(command(sim,'follow',{ids:[builder.id],targetId:enemy.id}).ok,false);assert.equal(command(sim,'follow',{ids:[builder.id],targetId:builder.id}).ok,false);
 assert.equal(command(sim,'follow',{ids:[builder.id],targetId:ally.id}).ok,true);advance(sim,.5);assert.equal(ally.hp,100);command(sim,'guard',{ids:[builder.id],targetId:ally.id});advance(sim,.5);assert.ok(ally.hp>100);
 enemy.hp=0;const site=sim.spawn('turret',0,{x:-3,z:0},{construction:true});command(sim,'follow',{ids:[builder.id],targetId:site.id});const remaining=site.buildRemaining;advance(sim,.5);assert.equal(site.buildRemaining,remaining);assert.equal(sim.constructionStatus(site).assigned,0);
});

test('builder guard repairs its chosen ally and assists an unfinished building; repair ships respect target domains',()=>{
 const sim=battle(),builder=sim.spawn('builder',0,{x:0,z:0}),tank=sim.spawn('tank',0,{x:3,z:0});tank.hp=100;
 command(sim,'guard',{ids:[builder.id],targetId:tank.id});advance(sim,1);assert.ok(tank.hp>100);assert.equal(builder.orderQueue[0].targetId,tank.id);
 const site=sim.spawn('turret',0,{x:-3,z:0},{construction:true});command(sim,'guard',{ids:[builder.id],targetId:site.id});const before=site.buildRemaining;advance(sim,2);assert.ok(site.buildRemaining<before);
 const ship=sim.spawn('repair_ship',0,{x:0,z:-16}),land=sim.spawn('tank',0,{x:0,z:-9});land.hp=100;command(sim,'guard',{ids:[ship.id],targetId:land.id});advance(sim,1);assert.equal(land.hp,100);
});

test('guard engineers count as active construction and share the same cooperative build rate',()=>{
 const sim=battle(),site=sim.spawn('turret',0,{x:0,z:0},{construction:true}),assigned=sim.spawn('builder',0,{x:-3,z:0}),guard=sim.spawn('builder',0,{x:3,z:0});
 assert.equal(sim.assignBuilder(site.id,0,assigned.id).ok,true);assert.equal(command(sim,'guard',{ids:[guard.id],targetId:site.id}).ok,true);
 assert.equal(sim.constructionStatus(site).assigned,2);assert.equal(sim.constructionStatus(site).active,2);
 const remaining=site.buildRemaining;sim.tick(.1);assert.ok(Math.abs((remaining-site.buildRemaining)-.2/Math.sqrt(2))<1e-8,'manual guard assistance does not bypass cooperative diminishing returns');
 command(sim,'stop',{ids:[assigned.id]});assert.equal(sim.constructionStatus(site).active,1);assert.match(sim.constructionStatus(site).label,/到场施工/);
 guard.empUntil=sim.time+1;assert.equal(sim.constructionStatus(site).active,0);
});

test('invalid commands are atomic, enforce target allegiance and domain, and bound queue and patrol sizes',()=>{
 const sim=battle(),u=sim.spawn('tank',0,{x:0,z:0}),friend=sim.spawn('tank',0,{x:3,z:0}),enemy=sim.spawn('interceptor',1,{x:5,z:0});
 command(sim,'move',{ids:[u.id],point:{x:8,z:0}});const initial=JSON.stringify(u.orderQueue);
 for(const [type,payload]of [['move',{ids:[u.id],point:{x:NaN,z:0}}],['move',{ids:[u.id],point:{x:5,z:0},append:'true'}],['attack',{ids:[u.id],targetId:friend.id}],['attack',{ids:[u.id],targetId:enemy.id}],['guard',{ids:[u.id],targetId:enemy.id}],['guard',{ids:[u.id],targetId:u.id}],['patrol',{ids:[u.id],points:Array.from({length:PATROL_POINT_CAP+1},()=>({x:0,z:0}))}],['move',{ids:[u.id,enemy.id],point:{x:0,z:0}}]]){assert.equal(command(sim,type,payload).ok,false,type);assert.equal(JSON.stringify(u.orderQueue),initial,type);}
 for(let i=1;i<ORDER_QUEUE_CAP;i++)assert.equal(command(sim,'move',{ids:[u.id],point:{x:i%10,z:0},append:true}).ok,true);
 assert.equal(command(sim,'move',{ids:[u.id],point:{x:1,z:0},append:true}).ok,false);assert.equal(u.orderQueue.length,ORDER_QUEUE_CAP);
 assert.equal(command(sim,'move',{ids:[u.id],point:{x:-5,z:0}}).ok,true);assert.equal(u.orderQueue.length,1);
});

test('EMP pauses queued movement instead of incorrectly marking the destination complete',()=>{
 const sim=battle(),u=sim.spawn('scout',0,{x:-10,z:0});command(sim,'move',{ids:[u.id],point:{x:8,z:0}});u.empUntil=sim.time+2;advance(sim,1);assert.equal(u.x,-10);assert.equal(u.orderQueue.length,1);advance(sim,4);assert.ok(u.x>5);
});

test('factories retain rally commands, append preserves legacy rally movement, and stop clears paid-task recovery goals',()=>{
 const sim=battle(),factory=sim.spawn('factory',0,{x:-15,z:8}),u=sim.spawn('scout',0,{x:-12,z:0});
 command(sim,'move',{ids:[factory.id],point:{x:5,z:5}});assert.deepEqual(factory.rally,{x:5,z:5});assert.deepEqual(factory.orderQueue,[]);
 u.goal={x:0,z:0};command(sim,'move',{ids:[u.id],point:{x:5,z:5},append:true});assert.deepEqual(u.orderQueue[0],{type:'move',point:{x:0,z:0}});assert.equal(u.orderQueue.length,2);
 u.refit={remaining:4,total:5,previousGoal:{x:10,z:10},previousHold:false,facilityId:factory.id};command(sim,'stop',{ids:[u.id]});assert.equal(u.orderQueue.length,0);assert.equal(u.refit.previousGoal,null);assert.equal(u.refit.previousHold,true);assert.equal(u.refit.remaining,4);
});

test('successful transport, deployment and reclaim override old orders; rejected special commands preserve them',()=>{
 const sim=battle(),passenger=sim.spawn('scout',0,{x:0,z:0}),carrier=sim.spawn('transport',0,{x:10,z:0});
 command(sim,'move',{ids:[passenger.id],point:{x:12,z:3}});command(sim,'patrol',{ids:[passenger.id],point:{x:12,z:8},append:true});const queue=structuredClone(passenger.orderQueue);
 assert.equal(command(sim,'load',{id:carrier.id,ids:[passenger.id]}).ok,false);assert.deepEqual(passenger.orderQueue,queue);carrier.x=2;
 assert.equal(command(sim,'load',{id:carrier.id,ids:[passenger.id]}).ok,true);assert.deepEqual(passenger.orderQueue,[]);assert.equal(passenger.embarkedIn,carrier.id);
 assert.equal(command(sim,'unload',{id:carrier.id}).ok,true);const unloaded={...passenger};advance(sim,1);assert.ok(dist(passenger,unloaded)<.01,'disembarking cannot resurrect the old patrol');
 const base=sim.spawn('base_vehicle',0,{x:0,z:8});command(sim,'move',{ids:[base.id],point:{x:12,z:8}});assert.equal(command(sim,'deploy',{id:base.id}).ok,true);assert.deepEqual(base.orderQueue,[]);assert.ok(base.deployJob);
 const builder=sim.spawn('builder',0,{x:-10,z:0}),target=sim.spawn('turret',0,{x:-7,z:0});command(sim,'move',{ids:[builder.id],point:{x:-10,z:8}});const prior=structuredClone(builder.orderQueue);
 assert.equal(command(sim,'reclaim',{id:builder.id,targetId:sim.units.find(u=>u.kind==='hq').id}).ok,false);assert.deepEqual(builder.orderQueue,prior);
 assert.equal(command(sim,'reclaim',{id:builder.id,targetId:target.id}).ok,true);assert.deepEqual(builder.orderQueue,[]);assert.equal(builder.reclaimJob.targetId,target.id);advance(sim,10);assert.equal(target.hp,0);assert.equal(builder.reclaimJob,null);
});

test('shared control authorizes allied orders and groups without allowing hostile control',()=>{
 const sim=battle({playerCount:3,allianceIds:[0,0,1],sharedControl:false}),friend=sim.spawn('tank',1,{x:0,z:0}),mine=sim.spawn('tank',0,{x:-5,z:0}),enemy=sim.spawn('tank',2,{x:8,z:0});
 assert.equal(command(sim,'move',{ids:[friend.id],point:{x:5,z:0}}).ok,false);sim.sharedControl=true;assert.equal(command(sim,'move',{ids:[friend.id],point:{x:5,z:0}}).ok,true);
 assert.equal(command(sim,'guard',{ids:[mine.id],targetId:friend.id}).ok,true);assert.equal(command(sim,'attack',{ids:[mine.id],targetId:friend.id}).ok,false);assert.equal(command(sim,'move',{ids:[enemy.id],point:{x:5,z:0}}).ok,false);
 assert.equal(command(sim,'controlGroup',{slot:2,ids:[mine.id,friend.id]}).ok,true);assert.deepEqual(sim.controlGroups[0][2],[mine.id,friend.id]);assert.equal(command(sim,'controlGroup',{slot:10,ids:[]}).ok,false);assert.equal(command(sim,'controlGroup',{slot:2,ids:[]}).ok,true);assert.deepEqual(sim.controlGroups[0][2],[]);
});

test('allied surviving headquarters win together instead of fighting until only one player survives',()=>{
 const sim=battle({playerCount:3,allianceIds:[0,0,1]});sim.units.find(u=>u.kind==='hq'&&u.team===2).hp=0;sim.checkResult();assert.equal(sim.winnerAlliance,0);assert.equal(sim.winnerTeam,0);assert.deepEqual(sim.eliminated,[2]);assert.ok(sim.units.some(u=>u.kind==='hq'&&u.team===1&&u.hp>0));
});

test('many AI players are distributed across ticks with a deterministic resumable cursor',()=>{
 const sim=new BaseBattle({ai:true,aiTeams:[1,2,3,4,5,6,7],playerCount:8,mapId:'legacy-frontier'}),calls=[];sim.runAI=team=>calls.push(team);sim.nextAI=0;
 sim.tick(.1);assert.deepEqual(calls,[1,2]);assert.equal(sim.aiSchedule.cursor,2);const schedule=structuredClone(sim.aiSchedule);assert.equal(schedule.startedAt,sim.time);
 sim.tick(.1);assert.deepEqual(calls,[1,2,3,4]);sim.eliminated.push(5);sim.tick(.1);assert.deepEqual(calls,[1,2,3,4,6]);sim.tick(.1);assert.deepEqual(calls,[1,2,3,4,6,7]);assert.equal(sim.aiSchedule,null);
 advance(sim,1);assert.equal(calls.length,6,'a finished cycle waits for its next scheduled time');
});

test('remote construction uses a reachable engineer beyond the old base radius and appended movement waits for its task',()=>{
 const sim=battle(),builder=sim.spawn('builder',0,{x:-12,z:0});sim.wallet[0]=5000;
 const point={x:0,z:8};assert.ok(sim.units.filter(u=>u.team===0&&statsFor(u).structure).every(u=>dist(u,point)>16));
 const result=command(sim,'build',{kind:'turret',point});assert.equal(result.ok,true,result.reason);const site=result.unit;assert.ok(builder.buildJobs.includes(site.id));
 command(sim,'move',{ids:[builder.id],point:{x:-8,z:8},append:true});advance(sim,15);assert.equal(site.buildRemaining,0);assert.equal(builder.buildJobs.length,0);assert.ok(dist(builder,{x:-8,z:8})<.8);
});

test('remote expansion rejects ground-only engineers across disconnected water but permits an amphibious engineer',()=>{
 const sim=new BaseBattle({ai:false,opening:'standard',fogEnabled:false});sim.units=sim.units.filter(u=>u.kind==='hq');sim.world.terrain.fill(TERRAIN.LAND);const middle=Math.floor(sim.world.cols/2);for(let row=0;row<sim.world.rows;row++)sim.world.terrain[row*sim.world.cols+middle]=TERRAIN.WATER;sim.world.topologyVersion++;sim.invalidateNavigation();
 const builder=sim.spawn('builder',0,{x:-20,z:0}),point={x:20,z:0};sim.wallet[0]=5000;
 assert.equal(canReachConstruction(sim,builder,'turret',point),false);const blocked=sim.placement('turret',point,0);assert.equal(blocked.ok,false);assert.match(blocked.reason,/到达/);
 const amphibious=sim.spawn('amphibious_builder',0,{x:-20,z:5});assert.equal(canReachConstruction(sim,amphibious,'turret',point),true);assert.equal(sim.placement('turret',point,0).ok,true);
});

test('airfield rally retains water coordinates and paid aircraft actually reach them after save/load',()=>{
 const sim=battle(),airfield=sim.spawn('airfield',0,{x:-20,z:0}),point={x:-10,z:-20};
 assert.equal(command(sim,'move',{ids:[airfield.id],point}).ok,true);
 assert.deepEqual(airfield.rally,point,'aircraft rally must not snap onto tank-accessible land');
 assert.equal(sim.enqueue(airfield.id,'light_gunship').ok,true);
 const restored=deserializeBattle(serializeBattle(sim));advance(restored,25);
 const aircraft=restored.units.find(u=>u.team===0&&u.kind==='light_gunship');assert.ok(aircraft);
 assert.ok(dist(aircraft,point)<.5,'produced aircraft did not reach the requested offshore rally');
 assert.equal(aircraft.goal,null);
});
