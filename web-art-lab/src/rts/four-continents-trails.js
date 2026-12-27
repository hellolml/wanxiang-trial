import {PLATEAUS,BRIDGES,bridgeProfile} from './four-continents.js';

const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const tracks=[];

// These marks only follow public terrain features. Do not reveal the
// positions of players, deposits, or the state of a destructible crossing.
function route(x,z,ux,uz,len,before,after,turn,bridge=false){
 const reach=35, ax=x-before*ux, az=z-before*uz, bx=x+(len+after)*ux, bz=z+(len+after)*uz;
 tracks.push({x,z,ux,uz,len,before,after,turn,bridge,
  minX:Math.min(ax,bx)-reach,maxX:Math.max(ax,bx)+reach,
  minZ:Math.min(az,bz)-reach,maxZ:Math.max(az,bz)+reach});
}
for(const p of PLATEAUS)for(const r of p.ramps){
 const len=Math.hypot(r.x2-r.x1,r.z2-r.z1);
 const turn=Math.sin(r.x1*.71+r.z1*.13);
 route(r.x1,r.z1,(r.x2-r.x1)/len,(r.z2-r.z1)/len,len,100+32*turn,69+14*turn,turn);
}
for(const b of BRIDGES){
 const {length,extension}=bridgeProfile(b);
 const ux=(b.x2-b.x1)/length,uz=(b.z2-b.z1)/length;
 for(const end of [-1,1]){
  if(!b.full && end===1)continue;
  const from=end<0?-extension:length+extension;
  route(b.x1+ux*from,b.z1+uz*from,ux*end,uz*end,0,0,b.full?174:88,end*.87,true);
 }
}

export function localTrails(x0,z0,x1,z1){
 return tracks.filter(r=>r.maxX>=x0&&r.minX<=x1&&r.maxZ>=z0&&r.minZ<=z1);
}

// Reserve the visible ruts beyond an engineered approach as well. For
// placement only, never used by the navigation grid.
const probe=new Int16Array(3);
export function onTrail(x,z,height,margin=0){
 probe[0]=0;
 trailAt(tracks,x,z,height,probe,0);
 return probe[0]>.08*32767 && Math.abs(probe[1])<(3.9+margin)*(32767/24);
}

// Store signed lateral distance even on the outermost sample. Resetting
// it at the shoulder makes the wheel ruts fold back into the verge.
export function trailAt(list,x,z,height,lane,index) {
 let best=0, side=0, shoulder=0;
 for(const r of list){
  if(x<r.minX||x>r.maxX||z<r.minZ||z>r.maxZ)continue;
  const u=x-r.x, v=z-r.z;
  const s=u*r.ux+v*r.uz;
  if(s < -r.before || s>r.len+r.after) continue;
  const out=Math.max(0,-s,s-r.len);
  const run=s<0?r.before:r.after;
  const t=out/run;
  const bend=smooth((out-(r.bridge?36:0))/run);
  const d=u*r.uz-v*r.ux-r.turn*(13+7*Math.sin(s*.042))*bend;
  const a=Math.abs(d);
  if(a>24)continue;
  const approach=r.bridge ? smooth((s-18)/34) : 1;
  const terrace=1-smooth(out/26);
  const flat=Math.max(1-smooth(Math.abs(height-2.2)/1.4),1-smooth(Math.abs(height-22)/2.6));
  const wear=r.bridge ? .6*approach*flat : terrace+(1-terrace)*flat*.63;
  const fade=1-smooth((t-.27)/.73);
  const value=wear*fade*smooth((height-.67)/1.18);
  const score=value*(1-smooth(a/24));
  if(score<=best)continue;
  best=score;
  side=d;
  lane[index]=Math.round(32767*value*(1-smooth((a-15)/8)));
  shoulder=r.bridge?0:terrace;
 }
 lane[index+1]=Math.round(side*(32767/24));
 lane[index+2]=Math.round(32767*shoulder);
}
