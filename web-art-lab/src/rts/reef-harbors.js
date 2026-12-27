import {areAllied} from './alliances.js';
import {statsFor} from './definitions.js';

// The control ring stays on solid ground, clear of both the mines and the
// landing lane. The deep end of each existing quay serves the ships.
export const HARBOR_RULES=Object.freeze({vision:112,repairRadius:18,repairRate:6,peaceSeconds:8});
export const REEF_HARBORS=Object.freeze([
 {station:'strait-6',name:'中北礁船台',x:-298,z:-284,yaw:-.37246},
 {station:'strait-7',name:'中南礁船台',x:-212,z:414,yaw:-.0407},
].map(Object.freeze));

export const SALVAGE_GROUNDS=Object.freeze([
 {id:'strait-wreck-north',x:-60,z:-148},
 {id:'strait-wreck-south',x:60,z:148},
].map(Object.freeze));
export const SALVAGE_VALUE=200;
export const SALVAGE_RADIUS=7;
export const canSalvage=u=>u?.kind==='repair_ship'||u?.kind==='amphibious_builder';
export const hasStraits=sim=>sim.mapId==='four-continents'&&sim.world?.layoutRevision>=6&&!sim.campaignId;
export const harborAt=site=>site?.id==='strait-6'?REEF_HARBORS[0]:site?.id==='strait-7'?REEF_HARBORS[1]:null;
export const initialSalvage=()=>SALVAGE_GROUNDS.map(p=>({...p,amount:SALVAGE_VALUE,kind:'battleship',salvage:true}));

// One berth per quay. Apply the same tie-break on every peer and after load.
// Neither submarines nor amphibious units parked on land can use this berth.
export function serviceVessel(sim,site,dock,dt){
 let target=null,lowest=1;
 for(const u of sim.units){
  if(!(u.hp>0)||u.moving||u.embarkedIn||u.refit||u.buildRemaining>0||u.recycleJob||u.empUntil>sim.time||
     sim.time-Math.max(u.lastHitAt??-100,u.lastGunfire??-100)<HARBOR_RULES.peaceSeconds||
     Math.abs(u.x-dock.x)>HARBOR_RULES.repairRadius||Math.hypot(u.x-dock.x,u.z-dock.z)>HARBOR_RULES.repairRadius||
     !areAllied(sim,site.owner,u.team))continue;
  const d=statsFor(u);
  if(d.category!=='naval'||d.domain==='submerged'||d.structure||u.hp>=d.hp||
     d.mobility==='hover'&&!sim.isAccessible('patrol',u))continue;
  if(u.id===site.berthId){target=u;break;}
  const fraction=u.hp/d.hp;
  if(fraction<lowest||fraction===lowest&&u.id<target.id){lowest=fraction;target=u;}
 }
 if(!target){delete site.berthId;return;}
 const maximum=statsFor(target).hp;
 target.hp=Math.min(maximum,target.hp+dt*HARBOR_RULES.repairRate);
 if(target.hp<maximum)site.berthId=target.id;
 else delete site.berthId;
}

export function validateSalvage(sim){
 if(sim.mapId==='four-continents'&&sim.world.layoutRevision===5){
  if(sim.wrecks)sim.wrecks=sim.wrecks.filter(w=>!w.salvage);
  return;
 }
 const seen=new Set();
 for(const w of sim.wrecks??[]){
  const ground=SALVAGE_GROUNDS.find(p=>p.id===w.id);
  if(!ground&&!w.salvage)continue;
  if(!hasStraits(sim)||!ground||seen.has(w.id)||w.x!==ground.x||w.z!==ground.z||w.salvage!==true||
     w.kind!=='battleship'||!Number.isFinite(w.amount)||w.amount<0||w.amount>SALVAGE_VALUE)
   throw new Error('海峡残骸无效');
  seen.add(w.id);
 }
}
