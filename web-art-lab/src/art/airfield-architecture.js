import * as T from 'three';
import {box,cylinder,mesh,pipe} from '../geometry.js';
import {paintedSteelShades} from './military-tank-palette.js';

// A compact aviation compound inside the existing 5.13 m foundation. The
// northeast pad remains clear; the control tower retains its old upgrade anchor.
export function buildAirfieldCore(parent,p){
 const root=new T.Group();root.name='B_AviationCompound';parent.add(root);
 const part=name=>{const g=new T.Group();g.name=name;root.add(g);return g;};
 const pad=part('AirfieldRecessedLandingDeck');
 cylinder(pad,2.35,.16,p.dark,[0,.38,0],'y',2.35,32);
 cylinder(pad,2.26,.08,p.steel,[0,.49,0],'y',2.26,32);
 // Flush painted markings, quiet enough to distinguish aircraft silhouettes.
 const ring=mesh(pad,new T.RingGeometry(1.34,1.39,48),p.light,[.12,.535,.17],[-Math.PI/2,0,0]);ring.castShadow=false;
 for(const x of [-.29,.53])box(pad,[.10,.018,1.18],p.ceramic,[x,.54,.17],.002);
 box(pad,[.83,.018,.10],p.ceramic,[.12,.54,.17],.002);
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4,x=Math.sin(a)*2.12,z=Math.cos(a)*2.12;
  box(pad,[.09,.035,.25],p.edge,[x,.54,z],.005,[0,a,0]);
  cylinder(pad,.045,.055,p.glow,[x,.55,z],'y',.045,12);
 }
 for(const s of [-1,1])for(let i=0;i<4;i++)box(pad,[.20,.018,.10],p.edge,[s*1.67,.54,.93+i*.2],.002,[0,s*.5,0]);
 const tower=part('AirfieldPanoramicControlTower');
 box(tower,[1.17,.18,1.25],p.dark,[-1.65,.55,-1.48],.05);
 box(tower,[.99,.97,1.10],p.ceramic,[-1.65,1.10,-1.48],.075);
 for(const s of [-1,1])box(tower,[.12,.82,.15],p.teal,[-1.65+s*.47,1.1,-.97],.025);
 box(tower,[.52,.68,.04],p.dark,[-1.65,1.00,-.902],.025);
 box(tower,[.38,.16,.03],p.glass,[-1.65,1.18,-.871],.008);
 box(tower,[1.13,.13,1.25],p.dark,[-1.65,1.62,-1.48],.04);
 box(tower,[1.05,.37,1.16],p.glass,[-1.65,1.84,-1.48],.045);
 for(const x of [-2.08,-1.65,-1.22])box(tower,[.055,.43,1.19],p.ceramic,[x,1.84,-1.48],.008);
 box(tower,[1.31,.12,1.37],p.teal,[-1.65,2.09,-1.48],.055);
 box(tower,[.84,.03,.70],p.dark,[-1.65,2.165,-1.48],.01);
 for(const y of [.75,1.2])box(tower,[.028,.045,.80],p.dark,[-2.154,y,-1.48],.002);
 const service=part('AirfieldFuelAndGroundService');
 // Horizontal fuel vessels, cradles, hose manifold and protective kerbs read as
 // functional ground equipment rather than unrelated boxes around an H.
 for(const x of [.92,1.60]){
  for(const z of [-1.82,-1.30])box(service,[.50,.16,.22],p.dark,[x,.62,z],.02);
  cylinder(service,.245,.98,p.teal,[x,.92,-1.56],'z',.245,24);
  for(const z of [-1.93,-1.18])cylinder(service,.262,.055,p.steel,[x,.92,z],'z',.262,24);
  cylinder(service,.09,.10,p.edge,[x,1.22,-1.55],'y',.09,16);
  pipe(service,[[x,.76,-1.02],[x,.66,-.88],[.80,.66,-.88]],.035,p.steel);
 }
 box(service,[.49,.54,.44],p.edge,[.80,.83,-.61],.045);
 box(service,[.33,.17,.027],p.glass,[.80,.97,-.372],.01);
 for(let i=0;i<4;i++)box(service,[.35,.035,.028],p.dark,[.80,.63+i*.065,-.373],.002);
 pipe(service,[[.58,.95,-.6],[.36,.87,-.58],[.32,.60,-.45],[.44,.56,-.16]],.04,p.rubber);
 for(const z of [-1.94,-1.09])box(service,[1.51,.14,.12],p.ceramic,[1.25,.60,z],.02);
 const vents=part('AirfieldTowerCooling');
 box(vents,[.23,.43,.72],p.dark,[-2.23,1.28,-1.45],.03);
 for(let i=0;i<4;i++)box(vents,[.028,.042,.60],p.steel,[-2.36,1.14+i*.085,-1.45],.004);
 // Store manufactured face shading in geometry, so both packed close models
 // and far instances keep shaded lower courses rather than flat white panels.
 root.traverse(object=>{
  if(!object.isMesh||object.material===p.glass||object.material===p.glow)return;
  const g=object.geometry,shade=paintedSteelShades(g.attributes.position.array,g.attributes.normal.array);
  g.setAttribute('color',new T.BufferAttribute(shade,3));object.material.vertexColors=true;
 });
 root.userData={architectureRevision:47,landingClearance:1.34};return root;
}
