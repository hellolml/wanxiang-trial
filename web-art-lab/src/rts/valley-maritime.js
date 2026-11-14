export const VALLEY_ISLANDS=Object.freeze([
 {x:-148,z:-268,rx:30,rz:19},{x:148,z:-268,rx:30,rz:19},
 {x:-148,z:268,rx:30,rz:19},{x:148,z:268,rx:30,rz:19},
 {x:-314,z:0,rx:18,rz:38},{x:314,z:0,rx:18,rz:38}
].map(Object.freeze));
const islandDistances=VALLEY_ISLANDS.map(island=>({...island,radius:Math.min(island.rx,island.rz)}));

export const hasValleySea=world=>world?.mapId==='jade-valley'&&world.layoutRevision>=17;

export function maritimeWaterDistance(point,riverDistance){
 const x=Math.abs(point.x)-224,z=Math.abs(point.z)-180;
 const mainland=Math.hypot(Math.max(x,0),Math.max(z,0))+Math.min(Math.max(x,z),0)-28;
 let distance=Math.min(riverDistance,-mainland+4*Math.sin(Math.abs(point.z)*.045)+3*Math.cos(Math.abs(point.x)*.037));
 if(distance>=19)return distance;
 for(const island of islandDistances){const reach=1-distance/island.radius;if(reach<0||Math.abs(point.x-island.x)>island.rx*reach+1e-9||Math.abs(point.z-island.z)>island.rz*reach+1e-9)continue;const normalized=Math.hypot((point.x-island.x)/island.rx,(point.z-island.z)/island.rz);distance=Math.max(distance,(1-normalized)*island.radius);}
 return distance;
}

export const maritimeIslandCore=point=>VALLEY_ISLANDS.some(island=>Math.hypot((point.x-island.x)/island.rx,(point.z-island.z)/island.rz)<.38);

export function addValleyIslandOil(world){
 for(const [islandId,island]of VALLEY_ISLANDS.entries()){
  const offset=island.rx===30?18:12;
  world.oil.push({id:world.oil.length,x:island.x-Math.sign(island.x)*offset,z:island.z,contested:true,islandId});
 }
}

export function createValleyHarbors(world,riverProfile){
 return world.spawnLocations.map((base,team)=>{
  const side=Math.sign(base.x),compact=world.spawnLocations.length<=8,z=base.z+(compact?11:Math.abs(base.x)<200?-12:12);
  let x;
  if(compact){const river=riverProfile(z);x=river.center+side*(river.halfWidth+8);}
  else{let low=220,high=270;for(let step=0;step<24;step++){const mid=(low+high)/2;if(maritimeWaterDistance({x:mid,z},1000)>0)low=mid;else high=mid;}x=((low+high)/2-8)*side;}
  return{team,x:Math.round(x*2)/2,z};
 });
}

export function valleyHarborReserved(world,point,margin=0){
 for(const harbor of world.harbors??[]){
  if(Math.hypot(point.x-harbor.x,point.z-harbor.z)<6.5+margin)return true;
  const home=world.spawnLocations[harbor.team],dx=harbor.x-home.x,dz=harbor.z-home.z,length=dx*dx+dz*dz,along=Math.max(0,Math.min(1,((point.x-home.x)*dx+(point.z-home.z)*dz)/(length||1)));
  if(Math.hypot(point.x-home.x-along*dx,point.z-home.z-along*dz)<3.3+margin)return true;
 }
 return false;
}

export const MARITIME_GLSL=`
 float valleyMaritimeDistance(vec2 p,float riverDistance){
  vec2 q=abs(p)-vec2(224.,180.);
  float mainland=length(max(q,vec2(0.)))+min(max(q.x,q.y),0.)-28.;
  float distance=min(riverDistance,-mainland+4.*sin(abs(p.y)*.045)+3.*cos(abs(p.x)*.037));
  ${VALLEY_ISLANDS.map(island=>`distance=max(distance,(1.-length((p-vec2(${island.x.toFixed(1)},${island.z.toFixed(1)}))/vec2(${island.rx.toFixed(1)},${island.rz.toFixed(1)})))*${Math.min(island.rx,island.rz).toFixed(1)});`).join('\n  ')}
  return distance;
 }
`;
