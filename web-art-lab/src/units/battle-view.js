import * as T from 'three';
import {battleModelScale} from './model-scale.js';
import { V,mesh,box,cylinder,consolidate } from '../geometry.js';
import { makeUnitModel,disposeModel } from './models.js';
import { ENTITIES as BY_ID,statsFor } from '../rts/definitions.js';
import {makeBuildingModel} from '../rts/building-models.js';
import {makeFrontier,makeOilPad,makeCrystalDeposit,frontierBounds} from '../rts/terrain.js';
import {StrategicView,modelPaintColor} from '../rts/strategic-view.js';
import {ResourceView} from '../rts/resource-view.js';
import {oilAnchor,crystalAnchor} from '../rts/resource-models.js';
import {FrontlineSiteView} from '../rts/frontline-site-view.js';
import {terrainElevation,terrainSurfaceElevation} from '../rts/terrain-elevation.js';
import {MODEL_TRIANGLES} from './battle-model-costs.js';
import {isVisibleTo,visibilityAt,fogEnabled,jammerStrength,packedCoverage} from '../rts/visibility.js';
import {applyModuleModels,moduleSignature} from './module-models.js';
import { domain } from './combat.js';
import {makeHarbor} from '../harbor.js';
import {WeaponEffects} from './weapon-effects.js';
import {NetworkPresentation} from './network-presentation.js';
import {StrategicEffects} from './strategic-effects.js';
import {packBattleModel} from './battle-model-packing.js';
import {BattleModelCache} from './battle-model-cache.js';
import {measureGroundContact,cachedGroundPose,usesGroundContact} from './ground-pose.js';
import {LocomotionClock,poseLocomotion} from './locomotion.js';
import {battleRenderBudget} from '../rts/battle-render-budget.js';
import {chunkStaticTerrain,freezeTerrainMatrices} from '../rts/terrain-chunks.js';
import {enableMobileWater} from '../rts/valley-water.js';
import {StraitSymbols} from '../rts/strait-symbols.js';
import {StraitView} from '../rts/strait-view.js';
import {hasStraits} from '../rts/reef-harbors.js';
import {FourContinentsWakes} from '../rts/four-continents-wakes.js';
import {rideSwell} from '../rts/four-continents-waves.js';
import {FogRaster} from '../rts/fog-raster.js';
import {CoastFogRaster} from '../rts/coast-fog.js';
const removeObject=root=>{if(!root)return;root.removeFromParent();disposeModel(root);};
const point=new T.Vector3(),direction=new T.Vector3(),sphere=new T.Sphere(),viewMatrix=new T.Matrix4(),transform=new T.Matrix4(),rotation=new T.Quaternion(),scale=new T.Vector3();

function makeConstructionSite(d){
 const root=new T.Group();root.name='ConstructionSite';const foundation=new T.Group(),frame=new T.Group(),equipment=new T.Group(),startup=new T.Group();foundation.name='ConstructionFoundation';frame.name='ConstructionFramework';equipment.name='ConstructionEquipment';startup.name='ConstructionCommissioning';root.add(foundation,frame,equipment,startup);
 const concrete=new T.MeshStandardMaterial({color:'#667469',roughness:.98}),steel=new T.MeshStandardMaterial({color:'#b47b38',metalness:.5,roughness:.62}),dark=new T.MeshStandardMaterial({color:'#294751',roughness:.9}),light=new T.MeshBasicMaterial({color:'#8feacb',transparent:true,opacity:.65,depthWrite:false});
 const r=d.radius*.87,h=Math.min(4.4,1.1+d.radius*.85),slab=(parent,size,mat,pos)=>mesh(parent,new T.BoxGeometry(...size),mat,pos);
 slab(foundation,[r*2,.15,r*2],concrete,[0,.075,0]);for(const side of [-1,1]){slab(foundation,[r*2,.075,.08],steel,[0,.19,side*r]);slab(foundation,[.08,.075,r*2],steel,[side*r,.19,0]);}
 for(const x of [-r,r])for(const z of [-r,r]){slab(frame,[.11,h,.11],steel,[x,h/2+.18,z]);slab(frame,[.29,.13,.29],dark,[x,.21,z]);}
 for(const y of [h*.5,h])for(const side of [-1,1]){slab(frame,[r*2,.1,.1],steel,[0,y,side*r]);slab(frame,[.1,.1,r*2],steel,[side*r,y,0]);}
 for(const side of [-1,1]){slab(equipment,[.44,.35,.59],dark,[side*r*.8,.32,r*.64]);slab(equipment,[.48,.075,.63],steel,[side*r*.8,.52,r*.64]);slab(equipment,[.1,.9,.1],steel,[side*r,.76,-r*.5]);slab(equipment,[.1,.1,.68],concrete,[side*r,1.2,-r*.23]);}
 const scan=mesh(startup,new T.RingGeometry(r*.9,r*.96,40),light,[0,.3,0],[-Math.PI/2,0,0]);scan.name='CommissioningScan';scan.castShadow=false;const spark=mesh(equipment,new T.OctahedronGeometry(.13),light,[r,1.18,0]);spark.name='ConstructionWeldingHead';spark.castShadow=false;
 consolidate(foundation);consolidate(frame);consolidate(equipment,new Set([spark]));return{root,foundation,frame,equipment,startup,scan,spark};
}
function makeTrainingField(){
  const mat=c=>new T.MeshStandardMaterial({color:c,roughness:.91});const grass=mat('#526848'),stone=mat('#8c8067'),dark=mat('#354c49'),jade=mat('#348c80'),red=mat('#b9715c');
  const terrain=new T.Group();box(terrain,[42,.55,25],dark,[0,-.38,0],.5);box(terrain,[41,.16,24],grass,[0,-.12,0],.25);
  for(let x=-19;x<=19;x+=2)for(let z=-3;z<=3;z+=2)box(terrain,[1.91,.05,1.91],stone,[x,0,z],.025);
  for(const s of [-1,1]){
   cylinder(terrain,2.5,.1,s<0?jade:red,[s*16,.025,0],'y',2.5,48);
   for(const z of [-5,5]){box(terrain,[1.1,.3,1.1],stone,[s*17,.12,z],.08);cylinder(terrain,.055,2.3,dark,[s*17,1.2,z]);box(terrain,[.04,.7,.68],s<0?jade:red,[s*17,1.85,z+.3],.01);}
  }
  for(let i=0;i<24;i++){const x=Math.sin(i*6.23)*18,z=(i%2?-1:1)*(10.3+Math.sin(i)*.2);const m=mesh(terrain,new T.DodecahedronGeometry(.25+(i%3)*.12),stone,[x,.05,z]);m.scale.y=.7;}
  consolidate(terrain);return terrain;
}
export class BattleView {
 constructor(scene,{localTeam=null,strategic=false,maxActors=70,mobile=false,getQuality=()=> 'balanced'}={}){
  this.mobile=mobile;this.getQuality=getQuality;this.crowded=false;this.renderBudget=battleRenderBudget({mobile,quality:getQuality()});
  this.localTeam=localTeam;this.strategic=!!strategic;this.maxActors=Math.max(0,Math.min(100,maxActors));this.group=new T.Group();this.group.visible=false;scene.add(this.group);this.actors=new Map();this.fx=new WeaponEffects(this.group,{poolProjectiles:this.strategic});this.effects=this.fx.effects;this.time=0;this.sim=null;this.pool=new Map();this.frontier=null;this.oilPads=[];this.crystals=new Map();this.shields=new Map();this.fog=null;this.fogElapsed=1;this.frustum=new T.Frustum();this.cameraReady=false;this.focus=new T.Vector3();this.detailIds=new Set();this.visibleEntities=[];this.lod=new StrategicView(this.group,{mobile});this.presentation={fullActors:0,strategicCount:0,visibleCount:0};this.byId=new Map();this.sonarZones=[];this.networkPresentation=new NetworkPresentation();this.visualById=new Map();this.modelCosts=new Map();this.modelCache=this.strategic?new BattleModelCache():null;this.uiPool=[];this.modelCounters={created:0,reused:0,disposed:0,uiCreated:0,uiReused:0};this.resourceView=this.strategic?new ResourceView(this.group):null;this.cameraHeight=Infinity;this.strategicFX=new StrategicEffects(this.group);this.detailProjectiles=[];this.farProjectiles=[];this.farPatches=[];if(this.strategic)this.fx.setBudget({effects:32,draws:160,events:12});
  this.frontlineView=new FrontlineSiteView(this.group);
  this.locomotion=new LocomotionClock();
  this.field=null;this.harbor=null;
 }
 createModel(u){const d=BY_ID[u.kind],level=this.modelLevel(u),model=d.structure?makeBuildingModel(u.kind,{level}):makeUnitModel(u.kind,{battle:true,level});applyModuleModels(model,d,u.modules);if(usesGroundContact(d))model.root.userData.groundContact=measureGroundContact(model.root);if(this.strategic)packBattleModel(model);return model;}
 warmNextModel(){if(!this.modelCache||this.modelCache.templates.size>=this.modelCache.maxTemplates)return;while(this.prewarmQueue?.length){const u=this.prewarmQueue.shift(),key=this.profileKey(u);if(this.modelCache.templates.has(key))continue;this.modelCache.prepare(key,()=>this.createModel(u));this.modelCache.trim();break;}}
 modelLevel(u){return Math.max(1,Math.min(3,Math.floor(u.level??1)));}
 profileKey(u){return `${u.kind}:${this.modelLevel(u)}:${moduleSignature(u.modules)}`;}
 takeModel(u){const d=BY_ID[u.kind],level=this.modelLevel(u),key=this.profileKey(u);let m=this.pool.get(key)?.pop();if(m)this.modelCounters.reused++;if(!m){this.modelCounters.created++;const create=()=>this.createModel(u);m=this.modelCache?this.modelCache.acquire(key,create):create();}if(!m.battleCost){let draws=0,triangles=0;m.root.traverse(o=>{if(o.isMesh){draws+=Array.isArray(o.material)?Math.max(1,o.geometry.groups.length):1;triangles+=(o.geometry.index?.count??o.geometry.attributes.position?.count??0)/3;}});m.battleCost={draws,triangles};}this.modelCosts.set(key,m.battleCost);m.root.userData.poolKey=key;m.root.scale.setScalar(battleModelScale(u.kind,d.structure));m.root.visible=true;m.palette.teal.color.set(modelPaintColor(u.team,this.localTeam,!!d.structure));this.group.add(m.root);if(!m.battleMounts)m.battleMounts=this.weaponMounts(m,statsFor(u));return m;}
 poolModel(kind,level,model){model.root.removeFromParent();const key=model.root.userData.poolKey??`${kind}:${level}:`;if(!this.pool.has(key))this.pool.set(key,[]);this.pool.get(key).push(model);let count=0;for(const list of this.pool.values())count+=list.length;for(const [id,list]of this.pool){while(list.length&&count>24){list.shift().dispose();this.modelCounters.disposed++;count--;}if(!list.length)this.pool.delete(id);}}
 removeActor(a){this.poolModel(a.kind,a.level,a.model);if(this.strategic&&this.uiPool.length<32){a.ring.removeFromParent();a.health.removeFromParent();this.uiPool.push({ring:a.ring,health:a.health});}else{removeObject(a.ring);removeObject(a.health);}if(a.construction)removeObject(a.construction.root);}
 syncModel(a,u){const key=this.profileKey(u);if(a.profileKey!==key){this.poolModel(a.kind,a.level,a.model);a.model=this.takeModel(u);a.kind=u.kind;a.level=this.modelLevel(u);a.profileKey=key;}}
 rootHeight(u){const d=statsFor(u);const surface=terrainElevation(this.sim?.world,u,d.mobility??'ground');return surface+(domain(u.kind)==='air'?(this.sim?.world?.terrain?5.2:2.25)+Math.sin(this.time*2+u.id)*.04:d.category==='naval'?(domain(u.kind)==='submerged'?-.2:-.08)+Math.sin(this.time*2+u.id)*.02:d.mobility==='hover'?.12:0);}
 weaponMounts(model,d){return (d.weaponSlots??[]).map((slot,index)=>{const muzzle=model.muzzles[slot.muzzleSlot??index];if(!muzzle)return null;let current=muzzle.parent,recoil=null,yaw=null;while(current&&current!==model.root){if(!recoil&&/Recoil|Cannon_recoil/.test(current.name))recoil=current;if(/BastionTurret|DeckTurret|IndependentHeavyTurret|HeadquartersRecoilCannon|MissilePod/.test(current.name)){yaw=current;break;}current=current.parent;}yaw??=recoil??muzzle.parent;return{yaw,recoil,baseZ:recoil?.position.z??0,baseYaw:yaw.rotation.y};});}
 aimSlots(a,u,heading){for(let i=0;i<(a.model.battleMounts?.length??0);i++){const mount=a.model.battleMounts[i],state=u.weaponState?.[i]??u.weaponStates?.[i];if(!mount)continue;mount.yaw.rotation.y=Number.isFinite(state?.heading)?state.heading-heading:mount.baseYaw;if(mount.recoil)mount.recoil.position.z=mount.baseZ-(a.slotRecoils?.[i]??0)*.17;}}
 poseActor(a,u,heading=u.heading??0,recoil=a.recoil){const d=statsFor(u);a.model.update(d.structure&&u.buildRemaining>d.buildTime*.15?0:this.time,u.moving||u.mining||(d.structure&&!u.buildRemaining),d.weaponSlots?0:recoil,{...u,heading,unloading:!!u.unloadJob,launchProgress:u.strikeJob?1-u.strikeJob.remaining/u.strikeJob.total:0});a.model.root.scale.y=d.structure?(u.buildRemaining>0?.18+.82*(1-u.buildRemaining/d.buildTime):1):battleModelScale(u.kind);
  if(usesGroundContact(d)){
   const size=battleModelScale(u.kind);poseLocomotion(a.model,this.locomotion.states.get(u.id),size);a.groundPose=cachedGroundPose(this.sim?.world,{...u,heading},a.model.root.userData.groundContact,size,this.sim?.map,a.groundPose);a.model.root.position.set(u.x,a.groundPose.y,u.z);a.model.root.quaternion.copy(a.groundPose.quaternion);
  }else{a.model.root.position.set(u.x,this.rootHeight(u),u.z);a.model.root.rotation.set(0,d.structure?0:heading,0);}
  if(this.seaSurface && this.wakes?.tracks.has(u.id))rideSwell(a.model.root,this.seaSurface,u.kind,heading);
  this.aimSlots(a,u,heading);this.syncConstruction(a,u);}
 syncConstruction(a,u){
  const d=statsFor(u);if(!d.structure||!(u.buildRemaining>0)){if(a.construction){removeObject(a.construction.root);a.construction=null;}a.model.root.visible=true;return;}
  if(!a.construction){a.construction=makeConstructionSite(d);this.group.add(a.construction.root);}const c=a.construction,progress=T.MathUtils.clamp(1-u.buildRemaining/d.buildTime,0,1),stage=progress<.25?0:progress<.55?1:progress<.85?2:3;
  c.root.position.set(u.x,terrainElevation(this.sim?.world,u,'ground'),u.z);c.root.userData={stage,progress,phase:['foundation','framework','equipment','commissioning'][stage]};c.foundation.visible=true;c.frame.visible=stage===1||stage===2;c.equipment.visible=stage===2;c.startup.visible=stage===3;c.spark.rotation.y=this.time*6;c.spark.scale.setScalar(.7+Math.sin(this.time*17)*.25);c.scan.material.opacity=.32+Math.sin(this.time*4)*.17;c.scan.rotation.z=this.time*.8;
  a.model.root.visible=stage>=2;a.model.root.scale.y=stage>=2?1:.18;
 }
 reset(sim){
  this.wakes?.dispose();
  this.straitView?.dispose();this.straitSymbols?.dispose();
  this.straitSymbols=this.strategic&&hasStraits(sim)?new StraitSymbols(this.group):null;
  this.straitView=hasStraits(sim)?new StraitView(this.group):null;
  this.seaSurface=null;
  this.wakes=sim.world?.mapId==='four-continents'?new FourContinentsWakes(this.group):null;
  this.crowded=false;
  this.locomotion.clear();this.locomotion.update(sim.units);
  this.receiveSnapshot(sim);this.prewarmQueue=[...new Map(sim.units.filter(u=>this.entityVisible(u)).map(u=>[this.profileKey(u),{kind:u.kind,level:u.level,modules:u.modules}])).values()];this.stableSnapshotTime=sim.time;this.stableSnapshotElapsed=0;this.networkPresentation.reset();this.visualById.clear();for(const a of this.actors.values())this.removeActor(a);this.actors.clear();this.detailIds.clear();this.clearFX();this.lod.clear();this.cameraReady=false;this.visibleEntities=this.networkPresentation.update(sim,sim.units.filter(u=>this.entityVisible(u)),[],0).units;this.visualById=sim.networkView?this.networkPresentation.unitViews:new Map(this.visibleEntities.map(u=>[u.id,u]));
  for(const [key,map]of [['field','field'],['harbor','harbor']]){if(this[key]&&sim.map!==map){removeObject(this[key]);this[key]=null;}}
  if(sim.map==='field'&&!this.field){this.field=makeTrainingField();freezeTerrainMatrices(this.field);this.group.add(this.field);}
  if(sim.map==='harbor'&&!this.harbor){this.harbor=makeHarbor().root;freezeTerrainMatrices(this.harbor);this.group.add(this.harbor);}
  if(this.frontier){removeObject(this.frontier);this.frontier=null;}this.oilPads=[];
  if(sim.map==='frontier'){this.frontier=makeFrontier(sim.world,this.mobile?this.getQuality:null);if(this.mobile){this.frontier.traverse(object=>{if(object.isMesh&&!Array.isArray(object.material))enableMobileWater(object.material);});chunkStaticTerrain(this.frontier);}this.group.add(this.frontier);freezeTerrainMatrices(this.frontier);for(const n of sim.oil??[]){const pad=this.resourceView?oilAnchor(n):makeOilPad(n,sim.world);pad.position.y=terrainElevation(sim.world,n,'ground');this.frontier.add(pad);this.oilPads.push(pad);}}
  for(const entry of this.crystals.values())removeObject(entry.root);this.crystals.clear();for(const g of this.shields.values())removeObject(g);this.shields.clear();if(this.wreckMesh)this.wreckMesh.count=0;
  this.resourceView?.clear();this.frontlineView.dispose();this.frontlineView.update(sim,this.localTeam,p=>this.pointVisible(p,true));this.resetFog(sim);this.syncResources(sim,true);for(const u of sim.units)if(this.entityVisible(u)&&!this.strategic)this.addActor(u);
 }
 receiveSnapshot(sim){if(sim.networkView&&this.sim===sim&&this.receivedTime===sim.time&&this.receivedUnits===sim.units&&this.receivedTeam===this.localTeam)return;this.sim=sim;this.receivedTime=sim.time;this.receivedUnits=sim.units;this.receivedTeam=this.localTeam;this.byId.clear();for(const u of sim.units)this.byId.set(u.id,u);this.updateSonarZones();}
 entityVisible(u){return u.hp>0&&!u.embarkedIn&&(this.localTeam===null||isVisibleTo(this.sim,this.localTeam,u));}
 pointVisible(p,explored=false,underwater=false){return this.localTeam===null||!fogEnabled(this.sim)||(visibilityAt(this.sim,this.localTeam,p)>=(explored?1:2))||underwater&&this.sonarZones.some(s=>(s.x-p.x)**2+(s.z-p.z)**2<=s.radius*s.radius);}
 updateSonarZones(){this.sonarZones=[];if(this.localTeam===null)return;for(const u of this.sim.units){if(u.team!==this.localTeam||u.hp<=0||u.embarkedIn||u.empUntil>this.sim.time||u.buildRemaining>0)continue;const d=statsFor(u),r=d.sonarRange??d.sonar??0;if(r)this.sonarZones.push({x:u.x,z:u.z,radius:r*(1-jammerStrength(this.sim,this.localTeam,u))});}for(const s of this.sim.sonarBuoys??[])if(s.team===this.localTeam&&s.until>this.sim.time)this.sonarZones.push(s);}
 onScreen(p,radius=2){if(!this.strategic||!this.cameraReady)return true;sphere.center.set(p.x,p.y??(BY_ID[p.kind]?this.rootHeight(p)+.8:.8),p.z);sphere.radius=radius;return this.frustum.intersectsSphere(sphere);}
 resetFog(sim){
  if(this.fog){this.fog.material.map.dispose();removeObject(this.fog);this.fog=null;}
  if(this.localTeam===null||sim.map!=='frontier'||!fogEnabled(sim))return;
  const bounds=frontierBounds(sim.world),w={minX:Math.floor(bounds.minX/4)*4,maxX:Math.ceil(bounds.maxX/4)*4,minZ:Math.floor(bounds.minZ/4)*4,maxZ:Math.ceil(bounds.maxZ/4)*4},width=(w.maxX-w.minX)/4,height=(w.maxZ-w.minZ)/4,data=new Uint8Array(width*height*4),texture=new T.DataTexture(data,width,height,T.RGBAFormat);texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearFilter;texture.colorSpace=T.SRGBColorSpace;
  const elevated=!!sim.world?.terrain,centerX=(w.minX+w.maxX)/2,centerZ=(w.minZ+w.maxZ)/2;
  const segX=elevated?Math.min(width,224):1,segY=elevated?Math.min(height,186):1;
  const geometry=new T.PlaneGeometry(w.maxX-w.minX,w.maxZ-w.minZ,segX,segY);
  if(elevated){
   // Plane local Z becomes world Y after the quarter-turn below. Match the same
   // shared ramp/deck field used by terrain and units rather than covering them
   // with a flat fog sheet below the bridge surface.
   const positions=geometry.attributes.position;
   for(let i=0;i<positions.count;i++)positions.setZ(i,terrainSurfaceElevation(sim.world,{x:centerX+positions.getX(i),z:centerZ-positions.getY(i)}));
   positions.needsUpdate=true;geometry.computeBoundingBox();geometry.computeBoundingSphere();
  }
  // Terrain protrusions must not punch holes in unexplored fog. Revealed cells
  // have alpha zero, so this final overlay leaves visible units and their FX intact.
  const material=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,depthTest:!elevated,side:T.DoubleSide,toneMapped:false});
  const fourContinents=sim.world.mapId==='four-continents';
  if(fourContinents)material.forceSinglePass=true;
  const Raster=fourContinents?CoastFogRaster:FogRaster;
  this.fog=new T.Mesh(geometry,material);this.fog.name='WarFog';this.fog.rotation.x=-Math.PI/2;this.fog.position.set(centerX,.85,centerZ);this.fog.renderOrder=elevated?1000:2;this.fog.userData={world:w,width,height,data,elevated,raster:new Raster(w,width,height,data)};this.group.add(this.fog);this.fogElapsed=1;this.updateFog(1);
 }
 updateFog(dt){if(!this.fog)return;this.fogElapsed+=dt;if(this.fogElapsed<.15)return;this.fogElapsed=0;const {world:w,raster}=this.fog.userData;raster.clearContacts();for(const u of this.visibleEntities){
   raster.markPoint(u.x,u.z);
   if(this.fog.userData.elevated&&this.fogCamera&&BY_ID[u.kind]){
    // Project elevated visible bodies onto the fog surface. A high aircraft can
    // cover a neighbouring texel even though its ground contact cell is clear.
    const camera=this.fogCamera.position,bodyY=this.rootHeight(u)+(BY_ID[u.kind].structure?2:.8),dy=bodyY-camera.y;
    if(Math.abs(dy)>.001){let x=u.x,z=u.z;for(let step=0;step<3;step++){const t=(terrainSurfaceElevation(this.sim.world,{x,z})+.85-camera.y)/dy;x=camera.x+(u.x-camera.x)*t;z=camera.z+(u.z-camera.z)*t;}const radius=(BY_ID[u.kind].radius??.65)+.6;for(let cx=Math.floor((x-radius)/4);cx<=Math.floor((x+radius)/4);cx++)for(let cz=Math.floor((z-radius)/4);cz<=Math.floor((z+radius)/4);cz++)raster.markCell(cx,cz);}
   }
  }
  const allVisible=!fogEnabled(this.sim);if(!allVisible&&!this.sim.visibility&&raster.contacts.includes(0))visibilityAt(this.sim,this.localTeam,{x:w.minX+2,z:w.maxZ-2});
  const visible=(raster.large&&packedCoverage(this.sim,this.localTeam)?.packed)||this.sim.visibilityCells?.[this.localTeam];
  if(raster.update(visible,this.sim.explored?.[this.localTeam],allVisible))this.fog.material.map.needsUpdate=true;
 }
 addActor(u){if(this.actors.has(u.id))return this.actors.get(u.id);const d=statsFor(u),model=this.takeModel(u),own=u.team===(this.localTeam??0);
  const pooled=this.strategic?this.uiPool.pop():null;let ring,health;if(pooled){({ring,health}=pooled);this.modelCounters.uiReused++;this.group.add(ring,health);health.userData.fill.material.color.set(own?'#56b986':'#dd8769');}else{this.modelCounters.uiCreated++;
  ring=mesh(this.group,new T.RingGeometry(.86,1,36),new T.MeshBasicMaterial({color:own?'#35c3a0':'#d96547',transparent:true,opacity:.75,side:T.DoubleSide,depthWrite:false}),[u.x,.06,u.z],[-Math.PI/2,0,0]);ring.castShadow=false;ring.receiveShadow=false;
  health=new T.Group();this.group.add(health);box(health,[1.35,.11,.03],new T.MeshBasicMaterial({color:'#263e39'}));const fill=box(health,[1.26,.075,.045],new T.MeshBasicMaterial({color:own?'#56b986':'#dd8769'}),[0,0,.015],.01);health.userData.fill=fill;const shield=box(health,[1.26,.035,.055],new T.MeshBasicMaterial({color:'#67bfe3'}),[0,-.12,.015],.005);health.userData.shield=shield;
  }ring.scale.setScalar(1);ring.material.color.set(own?'#35c3a0':'#d96547');
  if(d.structure)ring.scale.setScalar(d.radius);const actor={kind:u.kind,level:this.modelLevel(u),profileKey:this.profileKey(u),model,ring,health,recoil:0,slotRecoils:{}};this.actors.set(u.id,actor);this.poseActor(actor,u);return actor;
 }
 clearFX(){this.fx.clear();this.strategicFX.clear();this.detailProjectiles=[];this.farProjectiles=[];this.farPatches=[];}
 eventVisible(e){
  if(this.localTeam===null)return true;
  const source=this.byId.get(e.source),target=this.byId.get(e.target);
  if(source?.embarkedIn||target?.embarkedIn)return false;
  if(e.from&&e.to)return this.pointVisible(e.from,false,e.fx==='torpedo')&&this.pointVisible(e.to,false,e.fx==='torpedo')&&(!source||source.team===this.localTeam||isVisibleTo(this.sim,this.localTeam,source));
  if(Number.isFinite(e.x)&&Number.isFinite(e.z))return this.pointVisible(e,false,e.fx==='torpedo');
  return !!((source&&this.entityVisible(source))||(target&&this.entityVisible(target)));
 }
 eventInView(e){
  if(!this.strategic)return true;if(!this.cameraReady)return false;
  if(e.from&&e.to){if(this.onScreen(e.from,3)||this.onScreen(e.to,3))return true;point.set((e.from.x+e.to.x)/2,((e.from.y??1)+(e.to.y??1))/2,(e.from.z+e.to.z)/2);return this.onScreen(point,Math.hypot(e.to.x-e.from.x,e.to.z-e.from.z)/2);}
  const at=Number.isFinite(e.x)?e:this.byId.get(e.source)??this.byId.get(e.target);return !!at&&this.onScreen(at,e.radius??3);
 }
 detailedAt(p){return !this.strategic||this.cameraHeight<=120&&this.onScreen(p,3)&&Math.hypot(p.x-this.focus.x,p.z-this.focus.z)<=55;}
 detailedEvent(e){if(!this.strategic)return true;const at=Number.isFinite(e.x)?e:e.from??e.to??this.byId.get(e.source);return !!at&&this.detailedAt(at);}
 emitStrategic(e,from,to){return this.strategicFX.event({...e,presentationLife:e.until?Math.max(.1,e.until-(this.sim?.time??0)):undefined},from,to);}
 emitFX(e,from,to){
  if(this.strategic&&!this.detailedEvent(e)){this.emitStrategic(e,from,to);return;}
  const previous=this.fx.effects.at(-1),timed=e.until?{...e,until:this.fx.time+Math.max(0,e.until-(this.sim?.time??0))}:e;if(this.fx.event(timed,from,to)===false){if(this.strategic)this.emitStrategic(e,from,to);return;}
  const start=previous?this.fx.effects.indexOf(previous)+1:0;for(let i=start;i<this.fx.effects.length;i++){this.fx.effects[i].underwater=e.fx==='torpedo';this.fx.effects[i].visibilityPoints=e.from&&e.to?[{x:e.from.x,z:e.from.z},{x:e.to.x,z:e.to.z}]:Number.isFinite(e.x)?[{x:e.x,z:e.z}]:[];}
 }
 eventBatch(events){
  const pending=[],indices=new Map();for(const e of events){if(['shot','repair','chain'].includes(e.type)&&e.source!=null){const key=`${e.type}:${e.source}:${e.slot??0}:${e.muzzleSlot??e.shot??0}:${e.fx??''}:${e.type==='chain'?e.target:''}`;if(indices.has(key)){pending[indices.get(key)]=e;continue;}indices.set(key,pending.length);}pending.push(e);}
  const strategicRevision=this.strategicFX.revision;let visible=0;const acceptedEvents=[];for(const e of pending)if(this.event(e)!==false){visible++;acceptedEvents.push(e);}
  if(this.strategic&&this.strategicFX.revision!==strategicRevision)this.strategicFX.update({projectiles:this.farProjectiles,firePatches:this.farPatches},0,(p,underwater)=>this.pointVisible(p,false,underwater)&&this.onScreen(p,3),this.cameraHeight);
  if(this.detailProjectiles.length&&acceptedEvents.some(e=>e.type==='shot'&&this.fx.launchOffsets.has(e.projectile)))this.fx.updateProjectiles(this.detailProjectiles,0);
  this.presentation.detailedEffectDraws=this.fx.effectDraws;this.presentation.strategicEffectDraws=[this.strategicFX.flares,this.strategicFX.rings,this.strategicFX.lines].filter(o=>o.visible).length;
  return{raw:events.length,dispatched:pending.length,visible,merged:events.length-pending.length,acceptedEvents};
 }
 event(e){
  if(!this.eventVisible(e)||!this.eventInView(e))return false;
  const source=this.byId.get(e.source),visualSource=this.sim?.networkView?(this.visualById.get(source?.id)??source):source;if(source&&this.entityVisible(source)&&!this.actors.has(source.id)&&!this.strategic)this.addActor(visualSource);const a=this.actors.get(e.source);if(e.type==='shot'&&a){a.recoil=1;a.slotRecoils[e.slot??0]=1;}
  if(!e.from||!e.to){this.emitFX(e);return true;}
  if(a&&source&&this.detailedEvent(e)&&(e.type==='shot'||e.type==='repair')){this.syncModel(a,source);const dx=e.to.x-e.from.x,dz=e.to.z-e.from.z,heading=Math.hypot(dx,dz)>.00001?Math.atan2(dx,dz):source.heading;this.poseActor(a,visualSource,this.sim?.networkView?visualSource.heading:heading,e.type==='shot'?0:a.recoil);}
  const target=this.actors.get(e.target),targetUnit=this.byId.get(e.target),visualTarget=this.sim?.networkView?this.visualById.get(e.target):null,visualFrom=this.sim?.networkView&&visualSource?visualSource:e.from,visualTo=visualTarget??e.to,from=V(visualFrom.x,e.from.y??((a?.model.root.position.y??0)+.9),visualFrom.z),to=V(visualTo.x,e.to.y??((targetUnit?this.rootHeight(targetUnit):target?.model.root.position.y??0)+.9),visualTo.z);
  if((e.type==='shot'||e.type==='repair')&&a?.model.muzzles?.length){a.model.root.updateMatrixWorld(true);a.model.muzzles[(e.muzzleSlot??e.shot??0)%a.model.muzzles.length].getWorldPosition(from);}this.emitFX(e,from,to);return true;
 }
 selectDetail(visible,selected,camera){
  if(!this.strategic)return new Set(visible.map(u=>u.id));if(!camera)return new Set();
  const height=Math.abs(camera.position.y);if(height>220||height>150&&!selected.size||!this.maxActors){this.modelBudget={draws:0,triangles:0,drawBudget:360,triangleBudget:300000};return new Set();}const near=height>150?0:Math.max(38,Math.min(90,height*1.8)),candidates=[];
  for(const u of visible){if(!this.onScreen(u,statsFor(u).radius+2))continue;const distance=Math.hypot(u.x-this.focus.x,u.z-this.focus.z),picked=selected.has(u.id)&&u.team===(this.localTeam??0);if(height>150&&!picked)continue;if(distance>near&&!picked)continue;if(picked&&height>220)continue;candidates.push({id:u.id,score:(picked?-10000:0)+distance-(this.actors.has(u.id)?10:0)});}
  candidates.sort((a,b)=>a.score-b.score||a.id-b.id);const ids=new Set(),close=height<28,drawBudget=close?600:360,triangleBudget=close?this.renderBudget.closeTriangles:this.renderBudget.triangles,actorBudget=Math.min(this.maxActors,close?this.renderBudget.closeActors:this.renderBudget.actors);let draws=0,triangles=0;
  // Match the actual mobile drawing buffer, including the adaptive scale.
  // A selected unit still has first claim on an articulated model.
  const pixelHeight=this.mobile?Math.min(900,camera.userData.renderHeight||900):900;
  for(const candidate of candidates){if(ids.size>=actorBudget)break;const u=this.byId.get(candidate.id),d=statsFor(u),picked=selected.has(u.id),distance=camera.position.distanceTo(point.set(u.x,d.category==='air'?2.3:1,u.z)),pixels=d.radius*pixelHeight/(Math.tan((camera.fov??50)*Math.PI/360)*Math.max(1,distance));if(!picked&&pixels<20)continue;const cost=this.modelCosts.get(this.profileKey(u))??{draws:1,triangles:(MODEL_TRIANGLES[u.kind]?.[this.modelLevel(u)-1]??45000)+(u.modules?.length??0)*8000};if(ids.size&&(draws+cost.draws+3>drawBudget||triangles+cost.triangles>triangleBudget))continue;ids.add(u.id);draws+=cost.draws+3;triangles+=cost.triangles;}
  this.modelBudget={draws,triangles,drawBudget,triangleBudget};return ids;
 }
 syncResources(sim,force=false){
  const live=new Set();for(const n of sim.nodes??[]){const key=n.id??`${n.x},${n.z}`;live.add(key);let entry=this.crystals.get(key);if(!entry){const root=this.resourceView?crystalAnchor(n,sim.world):makeCrystalDeposit(n,sim.world);root.position.y=terrainElevation(sim.world,n,'ground');this.group.add(root);entry={root,remaining:1};this.crystals.set(key,entry);}const known=this.pointVisible(n,true),observed=this.pointVisible(n);entry.root.visible=known&&this.onScreen(entry.root.position,2);if(observed||this.localTeam===null)entry.remaining=Math.max(0,Math.min(1,(n.amount??1800)/(n.initialAmount??1800)));entry.root.userData.ore.visible=entry.remaining>0;entry.root.userData.ore.scale.setScalar(Math.max(.08,Math.cbrt(entry.remaining)));}
  for(const [id,entry]of this.crystals)if(!live.has(id)){removeObject(entry.root);this.crystals.delete(id);}
  for(const pad of this.oilPads)pad.visible=this.pointVisible(pad.position,true)&&this.onScreen(pad.position,2);
  this.resourceView?.update(this.oilPads,this.crystals,sim.world,this.renderBudget.resourceHeight,this.cameraHeight);
  this.frontier?.userData.updateIslets?.(this.cameraHeight,
   (p,center)=>this.pointVisible(p,true)&&this.onScreen(center,12),p=>this.crystals.get(p.id)?.remaining>0);
  const wrecks=(sim.wrecks??[]).filter(w=>!w.salvage&&w.amount>0&&this.pointVisible(w)&&this.onScreen(w,2)).sort((a,b)=>Math.hypot(a.x-this.focus.x,a.z-this.focus.z)-Math.hypot(b.x-this.focus.x,b.z-this.focus.z)).slice(0,256);
  if(wrecks.length&&!this.wreckMesh){this.wreckMesh=new T.InstancedMesh(new T.DodecahedronGeometry(.63,0),new T.MeshStandardMaterial({color:'#6c6659',roughness:.95}),256);this.wreckMesh.name='RecoverableWreckage';this.wreckMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.wreckMesh.frustumCulled=false;this.group.add(this.wreckMesh);}
  if(this.wreckMesh){this.wreckMesh.count=wrecks.length;for(let i=0;i<wrecks.length;i++){const w=wrecks[i];point.set(w.x,terrainElevation(sim.world,w,BY_ID[w.kind]?.mobility??'ground')+.19,w.z);rotation.setFromAxisAngle(T.Object3D.DEFAULT_UP,i*2.39);scale.set(1,.4,.75);transform.compose(point,rotation,scale);this.wreckMesh.setMatrixAt(i,transform);}this.wreckMesh.instanceMatrix.needsUpdate=true;}
 }
 syncShields(visible,sim){
  const live=new Set(),candidates=visible.filter(u=>{const d=statsFor(u);return !(u.shieldDisabledUntil>sim.time)&&!(u.empUntil>sim.time)&&((d.shieldAura&&(u.shieldPool??d.shieldPool)>0)||(u.emergencyUntil>sim.time&&u.emergencyPool>0))&&this.onScreen(u,d.shieldAura??9);}).sort((a,b)=>Math.hypot(a.x-this.focus.x,a.z-this.focus.z)-Math.hypot(b.x-this.focus.x,b.z-this.focus.z)).slice(0,24);
  for(const u of candidates){const d=statsFor(u),emergency=u.emergencyUntil>sim.time,radius=emergency?u.emergencyRadius??9:d.shieldAura,pool=emergency?u.emergencyPool:u.shieldPool??d.shieldPool,capacity=emergency?d.emergencyShield??900:d.shieldPool,ratio=Math.max(0,Math.min(1,pool/capacity));live.add(u.id);let g=this.shields.get(u.id);
   if(!g){g=new T.Group();g.name='FiniteShieldField';const dome=new T.Mesh(new T.SphereGeometry(1,20,10,0,Math.PI*2,0,Math.PI/2),new T.MeshBasicMaterial({color:'#76ccea',transparent:true,opacity:.055,depthWrite:false,side:T.DoubleSide}));const rim=new T.Mesh(new T.RingGeometry(.985,1,48),new T.MeshBasicMaterial({color:'#81d5ea',transparent:true,opacity:.42,depthWrite:false,side:T.DoubleSide}));rim.rotation.x=-Math.PI/2;rim.position.y=.05;g.add(dome,rim);this.group.add(g);this.shields.set(u.id,g);}
   g.position.set(u.x,terrainElevation(sim.world,u,d.mobility??'ground')+.06,u.z);g.scale.set(radius,radius*.28,radius);g.children[0].material.opacity=.015+ratio*.05;g.children[1].material.opacity=.12+ratio*.32;g.userData.poolRatio=ratio;
  }
  for(const [id,g]of this.shields)if(!live.has(id)){removeObject(g);this.shields.delete(id);}
 }
 update(sim,dt,selected=new Set(),camera,diagnostics=null){
  this.frontier?.userData.bindGround?.(sim.world);
  this.frontier?.userData.updateCrossings?.(sim.crossings);
  this.seaSurface=camera && this.frontier?.userData?.updateCamera?.(camera,this.actors,this.mobile||this.getQuality()==='performance',this.wakes?.tracks);
  this.receiveSnapshot(sim);this.time+=dt;if(this.stableSnapshotTime===sim.time)this.stableSnapshotElapsed+=dt;else{this.stableSnapshotTime=sim.time;this.stableSnapshotElapsed=0;}if(camera){this.cameraHeight=Math.abs(camera.position.y);this.fogCamera=camera;}if(this.strategic)this.fx.setBudget(this.cameraHeight>150?{effects:0,draws:0,events:0}:{effects:32,draws:160,events:12});if(camera){camera.updateMatrixWorld();viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);this.frustum.setFromProjectionMatrix(viewMatrix);camera.getWorldDirection(direction);const lift=sim.world?.mapId==='four-continents'?(camera.userData.continentFocusY??0):0;const distance=Math.abs(direction.y)>.001?(lift-camera.position.y)/direction.y:0;this.focus.copy(camera.position).addScaledVector(direction,Math.max(0,distance));this.cameraReady=true;}
  const authoritativeVisible=sim.units.filter(u=>this.entityVisible(u)),authoritativeProjectiles=(sim.projectiles??[]).filter(p=>!p.dead&&this.pointVisible(p,false,p.fx==='torpedo')),visual=this.networkPresentation.update(sim,authoritativeVisible,authoritativeProjectiles,dt),visible=visual.units;if(sim.networkView)this.visualById=this.networkPresentation.unitViews;else{if(this.visualById===this.networkPresentation.unitViews)this.visualById=new Map();this.visualById.clear();for(const u of visible)this.visualById.set(u.id,u);}this.visibleEntities=visible;
  this.crowded=visible.length>=(this.crowded?16:24);this.renderBudget=battleRenderBudget({mobile:this.mobile,quality:this.getQuality(),crowded:this.crowded});const budget=this.renderBudget;if(this.strategic&&this.cameraHeight<=150)this.fx.setBudget({effects:budget.effects,draws:budget.effectDraws,events:budget.effectEvents});this.detailIds=this.selectDetail(visible,selected,camera);
  diagnostics?.markPhase('visibilityMs');this.locomotion.update(visible);
  this.wakes?.update(visible,dt,{world:sim.world,height:camera?this.cameraHeight:0,surface:this.seaSurface,
   onScreen:(u,r)=>this.onScreen(u,r),inSight:this.localTeam!==null&&fogEnabled(sim)?p=>this.pointVisible(p):null});
  this.frontlineView.update(sim,this.localTeam,p=>this.pointVisible(p,true)&&this.onScreen(p,Math.max(9,this.cameraHeight*.008)),camera?this.cameraHeight:0);
  this.straitView?.update(sim,{height:camera?this.cameraHeight:0,team:this.localTeam,surface:this.seaSurface,
   onScreen:(p,r)=>this.onScreen(p,r),visible:(p,known)=>this.pointVisible(p,known)});
  for(const [id,a]of this.actors)if(!this.detailIds.has(id)){this.removeActor(a);this.actors.delete(id);}
  for(const u of visible){if(!this.detailIds.has(u.id))continue;const a=this.actors.get(u.id)??this.addActor(u),d=statsFor(u);this.syncModel(a,u);a.model.root.visible=true;a.ring.visible=u.team===(this.localTeam??0)&&selected.has(u.id);a.health.visible=!this.strategic||selected.has(u.id)||u.hp<d.hp||u.buildRemaining>0;a.recoil=Math.max(0,a.recoil-dt*5);for(const i of Object.keys(a.slotRecoils))a.slotRecoils[i]=Math.max(0,a.slotRecoils[i]-dt*5);this.poseActor(a,u);
   const surfaceY=terrainElevation(this.sim?.world,u,d.mobility??'ground');a.ring.position.set(u.x,surfaceY+.19,u.z);a.ring.material.color.set(u.charging?'#edbf64':u.shieldDisabledUntil>sim.time?'#b29cfa':u.team===(this.localTeam??0)?'#35c3a0':'#d96547');a.health.position.set(u.x,surfaceY+(d.structure?4:domain(u.kind)==='air'?(sim.world?.terrain?6.2:3.25):2.2),u.z);if(camera)a.health.quaternion.copy(camera.quaternion);const ratio=T.MathUtils.clamp(u.hp/d.hp,0,1);a.health.userData.fill.scale.x=ratio;a.health.userData.fill.position.x=-.63*(1-ratio);const shieldRatio=T.MathUtils.clamp(u.buildRemaining>0?1-u.buildRemaining/d.buildTime:u.upgrade?1-u.upgrade.remaining/u.upgrade.total:d.shield?(u.shield??0)/d.shield:d.shieldPool?(u.shieldPool??d.shieldPool)/d.shieldPool:0,0,1);a.health.userData.shield.visible=shieldRatio>0;a.health.userData.shield.scale.x=shieldRatio;a.health.userData.shield.position.x=-.63*(1-shieldRatio);a.health.userData.shield.material.color.set(u.shieldDisabledUntil>sim.time?'#8d83a6':u.upgrade?'#e7bd75':'#67bfe3');
  }
  diagnostics?.markPhase('modelMs');const far=this.strategic?visible.filter(u=>!this.detailIds.has(u.id)):[];
  const chart=this.straitSymbols?.update(far,sim.world,this.localTeam,camera?this.cameraHeight:0,selected,(u,r)=>this.onScreen(u,r));
  this.lod.update(chart?[]:far,this.localTeam??0,{cameraHeight:this.cameraHeight,focus:this.focus,world:sim.world,map:sim.map,motion:this.locomotion,onScreen:(u,r)=>this.onScreen(u,r),actorBudget:budget.tacticalActors,triangleBudget:budget.tacticalTriangles,tacticalHeight:budget.tacticalHeight,tacticalShadows:budget.tacticalShadows});diagnostics?.markPhase('lodMs');this.updateFog(dt);diagnostics?.markPhase('fogMs');this.syncResources(sim);this.syncShields(visible,sim);diagnostics?.markPhase('resourcesMs');
  const projectiles=visual.projectiles.filter(p=>this.onScreen(p,3)),firePatches=(sim.firePatches??[]).filter(p=>this.pointVisible(p)&&this.onScreen(p,p.radius??2)).map(p=>{const height=terrainElevation(sim.world,p,'ground');return height?{...p,y:height+.055}:p;});
  let detailedProjectiles=projectiles,detailedPatches=firePatches;this.farProjectiles=[];this.farPatches=[];
  if(this.strategic){const rank=(a,b)=>(this.actors.has(a.source?.id)?-1000:Math.hypot(a.x-this.focus.x,a.z-this.focus.z))-(this.actors.has(b.source?.id)?-1000:Math.hypot(b.x-this.focus.x,b.z-this.focus.z));detailedProjectiles=projectiles.filter(p=>this.detailedAt(p)).sort(rank).slice(0,budget.projectiles);detailedPatches=firePatches.filter(p=>this.detailedAt(p)).sort(rank).slice(0,8);const detailIds=new Set(detailedProjectiles.map(p=>p.id)),patchIds=new Set(detailedPatches.map(p=>p.id));this.farProjectiles=projectiles.filter(p=>!detailIds.has(p.id)).slice(0,256);this.farPatches=firePatches.filter(p=>!patchIds.has(p.id)).slice(0,96);}
  this.detailProjectiles=detailedProjectiles;this.fx.update({projectiles:detailedProjectiles,firePatches:detailedPatches},dt);this.strategicFX.update({projectiles:this.farProjectiles,firePatches:this.farPatches},dt,(p,underwater)=>this.pointVisible(p,false,underwater)&&this.onScreen(p,3),this.cameraHeight);
  // Fade effects only while their current location is still revealed.
  if(this.localTeam!==null)for(const effect of this.fx.effects)effect.root.visible=(effect.visibilityPoints??[]).every(p=>this.pointVisible(p,false,effect.underwater));
  diagnostics?.markPhase('effectsMs');if(this.strategic&&this.stableSnapshotElapsed>=.15)this.warmNextModel();
  diagnostics?.markPhase('prewarmMs');this.presentation={fullActors:this.actors.size,strategicCount:far.length,visibleCount:visible.length,projectileCount:projectiles.length,detailedProjectiles:detailedProjectiles.length,strategicProjectiles:this.farProjectiles.length,detailedEffectDraws:this.fx.effectDraws,strategicEffectDraws:[this.strategicFX.flares,this.strategicFX.rings,this.strategicFX.lines].filter(o=>o.visible).length,modelBudget:this.modelBudget,modelCounters:{...this.modelCounters,templates:this.modelCache?.createdTemplates??0,instances:this.modelCache?.createdInstances??0},tacticalActors:this.lod.detailKeys.size,tacticalTriangles:this.lod.tacticalTriangles,lodUploads:{...this.lod.uploads},resourceBatches:this.resourceView?.batches.size??0,wreckCount:this.wreckMesh?.count??0};
 }
 dispose(){this.straitSymbols?.dispose();this.straitView?.dispose();this.wakes?.dispose();this.locomotion.clear();this.frontlineView.dispose();this.resourceView?.dispose();this.wreckMesh?.dispose();for(const ui of this.uiPool){removeObject(ui.ring);removeObject(ui.health);}this.uiPool.length=0;this.networkPresentation.reset();this.visualById.clear();const strategic=this.strategic;this.strategic=false;for(const a of this.actors.values())this.removeActor(a);this.strategic=strategic;this.actors.clear();for(const models of this.pool.values())for(const model of models)model.dispose();this.pool.clear();this.modelCache?.dispose();this.fx.clear();this.strategicFX.dispose();this.lod.clear();if(this.fog)this.fog.material.map.dispose();removeObject(this.group);}
}
