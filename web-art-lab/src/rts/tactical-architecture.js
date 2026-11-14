import * as T from 'three';
import {box,cylinder,armour,pipe} from '../geometry.js';

// Broad manufactured features survive both the articulated and instanced views.
// All equipment stays in the established building footprint; navigation is unchanged.
export function buildCommandArchitecture(body,p,kind){
 const part=name=>{const g=new T.Group();g.name=name;body.add(g);return g;};
 const vent=(g,x,y,z,w=.7)=>{box(g,[w,.08,.65],p.black,[x,y,z],.02);for(let i=0;i<6;i++)box(g,[w*.86,.045,.045],p.steel,[x,y+.04,z-.24+i*.095],.008);};
 const louvers=(g,x,y,z)=>{box(g,[.055,.7,1.15],p.black,[x,y,z],.02);for(let i=0;i<5;i++)box(g,[.085,.055,1.02],p.steel,[x,y-.25+i*.12,z],.008);};
 if(kind==='hq'){
  const lower=part('B_CommandBunker');
  armour(lower,[[.42,1.82,1.78,.2],[.65,1.88,1.82,.2],[1.48,1.62,1.61,.22]],p.teal);
  for(const s of [-1,1]){
   box(lower,[.32,1.07,1.9],p.light,[s*1.68,1.02,-.05],.08,[0,0,s*.12]);
   louvers(lower,s*1.855,.98,-.18);
   box(lower,[.2,.11,1.75],p.red,[s*1.79,1.58,-.1],.025);
  }
  const cabin=part('B_PanoramicCommandCabin');
  armour(cabin,[[1.51,1.47,1.38,.24],[1.76,1.38,1.31,.2],[2.55,1.16,1.08,.2]],p.dark,-.15);
  // Individual wrap-around glazing separated by structural pillars.
  for(let i=-2;i<=2;i++)box(cabin,[.39,.47,.065],p.glass,[i*.47,2.12,1.02],.02,[-.18,0,0]);
  for(const s of [-1,1])for(let i=0;i<3;i++)box(cabin,[.065,.44,.38],p.glass,[s*1.24,2.1,-.72+i*.5],.02,[0,0,s*.16]);
  armour(cabin,[[2.52,1.24,1.18,.23],[2.7,1.48,1.39,.27],[2.83,1.42,1.34,.25]],p.teal,-.15);
  box(cabin,[1.75,.035,.15],p.red,[0,2.845,-.15],.01);
  vent(cabin,-.66,2.85,-.65,.65);vent(cabin,.66,2.85,-.65,.65);
  const entrance=part('B_RecessedCommandEntrance');
  box(entrance,[1.18,.86,.17],p.dark,[0,.92,1.7],.055);
  for(const s of [-1,1])box(entrance,[.47,.68,.04],p.steel,[s*.255,.88,1.8],.025);
  box(entrance,[1.4,.14,.52],p.light,[0,1.44,1.86],.04);
  box(entrance,[.74,.055,.04],p.glow,[0,1.39,2.11],.015);
  for(let i=0;i<4;i++)box(entrance,[1.45,.1,.23],p.steel,[0,.43-i*.065,1.93+i*.21],.02);
  const comm=part('B_SatelliteEquipment');
  box(comm,[.6,.2,.6],p.dark,[-.66,2.97,-.25],.03);
 }else if(kind==='factory'){
  const hall=part('B_AssemblyHall');
  // An open loading bay, separate side wings and sloping roof replace a solid cube.
  box(hall,[4,.18,3.75],p.dark,[0,.49,0],.06);
  for(const s of [-1,1]){
   box(hall,[.66,1.54,3.55],p.teal,[s*1.65,1.28,-.05],.09);
   box(hall,[.75,.17,3.83],p.light,[s*1.65,2.1,-.05],.045);
   louvers(hall,s*1.99,1.29,-.56);
   box(hall,[.35,1.64,.42],p.light,[s*1.48,1.32,1.67],.055);
   box(hall,[.16,.5,.075],p.glow,[s*1.48,1.58,1.91],.02);
   box(hall,[.28,.13,3.5],p.red,[s*1.65,2.225,-.05],.025);
  }
  box(hall,[2.67,1.51,.24],p.dark,[0,1.28,-1.7],.04);
  box(hall,[2.87,.18,3.5],p.teal,[0,2.15,-.08],.07);
  for(const s of [-1,1])box(hall,[1.54,.16,3.55],p.light,[s*.72,2.34,-.08],.045,[0,0,-s*.15]);
  for(let i=-2;i<=2;i++)box(hall,[.26,.04,1.65],p.glass,[i*.48,2.51,-.32],.025);
  const bay=part('B_OpenLoadingBay');
  box(bay,[2.73,.24,.28],p.red,[0,1.99,1.74],.045);
  box(bay,[2.15,.07,.14],p.glow,[0,1.82,1.63],.018);
  for(const s of [-1,1]){
   box(bay,[.13,.025,2.2],p.edge,[s*.85,.6,1.2],.01);
   for(let i=0;i<5;i++)box(bay,[.15,.025,.24],p.light,[s*1.13,.59,.86+i*.29],.008,[0,-.5,0]);
  }
  box(bay,[2.6,.09,1.13],p.dark,[0,.45,2.25],.04);
  const plant=part('B_FactoryCoolingPlant');
  for(const s of [-1,1]){
   vent(plant,s*1.54,2.24,-.75,.48);
   cylinder(plant,.17,.93,p.steel,[s*1.54,2.73,-1.35]);
   cylinder(plant,.24,.12,p.black,[s*1.54,3.23,-1.35]);
   pipe(plant,[[s*1.82,.69,-1.42],[s*2.02,.69,-1.42],[s*2.02,1.7,-1.42]],.07,p.steel);
  }
 }
}

export function detailPumpStation(body,p){
 const g=new T.Group();g.name='B_PumpServiceEquipment';body.add(g);
 // Readable motor, fenced control box and barrel seams, rather than tiny bolts.
 box(g,[.74,.52,.58],p.dark,[-.73,.78,.7],.06);
 box(g,[.58,.21,.065],p.glass,[-.73,.94,1.025],.025);
 for(const x of [-1,1]){
  for(const y of [.58,1.19])cylinder(g,.33,.065,p.steel,[x,y,-.65],'y',.33,20);
  box(g,[.11,.5,.045],p.red,[x,.91,-.328],.01);
 }
 for(let i=0;i<4;i++)box(g,[.055,.035,.55],p.edge,[-.28+i*.19,.42,.97],.008,[0,.45,0]);
 pipe(g,[[.8,.54,.65],[.8,.5,1.06],[.25,.5,1.06]],.06,p.steel);
}
