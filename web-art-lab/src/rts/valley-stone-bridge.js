import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {BRIDGE_HEIGHT} from './terrain-elevation.js';
// A continuous shallow arch spans the navigable river. The old three-arch
// facade put solid piers inside the waterway. All new supports root on the
// banks, and the road/parapets retain their authoritative eight-metre lane.
const archPoint=(angle,outer=false)=>new T.Vector2(
 Math.cos(angle)*(outer?17.62:17.02),.24+Math.sin(angle)*(outer?2.80:2.55));

export function addCompactStoneBridge(shape,m,z){
 const block=(name,size,mat,p)=>shape(name,new RoundedBoxGeometry(...size,1,Math.min(.1,...size.map(v=>v*.2))),mat,p);
 const extrude=(outline,depth,bevel=.035)=>{
  const g=new T.ExtrudeGeometry(outline,{depth,steps:1,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1,curveSegments:32});
  g.translate(0,0,-depth/2);return g;
 };
 for(const side of [-1,1]){
  const edge=z+side*4.65;
  const arch=new T.Shape();arch.moveTo(-22,-.24);arch.lineTo(-22,BRIDGE_HEIGHT-.04);arch.lineTo(22,BRIDGE_HEIGHT-.04);arch.lineTo(22,-.24);arch.lineTo(17.02,-.24);arch.lineTo(17.02,.24);
  for(let j=1;j<=48;j++){const p=archPoint(j*Math.PI/48);arch.lineTo(p.x,p.y);}
  arch.lineTo(-17.02,-.24);arch.closePath();
  shape('ValleyStoneMasonry',extrude(arch,.98,.045),m.bridgeMasonry,[0,0,edge]);
  // Each voussoir is a wedge following the actual elliptical intrados,
  // rather than a rotated rectangular ornament over an unrelated arch.
  for(let j=0;j<25;j++){
   const a=(j+.07)*Math.PI/25,b=(j+.93)*Math.PI/25;
   const points=[archPoint(a),archPoint(a,true),archPoint(b,true),archPoint(b)];
   const wedge=new T.Shape(points);wedge.closePath();
   shape('ValleyStoneMasonry',extrude(wedge,1.12,.018),m.bridgeMasonry,[0,0,edge]);
  }
  for(const x of [-19.65,19.65]){
   block('ValleyStoneMasonry',[4.7,.36,1.25],m.bridgeMasonry,[x,-.04,edge]);
   block('ValleyStoneMasonry',[4.55,.17,1.25],m.bridgeMasonry,[x,1.07,edge]);
   block('ValleyStoneMasonry',[4.45,.16,1.2],m.bridgeMasonry,[x,2.18,edge]);
  }
  block('ValleyStoneMasonry',[44,.18,1.27],m.bridgeMasonry,[0,3.23,edge]);
  // Short parapet panels, thicker coping and chamfered pier caps break the
  // long ruler-straight silhouette. Everything stays outside the road.
  const posts=[-21,-14,-7,0,7,14,21];
  for(let i=1;i<posts.length;i++){
   const x=(posts[i-1]+posts[i])/2;
   block('ValleyStoneMasonry',[6.26,.42,.70],m.bridgeMasonry,[x,3.54,edge]);
   // Individual coping stones have real bevels and open joints. A single
   // six-metre cap made the entire parapet read as one extruded strip.
   for(let k=0;k<4;k++)block('ValleyStoneMasonry',[1.56,.16,.88],m.bridgeMasonry,[x+(k-1.5)*1.595,3.83+(k%2)*.008,edge]);
  }
  for(const x of posts){
   block('ValleyStoneMasonry',[.86,.77,1.02],m.bridgeMasonry,[x,3.64,edge]);
   block('ValleyStoneMasonry',[1.03,.17,1.17],m.bridgeMasonry,[x,4.105,edge]);
  }
  // Short copper scuppers discharge outside the parapet, leaving the deck
  // and the navigable arch completely clear. Reuse existing material batches.
  for(const x of [-10.5,10.5]){
   block('ValleyBridgeJade',[.32,.13,.23],m.jade,[x,3.30,edge+side*.61]);
   for(const dx of [-.15,.15])block('ValleyBridgeGold',[.035,.16,.27],m.metal,[x+dx,3.30,edge+side*.61]);
  }
  for(const x of [-21,21]){
   block('ValleyBridgeJade',[.68,.07,.78],m.jade,[x,4.23,edge]);
   block('ValleyBridgeGold',[.71,.025,.035],m.metal,[x,4.277,edge+side*.36]);
  }
 }
}
