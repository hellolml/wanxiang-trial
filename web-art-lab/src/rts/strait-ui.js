import {CROSSINGS,CROSSING_RULES,ROCK_PASSES,nearbyWorks,worksAction,isFieldEngineer,crossingSeconds} from './strait-works.js';
import {REEF_HARBORS,HARBOR_RULES,canSalvage,hasStraits,SALVAGE_RADIUS} from './reef-harbors.js';
import {visibilityAt} from './visibility.js';
import {areAllied} from './alliances.js';
import {statsFor} from './definitions.js';

const distance=(u,v)=>Math.hypot(u.x-v.x,u.z-v.z);
const current=(sim,team,p)=>team===null||visibilityAt(sim,team,p)===2;
const card=(name,text,buttons='')=>'<div class="tactical-card"><b>'+name+'</b><p>'+text+'</p>'+buttons+'</div>';

export function salvageAt(sim,team,point){
 if(!hasStraits(sim))return null;
 return sim.wrecks?.find(w=>w.salvage&&w.amount>0&&distance(w,point)<=SALVAGE_RADIUS&&current(sim,team,w));
}

// Only change the inspector when a unit enters or leaves working range,
// a phase changes, or a new wreck is actually seen. Never key it on time.
export function straitControls(sim,team,u,action){
 if(!u||u.team!==team||u.embarkedIn||u.buildRemaining>0||!hasStraits(sim))return '';
 let html='';
 const r=CROSSING_RULES,near=nearbyWorks(sim,u);
 if(near){
  const {site,state,station}=near;
  const button=label=>action(worksAction(near),label,{id:u.id,siteId:site.id});
  if(!station){
   html+=state.phase==='clearing'?card(site.name,'岩堆爆破中'):
    card(site.name,'清除这处岩堆后，双方都能走这条侧坡。',button('爆破开路 · '+r.passCharge+' 资金'));
  }else if(state.phase==='warning'){
   html+=card(site.name,'两端桥头均可免费拆除引信。',button('拆除引信'));
  }else if(state.phase==='closed'){
   html+=card(site.name,'桥面将自动复通，抢修可缩短等待时间。',button('抢修 '+r.repairTime+' 秒 · '+r.repair+' 资金'));
  }else if(state.phase==='repairing'){
   html+=card(site.name,'桥面抢修中');
  }else{
   html+=card(site.name,'控制本端桥头站后可布设引信。预警 '+r.warning+' 秒，断桥 '+r.closure+' 秒。',button('布设爆破 · '+r.charge+' 资金'));
  }
 }else if(isFieldEngineer(u)&&sim.crossings){
  html+=card('地形工程','停在桥头站或侧坡岩堆 '+r.radius+' 米内可操作桥梁或开路。');
 }
 if(canSalvage(u)){
  let buttons='';
  for(const w of sim.wrecks??[]){
   if(!w.salvage||!w.amount||!current(sim,team,w))continue;
   buttons+=action('reclaim','打捞'+(w.z<0?'北':'南')+'海峡残骸 · +'+w.amount,{id:u.id,wreckId:w.id});
  }
  html+=card('海上打捞',buttons?'靠近残骸后作业 5 秒，受击时暂停。':'海峡中可打捞的沉船用金色菱形标出。',buttons);
 }
 const d=statsFor(u);
 if(d.category==='naval'&&d.domain!=='submerged'&&!d.structure){
  const berth=REEF_HARBORS.find(p=>distance(p,u)<130);
  if(berth){
   const site=sim.frontlineSites?.find(s=>s.id===berth.station);
   const active=site?.known!==false&&site?.owner!=null&&!site.contested&&areAllied(sim,team,site.owner);
   html+=card(berth.name,active&&site.berthId===u.id?'船台维修中 · 每秒恢复 '+HARBOR_RULES.repairRate+' 耐久':active?'灯塔预警 '+HARBOR_RULES.vision+' 米。停在船台 '+HARBOR_RULES.repairRadius+' 米内，脱战 '+HARBOR_RULES.peaceSeconds+' 秒后优先修复受损最重的一艘水面舰。':'岛上礁站由友军控制且没有争夺时，船台可提供维修。');
  }
 }
 return html;
}

const phases={warning:'爆破倒计时',closed:'断桥',repairing:'抢修中'};
export function crossingStatus(sim){
 if(!sim.crossings)return '';
 return sim.crossings.filter(c=>phases[c.phase]).map(c=>{
  const label=CROSSINGS.find(b=>b.id===c.id).name.replace('跨海大','');
  return label+' '+phases[c.phase]+' '+crossingSeconds(c,sim.time)+'秒';
 }).join(' · ');
}

export function straitMessage(e,sim,team){
 if(e.type==='salvaged'&&e.team===team)return '打捞完成 · +'+e.value+' 资金';
 if(e.type==='bridgeState'){
  const b=CROSSINGS.find(s=>s.id===e.id);
  if(b)return b.name+' · '+({open:'通行正常',warning:'即将爆破，两端桥头可拆除引信',closed:'桥面中断，舰船可通行',repairing:'正在抢修'})[e.phase];
 }
 if(e.type==='rockPass'&&e.phase==='open'&&current(sim,team,e))
  return ROCK_PASSES.find(s=>s.id===e.id)?.name+'已通行';
 return '';
}

export function drawStraits(ctx,sim,team,at){
 if(!hasStraits(sim))return;
 ctx.save();
 ctx.lineWidth=1.6;
 for(const w of sim.wrecks??[]){
  if(!w.salvage||!w.amount||!current(sim,team,w))continue;
  const {x,y}=at(w);
  ctx.strokeStyle='#ffc453';ctx.fillStyle='#302712';
  ctx.beginPath();ctx.moveTo(x-4,y);ctx.lineTo(x,y-4);ctx.lineTo(x+4,y);ctx.lineTo(x,y+4);ctx.closePath();ctx.fill();ctx.stroke();
 }
 for(const p of ROCK_PASSES){
  const state=sim.rockPasses?.find(c=>c.id===p.id);
  if(!state||state.phase==='open'||team!==null&&!visibilityAt(sim,team,p))continue;
  const {x,y}=at(p);
  ctx.strokeStyle=state.phase==='clearing'?'#ffb360':'#d1c198';
  ctx.beginPath();ctx.moveTo(x-3,y+2);ctx.lineTo(x,y-2);ctx.lineTo(x+3,y+2);ctx.stroke();
 }
 for(const b of CROSSINGS){
  const phase=sim.crossings?.find(c=>c.id===b.id)?.phase;
  if(!phases[phase])continue;
  const {x,y}=at(b),r=phase==='warning'?5+Math.sin(sim.time*6):4;
  ctx.strokeStyle=phase==='closed'?'#ff765d':phase==='warning'?'#ffd45e':'#67f3c8';
  ctx.beginPath();ctx.moveTo(x-r,y-r);ctx.lineTo(x+r,y+r);ctx.moveTo(x-r,y+r);ctx.lineTo(x+r,y-r);ctx.stroke();
 }
 ctx.restore();
}

// The compact side-control layout keeps the inspector closed by default.
// Mirror the validated commands near the selection button. Refer back to
// the actual command, so prices, disabled reasons and network handling agree.
export function updateStraitHud(quick,banner,sim,selected,mode,source){
 const status=crossingStatus(sim);
 if(banner.textContent!==status)banner.textContent=status;
 banner.hidden=!status;
 banner.dataset.warning=String(!!sim.crossings?.some(c=>c.phase==='warning'));
 if(!selected||mode||!hasStraits(sim)||sim.result){
  quick.hidden=true;
  return;
 }
 const buttons=source.querySelectorAll('[data-strait]');
 const signature=Array.from(buttons,b=>b.dataset.command+b.dataset.payload+b.textContent+b.title+b.disabled).join('|');
 if(quick.dataset.content!==signature){
  quick.dataset.content=signature;
  quick.replaceChildren();
  for(const b of buttons){
   const button=document.createElement('button');
   button.type='button';button.dataset.quick=b.dataset.command;button.textContent=b.textContent;
   button.title=b.title;button.disabled=b.disabled;
   const {command,payload}=b.dataset;
   button.onclick=()=>{
    const target=Array.from(source.querySelectorAll('[data-strait]')).find(item=>
     item.dataset.command===command&&item.dataset.payload===payload);
    if(target&&!target.disabled)target.click();
   };
   quick.appendChild(button);
   if(b.title&&buttons.length===1){
    const reason=document.createElement('small');reason.textContent=b.title;quick.appendChild(reason);
   }
  }
 }
 quick.hidden=!buttons.length;
}

