import {statsFor} from './definitions.js';
import {canRideLandingCraft,freeLandingCraft} from './sea-lift.js';
import {isFieldEngineer,CROSSINGS,crossingSeconds} from './strait-works.js';
import {canControl} from './alliances.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const current=u=>u.orderQueue?.[0];
const point=p=>({x:p.x,z:p.z});

// Keep full routes on the authority. Send at most twelve chart markers and
// the distance along the real path, never an enemy's orders or destination.
export function marchView(unit){
 const {route,routeKey,...view}=unit,order=current(unit);
 if(!order||unit.embarkedIn||!route?.length)return view;
 let from=unit,length=0;
 const stride=Math.ceil(route.length/12),path=[];
 for(let i=0;i<route.length;i++){
  const to=route[i];
  length+=distance(from,to);from=to;
  if((i+1)%stride===0||i===route.length-1)path.push(point(to));
 }
 view.march={path,length};
 return view;
}

export function marchSummary(sim,unit){
 const order=unit&&current(unit);
 if(!order)return '';
 if(order.boarding)return '前往登船点 · 登陆艇 '+order.boarding;
 if(order.bridgeWait){
  const id=order.bridgeWait.id,span=CROSSINGS.find(b=>b.id===id),state=sim.crossings?.find(b=>b.id===id);
  return (span?.name??'桥梁')+' · 等待复通 '+(state?crossingSeconds(state,sim.time):0)+' 秒';
 }
 if(order.ferry)return ({pickup:'靠岸接送',sailing:'海运中',unloading:'正在卸载'})[order.ferry.stage]+' · 已上艇 '+(unit.cargoIds?.length??0)+' / '+order.ferry.ids.length;
 if(order.combatTargetId)return '正在交战';
 const speed=Math.min(statsFor(unit).speed,order.pace??Infinity);
 if(!unit.march||!(speed>0))return '';
 const seconds=Math.ceil(unit.march.length/speed);
 return Math.round(unit.march.length)+' 米 · 约 '+(seconds>=60?Math.floor(seconds/60)+' 分 ':'')+seconds%60+' 秒';
}

export function recentAttack(sim,team){
 let hit;
 for(const u of sim.units){
  if(u.team!==team||u.embarkedIn||!(u.lastHitAt>=0)||sim.time-u.lastHitAt>30)continue;
  if(!hit||u.lastHitAt>hit.lastHitAt||u.lastHitAt===hit.lastHitAt&&u.kind==='hq')hit=u;
 }
 return hit;
}

export function quickSelection(sim,team,mode,selected){
 if(team===null)return [];
 const units=sim.units.filter(u=>u.team===team&&u.hp>0&&!u.embarkedIn&&!u.buildRemaining);
 if(mode==='fleet')return units.filter(u=>statsFor(u).mobility==='naval'&&!statsFor(u).structure).slice(0,120);
 if(mode==='waiting')return units.filter(u=>current(u)?.bridgeWait&&!current(u).boarding).slice(0,120);
 const idle=units.filter(u=>isFieldEngineer(u)&&!u.moving&&!u.goal&&!u.buildJobs?.length&&!current(u)&&
  !u.refit&&!u.moduleJob&&!u.deployJob&&!u.reclaimJob&&!u.recycleJob&&!(u.empUntil>sim.time));
 if(!idle.length)return [];
 return [idle[(idle.findIndex(u=>selected.has(u.id))+1)%idle.length]];
}

// Shared control includes orders, but not transfer of allied troops into
// our own landing craft. Keep the ally's queue untouched in a mixed group.
export function liftSelection(sim,team,selected,detour=false){
 const passengers=sim.units.filter(u=>selected.has(u.id)&&canRideLandingCraft(sim,team,u)&&
  (!detour||current(u)?.bridgeWait&&current(u)?.point));
 if(!passengers.length)return {reason:'请选择可登艇的己方陆军'};
 if(!sim.units.some(u=>freeLandingCraft(sim,team,u)))return {reason:'需要一艘空闲且空舱的己方登陆艇'};
 return {ids:passengers.map(u=>u.id)};
}

export function marchMarkup(){
 return `<section id="march-controls" hidden aria-label="沧溟四洲行军">
 <div class="march-pair"><select id="march-formation" aria-label="抵达队形" title="移动或攻击移动时的抵达队形"><option value="block">方阵</option><option value="line">横队</option><option value="column">纵队</option><option value="wedge">楔形</option></select>
 <label title="陆军、舰艇和空军各自按本组最慢的速度前进"><input id="march-pace" type="checkbox"> 同速行军</label></div>
 <div class="march-grid">
 <button data-march="engineer" title="循环选取空闲工程单位">闲工 F3</button>
 <button data-march="fleet" title="选择己方全部舰艇">舰队 F4</button>
 <button data-march="alert" title="定位 30 秒内最近遇袭地点">遇袭 V</button>
 <button data-march="waiting" title="选取等桥的部队">等桥部队</button>
 <button data-march="seaLift" title="选择陆军后点击目标陆地，自动调度空闲登陆艇">海运到…</button>
 <button data-march="skip" title="仅跳过正在等待的过桥指令，保留后续指令">跳过等桥</button>
 </div><button id="march-detour" data-march="detour" hidden>改走海运 · 保留目的地</button>
 <small id="march-summary" role="status"></small></section>`;
}

export function updateMarchControls(root,sim,team,selected,unit){
 root.hidden=sim.mapId!=='four-continents'||team===null;
 if(root.hidden)return;
 let waiting=false,detour=false,passenger=false;
 for(const u of sim.units){
  if(!selected.has(u.id)||u.hp<=0||u.embarkedIn||!canControl(sim,team,u.team))continue;
  const order=current(u),held=order?.bridgeWait&&!order.boarding;
  if(held)waiting=true;
  if(!canRideLandingCraft(sim,team,u))continue;
  passenger=true;
  if(held&&order.point)detour=true;
 }
 root.querySelector('[data-march=skip]').disabled=!waiting||!!sim.result;
 root.querySelector('[data-march=detour]').hidden=!detour||!!sim.result;
 root.querySelector('[data-march=seaLift]').disabled=!passenger||!!sim.result;
 root.querySelector('[data-march=alert]').disabled=!recentAttack(sim,team);
 const summary=root.querySelector('#march-summary'),text=marchSummary(sim,unit);
 if(summary.textContent!==text)summary.textContent=text;
}

export function drawMarch(ctx,sim,team,selected,at){
 if(team===null)return;
 const alert=recentAttack(sim,team);
 if(!selected.size&&!alert)return;
 ctx.save();
 let shown=0;
 for(const u of sim.units){
  if(!selected.has(u.id)||!canControl(sim,team,u.team)||u.hp<=0||u.embarkedIn)continue;
  const order=current(u);
  if(!order&&!u.rally)continue;
  const path=u.march?.path??(u.goal?[u.goal]:order?.point?[order.point]:u.rally?[u.rally]:[]);
  if(!path.length)continue;
  const start=at(u);
  ctx.strokeStyle=order?.bridgeWait?'#ffc17a':order?.ferry||order?.boarding?'#83d6ff':'#96ebcd';
  ctx.lineWidth=1.5;ctx.setLineDash([4,3]);
  ctx.beginPath();ctx.moveTo(start.x,start.y);
  for(const marker of path){const p=at(marker);ctx.lineTo(p.x,p.y);}
  ctx.stroke();ctx.setLineDash([]);
  const end=at(path.at(-1));ctx.strokeRect(end.x-2.5,end.y-2.5,5,5);
  if(++shown===4)break;
 }
 if(alert){
  const p=at(alert);
  ctx.strokeStyle='#ff9079';ctx.lineWidth=2;ctx.strokeRect(p.x-6,p.y-6,12,12);
 }
 ctx.restore();
}

export function transitFeedback(events,team){
 const notices=new Set();
 for(const event of events){
  if(event.team!==team)continue;
  if(event.type==='bridgeWait')notices.add('桥梁暂时封闭，已保留指令。选中等桥部队可改走海运或跳过。');
  if(event.type==='bridgeResume')notices.add('桥面复通，部队正在重新规划路线');
  if(event.type==='seaLift'){
   const text={sailing:'部队已登艇，正在渡海',partial:'登陆艇先行出发，部分部队未能登艇',landed:'海运完成，部队继续前往目的地',cancelled:'乘员未能登艇，海运已取消',blocked:'登陆受阻，乘员仍在艇内，请改选卸载位置'}[event.status];
   if(text)notices.add(text);
  }
 }
 return [...notices];
}
