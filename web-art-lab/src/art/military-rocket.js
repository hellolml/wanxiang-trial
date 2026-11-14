import * as T from 'three';
import {makeMilitarySixWheel} from './military-six-wheel.js';
import {palette,cylinder,pipe,mesh,consolidate} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
// Tiny fins and rails need sharp manufactured edges, while larger paint panels
// keep a single curved bevel. Repeated small parts do not need 300-face cubes.
const box=(parent,size,mat,pos=[0,0,0],radius=.04,rot=[0,0,0])=>mesh(parent,radius<.02?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(radius,...size.map(v=>v*.45))),mat,pos,rot);
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
// The licensed cab and articulated tyres form an extended three-axle derivative.
// Rear vertices stretch the open service frame only; glass/cab proportions stay
// intact. Launcher, missiles, hydraulics and refit equipment are authored here.
export function makeMilitaryRocket(){
 const {root,palette:p,wheels,muzzles}=makeMilitarySixWheel('rocket');
 const platform=group(root,'RocketPlatform',[0,.91,-1.11]);cylinder(platform,.47,.16,p.dark);cylinder(platform,.39,.11,p.steel,[0,.12,0]);
 for(const s of[-1,1]){box(platform,[.12,.44,.58],p.light,[s*.57,.30,0],.025);cylinder(platform,.11,.19,p.dark,[s*.59,.49,.08],'x',.11,20);pipe(platform,[[s*.43,.05,-.53],[s*.43,.42,.52]],.045,p.steel);}
 const elevation=group(platform,'LauncherElevation',[0,.52,.08]);elevation.rotation.x=-.24;
 for(const z of[-.70,.68])box(elevation,[1.27,.11,.13],p.army,[0,-.21,z],.025);
 const missile=(parent,x,y)=>{
  const g=group(parent,'RocketGuide',[x,y,0]);
  box(g,[.18,.075,1.90],p.dark,[0,-.105,-.02],.018);for(const z of[-.58,.44])cylinder(g,.13,.065,p.steel,[0,0,z],'z',.13,20);
  cylinder(g,.086,1.63,p.light,[0,0,-.06],'z',.086,24);cylinder(g,.094,.065,p.edge,[0,0,.45],'z',.094,24);
  mesh(g,new T.ConeGeometry(.086,.30,24),p.red,[0,0,.905],[Math.PI/2,0,0]);
  for(let i=0;i<4;i++){const a=i*Math.PI/2,fin=box(g,[.013,.14,.29],p.steel,[-Math.sin(a)*.116,Math.cos(a)*.116,-.64],.008);fin.name='RocketTailFin';fin.quaternion.setFromAxisAngle(new T.Vector3(0,0,1),a).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),.10));}
  cylinder(g,.058,.012,p.black,[0,0,-.886],'z',.058,16);const socket=group(g,'Muzzle',[0,0,1.08]);muzzles.push(socket);return g;
 };
 for(const x of[-.43,-.14,.14,.43])missile(elevation,x,0);
 const baseElevation=elevation.rotation.x;
 const model={root,palette:p,muzzles,wheels,platform,elevation,
  update(t,moving,recoil=0){for(const w of wheels)if(moving)w.rotation.x=t*4.5;elevation.rotation.x=baseElevation-recoil*.015;},
  addRocketRefit(level){
   const kit=group(root,`Mk${level}_ChassisEquipment`);kit.userData.upgradeComponent=true;
   const rack=group(elevation,`Mk${level}_RocketRow`);rack.userData.upgradeComponent=true;
   for(const x of[-.29,.29])missile(rack,x,.29);
   box(rack,[.95,.07,.13],p.army,[0,.13,-.65],.015);box(rack,[.95,.07,.13],p.army,[0,.13,.68],.015);
   for(const s of[-1,1]){box(kit,[.15,.27,.65],p.dark,[s*.67,.49,-1.97],.03);box(kit,[.10,.20,.69],p.light,[s*.75,.56,-1.98],.02);box(kit,[.12,.11,.38],p.steel,[s*.75,.40,-2.03],.02);}
   if(level===3){
    for(const x of[-.58,.58])missile(rack,x,.29);
    const fireControl=group(kit,'RocketFireControl',[0,1.34,-.15]);box(fireControl,[.38,.26,.31],p.army,[0,0,0],.035);for(const s of[-1,1]){cylinder(fireControl,.065,.06,p.dark,[s*.09,.06,.19],'z',.065,16);cylinder(fireControl,.044,.012,p.glass,[s*.09,.06,.227],'z',.044,16);}
    pipe(kit,[[.52,.95,-.17],[.52,1.54,-.17],[.49,1.83,-.18]],.015,p.steel);
    for(const s of[-1,1])box(kit,[.04,.19,.40],p.light,[s*.74,.71,.21],.022);
   }
   merge(kit);merge(rack);return model;
  },
  dispose(){const geometries=new Set(),materials=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);materials.add(o.material);}});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();}
 };
 root.userData={...root.userData,unit:'rocket',artRevision:31,preserveArmyPalette:true,utilityBody:'extended-six-wheel-launcher'};merge(root);return model;
}
