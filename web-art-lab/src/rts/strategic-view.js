import * as T from 'three';
import {battleModelScale} from '../units/model-scale.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {ENTITIES,statsFor} from './definitions.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette as createPalette,styleMilitaryPalette} from '../geometry.js';
import {makeTacticalGeometry,tacticalMaterial,tacticalDepthMaterial} from '../units/tactical-model.js';
import {measureGroundContact,groundPose,usesGroundContact} from '../units/ground-pose.js';
import {LocomotionClock} from '../units/locomotion.js';
import {DistanceRanking} from './distance-ranking.js';
import {terrainElevation} from './terrain-elevation.js';
import {UTILITY_ARMY_UNITS,UTILITY_ARMY_COLORS} from '../art/military-utility-palette.js';
import {TANK_ARMY_COLORS} from '../art/military-tank-palette.js';
import {ROSTER_ARMY_COLORS,armySecondaryColor} from '../art/army-roster-finish.js';
export function teamColor(team,localTeam=0){return team===localTeam?'#278e79':team===0?'#cf7854':new T.Color().setHSL((team*.61803398875+.03)%1,.53,.52).getStyle();}
// Vehicle hulls retain grey jade-green paint; their identification panels carry team colour.
// Buildings keep the existing B architectural palette.
export function modelPaintColor(team,localTeam=0,structure=false){
 if(localTeam===null)return team===0?(structure?'#287b73':'#356f64'):'#ae5847';
 return !structure&&team===localTeam?'#356f64':teamColor(team,localTeam);
}
function silhouette(d,level){
 const source=styleMilitaryPalette(createPalette(),d),palette={paint:source.teal.color.clone(),ivory:source.light.color.clone(),dark:source.black.color.clone(),steel:source.steel.color.clone(),gold:source.edge.color.clone(),glass:source.glass.color.clone(),glassEmission:source.glass.emissive.clone().multiplyScalar(source.glass.emissiveIntensity??1)};for(const material of Object.values(source))material.dispose();
 const utility=UTILITY_ARMY_UNITS.has(d.id),armyBody=!d.structure;palette.faction=palette.paint.clone();if(armyBody){const colors=utility?UTILITY_ARMY_COLORS:d.id==='tank'?TANK_ARMY_COLORS:ROSTER_ARMY_COLORS;palette.paint.set(colors.hull);palette.ivory.set(utility||d.id==='tank'?colors.equipment:armySecondaryColor(d));palette.dark.set(ROSTER_ARMY_COLORS.rubber);palette.steel.set(ROSTER_ARMY_COLORS.steel);palette.gold.set(ROSTER_ARMY_COLORS.hardware);}
 const parts=[],add=(g,x,y,z,sx=1,sy=1,sz=1,tone='paint')=>{g.scale(sx,sy,sz);g.translate(x,y,z);const count=g.attributes.position.count,color=palette[tone],colors=new Float32Array(count*3),mask=new Float32Array(count);for(let i=0;i<count;i++){colors.set([color.r,color.g,color.b],i*3);mask[i]=tone==='faction'||(!armyBody&&tone==='paint')?1:0;}g.setAttribute('color',new T.BufferAttribute(colors,3));g.setAttribute('lodTeamMask',new T.BufferAttribute(mask,1));g.setAttribute('lodTeamShade',new T.BufferAttribute(new Float32Array(count).fill(1),1));const surface=new Float32Array(count*2),emission=new Float32Array(count*3);for(let i=0;i<count;i++){const rough=armyBody?{paint:.79,ivory:.76,faction:.77,dark:.96,steel:.47,gold:.48,glass:.3}[tone]:tone==='steel'?.4:.65,metal=armyBody?(tone==='steel'?.58:tone==='gold'?.63:tone==='dark'?0:.2):tone==='steel'||tone==='gold'?.6:.2;surface.set([rough,metal],i*2);if(tone==='glass')emission.set(armyBody?palette.glassEmission.toArray():[.015,.09,.16],i*3);}g.setAttribute('lodSurface',new T.BufferAttribute(surface,2));g.setAttribute('lodEmission',new T.BufferAttribute(emission,3));const expanded=g.index?g.toNonIndexed():g;if(expanded!==g)g.dispose();parts.push(expanded);};
 const cube=(w,h,l,x,y,z,tone='paint')=>add(Math.min(w,h,l)>.28?new RoundedBoxGeometry(w,h,l,1,Math.min(w,h,l)*.15):new T.BoxGeometry(w,h,l),x,y,z,1,1,1,tone);
 const gun=(x,y,z,length)=>add(new T.CylinderGeometry(.075,.09,length,12).rotateX(Math.PI/2),x,y,z,1,1,1,'steel');
 if(d.structure){cube(d.radius*1.5,.32,d.radius*1.5,0,.16,0,'dark');cube(d.radius*1.4,.65,d.radius*1.4,0,.64,0,'ivory');cube(d.radius,level*.28+.5,d.radius,0,1,0);cube(d.radius*1.08,.1,d.radius*1.08,0,1.35+level*.28,0,'gold');if(d.damage)gun(0,1.45,d.radius*.7,d.radius+1);else add(new T.CylinderGeometry(.18,.18,.8,6),.6,1.7,0,1,1,1,'dark');}
 else if(d.category==='naval'){
  if(d.id==='submarine')add(new T.CapsuleGeometry(.38,1.9,3,12).rotateX(Math.PI/2),0,.4,0);
  else{const shape=new T.Shape();[[-.8,-1.4],[.8,-1.4],[.8,.7],[.4,1.2],[0,1.5],[-.4,1.2],[-.8,.7]].forEach(([x,z],i)=>i?shape.lineTo(x,z):shape.moveTo(x,z));shape.closePath();add(new T.ExtrudeGeometry(shape,{depth:.4,bevelEnabled:true,bevelSize:.035,bevelThickness:.035,bevelSegments:1,steps:1}).rotateX(Math.PI/2),0,.6,0);}
  cube(.65,.35,1,0,.6,-.15,'ivory');gun(0,.8,.7,1.2);
 }
 else if(d.category==='air'){cube(.43,.3,2.2,0,.3,0,'ivory');cube(2.8,.1,.65,0,.32,0);cube(1.1,.11,.4,0,.45,-.8);cube(.3,.18,.48,0,.54,.45,'glass');}
 else if(d.category==='mech'){cube(1.05,.5,1.15,0,.9,0);for(const s of [-1,1])for(const z of [-.55,.55])cube(.22,.8,.35,s*.65,.4,z,'dark');cube(1.1,.14,.4,0,1.2,.33,'ivory');}
 else{cube(1.35,.44,2,0,.5,0);for(const s of [-1,1]){cube(.24,.4,2.1,s*.8,.3,0,'dark');cube(.2,.11,1.9,s*.7,.75,0,'ivory');}cube(.8,.07,.13,0,.75,.85,'gold');}
 if(!d.structure){
  if(utility){cube(.68,.025,.19,0,.79,.40,'faction');for(const side of [-1,1])cube(.025,.2,.45,side*.69,.55,.3,'faction');}
  if(d.damage&&d.category!=='naval'){cube(.7,.36,.85,0,1,0,'ivory');if(d.fx==='missile')cube(1.1,.24,1.2,0,1.28,.05);else if(d.fx==='lightning')add(new T.CylinderGeometry(.16,.2,.8,6),0,1.5,0,1,1,1,'glass');else for(let i=0;i<(level===3?2:1);i++)gun((i-.5*(level===3?1:0))*.35,1.12,.75,1.3);}
  else if(d.builder||d.repair)cube(.18,.8,.2,.35,1.05,0,'gold');else if(d.transportCapacity)cube(1.2,.48,1.4,0,.83,-.15,'ivory');else if(d.mineRate)cube(1.2,.5,1.1,0,.85,-.4,'gold');
  if(level>=2)for(const s of [-1,1])cube(.15,.5,1.1,s*.71,.75,-.2,'gold');
  if(level===3)add(new T.CylinderGeometry(.07,.07,.6,5),.3,1.4,-.4,1,1,1,'glass');
  if(d.id==='tank')for(const side of [-1,1])cube(.015,.16,.45,side*.36,1.02,.04,'faction');
  else if(!utility){
   if(d.category==='air')for(const side of [-1,1])cube(.35,.014,.17,side*.73,.382,.1,'faction');
   else if(d.category==='naval')cube(.36,.014,.2,0,.79,-.15,'faction');
   else if(d.category==='mech')cube(.37,.014,.17,0,1.283,.33,'faction');
   else if(d.damage)for(const side of [-1,1])cube(.015,.16,.45,side*.36,1.02,.04,'faction');
   else cube(.37,.014,.19,0,d.transportCapacity?1.082:.732,.3,'faction');
  }
 }
 const merged=mergeGeometries(parts,false);for(const p of parts)p.dispose();merged.computeBoundingSphere();return merged;
}
// Three tiers: articulated close actors, palette-baked tactical instances and
// bounded overview silhouettes. LOD selection is based on useful screen size,
// not simply whether the full-model actor pool happened to be exhausted.
export class StrategicView {
 constructor(parent){this.root=new T.Group();this.root.name='StrategicLOD';parent.add(this.root);this.batches=new Map();this.teamColors=new Map();this.localTeam=null;this.uploads={matrices:0,colors:0};this.tacticalGeometries=new Map();this.detailKeys=new Set();this.tacticalTriangles=0;this.ranking=new DistanceRanking();this.frame=0;this.locomotion=new LocomotionClock();this.groundPose={quaternion:new T.Quaternion(),heights:new Float64Array(4)};this.transform=new T.Matrix4();this.position=new T.Vector3();this.scale=new T.Vector3();}
 update(units,localTeam=0,{cameraHeight=36,focus={x:0,z:0},world=null,map='frontier',motion=null,onScreen=()=>true,actorBudget=160,triangleBudget=900000}={}){
  if(!motion){this.locomotion.update(units);motion=this.locomotion;}
  this.frame++;const paletteChanged=this.localTeam!==localTeam;if(paletteChanged){this.localTeam=localTeam;this.teamColors.clear();}this.uploads={matrices:0,colors:0};
  for(const batch of this.batches.values())batch.list.length=0;
  const detailed=new Set(),previousDetail=this.detailKeys;this.detailKeys=new Set();this.tacticalTriangles=0;let built=0;
  const renderable=units.filter(u=>onScreen(u,Math.max(6,(ENTITIES[u.kind].radius??1)*3))),candidates=this.ranking.rank(cameraHeight<104&&actorBudget>0?renderable.filter(u=>cameraHeight<(previousDetail.has(u.id)?104:88)):[],focus,previousDetail,8);
  for(const candidate of candidates){
   if(detailed.size>=actorBudget)break;const unit=candidate.unit,key=`${unit.kind}:${unit.level??1}`;
   let geometry=this.tacticalGeometries.get(key);
   // At most two new platform profiles are built in a frame. Remaining profiles
   // keep their overview silhouette until their complete mesh is ready.
   if(!geometry&&built<2){geometry=makeTacticalGeometry(unit.kind,unit.level??1);this.tacticalGeometries.set(key,geometry);built++;}
   if(!geometry)continue;const triangles=geometry.attributes.position.count/3;
   if(this.tacticalTriangles+triangles>triangleBudget)continue;
   geometry.userData.lastUsed=this.frame;detailed.add(unit.id);this.detailKeys.add(unit.id);this.tacticalTriangles+=triangles;
  }
  for(const u of renderable){const tactical=detailed.has(u.id),key=`${u.kind}:${u.level??1}${tactical?'':':overview'}`;let batch=this.batches.get(key);if(!batch){batch={mesh:null,capacity:0,list:[],previous:[],tactical};this.batches.set(key,batch);}batch.list.push(u);}

  for(const batch of this.batches.values()){const list=batch.list;if(!list.length){if(batch.mesh){batch.mesh.count=0;batch.mesh.visible=false;}continue;}
   if(!batch.mesh||batch.capacity<list.length){
    if(batch.mesh){batch.mesh.removeFromParent();batch.mesh.dispose();batch.mesh.customDepthMaterial?.dispose();batch.mesh.geometry.dispose();batch.mesh.material.dispose();}
    const d=statsFor(list[0]),capacity=Math.max(64,2**Math.ceil(Math.log2(list.length))),source=batch.tactical?this.tacticalGeometries.get(`${list[0].kind}:${list[0].level??1}`):null,geometry=source?new T.BufferGeometry():silhouette(d,list[0].level??1);
    if(source){for(const [name,attribute]of Object.entries(source.attributes))geometry.setAttribute(name,attribute);geometry.index=source.index;geometry.boundingBox=source.boundingBox?.clone();geometry.boundingSphere=source.boundingSphere?.clone();geometry.userData=source.userData;}
    const locomotion=batch.tactical&&usesGroundContact(d),mesh=new T.InstancedMesh(geometry,tacticalMaterial({locomotion}),capacity);
    if(usesGroundContact(d))geometry.userData.groundContact??=measureGroundContact(new T.Mesh(geometry,null));
    if(locomotion){geometry.setAttribute('instanceLocomotion',new T.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(T.DynamicDrawUsage));mesh.customDepthMaterial=tacticalDepthMaterial();}
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.castShadow=batch.tactical;mesh.receiveShadow=true;mesh.frustumCulled=false;this.root.add(mesh);Object.assign(batch,{mesh,capacity,previous:[]});
   }
   const mesh=batch.mesh,d=ENTITIES[list[0].kind],unitSize=d.structure?1:batch.tactical?battleModelScale(list[0].kind):.65,y=d.category==='air'?(world?.terrain?5.2:2.3):d.category==='naval'?-.05:d.mobility==='hover'?.12:0,grounded=usesGroundContact(d),motionAttribute=mesh.geometry.getAttribute('instanceLocomotion');let matrixStart=Infinity,matrixEnd=0,colorStart=Infinity,colorEnd=0,motionStart=Infinity,motionEnd=0;mesh.count=list.length;mesh.visible=true;
   const worldChanged=batch.world!==world||batch.map!==map;batch.world=world;batch.map=map;
   for(let i=0;i<list.length;i++){const u=list[i],old=batch.previous[i],heading=u.heading??0,reuse=old&&!worldChanged&&old.x===u.x&&old.z===u.z&&old.heading===heading,pose=grounded&&!reuse?groundPose(world,u,mesh.geometry.userData.groundContact,unitSize,map,this.groundPose):null,elevation=reuse?old.elevation:pose?pose.y:y+terrainElevation(world,u,d.mobility??'ground'),sy=d.structure&&u.buildRemaining>.01?.4:unitSize,qx=reuse?old.qx:pose?.quaternion.x??0,qz=reuse?old.qz:pose?.quaternion.z??0;
    if(!old||old.x!==u.x||old.z!==u.z||old.heading!==heading||old.sy!==sy||old.elevation!==elevation||old.qx!==qx||old.qz!==qz){
     if(pose){this.position.set(u.x,elevation,u.z);this.scale.set(unitSize,sy,unitSize);this.transform.compose(this.position,pose.quaternion,this.scale);mesh.setMatrixAt(i,this.transform);}
     else{const a=mesh.instanceMatrix.array,o=i*16,c=Math.cos(heading)*unitSize,s=Math.sin(heading)*unitSize;a[o]=c;a[o+1]=0;a[o+2]=-s;a[o+3]=0;a[o+4]=0;a[o+5]=sy;a[o+6]=0;a[o+7]=0;a[o+8]=s;a[o+9]=0;a[o+10]=c;a[o+11]=0;a[o+12]=u.x;a[o+13]=elevation;a[o+14]=u.z;a[o+15]=1;}matrixStart=Math.min(matrixStart,i);matrixEnd=i+1;}
    if(motionAttribute){const state=motion.states.get(u.id),distance=Math.fround((state?.distance??0)/unitSize),active=state?.active?1:0;if(motionAttribute.getX(i)!==distance||motionAttribute.getY(i)!==active){motionAttribute.setXY(i,distance,active);motionStart=Math.min(motionStart,i);motionEnd=i+1;}}
    if(!old||old.team!==u.team||paletteChanged){const paintKey=`${u.team}:${!!d.structure}`;let tint=this.teamColors.get(paintKey);if(!tint){tint=new T.Color(modelPaintColor(u.team,localTeam,!!d.structure));this.teamColors.set(paintKey,tint);}mesh.setColorAt(i,tint);colorStart=Math.min(colorStart,i);colorEnd=i+1;}
    if(old){old.x=u.x;old.z=u.z;old.heading=heading;old.sy=sy;old.elevation=elevation;old.team=u.team;old.qx=qx;old.qz=qz;}else batch.previous[i]={x:u.x,z:u.z,heading,sy,elevation,team:u.team,qx,qz};
   }
   if(matrixEnd){mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(matrixStart*16,(matrixEnd-matrixStart)*16);mesh.instanceMatrix.needsUpdate=true;this.uploads.matrices+=matrixEnd-matrixStart;}
   if(colorEnd){mesh.instanceColor.clearUpdateRanges();mesh.instanceColor.addUpdateRange(colorStart*3,(colorEnd-colorStart)*3);mesh.instanceColor.needsUpdate=true;this.uploads.colors+=colorEnd-colorStart;}
   if(motionEnd){motionAttribute.clearUpdateRanges();motionAttribute.addUpdateRange(motionStart*2,(motionEnd-motionStart)*2);motionAttribute.needsUpdate=true;}
  }
  if(this.tacticalGeometries.size>48){
   for(const [key,geometry]of this.tacticalGeometries){
    if(this.tacticalGeometries.size<=48)break;const batch=this.batches.get(key);
    if(batch?.list.length||this.frame-(geometry.userData.lastUsed??this.frame)<240)continue;
    if(batch?.mesh){batch.mesh.removeFromParent();batch.mesh.dispose();batch.mesh.geometry.dispose();batch.mesh.material.dispose();batch.mesh.customDepthMaterial?.dispose();}
    geometry.dispose();this.batches.delete(key);this.tacticalGeometries.delete(key);
   }
  }
 }
 clear(){this.ranking.clear();for(const b of this.batches.values())if(b.mesh){b.mesh.removeFromParent();b.mesh.dispose();b.mesh.customDepthMaterial?.dispose();b.mesh.geometry.dispose();b.mesh.material.dispose();}for(const geometry of this.tacticalGeometries.values())geometry.dispose();this.tacticalGeometries.clear();this.batches.clear();this.teamColors.clear();this.detailKeys.clear();this.locomotion.clear();}
}
