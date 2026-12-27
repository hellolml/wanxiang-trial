import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createAdaptiveResolution} from '../src/rts/adaptive-resolution.js';
import {battleModelQuality,battleRenderBudget} from '../src/rts/battle-render-budget.js';
import {createEdgePass,createMobileOutput,selectBattleOutput,resizeEdgePass} from '../src/rts/render-quality.js';
import {ResourceView} from '../src/rts/resource-view.js';
import {oilAnchor,crystalAnchor,makeOilPad,makeCrystalDeposit} from '../src/rts/resource-models.js';
import {BattleView} from '../src/units/battle-view.js';
import {ENTITIES,statsFor} from '../src/rts/definitions.js';
import {StrategicView} from '../src/rts/strategic-view.js';
import {scenerySectors,sceneryBudget,terrainNormals} from '../src/rts/four-continents-sectors.js';
import {periodicHash} from '../src/rts/four-continents-noise.js';
import {createFourContinentsWorld} from '../src/rts/four-continents.js';
import {createFourContinentsFrontier} from '../src/rts/four-continents-scene.js';
import {finishScenery,loadScenery} from '../src/rts/four-continents-build.js';
import {buildCanopies,fitFoliageTexture} from '../src/rts/four-continents-canopy.js';
import {disposeModel} from '../src/units/models.js';

test('phones below 4 fps can escape sustained overload without reacting to a single stalled frame',()=>{
 const r=createAdaptiveResolution();
 let t=0;
 const frame=(elapsedMs,enabled=true)=>r.sample(t+=elapsedMs,{enabled,elapsedMs,costMs:8});
 for(let i=0;i<7;i++){
  frame(600);
  for(let j=0;j<64;j++)frame(33);
 }
 assert.equal(r.scale,1);
 for(let i=0;i<40;i++)frame(400,false);
 assert.equal(r.scale,1);
 for(let i=0;i<24;i++)frame(400);
 assert.equal(r.scale,.6);
 for(let i=0;i<500;i++)frame(33);
 assert.equal(r.scale,.6);
 for(let i=0;i<240;i++)frame(33);
 assert.equal(r.scale,.65);
 assert.equal(battleModelQuality('high',.65),'performance');
 assert.equal(battleModelQuality('high',.85),'balanced');
 assert.equal(battleModelQuality('performance',1),'performance');
 r.reset();
 assert.equal(battleModelQuality('high',r.scale),'high');
});

test('mobile edge filter tracks the actual render size and restores stock passes outside battle',()=>{
 const edge=createEdgePass(),combined=createMobileOutput(edge),output={enabled:true};
 assert.ok(combined);
 for(const [mode,quality,samples,expected] of [
  ['rts','balanced',0,[false,false,true]],['rts','performance',0,[false,false,true]],
  ['rts','high',2,[true,false,false]],['rts','high',0,[true,true,false]],
  ['gallery','balanced',0,[true,true,false]],['arsenal','high',4,[true,false,false]],
 ]){
  selectBattleOutput(output,edge,combined,mode,quality,samples);
  assert.deepEqual([output.enabled,edge.enabled,combined.enabled],expected);
 }
 for(const [w,h] of [[844,390],[1611,744],[740,343]]){
  resizeEdgePass({getDrawingBufferSize:v=>v.set(w,h)},edge);
  assert.deepEqual(combined.uniforms.pixelStep.value.toArray(),[1/w,1/h]);
 }
 combined.dispose();edge.dispose();
});

test('periodic lookup exactly reproduces the original terrain and wave noise across wrap boundaries',()=>{
 for(const [offset,multiplier] of [[19.3,43758.5453123],[4.2,43758.5453]]){
  const cached=periodicHash(offset,multiplier);
  for(const p of [4,7,8,13,14,17,18,32,35,42,61,68,115]){
   for(let x=-1;x<=p;x++)for(let y=-1;y<=p;y++){
    const v=Math.sin(((x+p)%p)*127.1+((y+p)%p)*311.7+p*offset)*multiplier;
    assert.equal(cached(x,y,p),v-Math.floor(v));
   }
  }
 }
});

test('mobile terrain uses the same six-face normal fan with signed 16-bit components',()=>{
 const n=96,m=80,g=new T.PlaneGeometry(256,213.5,n,m).rotateX(-Math.PI/2);
 const pos=g.attributes.position;
 for(let i=0;i<pos.count;i++)pos.setY(i,9*Math.sin(i*.03)+4*Math.cos(i*.31));
 g.computeVertexNormals();
 const original=g.attributes.normal;
 terrainNormals(g,256/n,213.5/m);
 assert.equal(g.attributes.normal.normalized,true);
 assert.equal(g.attributes.normal.array.byteLength,original.array.byteLength/2);
 const a=new T.Vector3(),b=new T.Vector3();
 for(let j=1;j<m;j++)for(let i=1;i<n;i++){
  const at=j*(n+1)+i;
  a.fromBufferAttribute(original,at);b.fromBufferAttribute(g.attributes.normal,at);
  assert.ok(a.distanceTo(b)<.00004,'normal at '+at);
 }
 g.dispose();
});

function gridRow(z,group){
 const source=[];
 for(let i=0;i<2;i++){
  const g=new T.PlaneGeometry(24,20,24,20).rotateX(-Math.PI/2);
  const mesh=new T.Mesh(g,new T.MeshBasicMaterial());
  mesh.position.set(24*i,0,z);mesh.updateMatrix();group.add(mesh);
  source.push(g);
 }
 return source;
}
function cameraAt(x,h,z){
 const camera=new T.PerspectiveCamera(34,2,1,8000);
 camera.position.set(x,h,z+.6745*h);camera.lookAt(x,0,z);
 camera.updateMatrixWorld();return camera;
}

test('phone strips share connectivity, retain every oriented triangle and reveal both sides of a seam',()=>{
 const detail=new T.Group(),terrainChunks=new T.Group();
 const source=gridRow(0,detail);gridRow(20,detail);gridRow(0,terrainChunks);
 const update=scenerySectors({detail,terrainChunks,mobile:true});
 assert.equal(detail.children.length,2);
 const [{geometry:g},other]=detail.children;
 assert.equal(g.index,other.geometry.index);
 assert.equal(g.attributes.position.array.buffer,source[0].attributes.position.array.buffer);
 const triangles=(a,base=0)=>{
  const list=[];
  for(let i=0;i<a.length;i+=3)list.push([a[i]+base,a[i+1]+base,a[i+2]+base].join(','));
  return list;
 };
 const expected=source.flatMap((s,i)=>triangles(s.index.array,i*s.attributes.position.count));
 assert.deepEqual(triangles(g.index.array).sort(),expected.sort());
 update(cameraAt(12,4,0));
 for(const group of [detail,terrainChunks]){
  const strip=group.children[0],{start,count}=strip.geometry.drawRange;
  assert.ok(strip.visible&&count>0&&count<strip.geometry.index.count);
  const indices=strip.geometry.index.array.subarray(start,start+count);
  assert.ok(Math.min(...indices)<source[0].attributes.position.count);
  assert.ok(Math.max(...indices)>=source[0].attributes.position.count);
 }
 update(cameraAt(420,7,0));
 assert.ok(detail.children.every(m=>!m.visible));
 update(cameraAt(12,150,0));assert.equal(g.drawRange.count,g.index.count);
 disposeModel(detail);disposeModel(terrainChunks);
});

test('plant culling keeps nearby tufts, skips off-screen ones and updates after a hidden pan',()=>{
 const foliage=new T.Group(),mesh=new T.InstancedMesh(new T.BoxGeometry(.4,.8,.4),new T.MeshBasicMaterial(),4);
 const sites=[0,28,95,145];
 sites.forEach((x,i)=>mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,0)));
 foliage.add(mesh);
 const update=scenerySectors({foliage,mobile:true});
 const camera=cameraAt(0,6,0);
 update(camera);
 assert.equal(mesh.count,1);
 const revision=mesh.instanceMatrix.version;
 update(camera);assert.equal(mesh.instanceMatrix.version,revision);
 foliage.visible=false;update(cameraAt(145,6,0));
 foliage.visible=true;update(cameraAt(145,6,0));
 assert.equal(mesh.count,1);assert.equal(mesh.instanceMatrix.array[12],145);
 update(cameraAt(28,6,0));assert.equal(mesh.count,1);assert.equal(mesh.instanceMatrix.array[12],28);
 update(cameraAt(70,260,0));assert.equal(mesh.count,4);
 mesh.dispose();disposeModel(foliage);
});


test('far mobile crowns share the same placements, restore their originals and release the hidden geometry',()=>{
 const far=new T.ConeGeometry(.34,1,24).translate(0,.5,0);
 const leaf={geometry:far,material:new T.MeshStandardMaterial(),isLeaf:true};
 const site={variant:0,x:14,y:2,z:4,scale:1,width:1,yaw:.5,roll:0,pitch:0,tint:new T.Color('#91ac7b')};
 const trees=[{kind:'pine',near:[],mid:[],far:[leaf]}];
 const {canopy,updateTrees}=buildCanopies(trees,[site],new T.Group());
 const mesh=canopy.children[0].children[0];
 const matrix=mesh.instanceMatrix.array.slice();
 updateTrees(1600);
 assert.equal(mesh.geometry,far,'desktop has no fourth level');
 const budget=sceneryBudget('balanced');
 const update=h=>updateTrees(h*budget.treeScale,h,budget.overview);
 update(1000);const chart=mesh.geometry;
 assert.equal(chart.index.count,36);
 update(710);assert.equal(mesh.geometry,chart);
 update(650);assert.equal(mesh.geometry,far);
 assert.deepEqual(mesh.instanceMatrix.array,matrix);
 update(1200);
 let oldDisposed=0,newDisposed=0;
 far.addEventListener('dispose',()=>oldDisposed++);
 chart.addEventListener('dispose',()=>newDisposed++);
 mesh.dispose();disposeModel(canopy);
 assert.deepEqual([oldDisposed,newDisposed],[1,1]);
});

test('oil and crystal batches preserve placement, depletion, visibility and material lifetime across tiers',()=>{
 const world={mapId:'four-continents'},point={x:35,z:11,id:'ore'};
 const view=new ResourceView(new T.Group()),pad=oilAnchor(point),root=crystalAnchor(point,world);
 const crystals=new Map([[point.id,{root}]]);
 const well=makeOilPad(point,world),deposit=makeCrystalDeposit(point,world);
 root.updateMatrix();deposit.updateMatrix();
 assert.deepEqual(root.matrix.elements,deposit.matrix.elements);
 assert.deepEqual(pad.position,well.position);
 assert.equal(root.children.length+pad.children.length,0);
 function update(h,show=true){
  pad.visible=root.visible=show;
  view.update([pad],crystals,world,180,h);
 }
 update(36);
 assert.equal(view.batches.size,4);
 const near=view.batches.get('crystal:1:0');
 assert.deepEqual(near.geometry.attributes.position.array,deposit.userData.ore.children[0].geometry.attributes.position.array);
 assert.ok(near.mesh.castShadow);
 root.userData.ore.scale.setScalar(.5);
 update(204);
 const far=view.batches.get('far:crystal:1:0');
 assert.ok(!near.mesh.visible&&!far.mesh.castShadow&&far.mesh.visible);
 assert.ok(far.geometry.attributes.position.count<near.geometry.attributes.position.count/10);
 assert.ok(Math.abs(far.mesh.instanceMatrix.array[5]-.66)<1e-6);
 update(166);assert.equal(view.uploads,0);assert.ok(far.mesh.visible);
 root.userData.ore.visible=false;update(240);
 assert.ok(!far.mesh.visible&&view.batches.get('far:crystal:0').mesh.visible);
 update(260,false);assert.ok([...view.batches.values()].every(b=>!b.mesh.visible));
 update(42);assert.ok(!near.mesh.visible&&view.batches.get('oil:0').mesh.visible);
 let freed=0;
 for(const batch of view.batches.values())for(const item of [batch.mesh,batch.geometry,batch.material])item.addEventListener('dispose',()=>freed++);
 view.clear();view.dispose();assert.equal(freed,24);
 disposeModel(well);disposeModel(deposit);
});

test('changing quality or sustained load keeps selected vehicles, every visible unit and the original simulation intact',()=>{
 const units=Array.from({length:80},(_,i)=>({
  kind:'tank',id:i+1,team:0,x:(i%10-4.5)*1.6,z:(Math.floor(i/10)-3.5)*1.7,
  level:1,hp:statsFor({kind:'tank'}).hp,heading:0,queue:[],modules:[],
 }));
 const sim={map:'field',world:{minX:-100,maxX:100,minZ:-100,maxZ:100},
  time:0,units,projectiles:[],nodes:[],oil:[],firePatches:[],wrecks:[],fogEnabled:false};
 const copy=structuredClone(units);
 let quality='high';
 const camera=cameraAt(0,41,0);
 const view=new BattleView(new T.Scene(),{strategic:true,mobile:true,getQuality:()=>quality});
 view.reset(sim);
 for(const [tier,pixels] of [['high',920],['balanced',744],['performance',300],['high',920]]){
  quality=tier;camera.userData.renderHeight=pixels;
  view.update(sim,.033,new Set([80]),camera);
  const budget=battleRenderBudget({mobile:true,quality,crowded:true});
  assert.ok(view.actors.has(80));
  assert.ok(view.actors.size<=budget.actors&&view.lod.tacticalTriangles<=budget.tacticalTriangles);
  const batches=[...view.lod.batches.values()].filter(b=>b.mesh?.visible);
  assert.equal(view.actors.size+batches.reduce((n,b)=>n+b.mesh.count,0),units.length);
  assert.equal(batches.some(b=>b.mesh.castShadow),quality==='high');
 }
 assert.deepEqual(units,copy);
 view.dispose();
});


test('mobile builds yield to input, preserve the desktop step order and close discarded maps',async()=>{
 function* generate(log){
  try{
   for(let i=0;i<7;i++){log.push(i);yield;}
   return 'ready';
  }finally{log.push('closed');}
 }
 const sync=[],asyncLog=[],cancelled=[];
 let now=0,active=true;
 const clock=()=>now+=8;
 const slices=[];
 assert.equal(finishScenery(generate(sync)),'ready');
 assert.equal(await loadScenery(generate(asyncLog),()=>active,{clock,pause:()=>slices.push(asyncLog.length)}),'ready');
 assert.deepEqual(sync,asyncLog);
 assert.deepEqual(slices,[2,4,6]);
 assert.equal(await loadScenery(generate(cancelled),()=>active,{clock,pause:()=>{active=false;}}),null);
 assert.deepEqual(cancelled,[0,1,'closed']);
});

test('mobile foliage limits GPU size without altering small maps or losing a failed decode',async()=>{
 const original={width:2048,height:1024};
 const texture=new T.Texture(original);
 texture.flipY=false;
 const version=texture.version;
 let calls=0,released=0;
 const decode=async(image,options)=>{
  calls++;
  assert.equal(image,original);
  assert.equal(options.premultiplyAlpha,'none');
  return {width:options.resizeWidth,height:options.resizeHeight,close:()=>released++};
 };
 await fitFoliageTexture(texture,async()=>{throw Error('unsupported resizing');});
 assert.equal(texture.image,original);
 assert.equal(texture.version,version);
 await fitFoliageTexture(texture,decode);
 assert.deepEqual([texture.image.width,texture.image.height],[1024,512]);
 assert.equal(texture.version,version+1);
 await fitFoliageTexture(texture,decode);
 assert.equal(calls,1);
 texture.dispose();texture.dispose();
 assert.equal(released,1);
});

test('mobile overview preserves team marks and distinct ship footprints at every upgrade',()=>{
 const kinds=Object.values(ENTITIES).filter(d=>d.category==='naval'||d.id==='tank');
 const units=kinds.flatMap(({id},i)=>[1,2,3].map(level=>({
  id:i*3+level,kind:id,team:0,level,x:10*i,z:10*level,heading:0,
 })));
 const desktop=new StrategicView(new T.Group());
 const mobile=new StrategicView(new T.Group(),{mobile:true});
 for(const view of [desktop,mobile])view.update(units,0,{cameraHeight:165,map:'field'});
 const lengths={};
 for(const u of units){
  const key=`${u.kind}:${u.level}:overview`;
  const g=mobile.batches.get(key).mesh.geometry;
  const full=desktop.batches.get(key).mesh.geometry;
  assert.ok(g.attributes.position.count<full.attributes.position.count,key);
  assert.ok(g.attributes.position.array.every(Number.isFinite),key);
  assert.ok(g.attributes.lodTeamMask.array.includes(1),key);
  g.computeBoundingBox();
  lengths[u.kind]=g.boundingBox.max.z-g.boundingBox.min.z;
 }
 assert.ok(lengths.patrol<lengths.frigate&&lengths.frigate<lengths.battleship&&lengths.battleship<lengths.carrier);
 for(const view of [desktop,mobile])view.clear();
});

test('the loading view already separates land from water and releases its preview on early exit',()=>{
 const world=createFourContinentsWorld(4);
 const frontier=createFourContinentsFrontier(world,()=> 'balanced');
 const ground=frontier.getObjectByName('FourContinentsBackdrop');
 const texture=ground.material.map;
 assert.ok(frontier.getObjectByName('BaseConcreteAprons'));
 assert.equal(texture.image.width,world.cols);
 assert.equal(texture.image.height,world.rows);
 assert.equal(texture.flipY,true);
 const pixel=(x,z)=>{
  const i=Math.floor((z-world.minZ)/world.cellSize)*world.cols+Math.floor((x-world.minX)/world.cellSize);
  return Array.from(texture.image.data.subarray(4*i,4*i+3));
 };
 const rgb=hex=>hex.slice(1).match(/../g).map(s=>parseInt(s,16));
 for(const sp of world.spawnLocations)assert.deepEqual(pixel(sp.x,sp.z),rgb(world.palette.ground));
 assert.deepEqual(pixel(0,0),rgb(world.palette.water));
 let released=0;
 texture.addEventListener('dispose',()=>released++);
 disposeModel(frontier);
 assert.equal(released,1);
});

test('region culling matches individual cells through fast pans and keeps each tint paired',()=>{
 function field(mobile){
  const foliage=new T.Group();
  const mesh=new T.InstancedMesh(new T.BoxGeometry(3,2,1),new T.MeshBasicMaterial(),400);
  for(let i=0;i<400;i++){
   mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(84*(i%20-10),0,84*(Math.floor(i/20)-10)));
   mesh.setColorAt(i,new T.Color(i/512,.8,.2));
  }
  foliage.add(mesh);
  const update=scenerySectors({foliage,mobile});
  function visible(camera){
   update(camera);
   const records=[];
   for(let i=0;i<mesh.count;i++){
    const m=mesh.instanceMatrix.array;
    records.push([m[16*i+12],m[16*i+14],mesh.instanceColor.getX(i)].join(','));
   }
   return records.sort();
  }
  return {visible,dispose(){mesh.dispose();disposeModel(foliage);}};
 }
 const direct=field(false),regions=field(true);
 for(const p of [[0,120,0],[275,560,300],[-1820,30,40],[-415,220,-510],[0,3500,0],[0,120,0]]){
  const camera=cameraAt(...p);
  assert.deepEqual(regions.visible(camera),direct.visible(camera));
 }
 direct.dispose();regions.dispose();
});
