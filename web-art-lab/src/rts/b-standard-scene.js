import {hasValleyCompound,startingCompound} from './valley-base-layout.js';
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {terrainSurfaceElevation} from './terrain-elevation.js';
// Only low, nonblocking scenery is added to the playable base perimeter.
// Lighting posts and storage equipment sit on the existing apron, clear of exits.
export function addBStandardScene(world,shape,m){
 if(world.mapId!=='jade-valley')return;
 // Grove trees now use the imported environment asset set.
 const block=(name,size,mat,pos,angle=0)=>shape(name,new RoundedBoxGeometry(...size,1,Math.min(.055,...size.map(v=>v*.25))),mat,[pos[0],pos[1]+terrainSurfaceElevation(world,{x:pos[0],z:pos[2]}),pos[2]],[1,1,1],angle);
 for(const b of world.spawnLocations){
  if(hasValleyCompound(world)){
   const {factory:f,oil:o}=startingCompound(world,b);
   for(let i=0;i<12;i++)block('B_BaseLaneMarkings',[.48,.016,.14],m.metal,[b.x-10+i*1.7,.02,b.z+16.5]);
   for(let i=0;i<4;i++)block('B_MaintenanceHatches',[.7,.025,.55],m.dark,[f.x+2.7,.015,f.z-1.6+i*1.2]);
   for(const side of [-1,1]){
    block('B_LoadingBayCorners',[.09,.018,1.2],m.jade,[f.x+side*2.7,.023,f.z+6.2]);
    block('B_LoadingBayCorners',[.65,.018,.09],m.jade,[f.x+side*2.42,.023,f.z+6.76]);
    // Short grates belong on the factory's concrete footing. Repeated black
    // bars through the gravel entrance looked like painted dashed traffic lines.
    block('B_YardDrains',[.38,.012,.72],m.dark,[f.x+side*2.74,.009,f.z+2.5]);
    for(let i=0;i<6;i++)block('FieldPebbles',[.34,.014,.038],m.bank,[f.x+side*2.74,.019,f.z+2.21+i*.116]);
    for(let i=0;i<6;i++)block('B_ServiceSafetyLines',[.27,.016,.075],m.metal,[o.x+side*3.22,.022,o.z-1.85+i*.48],side*.65);
   }
   for(let i=0;i<12;i++)for(const offset of [-.63,.63])block('B_YardTyreTracks',[.16,.01,.36],m.bank,[f.x+offset,.006,f.z+3.6+i*.23]);
   continue;
  }

  for(let i=0;i<9;i++){
   const x=b.x-9+i*1.7;
   block('B_BaseLaneMarkings',[.55,.016,.15],m.metal,[x,.02,b.z+5.9]);
  }
  // Small flat equipment covers are visual texture, not fake interactive crates.
  for(let i=0;i<4;i++)block('B_MaintenanceHatches',[.9,.03,.65],m.dark,[b.x-10,.015,b.z+1+i*1.5]);
  // Flush drains, wheel lanes and loading-bay corners add a working yard without
  // creating decorative obstacles or stealing room from factory exits.
  for(const side of [-1,1]){
   block('B_LoadingBayCorners',[.09,.018,1.2],m.jade,[b.x-7+side*2.6,.023,b.z+5.8]);
   block('B_LoadingBayCorners',[.65,.018,.09],m.jade,[b.x-7+side*2.33,.023,b.z+6.36]);
   for(let i=0;i<15;i++)block('B_YardDrains',[.042,.022,.34],m.dark,[b.x+side*1.83,.024,b.z+7.1+i*.39]);
   // Oil-service pad edging stays outside the extractor's foundation.
   for(let i=0;i<6;i++)block('B_ServiceSafetyLines',[.27,.016,.075],m.metal,[b.x+side*3.22,.022,b.z+10.15+i*.48],side*.65);
  }
  for(let i=0;i<12;i++)for(const offset of [-.63,.63])block('B_YardTyreTracks',[.16,.01,.36],m.bank,[b.x-7+offset,.006,b.z+3.6+i*.23]);
 }
}
