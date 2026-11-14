import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Synchronous model construction scope. Tactical meshes retain their actual
// platform geometry but omit sub-pixel fasteners and use leaner curved surfaces.
let geometryDetail='inspection';
export const currentGeometryDetail=()=>geometryDetail;
export function withGeometryDetail(detail,build){const old=geometryDetail;geometryDetail=detail;try{return build();}finally{geometryDetail=old;}}
function tacticalGeometry(g){
 if(geometryDetail!=='tactical')return g;
 const p=g.parameters??{};let replacement=null;
 if(g.type==='SphereGeometry')replacement=new T.SphereGeometry(p.radius,16,10,p.phiStart,p.phiLength,p.thetaStart,p.thetaLength);
 else if(g.type==='TorusGeometry')replacement=new T.TorusGeometry(p.radius,p.tube,6,24,p.arc);
 else if(g.type==='LatheGeometry')replacement=new T.LatheGeometry(p.points,16,p.phiStart,p.phiLength);
 if(replacement){g.dispose();return replacement;}return g;
}
export const V = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
function ensureVertexTint(geometry,material){
 // Standard/Physical materials do not supply ShaderMaterial's white fallback.
 // A shared AO/tint palette on an uncoloured attachment otherwise renders black.
 if(material.vertexColors&&!geometry.attributes.color)geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(1),3));
}
export function mesh(parent, geometry, material, p=[0,0,0], r=[0,0,0]) {
  geometry=tacticalGeometry(geometry);
  if(geometryDetail==='tactical'){
    geometry.computeBoundingBox();const size=geometry.boundingBox.getSize(new T.Vector3());
    // These bolts and trim slivers are under one pixel at the tactical camera.
    // Keep long antennas, weapon tubes and all silhouette-bearing equipment.
    if(Math.max(size.x,size.y,size.z)<.105){geometry.dispose();const anchor=new T.Group();anchor.position.set(...p);anchor.rotation.set(...r);parent.add(anchor);return anchor;}
  }
  ensureVertexTint(geometry,material);
  const m = new T.Mesh(geometry,material); m.position.set(...p); m.rotation.set(...r);
  m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
export function box(parent, dimensions, material, p=[0,0,0], radius=.04, r=[0,0,0]) {
  const bevel=Math.min(radius,...dimensions.map(d=>d*.45));
  const geometry=geometryDetail==='tactical'&&bevel<.025?new T.BoxGeometry(...dimensions):new RoundedBoxGeometry(...dimensions,geometryDetail==='tactical'?1:2,bevel);
  return mesh(parent,geometry,material,p,r);
}
export function cylinder(parent,radius,length,material,p=[0,0,0],axis='y',top=radius,segments=32) {
  return mesh(parent,new T.CylinderGeometry(top,radius,length,geometryDetail==='tactical'?Math.min(16,segments):Math.max(radius>=.1?24:segments,segments),1),material,p,axis==='x'?[0,0,Math.PI/2]:axis==='z'?[Math.PI/2,0,0]:[0,0,0]);
}
export function pipe(parent,points,radius,material) {
  return mesh(parent,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>V(...p))),Math.max(geometryDetail==='tactical'?8:16,points.length*(geometryDetail==='tactical'?3:6)),radius,geometryDetail==='tactical'?6:10,false),material);
}
// Horizontal rounded polygon rings: custom armour silhouette, not a scaled cube.
export function armour(parent,rings,material,zoffset=0) {
  const points=[], indices=[], count=32;
  for(const [y,hw,hl,c] of rings) {
    for(let corner=0;corner<4;corner++) {
      const a0=corner*Math.PI/2;
      const cx=(corner===0||corner===3?1:-1)*(hw-c);
      const cz=(corner<2?1:-1)*(hl-c);
      for(let j=0;j<8;j++) {const a=a0+j*Math.PI/14;points.push(cx+Math.cos(a)*c,y,cz+Math.sin(a)*c+zoffset);}
    }
  }
  // Ring starts at +x,+z then goes counter-clockwise when viewed from above.
  for(let k=0;k<rings.length-1;k++)for(let i=0;i<count;i++) {
    const a=k*count+i,b=k*count+(i+1)%count,c=a+count,d=b+count;
    indices.push(a,c,b,b,c,d);
  }
  // Separate planar caps from the rounded side normals. Sharing the fan vertices
  // made broad armour panels shade like cushions rather than cast metal plates.
  for(const top of [false,true]) {
    const source=top?(rings.length-1)*count:0,offset=points.length/3;
    for(let i=0;i<count;i++)points.push(...points.slice((source+i)*3,(source+i)*3+3));
    const center=points.length/3;points.push(0,rings[top?rings.length-1:0][0],zoffset);
    for(let i=0;i<count;i++){const a=offset+i,b=offset+(i+1)%count;indices.push(...(top?[center,b,a]:[center,a,b]));}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(indices);g.computeVertexNormals();
  return mesh(parent,g,material);
}
export function consolidate(group,exclude=new Set()) {
  // Merge direct static children by material. Moving assemblies remain independent.
  const bins=new Map();group.updateMatrixWorld(true);
  for(const c of [...group.children]) {
    if(!c.isMesh||Array.isArray(c.material))continue;
    ensureVertexTint(c.geometry,c.material);if(exclude.has(c))continue;
    const key=c.material.uuid; if(!bins.has(key))bins.set(key,{material:c.material,items:[]});
    c.updateMatrix();const g=c.geometry.clone().applyMatrix4(c.matrix);g.deleteAttribute('uv');g.deleteAttribute('uv1');
    bins.get(key).items.push(g.index?g.toNonIndexed():g);group.remove(c);c.geometry.dispose();
  }
  for(const {material,items}of bins.values()) {if(items.some(g=>g.attributes.color))for(const g of items)if(!g.attributes.color)g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3));const g=mergeGeometries(items,false);mesh(group,g,material);items.forEach(g=>g.dispose());}
}
export function palette() {
  const paint=c=>new T.MeshPhysicalMaterial({color:c,roughness:.48,metalness:.23,clearcoat:.24,clearcoatRoughness:.43});
  return {
    ceramic:paint('#adbbb3'), teal:paint('#237c70'), light:paint('#31566d'), dark:paint('#162e3b'),
    edge:new T.MeshStandardMaterial({color:'#b5975e',metalness:.61,roughness:.4}),
    steel:new T.MeshStandardMaterial({color:'#455969',metalness:.7,roughness:.38}),
    black:new T.MeshStandardMaterial({color:'#111e29',metalness:.25,roughness:.67}),
    rubber:new T.MeshStandardMaterial({color:'#172124',roughness:.94}),
    leather:new T.MeshStandardMaterial({color:'#805430',roughness:.84}),
    red:paint('#d55f31'),
    glass:new T.MeshPhysicalMaterial({color:'#258da8',emissive:'#08758e',emissiveIntensity:.32,metalness:.3,roughness:.23,clearcoat:1}),
    glow:new T.MeshStandardMaterial({color:'#62d9ef',emissive:'#20bde8',emissiveIntensity:1.25,roughness:.28}),
  };
}
// Vehicles follow the reference: grey jade-green hulls, sage armour and khaki service equipment.
// Faction colour lives only on teal panels and remains independent of weapon type.
export function styleMilitaryPalette(p,d={}){
 if(!d.structure){p.ceramic.color.set('#6e826a');p.ceramic.roughness=.68;p.ceramic.clearcoat=.12;p.teal.color.set('#356f64');}
 let secondary=d.structure?'#315368':d.category==='air'?'#4c6559':d.category==='naval'?'#354f49':'#425c50';
 let role='armour';
 if(d.builder||d.repair||d.mineRate||['extractor','fabricator','repair_bay','factory','shipyard','mechworks'].includes(d.id)){secondary=d.structure?'#a96634':'#8b7950';role='engineering';}
 if(d.fx==='flame'){secondary='#a8422b';role='flame';p.red.color.set('#e66c28');p.glass.color.set('#d37124');p.glass.emissive.set('#b94c0d');p.glow.color.set('#ffc56a');p.glow.emissive.set('#ee7218');}
 else if(['lightning','emp','plasma','beam','intercept'].includes(d.fx)||['lab','radar','shield_generator'].includes(d.id)){secondary='#3e4d88';role='energy';p.glass.color.set('#387be0');p.glass.emissive.set('#246bd9');p.glow.color.set('#75c4ff');p.glow.emissive.set('#288ee6');}
 else if(d.fx==='cryo'){secondary='#367ea0';role='cryo';p.glass.color.set('#67c5d1');p.glass.emissive.set('#238ba5');}
 p.light.color.set(secondary);p.light.name=`${role}_secondary_paint`;p.teal.name='faction_jade_paint';p.steel.name='gunmetal_weapon';p.edge.name='brushed_copper';
 return p;
}
export function trackSample(t) {
  const straight=2.65,r=.48,total=2*straight+2*Math.PI*r;
  let s=((t%1)+1)%1*total;
  if(s<straight)return {z:-straight/2+s,y:1.12,dy:0,dz:1};s-=straight;
  if(s<Math.PI*r){const a=s/r;return {z:straight/2+r*Math.sin(a),y:.64+r*Math.cos(a),dy:-Math.sin(a),dz:Math.cos(a)};}s-=Math.PI*r;
  if(s<straight)return {z:straight/2-s,y:.16,dy:0,dz:-1};s-=straight;
  const a=s/r;return {z:-straight/2-r*Math.sin(a),y:.64-r*Math.cos(a),dy:Math.sin(a),dz:-Math.cos(a)};
}
export function makeTank() {
  const root=new T.Group();root.name='Canglei_ArtPrototype';
  const p=palette(),staticBody=new T.Group();root.add(staticBody);staticBody.name='Hull';
  const wheels=[],links=[];
  box(staticBody,[2.4,.36,3.3],p.black,[0,.57,0],.14);
  armour(staticBody,[[.79,1.1,1.65,.26],[.87,1.27,1.85,.3],[1.21,1.27,1.68,.28],[1.37,1.01,1.39,.28]],p.teal);
  // Split front glacis, bumper, recessed headlights and tow loops.
  box(staticBody,[1.58,.09,.83],p.light,[0,1.285,1.18],.1,[-.23,0,0]);
  box(staticBody,[.16,.1,.85],p.red,[.4,1.337,1.18],.015,[-.23,0,0]);
  box(staticBody,[2.4,.12,.16],p.dark,[0,.84,1.76],.05);
  for(const s of [-1,1]) {
    box(staticBody,[.38,.24,.16],p.black,[s*.98,1.17,1.58]);
    box(staticBody,[.27,.065,.025],p.glow,[s*.98,1.2,1.675],.02);
    pipe(staticBody,[[s*.67,.77,1.8],[s*.67,.67,1.94],[s*.88,.67,1.94],[s*.88,.78,1.8]],.035,p.steel);
    // Long hovering fender profile with a sloped nose and independent inset plates.
    const wing=armour(staticBody,[[1.13,.37,1.81,.22],[1.23,.4,1.85,.2],[1.35,.35,1.66,.17]],p.light);wing.position.x=s*1.39;
    for(let j=0;j<3;j++) {
      box(staticBody,[.12,.32,.83],p.teal,[s*1.7,1.02,-.99+j*.98],.055,[0,0,s*.08]);
      box(staticBody,[.017,.022,.57],p.edge,[s*1.77,.935,-.99+j*.98],.006);
      for(const z of [-.3,.3])cylinder(staticBody,.025,.019,p.steel,[s*1.78,1.13,-.99+j*.98+z],'x',.025,8);
    }
    box(staticBody,[.43,.12,.27],p.red,[s*1.4,1.355,-1.26],.025);
    // A dark continuous belt under individual cast links.
    for(let j=0;j<64;j++) {
      const link=new T.Group(),q=trackSample(j/64);
      box(link,[.52,.105,.137],p.steel,[0,0,0],.015);
      box(link,[.31,.035,.085],p.rubber,[0,.064,0],.008);
      consolidate(link);link.position.set(s*1.38,q.y,q.z);link.rotation.x=Math.atan2(-q.dy,q.dz);root.add(link);links.push({mesh:link,index:j,side:s});
    }
    for(let j=0;j<6;j++) {
      const wheel=new T.Group();wheel.position.set(s*1.38,.64,-1.29+j*.516);root.add(wheel);wheels.push(wheel);
      cylinder(wheel,.38,.36,p.rubber,[0,0,0],'x');
      cylinder(wheel,.29,.39,p.teal,[0,0,0],'x');
      cylinder(wheel,.23,.405,p.steel,[0,0,0],'x');
      cylinder(wheel,.17,.425,p.dark,[0,0,0],'x');
      cylinder(wheel,.09,.46,p.edge,[0,0,0],'x',.09,8);
      for(let n=0;n<6;n++){const a=n*Math.PI/3;cylinder(wheel,.025,.435,p.black,[0,Math.cos(a)*.205,Math.sin(a)*.205],'x',.025,8);}
      consolidate(wheel);
    }
    // Rear exhaust with guards, not extra gold trim around every plate.
    cylinder(staticBody,.11,.52,p.black,[s*.8,1.24,-1.47],'y');
    cylinder(staticBody,.14,.34,p.steel,[s*.8,1.23,-1.47],'y');
    cylinder(staticBody,.09,.013,p.black,[s*.8,1.51,-1.47],'y');
    pipe(staticBody,[[s*1.04,1.36,-.6],[s*1.05,1.48,-.66],[s*1.05,1.48,-1.16],[s*1.04,1.36,-1.22]],.027,p.steel);
  }
  for(let j=0;j<8;j++)box(staticBody,[.88,.05,.047],p.black,[0,1.395,-.82-j*.067],.008);
  cylinder(staticBody,.92,.13,p.black,[0,1.4,-.23]);
  cylinder(staticBody,.86,.08,p.edge,[0,1.48,-.23]);
  // Low six-sided turret with a broad glacis and a narrower shoulder line.
  const turret=new T.Group();turret.name='Turret';turret.position.set(0,1.51,-.24);root.add(turret);
  armour(turret,[[0,.88,.81,.3],[.13,1.01,.88,.3],[.51,.78,.74,.32],[.6,.61,.6,.24]],p.teal);
  for(const s of [-1,1]) {
    const cheek=armour(turret,[[.04,.2,.58,.12],[.15,.25,.67,.12],[.43,.17,.57,.1]],p.light,.08);cheek.position.x=s*.84;
    box(turret,[.024,.2,.34],p.dark,[s*1.038,.19,-.17],.015);
    box(turret,[.031,.046,.23],p.glass,[s*1.055,.23,-.17],.009);
    for(let j=0;j<3;j++)box(turret,[.06,.18,.04],p.edge,[s*1.025,.22,.11+j*.07],.01,[0,0,s*.16]);
    pipe(turret,[[s*.57,.52,-.5],[s*.63,.67,-.54],[s*.25,.72,-.58]],.024,p.steel);
  }
  box(turret,[.7,.21,.37],p.black,[0,.24,.79],.08);
  cylinder(turret,.29,.21,p.edge,[0,.23,.86],'z');
  const barrel=new T.Group();barrel.name='Cannon_recoil';barrel.position.set(0,.23,.82);turret.add(barrel);
  cylinder(barrel,.17,1.25,p.dark,[0,0,.7],'z',.2);
  cylinder(barrel,.12,1.9,p.steel,[0,0,1.19],'z',.15);
  for(let j=0;j<4;j++)cylinder(barrel,.205,.075,j%2?p.glass:p.dark,[0,0,.28+j*.2],'z');
  for(const s of [-1,1])pipe(barrel,[[s*.24,-.04,.13],[s*.27,-.04,.32],[s*.2,-.04,.78],[s*.13,-.04,1.1]],.035,p.edge);
  // Tapered muzzle with a real bore and external fins.
  const muzzle=new T.Group();muzzle.position.z=2.04;barrel.add(muzzle);
  const profile=[[.23,-.19],[.23,-.09],[.19,.19],[.125,.21],[.12,.14],[.13,-.19]].map(a=>new T.Vector2(...a));
  mesh(muzzle,new T.LatheGeometry(profile,32),p.dark,[0,0,0],[Math.PI/2,0,0]);
  cylinder(muzzle,.12,.015,p.black,[0,0,-.05],'z');
  for(const s of [-1,1])box(muzzle,[.07,.15,.35],p.light,[s*.22,0,0],.025,[0,s*.09,0]);
  // Offset commander's cupola, optical periscope and cloth rolled kit.
  cylinder(turret,.32,.065,p.dark,[-.26,.61,-.19]);
  cylinder(turret,.28,.052,p.light,[-.26,.65,-.19]);
  pipe(turret,[[-.4,.69,-.21],[-.4,.755,-.21],[-.16,.755,-.21],[-.16,.69,-.21]],.02,p.steel);
  box(turret,[.33,.13,.18],p.dark,[.33,.62,.06],.04);
  box(turret,[.23,.07,.012],p.glass,[.33,.64,.157],.013);
  cylinder(turret,.07,.12,p.dark,[.53,.56,-.42]);
  pipe(turret,[[.53,.6,-.42],[.56,1.02,-.44],[.65,1.49,-.54]],.009,p.steel);
  cylinder(turret,.18,1,p.leather,[0,.35,-.88],'x');
  for(const s of [-1,1])box(turret,[.07,.39,.39],p.dark,[s*.3,.35,-.89],.035);
  // Recognizable twin chevron crest, deliberately sparse.
  for(const s of [-1,1])box(turret,[.07,.022,.29],p.edge,[s*.084,.61,.31],.008,[0,-s*.55,0]);
  consolidate(staticBody);consolidate(turret);consolidate(barrel);consolidate(muzzle);
  root.userData={type:'art-prototype',name:'苍雷 · 装甲战车',version:'three-art-01'};
  return {root,turret,barrel,wheels,links,palette:p,update(t,moving,recoil=0){
    root.position.y=moving?Math.sin(t*8)*.012:0;
    barrel.position.z=.82-recoil*.18;
    if(moving){for(const wheel of wheels)wheel.rotation.x=t*2.8;for(const l of links){const q=trackSample(l.index/64+t*.12);l.mesh.position.set(l.side*1.38,q.y,q.z);l.mesh.rotation.x=Math.atan2(-q.dy,q.dz);}}
  }};
}
