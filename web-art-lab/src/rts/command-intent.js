import {salvageAt} from './strait-ui.js';
import {canSalvage} from './reef-harbors.js';
import {areAllied,canControl} from './alliances.js';
import {ENTITIES,isFactory,statsFor} from './definitions.js';

export const ORDER_NAMES={seaLift:'自动海运',reclaim:'打捞',rally:'集结点',move:'移动',attack:'追击',attackMove:'攻击移动',patrol:'巡逻',repair:'维修',guard:'护卫',follow:'跟随'};

// Pointer/touch input share this decision: a hostile click carries its identity,
// while a factory click sets a rally and never accidentally starts an attack.
export function contextCommand(sim,team,ids,point,target=null,{append=false}={}){
 const units=sim.units.filter(u=>ids.includes(u.id)&&u.hp>0&&canControl(sim,team,u.team));
 if(!units.length)return null;
 const payload={ids:units.map(u=>u.id),append};
 if(units.every(u=>ENTITIES[u.kind].structure))return units.some(u=>isFactory(statsFor(u)))?{type:'order',payload:{...payload,point},kind:'rally'}:null;
 if(target?.hp>0&&!areAllied(sim,team,target.team))return{type:'attack',payload:{...payload,targetId:target.id},kind:'attack'};
 if(target?.hp>0&&areAllied(sim,team,target.team)&&!ids.includes(target.id)&&units.every(u=>statsFor(u).repair))return{type:'repair',payload:{...payload,targetId:target.id},kind:'repair'};
 if(target?.hp>0&&areAllied(sim,team,target.team)&&!ids.includes(target.id))return{type:'guard',payload:{...payload,targetId:target.id},kind:'guard'};
 if(!append&&!target&&units.length===1&&units[0].team===team&&canSalvage(units[0])){
  const wreck=salvageAt(sim,team,point);
  if(wreck)return {type:'reclaim',payload:{id:units[0].id,wreckId:wreck.id},kind:'reclaim'};
 }
 return{type:'move',payload:{...payload,point},kind:'move'};
}

export function groupMembers(sim,team,slot){
 const ids=sim.controlGroups?.[team]?.[slot]??[];
 return ids.filter(id=>sim.units.some(u=>u.id===id&&u.hp>0&&!u.embarkedIn&&canControl(sim,team,u.team)));
}
export function groupShortcut(event){
 if(event.altKey||event.metaKey||event.repeat||!/^Digit[0-9]$/.test(event.code))return null;
 return{slot:Number(event.code.slice(-1)),save:!!event.ctrlKey,add:!!event.shiftKey};
}

// An ordinary touch on terrain dismisses a building selection. Explicit orders
// and desktop right-clicks continue through their separate command paths.
export function dismissStructureSelection(sim,ids){
 const units=sim.units.filter(u=>ids.includes(u.id)&&u.hp>0);
 return units.length>0&&units.every(u=>ENTITIES[u.kind].structure);
}
