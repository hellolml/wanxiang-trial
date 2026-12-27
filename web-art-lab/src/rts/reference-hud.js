import {purchaseSummary} from './purchase-summaries.js';
import {unitPortraitMarkup} from './unit-portraits.js';
import {BY_ID} from '../units/catalog.js';
import {ENTITIES,REFITS,productionTime} from './definitions.js';

import {hudIcon} from './hud-icons.js';
export {hudIcon};

// Purchase cards identify the battlefield role at a glance. Keep roster names
// in accessible labels and tooltips, which also retain all existing bindings.
const purchaseRoles={tank:'主战坦克',antiair:'防空导弹车',rocket:'导弹车',artillery:'自行火炮',engineer:'维修车',scout:'侦察车'};
export const productionCardLabel=n=>purchaseRoles[n.id]??n.name;

export function productionMarkup(u,available){
 const primary=['tank','antiair','rocket','artillery','engineer','scout'];available=[...available].sort((a,b)=>(primary.includes(a.id)?primary.indexOf(a.id):99)-(primary.includes(b.id)?primary.indexOf(b.id):99));
 const surcharge=id=>u.autoRefit>1?REFITS[id].cost.slice(0,u.autoRefit-1).reduce((a,b)=>a+b,0):0;
 return `<p class="factory-construction-note"${u.buildRemaining>0?'':' hidden'}>设施施工中，完工后开放生产与集结。</p><div id="factory-catalog" tabindex="0" aria-label="可生产兵种"> <div class="production-grid">${available.map(n=>`<button data-produce="${n.id}" aria-label="生产 ${n.name}">${unitPortraitMarkup(n.id)}<span>${productionCardLabel(n)}<small class="produce-subtitle">${n.name} · ${n.subtitle}</small><small class="produce-function">${purchaseSummary(n)}</small><small class="produce-reason"></small></span><em>${hudIcon('coin')} ${n.cost+surcharge(n.id)}<small class="produce-time">${productionTime(n)} 秒</small></em></button>`).join('')}</div></div>
 <div class="factory-footer"><div class="section-label"><span>生产队列 <small>(${u.queue.length}/8)</small></span><small>点按取消</small></div><div id="production-queue">${u.queue.map((j,i)=>`<button data-cancel-job="${i}" aria-label="取消生产 ${BY_ID[j.kind].name}" title="取消 ${BY_ID[j.kind].name}并退款">${unitPortraitMarkup(j.kind)}<span class="queue-cancel" aria-hidden="true">×</span><small id="job-${i}"></small><progress class="production-progress" id="job-progress-${i}" max="1" value="0" aria-label="${BY_ID[j.kind].name}生产进度"></progress></button>`).join('')||'<p class="model-note queue-empty">暂无生产订单</p>'}</div>
 <button id="factory-rally" class="factory-rally" title="选择地图位置作为出厂集结点">${hudIcon('flag')}<span>集结点<small>${u.rally?'已设置':'出厂待命'}</small></span><canvas id="factory-rally-preview" width="80" height="32" aria-hidden="true"></canvas><span class="rally-target">${hudIcon('target')}</span></button></div>`;
}
// The full reason remains on the card's title/accessible help. A compact badge
// preserves the unit name, model and price in the narrow reference purchase grid.
export function productionReasonLabel(reason){
 if(!reason)return '';
 const tier=reason.match(/此工厂升至 (T[23])/);if(tier)return `${tier[1]} 解锁`;
 if(reason.includes('资金不足'))return '资金不足';
 if(reason.includes('人口')||reason.includes('单位上限'))return '部队已满';
 if(reason.includes('队列'))return '队列已满';
 return reason.length>8?reason.slice(0,7)+'…':reason;
}
export function factoryRefitMarkup(){return `<label class="opening-label factory-refit-label">出厂整备<select id="factory-refit"><option value="1">Mk I · 标准出厂</option><option value="2">Mk II · 支付改装费</option><option value="3">Mk III · 支付两次改装费</option></select></label>`;}

export function buildPurchaseMarkup(d){return `<button class="build-card" data-build="${d.id}" aria-pressed="false">${unitPortraitMarkup(d.id)}<span><b>${d.name}</b><small class="build-function">${purchaseSummary(d)}</small><small data-build-reason="${d.id}">${d.buildTime} 秒施工</small></span><em>${d.cost}</em></button>`;}

export function buildPurchaseReason(sim,kind,team){
 if(team===null)return '观战模式不能建造';
 if(sim.result||sim.eliminated?.includes(team))return '战斗已经结束';
 const requirement=sim.buildRequirement(kind,team);if(requirement)return requirement;
 const shortage=Math.ceil(ENTITIES[kind].cost-(sim.wallet[team]??0));
 return shortage>0?`资金不足，还需 ${shortage}`:'';
}

export function constructionReadout(sim,unit){
 if(!unit||!(unit.buildRemaining>0))return null;
 const status=sim.constructionStatus(unit),progress=Math.max(0,Math.min(1,1-unit.buildRemaining/ENTITIES[unit.kind].buildTime)),remaining=`剩余 ${Math.ceil(unit.buildRemaining)} 秒工作量`;
 return{progress,percent:Math.floor(progress*100),state:status.active?'active':status.assigned?'waiting':'paused',title:status.active?'正在施工':status.assigned?'工程车赶往 / 等候施工':'施工已暂停',detail:status.active?`${status.active} 辆到场 · ${remaining}`:status.assigned?`${status.assigned} 辆已指派 · ${remaining}`:`尚无工程车接手 · ${remaining}`,action:status.assigned?'增援施工':'指派工程车'};
}

export function incomeMarkup(unit,definition){
 const building=unit.buildRemaining>0;
 return `<div class="income-card"><small>${building?'完工后每秒收入':'每秒收入'}</small><strong>+${Math.round(definition.income[unit.level-1])}</strong><span>${building?'施工尚未完成，当前不产生收入。':'升级与泵芯改变收益，设施被摧毁后停止产钱。'}</span></div>`;
}
