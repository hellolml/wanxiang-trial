import * as T from 'three';
import {box,cylinder,pipe,mesh,consolidate} from '../geometry.js';
import {MODULE_BY_ID} from '../rts/definitions.js';
const ids=value=>[...new Set((value??[]).map(v=>typeof v==='string'?v:v?.id))].filter(id=>MODULE_BY_ID[id]).sort().slice(0,2);
export const moduleSignature=modules=>ids(modules).join(',');
export function applyModuleModels(model,definition,modules){
 const {root,palette:p}=model,installed=ids(modules);if(!installed.length)return model;
 const kit=new T.Group();kit.name='InstalledModules';kit.userData.modules=installed;root.add(kit);
 const y=definition.structure?1.8:definition.category==='air'?.8:definition.category==='mech'?2.1:definition.category==='naval'?1.14:1.4;
 for(const [index,id]of installed.entries()){
  const g=new T.Group();g.name=`Module_${id}`;g.userData={module:id};g.position.set(index?.57:-.57,y,-.7);kit.add(g);
  if(id==='heat_armor'||id==='fortified')for(const side of [-1,1]){box(g,[.16,.58,.89],p.light,[side*.26,.04,0],.035);for(let j=0;j<3;j++)box(g,[.18,.065,.18],p.edge,[side*.26,.08,-.26+j*.26],.008);}
  else if(id==='radar'){cylinder(g,.035,.66,p.steel,[0,.27,0]);box(g,[.62,.31,.08],p.army??p.teal,[0,.68,0],.025);for(let j=-2;j<=2;j++)box(g,[.025,.23,.025],p.glass,[j*.1,.68,.05],.004);}
  else if(id==='conductor'){for(const side of [-1,1]){pipe(g,[[side*.2,0,0],[side*.3,.4,0],[side*.18,.68,.16]],.045,p.edge);mesh(g,new T.OctahedronGeometry(.1),p.glass,[side*.18,.69,.16]);}}
  else if(id==='overcharge'){cylinder(g,.22,.7,p.glass,[0,.33,0]);for(let j=0;j<4;j++)cylinder(g,.27,.065,p.dark,[0,.07+j*.19,0]);box(g,[.15,.57,.37],p.light,[.31,.3,0],.025);}
  else if(id==='maintenance'){box(g,[.45,.33,.42],p.light,[0,.13,0],.045);cylinder(g,.075,.47,p.steel,[0,.38,.23],'z');cylinder(g,.08,.09,p.glass,[0,.38,.51],'z');cylinder(g,.13,.48,p.red,[-.27,.16,0]);}
  else if(id==='high_yield'){cylinder(g,.3,.87,p.army??p.teal,[0,.38,0]);cylinder(g,.34,.1,p.edge,[0,.86,0]);pipe(g,[[0,.61,.28],[0,.61,.65],[.33,.14,.65]],.065,p.steel);}
  consolidate(g);
 }
 root.userData.modules=installed;return model;
}
