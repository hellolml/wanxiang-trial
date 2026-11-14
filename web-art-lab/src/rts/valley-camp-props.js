import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {valleyRockSurfaceHeight} from './valley-surfaces.js';

// Forest-side supply pockets use existing blocked cells, never working pads.
// The whole cell is stored in the map; supplies are scenery, not extra buildings.
export function addValleyCampProps(world,shape,m){
 if(world.mapId!=='jade-valley'||world.layoutRevision<12)return;
 if(!(world.baseScenery??[]).length)return;
 m.campOrange=new T.MeshStandardMaterial({color:'#bc7739',roughness:.88});
 const bin=mat=>mat===m.trunk?'B_CampTimber':mat===m.dark?'B_CampHardware':mat===m.campOrange?'B_CampSafety':mat===m.bank?'FieldPebbles':mat===m.metal?'B_BaseLaneMarkings':'B_CampPanels';
 for(const p of world.baseScenery){
  const ground=valleyRockSurfaceHeight(world,p.x,p.z);
  const emit=(g,mat,pos)=>{if(g.index){const original=g;g=g.toNonIndexed();original.dispose();}shape(bin(mat),g,mat,[p.x+pos[0],ground+pos[1],p.z+pos[2]]);};
  const box=(size,mat,pos)=>emit(mat===m.metal?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(.07,...size.map(v=>v*.2))),mat,pos);
  const pipe=(r,h,mat,pos,turn=false)=>{const g=new T.CylinderGeometry(r,r,h,16,1);if(turn)g.rotateX(Math.PI/2);emit(g,mat,pos);};
  const metal=(size,pos)=>emit(new T.BoxGeometry(...size),m.metal,pos);
  const bag=(x,y,z)=>shape('FieldPebbles',new RoundedBoxGeometry(.58,.24,.34,1,.1),m.bank,[p.x+x,ground+y,p.z+z]);
  // Weathered split-rail fence and low stacked sandbags frame the forest edge.
  for(const x of [-1.48,0,1.48]){
   box([.15,1.18,.15],m.trunk,[x,.55,-1.38]);
   box([.2,.065,.2],m.dark,[x,1.15,-1.38]);
   for(const y of [.42,.88])metal([.055,.055,.018],[x,y,-1.467]);
  }
  for(const y of [.42,.88])box([3.15,.11,.09],m.trunk,[0,y,-1.38]);
  if(p.kind==='supply'){
   // Pallet slats, corner strips, latch and lid seams remain physical geometry.
   for(let k=0;k<5;k++)box([1.7,.085,.19],m.trunk,[-.56,.055,-.65+k*.22]);
   box([1.32,.92,1.01],m.jade,[-.58,.58,-.1]);
   box([1.38,.1,1.08],m.dark,[-.58,1.095,-.1]);
   for(const x of [-1.2,.04])for(const z of [-.56,.36])box([.075,.88,.075],m.campOrange,[x,.61,z]);
   for(const y of [.34,.86])box([1.34,.06,.035],m.dark,[-.58,y,.419]);
   box([.24,.21,.043],m.campOrange,[-.58,.66,.444]);
   metal([.07,.09,.027],[-.58,.66,.475]);
   for(const z of [-.59,.06,.71]){
    pipe(.255,.86,m.jade,[.95,.44,z]);
    pipe(.269,.055,m.dark,[.95,.05,z]);pipe(.27,.045,m.dark,[.95,.86,z]);
    for(const y of [.25,.66])pipe(.262,.035,m.campOrange,[.95,y,z]);
    pipe(.075,.025,m.metal,[1.04,.894,z+.035]);
   }
   for(let k=0;k<5;k++)bag(-1.2+k*.56,.13,1.13);
   for(let k=0;k<4;k++)bag(-.91+k*.56,.34,1.13);
  }else{
   // Timber and a partly collapsed barricade keep this distinct from a factory.
   for(const [x,y]of [[-.86,.21],[-.36,.21],[-.61,.64]]){
    pipe(.24,2.1,m.trunk,[x,y,.04],true);
    for(const z of [-1.04,1.12])pipe(.19,.02,m.bank,[x,y,z],true);
   }
   for(let k=0;k<5;k++)bag(.2+k*.25,.14,.7-k*.38);
   for(let k=0;k<3;k++)bag(.45+k*.25,.34,.45-k*.38);
   box([.7,.46,.84],m.dark,[1.04,.27,-.37]);
   box([.76,.055,.9],m.campOrange,[1.04,.52,-.37]);
   for(const z of [-.7,-.04])box([.65,.025,.055],m.metal,[1.04,.56,z]);
  }
 }
}
