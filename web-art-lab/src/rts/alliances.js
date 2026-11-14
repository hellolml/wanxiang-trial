// Player ownership remains distinct from alliance membership. Old saves and
// two-player training battles have no allianceIds and therefore retain FFA rules.
export const MAX_ALLIANCE_PLAYERS=32,MAX_TRANSFER=10000;
const teamId=value=>Number.isInteger(value)&&value>=0&&value<MAX_ALLIANCE_PLAYERS;
export function allianceOf(sim,team){if(!teamId(team))return null;const alliance=sim?.allianceIds?.[team];return teamId(alliance)?alliance:team;}
export function areAllied(sim,a,b){return teamId(a)&&teamId(b)&&(a===b||allianceOf(sim,a)===allianceOf(sim,b));}
export function areEnemies(sim,a,b){return teamId(a)&&teamId(b)&&!areAllied(sim,a,b);}
export function canControl(sim,controller,owner){return teamId(controller)&&teamId(owner)&&!(sim?.eliminated??[]).includes(controller)&&(controller===owner||sim?.sharedControl===true&&areAllied(sim,controller,owner));}
export function validateAllianceOptions(playerCount,allianceIds,sharedControl=false){
 if(!Number.isInteger(playerCount)||playerCount<2||playerCount>32)throw new Error('联盟玩家数量无效');
 if(allianceIds!==undefined&&(!Array.isArray(allianceIds)||allianceIds.length!==playerCount||Array.from(allianceIds).some(value=>!teamId(value))))throw new Error('联盟分队设置无效');
 if(typeof sharedControl!=='boolean')throw new Error('共享控制设置无效');
 return{allianceIds:allianceIds?[...allianceIds]:Array.from({length:playerCount},(_,i)=>i),sharedControl};
}
export function transferResources(sim,fromTeam,toTeam,amount){
 if(sim.result)return{ok:false,reason:'对局已经结束'};
 if(!teamId(fromTeam)||!teamId(toTeam)||fromTeam>=sim.playerCount||toTeam>=sim.playerCount||fromTeam===toTeam||!areAllied(sim,fromTeam,toTeam))return{ok:false,reason:'只能向其他盟友转账'};
 if((sim.eliminated??[]).includes(fromTeam)||(sim.eliminated??[]).includes(toTeam))return{ok:false,reason:'已淘汰玩家不能收取或转出资源'};
 if(!Number.isSafeInteger(amount)||amount<1||amount>MAX_TRANSFER)return{ok:false,reason:`单笔转账必须为 1—${MAX_TRANSFER} 的整数`};
 if(!Number.isFinite(sim.wallet?.[fromTeam])||sim.wallet[fromTeam]<amount)return{ok:false,reason:'转账余额不足'};
 if(!Number.isFinite(sim.wallet?.[toTeam])||sim.wallet[toTeam]+amount>1e9)return{ok:false,reason:'盟友资源余额已达上限'};
 sim.wallet[fromTeam]-=amount;sim.wallet[toTeam]+=amount;sim.events??=[];sim.events.push({type:'transfer',fromTeam,toTeam,amount,time:sim.time});return{ok:true,fromTeam,toTeam,amount};
}

// UI numbers are 1–32; simulation ownership/alliance IDs remain zero-based.
export const ALLIANCE_MODES=Object.freeze(['ffa','teams','custom']);
export const allianceLabel=id=>teamId(id)?`队伍 ${id+1}`:'未分队';
export const allianceColor=id=>`hsl(${((teamId(id)?id:0)*137.5+155)%360} 45% 45%)`;
export function resizeDeploymentAlliances(current,opponents){
 if(!Number.isInteger(opponents)||opponents<0||opponents>31)throw new Error('电脑席位必须为 0—31');
 const count=Math.max(2,opponents+1),out=Array.isArray(current)?current.slice(0,count):[];
 if(Array.from(out).some(id=>!teamId(id)))throw new Error('队伍编号必须为 1—32');
 while(out.length<count){const used=new Set(out);out.push(Array.from({length:32},(_,i)=>i).find(id=>!used.has(id)));}return out;
}
export function buildDeploymentAllianceIds(opponents,mode='ffa',current){
 if(!ALLIANCE_MODES.includes(mode))throw new Error('请选择有效阵营规则');
 const out=resizeDeploymentAlliances(mode==='custom'?current:[],opponents);
 if(opponents===0)return[0,1];
 if(mode==='teams')for(let i=0;i<out.length;i++)out[i]=i%2;
 if(mode==='custom'&&current!==undefined){if(!Array.isArray(current)||current.length!==out.length)throw new Error('分队配置与参战席位数量不一致');validateAllianceOptions(out.length,current);}
 if(new Set(out).size<2)throw new Error('至少保留两支敌对队伍才能开始作战');return out;
}
