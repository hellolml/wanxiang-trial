import {hasValleyCompound,startingCompound} from './valley-base-layout.js';
import {terrainElevation} from './terrain-elevation.js';
import {nearby,isVisibleTo} from './visibility.js';
import {DEFAULT_MAP_ID,LEGACY_MAP_ID,mapPlayerLimit,createMapWorld,terrainPassable,nearestTerrainPoint,terrainLineClear,terrainConnected,shorePoint,terrainAt,buildableGround} from './maps.js';
import {tacticalCommand} from './tactical-systems.js';
import {clearRoute,findRoute} from './navigation.js';
import {archipelagoRoute,clearShortStep,hasExitLane,invalidateChangedLegs,reserveRoute,usesArchipelagoRoutes} from './archipelago-navigation.js';
import {createNavigationWorkspace,createNavigationField} from './navigation-workspace.js';
import {TrainingBattle,dist,domain,canTarget} from '../units/combat.js';
import {BY_ID} from '../units/catalog.js';
import {ENTITIES,BUILDING_BY_ID,UNIT_CAP,QUEUE_CAP,productionTime,statsFor,REFITS,canProduce,isFactory} from './definitions.js';
import {areAllied,canControl,allianceOf,validateAllianceOptions,transferResources} from './alliances.js';
import {issueUnitOrder,issueSeaLift,stopUnitOrders,skipBridgeWait,tickUnitOrders,clearUnitOrders,canReachConstruction,constructionPosition} from './orders.js';
import {runStrategicAI,AI_DIFFICULTIES} from './strategic-ai.js';
import {getCampaignDefinition,initializeCampaign,updateCampaign} from './campaign.js';
import {prepareCrossings,tickCrossings} from './strait-works.js';
import {hasStraits,initialSalvage} from './reef-harbors.js';
import {configureVictory,tickStraitVictory} from './strait-victory.js';
import {createFrontlineSites,tickFrontlineSites} from './frontline-sites.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export class BaseBattle extends TrainingBattle {
 constructor({ai=true,aiTeams,aiDifficulty='normal',campaignId=null,allianceIds,sharedControl=false,opening='outpost',playerCount=2,deployment='classic',victoryMode='hq',mapId=DEFAULT_MAP_ID,fogEnabled=true}={}){
  super([],[]);
  if(campaignId!==null){const definition=getCampaignDefinition(campaignId);if(!definition)throw new Error('未知单机关卡');mapId=definition.mapId;playerCount=2;allianceIds=[0,1];sharedControl=false;}
  if(!Number.isInteger(playerCount)||playerCount<2||playerCount>32)throw new Error('玩家数量须为 2—32');
  if(playerCount>mapPlayerLimit(mapId,deployment))throw new Error(`当前地图最多支持 ${mapPlayerLimit(mapId,deployment)} 方`);
  if(!Object.hasOwn(AI_DIFFICULTIES,aiDifficulty))throw new Error('未知电脑难度');
  if(typeof fogEnabled!=='boolean')throw new Error('迷雾规则须为布尔值');this.map='frontier';this.mapId=mapId;this.fogEnabled=fogEnabled;this.playerCount=playerCount;this.teams=Array.from({length:playerCount},(_,i)=>i);this.ai=ai;this.aiTeams=(aiTeams??(ai?[1]:[])).filter(t=>this.teams.includes(t));this.opening=opening;this.wallet=this.teams.map(()=>1800);this.spent=this.teams.map(()=>0);this.earned=this.teams.map(()=>0);this.banked=this.teams.map(()=>0);this.nextAI=4;this.nextWave=90;this.wave=0;this.paused=false;this.eliminated=[];this.winnerTeam=null;
  Object.assign(this,validateAllianceOptions(playerCount,allianceIds,sharedControl));this.aiDifficulty=aiDifficulty;this.campaignId=campaignId;this.controlGroups={};this.winnerAlliance=null;
  if(mapId!==LEGACY_MAP_ID){this.world=createMapWorld(mapId,playerCount,deployment);this.bounds=this.world;this.spawnLocations=this.world.spawnLocations.map(p=>({...p}));this.oil=this.world.oil.map(p=>({...p}));this.nodes=this.world.nodes.map(p=>({...p}));this.bases=this.spawnLocations.map(p=>({x:p.x,z:p.z+5}));}
  else {const half=playerCount===2?39:playerCount*22;this.world={minX:-half,maxX:half,minZ:-25,maxZ:26,coastZ:-11.5,waterMaxZ:-13.8};this.bounds=this.world;
  this.spawnLocations=this.teams.map(team=>({x:playerCount===2?(team?31:-31):-half+22+44*team,z:5}));
  if(playerCount===2){this.oil=[{id:0,x:-30,z:17},{id:1,x:30,z:17},{id:2,x:-15,z:18},{id:3,x:15,z:18},{id:4,x:-7,z:-1},{id:5,x:7,z:-1}];this.nodes=[{x:-29,z:23},{x:29,z:23}];this.bases=[{x:-31,z:10},{x:31,z:10}];}
  else {this.oil=this.spawnLocations.map((p,t)=>({id:t,x:p.x,z:17}));this.oil.push(...this.spawnLocations.map((p,t)=>({id:playerCount+t,x:p.x+13,z:18})));this.nodes=this.spawnLocations.map(p=>({x:p.x-3,z:23}));this.bases=this.spawnLocations.map(p=>({x:p.x,z:10}));}
  }
  for(const team of this.teams){
   if(this.world.terrain){const layout=startingCompound(this.world,this.spawnLocations[team]);this.spawn('hq',team,layout.hq);for(const p of layout.builders)this.spawn('builder',team,p);this.spawn('scout',team,layout.scout);if(opening==='outpost'){this.spawn('extractor',team,this.oil.find(o=>o.homeTeam===team)??this.oil[team]);this.spawn('factory',team,layout.factory);this.spawn('tank',team,layout.tank);}continue;}
   const p=this.spawnLocations[team],s=playerCount===2?(team?1:-1):1;this.spawn('hq',team,p);
   this.spawn('builder',team,{x:p.x-s*3,z:10});this.spawn('builder',team,{x:p.x+s,z:12});this.spawn('scout',team,{x:p.x-s*8,z:13});
   if(opening==='outpost'){this.spawn('extractor',team,this.oil[team]);this.spawn('factory',team,{x:p.x-s*7,z:5});this.spawn('tank',team,{x:p.x-s*10,z:10});}
  }
  this.frontlineSites=createFrontlineSites(this);
  configureVictory(this,victoryMode);
  if(hasStraits(this))this.wrecks=initialSalvage();
  prepareCrossings(this);
  if(campaignId!==null)initializeCampaign(this,campaignId);
 }
 spawn(kind,team,point,{construction=false}={}){
  const d=Object.hasOwn(ENTITIES,kind)?ENTITIES[kind]:null;if(!d)throw new Error('未知单位');
  const u={id:this.nextId++,kind,team,x:point.x,z:point.z,hp:d.hp,shield:d.shield??0,lastHitAt:-100,cooldown:0,heading:team?-Math.PI/2:Math.PI/2,goal:null,hold:true,markedUntil:0,markedBy:-1,burnUntil:0,burnBy:-1,slowUntil:0,slowFactor:1,shieldDisabledUntil:0,stillFor:0,chargeTarget:null,chargeReadyAt:0,charging:false,cargo:0,mining:false,moving:false,level:1,buildRemaining:construction?d.buildTime:0,queue:[],upgrade:null,refit:null,buildJobs:[],rally:null};
  u.orderQueue=[];if(d.mineRate||d.repair)u.hold=false;this.units.push(u);if(d.structure)this.invalidateNavigation();return u;
 }
 invalidateNavigation(){if(this.navigationCache)this.navigationCache.valid=false;}
 obstaclesUnchanged(obstacles){
  let i=0;
  for(const u of this.units)if(u.hp>0&&ENTITIES[u.kind].structure){
   const o=obstacles[i++];
   if(!o||u.id!==o.id||u.x!==o.x||u.z!==o.z||ENTITIES[u.kind].radius!==o.radius)return false;
  }
  let id=-1;
  for(const p of this.frontlineSites??[]){
   const o=obstacles[i++];
   if(!o||o.id!==id--||o.x!==p.x||o.z!==p.z||o.radius!==2.7)return false;
  }
  return i===obstacles.length;
 }
 navigationObstacles(){
  const previous=this.navigationCache;
  if(previous?.valid&&previous.time===this.time&&previous.unitCount===this.units.length&&previous.world===this.world&&previous.terrain===this.world.terrain&&previous.terrainVersion===this.world.topologyVersion)return previous;
  const w=this.world,terrainSignature=`${w.mapId??'legacy'}:${w.topologyVersion??0}:${w.layoutRevision}:${w.cols},${w.rows},${w.cellSize}:${w.minX},${w.maxX},${w.minZ},${w.maxZ},${w.coastZ},${w.waterMaxZ}`;
  const sameTerrain=previous?.world===w&&previous.terrain===w.terrain&&previous.terrainSignature===terrainSignature;
  if(sameTerrain&&this.obstaclesUnchanged(previous.obstacles)){
   previous.time=this.time;previous.unitCount=this.units.length;previous.valid=true;return previous;
  }
  // Only a real topology change needs a new copy of the building geometry.
  const obstacles=[];for(const u of this.units){const d=ENTITIES[u.kind];if(u.hp>0&&d.structure)obstacles.push({id:u.id,x:u.x,z:u.z,radius:d.radius});}
  for(const [index,site]of (this.frontlineSites??[]).entries())obstacles.push({id:-index-1,x:site.x,z:site.z,radius:2.7});
  if(sameTerrain&&usesArchipelagoRoutes(w))invalidateChangedLegs(this.units,previous,obstacles);
  else if(previous)for(const u of this.units)u.route=null;
  return this.navigationCache={valid:true,time:this.time,unitCount:this.units.length,terrainSignature,world:w,terrain:w.terrain,terrainVersion:w.topologyVersion,routeKey:obstacles.map(o=>o.id).join(','),obstacles,routes:new Map(),grids:new Map(),edges:sameTerrain?previous.edges:new Map(),regions:sameTerrain?previous.regions:new Map(),workspace:w.terrain&&previous?.workspace?.matches(w)?previous.workspace:undefined,searches:0,cacheHits:0};
 }
 navigationRoute(u,goal,cache){
  if(usesArchipelagoRoutes(this.world))return archipelagoRoute(this.world,u,goal,cache,statsFor(u).mobility,this.navigationClearance(u.kind));
  // Exact endpoints preserve the deterministic route choice. This also caches
  // failed searches, so an immobile unit does not run A* on the same request.
  const mobility=statsFor(u).mobility,clearance=this.navigationClearance(u.kind),gridKey=this.world.terrain?`${mobility}:${clearance}`:mobility,key=`${gridKey}:${u.x},${u.z}:${goal.x},${goal.z}`;
  let path=cache.routes.get(key);
  if(path){cache.cacheHits++;cache.routes.delete(key);cache.routes.set(key,path);}
  else{cache.searches++;if(this.world.terrain&&cache.workspace===undefined)cache.workspace=createNavigationWorkspace(this.world);let grid=cache.grids.get(gridKey);if(!grid){grid=createNavigationField(cache.workspace);cache.grids.set(gridKey,grid);}let edges=cache.edges.get(gridKey);if(!edges){edges=createNavigationField(cache.workspace,true);cache.edges.set(gridKey,edges);}path=terrainConnected(this.world,u,goal,mobility,cache.regions)?findRoute(u,goal,cache.obstacles,p=>this.isAccessible(u.kind,p),grid,this.world.terrain?{step:2,maxVisits:90000,workspace:cache.workspace,edgeValidity:edges,segmentClear:(a,b)=>terrainLineClear(this.world,a,b,mobility,clearance)}:{}):[];cache.routes.set(key,path);if(cache.routes.size>512)cache.routes.delete(cache.routes.keys().next().value);}
  return path.map(p=>({...p}));
 }
 damage(source,target,value,options){const wasAlive=target.hp>0,amount=super.damage(source,target,value,options);if(wasAlive&&target.hp<=0&&ENTITIES[target.kind].structure)this.invalidateNavigation();return amount;}
 navigationClearance(kind){return ENTITIES[kind].structure?0:Math.min(.65,ENTITIES[kind].radius??.4);}
 isAccessible(kind,p){if(this.world?.terrain)return terrainPassable(this.world,p,ENTITIES[kind].mobility??'ground',this.navigationClearance(kind));return super.isAccessible(kind,p);}
 canSeparate(u,p){
  if(!this.isAccessible(u.kind,p))return false;
  if(!usesArchipelagoRoutes(this.world)||ENTITIES[u.kind].category==='air')return true;
  const nav=this.navigationObstacles(),origin=nav.origins?.get(u),mobility=statsFor(u).mobility,radius=this.navigationClearance(u.kind);
  if(!clearShortStep(nav,u,p)||!terrainLineClear(this.world,u,p,mobility,radius))return false;
  // The renderer interpolates the chord from the start of the tick. Check it
  // too when separation adds a second impulse beside a bank or pier.
  return origin?.time!==this.time||(clearShortStep(nav,origin,p)&&terrainLineClear(this.world,origin,p,mobility,radius));
 }
 project(kind,point){
  const d=ENTITIES[kind],clearance=this.navigationClearance(kind),radius=2.7+clearance+.8;
  let destination=point;
  if(d.category!=='air'&&d.category!=='naval')for(const site of this.frontlineSites??[]){
   if(Math.abs(destination.x-site.x)>=radius||Math.abs(destination.z-site.z)>=radius)continue;
   const length=dist(destination,site);
   if(length<radius)destination={x:site.x+(length?(destination.x-site.x)/length*radius:0),z:site.z+(length?(destination.z-site.z)/length*radius:radius)};
  }
  if(this.world?.terrain)return nearestTerrainPoint(this.world,destination,d.mobility??'ground',Infinity,clearance);
  const w=this.world??{minX:-39,maxX:39,minZ:-25,maxZ:26,coastZ:-11.5,waterMaxZ:-13.8};let z=clamp(destination.z,w.minZ,w.maxZ-1);if(d.mobility==='naval')z=clamp(z,w.minZ+1,w.waterMaxZ);else if(d.mobility==='ground')z=clamp(z,w.coastZ+1.5,w.maxZ-2);return{x:clamp(destination.x,w.minX+1,w.maxX-1),z};
 }
 income(team){return this.units.filter(u=>u.team===team&&this.finished(u)&&ENTITIES[u.kind].income).reduce((n,u)=>n+statsFor(u).income[u.level-1],0);}
 population(team){return this.units.filter(u=>u.team===team&&u.hp>0&&!ENTITIES[u.kind].structure).length;}
 isOwned(u,team=0){return u&&u.team===team&&u.hp>0&&ENTITIES[u.kind].structure;}
 finished(u){return u&&u.hp>0&&u.buildRemaining<=0;}
 tech(team,kind){return this.units.filter(u=>u.team===team&&u.kind===kind&&this.finished(u)).reduce((max,u)=>Math.max(max,u.level),0);}
 buildRequirement(kind,team=0){
  const d=Object.hasOwn(BUILDING_BY_ID,kind)?BUILDING_BY_ID[kind]:null;if(!d||kind==='hq')return '不能建造此设施';
  if(d.requiresHQ&&this.tech(team,'hq')<d.requiresHQ)return `需要总部 T${d.requiresHQ}`;
  if(d.requiresLab&&this.tech(team,'lab')<d.requiresLab)return `需要研究院 ${d.requiresLab} 级`;
  if(!this.units.some(u=>u.team===team&&u.hp>0&&statsFor(u).builder))return '需要工程建造车，可在总部生产筑巢';
  return '';
 }
 placement(kind,point,team=0){
  const d=BUILDING_BY_ID[kind];const bad=reason=>({ok:false,reason,point});
  if(this.result||this.eliminated.includes(team))return bad('战斗已经结束');const req=this.buildRequirement(kind,team);if(req)return bad(req);
  if(!Number.isFinite(point.x)||!Number.isFinite(point.z))return bad('无效位置');
  point={x:Math.round(point.x*2)/2,z:Math.round(point.z*2)/2};
  if(kind==='extractor'){const node=[...this.oil].sort((a,b)=>dist(a,point)-dist(b,point))[0];if(dist(node,point)>3)return bad('抽取仪必须建在六边形油井上');point={x:node.x,z:node.z};}
  if(this.world.terrain){if(!buildableGround(this.world,point,d.radius+.4))return bad('建筑需要完整的陆地地基，不能建在水面、岩壁、熔岩或桥梁上');const height=terrainElevation(this.world,point,'ground');for(let i=0;i<8;i++){const a=i*Math.PI/4,p={x:point.x+Math.cos(a)*d.radius,z:point.z+Math.sin(a)*d.radius};if(Math.abs(terrainElevation(this.world,p,'ground')-height)>.12)return bad('建筑需要平坦地基，请避开桥头坡道');}const shoreRange=Math.max(12,(this.world.cellSize??4)*2);if(d.shore&&!shorePoint(this.world,point,shoreRange))return bad('船坞必须建在距离可航水域 12 米内的陆岸');}
  else {if(point.x-d.radius<this.world.minX||point.x+d.radius>this.world.maxX||point.z+d.radius>this.world.maxZ||point.z-d.radius<this.world.coastZ)return bad('请建在陆地范围内');
  if(d.shore&&Math.abs(point.z-(this.world.coastZ+3))>1)return bad('船坞必须建在海岸金色标线附近');}
  if(this.units.some(u=>u.hp>0&&ENTITIES[u.kind].structure&&dist(u,point)<ENTITIES[u.kind].radius+d.radius+.7))return bad('与现有建筑重叠');
  if(kind!=='extractor'&&this.oil.some(n=>dist(n,point)<d.radius+2))return bad('请为油井保留抽取仪位置');
  if(this.frontlineSites?.some(site=>dist(site,point)<d.radius+3))return bad('请为前线中继站保留驻守区域');
  if(this.wallet[team]<d.cost)return bad(`资金不足，还需 ${Math.ceil(d.cost-this.wallet[team])}`);
  if(!this.units.some(u=>u.team===team&&canReachConstruction(this,u,kind,point)))return bad('没有工程车能到达此处施工；请清理通路或运输工程车');
  return {ok:true,reason:'位置有效，左键派工程车施工',point};
 }
 pay(team,amount){this.wallet[team]-=amount;this.spent[team]+=amount;}
 build(kind,point,team=0){const check=this.placement(kind,point,team);if(!check.ok)return check;this.pay(team,ENTITIES[kind].cost);const unit=this.spawn(kind,team,check.point,{construction:true});this.assignBuilder(unit.id,team);return {...check,unit};}
 assignBuilder(id,team=0,builderId=null){
  const site=this.units.find(u=>u.id===id);if(this.result||!this.isOwned(site,team)||site.buildRemaining<=0)return{ok:false,reason:'请选择己方未完工建筑'};
  const builders=this.units.filter(u=>u.team===team&&u.hp>0&&statsFor(u).builder&&(!builderId||u.id===builderId)&&!u.buildJobs.includes(id)&&canReachConstruction(this,u,site.kind,site));
  builders.sort((a,b)=>a.buildJobs.length-b.buildJobs.length||dist(a,site)-dist(b,site)||a.id-b.id);
  const u=builders[0];if(!u)return{ok:false,reason:'没有可分配的工程车；总部可生产筑巢'};
  clearUnitOrders(u,{tasks:false});u.reclaimJob=null;u.buildJobs.push(id);u.goal=null;u.hold=false;u.route=null;return{ok:true,unit:u};
 }
 buildReach(builder,site){return statsFor(builder).buildRange??ENTITIES[site.kind].radius+1.7;}
 constructionStatus(site){
  const guarding=u=>!u.buildJobs?.length&&u.orderQueue?.[0]?.type==='guard'&&u.orderQueue[0].targetId===site.id;
  const workers=this.units.filter(u=>u.hp>0&&!u.embarkedIn&&(u.buildJobs?.includes(site.id)||guarding(u))&&areAllied(this,u.team,site.team)&&statsFor(u).builder);
  const active=workers.filter(u=>(u.buildJobs?.[0]===site.id||guarding(u))&&!u.goal&&!u.refit&&!u.moduleJob&&!u.deployJob&&!(u.empUntil>this.time)&&dist(u,site)<=this.buildReach(u,site));
  if(!active.length&&workers.length&&usesArchipelagoRoutes(this.world)){
   const traveling=workers.filter(u=>guarding(u)||u.buildJobs?.[0]===site.id);
   const label=!traveling.length?'等待工程车完成前序任务':traveling.every(u=>u.approachKey==='blocked:'+site.id)?'施工道路受阻，请清理通路或更换工程车':'工程车正在前往工地';
   return {assigned:workers.length,active:0,label};
  }
  return {assigned:workers.length,active:active.length,label:active.length?`${active.length} 辆到场施工`:workers.length?'工程车赶往 / 等待前序工程':'已暂停 · 需要工程车接替'};
 }
 productionCheck(id,kind,team=0){
  const u=this.units.find(u=>u.id===id),d=BY_ID[kind];if(this.result||this.eliminated.includes(team))return '战斗已经结束';if(!u||u.team!==team||!this.finished(u)||u.embarkedIn||!isFactory(statsFor(u)))return '请选择己方已完工的生产设施';
  const facility=statsFor(u);if(!canProduce(facility,d))return '此建筑不能生产该兵种';if(d.tier>(facility.productionTier??u.level))return `需要将此工厂升至 T${d.tier}`;
  if(facility.requiresLab&&this.tech(team,'lab')<facility.requiresLab)return '实验许可中断：需要研究院 III 级';
  if(d.requiresExperimental&&!this.tech(team,'experimental'))return '需要已完工的实验工程中心许可';
  if(facility.carrierDrones&&this.units.filter(v=>v.hp>0&&v.carrierId===u.id).length+u.queue.length>=facility.carrierDrones)return '舰载机位已满';
  if(u.recycleJob||u.refit||u.moduleJob||u.deployJob)return '生产平台正在整备';
  if(u.autoRefit>1){if(!REFITS[kind])return '此兵种不支持自动改装';if(this.tech(team,'lab')<(u.autoRefit===3?3:1))return '自动改装需要对应研究院等级';const probe={kind,team,level:u.autoRefit-1};if(!this.serviceFacilities(probe).length)return '自动改装需要对应等级的整备设施';}
  if(u.upgrade)return '工厂正在升级，完成后可继续下单';if(u.queue.length>=QUEUE_CAP)return '生产队列已满（8 个）';
  const queued=this.units.filter(v=>v.team===team&&v.hp>0).reduce((n,v)=>n+v.queue.length,0);if(this.population(team)+queued>=UNIT_CAP)return '已达到 60 单位人口上限（含队列）';const refitCost=u.autoRefit>1?REFITS[kind].cost.slice(0,u.autoRefit-1).reduce((a,b)=>a+b,0):0;if(this.wallet[team]<d.cost+refitCost)return '资金不足';return '';
 }
 enqueue(id,kind,team=0){const reason=this.productionCheck(id,kind,team);if(reason)return{ok:false,reason};const u=this.units.find(u=>u.id===id),d=BY_ID[kind],prepaidRefits=u.autoRefit>1?REFITS[kind].cost.slice(0,u.autoRefit-1):[],cost=d.cost+prepaidRefits.reduce((a,b)=>a+b,0);this.pay(team,cost);u.queue.push({kind,remaining:productionTime(d),total:productionTime(d),cost,baseCost:d.cost,refitTarget:u.autoRefit??1,prepaidRefits});return{ok:true,cost};}
 cancelQueue(id,index,team=0){const u=this.units.find(u=>u.id===id);if(this.result||!u||u.team!==team||u.hp<=0||!Number.isInteger(index)||!u.queue[index])return{ok:false};const [job]=u.queue.splice(index,1);this.wallet[team]+=job.cost;this.spent[team]-=job.cost;return{ok:true};}
 upgradeCheck(id,team=0){
  const u=this.units.find(u=>u.id===id);if(this.result)return '战斗已经结束';if(!this.isOwned(u,team)||!this.finished(u))return '建筑尚未完工';
  const d=ENTITIES[u.kind],next=u.level+1;if(!d.upgradeCost||next>3)return '此设施已完成全部升级';if(u.upgrade)return '正在升级';if(u.queue.length)return '请先完成或取消生产队列';
  if(u.kind==='hq'){if(next===3&&this.tech(team,'lab')<2)return '需要研究院 II 级';}
  else if(u.kind==='extractor'){if(next===3&&this.tech(team,'hq')<2)return '需要总部 T2';}
  else if(u.kind==='lab'){if(this.tech(team,'hq')<(next===2?2:3))return `需要总部 T${next===2?2:3}`;}
  else if(this.tech(team,'hq')<next)return `需要总部 T${next}`;
  if(this.wallet[team]<d.upgradeCost[u.level-1])return '升级资金不足';return '';
 }
 upgradeBuilding(id,team=0){const reason=this.upgradeCheck(id,team);if(reason)return{ok:false,reason};const u=this.units.find(u=>u.id===id),d=ENTITIES[u.kind],total=d.upgradeTime[u.level-1];this.pay(team,d.upgradeCost[u.level-1]);u.upgrade={remaining:total,total};return{ok:true};}
 completeUpgrade(u){
  const old=statsFor(u),ratio=u.hp/old.hp,shieldRatio=old.shield?(u.shield??0)/old.shield:0;
  u.level++;const d=statsFor(u);u.hp=d.hp*ratio;u.shield=(d.shield??0)*shieldRatio;
  // Preserve wounds, status and cooldown: upgrading is never a free repair/reset.
 }
 serviceKind(u){const d=statsFor(u);return REFITS[u.kind]?.facility??(d.experimental||['bastion','mobile_fortress'].includes(u.kind)?'experimental':d.category==='air'?'airfield':d.category==='naval'?'shipyard':'repair_bay');}
 serviceFacilities(u){const kind=this.serviceKind(u);return this.units.filter(b=>b.team===u.team&&b.kind===kind&&this.finished(b)&&b.level>=u.level);}
 refitCheck(id,team=0,{ignoreFunds=false}={}){
  const u=this.units.find(u=>u.id===id);if(this.result||this.eliminated.includes(team))return '战斗已经结束';if(!u||u.team!==team||u.hp<=0||!REFITS[u.kind])return '此兵种尚未开放个体改装';
  if(u.level>=3)return '已完成 Mk III 改装';if(u.refit)return '已在改装队列中';if(u.embarkedIn||u.recycleJob||u.moduleJob||u.deployJob||u.queue.length)return '请先完成当前任务或卸载单位';
  const needed=u.level===1?1:3;if(this.tech(team,'lab')<needed)return `需要研究院 ${needed===1?'I':'III'} 级`;
  if(!this.serviceFacilities(u).length)return `需要 ${u.level} 级${ENTITIES[this.serviceKind(u)].name}`;
  if(!ignoreFunds&&!u.prepaidRefits?.[u.level-1]&&this.wallet[team]<REFITS[u.kind].cost[u.level-1])return '改装资金不足';return '';
 }
 refitUnit(id,team=0){
  const reason=this.refitCheck(id,team);if(reason)return{ok:false,reason};const u=this.units.find(u=>u.id===id),r=REFITS[u.kind];
  const bay=this.serviceFacilities(u).sort((a,b)=>dist(u,a)-dist(u,b)||a.id-b.id)[0];
  const total=r.time[u.level-1],cost=r.cost[u.level-1];if(u.prepaidRefits?.[u.level-1])u.prepaidRefits[u.level-1]=0;else this.pay(team,cost);u.refit={remaining:total,total,cost,facilityId:bay.id,pausedReason:'前往整备站',previousHold:u.hold,previousGoal:u.goal?{...u.goal}:null};u.goal=null;u.hold=true;u.moving=false;return{ok:true};
 }
 quoteRefit(ids,team=0){
  if(!Array.isArray(ids))return{ok:false,reason:'无效单位名单',eligible:[],excluded:[],cost:0};const unique=[...new Set(ids)],eligible=[],excluded=[];let cost=0;
  for(const id of unique){const reason=this.refitCheck(id,team,{ignoreFunds:true});if(reason){excluded.push({id,reason});continue;}const u=this.units.find(u=>u.id===id),price=REFITS[u.kind].cost[u.level-1];eligible.push({id,cost:price,level:u.level+1});cost+=price;}
  return{ok:eligible.length>0&&this.wallet[team]>=cost,eligible,excluded,cost,reason:!eligible.length?'没有可改装单位':this.wallet[team]<cost?'批量改装资金不足':''};
 }
 refitBatch(ids,team=0){const quote=this.quoteRefit(ids,team);if(!quote.ok)return quote;for(const u of quote.eligible)this.refitUnit(u.id,team);return{...quote,ok:true};}
 setAutoRefit(id,level,team=0){const u=this.units.find(u=>u.id===id);if(!u||u.team!==team||!this.finished(u)||!isFactory(statsFor(u))||![1,2,3].includes(level))return{ok:false,reason:'无效生产设施或改装等级'};u.autoRefit=level;return{ok:true};}
 cancelRefit(id,team=0){
  const u=this.units.find(u=>u.id===id);if(this.result||!u||u.team!==team||u.hp<=0)return{ok:false};
  const job=u.refit,prepaid=(u.prepaidRefits??[]).reduce((a,b)=>a+b,0);if(!job&&!(prepaid>0)&&!(u.autoRefitTarget>u.level))return{ok:false};
  const refund=(job?Math.floor(job.cost*job.remaining/job.total):0)+prepaid;this.wallet[team]+=refund;this.spent[team]-=refund;
  // A pending factory order may not have reached an available service facility.
  // Only an active refit took control of movement; otherwise preserve its rally.
  if(job){u.hold=job.previousHold;u.goal=job.previousGoal;u.route=null;u.moving=false;}
  u.prepaidRefits=[];u.refit=null;u.autoRefitTarget=null;u.autoRefitReason='';return{ok:true,refund};
 }

 approach(u,target,extra=1.15){
  const radius=ENTITIES[target.kind].radius+extra,base=Math.atan2(u.z-target.z,u.x-target.x);
  const obstacles=this.navigationObstacles().obstacles;
  const key=`${target.id}:${extra}`,valid=p=>p&&this.isAccessible(u.kind,p)&&obstacles.every(b=>dist(p,b)>b.radius+.7);
  if(u.approachKey===key&&valid(u.approachPoint))return u.approachPoint;
  for(const offset of [0,.5,-.5,1,-1,1.5,-1.5,2,-2,Math.PI]){const a=base+offset,p={x:target.x+Math.cos(a)*radius,z:target.z+Math.sin(a)*radius};if(valid(p)){u.approachKey=key;u.approachPoint=p;return p;}}
  return null;
 }
 deliveryPoint(team){
  const base=this.bases[team];
  if(!usesArchipelagoRoutes(this.world))return base;
  const nav=this.navigationObstacles();
  nav.deliveries??=new Map();
  if(nav.deliveries.has(team))return nav.deliveries.get(team);
  const hq=this.spawnLocations[team];
  // A player may have built a tower over the default drop-off point.
  for(let i=0;i<16;i++){
   const a=i*Math.PI/8,p=i?{x:hq.x+5*Math.sin(a),z:hq.z+5*Math.cos(a)}:base;
   if(this.isAccessible('miner',p)&&nav.obstacles.every(o=>dist(p,o)>o.radius+1.1)){
    nav.deliveries.set(team,p);return p;
   }
  }
  return base;
 }
 serviceRange(bay){return Math.max(7,statsFor(bay).serviceRange??statsFor(bay).range??7)-.5;}
 handleTask(u,dt,profile){
  if(u.refit){
   const job=u.refit,bay=this.spatial?.byId.get(job.facilityId)??this.units.find(b=>b.id===job.facilityId);
   if(!this.finished(bay)){job.pausedReason='整备站损毁 · 可取消返还未用费用';return true;}
   if(dist(u,bay)>this.serviceRange(bay)){job.pausedReason='前往整备站';const p=this.approach(u,bay,2);if(p)this.move(u,p,dt);return true;}
   if(this.time-u.lastHitAt<3){job.pausedReason='受到攻击 · 等待安全';return true;}
   if(this.time-bay.lastHitAt<3||bay.upgrade){job.pausedReason='整备站受击或升级中';return true;}
   // Count only earlier arrivals by the existing ID tie-break. A finished
   // job can release a slot to the next vehicle in the very same tick.
   let ahead=0;const radius=this.serviceRange(bay);
   for(const v of this.units){
    if(v.id>=u.id||v.hp<=0||v.refit?.facilityId!==bay.id||dist(v,bay)>radius)continue;
    if(++ahead>=bay.level){job.pausedReason='等候空闲工位';return true;}
   }
   job.pausedReason='正在更换组件';job.remaining=Math.max(0,job.remaining-dt);
   if(Math.floor(this.time*5)!==Math.floor((this.time-dt)*5))this.events.push({type:'repair',source:bay.id,target:u.id,from:{x:bay.x,z:bay.z},to:{x:u.x,z:u.z},fx:'repair'});
   if(job.remaining<=0){this.completeUpgrade(u);u.hold=job.previousHold;u.goal=job.previousGoal;u.refit=null;}
   return true;
  }
  const role=profile??statsFor(u);
  // Old snapshots used attackGoal for automatic advance. Migrate it lazily so
  // loading them preserves intent while new commands use the general queue.
  if(u.attackGoal&&!u.orderQueue?.length){u.orderQueue=[{type:'attackMove',point:{x:u.attackGoal.x,z:u.attackGoal.z}}];u.attackGoal=null;}
  while(role.builder&&u.buildJobs.length){const target=this.spatial?.byId.get(u.buildJobs[0])??this.units.find(b=>b.id===u.buildJobs[0]);if(!target||target.hp<=0||target.buildRemaining<=0){u.buildJobs.shift();continue;}
   if(dist(u,target)>this.buildReach(u,target)){
    if(!usesArchipelagoRoutes(this.world)){
     const p=this.approach(u,target);if(p)this.move(u,p,dt,.15);
     return true;
    }
    // Check this tick's buildings before reusing the previous standing point.
    this.navigationObstacles();
    const key='build:'+target.id;
    if(u.approachKey!==key||!u.approachPoint||!u.route?.length){
     u.approachPoint=constructionPosition(this,u,target.kind,target);
     u.approachKey=u.approachPoint?key:'blocked:'+target.id;
     if(!u.approachPoint){
      // Keep paid work, but don't strand all later jobs behind it.
      const replacement=this.units.find(b=>b.team===u.team&&b.id!==u.id&&!b.buildJobs?.length&&
       !b.orderQueue?.length&&canReachConstruction(this,b,target.kind,target));
      if(replacement&&this.assignBuilder(target.id,u.team,replacement.id).ok)u.buildJobs.shift();
      else if(u.buildJobs.length>1)u.buildJobs.push(u.buildJobs.shift());
      return true;
     }
    }
    this.move(u,u.approachPoint,dt,.15);
    return true;
   }
   const workers=this.constructionStatus(target).active||1;target.buildRemaining=Math.max(0,target.buildRemaining-dt*(statsFor(u).buildRate??1)/Math.sqrt(workers));
   u.mining=true;u.heading=Math.atan2(target.x-u.x,target.z-u.z);
   if(Math.floor(this.time*5)!==Math.floor((this.time-dt)*5))this.events.push({type:'repair',source:u.id,target:target.id,fx:'build',from:{x:u.x,z:u.z},to:{x:target.x,z:target.z}});
   return true;
  }
  return tickUnitOrders(this,u,dt,role);
 }
 order(ids,point,team=0,options={}){return issueUnitOrder(this,'move',{ids,point,...options},team);}
 attackMove(ids,point,team=0,options={}){return issueUnitOrder(this,'attackMove',{ids,point,...options},team);}
 attackTarget(ids,targetId,team=0,options={}){return issueUnitOrder(this,'attack',{ids,targetId,...options},team);}
 patrol(ids,points,team=0,options={}){return issueUnitOrder(this,'patrol',{ids,points,...options},team);}
 guard(ids,targetId,team=0,options={}){return issueUnitOrder(this,'guard',{ids,targetId,...options},team);}
 stop(ids,team=0){if(this.result)return{ok:false};return stopUnitOrders(this,ids,team);}
 resume(ids,team=0){
  if(this.result)return{ok:false};if(!Array.isArray(ids)||ids.some(id=>!this.units.some(u=>u.id===id&&u.hp>0&&canControl(this,team,u.team))))return{ok:false,reason:'不能指挥此单位'};let count=0;
  for(const u of this.units)if(ids.includes(u.id)&&!ENTITIES[u.kind].structure&&!statsFor(u).builder){const target=this.spawnLocations.map((p,t)=>({...p,team:t})).filter(p=>!areAllied(this,u.team,p.team)&&!this.eliminated.includes(p.team)).sort((a,b)=>dist(u,a)-dist(u,b))[0];if(target&&this.attackMove([u.id],target,team).ok)count++;}
  return{ok:true,count};
 }

 move(u,goal,dt,stop=.2){
  const d=statsFor(u);if(d.structure)return true;
  const target=goal;
  goal=this.project(u.kind,goal);
  const distance=dist(u,goal);if(distance<=stop)return true;
  if(d.mobility==='ground'||d.mobility==='hover'||(this.world.terrain&&d.mobility==='naval')){
   const navigation=this.navigationObstacles(),obstacles=navigation.obstacles;
   if(usesArchipelagoRoutes(this.world)){
    const tracking=Number.isSafeInteger(target.id)&&target.kind&&!ENTITIES[target.kind]?.structure;
    const key='isles:'+d.mobility+':'+(tracking?'follow:'+target.id:goal.x+','+goal.z);
    // A moving escort target should not take a planning slot every tick.
    // Replan at close range or after the target has crossed a whole cell.
    const shifted=tracking&&u.routeKey===key&&(!u.route?.length||
     dist(u.route.at(-1),goal)>(distance>64?8:1));
    if(u.routeKey!==key||!u.route||shifted){
     if(distance>64&&!reserveRoute(this,u,navigation))return false;
     u.routeKey=key;
     u.route=this.navigationRoute(u,goal,navigation);
    }
    if(!u.route.length)return false;
    // Units in a column need not all touch one exact corner. Skip a bend
    // only if the new leg clears both the bank and every building.
    const radius=this.navigationClearance(u.kind);
    while(u.route.length>1&&dist(u,u.route[0])<2.8&&clearRoute(u,u.route[1],obstacles,.65)&&
      terrainLineClear(this.world,u,u.route[1],d.mobility,radius))u.route.shift();
    const next=u.route[0],last=u.route.length===1;
    // The final point may already be several metres from a building's
    // centre. Count that offset toward the requested firing / repair range.
    const remaining=last?Math.max(0,stop-dist(next,target)):0;
    const length=dist(u,next),fraction=length?Math.min(Math.max(0,length-remaining),d.speed*dt)/length:0;
    const step={x:u.x+(next.x-u.x)*fraction,z:u.z+(next.z-u.z)*fraction};
    if(!clearShortStep(navigation,u,step)||!terrainLineClear(this.world,u,step,d.mobility,radius)){
     u.route=null;
     return false;
    }
    navigation.origins??=new WeakMap();
    navigation.origins.set(u,{x:u.x,z:u.z,time:this.time});
    super.move(u,next,dt,remaining,d,true);
    if(dist(u,next)<=remaining+1e-7){
     u.route.shift();
     if(last){u.route=null;return true;}
    }
    return false;
   }
   if(!clearRoute(u,goal,obstacles)||(this.world.terrain&&!terrainLineClear(this.world,u,goal,d.mobility,this.navigationClearance(u.kind)))){
    const key=`${Math.round(goal.x)},${Math.round(goal.z)}:${navigation.routeKey}`;
    if(u.routeKey!==key||!u.route?.length){u.routeKey=key;const waypoint=!this.world.terrain&&distance>65?{x:u.x+(goal.x-u.x)*65/distance,z:u.z+(goal.z-u.z)*65/distance}:goal;u.route=this.navigationRoute(u,waypoint,navigation);}
    while(u.route?.length&&dist(u,u.route[0])<.35)u.route.shift();
    if(!u.route?.length)return dist(u,goal)<Math.max(stop,.4);
    super.move(u,u.route[0],dt,.05,d);return false;
   }
  }
  u.route=null;return super.move(u,goal,dt,stop,d,true);
 }
 spawnPoint(factory,kind){const d=BY_ID[kind],shoreRange=Math.max(16,(this.world.cellSize??4)*2.5),center=d.category==='naval'?(this.world.terrain?shorePoint(this.world,factory,shoreRange):{x:factory.x,z:this.world.waterMaxZ-2.2}):factory;
  if(!center)return null;
  const lanes=usesArchipelagoRoutes(this.world)&&d.mobility==='ground'?this.navigationObstacles().obstacles:null;
  const heading=hasValleyCompound(this.world)&&factory.kind==='factory'&&d.category!=='naval'?Math.PI/2:0;
  for(let ring=0;ring<5;ring++)for(let i=0;i<12;i++){
   const angle=i*Math.PI/6+heading,p=this.project(kind,{x:center.x+Math.cos(angle)*(4+ring),z:center.z+Math.sin(angle)*(4+ring)});
   if(!this.isAccessible(kind,p)||dist(p,center)>=14)continue;
   if(lanes&&!hasExitLane(this.world,p,lanes,d.mobility,this.navigationClearance(kind)))continue;
   if(this.units.every(u=>u.hp<=0||domain(u.kind)!==domain(kind)||dist(u,p)>(ENTITIES[u.kind].radius+d.radius)*.85))return p;
  }
  return null;
 }
 runAI(team=1){return runStrategicAI(this,team);}
 runSlotAI(team){return runStrategicAI(this,team);}

 tick(dt){
  if(this.paused||this.result||!Number.isFinite(dt)||dt<=0)return;dt=Math.min(dt,.1);const bankBefore=[...this.banked];
  for(const u of this.units){
   if(u.hp<=0){
    // The roster retains losses for event lookups and deterministic saves.
    // Clear pending work once, not once per casualty per simulation step.
    if(u.queue.length)u.queue.length=0;
    if(u.upgrade!==null)u.upgrade=null;
    if(u.refit!==null)u.refit=null;
    if(u.buildJobs.length)u.buildJobs.length=0;
    if(!u.orderQueue||u.orderQueue.length)u.orderQueue=[];
    continue;
   }
   const definition=ENTITIES[u.kind];if((!definition.structure&&!definition.mobileProduction&&!definition.mobileFactory)||u.buildRemaining>0||u.refit||u.moduleJob||u.embarkedIn)continue;
   const d=statsFor(u);
   if(!d.structure&&(u.goal||u.moving||(u.stillFor??0)<(d.deploy??1)))continue;
   if(d.income){const amount=d.income[u.level-1]*dt;this.wallet[u.team]+=amount;this.earned[u.team]+=amount;}
   if(u.upgrade){u.upgrade.remaining-=dt;if(u.upgrade.remaining<=0){this.completeUpgrade(u);u.upgrade=null;}continue;}
   const job=u.queue[0];if(job){
    if(d.requiresLab&&this.tech(u.team,'lab')<d.requiresLab)continue;
    job.remaining=Math.max(0,job.remaining-dt*(d.productionSpeed??1));if(job.remaining===0){const p=this.spawnPoint(u,job.kind);if(p&&this.population(u.team)<UNIT_CAP){const recruit=this.spawn(job.kind,u.team,p);if(hasValleyCompound(this.world)&&u.kind==='factory')recruit.heading=Math.atan2(p.x-u.x,p.z-u.z);if(u.rally)recruit.goal=this.project(recruit.kind,u.rally);if(d.carrierDrones)recruit.carrierId=u.id;if(job.refitTarget>1){recruit.autoRefitTarget=job.refitTarget;recruit.prepaidRefits=[...job.prepaidRefits];}u.queue.shift();}}
   }
  }
  super.tick(dt);
  tickFrontlineSites(this,dt);
  if(this.straitVictory)tickStraitVictory(this,dt);
  tickCrossings(this);
  for(const u of this.units)if(u.hp>0&&u.autoRefitTarget>u.level&&!u.refit){const result=this.refitUnit(u.id,u.team);u.autoRefitReason=result.ok?'':result.reason;}
  for(const team of this.teams){const deposit=this.banked[team]-bankBefore[team];this.wallet[team]+=deposit;this.earned[team]+=deposit;}
  if(!this.result&&this.ai){
   if(!this.aiSchedule&&this.time>=this.nextAI){this.aiSchedule={teams:this.aiTeams.filter(team=>!this.eliminated.includes(team)),cursor:0,startedAt:this.time};this.nextAI=this.time+3;}
   if(this.aiSchedule){for(let slots=0;slots<2&&this.aiSchedule.cursor<this.aiSchedule.teams.length;slots++){const team=this.aiSchedule.teams[this.aiSchedule.cursor++];if(!this.eliminated.includes(team))this.runAI(team);}if(this.aiSchedule.cursor>=this.aiSchedule.teams.length)this.aiSchedule=null;}
  }
  if(this.campaignId)updateCampaign(this);
 }
 checkResult(){
  if(this.result&&this.straitVictory)return;
  if(this.campaignId){updateCampaign(this);return;}
  const headquarters=new Set();for(const u of this.units)if(u.kind==='hq'&&u.hp>0)headquarters.add(u.team);
  const alive=this.teams.filter(team=>headquarters.has(team));
  for(const team of this.teams)if(!alive.includes(team)&&!this.eliminated.includes(team)){this.eliminated.push(team);for(const u of this.units)if(u.team===team){u.hp=0;u.queue=[];u.refit=null;u.upgrade=null;u.orderQueue=[];}this.invalidateNavigation();this.events.push({type:'eliminated',team});}
  const alliances=new Set(alive.map(team=>allianceOf(this,team)));
  if(alliances.size<=1){this.winnerTeam=alive[0]??null;this.winnerAlliance=alive.length?allianceOf(this,alive[0]):null;this.result=alive.length===0?'draw':this.playerCount===2?(areAllied(this,alive[0],0)?'player':'enemy'):`team:${alive[0]}`;}
 }
}

const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.abs(p.x)<100000&&Math.abs(p.z)<100000;
export function executeCommand(sim,command,team=0){
 const fail=reason=>({ok:false,reason});if(!Number.isInteger(team)||!sim.teams.includes(team))return fail('无效玩家');if(!command||typeof command.type!=='string')return fail('无效命令');
 if(sim.result||sim.eliminated.includes(team))return fail('玩家已被淘汰或对局结束');const p=command.payload??{};if(!p||typeof p!=='object'||Array.isArray(p))return fail('无效参数');
 const ids=p.ids??(p.id===undefined?[]:[p.id]);if(!Array.isArray(ids)||ids.length>120||ids.some(id=>!Number.isInteger(id))||new Set(ids).size!==ids.length)return fail('无效或重复单位名单');
 const shared=['order','move','attackMove','attack','patrol','guard','follow','repair','stop','skipBridge','resume','controlGroup'].includes(command.type),owned=u=>u&&u.hp>0&&(shared?canControl(sim,team,u.team):u.team===team);
 if(ids.some(id=>!owned(sim.units.find(u=>u.id===id))))return fail('不能指挥其他玩家或已损毁的单位');
 if(p.id!==undefined&&!owned(sim.units.find(u=>u.id===p.id)))return fail('单位不属于此玩家');if(p.point!==undefined&&!validPoint(p.point))return fail('无效目标位置');
 switch(command.type){
  case 'order':case 'move':case 'attackMove':case 'attack':case 'patrol':case 'guard':case 'follow':case 'repair':return issueUnitOrder(sim,command.type,{...p,ids},team);
  case 'seaLift':return issueSeaLift(sim,{...p,ids},team);
  case 'skipBridge':return skipBridgeWait(sim,ids,team);
  case 'stop':return sim.stop(ids,team);case 'resume':return sim.resume(ids,team);
  case 'controlGroup':if(!Number.isInteger(p.slot)||p.slot<0||p.slot>9)return fail('编队编号须为 0—9');sim.controlGroups??={};sim.controlGroups[team]??=Array.from({length:10},()=>[]);sim.controlGroups[team][p.slot]=[...ids];return{ok:true,slot:p.slot,count:ids.length};
  case 'transferResources':case 'transfer':return transferResources(sim,team,p.toTeam,p.amount);
  case 'build':return validPoint(p.point)?sim.build(p.kind,p.point,team):fail('建筑位置无效');
  case 'assignBuilder':return sim.assignBuilder(p.id,team,p.builderId);
  case 'enqueue':case 'produce':return sim.enqueue(p.id,p.kind,team);
  case 'cancelQueue':return sim.cancelQueue(p.id,p.index,team);
  case 'upgrade':case 'upgradeBuilding':return sim.upgradeBuilding(p.id,team);
  case 'refit':case 'refitUnit':return sim.refitUnit(p.id,team);
  case 'refitBatch':return sim.refitBatch(ids,team);case 'quoteRefit':return sim.quoteRefit(ids,team);
  case 'cancelRefit':return sim.cancelRefit(p.id,team);case 'autoRefit':return sim.setAutoRefit(p.id,p.level,team);
  case 'pause':return fail('联机对局不支持客户端暂停');
  default:{const result=tacticalCommand(sim,command.type,p,team);if(result.ok&&['load','transportLoad','deploy','reclaim','recycle'].includes(command.type)){const affected=command.type==='load'||command.type==='transportLoad'?p.ids??p.unitIds??[]:[p.id??p.unitId];for(const u of sim.units)if(affected.includes(u.id)){u.orderQueue=[];u.attackGoal=null;u.route=null;u.targetId=null;}}return result;}
 }
}
