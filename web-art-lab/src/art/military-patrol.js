import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette,mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
import {navalBlock} from './military-naval-geometry.js';
const group=(p,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);p.add(g);return g;};
const panel=(p,size,mat,pos=[0,0,0],r=.02,rotation=[0,0,0])=>mesh(p,new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),mat,pos,rotation);
const finish=g=>g.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
export function patrolHullGeometry(){
 const outline=[[-.48,-1.43],[.48,-1.43],[.60,-.93],[.61,-.25],[.56,.42],[.39,1.05],[.16,1.43],[0,1.59],[-.16,1.43],[-.39,1.05],[-.56,.42],[-.61,-.25],[-.60,-.93]];
 const rings=[[.04,.28,.88],[.19,.78,.97],[.39,1,1],[.50,1.01,1]],positions=[],indices=[],n=outline.length;
 for(const [y,sx,sz]of rings)for(const [x,z]of outline)positions.push(x*sx,y,z*sz);
 for(let r=0;r<rings.length-1;r++)for(let i=0;i<n;i++){const a=r*n+i,b=r*n+(i+1)%n;indices.push(a,b+n,b,a,a+n,b+n);}
 for(let i=1;i<n-1;i++){indices.push(0,i,i+1);const top=(rings.length-1)*n;indices.push(top,top+i+1,top+i);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
function taperedWheelhouse(){
 const rings=[[0,.39,.43,-.47],[.23,.39,.40,-.46],[.55,.32,.21,-.40]],positions=[],indices=[];
 for(const [y,x,front,back]of rings)positions.push(-x,y,back,x,y,back,x,y,front,-x,y,front);
 for(let ring=0;ring<2;ring++)for(let edge=0;edge<4;edge++){const a=ring*4+edge,b=ring*4+(edge+1)%4;indices.push(a,b+4,b,a,a+4,b+4);}
 indices.push(0,1,2,0,2,3,8,10,9,8,11,10);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
export function makeMilitaryPatrol(){
 const root=new T.Group(),p=palette(),muzzles=[],barrels=[],screws=[];root.name='Wanxiang_patrol';
 p.army=p.teal.clone();p.army.color.set(army.hull);p.army.name='neutral_army_painted_steel';p.light.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');p.glass.color.set('#284d58');p.glass.emissive.set('#153541');p.glass.emissiveIntensity=.10;
 for(const mat of [p.army,p.light,p.dark]){mat.roughness=.79;mat.metalness=.18;mat.clearcoat=.04;}
 const hull=group(root,'Hull'),shell=group(hull,'PlaningPatrolHull');mesh(shell,patrolHullGeometry(),p.army);
 const deck=group(hull,'NonSlipPatrolDeck');panel(deck,[.99,.055,1.88],p.dark,[0,.52,-.28],.07);panel(deck,[.58,.03,.66],p.dark,[0,.524,.82],.06);
 // Narrow chine rails break up the painted sides; the majority of the hull
 // stays army green, with only a small identification plate in faction colour.
 for(const side of [-1,1]){
  pipe(hull,[[side*.48,.38,-1.36],[side*.61,.38,-.77],[side*.60,.38,.17],[side*.47,.38,.77],[side*.21,.38,1.35]],.023,p.rubber);
  for(const z of [-1.09,-.81])panel(hull,[.025,.065,.22],p.steel,[side*.60,.27,z],.012);
  for(const z of [-1.18,1.04]){cylinder(hull,.028,.11,p.steel,[side*(z>0?.33:.40),.59,z],'y',.028,12);panel(hull,[.12,.018,.045],p.steel,[side*(z>0?.33:.40),.65,z],.005);}
  const drive=group(hull,'SternWaterjet',[side*.30,.27,-1.44]);cylinder(drive,.102,.18,p.dark,[0,0,-.05],'z',.102,20);cylinder(drive,.074,.012,p.black,[0,0,-.148],'z',.074,16);
  const rotor=group(drive,'PatrolImpeller',[0,0,-.16]);for(let blade=0;blade<5;blade++)panel(rotor,[.10,.027,.014],p.steel,[0,0,0],.005,[0,0,blade*Math.PI*2/5]);screws.push(rotor);
  pipe(hull,[[side*.44,.62,-1.30],[side*.47,.62,-.99],[side*.43,.62,-.61]],.018,p.steel);
 }
 const bridge=group(hull,'ArmouredPatrolWheelhouse',[0,.55,-.34]);mesh(bridge,taperedWheelhouse(),p.army);panel(bridge,[.72,.055,.66],p.light,[0,.575,-.09],.025);
 for(const x of [-.18,.18])panel(bridge,[.24,.13,.02],p.glass,[x,.43,.298],.012,[-.536,0,0]);
 for(const side of [-1,1]){panel(bridge,[.02,.12,.40],p.glass,[side*.343,.44,-.08],.012);panel(bridge,[.018,.19,.16],p.dark,[side*.40,.16,-.20],.014);panel(bridge,[.025,.045,.06],p.edge,[side*.413,.17,-.17],.01);for(let rung=0;rung<3;rung++)panel(bridge,[.05,.025,.04],p.steel,[side*.419,.05+rung*.06,-.42],.006);}
 const antenna=group(bridge,'PatrolRadioAerial',[.22,.59,-.25]);cylinder(antenna,.011,.55,p.dark,[0,.28,0],'y',.006,12);const marks=group(bridge,'FactionIdentification');panel(marks,[.19,.025,.14],p.teal,[0,.618,-.06],.01);
 const arch=group(bridge,'RakedPatrolSensorArch',[0,.60,-.34]);for(const side of[-1,1])pipe(arch,[[side*.30,0,0],[side*.23,.28,-.10],[side*.10,.28,-.10]],.025,p.army);panel(arch,[.56,.065,.16],p.army,[0,.29,-.10],.012);for(const side of[-1,1])cylinder(arch,.027,.035,side>0?p.red:p.glow,[side*.25,.34,-.10],'y',.027,8);
 const spray=group(hull,'FacetedBowSprayShields');for(const side of[-1,1]){const shield=group(spray,'BowSprayShield',[side*.43,.53,.90]);shield.rotation.y=side*-.26;mesh(shield,navalBlock(.065,.19,.62,.62),p.army);panel(hull,[.028,.11,.43],p.light,[side*.59,.43,-.20],.006);}
 const machinery=group(hull,'PatrolEngineHatches',[0,.55,-1.03]);panel(machinery,[.68,.035,.34],p.army,[0,0,0],.023);for(const x of [-.24,-.12,0,.12,.24])panel(machinery,[.055,.016,.20],p.dark,[x,.024,0],.007);for(const side of [-1,1])cylinder(machinery,.045,.09,p.steel,[side*.37,.03,0],'z',.045,16);
 const turret=group(hull,'PatrolAutocannon',[0,.59,.70]);cylinder(turret,.20,.07,p.steel,[0,0,0],'y',.20,24);panel(turret,[.35,.22,.34],p.army,[0,.15,-.025],.045);panel(turret,[.24,.025,.15],p.light,[0,.277,-.02],.015);cylinder(turret,.044,.016,p.glass,[.14,.20,.152],'z',.044,16);
 const addBarrel=(parent,x)=>{const b=group(parent,'PatrolCannonRecoil',[x,.17,.09]);cylinder(b,.034,.58,p.steel,[0,0,.29],'z',.034,18);for(const z of [.10,.17,.24])cylinder(b,.046,.025,p.dark,[0,0,z],'z',.046,16);cylinder(b,.052,.072,p.dark,[0,0,.55],'z',.052,18);cylinder(b,.026,.012,p.black,[0,0,.59],'z',.026,16);muzzles.push(group(b,'Muzzle',[0,0,.607]));barrels.push(b);return b;};
 const barrel=addBarrel(turret,0);
 const model={root,palette:p,muzzles,turret,barrel,update(t,moving,recoil=0){for(const b of barrels)b.position.z=.09-Math.max(0,Math.min(1,recoil))*.05;for(const rotor of screws)rotor.rotation.z=t*(moving?14:1.2);hull.rotation.z=Math.sin(t*2)*(moving?.012:.003);},addPatrolRefit(level){
  const kit=group(hull,`Mk${level}_PatrolEquipment`);kit.userData={upgradeComponent:true,level};
  barrel.position.x=-.09;const second=addBarrel(turret,.09);finish(second);merge(second);
  for(const side of [-1,1]){const plate=group(kit,'PatrolSplinterArmour',[side*.43,.72,-.36]);panel(plate,[.045,.22,.86],p.army,[0,0,0],.025);for(const z of [-.29,0,.29])panel(plate,[.021,.027,.027],p.edge,[side*.031,0,z],.006);}
  if(level===3){const mast=group(kit,'QuickReactionRadarMast',[0,1.16,-.57]);cylinder(mast,.03,.43,p.steel,[0,.21,0],'y',.02,16);const radar=group(mast,'PatrolTrackingRadar',[0,.44,0]);panel(radar,[.44,.12,.065],p.army,[0,0,0],.02);panel(radar,[.37,.075,.012],p.dark,[0,0,.04],.008);model.radar=radar;pipe(mast,[[0,.09,0],[.15,.25,0]],.018,p.steel);panel(kit,[.34,.09,.21],p.dark,[0,.60,-1.09],.02);}
  finish(kit);merge(kit);return model;
 },dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh)gs.add(o.geometry);});for(const g of gs)g.dispose();for(const m of ms)m.dispose();}};
 const update=model.update;model.update=(t,moving,recoil)=>{update(t,moving,recoil);if(model.radar)model.radar.rotation.y=t*.8;};
 root.userData={unit:'patrol',artRevision:111,preserveArmyPalette:true,navalHull:'low-planing-patrol-with-twin-waterjets'};finish(root);merge(root);return model;
}
