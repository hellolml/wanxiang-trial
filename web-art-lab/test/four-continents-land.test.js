import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {BRIDGES,OFFSHORE_PLATFORMS,PLATEAUS,createFourContinentsWorld,sampleFourContinents} from '../src/rts/four-continents.js';
import {apronGeometry,campGroundClearance} from '../src/rts/four-continents-camp.js';
import {bindVisibleGround,gradeAt,gradingSites,pickContinentGround,tileSampler,visibleGround} from '../src/rts/four-continents-surface.js';
import {sceneryClearance} from '../src/rts/four-continents-clearance.js';
import {localTrails,onTrail,trailAt} from '../src/rts/four-continents-trails.js';
import {buildIsletResources} from '../src/rts/four-continents-islets.js';
import {buildCanopies} from '../src/rts/four-continents-canopy.js';
import {seatRock} from '../src/rts/four-continents-rocks.js';
import {clampRTSCamera,frameRTSOverview,groundFootprint} from '../src/rts/camera-framing.js';
import {TERRAIN} from '../src/rts/maps.js';
import {terrainElevation} from '../src/rts/terrain-elevation.js';
import {unitSurfaceHeight} from '../src/rts/unit-surface.js';
import {cachedGroundPose} from '../src/units/ground-pose.js';

const close=(a,b,eps=.0001)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
const asset=async file=>{
 const data=await readFile(new URL('../public/maps/four-continents/'+file,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
 return scene;
};

test('height follows the actual two triangles and switches tiles on the common edge',()=>{
 const world={minX:0,maxX:4,minZ:0,maxZ:3};
 const tile=ys=>new T.Float32BufferAttribute(ys.flatMap(y=>[0,y,0]),3);
 const height=tileSampler(world,new Map([[0,tile([0,3,4,18])],[1,tile([3,6,18,9])]]),2,1,1,1,()=>-12);
 close(height(.5,.75),1.75);
 close(height(1.5,2.25),10.75);
 close(height(2,1.5),10.5);
 close(height(2-.000001,1.5),height(2+.000001,1.5));
 assert.equal(height(-.1,2),-12);
});

test('stationary tracks follow an asynchronous render surface without changing build elevations',()=>{
 const world=createFourContinentsWorld(),u={...world.spawnLocations[0],heading:1.1};
 const shape={left:-.64,right:.64,back:-1,front:1,minY:-.1};
 const original=terrainElevation(world,u),pose=cachedGroundPose(world,u,shape,1);
 const release=bindVisibleGround(world,()=>1.75);
 cachedGroundPose(world,u,shape,1,'frontier',pose);
 close(pose.y,1.847);
 const next=bindVisibleGround(world,()=>1.26);
 release();
 cachedGroundPose(world,u,shape,1,'frontier',pose);
 close(pose.y,1.357);
 assert.equal(terrainElevation(world,u),original);
 assert.equal(visibleGround({...world}),undefined);
 next();
 close(unitSurfaceHeight(world,u),original);
});

test('hardstands and all three roads use the same lattice at both render distances and every deployment',()=>{
 for(const [count,mode] of [[2,'encounter'],[3,'encounter'],[4,'encounter'],[4],[8],[16]]){
  const world=createFourContinentsWorld(count,mode);
  const sites=gradingSites(world);
  for(const site of world.spawnLocations){
   for(const stride of [1,4]){
    const dx=stride*4096/1536,dz=stride*3416/1280;
    const ground=Object.assign((x,z)=>2.2+.12*Math.sin(x*.34+z*.2),{dx,dz});
    const pad=apronGeometry(world,site,ground);
    const {position:v,uv}=pad.attributes;
    for(let i=0;i<v.count;i++){
     const x=v.getX(i),z=v.getZ(i);
     close((x-world.minX)/dx,Math.round((x-world.minX)/dx));
     close((z-world.minZ)/dz,Math.round((z-world.minZ)/dz));
     close(v.getY(i),ground(x,z)+.012);
     close(uv.getX(i)*64-32,x-site.x);
     close(43-uv.getY(i)*54,z-site.z);
    }
    pad.dispose();
   }
   close(gradeAt(sites,site.x,site.z,2.13),2.2);
  }
  for(const p of [...world.oil,...world.nodes].filter(p=>p.tier==='expansion')){
   const y=terrainElevation(world,p);
   for(const x of [-3,0,3])for(const z of [-3,0,3]){
    const h=sampleFourContinents(p.x+x,p.z+z).naturalHeight;
    close(gradeAt(sites,p.x+x,p.z+z,h),y);
   }
   close(gradeAt(sites,p.x,p.z,-1),-1);
  }
 }
 for(const [x,z] of [[-7,0],[-24,24],[24,24],[0,36]])assert.ok(campGroundClearance(x,z));
 assert.ok(!campGroundClearance(0,41) && campGroundClearance(0,41,1));
 assert.equal(campGroundClearance(19,0),false);
});

test('all six plateau close views retain pitch and centre, with the overview still at sea level',()=>{
 const world=createFourContinentsWorld();
 const camera=new T.PerspectiveCamera(34,16/9,1,9000);
 const target=new T.Vector3(),controls={target,update(){camera.lookAt(target);camera.updateMatrixWorld();}};
 bindVisibleGround(world,()=>22);
 for(const {cx,cz} of PLATEAUS){
  target.set(cx,0,cz);
  camera.position.set(cx,19*Math.sin(56*Math.PI/180),cz+19*Math.cos(56*Math.PI/180));
  controls.update();
  clampRTSCamera(camera,controls,world);
  close(target.y,22);
  close(camera.position.distanceTo(target),19);
  assert.ok(camera.position.y>37.7);
  const first=groundFootprint(camera);
  assert.ok(first.some(p=>p.z>cz)&&first.some(p=>p.z<cz));
  assert.equal(clampRTSCamera(camera,controls,world),false);
 }
 frameRTSOverview(camera,controls,world);
 close(target.y,0);
});

test('camera clears an overhanging ridge, while movement and picking remain on the ground',()=>{
 const world=createFourContinentsWorld(),rocks=new T.Group();
 const rock=new T.InstancedMesh(new T.BoxGeometry(24,30,24),new T.MeshBasicMaterial(),1);
 rock.name='CliffCrown';
 const {x,z}=world.spawnLocations[0];
 rock.setMatrixAt(0,new T.Matrix4().makeTranslation(x,15,z+10));
 rocks.add(rock);
 const height=Object.assign(()=>2.2,{clearance:sceneryClearance(world,rocks)});
 bindVisibleGround(world,height);
 const camera=new T.PerspectiveCamera(34,1,1,6500),target=new T.Vector3(x,0,z);
 camera.position.set(x,16,z+11);
 camera.lookAt(target);
 clampRTSCamera(camera,{target,update(){}},world);
 assert.ok(camera.position.y>33);
 close(unitSurfaceHeight(world,{x,z}),2.2);
 const ray=new T.Ray(new T.Vector3(x,50,z+24),new T.Vector3(0,-2,-1).normalize());
 const hit=pickContinentGround(world,ray,new T.Vector3());
 close(hit.y,2.2,.001);
 close(hit.z,z+.1,.001);
});

test('ray picking sees all offshore decks, bridge ramps and an opened gap',()=>{
 const world=createFourContinentsWorld();
 world.terrain=world.terrain.slice();
 bindVisibleGround(world,()=>-8);
 const down=new T.Vector3(0,-1,0);
 const hit=p=>pickContinentGround(world,new T.Ray(new T.Vector3(p.x,40,p.z),down),new T.Vector3()).y;
 for(const p of OFFSHORE_PLATFORMS){
  close(hit(p),2.2,.001);
  close(unitSurfaceHeight(world,p),2.2);
 }
 for(const b of BRIDGES.filter(b=>b.full)){
  const p={x:(b.x1+b.x2)/2,z:(b.z1+b.z2)/2};
  close(hit(p),12,.001);
  close(hit({x:b.x1,z:b.z1}),terrainElevation(world,{x:b.x1,z:b.z1}),.001);
  const cell=Math.floor((p.x-world.minX)/world.cellSize)+world.cols*Math.floor((p.z-world.minZ)/world.cellSize);
  world.terrain[cell]=TERRAIN.WATER;
  close(hit(p),0,.001);
 }
});

test('ramp shoulders reserve the tyre tracks, including the prolongation into the plains',()=>{
 const lane=new Int16Array(3);
 for(const plateau of PLATEAUS)for(const r of plateau.ramps){
  const x=(r.x1+r.x2)/2,z=(r.z1+r.z2)/2;
  trailAt(localTrails(x,z,x,z),x,z,12,lane,0);
  assert.deepEqual([...lane],[32767,0,32767]);
  const len=Math.hypot(r.x1-r.x2,r.z1-r.z2);
  assert.ok(onTrail(r.x1+(r.x1-r.x2)*20/len,r.z1+(r.z1-r.z2)*20/len,2.2,1));
 }
 assert.ok(!onTrail(0,0,-1));
});

test('28 mainland work sites retain independent exploration and ore memory with no extra icons',async()=>{
 const world=createFourContinentsWorld();
 const industry=await asset('industry.glb');
 const kit=Object.fromEntries(['OreBase','WellBase'].map(k=>[k,industry.getObjectByName(k)]));
 const {group,update}=buildIsletResources(world,kit,null,(x,z)=>terrainElevation(world,{x,z}));
 const get=k=>group.getObjectByName(k);
 const sites=[...world.oil,...world.nodes].filter(s=>s.tier==='expansion');
 assert.equal(sites.length,28);
 const ore=sites.at(-1);
 const unseen=()=>assert.fail('asked for hidden ore');
 update(145,()=>false,unseen);
 assert.equal(get('ExpansionGravel').count,0);
 update(145,p=>p===ore,p=>{assert.equal(p,ore);return true;});
 assert.equal(get('ExpansionSeams').count,1);
 assert.equal(get('IsletResourceMarkers').count,0);
 update(146,p=>p===ore,()=>false);
 assert.equal(get('ExpansionSeams').count,0);
 assert.equal(get('ExpansionOreBase').count,1);
 const gravel=get('ExpansionGravel'),version=gravel.instanceMatrix.version;
 update(147,p=>p===ore,()=>true);
 assert.equal(gravel.instanceMatrix.version,version);
 update(145,()=>true,()=>true);
 assert.equal(get('IsletResourceMarkers').count,12);
 assert.equal(get('ExpansionWellBase').count,16);
 assert.equal(get('ExpansionOreBase').count,12);
 assert.equal(gravel.count,28);
 const matrix=new T.Matrix4();
 sites.forEach((p,i)=>{
  gravel.getMatrixAt(i,matrix);
  close(matrix.elements[13],terrainElevation(world,p)+.04);
  assert.equal(gravel.geometry.attributes.ore.getX(i),Number(world.nodes.includes(p)));
 });
 update(750);
 assert.equal(get('ExpansionGravel').count,0);
});

test('Blender crags carry usable footing loops and the lowest contact follows each terrain facet',async()=>{
 const models=await asset('rocks.glb');
 for(const name of ['CliffSpur','CliffCrown','CliffBench','CliffFin','CliffShoulder','CliffPinnacle']){
  const mesh=models.getObjectByName(name),feet=mesh.userData.feet;
  assert.ok(mesh.geometry.attributes.color && mesh.geometry.index.count/3<=520);
  const matrix=new T.Matrix4().makeScale(25,11,18).setPosition(0,8,0);
  const height=(x,z)=>6+.22*x-.36*z;
  seatRock(matrix,feet,height,true);
  const v=new T.Vector3();
  let feetCount=0;
  for(let i=0;i<feet.length;){
   const count=feet[i++];
   assert.ok(count>=3);
   let min=Infinity,max=-Infinity;
   for(let j=0;j<count;j++,i+=3){
    v.fromArray(feet,i).applyMatrix4(matrix);
    const d=v.y-height(v.x,v.z);
    min=Math.min(min,d);max=Math.max(max,d);
   }
   assert.ok(min<0 && max<1.251);
   feetCount++;
  }
  assert.ok(feetCount>=4);
 }
});

test('all eleven skyline meshes retain the six bounds of the near cliffs at under a third of their cost',async()=>{
 const models=await asset('rocks.glb');
 const cliffs=models.children.filter(p=>p.name.startsWith('Cliff')&&!p.name.endsWith('_Far'));
 assert.equal(cliffs.length,11);
 for(const near of cliffs){
  const far=models.getObjectByName(near.name+'_Far');
  assert.ok(far?.isMesh && far.geometry.attributes.color);
  assert.ok(far.geometry.index.count*3<near.geometry.index.count);
  for(const mesh of [near,far])mesh.geometry.computeBoundingBox();
  for(const end of ['min','max'])close(near.geometry.boundingBox[end].distanceTo(far.geometry.boundingBox[end]),0);
 }
});

test('all four Blender tree species change detail without losing a trunk or moving the crown pivot',async()=>{
 const models=await asset('forest.glb');
 const species=['Pine_5','Pine_1','Pine_4','CommonTree_3'];
 const trees=species.map(kind=>{
  function part(key){
   const mesh=models.getObjectByName(kind+'_'+key);
   return {geometry:mesh.geometry,material:mesh.material,isLeaf:!key.endsWith('Bark')};
  }
  const near=[part('Near_Bark'),part('Near_Leaves')],mid=[part('Mid_Bark'),part('Mid_Leaves')],far=[part('Far')];
  const faces=parts=>parts.reduce((n,p)=>n+p.geometry.index.count/3,0);
  assert.ok(faces(mid)<faces(near)*.4 && faces(far)<=70);
  for(const {geometry} of [near[1],mid[1],far[0]]){
   geometry.computeBoundingBox();
   close(geometry.boundingBox.max.y,1,.01);
  }
  return {kind,near,mid,far};
 });
 const sites=species.map((kind,i)=>({variant:i,x:i*12,z:4,y:2.2,tint:new T.Color(),width:.94,scale:1,yaw:1,roll:0,pitch:0}));
 const {group,middle,canopy,updateTrees}=buildCanopies(trees,sites,new T.Group());
 for(const h of [65,166,192,229,301,550,493,489,210,52]){
  updateTrees(h);
  const x=[];
  for(const layer of [group,middle,canopy])layer.traverseVisible(mesh=>{
   if(mesh.isInstancedMesh&&mesh.name.endsWith('_Crown'))x.push(mesh.instanceMatrix.array[12]);
  });
  assert.deepEqual(x.sort((a,b)=>a-b),[0,12,24,36]);
 }
});
