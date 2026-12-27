import * as T from 'three';
import {waterline} from './strait-waterline.js';
import {assembly} from './strait-mesh.js';
import {HARBOR_RULES} from './reef-harbors.js';

const iron='#293d45',brass='#e4ad4e',ivory='#e5e1cb',enamel='#a64029',rail='#6e8988',rubber='#172830';
const tau=2*Math.PI;

function lantern(body,lights,x,z){
 const {box,drum,beam}=body;
 const c=(paint,y,r,h,top=r,n=16)=>drum(paint,[x,y,z],r,h,top,n);
 c('#495e61',-.22,1.95,2.8,1.9,8);
 c(iron,1.17,1.97,.19,1.97,8);
 c('#bdbaa7',1.38,1.58,.29,1.45);
 // Taper continuously through both painted bands.
 for(let i=0;i<5;i++){
  const radius=1.33-.115*i;
  c(i%2?enamel:ivory,2.18+1.32*i,radius,1.32,radius-.115);
 }
 for(const [y,r] of [[1.61,1.35],[6.77,.88],[8.12,.83]])c(iron,y,r,.095);
 c(iron,8.33,.8,.29,1.26);c('#c4bda2',8.54,1.29,.16);
 c(iron,8.74,.81,.25);
 c(iron,9.94,.85,.14);
 c(enamel,10.29,1.03,.59,.16);
 c(iron,10.84,.048,.64,.035,8);c(brass,11.16,.084,.14,.07,6);
 lights.drum('#fff2bb',[x,9.36,z],.692,1,.692);
 for(let i=0;i<12;i++){
  const a=i*tau/12,b=(i+1)*tau/12,px=r=>x+r*Math.sin(a),pz=r=>z+r*Math.cos(a);
  drum(iron,[px(1.18),8.91,pz(1.18)],.034,.65,.034,5);
  beam(iron,[px(1.18),9.22,pz(1.18)],[x+1.18*Math.sin(b),9.22,z+1.18*Math.cos(b)],.038);
  if(i%2===0)drum(iron,[px(.71),9.38,pz(.71)],.05,1.07,.05,6);
  if(i%3===0){
   for(const [y,r] of [[4.8,1.047],[7.42,.824]]){
    box(iron,[px(r),y,pz(r)],[.31,.55,.075],[0,a,0]);
    box('#8caabb',[px(r+.046),y+.04,pz(r+.046)],[.2,.34,.04],[0,a,0]);
   }
  }
 }
 box(iron,[x,2.31,z+1.23],[.7,1.54,.16]);
 box('#5a7772',[x,2.23,z+1.32],[.56,1.31,.07]);
 box(brass,[x,3.17,z+1.28],[.84,.09,.42],[.08,0,0]);
}

function serviceArm(body,lights){
 const {box,drum,beam}=body,x=5.35;
 // Pontoons extend the two shoulders of the original Blender slipway.
 for(const side of [-1,1]){
  const sx=side*x,l=side<0?6.8:13.9,z=-11.95+l/2;
  box(iron,[sx,.11,z],[2.56,1.14,l]);
  box(rail,[sx,.73,z],[2.64,.21,l]);
  for(let i=0;i<l-.2;i+=.61)box('#877e68',[sx,.86,i-11.65],[2.26,.064,.565]);
  for(let i=0;i<l-1.1;i+=2){
   const p=-11.1+i;
   box(rubber,[sx-side*1.34,.32,p],[.25,.8,1.21]);
   box(brass,[sx-side*1.34,.76,p],[.22,.06,.72]);
   drum(iron,[sx+side*1.12,1.29,p],.104,.95,.087,8);
   drum(brass,[sx+side*1.12,1.77,p],.109,.1,.109,8);
  }
  box(iron,[sx+side*1.11,1.63,z],[.085,.085,l-.5]);
  for(const dx of [-.9,.9]){
   drum(iron,[sx+dx,1.05,-12.56+l],.13,.43);
   drum(brass,[sx+dx,1.29,-12.56+l],.174,.09);
  }
 }
 const y=1,z=-2;
 drum(iron,[x,1.32,z],.76,.88);
 drum(brass,[x,1.86,z],.7,.26);
 box('#a46421',[x,2.52,z],[1.35,1.09,1.58]);
 box(iron,[x,2.45,z-.96],[1.39,1.18,.65]);
 box('#b7cfce',[x-.12,2.77,z+.79],[.82,.43,.1]);
 for(const dz of [-.31,.31]){
  beam(brass,[x+.25,2.71,z+dz],[x-2.86,5.34,z+dz],.117);
  beam(brass,[x+.53,3.41,z+dz],[x-2.86,5.34,z+dz],.094);
  beam(iron,[x+.56,2.64,z+dz],[x+.56,4.34,z+dz],.066);
  beam(iron,[x+.56,4.34,z+dz],[x-2.86,5.34,z+dz],.038);
  for(let i=0;i<4;i++){
   const a=i/4,b=(i+1)/4;
   beam('#bd7c2a',[x+.25-3.11*a,2.71+2.63*a,z+dz],[x+.53-3.39*b,3.41+1.93*b,z+dz],.063);
  }
 }
 box(iron,[x-2.86,5.34,z],[.31,.28,.84]);
 beam(iron,[x-2.86,5.3,z],[x-2.86,2.28,z],.028);
 drum(brass,[x-2.86,2.32,z],.15,.33,.12,8);
 beam(iron,[x-2.86,2.21,z],[x-2.86,1.96,z],.05);
 beam(iron,[x-2.86,1.96,z],[x-2.68,2.06,z],.05);
 // Deck workshop with a medical-green service sign and roller shutter.
 box('#395457',[x,y+1,-8.65],[2,2.1,3.38]);
 box('#c8c9b3',[x,y+2.11,-8.65],[2.24,.18,3.61]);
 for(let i=0;i<7;i++)box(rail,[x,y+.1+i*.219,-6.93],[1.44,.186,.14]);
 box('#136957',[x,y+2.23,-8.65],[1.68,.09,1.68]);
 for(const a of [0,Math.PI/2])box(ivory,[x,y+2.29,-8.65],[1.19,.055,.385],[0,a,0]);
 for(let i=0;i<3;i++)lights.box('#ffffff',[x-1.31,.87,-7.8+i*3.7],[.16,.09,1.4]);
}

export function harborModel(p){
 const root=new T.Group(),body=assembly(),lights=assembly();
 root.name='ReefHarbor_'+p.station;
 root.position.set(p.x,0,p.z);root.rotation.y=p.yaw;
 lantern(body,lights,-5.35,-8.05);
 serviceArm(body,lights);
 const fixed=body.finish('BreakwaterAndWorkshop'),lamp=lights.finish('LanternGlass',false);
 const r=HARBOR_RULES.repairRadius;
 const boundary=new T.Mesh(new T.RingGeometry(r-.14,r,96,1,0,Math.PI*1.35).rotateX(-Math.PI/2),
  new T.MeshBasicMaterial({color:'#70d7b1',transparent:true,opacity:.61,depthWrite:false}));
 boundary.name='RepairRadius';boundary.rotation.y=-Math.PI*.175;boundary.position.y=.21;
 root.add(fixed,lamp,boundary);
 return {root,lamp,boundary};
}

export function wreckModel(p){
 const root=new T.Group(),steel=assembly(),mark=assembly();
 root.name='Salvage_'+p.id;root.position.set(p.x,-.72,p.z);
 root.rotation.y=p.z<0?-.72:1.03;
 const {box,beam,drum}=steel;
 const rust='#9e4c2c',paint='#637671',ash='#484c42';
 // Broken, listing bow with a much lower, ragged cut at the stern.
 const sections=[[-4,.87],[-3.6,1.17],[-1.3,1.42],[1.7,1.37],[3.25,1.05],[4.3,.49],[4.94,.04]];
 for(let i=1;i<sections.length;i++){
  const [a,w]=sections[i-1],[b,v]=sections[i];
  for(const side of [-1,1]){
   const g=new T.BoxGeometry(1,1,b-a),pos=g.attributes.position;
   for(let j=0;j<pos.count;j++){
    const width=pos.getZ(j)<0?w:v;
    pos.setXYZ(j,side*(.5+pos.getX(j))*width*(pos.getY(j)<0?.62:1),pos.getY(j)*2.05,pos.getZ(j)+(a+b)/2);
   }
   g.computeVertexNormals();steel.add(g,i===1?rust:ash);
   beam(i%2?rust:paint,[w*side,1.07,a],[v*side,1.07,b],.074);
   if(i>=3){
    beam(paint,[w*side,1.12,a],[w*side,1.51,a],.028);
    beam(rail,[w*side,1.52,a],[v*side,1.52,b],.023);
   }
  }
 }
 box(rust,[0,1.27,-1.06],[1.93,.64,2.09]);
 box(paint,[0,1.68,-1.02],[1.59,.58,1.55]);
 box('#1b3037',[0,1.91,-.24],[1.4,.27,.14]);
 box(ash,[0,2.12,-1],[1.78,.17,1.79]);
 for(const s of [-1,1]){
  beam(rust,[s*.59,2.14,-1.08],[.46,4.69,-1.73],.067);
  for(let i=0;i<5;i++)box(i%2?rust:iron,[s*1.38,.92,i*.52-1.22],[.07,.39,.17]);
 }
 beam(paint,[-.33,4.07,-1.57],[1.12,4.07,-1.57],.065);
 drum(paint,[0,1.22,2.25],.62,.45,.55,10);
 box(iron,[0,1.55,2.23],[.93,.36,.82]);
 for(const x of [-.18,.18])beam(rust,[x,1.55,2.59],[x,1.61,3.91],.084);
 drum(rust,[-.12,1.83,-2.9],.43,1.49,.35,9,[-.13,0,.14]);
 for(let i=0;i<6;i++)box(i%3?rust:paint,[.44*i-1.1,.84,-3.89],[.14,1,.18],[-.54,.18*i,.34-i*.08]);
 // Broken rail, portholes, cabin glazing and strips of oxidised plating.
 for(const s of [-1,1]){
  for(let i=0;i<5;i++){
   const z=-1.06+i*.55,x=s*(1.42-.05*(z+1.3)/3);
   drum(rust,[x*.96,.77,z],.128,.042,.128,8,[0,0,Math.PI/2]);
   drum(rubber,[x*.975,.77,z],.08,.047,.08,8,[0,0,Math.PI/2]);
   if(i%2)box(rust,[x*.987,.94,z+.11],[.036,.23,.12]);
  }
  for(let i=0;i<3;i++)box('#223d46',[s*.8,1.8,-1.58+i*.48],[.035,.25,.34]);
  box(rail,[s*.82,1.65,-1.04],[.05,.032,1.45]);
  beam(iron,[s*.94,1.57,-.93],[s*1.02,1.29,-2.43],.042);
 }
 beam('#b9743c',[.26,4.1,-1.58],[-.81,1.08,1.75],.023);
 const hull=steel.finish('WreckedBow');hull.rotation.set(-.186,0,.42);
 hull.castShadow=false;
 const float=assembly();
 float.drum(rubber,[0,.044,0],.43,.31,.43,12);
 float.drum('#ffab20',[0,.25,0],.41,.22,.31);
 float.drum(iron,[0,.42,0],.282,.13,.25);
 float.drum('#f7961b',[0,.79,0],.17,.78,.14);
 float.drum('#ffeebe',[0,.81,0],.177,.17,.164);
 float.drum(iron,[0,1.12,0],.21,.09,.21);
 float.drum('#ffde76',[0,1.26,0],.127,.21,.086);
 const buoy=float.finish('WreckBuoy',false);
 buoy.position.set(2.6,.72,1.95);
 const sin=Math.sin(root.rotation.y),cos=Math.cos(root.rotation.y);
 const buoyX=p.x+buoy.position.x*cos+buoy.position.z*sin,buoyZ=p.z+buoy.position.z*cos-buoy.position.x*sin;
 // Gold salvage diamond faces the overhead camera, distinct from oil pads.
 for(let i=0;i<4;i++){
  const a=i*tau/4,b=(i+1)*tau/4;
  mark.beam('#ffc95a',[Math.sin(a)*.92,0,Math.cos(a)*.92],[Math.sin(b)*.92,0,Math.cos(b)*.92],.11);
 }
 mark.drum('#fff2be',[0,0,0],.22,.13,.22,4);
 const symbol=mark.finish('SalvageMarker',false);
 root.add(hull,buoy,symbol);
 return {root,buoy,buoyX,buoyZ,mark:symbol,submerge:waterline(hull)};
}
