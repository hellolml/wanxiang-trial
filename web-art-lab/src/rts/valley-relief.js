// Shallow broad hills belong to the rendered battlefield, while bridges retain
// their engineered ramps. Roads and starting compounds have graded level aprons.
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export function valleyRelief(world,x,z){
 if(world?.mapId!=='jade-valley'||world.layoutRevision<7)return 0;
 let mask=smooth((Math.abs(x)-50)/25)*smooth(Math.min(x-world.minX,world.maxX-x,z-world.minZ,world.maxZ-z)/12);
 for(const road of world.roads??[]){const dx=road.x2-road.x1,dz=road.z2-road.z1,t=Math.max(0,Math.min(1,((x-road.x1)*dx+(z-road.z1)*dz)/(dx*dx+dz*dz||1))),d=Math.hypot(x-road.x1-t*dx,z-road.z1-t*dz);mask*=smooth((d-road.width/2-3)/12);}
 for(const base of world.spawnLocations??[])mask*=smooth((Math.hypot(x-base.x,z-base.z)-25)/15);
 const wave=.5+.25*Math.sin(x*.047+z*.026)+.25*Math.cos(z*.052-x*.017);
 return mask*(.12+.55*wave);
}
