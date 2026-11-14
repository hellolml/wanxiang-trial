import test from 'node:test';
import assert from 'node:assert/strict';
// Retain explicit legacy geometry for these coordinate-specific saved-game regressions.
import {BaseBattle} from '../src/rts/base-battle.js';
import {ENTITIES,REFITS,statsFor,productionTime} from '../src/rts/definitions.js';
import {dist} from '../src/units/combat.js';
const fresh=()=>new BaseBattle({mapId:'legacy-frontier',ai:false,opening:'standard'});
const own=(s,kind,team=0)=>s.units.find(u=>u.kind===kind&&u.team===team&&u.hp>0);
const advance=(s,seconds)=>{for(let i=0;i<Math.ceil(seconds/.1);i++)s.tick(.1);};
const until=(s,predicate,seconds=60,message='timed out')=>{for(let i=0;i<Math.ceil(seconds/.1)&&!predicate();i++)s.tick(.1);assert.ok(predicate(),message);};
const economy=s=>{for(const team of [0,1]){assert.ok(s.wallet[team]>=-1e-7);assert.ok(Math.abs(s.wallet[team]-(1800+s.earned[team]-s.spent[team]))<1e-6,`team ${team} budget mismatch`);}};

test('standard opening constructs its first oil and factory with the actual two builders and can produce a tank',()=>{
 const s=fresh();for(const team of [0,1])assert.deepEqual(s.units.filter(u=>u.team===team).map(u=>u.kind).sort(),['builder','builder','hq','scout']);assert.equal(s.income(0),2);
 const oil=s.build('extractor',s.oil[0]),factory=s.build('factory',{x:-24,z:5});assert.ok(oil.ok,oil.reason);assert.ok(factory.ok,factory.reason);assert.equal(s.wallet[0],900);assert.equal(s.population(0),3);
 assert.equal(s.constructionStatus(oil.unit).assigned,1);assert.equal(s.constructionStatus(factory.unit).assigned,1);advance(s,.1);assert.equal(oil.unit.buildRemaining,ENTITIES.extractor.buildTime,'construction must wait for arrival');
 until(s,()=>s.finished(oil.unit)&&s.finished(factory.unit),40,'opening builders failed to arrive and construct');assert.equal(s.income(0),10);economy(s);
 assert.equal(s.enqueue(factory.unit.id,'tank').ok,true);until(s,()=>s.units.some(u=>u.kind==='tank'&&u.team===0),15);assert.equal(own(s,'tank').level,1);economy(s);
});

test('construction pauses when its assigned builder dies and resumes after explicit reassignment without another charge',()=>{
 const s=fresh(),site=s.build('extractor',s.oil[0]).unit;until(s,()=>site.buildRemaining<ENTITIES.extractor.buildTime,10);const assigned=s.units.find(u=>u.buildJobs.includes(site.id));assert.ok(assigned);assert.ok(dist(assigned,site)<=s.buildReach(assigned,site));
 assigned.hp=0;advance(s,.1);const remaining=site.buildRemaining,spent=s.spent[0];advance(s,2);assert.equal(site.buildRemaining,remaining);assert.equal(s.constructionStatus(site).assigned,0);
 const survivor=s.units.find(u=>u.kind==='builder'&&u.team===0&&u.hp>0);assert.equal(s.assignBuilder(site.id,0,survivor.id).ok,true);until(s,()=>s.finished(site),40,'replacement builder did not reach the abandoned construction site');assert.equal(s.spent[0],spent);economy(s);
});

test('a builder routes around the headquarters to construct a site on the far side',()=>{
 const s=fresh(),site=s.build('factory',{x:-24,z:5}).unit;for(const u of s.units)if(u.team===0&&u.buildJobs.includes(site.id))s.stop([u.id]);const builder=s.units.find(u=>u.kind==='builder'&&u.team===0);builder.x=-37;builder.z=5;
 assert.equal(s.assignBuilder(site.id,0,builder.id).ok,true);until(s,()=>s.finished(site),45,`builder stalled behind HQ: (${builder.x}, ${builder.z})`);assert.ok(site.buildRemaining===0);assert.ok(builder.x>-29);
});

test('HQ and research upgrades have a reachable noncircular path to experimental construction',()=>{
 const s=fresh();s.wallet[0]=20000;const hq=own(s,'hq');assert.match(s.buildRequirement('lab'),/T2/);assert.equal(s.upgradeBuilding(hq.id).ok,true);until(s,()=>hq.level===2,25);assert.match(s.upgradeCheck(hq.id),/研究院 II/);
 const result=s.build('lab',{x:-34,z:-2});assert.ok(result.ok,result.reason);const lab=result.unit;until(s,()=>s.finished(lab),45,'lab builder failed to reach site');assert.equal(s.upgradeBuilding(lab.id).ok,true);until(s,()=>lab.level===2,15);
 assert.equal(s.upgradeBuilding(hq.id).ok,true);until(s,()=>hq.level===3,35);assert.equal(s.upgradeBuilding(lab.id).ok,true);until(s,()=>lab.level===3,25);assert.equal(s.buildRequirement('experimental'),'');
 const experimental=s.build('experimental',{x:-22,z:-2});assert.ok(experimental.ok,experimental.reason);until(s,()=>s.finished(experimental.unit),55);assert.equal(s.enqueue(experimental.unit.id,'bastion').ok,true);until(s,()=>!!own(s,'bastion'),productionTime(ENTITIES.bastion)+5);assert.equal(own(s,'bastion').level,1);
});

test('five factories enforce their production family and high factory technology still produces Mk I equipment',()=>{
 const s=fresh();s.wallet[0]=10000;own(s,'hq').level=3;const lab=s.spawn('lab',0,{x:-35,z:-3});lab.level=3;
 const cases=[['factory','tank',-23,3],['airfield','gunship',-31,-5],['mechworks','tesla',-18,11],['shipyard','patrol',-20,-8.5],['experimental','bastion',-8,11]];
 for(const [kind,unit,x,z]of cases){const f=s.spawn(kind,0,{x,z});f.level=3;assert.equal(s.enqueue(f.id,unit).ok,true,`${kind} must produce ${unit}`);for(const [,other]of cases)if(other!==unit)assert.equal(s.enqueue(f.id,other).ok,false,`${kind} incorrectly accepted ${other}`);}
 assert.equal(s.enqueue(own(s,'hq').id,'builder').ok,true);assert.equal(s.enqueue(own(s,'hq').id,'tank').ok,false);advance(s,36);
 for(const [,kind]of cases){const u=own(s,kind);assert.ok(u,`${kind} production did not finish`);assert.equal(u.level,1,`${kind} inherited factory equipment level`);assert.equal(u.hp,statsFor(u).hp);}
});

function refitFixture(){const s=fresh();s.wallet[0]=5000;own(s,'hq').level=2;const lab=s.spawn('lab',0,{x:-34,z:-2}),bay=s.spawn('repair_bay',0,{x:-25,z:16});return{s,lab,bay};}

test('individual refits travel to the bay, queue for a real service slot and pause when the unit or bay is damaged',()=>{
 const {s,bay}=refitFixture(),a=s.spawn('tank',0,{x:-15,z:16}),b=s.spawn('tank',0,{x:-17,z:21});const before=s.wallet[0];assert.equal(s.refitUnit(a.id).ok,true);assert.equal(s.refitUnit(b.id).ok,true);assert.equal(s.wallet[0],before-2*REFITS.tank.cost[0]);advance(s,.1);assert.equal(a.refit.remaining,a.refit.total);assert.equal(a.refit.pausedReason,'前往整备站');
 until(s,()=>a.refit?.pausedReason==='正在更换组件'&&b.refit?.pausedReason==='等候空闲工位',10,'units failed to reach the bay or share its service queue');const waiting=b.refit.remaining;advance(s,.3);assert.equal(b.refit.remaining,waiting);
 s.damage({team:1},a,30);const paused=a.refit.remaining;advance(s,1.5);assert.equal(a.refit.remaining,paused);assert.equal(a.refit.pausedReason,'受到攻击 · 等待安全');advance(s,1.7);assert.ok(a.refit.remaining<paused);
 s.damage({team:1},bay,10);const stationPause=a.refit.remaining;advance(s,1);assert.equal(a.refit.remaining,stationPause);assert.equal(a.refit.pausedReason,'整备站受击或升级中');
 until(s,()=>a.level===2&&b.level===2,30,'refit queue failed to drain');assert.equal(a.refit,null);assert.equal(b.refit,null);assert.equal(statsFor(a).hp,660);assert.equal(statsFor(a).period,1.35);
});

test('completing an equipment or building upgrade preserves health proportion, cooldown and active status',()=>{
 const s=fresh(),tank=s.spawn('tank',0,{x:-20,z:15}),hq=own(s,'hq');for(const u of [tank,hq]){u.hp=statsFor(u).hp*.37;u.cooldown=1.7;u.burnUntil=9;u.slowUntil=7;u.markedUntil=6;const old=statsFor(u);s.completeUpgrade(u);assert.equal(u.level,2);assert.ok(Math.abs(u.hp/statsFor(u).hp-.37)<1e-10);assert.notEqual(statsFor(u).hp,old.hp);assert.equal(u.cooldown,1.7);assert.equal(u.burnUntil,9);assert.equal(u.slowUntil,7);assert.equal(u.markedUntil,6);}
});

test('Mk III refits require both the final research tier and an upgraded service bay',()=>{
 const {s,lab,bay}=refitFixture(),u=s.spawn('tank',0,{x:-21,z:16});u.level=2;u.hp=statsFor(u).hp;assert.match(s.refitCheck(u.id),/研究院 III/);lab.level=3;assert.match(s.refitCheck(u.id),/2 级维修/);bay.level=2;assert.equal(s.refitUnit(u.id).ok,true);until(s,()=>u.level===3,22);assert.equal(statsFor(u).burst,2);assert.equal(s.refitUnit(u.id).ok,false);
});

test('a destroyed service bay pauses work and cancellation returns only unspent refit funds',()=>{
 const {s,bay}=refitFixture(),u=s.spawn('tank',0,{x:-21,z:16});assert.equal(s.refitUnit(u.id).ok,true);advance(s,2);const remaining=u.refit.remaining,cost=u.refit.cost,total=u.refit.total;bay.hp=0;advance(s,1);assert.equal(u.refit.remaining,remaining);assert.match(u.refit.pausedReason,/损毁/);const wallet=s.wallet[0],result=s.cancelRefit(u.id);assert.equal(result.refund,Math.floor(cost*remaining/total));assert.equal(s.wallet[0],wallet+result.refund);assert.equal(u.refit,null);assert.equal(u.level,1);
});

test('standard-start AI uses builders for expansion and saves enough to establish a second oil income',()=>{
 const s=new BaseBattle({mapId:'legacy-frontier',opening:'standard'});s.nextWave=Infinity;let sawTravelling=false,sawConstruction=false;
 for(let i=0;i<2400;i++){s.tick(.1);for(const u of s.units.filter(u=>u.team===1&&u.buildRemaining>0)){const status=s.constructionStatus(u);sawTravelling ||=status.assigned>0&&status.active===0;sawConstruction ||=status.active>0;}economy(s);}
 // Strategic AI may defeat this completely idle player before the observation
 // ends. Victory must come from an actually destroyed headquarters; keep every
 // economic and physical-construction assertion independent of that result.
 assert.ok(s.result===null||s.result==='enemy');if(s.result==='enemy')assert.ok(s.units.find(u=>u.team===0&&u.kind==='hq').hp<=0);assert.ok(sawTravelling);assert.ok(sawConstruction);assert.ok(s.units.filter(u=>u.team===1&&u.kind==='extractor'&&s.finished(u)).length>=2,'AI continuously spends on low-cost production and never funds the second extractor');assert.ok(own(s,'factory',1));assert.ok(own(s,'aa_tower',1));assert.ok(s.population(1)>3);economy(s);
});

test('cancelling a refit restores the miner work order instead of silently stopping resource collection',()=>{
 const {s}=refitFixture(),miner=s.spawn('miner',0,s.nodes[0]);advance(s,1);assert.ok(miner.cargo>0);const cargo=miner.cargo;assert.equal(miner.hold,false);assert.equal(s.refitUnit(miner.id).ok,true);assert.equal(s.cancelRefit(miner.id).ok,true);advance(s,1);assert.ok(miner.cargo>cargo,'cancelled refit left the working miner on hold');assert.equal(miner.hold,false);
});

test('completed refits preserve a held tank stance and resume an automatic miner work order',()=>{
 const held=refitFixture(),tank=held.s.spawn('tank',0,{x:-21,z:16});assert.equal(tank.hold,true);assert.equal(held.s.refitUnit(tank.id).ok,true);until(held.s,()=>tank.level===2,15);const position={x:tank.x,z:tank.z};assert.equal(tank.hold,true,'a refit must not issue an unsolicited attack order');advance(held.s,2);assert.deepEqual({x:tank.x,z:tank.z},position);
 const active=refitFixture(),miner=active.s.spawn('miner',0,active.s.nodes[0]);advance(active.s,1);const cargo=miner.cargo;assert.equal(active.s.refitUnit(miner.id).ok,true);until(active.s,()=>miner.level===2,20);assert.equal(miner.hold,false);const banked=active.s.banked[0];until(active.s,()=>miner.cargo>cargo||active.s.banked[0]>banked,20,'automatic collection did not resume after refit completion');
});
