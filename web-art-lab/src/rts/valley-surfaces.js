import * as T from 'three';
import {terrainSurfaceElevation} from './terrain-elevation.js';
import {touchesBridgeheadBank} from './valley-bank-layout.js';
const woodlandGrades=new WeakMap();
// Level planted groves and raised ridges share a broad eroded shoulder. The
// previous binary height switch made a continuous cliff around every grove.
export function woodlandRockHeight(world,x,z,height){
 if(world.layoutRevision<16||Math.abs(x)<56)return height;
 let distances=woodlandGrades.get(world);
 const cell=world.cellSize,reach=12,stride=world.cols+1;
 if(!distances){
  distances=new Float32Array(stride*(world.rows+1)).fill(reach);
  const contacts=[...(world.baseGroves??[])];
  for(let r=0;r<world.rows;r++)for(let c=0;c<world.cols;c++)if(world.terrain[r*world.cols+c]===0)
   contacts.push({x:world.minX+(c+.5)*cell,z:world.minZ+(r+.5)*cell});
  for(const grove of contacts){
   const radius=reach+cell/2;
   for(let r=Math.max(0,Math.ceil((grove.z-radius-world.minZ)/cell));r<=Math.min(world.rows,Math.floor((grove.z+radius-world.minZ)/cell));r++)
    for(let c=Math.max(0,Math.ceil((grove.x-radius-world.minX)/cell));c<=Math.min(world.cols,Math.floor((grove.x+radius-world.minX)/cell));c++){
     const dx=Math.max(0,Math.abs(world.minX+c*cell-grove.x)-cell/2),dz=Math.max(0,Math.abs(world.minZ+r*cell-grove.z)-cell/2);
     const i=r*stride+c;distances[i]=Math.min(distances[i],Math.hypot(dx,dz));
    }
  }
  woodlandGrades.set(world,distances);
 }
 const c=Math.round((x-world.minX)/cell),r=Math.round((z-world.minZ)/cell);
 if(c<0||r<0||c>world.cols||r>world.rows)return height;
 const t=distances[r*stride+c]/reach,blend=t*t*(3-2*t),ground=terrainSurfaceElevation(world,{x,z})-.08;
 const bankTransition=Math.max(0,Math.min(1,(Math.abs(x)-56)/16)),ridgeWeight=bankTransition*bankTransition*(3-2*bankTransition);
 return height+(ground+Math.max(0,height-ground)*blend-height)*ridgeWeight;
}
export function valleyRockHeight(x,z,world){
 const ridge=Math.exp(-(((Math.abs(x)-100)/34)**2+((Math.abs(z)-65)/25)**2));
 const sculpted=world?.layoutRevision>=8;
 const ridgeHeight=(sculpted?1.15:3.1)+ridge*(sculpted?3.25:8.5)+Math.sin(x*.09+z*.055)*(sculpted?.35:.85)+Math.sin(z*.26-x*.18)*.42+Math.sin(z*.12+x*.17)*.28;
 const transition=Math.max(0,Math.min(1,(Math.abs(x)-48)/24)),blend=transition*transition*(3-2*transition);
 // Broad bridge shoulders read as an eroded rock terrace, not a flat grass
 // verge with isolated pebbles. Land-facing edges still descend to the meadow.
 const bankHeight=(touchesBridgeheadBank(world,x,z)?2.05:1.05)+.32*Math.sin(z*.19+x*.12)+.22*Math.sin(z*.41-x*.29);
 return bankHeight*(1-blend)+ridgeHeight*blend;
}
// A shared polygon definition keeps prop grounding identical to the rendered top.
function rockCellPolygon(world,c,r){
 const cell=world.cellSize,x=world.minX+c*cell,z=world.minZ+r*cell;
 const rock=(c,r)=>c>=0&&r>=0&&c<world.cols&&r<world.rows&&world.terrain[r*world.cols+c]===2;
 const exposed=[!rock(c-1,r),!rock(c,r+1),!rock(c+1,r),!rock(c,r-1)];
 const flatForest=(px,pz)=>world.layoutRevision>=12&&(world.baseGroves??[]).some(g=>Math.abs(g.x-px)<=cell/2+.01&&Math.abs(g.z-pz)<=cell/2+.01);
 const groundContacts=new Set();
 const points=[[x,z],[x,z+cell],[x+cell,z+cell],[x+cell,z]].map(([px,pz])=>[px,flatForest(px,pz)?terrainSurfaceElevation(world,{x:px,z:pz})-.08:(world.baseGroves??[]).some(g=>Math.abs(g.x-px)<=cell/2+.01&&Math.abs(g.z-pz)<=cell/2+.01)?.18:woodlandRockHeight(world,px,pz,valleyRockHeight(px,pz,world)),pz]);
 for(const p of points){const vc=Math.round((p[0]-world.minX)/cell),vr=Math.round((p[2]-world.minZ)/cell);
  // On the land side the bank returns to ground level, while the river-facing
  // edge retains its eroded height. Shared occupancy keeps seams watertight.
  if(Math.abs(p[0])<60||world.layoutRevision>=16){
   const touchesLand=[[-1,-1],[0,-1],[-1,0],[0,0]].some(([dc,dr])=>{
    const cc=vc+dc,rr=vr+dr;return cc>=0&&rr>=0&&cc<world.cols&&rr<world.rows&&world.terrain[rr*world.cols+cc]===0;
   });
   // Modern bank toes meet the meadow itself. A raised 14 cm rim made
   // every occupied cell read as a separate cut-out tile under shadows.
   if(touchesLand&&!flatForest(p[0],p[2])){p[1]=world.layoutRevision>=14?terrainSurfaceElevation(world,{x:p[0],z:p[2]})-.08:.06;if(world.layoutRevision>=16)groundContacts.add(p);}
  }
  // River shoulders are low eroded terraces, not two-metre grass wedges.
  // Leave ridge heights and flat woodland pads alone. Shared grid coordinates
  // ensure neighbouring cells and their props use the same lowered profile.
  if(world.layoutRevision>=14&&Math.abs(p[0])<60&&!flatForest(p[0],p[2])&&p[1]>.06){
   const ground=terrainSurfaceElevation(world,{x:p[0],z:p[2]});p[1]=ground+Math.max(0,p[1]-ground)*.38;
  }
  const left=rock(vc-1,vr-1)||rock(vc-1,vr),right=rock(vc,vr-1)||rock(vc,vr),north=rock(vc-1,vr-1)||rock(vc,vr-1),south=rock(vc-1,vr)||rock(vc,vr);
  const bevel=(world.layoutRevision>=8?1.1:.68)+(world.layoutRevision>=8?.25:.30)*Math.sin(p[0]*.39+p[2]*.27)+(world.layoutRevision>=8?.1:.14)*Math.sin(p[2]*.81-p[0]*.56);
  // Level woodland shares the meadow's complete footprint. Bevels here would
  // expose the lower scenic apron as a dark square around each occupied cell.
  if(!flatForest(p[0],p[2])){
   if(left!==right)p[0]+=left?-bevel:bevel;if(north!==south)p[2]+=north?-bevel:bevel;
  }
  // Bevels move the contact across a curved bridge ramp. Keeping the height
  // from the old grid corner leaves a raised, dark knife-edge above the slope.
  if(groundContacts.has(p))p[1]=terrainSurfaceElevation(world,{x:p[0],z:p[2]})-.08;
 }
 const polygon=[],walls=[];
 for(let i=0;i<4;i++){
  const prev=(i+3)%4,next=(i+1)%4,diagonal=[[-1,-1],[-1,1],[1,1],[1,-1]][i];
  if(exposed[prev]&&exposed[i]&&!rock(c+diagonal[0],r+diagonal[1])){
   // Trimming a corner must not lift a graded land contact back toward
   // the tall neighbouring river edge; that created triangular raised toes.
   const blend=q=>{const p=points[i].map((v,k)=>world.layoutRevision>=14&&k===1&&v<=.06?v:v*.76+q[k]*.24);if(groundContacts.has(points[i]))p[1]=terrainSurfaceElevation(world,{x:p[0],z:p[2]})-.08;return p;};
   polygon.push(blend(points[prev]),blend(points[next]));walls.push(true,exposed[i]);
  }else{polygon.push(points[i]);walls.push(exposed[i]);}
 }
 return {polygon,walls};
}
// Interpolated bank triangles must follow the same curved bridge approach as
// the adjacent meadow, including points between the authoritative grid corners.
function gradeBankPoint(world,p){
 if(world.layoutRevision>=16)p[1]=Math.max(p[1],terrainSurfaceElevation(world,{x:p[0],z:p[2]})-.08);
 return p;
}
// Low river terraces need a graded surface rather than one large planar fan.
// Both rendering and prop grounding consume these exact triangles.
function topTriangles(world,points){
 const modern=world.layoutRevision>=8;
 if(!modern)return points.slice(1,-1).map((p,i)=>[points[0],p,points[i+2]]);
 const center=gradeBankPoint(world,points.reduce((p,q)=>p.map((v,k)=>v+q[k]/points.length),[0,0,0]));
 const rounded=world.layoutRevision>=14&&Math.abs(center[0])<60&&center[1]>.10;
 const triangles=[];
 for(let edge=0;edge<points.length;edge++){
  const a=points[edge],b=points[(edge+1)%points.length],segments=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/1.1);
  for(let i=0;i<segments;i++){
   const at=t=>gradeBankPoint(world,a.map((v,k)=>v+(b[k]-v)*t)),outerA=at(i/segments),outerB=at((i+1)/segments);
   if(!rounded){triangles.push([center,outerA,outerB]);continue;}
   const inward=(p,t)=>gradeBankPoint(world,p.map((v,k)=>center[k]+(v-center[k])*(k===1?t*t*(3-2*t):t)));
   const a1=inward(outerA,1/3),b1=inward(outerB,1/3),a2=inward(outerA,2/3),b2=inward(outerB,2/3);
   triangles.push([center,a1,b1],[a1,a2,b2],[a1,b2,b1],[a2,outerA,outerB],[a2,outerB,b2]);
  }
 }
 return triangles;
}
export function valleyRockSurfaceHeight(world,x,z){
 const c=Math.floor((x-world.minX)/world.cellSize),r=Math.floor((z-world.minZ)/world.cellSize),{polygon}=rockCellPolygon(world,c,r);
 for(const [a,b,d] of topTriangles(world,polygon)){
  const area=(b[0]-a[0])*(d[2]-a[2])-(b[2]-a[2])*(d[0]-a[0]);
  if(Math.abs(area)<1e-12)continue;
  const v=((x-a[0])*(d[2]-a[2])-(z-a[2])*(d[0]-a[0]))/area,w=((b[0]-a[0])*(z-a[2])-(b[2]-a[2])*(x-a[0]))/area;
  if(v>=-1e-6&&w>=-1e-6&&v+w<=1.000001)return a[1]*(1-v-w)+b[1]*v+d[1]*w;
 }
 return valleyRockHeight(x,z,world);
}
// Keep every silhouette inside authoritative rock cells. Interior tile edges
// share heights; only exposed faces receive the sculpted stratified profile.
export function valleyCliffs(world){
 const positions=[],uv=[],colors=[],shelfMask=[],cell=world.cellSize;
 const rock=(c,r)=>c>=0&&r>=0&&c<world.cols&&r<world.rows&&world.terrain[r*world.cols+c]===2;
 // Shared vertex profiles prevent cracks between neighbouring wall strips.
 // The inward direction depends on occupied quadrants, never the current cell.
 const wallPoint=(p,t)=>{
  const vc=Math.round((p[0]-world.minX)/cell),vr=Math.round((p[2]-world.minZ)/cell);
  let nx=0,nz=0;
  for(const [dc,dr]of [[-1,-1],[0,-1],[-1,0],[0,0]])if(rock(vc+dc,vr+dr)){nx+=dc+.5;nz+=dr+.5;}
  const length=Math.hypot(nx,nz)||1;
  const rawFracture=(world.layoutRevision>=8?.72+.28*Math.sin(p[0]*.43+p[2]*.31)+.24*Math.sin(p[0]*1.9+p[2]*1.7+t*11.):.42+.20*Math.sin(p[0]*.43+p[2]*.31))*Math.sin(t*Math.PI);
  // The new narrow banks can leave a single bevelled rock cell. Keep its
  // sidewall below the top instead of bowing across the prop grounding point.
  const fracture=world.layoutRevision>=11?Math.min(.45,Math.max(0,p[1]+.15)*.18,rawFracture):rawFracture;
  return [p[0]+nx/length*fracture,p[1]*t-.15*(1-t),p[2]+nz/length*fracture];
 };
 const tri=(a,b,c,top=false)=>{for(const p of [a,b,c]){positions.push(...p);shelfMask.push(top?1:0);uv.push(top?p[0]*.14:(p[0]+p[2])*.22,top?p[2]*.14:p[1]*.35);const moss=top?Math.max(0,Math.sin(p[0]*.18)*Math.cos(p[2]*.13))*.35:0,shade=top?1:.7+Math.min(1,p[1]/5)*.23;colors.push(shade*(1-moss*.4),shade,shade*(1-moss*.5));}};
 for(let r=0;r<world.rows;r++)for(let c=0;c<world.cols;c++){
  if(!rock(c,r))continue;const x=world.minX+c*cell,z=world.minZ+r*cell;
  const {polygon:points,walls}=rockCellPolygon(world,c,r);
  const modern=world.layoutRevision>=8;
  for(const [a,b,c] of topTriangles(world,points)){
   // Modern rock cells already have a meadow surface underneath. Flat grove
   // triangles coincide with it and produce rectangular material/depth seams.
   // Bilinear relief and triangle interpolation differ by millimetres on
   // level grove pads. A 2 cm tolerance excludes those duplicate faces,
   // while retaining raised shoulders and the separate river-bank surface.
   const groundLevel=world.layoutRevision>=16&&[a,b,c].every(p=>Math.abs(p[0])>=60&&Math.abs(p[1]-(terrainSurfaceElevation(world,{x:p[0],z:p[2]})-.08))<.02);
   if(!groundLevel)tri(a,b,c,true);
  }
  for(let edge=0;edge<points.length;edge++){
   const a=points[edge],b=points[(edge+1)%points.length],segments=modern?Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/1.1):1;
   for(let segment=0;segment<segments;segment++){
    const lerp=t=>gradeBankPoint(world,a.map((v,k)=>v+(b[k]-v)*t)),topA=lerp(segment/segments),topB=lerp((segment+1)/segments);
    
    if(!walls[edge])continue;let pa=[topA[0],-.15,topA[2]],pb=[topB[0],-.15,topB[2]];
    // A low woodland apron does not need the same six vertical bands as a
    // raised ridge. Each shared vertex owns its bands; zipper triangulation
    // joins unlike heights without cracks or unmatched neighbouring edges.
    const layers=p=>modern?Math.max(2,Math.min(6,Math.ceil((p[1]+.15)/.65))):4;
    const na=layers(topA),nb=layers(topB);let ia=0,ib=0;
    while(ia<na||ib<nb){
     const nextA=ia<na?(ia+1)*nb:Infinity,nextB=ib<nb?(ib+1)*na:Infinity;
     if(nextA===nextB){
      const qa=wallPoint(topA,++ia/na),qb=wallPoint(topB,++ib/nb);
      tri(pa,pb,qb);tri(pa,qb,qa);pa=qa;pb=qb;
     }else if(nextA<nextB){const qa=wallPoint(topA,++ia/na);tri(pa,pb,qa);pa=qa;}
     else{const qb=wallPoint(topB,++ib/nb);tri(pa,pb,qb);pb=qb;}
    }
   }
  }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setAttribute('rockShelfMask',new T.Float32BufferAttribute(shelfMask,1));g.computeVertexNormals();
 if(world.layoutRevision>=14){
  // Lighting crosses duplicated UV/material vertices continuously. Restrict the
  // smoothing to upward low-bank faces. Sidewalls must not pull thin woodland
  // apron normals downward; distant ridges keep their fractured faces.
  const p=g.attributes.position,n=g.attributes.normal,shared=new Map();
  const key=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(5)).join(',');
  for(let i=0;i<p.count;i++){if(Math.abs(p.getX(i))>=60||n.getY(i)<=.25)continue;const k=key(i);if(!shared.has(k))shared.set(k,new T.Vector3());shared.get(k).add(new T.Vector3().fromBufferAttribute(n,i));}
  for(const normal of shared.values())normal.normalize();
  for(let i=0;i<p.count;i++){if(Math.abs(p.getX(i))>=60||n.getY(i)<=.25)continue;const normal=shared.get(key(i));n.setXYZ(i,normal.x,normal.y,normal.z);}
 }
 return g;
}
export function featherRoadMaterial(material){
 material.transparent=true;material.depthWrite=false;
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float edgeOpacity; attribute float roadMargin; attribute float roadDistance; attribute float roadSignedDistance; attribute float roadAlong; varying float vEdgeOpacity; varying float vRoadMargin; varying float vRoadDistance; varying float vRoadSignedDistance; varying float vRoadAlong; varying vec2 vRoadWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\nvEdgeOpacity=edgeOpacity; vRoadMargin=roadMargin; vRoadDistance=roadDistance; vRoadSignedDistance=roadSignedDistance; vRoadAlong=roadAlong; vRoadWorld=(modelMatrix*vec4(transformed,1.)).xz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   varying float vEdgeOpacity; varying float vRoadMargin; varying float vRoadDistance; varying float vRoadSignedDistance; varying float vRoadAlong; varying vec2 vRoadWorld;
   float dirtHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float dirtNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(dirtHash(i),dirtHash(i+vec2(1,0)),f.x),mix(dirtHash(i+vec2(0,1)),dirtHash(i+vec2(1,1)),f.x),f.y);}
  `).replace('#include <color_fragment>',`#include <color_fragment>
   float grit=dirtNoise(vRoadWorld*2.4),packed=dirtNoise(vRoadWorld*.37);
   float roadPatch=dirtNoise(vRoadWorld*.115+vec2(17.,9.));
   vec3 packedEarth=mix(vec3(.225,.177,.108),vec3(.355,.285,.181),packed*.62+grit*.38);
   diffuseColor.rgb=mix(diffuseColor.rgb,packedEarth,.67)*(.91+grit*.12);
   // Distinct dry dust and damp compacted soil; all detail follows the existing
   // road field and cannot imply a new route or alter navigation.
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.165,.115),smoothstep(.63,.87,roadPatch)*.27);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.32,.21),smoothstep(.66,.91,packed)*.16);
   float wheelDrift=(dirtNoise(vRoadWorld*.12+vec2(23.,17.))-.5)*.26;
   // Preserve the sign through interpolation, then take the absolute value.
   // Interpolating absolute vertex distances flattened every centre-spanning triangle.
   float wheelDistance=abs(vRoadSignedDistance);
   float roadDetail=1.-smoothstep(.18,.6,length(fwidth(vRoadWorld*2.4)));
   float rut=max(1.-smoothstep(.12,.48,abs(wheelDistance-.92-wheelDrift)),1.-smoothstep(.16,.56,abs(wheelDistance-1.65-wheelDrift))*.45);
   float treadAA=max(fwidth(vRoadAlong*3.2),.015);
   float tread=1.-smoothstep(.07,.15+treadAA,abs(fract(vRoadAlong*3.2)-.5));
   float rutWear=rut*(.57+packed*.43);
   tread*=roadDetail;
   // Small grass survivors break up the wheel-free centre and the broken verge.
   float vergeGrass=(1.-smoothstep(.12,.85,vRoadMargin))*smoothstep(.36,.68,dirtNoise(vRoadWorld*1.2+11.));
   float centreGrass=(1.-smoothstep(.08,.42,wheelDistance))*smoothstep(.62,.82,dirtNoise(vRoadWorld*.72+23.));
   float grassBreak=max(vergeGrass*.45,centreGrass*.22);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.22,.076)*(.88+packed*.17),grassBreak);
   diffuseColor.rgb*=1.-rutWear*(.20+tread*.055);
   vec2 pebbleCell=floor(vRoadWorld*3.1),pebbleUV=fract(vRoadWorld*3.1)-.5;
   vec2 pebbleOffset=vec2(dirtHash(pebbleCell+11.),dirtHash(pebbleCell+37.))*.42-.21;
   float pebbleRadius=.045+dirtHash(pebbleCell+19.)*.035;
   float pebbleAA=max(length(fwidth(vRoadWorld*3.1)),.018);
   float pebble=(1.-smoothstep(pebbleRadius,pebbleRadius+pebbleAA,length(pebbleUV-pebbleOffset)))*step(.82,dirtHash(pebbleCell));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.32,.26),pebble*.48*roadDetail);
   float roadHeight=(grit*.007-rutWear*.018+pebble*.012)*roadDetail;
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   // Screen derivatives shade shallow ruts and grit without extra geometry,
   // maps, draw calls or deep grooves that would disguise walkable terrain.
   vec3 roadDx=dFdx(-vViewPosition),roadDy=dFdy(-vViewPosition);
   vec3 roadR1=cross(roadDy,normal),roadR2=cross(normal,roadDx);
   float roadDet=dot(roadDx,roadR1);
   if(abs(roadDet)>1.e-8)normal=normalize(abs(roadDet)*normal-sign(roadDet)*(dFdx(roadHeight)*roadR1+dFdy(roadHeight)*roadR2));
  `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   roughnessFactor=clamp(roughnessFactor-rutWear*.08,.75,1.);
  `).replace('#include <alphatest_fragment>',`float vergeWear=(dirtNoise(vRoadWorld*.57+vec2(13.,7.))-.5)*.85+(dirtNoise(vRoadWorld*1.8)-.5)*.30;
   // A broad broken verge fades into the existing meadow. Distance remains in
   // metres, rather than a clamped per-vertex opacity that produced straight
   // constant-width bands at tactical zoom.
   float roadEdge=smoothstep(-.02,1.45,vRoadMargin+vergeWear);
   float edgeAA=max(fwidth(vRoadMargin),.015);
   roadEdge*=smoothstep(-edgeAA,edgeAA,vRoadMargin);
   diffuseColor.a *= roadEdge;\n#include <alphatest_fragment>`);
 };
 material.customProgramCacheKey=()=> 'valley-feather-road-v7';
 return material;
}
