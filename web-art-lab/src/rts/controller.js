import {hudIcon,buildPurchaseMarkup,buildPurchaseReason,productionMarkup,factoryRefitMarkup,productionReasonLabel,constructionReadout,incomeMarkup} from './reference-hud.js';
import {drawMarch,updateMarchControls,quickSelection,liftSelection,recentAttack,transitFeedback} from './march-view.js';
import {portPlans,selectPort,portEstimate,portPlacement} from './port-planner.js';
import {pruneSelection} from './selection-pruning.js';
import {createUnitPortraits,unitPortraitMarkup} from './unit-portraits.js';
import {frontlineSummary} from './frontline-site-view.js';
import {straitReadout,straitRule} from './strait-victory.js';
import {crossingStatus,drawStraits,salvageAt,straitControls,straitMessage,updateStraitHud} from './strait-ui.js';
import {zoomDistance,zoomPosition,installZoomScrub} from './zoom-control.js';
import * as T from 'three';
import './battle-ui.css';
import {buildDockMarkup,selectionDockMarkup,battlefieldMarkup,missionGuidance} from './battle-ui.js';
import {V,mesh} from '../geometry.js';
import {UNITS,BY_ID} from '../units/catalog.js';
import {domain} from '../units/combat.js';
import {areAllied,canControl,buildDeploymentAllianceIds,resizeDeploymentAlliances} from './alliances.js';
import {CAMPAIGNS,campaignProgress} from './campaign.js';
import {dismissStructureSelection,contextCommand,groupMembers,groupShortcut,ORDER_NAMES} from './command-intent.js';
import {BattleView} from '../units/battle-view.js';
import {BUILDABLE,ENTITIES,UNIT_CAP,productionTime,statsFor,REFITS,canProduce,isFactory,MODULES,MODULE_BY_ID,RESEARCH} from './definitions.js';
import {tacticalStatus} from './tactical-systems.js';
import {isVisibleTo,visibilityAt} from './visibility.js';
import {createSessionPanel} from './session-panel.js';
import {BattleAudio} from './battle-audio.js';
import {audioEventContext} from './audio-profiles.js';
import {SimulationWorkerClient} from './simulation-worker-client.js';
import {serializeBattle} from './serialization.js';
import {teamColor} from './strategic-view.js';
import {frameRTSHome,frameRTSOverview,clampRTSCamera,groundFootprint} from './camera-framing.js';
import {DEFAULT_MAP_ID,getMapDefinition,mapPlayerLimit} from './maps.js';
import {terrainElevation} from './terrain-elevation.js';
import {pickContinentGround} from './four-continents-surface.js';
import {minimapTerrain,updateMinimapPixels,minimapViewport,worldToMinimap,minimapToWorld} from './minimap-terrain.js';
import {createRTSTouchInput} from './mobile-input.js';
import {createCompletionFeedback} from './completion-feedback.js';
import {projectTouchBounds,distanceToTouchBounds,touchBoundsScore,touchBoundsPadding} from './mobile-picking.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],mk=n=>['I','II','III'][n-1];
const buildGroups={economy:['extractor','fabricator','forward_command'],production:['factory','airfield','mechworks','shipyard','experimental'],support:['lab','repair_bay','radar'],defence:['turret','aa_tower','artillery_tower','flame_tower','tesla_tower','laser_interceptor','shield_generator','strategic_missile','strategic_interceptor']};
const groupNames={economy:'经济',production:'生产',support:'科研',defence:'防御'};
export function createBaseMode({scene,camera,controls,view,toast,isActive,onEnter=()=>{},onLobby=null,desktop=null,enableLAN=null,mobile=false,getQuality=()=> 'balanced'}){
 const unitPortraits=createUnitPortraits();
 let sim=null,battle=null,running=false,localTeam=0,selected=new Set(),blueprint=null,targetOrder=null,drag=null,pendingEvents=[],uiTimer=0,uiKey='',placement=null,saveTimer=0,netTime=-1,group='economy',networkStarted=false,pendingSelect=null,worker=null,workerBusy=false,workerNeedsReset=false,workerMetrics=null,localEpoch=0;
 let mobileInput=null,minimapInput=null,mobileBoxMode=false,mobileAddMode=false,mobileLastTap=null,mobileSelectionKey='';
 let buildRevision=0,buildPending=null,placementPoint=null,placementFailure='',buildFeedback=null;
 let portOptions=[],portPlan=null,portRank=0;
 let queueOrders=false,lastGroup=null,desktopLastTap=null,nextCampaignId=null,nextDifficulty='normal',nextTeamMode='ffa',nextAllianceIds=null;
 let disposed=false,pendingInitialization=null,nextMapId=DEFAULT_MAP_ID,nextDeployment='classic',nextVictoryMode='hq',nextFogEnabled=true,minimapSurface=null,minimapImage=null;const completionFeedback=createCompletionFeedback(),audio=new BattleAudio(),ray=new T.Raycaster(),plane=new T.Plane(V(0,1,0),0);
 const ghost=mesh(scene,new T.RingGeometry(.92,1,48),new T.MeshBasicMaterial({color:'#6ccf9a',transparent:true,opacity:.85,side:T.DoubleSide,depthWrite:false}),[0,.15,0],[-Math.PI/2,0,0]);ghost.visible=false;ghost.castShadow=false;
 const rangeRing=mesh(scene,new T.RingGeometry(.987,1,96),new T.MeshBasicMaterial({color:'#c5b16b',transparent:true,opacity:.32,side:T.DoubleSide,depthWrite:false}),[0,.11,0],[-Math.PI/2,0,0]);rangeRing.visible=false;rangeRing.castShadow=false;
 $('.roster').insertAdjacentHTML('beforeend',buildDockMarkup(groupNames,group,BUILDABLE.length));
 $('.inspector').insertAdjacentHTML('beforeend',selectionDockMarkup());
 $('.stage').insertAdjacentHTML('beforeend',battlefieldMarkup());
 const session=createSessionPanel({getSim:()=>sim,getSave:()=>worker?worker.save():Promise.reject(new Error("模拟尚未就绪")),getSaveText:()=>worker.saveText(),getSaveRecord:savedAt=>worker?worker.saveSlot(savedAt):Promise.reject(new Error("模拟尚未就绪")),restore:async(loaded,snapshot)=>{await install(loaded,snapshot);onEnter();},onNetwork:(loaded,team,room)=>{if(disposed)return;const first=!networkStarted;if(first){localEpoch++;worker?.dispose();worker=null;workerBusy=false;pendingEvents=[];}networkStarted=true;localTeam=team;running=false;playCompletionFeedback(loaded,first);sim=loaded;ensureBattle();battle.localTeam=team;if(first){battle.reset(sim);selected=new Set(sim.units.filter(u=>u.team===team&&u.kind==='hq').map(u=>u.id));home();onEnter();}battle.receiveSnapshot(sim);if(pendingSelect&&sim.units.some(u=>u.id===pendingSelect)){selected=new Set([pendingSelect]);pendingSelect=null;}if(sim.time>netTime){queuePresentationEvents(sim.events??[]);netTime=sim.time;}render(first);},onLeave:leaveNetworkToLobby,toast,desktop,enableLAN});
 const own=u=>u.hp>0&&(u.team===localTeam||(!ENTITIES[u.kind].structure&&canControl(sim,localTeam,u.team))),getSelected=()=>sim?.units.find(u=>selected.has(u.id)&&own(u)),world=()=>sim?.world??{minX:-39,maxX:39,minZ:-25,maxZ:26,coastZ:-11.5},hq=()=>sim?.units.find(u=>own(u)&&u.kind==='hq');
 function queuePresentationEvents(events){
  if(document.hidden||!isActive()){pendingEvents=[];return;}
  if(sim?.mapId==='four-continents')for(const notice of transitFeedback(events,localTeam))toast(notice);
  if(events.some(e=>e.type==='routeBlocked'&&e.team===localTeam))toast('道路受阻，已跳过无法执行的指令。请清理通路或更换目的地。');
  for(const event of events){
   const message=straitMessage(event,sim,localTeam);
   if(message)toast(message);
  }
  pendingEvents.push(...events.filter(e=>!['routeBlocked','bridgeWait','bridgeResume','seaLift','bridgeState','rockPass','salvaged'].includes(e.type)));
 }
 function playSelectionFeedback(){const u=getSelected();audio.play({type:'select',sourceKind:u?.kind,sourceLevel:u?.level},controls.target);}
 function playCompletionFeedback(loaded,baseline=false){const events=completionFeedback.sample(loaded,localTeam,{baseline});if(document.hidden||!isActive())return;for(const event of events)audio.play(audioEventContext(event,loaded.units),controls.target);}
 function ensureBattle(){if(!battle)battle=new BattleView(scene,{localTeam,strategic:true,mobile,getQuality});battle.group.visible=isActive();}
 async function issue(type,payload={},success='指令已下达',cue=null){
  const epoch=localEpoch;
  try{if(disposed)return{ok:false,stale:true};if(session.online&&localTeam===null){toast('观战模式不能下达指令');return{ok:false,reason:'观战模式不能下达指令'};}if(workerBusy&&!session.online)return{ok:false,reason:'正在初始化模拟'};if(session.online&&!session.playing){toast('请先在房间内准备并开始对局');return{ok:false};}if(sim?.mapId==='four-continents'&&['move','attackMove'].includes(type)){
   payload={...payload,waitForBridge:true,formation:$('#march-formation').value,keepPace:$('#march-pace').checked};
  }
  const r=session.online?await session.command(type,payload):await worker.command(type,payload,localTeam);if(disposed||epoch!==localEpoch)return{ok:false,stale:true};if(r?.ok===false){audio.play({type:'error'},controls.target);toast(r.reason||'指令未执行');return r;}const sound=cue??({order:'move',move:'move',attack:'attack',attackMove:'attack',guard:'move',follow:'move',patrol:'move',resume:'attack',stop:'stop',build:'build',enqueue:'queue',upgradeBuilding:'upgrade',refitUnit:'upgrade',refitBatch:'upgrade',research:'upgrade'})[type];if(sound){const id=payload.id??payload.factoryId??payload.ids?.[0],actor=sim?.units.find(u=>u.id===id)??getSelected();audio.play({type:sound,sourceKind:actor?.kind,sourceLevel:actor?.level},controls.target);}uiKey='';render(true);if(type==='seaLift'&&r?.ships)toast(`${r.ships} 艘登陆艇接送 ${r.count} 个单位`+(r.skipped?' · 其余 '+r.skipped+' 个保留原指令':''));else if(r?.skipped>0&&sim?.mapId==='four-continents')toast(`${r.count} 个单位执行，${r.skipped} 个未执行。请检查通路或使用运输艇。`);else if(success)toast(success);return r??{ok:true};}catch(e){if(disposed||epoch!==localEpoch)return{ok:false,stale:true};audio.play({type:'error'},controls.target);toast('指令失败：'+e.message);return{ok:false,reason:e.message};}
 }
 function cancel(){buildRevision++;pendingSelect=null;mobileLastTap=null;setMobileBoxMode(false);blueprint=null;targetOrder=null;placement=null;placementPoint=null;placementFailure='';buildFeedback=null;ghost.visible=false;$('#blueprint-actions').hidden=true;$('#order-prompt').hidden=true;$$('[data-build]').forEach(b=>b.setAttribute('aria-pressed','false'));mobileSelectionNotice();}
 function updatePlacement(){
  if(!blueprint||!sim)return;
  const pending=buildPending?.epoch===localEpoch,reason=buildPurchaseReason(sim,blueprint,localTeam),mobile=document.body.classList.contains('mobile-client');
  const planning=blueprint==='shipyard'&&sim.mapId==='four-continents';
  placement=placementPoint?(planning?portPlacement(sim,localTeam,placementPoint):sim.placement(blueprint,placementPoint,localTeam)):null;
  const rejection=placementFailure||reason||(placement&&!placement.ok?placement.reason:'');
  buildFeedback={state:pending?'pending':rejection?'invalid':placement?'valid':'choose',message:pending?`${ENTITIES[buildPending.kind].name}建造指令提交中，请稍候`:rejection|| (placement?(mobile?'位置可建造 · 轻点开工':'位置可建造 · 左键开工'):(mobile?'轻点地面选址 · 拖动巡视':'左键选择建造位置 · Esc 取消')),pending};
  $('#port-focus').hidden=!planning;
  if(planning){
   const select=$('#port-objective');
   select.disabled=$('#port-preview').disabled=pending;
   const count=portOptions.length,index=portPlan?portRank+1:0;
   $('#port-next').disabled=pending||count<2;
   const estimate=portEstimate(portPlan,select.value)+(count>1?' · '+index+'/'+count:'');
   buildFeedback.port={preference:select.value,estimate,index,count};
   $('#port-estimate').textContent=buildFeedback.port.estimate;
  }
  $('#placement-help').textContent=buildFeedback.message;$('#placement-help').dataset.state=buildFeedback.state;
  const suggested=$('#build-suggested');suggested.disabled=pending||!!reason;suggested.textContent=pending?'提交中…':'推荐位置开工';suggested.title=pending?buildFeedback.message:reason;
  $('#cancel-placement').textContent=pending?'退出选址 Esc':'取消 Esc';$('#cancel-placement').title=pending?'已提交的建造不会撤销，仅退出选址':'';
  ghost.visible=!!placement;
  if(placement){ghost.position.set(placement.point.x,terrainElevation(world(),placement.point,'ground')+.16,placement.point.z);ghost.scale.setScalar(ENTITIES[blueprint].radius);ghost.material.color.set(pending?'#d4ba78':rejection?'#d56e55':'#3ecb89');}
 }
 function chooseBuild(kind){mobileInput?.reset();cancel();blueprint=kind;if(kind==='shipyard'&&sim.mapId==='four-continents')refreshPort();document.dispatchEvent(new CustomEvent('wanxiang:mobile-close-drawers'));$('#blueprint-actions').hidden=false;$('#build-suggested').hidden=false;$$('[data-build]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.build===kind));updatePlacement();mobileSelectionNotice();}
 function drawBuilds(){const ids=buildGroups[group];$('#build-list').innerHTML=ids.map(id=>ENTITIES[id]).filter(Boolean).map(buildPurchaseMarkup).join('');unitPortraits.hydrate($('#build-list'));$$('[data-build]').forEach(b=>b.onclick=()=>chooseBuild(b.dataset.build));$$('[data-build-group]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.buildGroup===group));}
 $$('[data-build-group]').forEach(b=>b.onclick=()=>{group=b.dataset.buildGroup;drawBuilds();render();});drawBuilds();
 function refreshPort(){
  portOptions=portPlans(sim,localTeam,hq());
  portRank=0;
  portPlan=selectPort(portOptions,$('#port-objective').value);
 }
 function previewPort(action){
  if(blueprint!=='shipyard'||sim?.mapId!=='four-continents'||buildPending?.epoch===localEpoch)return;
  // Keep a stable ordering while cycling, even if a builder is moving.
  if(action==='reset'||!portOptions.length)refreshPort();
  else if(action==='next'){
   portRank=(portRank+1)%portOptions.length;
   portPlan=selectPort(portOptions,$('#port-objective').value,portRank);
  }
  placementFailure='';placementPoint=portPlan?.yard??null;
  if(placementPoint)panTo(placementPoint.x,placementPoint.z);
  updatePlacement();mobileSelectionNotice();
 }
 $('#port-objective').onchange=()=>previewPort('reset');
 $('#port-preview').onclick=()=>previewPort('locate');
 $('#port-next').onclick=()=>previewPort('next');
 function recommended(kind){const base=hq();if(!base)return null;
  if(kind==='shipyard'&&sim.mapId==='four-continents'){
   if(!portPlan)refreshPort();
   return portPlan?.yard;
  }
  const w=world(),points=kind==='extractor'?[...sim.oil]:[];if(kind!=='extractor')for(let x=Math.max(w.minX+3,base.x-27);x<=Math.min(w.maxX-3,base.x+27);x+=3.3)for(let z=Math.max(w.minZ+3,base.z-27);z<Math.min(w.maxZ-3,base.z+27);z+=3.3)points.push({x,z});const anchor=base;points.sort((a,b)=>Math.hypot(a.x-anchor.x,a.z-anchor.z)-Math.hypot(b.x-anchor.x,b.z-anchor.z));return points.find(p=>sim.placement(kind,p,localTeam).ok);}
 async function buildAt(point,suggested=false){
  if(!blueprint||!sim||disposed||buildPending?.epoch===localEpoch)return;
  placementPoint={x:point.x,z:point.z};placementFailure='';updatePlacement();mobileSelectionNotice();
  if(buildFeedback.state==='invalid'){audio.play({type:'error'},controls.target);toast(buildFeedback.message);return;}
  const request={kind:blueprint,epoch:localEpoch,revision:buildRevision};buildPending=request;updatePlacement();mobileSelectionNotice();
  try{
   const result=await issue('build',{kind:request.kind,point:placementPoint},`${ENTITIES[request.kind].name} 已开工，工程车正在前往`);
   if(disposed||request.epoch!==localEpoch||request.revision!==buildRevision||blueprint!==request.kind)return;
   if(result.ok){if(suggested&&request.kind==='shipyard'&&sim.mapId==='four-continents')panTo(point.x,point.z);cancel();if(result.unit)selected=new Set([result.unit.id]);else if(result.unitId)pendingSelect=result.unitId;render(true);}
   else{
    placementFailure=result.reason||'建造指令未执行，请重新选址';
    if(suggested&&request.kind==='shipyard'&&sim.mapId==='four-continents'&&portOptions.length>1)
     placementFailure+=' · 可点「换一处」预览备选港址';
   }
  }finally{
   if(buildPending===request)buildPending=null;
   if(!disposed&&request.epoch===localEpoch){updatePlacement();mobileSelectionNotice();}
  }
 }
 $('#cancel-placement').onclick=cancel;$('#build-suggested').onclick=()=>{if(!blueprint||buildPending?.epoch===localEpoch)return;const p=recommended(blueprint);
  if(p&&blueprint==='shipyard'&&sim.mapId==='four-continents'&&!buildPurchaseReason(sim,blueprint,localTeam)&&!portPlacement(sim,localTeam,p).ok){
   previewPort(portOptions.length>1?'next':'reset');
   toast(portPlan&&portPlan.yard!==p?'原港址已不可用，已定位备选港址，请确认后开工。':'原港址不可用，请手动选址。');return;
  }
  if(p)buildAt(p,true);else{placementFailure=buildPurchaseReason(sim,blueprint,localTeam)||'当前范围没有可用位置，请手动选址并检查地形与施工通路。';updatePlacement();mobileSelectionNotice();toast(placementFailure);}};
 function panTo(x,z){const delta=V(x,0,z).sub(controls.target);camera.position.add(delta);controls.target.add(delta);controls.update();}
 function home(){frameRTSHome(camera,controls,world(),hq()??sim?.spawnLocations?.[localTeam]??{x:-31,z:5});}
 function overview(){frameRTSOverview(camera,controls,world());}
 $('#base-home').onclick=()=>{home();if(hq())selected=new Set([hq().id]);render(true);};$('#base-overview').onclick=overview;
 function ensureWorker(){if(worker)return worker;worker=new SimulationWorkerClient({onSnapshot:(loaded,events,metrics)=>{if(disposed||session.online)return;const ended=loaded.result&&!sim?.result;playCompletionFeedback(loaded,workerNeedsReset);sim=loaded;workerMetrics=metrics;queuePresentationEvents(events);ensureBattle();battle.localTeam=localTeam;battle.receiveSnapshot(sim);if(workerNeedsReset){workerNeedsReset=false;battle.reset(sim);selected=new Set(hq()?[hq().id]:[]);uiKey='';if(isActive())home();render(true);}if(pendingSelect&&sim.units.some(u=>u.id===pendingSelect)){selected=new Set([pendingSelect]);pendingSelect=null;uiKey='';}if(ended){running=false;session.save('auto',true);render(true);}},onError:error=>{if(disposed)return;running=false;workerBusy=false;toast('模拟已停止：'+error.message);render(true);}});return worker;}
 async function replaceLocal(save=null){const epoch=++localEpoch;cancel();localTeam=0;running=false;workerBusy=true;pendingEvents=[];workerNeedsReset=true;workerMetrics=null;try{const client=ensureWorker();if(save)await client.load(save,{team:0});else{const count=Number($('#base-opponent').value);await client.reset({mapId:nextMapId,deployment:nextDeployment,victoryMode:nextVictoryMode,fogEnabled:nextFogEnabled,opening:$('#base-opening').value,playerCount:Math.max(2,count+1),ai:count>0,aiTeams:Array.from({length:count},(_,i)=>i+1),campaignId:nextCampaignId,aiDifficulty:nextDifficulty,allianceIds:buildDeploymentAllianceIds(count,nextTeamMode,nextTeamMode==='custom'?resizeDeploymentAlliances(nextAllianceIds,count):undefined)});}return true;}catch(error){if(epoch===localEpoch){workerNeedsReset=false;toast('加载失败：'+error.message);}return false;}finally{if(epoch===localEpoch){workerBusy=false;render(true);}}}
 function setOpponentLimit(mapId){
  const select=$('#base-opponent'),limit=mapPlayerLimit(mapId,nextDeployment);
  for(const option of select.options)option.disabled=Number(option.value)>=limit;
  if(Number(select.value)>=limit)select.value=String(limit-1);
 }
 async function install(loaded,snapshot){
  const loading=replaceLocal(snapshot??serializeBattle(loaded,{storage:true}));
  pendingInitialization=loading;
  if(!await loading){
   if(pendingInitialization===loading)pendingInitialization=null;
   throw new Error('对局恢复失败，原存档仍保留');
  }
  loaded=sim;
  nextDeployment=loaded.world?.deployment??'classic';
  nextVictoryMode=loaded.straitVictory?'straits':'hq';
  setOpponentLimit(loaded.mapId);
  nextMapId=loaded.mapId??DEFAULT_MAP_ID;nextFogEnabled=loaded.fogEnabled!==false;nextCampaignId=loaded.campaignId??null;nextDifficulty=loaded.aiDifficulty??'normal';
  nextAllianceIds=loaded.allianceIds?[...loaded.allianceIds]:null;nextTeamMode=nextAllianceIds?'custom':'ffa';
  $('#base-opponent').value=String(loaded.ai===false?0:loaded.aiTeams?.length??Math.max(1,(loaded.playerCount??2)-1));
 }
 function reset(){pendingInitialization=replaceLocal();return pendingInitialization;}
 async function start(options={}){
  if(disposed)return false;if(session.online){session.open('rooms');return false;}
  const previous=sim,requestedCount=options.campaignId?1:options.practice===true?0:options.opponents!==undefined?Number(options.opponents):options.practice===false?1:null;
  if(requestedCount!==null&&(!Number.isInteger(requestedCount)||requestedCount<0||requestedCount>31))throw new Error('电脑参战者须为 0—31');
  if(pendingInitialization&&!await pendingInitialization)return false;
  const limit=mapPlayerLimit(options.mapId??nextMapId,options.deployment);
  if((!previous||options.fresh)&&requestedCount>=limit)throw new Error(`当前地图最多支持 ${limit} 方`);
  if(!previous||options.fresh){nextCampaignId=options.campaignId??null;nextDifficulty=['easy','normal','hard'].includes(options.difficulty)?options.difficulty:'normal';nextTeamMode=['teams','custom'].includes(options.teamMode)?options.teamMode:'ffa';nextAllianceIds=buildDeploymentAllianceIds(requestedCount??Number($('#base-opponent').value),options.allianceIds?'custom':nextTeamMode,options.allianceIds);if(options.allianceIds)nextTeamMode='custom';if(nextCampaignId&&!CAMPAIGNS.some(c=>c.id===nextCampaignId))throw new Error('无效任务');if(options.mapId!==undefined){if(!getMapDefinition(options.mapId))throw new Error('请选择有效地图');nextMapId=options.mapId;}if(options.fogEnabled!==undefined)nextFogEnabled=options.fogEnabled!==false;}
  if(!previous||options.fresh){
   nextDeployment=nextMapId==='four-continents'&&options.deployment==='encounter'?'encounter':'classic';
   nextVictoryMode=nextMapId==='four-continents'&&!nextCampaignId&&!options.practice&&options.victoryMode==='straits'?'straits':'hq';
  }
  setOpponentLimit(nextMapId);
  if(requestedCount!==null&&(!previous||options.fresh))$('#base-opponent').value=String(requestedCount);
  if(options.fresh&&previous){await pauseLocal();if(!await session.save('auto',true)){toast('自动备份失败，当前对局已保留');return false;}if(!await reset())return false;}
  else if(!sim&&!workerBusy){if(!await reset())return false;}
  else if(!previous&&requestedCount!==null&&(sim?.aiTeams?.length??0)!==requestedCount){if(!await reset())return false;}
  if(pendingInitialization&&!await pendingInitialization)return false;
  if(!sim||sim.result||workerBusy||!worker)return false;
  try{await worker.setRunning(true);running=true;render(true);return true;}catch(error){running=false;toast(error.message);render(true);return false;}
 }
 async function restartLocal(){if(session.online){toast('联机期间请先离开房间');return false;}await pauseLocal();if(sim&&!await session.save('auto',true)){toast('自动备份失败，当前对局已保留；请先导出或保存后重试。');return false;}return await reset();}
 async function pauseLocal(){if(session.online||!worker||workerBusy)return;running=false;try{await worker.setRunning(false);}catch(error){toast(error.message);}render();}
 async function toggle(){if(session.online){session.open('rooms');return;}if(!sim||sim.result||workerBusy)return;running=!running;render(true);try{await worker.setRunning(running);}catch(error){running=false;toast(error.message);render(true);}}
 function all(){if(!sim)return;cancel();selected=new Set(sim.units.filter(u=>own(u)&&!u.embarkedIn&&!ENTITIES[u.kind].structure).map(u=>u.id));playSelectionFeedback();render(true);mobileSelectionNotice();}
 function command(attack){if(!selected.size)return;if(attack){beginOrder('attackMove');return;}cancel();issue('stop',{ids:[...selected]},'所选部队驻守并自动还击');}
 function beginOrder(type,ids=[...selected]){if(!ids.length){toast('先选择需要指挥的部队');return;}mobileInput?.reset();cancel();targetOrder={type,payload:{ids}};document.dispatchEvent(new CustomEvent('wanxiang:mobile-close-drawers'));$('#order-prompt').hidden=false;$('#order-prompt').textContent=type==='seaLift'?'自动海运 · 点击地图或小地图上的目标陆地 · Esc 取消':({rally:'集结点：选择出厂目的地',move:'移动：选择目的地',attackMove:'攻击移动：选择目的地，接敌交战后继续前进',patrol:'巡逻：选择另一端，部队将往返巡逻',guard:'护卫：选择友方单位或建筑，工程车会协助施工维修',follow:'跟随：选择友方单位，保持随行'})[type]+' · Shift / 连续下令追加 · Esc 取消';mobileSelectionNotice();}
 async function useGroup(slot,{save=false,add=false}={}){if(!sim)return;if(save){await issue('controlGroup',{slot,ids:[...selected]},`已保存编队 ${slot}`);$('#group-save-mode').checked=false;return;}const ids=groupMembers(sim,localTeam,slot);if(!ids.length){toast(`编队 ${slot} 为空：Ctrl + ${slot} 保存，手机勾选「保存到编队」后点击数字`);return;}cancel();selected=new Set(add?[...selected,...ids]:ids);const now=performance.now();if(lastGroup?.slot===slot&&now-lastGroup.at<400){const units=sim.units.filter(u=>selected.has(u.id));panTo(units.reduce((n,u)=>n+u.x,0)/units.length,units.reduce((n,u)=>n+u.z,0)/units.length);}lastGroup={slot,at:now};playSelectionFeedback();render(true);}
 $('#rts-orders').addEventListener('click',e=>{const b=e.target.closest('[data-order-mode],[data-control-group],#queue-orders');if(!b)return;if(b.id==='queue-orders'){queueOrders=!queueOrders;b.setAttribute('aria-pressed',queueOrders);mobileSelectionNotice();return;}if(b.dataset.controlGroup!==undefined){useGroup(Number(b.dataset.controlGroup),{save:$('#group-save-mode').checked||e.ctrlKey,add:e.shiftKey});return;}beginOrder(b.dataset.orderMode);});
 function marchAction(mode){
  if(sim?.mapId!=='four-continents'||localTeam===null)return;
  if(mode==='seaLift'||mode==='detour'){
   const {ids,reason}=liftSelection(sim,localTeam,selected,mode==='detour');
   if(reason){toast(reason);return;}
   if(mode==='seaLift')beginOrder('seaLift',ids);
   else{cancel();issue('seaLift',{ids},'已安排海运');}
   return;
  }
  if(mode==='skip'){
   const ids=sim.units.filter(u=>selected.has(u.id)&&own(u)&&!u.embarkedIn&&u.orderQueue?.[0]?.bridgeWait&&!u.orderQueue[0].boarding).map(u=>u.id);
   if(!ids.length){toast('请先选择正在等桥的己方部队');return;}
   cancel();issue('skipBridge',{ids},'已跳过当前等桥指令');return;
  }
  if(mode==='alert'){
   const hit=recentAttack(sim,localTeam);
   if(!hit){toast('最近 30 秒没有遇袭记录');return;}
   panTo(hit.x,hit.z);toast(ENTITIES[hit.kind].name+' · '+Math.floor(sim.time-hit.lastHitAt)+' 秒前遇袭');return;
  }
  const units=quickSelection(sim,localTeam,mode,selected);
  if(!units.length){toast(({engineer:'暂无空闲工程单位',fleet:'尚无可指挥的舰艇',waiting:'当前没有等桥部队'})[mode]);return;}
  cancel();selected=new Set(units.map(u=>u.id));
  panTo(units[0].x,units[0].z);playSelectionFeedback();render(true);mobileSelectionNotice();
 }
 $('#march-controls').addEventListener('click',e=>{const button=e.target.closest('[data-march]');if(button&&!button.disabled)marchAction(button.dataset.march);});
 $('#base-opening').onchange=$('#base-opponent').onchange=()=>toast('新配置将在重开时应用');$('#base-start').onclick=toggle;$('#base-reset').onclick=async()=>{if(await restartLocal()){ $('#battle-options').open=false;await start();}};$('#base-all').onclick=all;$('#base-attack').onclick=()=>command(true);$('#base-stop').onclick=()=>command(false);$('#base-session').onclick=async()=>{await pauseLocal();session.open();render();};$('#base-audio').onclick=async()=>{try{const enabled=await audio.toggle();$('#base-audio').textContent=`音效：${enabled?'开':'关'}`;$('#base-audio').setAttribute('aria-pressed',enabled);}catch{toast('浏览器暂时无法启动音频');}};
 $('#battle-lobby').onclick=async()=>{const button=$('#battle-lobby');button.disabled=true;try{await prepareReturn();if(onLobby)await onLobby();else session.open('saves');}catch(error){toast(error.message);}finally{button.disabled=false;}};
 $('#header-session').onclick=async()=>{await pauseLocal();session.open();render();};
 const action=(type,label,payload={},target=false)=>`<button class="upgrade-button tactical-action" data-command="${type}" data-payload='${JSON.stringify(payload)}' ${target?'data-target="true"':''}>${label}</button><small class="command-reason"></small>`;
 const compatible=(m,u,d)=>(!m.unitIds||m.unitIds.includes(u.kind))&&(!m.categories||m.categories.includes(d.category))&&(!m.structureIds||m.structureIds.includes(u.kind));
 function tactics(u,d){let html='';if(d.transportCapacity||d.transportSlots){const cargo=(u.cargoIds??[]).map(id=>sim.units.find(n=>n.id===id)).filter(Boolean);html+=`<div class="tactical-card"><b>运输舱 ${cargo.length} / ${d.transportSlots??d.transportCapacity}</b><p>${cargo.map(n=>ENTITIES[n.kind].name).join(' · ')||'靠近乘员后装载；重型单位占用更多载重。'}</p>`+action('load','选择乘员装载',{id:u.id},true)+action('unload','选择位置卸载',{id:u.id},true)+'</div>';}
  if(d.repair&&!d.structure)html+=action('repair','指定目标维修',{ids:[u.id]},true);
  if(!d.structure)html+=action('recycle',u.recycleJob?'回收中 · 下达移动或驻守可取消':`回收本单位 · 5 秒 · 预计返还 ${Math.floor(d.cost*.5*Math.max(0,u.hp/d.hp))}`,{id:u.id});
  if(d.buoyDuration)html+=action('sonarBuoy','投放声呐浮标',{id:u.id});
  if(d.deployKind||d.deploysTo)html+=action('deploy','展开为前沿基地',{id:u.id});
  if(d.builder||d.mineRate||d.repair)html+=action('reclaim','回收单位 / 建筑 / 残骸',{id:u.id},true);
  if((u.kind==='hq'&&u.level>=2)||d.scanRadius)html+=action('scan','选择位置扫描',{id:u.id},true);
  if(u.kind==='hq'&&u.level>=3)html+=action('emergencyShield','总部应急护盾',{id:u.id});
  if(d.ammoCapacity){html+='<div class="tactical-card"><b>战略弹药</b><p id="ammo-state"></p>'+action('reloadAmmo',`制造弹药 · ${d.ammoCost??(d.strategicOnly?140:500)}`,{id:u.id});if(d.strategic||d.strategicRange)html+=action('strategicStrike','选择战略打击坐标',{id:u.id},true);html+='</div>';}
  if(d.interceptRange&&!d.strategicOnly)html+=`<label class="opening-label">拦截优先级<select id="intercept-priority"><option value="value">高威胁弹丸优先</option><option value="nearest">最近弹丸优先</option></select></label>`;
  if(u.kind==='lab')html+='<details open class="tactical-card"><summary>技术研究</summary>'+Object.values(RESEARCH).map(r=>action('research',`${r.name} · ${r.cost}`,{id:u.id,researchId:r.id})).join('')+'</details>';
  const modules=MODULES.filter(m=>compatible(m,u,d));if(modules.length)html+=`<details class="tactical-card"><summary>专精模块 · ${(u.modules??[]).length} / 2</summary><p>同一单位最多两个模块。模块需要对应科研，整备受击会暂停。</p>${modules.map(m=>(u.modules??[]).includes(m.id)?action('removeModule',`拆卸 ${m.name}`,{id:u.id,moduleId:m.id}):action('installModule',`${m.name} · ${m.cost}`,{id:u.id,moduleId:m.id})).join('')}${u.moduleJob?action('cancelModule','取消模块整备 · 按进度退款',{id:u.id}):''}</details>`;
  return html;
 }
 function render(force=false){if(!sim||document.hidden)return;const u=getSelected(),d=u?statsFor(u):null,core=hq();
  const construction=constructionReadout(sim,u),constructionPanel=$('#construction-status');constructionPanel.hidden=!construction;
  if(construction){constructionPanel.dataset.state=construction.state;$('#construction-phase').textContent=construction.title;$('#construction-percent').textContent=`${construction.percent}%`;$('#construction-bar').value=construction.progress;$('#construction-progress').textContent=construction.detail;$('#construction-assign').textContent=construction.action;$('#construction-assign').dataset.payload=JSON.stringify({id:u.id});}
  const sites=sim.frontlineSites??[],frontline=$('#frontline-status');
  let relayHint='';
  const straitClock=sim.straitVictory?straitReadout(sim,localTeam):'';
  frontline.hidden=!sites.length;
  if(sites.length){
   const ours=sites.filter(site=>site.known!==false&&site.owner!==null&&areAllied(sim,localTeam,site.owner)).length;
   const alert=crossingStatus(sim);
   const description=[straitClock,sim.straitVictory&&straitRule,frontlineSummary(sim,localTeam),alert].filter(Boolean).join(' · ');
   $('#frontline-count').textContent=`${ours} / ${sites.length}`;
   frontline.setAttribute('aria-label',description);frontline.title=description;
   if(sites.length>2){
    const active=sites.filter(site=>site.known!==false&&(site.contested||site.progress>0));
    const focus=active.length?active[0].name+(active.length>1?'等 '+active.length+' 处':'')+'争夺中':'桥头与岛礁';
    relayHint=' · '+(alert||focus+' · 地面部队驻守 12 秒，礁站可开启灯塔与船台');
   }else relayHint=' · '+description+' · 驻守12秒占领，提供观察与脱战缓修';
  }
  $('#base-money').textContent=Math.floor(sim.wallet[localTeam]??0).toLocaleString();$('#base-income').textContent=`+${Math.round(sim.income(localTeam))}`;$('#base-pop').textContent=`${sim.population(localTeam)} / ${UNIT_CAP}`;$('#base-time').textContent=`${String(Math.floor(sim.time/60)).padStart(2,'0')}:${String(Math.floor(sim.time%60)).padStart(2,'0')}`;const lost=sim.eliminated?.includes(localTeam);$('#base-hud').classList.toggle('observer-hud',session.online&&localTeam===null);$('#base-status').textContent=sim.result?(areAllied(sim,sim.winnerTeam,localTeam)?'联军胜利':sim.result==='draw'?'平局':'战斗结束'):lost?'总部失守':session.online?(localTeam===null?'只读观战':'联机对局'):running?((workerMetrics?.backlogSeconds??0)>.5?`模拟追赶 ${workerMetrics.backlogSeconds.toFixed(1)} 秒`:'作战中'):sim.time?'已暂停':'部署准备';$('#base-start').textContent=session.online?'联机房间':sim.result?'本局结束':running?(document.body?.classList?.contains?.('mobile-client')?'暂停':'暂停 Space'):sim.time?'继续作战':'开始作战';$('#base-start').dataset.state=running?'pause':'play';$('#base-start').setAttribute('aria-label',$('#base-start').textContent);$('#base-start').disabled=workerBusy||!!sim.result&&!session.online;$('#base-reset').disabled=session.online||workerBusy;
  if(straitClock&&!sim.result)$('#base-status').textContent=(running||session.online?'':'暂停 · ')+straitClock;
  $('#objective-chapter').textContent=`${getMapDefinition(sim.mapId)?.name??'澄江油田'} · ${sim.fogEnabled===false?'全图可见':'战争迷雾'}`;$('#hq-health').textContent=core?`核心总部 T${core.level} · ${Math.ceil(core.hp)} / ${statsFor(core).hp}`:'核心总部已摧毁';$('#hq-health').classList.toggle('critical',!core||core.hp<statsFor(core).hp*.35);const progress=campaignProgress(sim);$('#base-opening').disabled=$('#base-opponent').disabled=!!progress;$('#base-reset').textContent=progress?'重新挑战当前任务':'应用配置并重新开局';$('#campaign-objectives').hidden=!progress||!isActive();if(progress){$('#campaign-objectives-title').textContent='任务目标 · '+(progress.status==='won'?'已完成':progress.status==='lost'?'失败':progress.name);$('#campaign-objectives-body').innerHTML=`<ul>${progress.objectives.map(o=>`<li class="${o.done?'done':''}">${o.done?'✓':'◇'} ${o.label}<b>${Math.floor(Math.min(o.current,o.target))} / ${o.target}</b></li>`).join('')}</ul><p>${progress.hint}</p><small>任务用时 ${Math.floor(progress.time)} / ${progress.timeLimit} 秒${progress.nextWaveIn!=null?' · 下一波 '+Math.ceil(progress.nextWaveIn)+' 秒':''}</small>`;}const mission=localTeam===null?{title:'战场观战',hint:'全图视角 · 无指挥权 · 点击小地图巡视战场'}:missionGuidance(sim,localTeam,u);$('#objective-title').textContent=mission.title;$('#objective-help').textContent=targetOrder?'按提示选择目标，Esc 取消':mission.hint+relayHint;$('#base-boundary').textContent=session.online?`服务器统一计算 · ${sim.playerCount} 方 · 60 单位 / 方`:`本地单机 · ${sim.playerCount} 方 · 60 单位 / 方 · 每分钟自动存档`;
  const controlsMarkup=straitControls(sim,localTeam,u,(...args)=>action(...args).replace('<button ','<button data-strait '));
  const structures=sim.units.filter(v=>own(v)&&ENTITIES[v.kind].structure),troops=sim.units.filter(v=>own(v)&&!ENTITIES[v.kind].structure);const key=JSON.stringify([[...selected],controlsMarkup,u?.kind,u?.level,!!u?.buildRemaining,!!u?.upgrade,!!u?.refit,!!u?.moduleJob,u?.modules,u?.cargoIds,u?.autoRefit,u?.autoRefitTarget,u?.interceptPriority,!!u?.ammoJob,!!u?.researchJob,u?.queue?.map(j=>j.kind),sim.research?.[localTeam],structures.map(v=>[v.id,v.level,!!v.buildRemaining]),troops.map(v=>[v.id,v.level,v.embarkedIn])]);
  if(force||key!==uiKey){const selectionChanged=$('#rts-inspector').dataset.selection!==String(u?.id??'');$('#rts-inspector').dataset.selection=String(u?.id??'');const catalogScroll=selectionChanged?0:($('#factory-catalog')?.scrollTop??0),commandScroll=selectionChanged?0:$('#rts-command-scroll').scrollTop;if(selectionChanged){$('#rts-command-scroll').scrollTop=0;$('#rts-inspector').dataset.tab='production';}$('#rts-inspector').dataset.factory=String(!!u&&isFactory(d));$('#rts-inspector').dataset.constructing=String(!!u&&u.buildRemaining>0);for(const tab of $$('[data-inspector-tab]')){tab.setAttribute('aria-pressed',String(tab.dataset.inspectorTab===($('#rts-inspector').dataset.tab??'production')));tab.textContent=tab.dataset.inspectorTab==='production'?(u&&isFactory(d)?'生产单位':'单位指令'):(d?.structure?'建筑升级':'装备改装');}uiKey=key;$('#base-unit-select').innerHTML='<option value="">选择己方部队</option>'+troops.map(v=>`<option value="${v.id}">${ENTITIES[v.kind].name} #${v.id} · Mk ${mk(v.level)}${v.embarkedIn?' · 舱内':''}</option>`).join('');$('#base-unit-select').value=u&&!d.structure?u.id:'';$('#base-owned').innerHTML=structures.map(v=>`<button data-facility="${v.id}" aria-pressed="${selected.has(v.id)}">${ENTITIES[v.kind].name}<small>${v.buildRemaining?'施工中':`T${v.level}`}</small></button>`).join('');
   $('#rts-selection').innerHTML=u?`${unitPortraitMarkup(u.kind)}<h1>${d.name}<span>${selected.size>1?`已选 ${selected.size} 支单位`:d.structure?`T${u.level} · 设施`:`Mk ${mk(u.level)} · ${d.subtitle}`}</span></h1><p class="rts-description" title="${d.desc}">${d.desc}</p><div class="selection-health"><progress id="selected-health-bar" max="1" value="1" aria-label="选中目标耐久"></progress><strong id="selected-hp"></strong></div><p class="resource-readout" id="selected-resources"></p>`:`<h1>军团待命<span>选择单位以指挥</span></h1><p class="rts-description">${document.body?.classList?.contains?.('mobile-client')?'轻点工厂生产部队；选择部队后轻点地面下令。':'左键选择工厂生产部队；框选部队，右键移动。'}</p>`;
   $('#rts-progress').innerHTML=u?'<p id="upgrade-progress"></p><p id="refit-progress"></p><p id="special-progress"></p>':'';
   if(u&&d.structure&&u.level<3&&d.upgradeCost)$('#rts-progress').innerHTML+=action('upgradeBuilding',`升级至 T${u.level+1} · ${d.upgradeCost[u.level-1]}`,{id:u.id});
   if(u&&!d.structure&&u.level<3&&REFITS[u.kind])$('#rts-progress').innerHTML+=`<div class="refit-card"><small>装备改装 · Mk ${mk(u.level+1)}</small><b>${REFITS[u.kind].names[u.level-1]}</b><p>${REFITS[u.kind].notes[u.level-1]}</p>${action('refitUnit',`前往整备 · ${REFITS[u.kind].cost[u.level-1]}`,{id:u.id})}</div>`;
   if(u?.refit||u?.autoRefitTarget>u?.level)$('#rts-progress').innerHTML+=action('cancelRefit','取消整备 · 退还未用费用',{id:u.id});
   if(selected.size>1)$('#rts-progress').innerHTML+='<div class="refit-card"><b>编队批量改装</b><p id="batch-quote"></p>'+action('refitBatch','改装所有符合条件的单位',{ids:[...selected]})+'</div>';
   $('#rts-tactics').innerHTML=u&&!u.buildRemaining&&!u.embarkedIn?controlsMarkup+tactics(u,d):'';
   if(u&&isFactory(d)){const available=UNITS.filter(n=>canProduce(d,n));$('#rts-production').innerHTML=productionMarkup(u,available);$('#rts-progress').insertAdjacentHTML('beforeend',factoryRefitMarkup());$('#factory-rally').onclick=()=>beginOrder('rally');$('#factory-refit').value=u.autoRefit??1;$('#factory-refit').onchange=e=>issue('autoRefit',{id:u.id,level:Number(e.target.value)},'已设置新订单出厂整备等级');$('#factory-catalog').scrollTop=catalogScroll;}
   else $('#rts-production').innerHTML=d?.income?incomeMarkup(u,d):d?.damage?`<div class="income-card"><small>武器参数</small><strong class="target-text">${d.damage} 伤害 · ${d.period} 秒</strong><span>射程 ${d.range} 米${d.minRange?` / 最小 ${d.minRange} 米`:''}${d.burst?` · ${d.burst} 连发`:''}${d.chain?` · ${d.chain} 次电弧`:''}${d.pierce?` · 穿透 ${d.pierce} 个`:''}</span></div>`:'';
   $('#rts-command-scroll').scrollTop=commandScroll;unitPortraits.hydrate($('#rts-inspector'));
   if($('#intercept-priority')){$('#intercept-priority').value=u.interceptPriority??'value';$('#intercept-priority').onchange=e=>issue('interceptPriority',{id:u.id,priority:e.target.value});}
  }
  if(u){$('#selected-health-bar').value=Math.max(0,Math.min(1,u.hp/d.hp));$('#selected-hp').textContent=`${Math.ceil(u.hp)} / ${Math.round(d.hp)}`;const resources=[];if(d.shieldAura)resources.push(`区域盾 ${Math.ceil(u.shieldPool??d.shieldPool)}`);if(d.shield)resources.push(`护盾 ${Math.ceil(u.shield??0)}`);if(d.repair)resources.push(`维修能量 ${Math.floor(u.energy??d.energy??100)}`);if(d.interceptRange)resources.push(`拦截能量 ${Math.floor(u.interceptEnergy??d.interceptEnergy??100)}`);if(d.mineRate)resources.push(`载矿 ${Math.floor(u.cargo??0)} / ${d.capacity}`);if(u.embarkedIn)resources.push(`运输舱 #${u.embarkedIn}`);$('#selected-resources').textContent=resources.join(' · ');$('#upgrade-progress').textContent=u.upgrade?`科技升级 · ${Math.ceil(u.upgrade.remaining)} 秒`:'';$('#refit-progress').textContent=u.refit?`${u.refit.pausedReason||'改装中'} · ${Math.ceil(u.refit.remaining)} 秒`:'';$('#special-progress').textContent=[u.autoRefitTarget>u.level&&`出厂整备 Mk ${mk(u.autoRefitTarget)}${u.autoRefitReason?' · '+u.autoRefitReason:''}`,u.moduleJob&&`模块整备 ${Math.ceil(u.moduleJob.remaining)} 秒`,u.researchJob&&`研究 ${Math.ceil(u.researchJob.remaining)} 秒`,u.deployJob&&`展开 ${Math.ceil(u.deployJob.remaining)} 秒`,u.recycleJob&&`单位回收 ${Math.ceil(u.recycleJob.remaining)} 秒`,u.reclaimJob&&`回收 ${Math.ceil(u.reclaimJob.remaining)} 秒`].filter(Boolean).join(' / ');if($('#ammo-state'))$('#ammo-state').textContent=`弹药 ${u.ammo??0} / ${d.ammoCapacity}${u.ammoJob?` · 装填 ${Math.ceil(u.ammoJob.remaining)} 秒`:''}`;
   for(const b of $$('[data-produce]')){const reason=sim.productionCheck(u.id,b.dataset.produce,localTeam);b.disabled=!!reason;b.title=reason||`${BY_ID[b.dataset.produce].subtitle} · ${productionTime(BY_ID[b.dataset.produce])} 秒 · ${BY_ID[b.dataset.produce].desc}`;b.querySelector('.produce-reason').textContent=productionReasonLabel(reason);}
   (u.queue??[]).forEach((j,i)=>{const el=$(`#job-${i}`);if(el)el.textContent=i?'等待':j.remaining?`${Math.ceil(j.remaining)}s`:'等待出口';const progress=$(`#job-progress-${i}`);if(progress)progress.value=i?0:Math.max(0,Math.min(1,1-(j.remaining??0)/productionTime(BY_ID[j.kind])));});
  }
  for(const b of $$('[data-command]')){const type=b.dataset.command,p=JSON.parse(b.dataset.payload);let reason='';if(type==='upgradeBuilding')reason=sim.upgradeCheck(p.id,localTeam);else if(type==='refitUnit')reason=sim.refitCheck(p.id,localTeam);else if(type==='refitBatch'){const q=sim.quoteRefit(p.ids,localTeam);reason=q.reason;$('#batch-quote').textContent=`${q.eligible.length} 支 · ${q.cost} 资金${q.excluded.length?`；${q.excluded.length} 支暂不符合条件`:''}`;}else if(!['assignBuilder','cancelRefit'].includes(type)&&!b.dataset.target){const q=tacticalStatus(sim,type,p,localTeam);reason=q.ok?'':q.reason;}b.disabled=!!reason||!!sim.result;b.title=reason;b.nextElementSibling.textContent=reason;}
  for(const b of $$('[data-build]')){const reason=buildPurchaseReason(sim,b.dataset.build,localTeam);b.disabled=!!reason;b.title=reason||ENTITIES[b.dataset.build].desc;b.querySelector('[data-build-reason]').textContent=reason||`${ENTITIES[b.dataset.build].buildTime} 秒施工`;}
  for(const b of $$('[data-order-mode]'))b.disabled=!selected.size||!!sim.result;
  for(const b of $$('[data-control-group]'))b.querySelector('small').textContent=groupMembers(sim,localTeam,Number(b.dataset.controlGroup)).length||'空';
  const orders=u?.orderQueue??[];$('#unit-order-status').textContent=orders.length?`${ORDER_NAMES[orders[0].type]??'执行中'} · ${orders.length} 条指令${orders.length>1?' → '+orders.slice(1,4).map(o=>ORDER_NAMES[o.type]??o.type).join(' → '):''}`:u?'待命 · 点敌军追击，点地面移动':'选择部队下令';
  updateMarchControls($('#march-controls'),sim,localTeam,selected,u);
  updateStraitHud($('#strait-actions'),$('#strait-alert'),sim,selected.size===1&&!!controlsMarkup,blueprint||targetOrder,$('#rts-tactics'));
  updatePlacement();mobileSelectionNotice();drawMap();
 }
 $('#base-unit-select').onchange=e=>{if(e.target.value){selected=new Set([Number(e.target.value)]);$('#base-inventory').open=false;cancel();render(true);}};
 $('#battle-help').onclick=()=>{const help=$('#base-objective');help.dataset.expanded=String(help.dataset.expanded!=='true');$('#battle-help').setAttribute('aria-expanded',help.dataset.expanded);$('#battle-options').open=false;};
 $('#base-owned').onclick=e=>{const b=e.target.closest('[data-facility]');if(b){selected=new Set([Number(b.dataset.facility)]);$('#base-inventory').open=false;cancel();render(true);}};
 $('#rts-inspector').addEventListener('click',e=>{const tab=e.target.closest('[data-inspector-tab]');if(tab){$('#rts-inspector').dataset.tab=tab.dataset.inspectorTab;for(const button of $$('[data-inspector-tab]'))button.setAttribute('aria-pressed',String(button===tab));return;}const u=getSelected(),b=e.target.closest('[data-command],[data-produce],[data-cancel-job]');if(!b||b.disabled||!u)return;if(b.dataset.produce)return void issue('enqueue',{id:u.id,kind:b.dataset.produce},'已加入生产队列');if(b.dataset.cancelJob!==undefined)return void issue('cancelQueue',{id:u.id,index:Number(b.dataset.cancelJob)},'订单已取消并退款');const payload=JSON.parse(b.dataset.payload);if(b.dataset.target){mobileInput?.reset();cancel();targetOrder={type:b.dataset.command,payload};document.dispatchEvent(new CustomEvent('wanxiang:mobile-close-drawers'));$('#order-prompt').hidden=false;$('#order-prompt').textContent=({load:'点击附近己方乘员装载，可连续选择',unload:'点击附近可通行区域卸载',scan:'点击地图扫描区域',strategicStrike:'点击地图选择战略打击坐标',repair:'点击受损友方单位进行维修，维修单位会自动靠近',reclaim:'点击其他己方单位、建筑或残骸进行回收'})[targetOrder.type]+(document.body?.classList?.contains?.('mobile-client')?' · 轻点取消按钮':' · Esc 取消');}else if(b.hasAttribute('data-strait')){
  const success={clearPass:'已布设爆破，5 秒后开路',reclaim:'已下达打捞指令'}[b.dataset.command];
  issue(b.dataset.command,payload,success??null);
 }else issue(b.dataset.command,payload);});
 function drawMap(){
  const canvas=$('#base-minimap'),rect=canvas.getBoundingClientRect(),ratio=Math.min(2,window.devicePixelRatio||1);
  // Match the actual responsive CSS box before applying letterboxing. Otherwise
  // CSS can stretch an aspect-correct bitmap a second time on mobile drawers.
  if(rect.width>0&&rect.height>0){const width=Math.round(rect.width*ratio),height=Math.round(rect.height*ratio);if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}}
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,b=world(),viewport=minimapViewport(b,w,h),at=p=>worldToMinimap(b,p,viewport),terrain=minimapTerrain(b);
  if(!minimapSurface){minimapSurface=document.createElement('canvas');minimapSurface.addEventListener('contextrestored',()=>{minimapImage=null;});}
  if(minimapSurface.width!==terrain.width||minimapSurface.height!==terrain.height){minimapSurface.width=terrain.width;minimapSurface.height=terrain.height;minimapImage=null;}
  const surfaceContext=minimapSurface.getContext('2d');minimapImage??=surfaceContext.createImageData(terrain.width,terrain.height);
  if(updateMinimapPixels(minimapImage,terrain,sim,localTeam))surfaceContext.putImageData(minimapImage,0,0);ctx.imageSmoothingEnabled=true;ctx.fillStyle='#081a24';ctx.fillRect(0,0,w,h);ctx.drawImage(minimapSurface,viewport.x,viewport.y,viewport.width,viewport.height);const rallyPreview=$('#factory-rally-preview'),factory=getSelected();if(rallyPreview&&factory){const p=factory.rally??factory,px=(p.x-b.minX)/(b.maxX-b.minX)*terrain.width,pz=(p.z-b.minZ)/(b.maxZ-b.minZ)*terrain.height,c=rallyPreview.getContext('2d');c.drawImage(minimapSurface,Math.max(0,px-10),Math.max(0,pz-4),20,8,0,0,80,32);c.strokeStyle='#f0b581';c.beginPath();c.moveTo(40,12);c.lineTo(40,22);c.moveTo(35,17);c.lineTo(45,17);c.stroke();}
  for(const n of sim.oil){if(!visibilityAt(sim,localTeam,n))continue;const p=at(n);ctx.strokeStyle='#edc879';ctx.strokeRect(p.x-2,p.y-2,4,4);}
  for(const site of sim.frontlineSites??[]){const p=at(site);ctx.strokeStyle='#cfbe94';ctx.strokeRect(p.x-4,p.y-4,8,8);ctx.fillStyle=site.known===false?'#7c8783':site.contested?'#edc879':site.owner===null?'#b8ac91':teamColor(site.owner,localTeam);ctx.fillRect(p.x-2,p.y-2,4,4);}
  drawStraits(ctx,sim,localTeam,at);
  if(sim.mapId==='four-continents')drawMarch(ctx,sim,localTeam,selected,at);
  for(const u of sim.units){if(!isVisibleTo(sim,localTeam,u))continue;const p=at(u),s=ENTITIES[u.kind].structure?3:1.6;ctx.fillStyle=selected.has(u.id)?'#ffecb1':teamColor(u.team,localTeam);ctx.fillRect(p.x-s,p.y-s,s*2,s*2);}
  for(const n of Object.values(sim.radarContacts?.[localTeam]??{})){if(n.until<=sim.time)continue;const p=at(n);ctx.strokeStyle='#e8b278';ctx.strokeRect(p.x-3,p.y-3,6,6);}
  const corners=groundFootprint(camera);if(corners.length===4){const order=[0,2,3,1];ctx.strokeStyle='#fff1c9';ctx.lineWidth=1;ctx.beginPath();order.forEach((index,i)=>{const p=at(corners[index]);i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);});ctx.closePath();ctx.stroke();}
 }
 function touchBattleActive(){return !disposed&&!document.hidden&&isActive()&&!!sim&&!document.querySelector('dialog[open]');}
 const minimapCanvas=$('#base-minimap');let minimapTouchUntil=0;
 const minimapCoords=e=>{const r=minimapCanvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top,w:r.width,h:r.height};};
 function minimapPan(p){const w=world(),point=minimapPoint(p);panTo(point.x,point.z);clampRTSCamera(camera,controls,w);}
 function minimapPoint(p){return minimapToWorld(world(),p,p.w,p.h);}
 async function minimapTap(p,append=queueOrders){
  const order=targetOrder;
  if(order&&['rally','move','attackMove','patrol','seaLift'].includes(order.type)){
   const point=minimapPoint(p),type=order.type,payload={...order.payload,ids:[...(order.payload?.ids??selected)],append,...(type==='patrol'?{points:[point]}:{point})};
   const result=await issue(type==='rally'?'order':type,payload,`${ORDER_NAMES[type]}已下达`);
   if(result.ok&&(!append||type==='seaLift')&&targetOrder===order)cancel();return;
  }
  minimapPan(p);
 }
 minimapCanvas.onclick=e=>{if(!touchBattleActive()||e.pointerType==='touch'||Date.now()<minimapTouchUntil)return;return minimapTap(minimapCoords(e),queueOrders||e.shiftKey);};
 minimapCanvas.addEventListener('contextmenu',e=>{if(!touchBattleActive())return;e.preventDefault();issue('move',{ids:[...selected],point:minimapPoint(minimapCoords(e)),append:queueOrders||e.shiftKey},'已从小地图下达移动指令');});
 minimapInput=createRTSTouchInput({view:minimapCanvas,isActive:touchBattleActive,pointForEvent:minimapCoords,canLongPress:()=>false,canTwoFingerBox:()=>false,onTap:minimapTap,onCamera:({to})=>minimapPan(to),onReset:({hadGesture})=>{if(hadGesture)minimapTouchUntil=Date.now()+700;}});
 const coords=e=>{const r=view.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top,w:r.width,h:r.height,timeStamp:e.timeStamp};};
 const ground=p=>{
  ray.setFromCamera(new T.Vector2(p.x/p.w*2-1,1-p.y/p.h*2),camera);
  const point=V(),w=world();
  if(w.mapId==='four-continents' && pickContinentGround(w,ray.ray,point))return point;
  plane.constant=0;
  if(!ray.ray.intersectPlane(plane,point))return null;
  for(let i=0;i<3;i++){plane.constant=-terrainElevation(w,point,'ground');if(!ray.ray.intersectPlane(plane,point))return null;}
  plane.constant=0;
  return point;
 };
 function hitAt(p,filter=own){return sim.units.filter(u=>filter(u)&&isVisibleTo(sim,localTeam,u)).map(u=>{const shown=battle?.visualById?.get(u.id)??u;const v=V(shown.x,terrainElevation(world(),shown,ENTITIES[u.kind].mobility??'ground')+(ENTITIES[u.kind].structure?1.2:domain(u.kind)==='air'?(world().terrain?6:2.6):.8),shown.z).project(camera);return{id:u.id,x:(v.x+1)*p.w/2,y:(1-v.y)*p.h/2,visible:v.z>=-1&&v.z<=1};}).filter(v=>v.visible).sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y));}

 function mobileHits(p,filter=()=>true){
  if(!sim||!p.w||!p.h)return[];camera.updateMatrixWorld();const hits=[];
  for(const u of sim.units){if(!filter(u)||!isVisibleTo(sim,localTeam,u))continue;const d=statsFor(u),shown=battle?.visualById?.get(u.id)??u,root=battle?.actors?.get(u.id)?.model?.root;
   const position={x:shown.x,y:terrainElevation(world(),shown,d.mobility??'ground')+(domain(u.kind)==='air'?(world().terrain?5.2:2.25):0),z:shown.z};
   const bounds=projectTouchBounds({root,position,radius:d.radius??.8,bodyHeight:d.structure?Math.min(5,1+d.radius):domain(u.kind)==='air'?1.4:1.8,camera,width:p.w,height:p.h});
   if(bounds&&distanceToTouchBounds(p,bounds)<=touchBoundsPadding(bounds))hits.push({id:u.id,...bounds,score:touchBoundsScore(p,bounds)});
  }
  return hits.sort((a,b)=>a.score-b.score||a.depth-b.depth||a.id-b.id);
 }

 function setMobileBoxMode(enabled){mobileBoxMode=enabled;const button=$('#mobile-box-select');button?.setAttribute('aria-pressed',String(enabled));view.classList.toggle('mobile-box-selecting',enabled);}
 function resetTouchGestures(){mobileLastTap=null;mobileInput?.reset();minimapInput?.reset();drag=null;$('#selection-box').hidden=true;}
 function cancelMobileInput(){resetTouchGestures();setMobileBoxMode(false);}
 function touchOutsideBattle(e){audio.unlock?.().catch(()=>{});if(e.pointerType!=='touch')return;const inView=view.contains(e.target),inMap=minimapCanvas.contains(e.target);if(inMap&&mobileInput?.active||inView&&minimapInput?.active){resetTouchGestures();e.preventDefault();e.stopImmediatePropagation();}else if(!inView&&!inMap)resetTouchGestures();}
 function mobileToolbarClick(e){
  const button=e.target.closest?.('#battle-zoom-out,#battle-zoom-in,#mobile-box-select,#mobile-cancel,#mobile-add-select,#mobile-all,#mobile-same-type,#mobile-stop,#mobile-resume,#mobile-patrol,#mobile-guard');if(!button||!touchBattleActive())return;
  if(button.id==='battle-zoom-out'||button.id==='battle-zoom-in'){const slider=$('#battle-zoom-slider');slider.value=String(Math.max(0,Math.min(1000,Number(slider.value)+(button.id==='battle-zoom-in'?40:-40))));onZoomInput({target:slider});return;}
  if(button.id==='mobile-patrol'||button.id==='mobile-guard'){resetTouchGestures();beginOrder(button.id==='mobile-patrol'?'patrol':'guard');return;}
  if(button.id==='mobile-cancel'){cancelMobileInput();cancel();selected.clear();mobileAddMode=false;render(true);mobileSelectionNotice();return;}
  if(button.id==='mobile-all'){all();return;}if(button.id==='mobile-same-type'){const r=view.getBoundingClientRect();selectMobileKind(getSelected(),{w:r.width,h:r.height});return;}
  if(button.id==='mobile-stop'||button.id==='mobile-resume'){command(button.id==='mobile-resume');return;}
  if(button.id==='mobile-add-select'){cancelMobileInput();cancel();mobileAddMode=!mobileAddMode;mobileSelectionNotice();return;}
  const next=!mobileBoxMode;cancelMobileInput();cancel();setMobileBoxMode(next);mobileSelectionNotice();
 }
 document.addEventListener('click',mobileToolbarClick);document.addEventListener('pointerdown',touchOutsideBattle,true);window.addEventListener('blur',cancelMobileInput);window.addEventListener('pagehide',cancelMobileInput);
 function mobileSelectionNotice(reveal=false){
  const units=sim?.units.filter(u=>selected.has(u.id)&&own(u)&&!u.embarkedIn)??[],unit=units[0],structure=!!(unit&&ENTITIES[unit.kind].structure),movable=units.some(u=>!ENTITIES[u.kind].structure),factory=units.length===1&&isFactory(statsFor(unit));
  const name=units.length===1?ENTITIES[unit.kind].name:units.length?`${new Set(units.map(u=>u.kind)).size} 类部队`:'轻点单位开始指挥';
  const prompt=blueprint?'轻点地面建造 · 拖动巡视':targetOrder?`${ORDER_NAMES[targetOrder.type]??'特殊指令'}：轻点选择目标${queueOrders?' · 连续下令中':''}`:mobileBoxMode?'拖动框选部队':mobileAddMode?'加选中 · 轻点己方增减选择':movable?`${queueOrders?'连续下令 · ':''}点地面移动 · 点敌军追击`:factory?'点击生产 · 空白处取消选择':structure?'查看生产、升级与建筑指令':'双指框选 · 双击同类';
  const observer=localTeam===null,detail={id:unit?.id??null,kind:unit?.kind??null,name,structure,count:units.length,movable,canOrder:movable||factory,add:mobileAddMode,box:mobileBoxMode,mode:blueprint?'build':targetOrder?'target':null,buildName:blueprint?ENTITIES[blueprint].name:null,buildCost:blueprint?ENTITIES[blueprint].cost:null,buildFeedback:blueprint?buildFeedback:null,prompt:observer?'只读观战 · 地图巡视 · 滑杆缩放':prompt,observer,reveal};
  const key=JSON.stringify({...detail,reveal:false,ids:units.map(u=>u.id)});if(!reveal&&key===mobileSelectionKey)return;mobileSelectionKey=key;document.dispatchEvent(new CustomEvent('wanxiang:mobile-selection',{detail}));
 }
 function selectMobileKind(unit,p){if(!unit||ENTITIES[unit.kind].structure)return;const matches=hitAt({...p,x:p.w/2,y:p.h/2},u=>own(u)&&!u.embarkedIn&&u.kind===unit.kind).filter(v=>v.x>=0&&v.x<=p.w&&v.y>=0&&v.y<=p.h);selected=new Set([...(mobileAddMode?selected:[]),...matches.map(v=>v.id)]);mobileLastTap=null;setMobileBoxMode(false);playSelectionFeedback();render(true);mobileSelectionNotice();}
 function selectMobileBox(from,to){const candidates=hitAt(to,u=>own(u)&&!u.embarkedIn&&!ENTITIES[u.kind].structure),held=Math.hypot(from.x-to.x,from.y-to.y)<9,pad=held?26:0;const matches=candidates.filter(v=>v.x>=Math.min(from.x,to.x)-pad&&v.x<=Math.max(from.x,to.x)+pad&&v.y>=Math.min(from.y,to.y)-pad&&v.y<=Math.max(from.y,to.y)+pad);selected=new Set([...(mobileAddMode?selected:[]),...matches.map(v=>v.id)]);mobileLastTap=null;setMobileBoxMode(false);if(selected.size)playSelectionFeedback();render(true);mobileSelectionNotice();}
 function mobileBoxPreview(from,to){const box=$('#selection-box');box.hidden=!from;if(!from)return;const candidates=hitAt(to,u=>own(u)&&!u.embarkedIn&&!ENTITIES[u.kind].structure),count=candidates.filter(v=>v.x>=Math.min(from.x,to.x)&&v.x<=Math.max(from.x,to.x)&&v.y>=Math.min(from.y,to.y)&&v.y<=Math.max(from.y,to.y)).length;box.dataset.count=String(count);Object.assign(box.style,{left:Math.min(from.x,to.x)+'px',top:Math.min(from.y,to.y)+'px',width:Math.max(2,Math.abs(from.x-to.x))+'px',height:Math.max(2,Math.abs(from.y-to.y))+'px'});}
 function cameraGround(p){ray.setFromCamera(new T.Vector2(p.x/p.w*2-1,1-p.y/p.h*2),camera);plane.constant=-controls.target.y;return ray.ray.intersectPlane(plane,V());}
 function mobileCamera({from,to}){mobileLastTap=null;const anchor=cameraGround(from);if(!anchor)return;const point=cameraGround(to);if(point){const delta=anchor.sub(point);delta.y=0;camera.position.add(delta);controls.target.add(delta);}controls.update();clampRTSCamera(camera,controls,world());}
 function syncZoom(){const input=$('#battle-zoom-slider');if(!input||!isActive())return;const value=Math.round(zoomPosition(camera.position.distanceTo(controls.target),controls.minDistance,controls.maxDistance)*1000);input.value=String(value);const text=value<200?'远景':value>800?'近景':'战术';$('#battle-zoom-label').textContent=text;input.setAttribute('aria-valuetext',text+' '+Math.round(value/10)+'%');}

 function onZoomInput(e){if(e.target.id!=='battle-zoom-slider'||!touchBattleActive())return;const requestedZoom=Number(e.target.value)/1000;resetTouchGestures();clampRTSCamera(camera,controls,world());const offset=camera.position.clone().sub(controls.target),distance=offset.length();if(!distance)return;const next=zoomDistance(requestedZoom,controls.minDistance,controls.maxDistance);camera.position.copy(controls.target).add(offset.multiplyScalar(next/distance));controls.update();clampRTSCamera(camera,controls,world());syncZoom();}
 const disposeZoomScrub=installZoomScrub(document,touchBattleActive,onZoomInput);
 document.addEventListener('input',onZoomInput);controls.addEventListener('change',syncZoom);

 function mobilePreview(p){if(!blueprint)return;const point=ground(p);if(!point)return;placementPoint={x:point.x,z:point.z};placementFailure='';updatePlacement();mobileSelectionNotice();}
 async function applyTargetOrder(p,point,append=queueOrders){
  const original=targetOrder;if(!original)return;const order={...original,payload:{...original.payload}};
  if(['rally','move','attackMove','patrol','guard','follow','repair'].includes(order.type)){
   order.payload.append=append;
   if(order.type==='guard'||order.type==='follow'||order.type==='repair'){const hit=mobileHits(p,u=>u.hp>0&&!u.embarkedIn&&areAllied(sim,localTeam,u.team)&&!order.payload.ids.includes(u.id))[0];if(!hit)return toast('请选择另一支友方单位或建筑');order.payload.targetId=hit.id;}
   else if(order.type==='patrol')order.payload.points=[{x:point.x,z:point.z}];else order.payload.point={x:point.x,z:point.z};
  }else if(order.type==='load'){
   // A carrier/structure silhouette must not hide a valid nearby passenger.
   const hits=mobileHits(p,u=>own(u)&&!u.embarkedIn&&u.id!==order.payload.id&&!ENTITIES[u.kind].structure);
   const hit=hits.find(hit=>tacticalStatus(sim,'load',{...order.payload,ids:[hit.id]},localTeam).ok)??hits[0];
   if(!hit)return toast('请点击附近的己方乘员');order.payload.ids=[hit.id];
  }else if(order.type==='reclaim'){
   const hit=mobileHits(p,u=>own(u)&&u.id!==order.payload.id&&u.kind!=='hq')[0],unit=hit?sim.units.find(u=>u.id===hit.id):null;
   const wreck=salvageAt(sim,localTeam,point)??(sim.wrecks??[]).filter(w=>!w.salvage&&Math.hypot(w.x-point.x,w.z-point.z)<2.5).sort((a,b)=>Math.hypot(a.x-point.x,a.z-point.z)-Math.hypot(b.x-point.x,b.z-point.z))[0];
   if(unit)order.payload.targetId=unit.id;else if(wreck)order.payload.wreckId=wreck.id;else return toast('此处没有可回收单位、建筑或残骸');
  }else order.payload.point={x:point.x,z:point.z};
  const r=await issue(order.type==='rally'?'order':order.type,order.payload);if(r.ok&&order.type!=='load'&&targetOrder===original&&(!append||order.type==='seaLift'))cancel();
 }
 async function mobileOrder(p){
  if(!selected.size)return;const point=ground(p);if(!point)return;const unit=getSelected();if(unit&&selected.size===1&&ENTITIES[unit.kind].structure&&!isFactory(statsFor(unit))){mobileSelectionNotice(true);return;}
  const hit=mobileHits(p,u=>u.hp>0&&!areAllied(sim,localTeam,u.team))[0],target=hit?sim.units.find(u=>u.id===hit.id):null;
  const intent=contextCommand(sim,localTeam,[...selected],{x:point.x,z:point.z},target,{append:queueOrders});if(!intent)return;const {kind}=intent;
  const result=await issue(intent.type,intent.payload,kind==='reclaim'?'已下达打捞指令':kind==='rally'?'集结点已设置':kind==='attack'?'已锁定敌军，部队会追击并开火':queueOrders?'移动已加入指令队列':'部队正在前往指定位置');
  if(result?.ok!==false){const r=view.getBoundingClientRect();document.dispatchEvent(new CustomEvent('wanxiang:mobile-order',{detail:{kind,x:r.left+p.x,y:r.top+p.y,count:selected.size}}));}
 }
 async function mobileTap(p){
  const point=ground(p);if(blueprint){mobileLastTap=null;if(point)await buildAt(point);return;}if(targetOrder){mobileLastTap=null;if(point)await applyTargetOrder(p,point);return;}
  const nearest=mobileHits(p,u=>u.hp>0&&!u.embarkedIn)[0],unit=nearest?sim.units.find(u=>u.id===nearest.id):null;
  if(unit&&!mobileAddMode&&!mobileBoxMode&&!selected.has(unit.id)&&areAllied(sim,localTeam,unit.team)&&unit.hp<statsFor(unit).hp){const intent=contextCommand(sim,localTeam,[...selected],point,unit);if(intent?.type==='repair'){mobileLastTap=null;await issue('repair',intent.payload,'维修单位正在前往目标');return;}}
  if(unit&&own(unit)){
   // Input can wait behind an expensive frame; compare occurrence times, not
   // handler execution times. Legacy callers without a DOM timestamp stay on
   // their own clock so a fallback cannot form a false double tap.
   const clock=Number.isFinite(p.timeStamp)&&p.timeStamp>=0?'event':'wall',now=clock==='event'?p.timeStamp:Date.now(),double=!mobileAddMode&&mobileLastTap?.clock===clock&&mobileLastTap.kind===unit.kind&&Math.hypot(mobileLastTap.x-p.x,mobileLastTap.y-p.y)<=44&&now-mobileLastTap.time>=0&&now-mobileLastTap.time<=340&&!ENTITIES[unit.kind].structure;
   if(double){selectMobileKind(unit,p);return;}mobileLastTap={id:unit.id,kind:unit.kind,x:p.x,y:p.y,time:now,clock};
   if(mobileAddMode){if(selected.has(unit.id))selected.delete(unit.id);else selected.add(unit.id);}else selected=new Set([unit.id]);
   setMobileBoxMode(false);playSelectionFeedback();render(true);mobileSelectionNotice(!mobileAddMode);return;
  }
  mobileLastTap=null;if(mobileBoxMode){if(!mobileAddMode)selected.clear();setMobileBoxMode(false);render(true);mobileSelectionNotice();return;}if(mobileAddMode)return;
  if(dismissStructureSelection(sim,[...selected])){selected.clear();cancel();render(true);mobileSelectionNotice();document.dispatchEvent(new CustomEvent('wanxiang:mobile-close-drawers'));return;}
  await mobileOrder(p);
 }
 mobileInput=createRTSTouchInput({view,isActive:touchBattleActive,pointForEvent:coords,isBoxMode:()=>mobileBoxMode&&!blueprint&&!targetOrder,canLongPress:()=>!blueprint&&!targetOrder,canTwoFingerBox:()=>!blueprint&&!targetOrder,onTap:mobileTap,onLongPress:()=>{mobileLastTap=null;},onBox:selectMobileBox,onBoxPreview:mobileBoxPreview,onCamera:mobileCamera,onPreview:mobilePreview,onReset:()=>{$('#selection-box').hidden=true;}});
 const panKeys=new Set();
 function panByScreenDelta(dx,dy){
  if(!dx&&!dy)return;
  const w=world(),dist=camera.position.distanceTo(controls.target);
  const h=Math.max(1,view.clientHeight||innerHeight);
  const worldPerPx=(2*dist*Math.tan(T.MathUtils.degToRad(camera.fov)*0.5))/h;
  const moveX=-dx*worldPerPx*1.08,moveZ=-dy*worldPerPx*1.28;
  camera.position.x+=moveX;camera.position.z+=moveZ;
  controls.target.x+=moveX;controls.target.z+=moveZ;
  controls.update();clampRTSCamera(camera,controls,w);
 }
 view.addEventListener('contextmenu',e=>{if(isActive())e.preventDefault();});view.addEventListener('pointerdown',e=>{if(!isActive()||e.pointerType==='touch'||e.button===1)return;view.focus();drag={...coords(e),lastX:e.clientX,lastY:e.clientY,panning:false,button:e.button,shift:e.shiftKey};view.setPointerCapture(e.pointerId);});
 view.addEventListener('pointermove',e=>{if(!isActive()||e.pointerType==='touch')return;const p=coords(e);if(drag?.button===2&&!blueprint&&!targetOrder){const moved=Math.hypot(p.x-drag.x,p.y-drag.y);if(drag.panning||moved>6){drag.panning=true;panByScreenDelta(e.clientX-drag.lastX,e.clientY-drag.lastY);drag.lastX=e.clientX;drag.lastY=e.clientY;return;}}if(blueprint){mobilePreview(p);return;}if(drag?.button===0&&!targetOrder){const b=$('#selection-box');b.hidden=false;Object.assign(b.style,{left:Math.min(drag.x,p.x)+'px',top:Math.min(drag.y,p.y)+'px',width:Math.abs(drag.x-p.x)+'px',height:Math.abs(drag.y-p.y)+'px'});}});
 view.addEventListener('pointerup',async e=>{if(!isActive()||e.pointerType==='touch'||!drag)return;const start=drag,p=coords(e);drag=null;$('#selection-box').hidden=true;if(start.panning)return;const point=ground(p);if(blueprint){if(e.button===2)cancel();else if(point&&e.button===0)buildAt(point);return;}if(targetOrder){if(e.button===2){cancel();return;}if(e.button===0&&point)await applyTargetOrder(p,point,queueOrders||e.shiftKey);return;}
  if(e.button===2||(e.button===0&&e.ctrlKey)){if(point){const hit=mobileHits(p,u=>u.hp>0&&!u.embarkedIn)[0],target=hit?sim.units.find(u=>u.id===hit.id):null,intent=contextCommand(sim,localTeam,[...selected],{x:point.x,z:point.z},target,{append:queueOrders||e.shiftKey});if(intent)issue(intent.type,intent.payload,intent.kind==='rally'?'已设置集结点':`${ORDER_NAMES[intent.type]??'移动'}指令已下达${intent.payload.append?' · 已追加':''}`);}return;}if(e.button!==0)return;
  const boxSelect=Math.hypot(start.x-p.x,start.y-p.y)>6,candidates=hitAt(p,u=>own(u)&&!u.embarkedIn&&(!boxSelect||!ENTITIES[u.kind].structure));let ids=[];
  if(boxSelect)ids=candidates.filter(v=>v.x>=Math.min(start.x,p.x)&&v.x<=Math.max(start.x,p.x)&&v.y>=Math.min(start.y,p.y)&&v.y<=Math.max(start.y,p.y)).map(v=>v.id);
  else{const hit=mobileHits(p,u=>own(u)&&!u.embarkedIn)[0];if(hit){ids=[hit.id];const unit=sim.units.find(u=>u.id===hit.id),now=e.timeStamp;if(desktopLastTap?.id===hit.id&&now-desktopLastTap.at<340&&!ENTITIES[unit.kind].structure)ids=hitAt(p,u=>own(u)&&!u.embarkedIn&&u.kind===unit.kind).filter(v=>v.x>=0&&v.x<=p.w&&v.y>=0&&v.y<=p.h).map(v=>v.id);desktopLastTap={id:hit.id,at:now};}}
  if(start.shift&&!boxSelect&&ids.length===1&&selected.has(ids[0]))selected.delete(ids[0]);else selected=new Set(start.shift?[...selected,...ids]:ids);if(selected.size)playSelectionFeedback();render(true);if(selected.size)mobileSelectionNotice(true);
 });
 view.addEventListener('pointercancel',()=>{drag=null;$('#selection-box').hidden=true;});window.addEventListener('keyup',e=>{panKeys.delete(e.code);});window.addEventListener('blur',()=>{panKeys.clear();});window.addEventListener('keydown',e=>{if(!isActive()||document.querySelector('dialog[open]')||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName))return;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){e.preventDefault();panKeys.add(e.code);return;}const shortcut=groupShortcut(e);if(shortcut){e.preventDefault();useGroup(shortcut.slot,shortcut);return;}if(e.code==='Escape')cancel();if(e.code==='F2'){e.preventDefault();all();}if(sim?.mapId==='four-continents'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.repeat){
   const mode=({F3:'engineer',F4:'fleet',KeyV:'alert'})[e.code];
   if(mode){e.preventDefault();marchAction(mode);return;}
  }
  if(e.code==='KeyH')$('#base-home').click();if(e.code==='KeyA')command(true);if(e.code==='KeyM')beginOrder('move');if(e.code==='KeyP')beginOrder('patrol');if(e.code==='KeyG')beginOrder('guard');if(e.code==='KeyF')beginOrder('follow');if(e.code==='KeyS')command(false);if(e.code==='Space'&&!e.repeat&&document.activeElement?.tagName!=='BUTTON'){e.preventDefault();toggle();}});
 document.addEventListener('visibilitychange',async()=>{if(document.hidden){cancelMobileInput();pendingEvents=[];}if(!disposed&&document.hidden&&!session.online&&running){await pauseLocal();await session.save('auto',true);}});
 function clearNetworkMatch(){completionFeedback.reset();networkStarted=false;netTime=-1;localEpoch++;running=false;worker?.dispose();worker=null;workerBusy=false;sim=null;selected.clear();pendingSelect=null;pendingEvents=[];pendingInitialization=null;workerNeedsReset=false;workerMetrics=null;saveTimer=0;uiKey='';cancel();if(battle)battle.group.visible=false;}
 async function leaveNetworkToLobby(){clearNetworkMatch();$('#session-dialog').close();if(onLobby)await onLobby();}
 async function prepareReturn({background=false}={}){await session.settleConnection();if(background&&session.online)return;if(session.online){await session.leave({reset:false});clearNetworkMatch();return;}if(pendingInitialization)await pendingInitialization;if(!sim)return;if(!worker)throw new Error('模拟已停止，无法完成自动备份。');running=false;await worker.setRunning(false);if(!await session.save('auto',true))throw new Error('自动保存失败，当前窗口已保留。请导出存档或腾出存储空间后重试。');}
 async function dispose(){if(disposed)return;disposed=true;unitPortraits.dispose();disposeZoomScrub();mobileInput?.dispose();minimapInput?.dispose();document.removeEventListener('input',onZoomInput);controls.removeEventListener('change',syncZoom);document.removeEventListener('click',mobileToolbarClick);document.removeEventListener('pointerdown',touchOutsideBattle,true);window.removeEventListener('blur',cancelMobileInput);window.removeEventListener('pagehide',cancelMobileInput);localEpoch++;running=false;worker?.dispose();worker=null;session.dispose();pendingEvents=[];battle?.dispose();battle=null;for(const object of [ghost,rangeRing]){object.removeFromParent();object.geometry.dispose();object.material.dispose();}await audio.dispose();}
 return{prepareReturn,dispose,start,cancelMobileInput,suspendAudio:()=>audio.suspend(),previewAudio:profile=>audio.preview(profile),get audioInfo(){return audio.info;},get workerMetrics(){return session.online?null:workerMetrics;},get diagnosticInfo(){const presentation=battle?.presentation??{};return{mapId:sim?.mapId??null,sessionGeneration:localEpoch,online:session.online,totalEntities:sim?.units.length??0,visibleEntities:presentation.visibleCount??0,fullActors:presentation.fullActors??0,tacticalActors:presentation.tacticalActors??0,tacticalTriangles:presentation.tacticalTriangles??0,projectileCount:presentation.projectileCount??0,detailedEffectDraws:presentation.detailedEffectDraws??0,strategicEffectDraws:presentation.strategicEffectDraws??0};},get world(){return sim?.world;},get mapId(){return sim?.mapId;},get fogEnabled(){return sim?.fogEnabled!==false;},get running(){return running;},get musicActive(){return !!sim&&!sim.result&&!disposed&&(running||session.online&&sim.time>0);},get hasMatch(){return !!sim;},get campaign(){return sim?.campaign?.progress??null;},get canResume(){return !!sim&&!sim.result&&!session.online&&!disposed;},configureAudio:async options=>{await audio.configure(options);$('#base-audio').textContent=`音效：${audio.enabled?'开':'关'}`;$('#base-audio').setAttribute('aria-pressed',audio.enabled);},pause:pauseLocal,async ready(){if(pendingInitialization&&!await pendingInitialization)throw new Error('基地模拟初始化失败');},openSession:async(section='saves')=>{await pauseLocal();session.open(section);},get online(){return session.online;},activate(active){if(disposed)return;document.body.classList.toggle('rts-active',active);for(const id of ['base-build-menu','rts-inspector','base-hud','base-map-panel','base-objective','campaign-objectives','base-toolbar','battle-controls-hint'])$('#'+id).hidden=!active;if(battle)battle.group.visible=active;if(!active){cancelMobileInput();if(!session.online)pauseLocal();cancel();rangeRing.visible=false;$('#battle-options').open=false;$('#base-inventory').open=false;}else{home();render(true);}},home,update(dt,elapsed=dt,diagnostics=null){if(disposed||!sim)return;if(running&&!session.online&&!document.hidden&&isActive()){saveTimer+=Number.isFinite(elapsed)?Math.max(0,elapsed):0;if(saveTimer>=60){session.save('auto',true);saveTimer%=60;}}
  selected=pruneSelection(selected,sim.units,own);diagnostics?.markPhase('selectionMs');battle.update(sim,Math.max(0,Math.min(Number.isFinite(elapsed)?elapsed:dt,.3)),selected,camera,diagnostics);if(pendingEvents.length){const completed=new Set(['researchComplete','moduleComplete','deployed','ammoReady']),visualEvents=[];for(const e of pendingEvents){if(completed.has(e.type)){if(sim.units.some(u=>u.id===e.source&&own(u)))audio.play(audioEventContext(e,battle.byId),controls.target);}else visualEvents.push(e);}const batch=battle.eventBatch(visualEvents);for(const e of batch.acceptedEvents)audio.play(audioEventContext(e,battle.byId),controls.target);pendingEvents=[];}diagnostics?.markPhase('eventsMs');const inspected=getSelected(),range=blueprint?ENTITIES[blueprint].range:inspected?statsFor(inspected).range:0;rangeRing.visible=!!range&&(blueprint?!!placement:!!inspected);if(rangeRing.visible){const p=blueprint?placement.point:inspected;rangeRing.position.set(p.x,terrainElevation(world(),p,blueprint?'ground':ENTITIES[inspected.kind].mobility??'ground')+.12,p.z);rangeRing.scale.setScalar(range);}if(panKeys.size&&isActive()){const dist=camera.position.distanceTo(controls.target),speed=Math.max(45,dist*1.35)*Math.min(dt,.05);const mx=(panKeys.has('ArrowRight')?1:0)-(panKeys.has('ArrowLeft')?1:0),mz=(panKeys.has('ArrowDown')?1:0)-(panKeys.has('ArrowUp')?1:0);if(mx||mz){const inv=mx&&mz?Math.SQRT1_2:1;camera.position.x+=mx*inv*speed;camera.position.z+=mz*inv*speed;controls.target.x+=mx*inv*speed;controls.target.z+=mz*inv*speed;controls.update();}}uiTimer+=dt;if(uiTimer>=.3){uiTimer=0;render();}clampRTSCamera(camera,controls,world());diagnostics?.markPhase('hudMs');}};
}
