import * as T from 'three';
import {valleyRockSurfaceHeight} from './valley-surfaces.js';

// Broad authored silhouettes reuse the existing terrain material batches. The
// bevels belong to the shape itself; no per-bolt meshes or extra draw materials.
function chamferedPrism(width,depth,bottom,top,cut=.18){
 const x=width/2,z=depth/2,k=Math.min(cut,x*.35,z*.35),ring=[[-x+k,-z],[x-k,-z],[x,-z+k],[x,z-k],[x-k,z],[-x+k,z],[-x,z-k],[-x,-z+k]],positions=[],uv=[];
 const triangle=(a,b,c)=>{for(const p of [a,b,c]){positions.push(...p);uv.push(p[0]*.35+p[2]*.2,p[1]*.4);}};
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],loA=[a[0],bottom,a[1]],loB=[b[0],bottom,b[1]],hiA=[a[0],top,a[1]],hiB=[b[0],top,b[1]];
  triangle(loA,hiA,hiB);triangle(loA,hiB,loB);
  triangle([0,top,0],hiB,hiA);triangle([0,bottom,0],loA,loB);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g;
}
// Solid low-pitch industrial roof with sloping shoulders and a narrow flat ridge.
function pitchedRoof(width,depth,eave,ridge){
 const contour=[[-depth/2,eave],[-depth/2+.15,eave+.1],[-.24,ridge],[.24,ridge],[depth/2-.15,eave+.1],[depth/2,eave]],positions=[],uv=[];
 const tri=(a,b,c)=>{for(const p of[a,b,c]){positions.push(...p);uv.push(p[0]*.4,p[2]*.4+p[1]*.3);}};
 for(let i=0;i<contour.length;i++){
  const a=contour[i],b=contour[(i+1)%contour.length];tri([-width/2,a[1],a[0]],[width/2,b[1],b[0]],[width/2,a[1],a[0]]);tri([-width/2,a[1],a[0]],[-width/2,b[1],b[0]],[width/2,b[1],b[0]]);
 }
 for(let i=1;i<contour.length-1;i++)for(const sign of[-1,1]){
  const v=[contour[0],contour[i],contour[i+1]].map(p=>[sign*width/2,p[1],p[0]]);tri(...(sign<0?v:v.reverse()));
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g;
}
export function addValleyIndustrialCompound(world,shape,m){
 if(world.mapId!=='jade-valley'||world.layoutRevision<16)return;
 const bin=mat=>mat===m.bridgeMasonry?'ValleyStoneMasonry':mat===m.jade?'B_CampPanels':mat===m.dark?'B_CampHardware':mat===m.bank?'FieldPebbles':mat===m.metal?'B_BaseLaneMarkings':mat===m.trunk?'B_CampTimber':'B_CampSafety';
 for(const p of world.industrialCompound??[]){
  // Woodland support cells have the same level footing as the adjoining meadow.
  // Vertex bases follow the rendered surface, including the mildly graded apron.
  const emit=(g,mat,position=[0,0,0],rotation=0)=>{
   if(g.index){const indexed=g;g=g.toNonIndexed();indexed.dispose();}
   const v=g.getAttribute('position'),cs=Math.cos(rotation),sn=Math.sin(rotation);
   for(let i=0;i<v.count;i++){
    const ax=v.getX(i),az=v.getZ(i),x=p.x+position[0]+ax*cs+az*sn,z=p.z+position[2]-ax*sn+az*cs;
    v.setXYZ(i,x-p.x,v.getY(i)+position[1]+valleyRockSurfaceHeight(world,x,z),z-p.z);
   }
   g.computeVertexNormals();shape(bin(mat),g,mat,[p.x,0,p.z]);
  };
  const prism=(w,d,lo,hi,mat,x=0,z=0,cut=.14)=>emit(chamferedPrism(w,d,lo,hi,cut),mat,[x,0,z]);
  const box=(w,h,d,mat,x,y,z)=>emit(new T.BoxGeometry(w,h,d),mat,[x,y,z]);
  const cylinder=(r,h,mat,x,y,z,rotate=0)=>{const g=new T.CylinderGeometry(r,r,h,16,1);if(rotate)g.rotateX(rotate);emit(g,mat,[x,y,z]);};
  const orange=m.campOrange??m.metal;
  if(p.kind==='service-wing'){
   prism(7.25,3.35,-.10,.14,m.bridgeMasonry,0,0,.30);
   prism(6.95,3.05,.13,1.82,m.jade,0,0,.28);
   prism(7.12,3.18,1.81,2.01,m.bridgeMasonry,0,0,.27);
   emit(pitchedRoof(7.25,3.35,2.01,2.43),m.jade);
   // Standing seams follow both slopes, not a floating rectangular roof grid.
   for(let i=0;i<9;i++){
    const x=-3.22+i*.8;
    for(const side of[-1,1]){
     const g=new T.BoxGeometry(.045,.035,1.49);g.rotateX(side*.264);
     emit(g,m.dark,[x,2.245,side*.9]);
    }
   }
   box(7.06,.07,.19,m.metal,0,2.47,0);
   // A proper gutter and downpipes frame the service frontage.
   box(7.0,.12,.13,m.dark,0,2.05,1.59);
   for(const x of[-3.28,3.28]){
    cylinder(.057,1.88,m.dark,x,1.09,1.55);
    box(.14,.05,.16,m.metal,x,.54,1.56);
    box(.14,.05,.16,m.metal,x,1.57,1.56);
   }
   // Recessed front bays share a deep lintel; ivory piers divide the long mass.
   for(const x of[-2.48,-.02,2.42]){
    box(1.83,1.27,.04,m.dark,x,.95,1.545);
    for(const side of[-1,1])box(.12,1.36,.15,m.bridgeMasonry,x+side*.97,.92,1.51);
    box(2.03,.14,.17,m.bridgeMasonry,x,1.64,1.50);
    for(let i=0;i<5;i++)box(1.70,.042,.036,m.bank,x,.45+i*.20,1.58);
    box(.21,.24,.09,orange,x+.57,.89,1.62);
   }
   // A raised ventilator and stepped exhaust give the roof an industrial profile.
   prism(1.45,1.14,2.26,2.66,m.dark,-1.72,0,.16);
   prism(1.64,1.28,2.65,2.79,m.metal,-1.72,0,.17);
   for(let i=0;i<4;i++)box(.9,.055,.055,m.bank,-1.72,2.36+i*.067,.59);
   cylinder(.18,.75,m.dark,2.3,2.5,-.68);cylinder(.27,.10,m.metal,2.3,2.91,-.68);
   for(const x of[-3.16,3.16])box(.19,1.63,.18,orange,x,.96,1.37);
   // Side access hatch with a raised frame reads as equipment rather than a cube.
   box(.06,.92,1.36,m.dark,-3.49,.93,-.16);
   box(.08,.78,1.20,m.bank,-3.53,.93,-.16);
   for(const z of[-.52,.20])box(.09,.20,.08,m.metal,-3.58,.93,z);
  }else if(p.kind==='utility-bank'){
   prism(3.35,7.25,-.10,.14,m.bridgeMasonry,0,0,.30);
   // Large stepped switch house beside two storage vessels, rather than a row
   // of identical little crates. Their connecting conduit belongs to this pad.
   prism(3.03,3.15,.14,1.94,m.jade,0,-1.87,.27);
   prism(3.20,3.33,1.92,2.14,m.bridgeMasonry,0,-1.87,.26);
   prism(2.83,2.96,2.14,2.31,m.dark,0,-1.87,.24);
   box(.055,1.18,1.90,m.dark,-1.543,1.03,-1.87);
   for(const z of[-2.79,-.95])box(.16,1.35,.14,orange,-1.51,1.05,z);
   box(.13,.13,2.04,m.bridgeMasonry,-1.51,1.75,-1.87);
   for(let i=0;i<5;i++)box(.07,.035,1.65,m.bank,-1.586,.64+i*.17,-1.87);
   for(const [x,z]of[[-.64,1.35],[.63,2.53]]){
    cylinder(.64,.20,m.dark,x,.25,z);cylinder(.56,2.20,m.jade,x,1.43,z);
    cylinder(.61,.13,m.metal,x,.71,z);cylinder(.61,.13,m.metal,x,2.07,z);
    cylinder(.61,.19,m.dark,x,2.63,z);
    const cap=new T.SphereGeometry(.57,16,6,0,Math.PI*2,0,Math.PI/2);emit(cap,m.jade,[x,2.70,z]);
    cylinder(.12,.38,m.metal,x,2.91,z);
    // Broad access rail and ladder sit inside the reserved vessel footprint.
    box(.06,1.89,.07,m.dark,x-.35,1.34,z+.48);
    box(.06,1.89,.07,m.dark,x+.35,1.34,z+.48);
    for(let n=0;n<7;n++)box(.67,.052,.07,m.metal,x,.54+n*.25,z+.48);
    const rim=new T.TorusGeometry(.49,.035,3,16);rim.rotateX(Math.PI/2);
    emit(rim,m.dark,[x,2.94,z]);
   }
   // A supported pipe spine joins the vessel bay to the switch house, all within
   // the two authoritative blocked cells; it never crosses the factory road.
   cylinder(.13,2.42,m.dark,.87,.64,.43,Math.PI/2);
   for(const z of[-.64,.59])box(.22,.48,.22,m.bridgeMasonry,.87,.32,z);
   box(.31,.25,.30,orange,.86,.68,-.65);
  }else if(p.kind==='fuel-yard'){
   prism(3.35,3.35,-.10,.14,m.bridgeMasonry,0,0,.30);
   // A low retaining wall and an open sided canopy reveal the two horizontal
   // tanks beneath. A single blocked square carries the complete real mass.
   for(const x of[-1.41,1.41]){
    box(.22,1.35,3.02,m.jade,x,.80,0);
    for(const z of[-1.32,1.32])box(.17,2.10,.17,m.dark,x,1.19,z);
   }
   box(2.72,1.35,.20,m.jade,0,.80,-1.40);
   emit(pitchedRoof(3.33,3.33,2.21,2.48),m.jade);
   for(const x of[-.68,.68]){
    cylinder(.43,2.43,m.dark,x,.87,0,Math.PI/2);
    for(const z of[-.98,.98])cylinder(.455,.13,m.metal,x,.87,z,Math.PI/2);
    for(const z of[-.76,.76])box(.53,.38,.21,m.bridgeMasonry,x,.33,z);
    cylinder(.12,.07,m.metal,x,.87,1.24,Math.PI/2);
    // One real flange and dark cap distinguish the tank end from a solid tube.
    cylinder(.25,.035,m.bank,x,.87,1.225,Math.PI/2);
   }
   for(const x of[-1.07,0,1.07]){
    const g=new T.BoxGeometry(.04,.035,1.46);g.rotateX(.174);
    emit(g,m.dark,[x,2.37,.85]);
   }
   box(2.66,.17,.17,orange,0,1.98,1.42);
   box(.60,.45,.11,m.metal,0,1.63,-1.258);
  }
 }
}
