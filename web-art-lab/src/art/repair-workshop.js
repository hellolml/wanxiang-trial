import * as T from 'three';
import {box,cylinder,pipe} from '../geometry.js';
import {paintedSteelShades} from './military-tank-palette.js';

// An open service bay exposes the equipment at the tactical camera angle.
// All fittings remain within the original foundation and upgrade anchors.
export function addRepairWorkshop(parent,p){
 const root=new T.Group();root.name='B_OpenRepairWorkshop';parent.add(root);
 const part=name=>{const g=new T.Group();g.name=name;root.add(g);return g;};
 const deck=part('RepairHydraulicServiceDeck');
 box(deck,[2.47,.08,2.70],p.dark,[0,.48,.28],.04);
 for(const s of [-1,1]){
  box(deck,[.42,.12,2.50],p.steel,[s*.72,.57,.30],.025);
  for(const z of [-.65,1.18]){cylinder(deck,.105,.16,p.dark,[s*.72,.65,z]);cylinder(deck,.058,.12,p.steel,[s*.72,.78,z]);box(deck,[.49,.08,.24],p.edge,[s*.72,.86,z],.015);}
  for(let i=0;i<6;i++)box(deck,[.34,.015,.045],p.dark,[s*.72,.64,-.48+i*.30],.002);
 }
 // The center drain and guide chevrons distinguish maintenance from production.
 for(let i=0;i<10;i++)box(deck,[.22,.02,.055],p.steel,[0,.535,-.69+i*.23],.003);
 for(const s of [-1,1])for(let i=0;i<3;i++)box(deck,[.16,.016,.07],p.edge,[s*.98,.535,1.05+i*.18],.002,[0,s*.6,0]);
 const roof=part('RepairShortServiceCanopy');
 box(roof,[2.65,.16,1.43],p.dark,[0,2.18,-1.13],.05);
 box(roof,[2.69,.08,1.45],p.teal,[0,2.30,-1.13],.04);
 box(roof,[2.76,.10,.09],p.ceramic,[0,2.30,-.39],.018);
 const fan=part('RepairRoofAirHandler');
 box(fan,[.78,.23,.65],p.steel,[-.55,2.45,-1.16],.035);
 cylinder(fan,.26,.035,p.dark,[-.55,2.58,-1.16],'y',.26,24);
 for(let i=0;i<7;i++)box(fan,[.49,.018,.026],p.steel,[-.55,2.607,-1.37+i*.07],.002);
 const equipment=part('RepairDiagnosticEquipment');
 box(equipment,[.48,.74,.42],p.teal,[.69,.88,-1.36],.04);
 box(equipment,[.38,.25,.025],p.dark,[.69,1.04,-1.132],.008);
 box(equipment,[.29,.15,.018],p.glass,[.69,1.075,-1.111],.006);
 for(const x of [.59,.72,.84])cylinder(equipment,.026,.018,p.edge,[x,.86,-1.115],'z',.026,10);
 box(equipment,[.40,.51,.43],p.dark,[-.63,.75,-1.37],.025);
 for(let i=0;i<4;i++){box(equipment,[.35,.055,.022],p.steel,[-.63,.61+i*.105,-1.141],.008);box(equipment,[.12,.018,.023],p.edge,[-.63,.63+i*.105,-1.125],.002);}
 const reels=part('RepairPneumaticHoseReels');
 for(const s of [-1,1]){
  cylinder(reels,.20,.09,p.dark,[s*1.27,1.35,.73],'x',.20,24);
  for(const x of [s*1.21,s*1.32])cylinder(reels,.22,.03,p.edge,[x,1.35,.73],'x',.22,24);
  pipe(reels,[[s*1.27,1.19,.73],[s*1.19,.9,.79],[s*1.18,.64,1.04],[s*.98,.64,1.1]],.027,p.rubber);
 }
 root.traverse(o=>{if(!o.isMesh)return;const g=o.geometry;g.setAttribute('color',new T.BufferAttribute(paintedSteelShades(g.attributes.position.array,g.attributes.normal.array),3));o.material.vertexColors=true;});
 root.userData.artRevision=48;return root;
}
