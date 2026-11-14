import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette,mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {escortHullGeometry,escortDeckGeometry} from './military-frigate.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
import {navalBlock,bridgeWing} from './military-naval-geometry.js';
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
const box=(parent,size,mat,pos=[0,0,0],r=.02,rot=[0,0,0])=>mesh(parent,r<.012?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),mat,pos,rot);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
const finish=g=>g.traverse(o=>{if(!o.isMesh||o.geometry.attributes.color)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
export function makeMilitaryRepairShip(){
 const root=new T.Group(),p=palette(),propellers=[],cranes=[];root.name='Wanxiang_repair_ship';
 p.army=p.teal.clone();p.army.name='neutral_army_painted_steel';p.army.color.set(army.hull);p.light.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');p.glass.color.set('#284d58');p.glass.emissiveIntensity=.05;
 for(const m of[p.army,p.light,p.dark]){m.roughness=.79;m.metalness=.18;m.clearcoat=.04;}
 const hull=group(root,'Hull');mesh(group(hull,'RepairSupportHull'),escortHullGeometry(),p.army);mesh(group(hull,'WorkingDeck'),escortDeckGeometry(),p.dark,[0,.775,0]);
 for(const s of[-1,1]){
  pipe(hull,[[s*.50,.99,-1.78],[s*.64,.99,-.84],[s*.63,.99,.75]],.013,p.steel);
  for(const z of[-1.7,-.72,.72])cylinder(hull,.023,.21,p.steel,[s*(z< -1?.49:.63),.88,z],'y',.023,12);
  for(const z of[-1.18,-.4,.44])cylinder(hull,.075,.24,p.rubber,[s*.74,.57,z],'y',.075,16);
  const screw=group(hull,'RepairShipScrew',[s*.28,.20,-1.95]);cylinder(screw,.045,.14,p.steel,[0,0,0],'z',.045,16);
  for(let i=0;i<5;i++)box(screw,[.18,.032,.025],p.edge,[0,0,-.08],.006,[0,0,i*Math.PI*2/5]);propellers.push(screw);
 }
 const bridge=group(hull,'ForwardServiceBridge',[0,.80,1.04]);
 mesh(bridge,navalBlock(.88,.39,.85,.78),p.army);box(bridge,[.70,.27,.60],p.light,[0,.50,-.03],.04);box(bridge,[.82,.07,.72],p.army,[0,.675,-.03],.02);
 bridgeWing(bridge,p,{width:1.19,y:.38,z:-.11,length:.50});
 for(const x of[-.22,0,.22])box(bridge,[.17,.10,.025],p.glass,[x,.54,.28],.01);
 for(const s of[-1,1]){box(bridge,[.023,.105,.37],p.glass,[s*.36,.54,-.03],.009);box(bridge,[.02,.24,.14],p.dark,[s*.411,.20,-.16],.009);for(let j=0;j<3;j++)box(bridge,[.075,.023,.05],p.steel,[s*.45,.065+j*.055,-.23],.005);}
 const mast=group(bridge,'ServiceNavigationMast',[0,.73,-.13]);cylinder(mast,.032,.46,p.dark,[0,.20,0],'y',.020,16);box(mast,[.47,.04,.04],p.steel,[0,.32,0],.005);
 for(const s of[-1,1]){cylinder(mast,.007,.24,p.steel,[s*.19,.44,0],'y',.007,10);cylinder(mast,.027,.036,s>0?p.red:p.glow,[s*.19,.345,0],'y',.027,12);}
 const identification=group(bridge,'FactionIdentification');box(identification,[.25,.014,.17],p.teal,[0,.72,-.03],.005);
 const workshop=group(hull,'MarineRepairWorkshop',[0,.84,-.54]);box(workshop,[.73,.40,.86],p.army,[0,.18,0],.04);box(workshop,[.82,.05,.97],p.light,[0,.41,0],.025);
 for(const s of[-1,1]){box(workshop,[.026,.25,.32],p.dark,[s*.38,.20,-.14],.012);for(let j=0;j<4;j++)box(workshop,[.018,.018,.27],p.steel,[s*.4,.12+j*.055,-.14],.002);box(workshop,[.03,.11,.32],p.edge,[s*.385,.34,.17],.01);}
 const tools=group(hull,'DeckMaintenanceBench',[0,.84,.05]);box(tools,[.72,.21,.26],p.army,[0,.1,0],.018);box(tools,[.80,.045,.32],p.steel,[0,.235,0],.012);for(const x of[-.24,0,.24])box(tools,[.17,.03,.02],p.dark,[x,.14,.145],.003);
 const cooling=group(workshop,'WorkshopCoolingEquipment');
 for(const x of[-.20,.20]){cylinder(cooling,.13,.028,p.dark,[x,.457,-.14],'y',.13,24);cylinder(cooling,.09,.029,p.black,[x,.46,-.14],'y',.09,20);for(let i=0;i<5;i++){const a=i*Math.PI*2/5;box(cooling,[.08,.014,.024],p.steel,[x+Math.cos(a)*.042,.48,-.14+Math.sin(a)*.042],.003,[0,-a,0]);}cylinder(cooling,.022,.016,p.edge,[x,.49,-.14],'y',.022,12);}
 const doors=group(workshop,'WorkshopServiceDoors');
 for(const x of[-.18,.18]){box(doors,[.30,.29,.026],p.dark,[x,.20,.443],.015);box(doors,[.25,.25,.018],p.army,[x,.20,.462],.014);box(doors,[.017,.065,.022],p.steel,[x*.35,.18,.478],.003);}
 const stripes=group(workshop,'MaintenanceSafetyMarkings');box(stripes,[.24,.10,.015],p.edge,[0,.34,.478],.003);
 for(const x of[-.08,0,.08])box(stripes,[.023,.09,.009],p.dark,[x,.34,.491],.002,[0,0,-.4]);
 const service=group(bridge,'ServiceIdentification');box(service,[.22,.15,.012],p.dark,[0,.20,.396],.004);box(service,[.105,.026,.016],p.light,[0,.20,.408],.002);box(service,[.026,.105,.016],p.light,[0,.20,.408],.002);
 const winch=group(hull,'SternRecoveryWinch',[0,.82,-1.47]);box(winch,[.59,.055,.40],p.steel);
 for(const s of[-1,1])box(winch,[.05,.25,.23],p.army,[s*.24,.12,0],.014);
 cylinder(winch,.115,.42,p.dark,[0,.15,0],'x',.115,20);for(const s of[-1,1])cylinder(winch,.15,.035,p.steel,[s*.22,.15,0],'x',.15,20);
 const gantry=group(hull,'SternRecoveryGantry',[0,.81,-1.61]);for(const side of[-1,1]){mesh(gantry,navalBlock(.13,.80,.17,.70),p.army,[side*.53,0,0]);pipe(gantry,[[side*.53,0,.44],[side*.53,.70,0]],.034,p.steel);box(gantry,[.22,.055,.24],p.dark,[side*.53,.02,0],.009);}box(gantry,[1.15,.13,.20],p.army,[0,.82,0]);cylinder(gantry,.07,.24,p.steel,[0,.71,0],'x',.07,16);pipe(gantry,[[0,.70,0],[0,.35,0],[.06,.29,0],[.11,.34,0]],.014,p.dark);
 for(const z of[-1.82,1.68])for(const s of[-1,1]){cylinder(hull,.035,.07,p.steel,[s*.23,.82,z],'y',.035,12);box(hull,[.13,.025,.045],p.steel,[s*.23,.87,z],.005);}
 const installCrane=(side,z)=>{
  const pedestal=group(hull,'RepairCranePedestal',[side*.48,.84,z]);cylinder(pedestal,.13,.14,p.dark,[0,.07,0],'y',.13,20);cylinder(pedestal,.10,.09,p.steel,[0,.19,0],'y',.10,20);
  const crane=group(pedestal,'ArticulatedRepairCrane',[0,.245,0]);crane.rotation.y=side*-.18;box(crane,[.15,.38,.17],p.edge,[0,.18,0],.018);
  const arm=group(crane,'TelescopicServiceBoom',[0,.37,0]);arm.rotation.x=-.20;box(arm,[.16,.15,.60],p.edge,[0,0,-.25],.018);box(arm,[.10,.10,.35],p.steel,[0,0,-.69],.012);
  cylinder(arm,.045,.19,p.dark,[0,0,-.04],'x',.045,16);pipe(crane,[[0,.10,-.07],[0,.24,-.39]],.027,p.dark);pipe(crane,[[0,.18,-.22],[0,.24,-.39]],.016,p.steel);for(const x of[-.09,.09]){cylinder(arm,.031,.025,p.dark,[x,0,-.04],'x',.031,16);pipe(arm,[[x,.09,-.10],[x,.09,-.56],[x,.025,-.71]],.008,p.dark);}
  pipe(arm,[[0,-.06,-.84],[0,-.35,-.84],[.06,-.39,-.84],[.085,-.35,-.84]],.014,p.dark);cranes.push(crane);
 };
 installCrane(-1,-.20);
 const model={root,palette:p,muzzles:[],update(t,moving){for(const screw of propellers)screw.rotation.z=t*(moving?12:1);hull.rotation.z=Math.sin(t*1.7)*(moving?.008:.002);},
  addRepairShipRefit(level){installCrane(1,-.20);const kit=group(hull,`Mk${level}_MarineSupportEquipment`);kit.userData={upgradeComponent:true,level};
   for(const s of[-1,1]){const supply=group(kit,'MarineSupplyLocker',[s*.46,.88,-1.13]);box(supply,[.22,.24,.30],p.army,[0,.09,0],.018);box(supply,[.024,.07,.12],p.edge,[s*.12,.09,0],.005);}
   if(level===3){const fire=group(kit,'MarineFireSuppressionPlatform',[0,.84,.45]);cylinder(fire,.17,.06,p.steel,[0,0,0],'y',.17,20);cylinder(fire,.04,.17,p.edge,[0,.10,0],'y',.04,16);pipe(fire,[[0,.17,0],[0,.24,.07],[0,.24,.23]],.032,p.steel);cylinder(fire,.028,.015,p.black,[0,.24,.24],'z',.028,16);for(const s of[-1,1]){cylinder(kit,.072,.31,p.dark,[s*.24,1.39,-.65],'y',.072,20);cylinder(kit,.074,.03,p.edge,[s*.24,1.52,-.65],'y',.074,16);}pipe(kit,[[-.23,1.12,-.24],[-.23,1.04,.1],[0,.90,.43]],.014,p.dark);}
   finish(kit);merge(kit);for(const c of cranes){finish(c.parent);merge(c.parent);}return model;
  },dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh)gs.add(o.geometry);});for(const g of gs)g.dispose();for(const m of ms)m.dispose();}
 };
 root.userData={unit:'repair_ship',artRevision:111,preserveArmyPalette:true,navalHull:'flared-marine-maintenance-vessel'};finish(root);merge(root);return model;
}
