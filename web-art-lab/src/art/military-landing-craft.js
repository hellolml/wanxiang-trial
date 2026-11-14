import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette,mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
import {navalBlock,bridgeWing} from './military-naval-geometry.js';
const group=(p,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);p.add(g);return g;};
const box=(p,size,mat,pos=[0,0,0],r=.025,rot=[0,0,0])=>mesh(p,r<.01?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),mat,pos,rot);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
const finish=g=>g.traverse(o=>{if(!o.isMesh||o.geometry.attributes.color)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
// Broad, shallow-draft hull with a flat bow opening; the loading well is not a solid cuboid.
export function landingHullGeometry(){
 const contour=[[-.60,-2.05],[.60,-2.05],[.84,-1.75],[.86,.95],[.77,1.94],[-.77,1.94],[-.86,.95],[-.84,-1.75]],rings=[[.035,.65],[.18,.89],[.51,1],[.64,1]],v=[],idx=[],n=contour.length;
 for(const [y,s] of rings)for(const [x,z]of contour)v.push(x*s,y,z);
 for(let k=0;k<rings.length-1;k++)for(let i=0;i<n;i++){const a=k*n+i,b=k*n+(i+1)%n;idx.push(a,b+n,b,a,a+n,b+n);}
 for(let i=1;i<n-1;i++){idx.push(0,i,i+1);const o=(rings.length-1)*n;idx.push(o,o+i+1,o+i);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
export function makeMilitaryLandingCraft(){
 const root=new T.Group(),p=palette(),screws=[],ramps=[];root.name='Wanxiang_landing_craft';
 p.army=p.teal.clone();p.army.name='neutral_army_painted_steel';p.army.color.set(army.hull);p.light.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');p.glass.color.set('#284d58');p.glass.emissiveIntensity=.05;
 for(const m of[p.army,p.light,p.dark]){m.roughness=.79;m.metalness=.18;m.clearcoat=.04;}
 const hull=group(root,'Hull');mesh(group(hull,'ShallowLandingHull'),landingHullGeometry(),p.army);
 const well=group(hull,'OpenVehicleWell',[0,.66,.38]);box(well,[1.36,.055,2.98],p.dark);for(const s of[-1,1]){box(well,[.16,.022,2.83],p.steel,[s*.43,.04,0],.008);for(let j=0;j<12;j++)box(well,[.12,.014,.042],p.light,[s*.43,.06,-1.28+j*.22],.004);for(const z of[-1.13,-.34,.48,1.22]){const tie=group(well,'CargoTieDown',[s*.59,.045,z]);cylinder(tie,.042,.012,p.steel,[0,0,0],'y',.042,16);box(tie,[.017,.016,.033],p.dark,[0,.012,0],.004);}}
 for(const s of[-1,1]){
  const side=group(hull,'ArmouredWellWall',[s*.78,.67,.36]);for(const [z,len] of[[-.99,.89],[.83,1.21]]){box(side,[.17,.54,len],p.army,[0,.26,z],.04);box(side,[.20,.064,len],p.light,[0,.56,z],.023);}
  for(const z of[-.93,.65,1.20]){box(side,[.031,.36,.052],p.dark,[s*.10,.27,z],.007);box(side,[.035,.21,.43],p.light,[s*.122,.29,z-.09],.014);}
  box(group(side,'FactionIdentification'),[.017,.13,.28],p.teal,[s*.147,.30,1.02],.008);
  pipe(hull,[[s*.65,.43,-1.88],[s*.84,.43,-1.12],[s*.86,.43,.98],[s*.75,.43,1.78]],.033,p.rubber);
  for(const z of[-.72,1.27])cylinder(hull,.074,.16,p.rubber,[s*.894,.68,z],'y',.074,16);
  const screw=group(hull,'LandingScrew',[s*.34,.18,-2.01]);cylinder(screw,.047,.15,p.steel,[0,0,0],'z',.047,16);for(let i=0;i<4;i++)box(screw,[.17,.027,.028],p.edge,[0,0,-.09],.007,[0,0,i*Math.PI/2]);screws.push(screw);
 }
 const bridge=group(hull,'SternNavigationCabin',[0,.67,-1.53]);mesh(bridge,navalBlock(1.36,.46,.92,.78),p.army);box(bridge,[1.08,.29,.64],p.light,[0,.61,-.035],.04);box(bridge,[1.21,.07,.75],p.army,[0,.80,-.035],.025);
 bridgeWing(bridge,p,{width:1.58,y:.45,z:-.03,length:.61});
 const bulwark=group(hull,'LandingBowShoulders');for(const side of[-1,1]){mesh(bulwark,navalBlock(.16,.30,.66,.67),p.army,[side*.80,.78,1.43]);box(bulwark,[.13,.04,.45],p.steel,[side*.80,1.10,1.43],.008);for(const z of[-.64,1.12])box(bulwark,[.15,.10,.30],p.dark,[side*.83,.45,z],.015);}
 for(const x of[-.36,-.12,.12,.36])box(bridge,[.18,.11,.023],p.glass,[x,.64,.296],.011);
 for(const s of[-1,1]){box(bridge,[.022,.11,.37],p.glass,[s*.55,.64,-.04],.01);box(bridge,[.024,.31,.16],p.dark,[s*.65,.23,-.17],.011);for(let i=0;i<4;i++)box(bridge,[.061,.022,.08],p.steel,[s*.66,.10+i*.063,-.32],.005);cylinder(bridge,.065,.23,p.dark,[s*.40,.94,-.26],'y',.065,16);cylinder(bridge,.039,.012,p.black,[s*.40,1.059,-.26],'y',.039,12);}
 const mast=group(bridge,'LandingNavigationMast',[0,.87,-.17]);cylinder(mast,.030,.48,p.dark,[0,.23,0],'y',.021,16);box(mast,[.45,.035,.042],p.steel,[0,.32,0],.008);for(const s of[-1,1]){cylinder(mast,.008,.25,p.steel,[s*.20,.46,0],'y',.008,10);box(mast,[.035,.033,.038],s>0?p.red:p.glow,[s*.23,.34,0],.007);}
 const bow=group(hull,'BowLoadingPortal',[0,.67,1.84]);for(const s of[-1,1]){box(bow,[.14,.62,.16],p.dark,[s*.65,.28,0],.022);cylinder(bow,.05,.62,p.steel,[s*.70,.28,-.04],'y',.05,16);box(bow,[.13,.16,.17],p.army,[s*.70,.56,-.02],.022);}
 const front=group(bow,'ArticulatedBowRamp',[0,0,.055]);ramps.push({g:front,axis:'x',sign:1,enabled:true});box(front,[1.15,.72,.085],p.army,[0,.36,0],.029);for(let i=0;i<6;i++)box(front,[1.02,.03,.026],p.steel,[0,.08+i*.11,-.056],.007);for(const s of[-1,1])box(front,[.057,.67,.032],p.light,[s*.51,.36,.055],.009);cylinder(front,.05,1.23,p.steel,[0,0,0],'x',.05,20);
 const winch=group(bridge,'BowRampWinch',[0,.25,.46]);cylinder(winch,.07,.42,p.dark,[0,0,0],'x',.07,20);for(const s of[-1,1]){cylinder(winch,.10,.022,p.steel,[s*.23,0,0],'x',.10,20);pipe(hull,[[s*.67,1.13,-1.08],[s*.67,1.18,.8],[s*.67,1.23,1.81]],.012,p.dark);}
 for(const s of[-1,1]){const hatch=group(hull,'SideDispersalRamp',[s*.79,.69,.22]);ramps.push({g:hatch,axis:'z',sign:-s,enabled:false});box(hatch,[.16,.54,.72],p.army,[0,.27,0],.026);box(hatch,[.20,.055,.72],p.light,[0,.565,0],.018);for(const y of[.10,.23,.36,.49])box(hatch,[.024,.025,.64],p.steel,[-s*.091,y,0],.006);cylinder(hatch,.033,.74,p.steel,[0,0,0],'z',.033,16);}
 const model={root,palette:p,muzzles:[],update(t,moving,recoil=0,state={}){for(const screw of screws)screw.rotation.z=t*(moving?11:1);for(const r of ramps)r.g.rotation[r.axis]=state.unloading&&r.enabled?r.sign*2.12:0;},
  addLandingCraftRefit(level){const kit=group(hull,`Mk${level}_LandingProtection`);kit.userData={upgradeComponent:true,level};for(const s of[-1,1])for(const z of[-.64,1.02]){box(kit,[.055,.27,.52],p.army,[s*.93,.96,z],.023);box(kit,[.058,.035,.18],p.steel,[s*.966,.95,z],.008);}box(kit,[1.10,.045,.71],p.steel,[0,.70,1.12],.02);
   if(level===3){for(const r of ramps)r.enabled=true;for(const s of[-1,1]){cylinder(kit,.041,.46,p.steel,[s*.91,.96,.65],'y',.041,16);box(kit,[.13,.08,.15],p.dark,[s*.90,1.23,.65],.015);}}
   finish(root);merge(root);return model;
  },dispose(){const gs=new Set();root.traverse(o=>{if(o.isMesh)gs.add(o.geometry);});for(const g of gs)g.dispose();for(const m of new Set(Object.values(p)))m.dispose();}
 };
 root.userData={unit:'landing_craft',artRevision:111,preserveArmyPalette:true,navalHull:'shallow-open-well-with-bow-ramp'};finish(root);merge(root);return model;
}
