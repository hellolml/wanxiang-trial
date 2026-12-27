import * as T from 'three';
import {assembly} from './strait-mesh.js';
import {CROSSING_RULES} from './strait-works.js';
import {finishGranite} from './four-continents-rocks.js';
import {sampleFourContinents} from './four-continents.js';

const black='#2c3335',gold='#f2ba52',steel='#6a7477';
function barricade(body,lights,y,z,width,cx=0){
 const {box}=body;
 for(const side of [-1,1]){
  const x=cx+side*(width/2-.24);
  box(black,[x,y+.22,z],[.48,.44,1.2]);
  box(steel,[x,y+.91,z],[.19,1.54,.24]);
  box(black,[x,y+1.64,z],[.38,.14,.38]);
  lights.drum('#ffffff',[x,y+1.91,z],.16,.4,.14,8);
 }
 box(gold,[cx,y+1,z],[width,.69,.22]);
 const n=Math.floor(width/.86);
 for(let i=0;i<n;i++)box(black,[cx+(i-n/2+.5)*.86,y+1,z],[.32,.77,.24],[0,0,.46]);
}

export function spanModel(p){
 const root=new T.Group(),fixed=assembly(),lights=assembly(),rubble=assembly(),gap=CROSSING_RULES.gap;
 root.name='SpanBarriers_'+p.id;
 root.position.set(p.x,12,p.z);root.rotation.y=Math.atan2(p.dx,p.dz);
 for(const side of [-1,1]){
  const z=(gap+2.4)*side;
  for(const x of [-6,0,6])barricade(fixed,lights,0,z,5.4,x);
  for(let i=0;i<17;i++){
   const x=i-8,offset=Math.sin(i*34+side)*.19;
   rubble.box(i%2?steel:'#596360',[x,-.77,gap*side],[.99,.6,.62+offset],[.31*side,offset,0]);
   rubble.beam('#794d32',[x,-.6,gap*side],[x+offset,-1.15-2*offset,side*(gap-1.4+offset)],.063);
  }
 }
 const damage=rubble.finish('TwistedSteel'),beacons=lights.finish('SpanLights',false);
 root.add(fixed.finish('StopBoards'),beacons,damage);
 return {root,damage,beacons};
}

export function rockModel(p,surface){
 const ground=surface?.groundHeight??((x,z)=>sampleFourContinents(x,z).naturalHeight);
 const granite=surface?.granite;
 const root=new T.Group(),body=assembly(),lights=assembly();
 root.name='Rockfall_'+p.id;
 const vertical=p.blocks[0].x===p.blocks[1].x;
 root.position.set(p.x,0,p.z);root.rotation.y=vertical?-Math.PI/2:0;
 const tint=['#918270','#807969','#746b5d','#918978','#aa9f89'];
 for(const [i,cell] of p.blocks.entries()){
  const a=vertical?cell.z-p.z:cell.x-p.x;
  const tile=sampleFourContinents(cell.x,cell.z);
  const rock=(x,z,r,n)=>{
   const k=i*17+n,dx=vertical?-z:x,dz=vertical?x:z;
   const h=ground(p.x+dx,p.z+dz);
   const geometry=granite?.[['RockA','RockB','RockC'][k%3]]?.geometry;
   if(geometry&&n<4){
    const part=geometry.clone();
    part.computeBoundingBox();
    const size=part.boundingBox.getSize(new T.Vector3());
    const center=part.boundingBox.getCenter(new T.Vector3());
    part.translate(-center.x,-center.y,-center.z);
    body.add(part,k%3?'#d7d3c9':'#c9c2b7',[x,h+r*.32,z],[.13*Math.sin(k),k*1.22,.14*Math.cos(k)],
     [2.24*r/size.x,(1.09+.27*Math.cos(k))*r/size.y,1.72*r/size.z]);
    return;
   }
   body.add(new T.DodecahedronGeometry(1,0),tint[k%5],[x,h+r*.09,z],[k*.39,k*.83,-k*.22],[r*1.15,r*(.76+.29*Math.sin(k)),r*.88]);
  };
  rock(a,.25*Math.sin(i),4.75,0);
  rock(a+2.1,-1.92,2.7,1);
  rock(a-1.73,2.4,2.95,2);
  for(let j=0;j<10;j++)rock(a+3.1*Math.cos(j*2.19),(j%2?1:-1)*(3.2+Math.abs(Math.sin(j+2*i))*1.2),.45+((j*7+i)%11)*.1,3+j);
  if(tile.snowMask>.53)body.oval('#c5ccd0',[a,tile.naturalHeight+2.88,0],[3.15,.64,2.22]);
 }
 for(const z of [-5,5]){
  const y=ground(p.x+(vertical?-z:0),p.z+(vertical?0:z));
  barricade(body,lights,y,z,5.4);
 }
 const beacons=lights.finish('PassLights',false);
 const pile=body.finish('RampGranite');
 if(surface?.rockTexture)finishGranite(pile.material,surface.rockTexture);
 root.add(pile,beacons);
 return {root,beacons};
}
