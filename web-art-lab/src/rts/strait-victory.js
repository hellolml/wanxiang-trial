import {allianceOf} from './alliances.js';
import {harborAt,hasStraits} from './reef-harbors.js';
import {frontlineSiteActive} from './frontline-sites.js';

export const STRAIT_GOAL=Object.freeze({bridges:4,reefs:1,seconds:120});
export const straitRule='连续控制 4 座桥头站和 1 座礁站 120 秒，或摧毁敌方总部。争夺中的站点不计入控制数。';

export function configureVictory(sim,mode){
 if(mode==='hq')return;
 if(mode!=='straits'||!hasStraits(sim))throw new Error('当前地图不支持所选的胜利条件');
 sim.straitVictory={alliance:null,seconds:0};
}

// A strict majority of the six bridgeheads precludes simultaneous winners.
// Only the clock and alliance are public. Never publish a list of hidden sites.
function contender(sim){
 const groups=new Map();
 for(const site of sim.frontlineSites){
  if(!frontlineSiteActive(sim,site))continue;
  const id=allianceOf(sim,site.owner);
  const score=groups.get(id)??{bridges:0,reefs:0};
  if(harborAt(site))score.reefs++;
  else score.bridges++;
  groups.set(id,score);
  if(score.bridges>=STRAIT_GOAL.bridges&&score.reefs>=STRAIT_GOAL.reefs)return id;
 }
 return null;
}

export function tickStraitVictory(sim,dt){
 const clock=sim.straitVictory;
 if(!clock||sim.result||!Number.isFinite(dt)||dt<=0)return;
 const leader=contender(sim);
 // Start from the instant at which the last station was captured. Credit no
 // part of the capture tick to the new owner and never inherit another clock.
 if(leader!==clock.alliance){clock.alliance=leader;clock.seconds=0;return;}
 if(leader===null)return;
 clock.seconds+=dt;
 if(clock.seconds<STRAIT_GOAL.seconds-1e-6)return;
 const team=sim.teams.find(t=>!sim.eliminated.includes(t)&&allianceOf(sim,t)===leader);
 if(team===undefined){clock.alliance=null;clock.seconds=0;return;}
 clock.seconds=STRAIT_GOAL.seconds;
 sim.winnerAlliance=leader;sim.winnerTeam=team;
 sim.result=sim.playerCount===2?(team===0?'player':'enemy'):'team:'+team;
}

export function validateStraitVictory(sim){
 const c=sim.straitVictory;
 if(c===undefined)return;
 if(!hasStraits(sim)||!c||Object.keys(c).length!==2||
    !Number.isFinite(c.seconds)||c.seconds<0||c.seconds>STRAIT_GOAL.seconds||c.seconds>sim.time+1e-6||
    (c.alliance===null?c.seconds!==0:!sim.teams.some(t=>allianceOf(sim,t)===c.alliance))||
    (c.seconds===STRAIT_GOAL.seconds&&(!sim.result||sim.winnerAlliance!==c.alliance||allianceOf(sim,sim.winnerTeam)!==c.alliance))||
    (!sim.networkView&&!sim.result&&c.alliance!==null&&contender(sim)!==c.alliance))
  throw new Error('存档海峡控制计时无效');
}

export function straitReadout(sim,team){
 const c=sim.straitVictory;
 if(!c)return '';
 if(c.seconds===STRAIT_GOAL.seconds)return '海峡控制 · 队伍 '+(c.alliance+1)+' 获胜';
 if(sim.result)return '';
 if(c.alliance!==null){
  const name=team!==null&&allianceOf(sim,team)===c.alliance?'我方':'队伍 '+(c.alliance+1);
  return name+'控海 · '+Math.ceil(STRAIT_GOAL.seconds-c.seconds-1e-7)+' 秒';
 }
 if(team===null)return '控海目标 · 4 桥 1 礁';
 const owned=sim.frontlineSites.filter(s=>frontlineSiteActive(sim,s)&&allianceOf(sim,s.owner)===allianceOf(sim,team));
 const reefs=owned.filter(harborAt).length;
 return '桥 '+(owned.length-reefs)+'/4 · 礁 '+reefs+'/1';
}
