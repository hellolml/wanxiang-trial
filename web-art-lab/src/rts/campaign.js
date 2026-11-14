import {ENTITIES,statsFor} from './definitions.js';
import {buildableGround,shorePoint,terrainPassable} from './maps.js';

export const CAMPAIGNS=Object.freeze([
 Object.freeze({id:'oil-frontier',name:'油田立足',subtitle:'第一章 · 经济与护矿',mapId:'jade-plains',difficulty:'easy',duration:600,
  description:'接管一座前哨。建设第二座抽取仪，累计取得 3000 资源，击退两次袭扰。十分钟内完成任务，总部必须存活。',
  objectives:['同时拥有 2 座完工抽取仪','累计取得 3000 资源','击退两波袭扰并守住总部']}),
 Object.freeze({id:'river-defense',name:'河湾坚守',subtitle:'第二章 · 阵地与混编',mapId:'river-crossing',difficulty:'normal',duration:480,
  description:'敌军将沿河湾轮番推进。守住前沿指挥所 5 分钟，并清除五波装甲与航空敌军。前哨获得 1200 任务补给和一支守备队。',
  objectives:['前沿指挥所坚守 300 秒','击退 5 波敌军','总部与前沿指挥所均存活']}),
 Object.freeze({id:'island-offensive',name:'海陆联攻',subtitle:'第三章 · 联合攻势',mapId:'azure-islands',difficulty:'normal',duration:1200,
  description:'海军前进基地已经建成。使用二级陆军、航空与船坞发展军团，分别生产一支航空和舰艇力量，摧毁敌方总部。双方获得公开的 1800 补给与二级设施。',
  objectives:['生产至少 1 个航空作战单位','生产至少 1 艘作战舰艇','20 分钟内摧毁敌方总部']}),
]);
export const getCampaignDefinition=id=>CAMPAIGNS.find(c=>c.id===id)??null;

// Reinforcements are authored mission events, not skirmish AI cheats. Timers and
// the next-wave cursor live in the save; pausing or loading cannot duplicate them.
const WAVES={
 'oil-frontier':[
  {at:80,kinds:['scout','scout','tank']},
  {at:155,kinds:['tank','tank','scout','scout']}
 ],
 'river-defense':[
  {at:45,kinds:['tank','scout','scout']},
  {at:100,kinds:['tank','tank','antiair']},
  {at:155,kinds:['light_gunship','light_gunship','tank','tank']},
  {at:215,kinds:['heavy_tank','artillery','tank','antiair']},
  {at:275,kinds:['heavy_tank','tank','gunship','light_gunship','scout']}
 ],
 'island-offensive':[]
};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=u=>({x:u.x,z:u.z});
const alive=u=>u.hp>0;
const ready=u=>alive(u)&&!(u.buildRemaining>0);
function scenarioPoint(sim,kind,origin,{shore=false}={}){
 const d=ENTITIES[kind],candidates=[];
 for(let x=-64;x<=64;x+=4)for(let z=-64;z<=64;z+=4)candidates.push({x:origin.x+x,z:origin.z+z});
 candidates.sort((a,b)=>distance(a,origin)-distance(b,origin)||a.x-b.x||a.z-b.z);
 for(const p of candidates){
  if(d.structure?!buildableGround(sim.world,p,d.radius+.4):!sim.isAccessible(kind,p))continue;
  if(shore&&!shorePoint(sim.world,p,12))continue;
  if(sim.units.some(u=>alive(u)&&distance(p,u)<(ENTITIES[u.kind].radius??.65)+d.radius+.8))continue;
  if(d.structure&&kind!=='extractor'&&sim.oil.some(o=>distance(p,o)<d.radius+2))continue;
  return p;
 }
 throw new Error(`关卡布置失败：${kind} 没有合法落点`);
}
function scriptSpawn(sim,kind,team,origin,options){return sim.spawn(kind,team,scenarioPoint(sim,kind,origin,options));}
function grant(sim,team,amount){sim.wallet[team]+=amount;sim.earned[team]+=amount;sim.campaign.grants[team]=(sim.campaign.grants[team]??0)+amount;}
function tier(sim,u,level){while(u.level<level)sim.completeUpgrade(u);}
function announce(sim,message){sim.campaign.message=message;sim.events??=[];sim.events.push({type:'campaign',message,time:sim.time,team:0});}

export function initializeCampaign(sim,id){
 const def=getCampaignDefinition(id);if(!def)throw new Error('未知单机关卡');
 if(sim.campaign){if(sim.campaign.id!==id)throw new Error('不能在运行中的战局更换关卡');return sim.campaign;}
 if(sim.playerCount!==2||sim.mapId!==def.mapId)throw new Error('单机关卡地图或阵营数量不匹配');
 const headquarters=[0,1].map(team=>sim.units.find(u=>u.team===team&&u.kind==='hq'&&alive(u)));
 if(headquarters.some(h=>!h))throw new Error('单机关卡缺少总部');
 sim.campaignId=id;sim.aiDifficulty=def.difficulty;
 // Scenarios are always two opposing factions, independent of the room preset.
 sim.allianceIds=[0,1];sim.sharedControl=false;
 sim.campaign={version:1,id,status:'running',startedAt:sim.time,nextWave:0,waveIds:[],waveHistory:[],grants:{},headquarters:headquarters.map(h=>h.id),initialUnitId:sim.nextId,
  earnedBaseline:sim.earned[0],airProduced:false,navalProduced:false,deadline:def.duration,message:def.description,progress:null};
 const c=sim.campaign,home=headquarters[0],enemy=headquarters[1];
 const length=distance(home,enemy),direction={x:(enemy.x-home.x)/length,z:(enemy.z-home.z)/length};
 if(id==='oil-frontier'){
  sim.aiTeams=[];
  scriptSpawn(sim,'tank',0,{x:home.x+5,z:home.z-6});
  c.defendId=home.id;
 }else if(id==='river-defense'){
  sim.aiTeams=[];grant(sim,0,1200);
  const p={x:home.x+direction.x*30,z:home.z+direction.z*30};
  const post=scriptSpawn(sim,'forward_command',0,p);c.defendId=post.id;
  scriptSpawn(sim,'turret',0,{x:post.x+direction.x*7,z:post.z+direction.z*7});
  scriptSpawn(sim,'aa_tower',0,{x:post.x-direction.z*6,z:post.z+direction.x*6});
  for(const kind of ['tank','tank','tank','antiair','engineer','builder'])scriptSpawn(sim,kind,0,post);
 }else{
  sim.ai=true;sim.aiTeams=[1];
  for(const team of [0,1]){
   const h=headquarters[team];grant(sim,team,1800);tier(sim,h,2);
   const factory=sim.units.find(u=>u.team===team&&u.kind==='factory')??scriptSpawn(sim,'factory',team,h);tier(sim,factory,2);
   const airfield=scriptSpawn(sim,'airfield',team,h);tier(sim,airfield,2);
   scriptSpawn(sim,'lab',team,h);
   const shipyard=scriptSpawn(sim,'shipyard',team,h,{shore:true});tier(sim,shipyard,2);
   scriptSpawn(sim,'repair_bay',team,h);
   scriptSpawn(sim,'aa_tower',team,h);
   for(const kind of ['tank','tank','destroyer','engineer'])scriptSpawn(sim,kind,team,h);
   if(team===0)c.harbor=point(shipyard);
  }
  c.defendId=home.id;
 }
 const defended=sim.units.find(u=>u.id===c.defendId);
 c.objectivePoint=point(defended);
 c.approach={x:defended.x+direction.x*52,z:defended.z+direction.z*52};
 c.initialUnitId=sim.nextId;c.earnedBaseline=sim.earned[0];
 updateCampaign(sim);return c;
}

function dispatchWave(sim,c,wave){
 const defended=sim.units.find(u=>u.id===c.defendId),ids=[];
 for(const kind of wave.kinds){
  const unit=scriptSpawn(sim,kind,1,c.approach);ids.push(unit.id);
  // Mission routes are explicit authored intelligence, unlike the skirmish AI.
  const target=point(defended);
  if(typeof sim.attackMove==='function')sim.attackMove([unit.id],target,1);
  else {unit.hold=false;unit.attackGoal=sim.project(kind,target);}
 }
 c.waveIds.push(...ids);c.waveHistory.push({at:wave.at,ids});c.nextWave++;
 announce(sim,`敌军第 ${c.nextWave} 波抵达：${wave.kinds.length} 个单位。`);
}

function finish(sim,status,reason){
 const c=sim.campaign;if(c.status!=='running')return;
 c.status=status;c.finishedAt=sim.time;c.reason=reason;
 sim.result=status==='won'?'player':'enemy';sim.winnerTeam=status==='won'?0:1;
 announce(sim,reason);
}

export function updateCampaign(sim){
 const c=sim.campaign;if(!c)return false;
 const def=getCampaignDefinition(c.id);if(!def)throw new Error('存档关卡不存在');
 const elapsed=Math.max(0,sim.time-c.startedAt),own=sim.units.filter(u=>u.team===0&&alive(u));
 const headquarters=c.headquarters.map(id=>sim.units.find(u=>u.id===id));
 const defended=sim.units.find(u=>u.id===c.defendId);
 if(c.status==='running'){
  if(!headquarters[0]?.hp||headquarters[0].hp<=0)finish(sim,'lost','指挥总部被摧毁，任务失败。');
  else if(!defended||defended.hp<=0)finish(sim,'lost','前沿指挥所失守，任务失败。');
 }
 const waves=WAVES[c.id];
 // Catch up each overdue event once if a simulation clock is restored at a
 // boundary. A normal frame usually dispatches zero or one wave.
 while(c.status==='running'&&c.nextWave<waves.length&&elapsed>=waves[c.nextWave].at)dispatchWave(sim,c,waves[c.nextWave]);
 c.waveIds=c.waveIds.filter(id=>sim.units.some(u=>u.id===id&&alive(u)));
 for(const u of sim.units)if(u.team===0&&u.id>=c.initialUnitId&&statsFor(u).damage>0){
  if(ENTITIES[u.kind].category==='air')c.airProduced=true;
  if(ENTITIES[u.kind].category==='naval')c.navalProduced=true;
 }
 const survived=!!headquarters[0]&&headquarters[0].hp>0&&!!defended&&defended.hp>0;
 const repelled=c.waveHistory.filter(w=>w.ids.every(id=>!c.waveIds.includes(id))).length;
 const objective=(id,label,current,target,done=current>=target)=>({id,label,current,target,done});
 let objectives;
 if(c.id==='oil-frontier')objectives=[
  objective('oil','完工抽取仪',own.filter(u=>u.kind==='extractor'&&ready(u)).length,2),
  objective('income','累计取得资源',Math.floor(Math.max(0,sim.earned[0]-c.earnedBaseline)),3000),
  objective('waves','击退袭扰波次',repelled,2),objective('defend','总部存活',Number(survived),1)
 ];
 else if(c.id==='river-defense')objectives=[
  objective('time','前沿指挥所坚守',Math.min(300,Math.floor(elapsed)),300),
  objective('waves','击退敌军波次',repelled,5),objective('defend','总部与前沿指挥所存活',Number(survived),1)
 ];
 else objectives=[
  objective('air','航空部队生产',Number(c.airProduced),1),objective('naval','舰艇生产',Number(c.navalProduced),1),
  objective('hq','摧毁敌方总部',Number(!headquarters[1]||headquarters[1].hp<=0),1)
 ];
 if(c.status==='running'&&objectives.every(o=>o.done))finish(sim,'won',`${def.name}完成。你的军团达成了全部任务目标。`);
 if(c.status==='running'&&elapsed>=def.duration)finish(sim,'lost','任务时间耗尽，未完成全部目标。');
 c.progress={id:c.id,name:def.name,status:c.status,objectives,hint:c.reason??c.message,time:elapsed,timeLimit:def.duration,
  nextWaveIn:c.nextWave<waves.length?Math.max(0,waves[c.nextWave].at-elapsed):null,wave:c.nextWave,waveTotal:waves.length,
  objectivePoint:{...c.objectivePoint},...(c.harbor?{harbor:{...c.harbor}}:{})};
 return true;
}

// Snapshot-friendly: the UI never runs mission logic or needs private AI state.
export function campaignProgress(sim){return sim?.campaign?.progress??null;}

export function validateCampaignState(sim){
 if(!sim.campaignId&&!sim.campaign)return;
 const c=sim.campaign,def=getCampaignDefinition(sim.campaignId);
 if(!def||!c||c.id!==def.id||c.version!==1||sim.playerCount!==2||sim.mapId!==def.mapId||!['running','won','lost'].includes(c.status))throw new Error('存档关卡状态无效');
 if(!Number.isFinite(c.startedAt)||c.startedAt<0||c.startedAt>sim.time||!Number.isFinite(c.earnedBaseline)||c.earnedBaseline<0||!Number.isInteger(c.nextWave)||c.nextWave<0||c.nextWave>WAVES[c.id].length)throw new Error('存档关卡计时无效');
 if(!Array.isArray(c.headquarters)||c.headquarters.length!==2||c.headquarters.some(id=>!Number.isSafeInteger(id))||!Number.isSafeInteger(c.defendId)||!Number.isSafeInteger(c.initialUnitId))throw new Error('存档关卡目标无效');
 if(!Array.isArray(c.waveIds)||c.waveIds.length>128||c.waveIds.some(id=>!Number.isSafeInteger(id))||!Array.isArray(c.waveHistory)||c.waveHistory.length!==c.nextWave||c.waveHistory.some(w=>!Number.isFinite(w.at)||!Array.isArray(w.ids)||w.ids.length>16||w.ids.some(id=>!Number.isSafeInteger(id))))throw new Error('存档关卡波次无效');
 for(const p of [c.approach,c.objectivePoint])if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.z)||!terrainPassable(sim.world,p,'air'))throw new Error('存档关卡位置无效');
}
