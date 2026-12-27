import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BaseBattle} from '../src/rts/base-battle.js';
import {CoastFogRaster} from '../src/rts/coast-fog.js';
import {revealCell,watchExploration} from '../src/rts/exploration-log.js';
import {bindBridgeSpans,buildSeaBridges} from '../src/rts/four-continents-industry.js';
import {StraitSymbols} from '../src/rts/strait-symbols.js';
import {bindSpanShadows,createWaterContactMap,packWaterContacts} from '../src/rts/four-continents-water-contact.js';
import {sceneryHeight,scenerySectors,sceneryShadows} from '../src/rts/four-continents-sectors.js';
import {sampleFourContinents} from '../src/rts/four-continents.js';
import {StraitView} from '../src/rts/strait-view.js';
import {ROUTES,wildlifePose} from '../src/rts/strait-wildlife.js';
import {reefLight} from '../src/rts/strait-lights.js';
import {FrontlineSiteView} from '../src/rts/frontline-site-view.js';
import {ROCK_PASSES,CROSSINGS} from '../src/rts/strait-works.js';
import {REEF_HARBORS,SALVAGE_GROUNDS} from '../src/rts/reef-harbors.js';
import {terrainAt} from '../src/rts/maps.js';
import {crossingStatus,straitControls} from '../src/rts/strait-ui.js';
import {freeScenery} from '../src/rts/strait-mesh.js';

const battle=()=>new BaseBattle({mapId:'four-continents',playerCount:4,ai:false});

test('4 km coast texture softens a narrow edge, never wraps rows or adds any contacts to the visibility table',()=>{
 const w=1024,h=854,rgba=new Uint8Array(w*h*4);
 const raster=new CoastFogRaster({minX:-2048,maxZ:1708},w,h,rgba);
 const alpha=key=>rgba[raster.cellIndex(key)*4+3];
 const explored={},log=watchExploration(explored);
 const lit={'0,0':true,'511,0':true};
 revealCell(explored,0,0,log);revealCell(explored,511,0,log);
 assert.ok(raster.update(lit,explored));
 assert.ok(alpha('0,0')>0&&alpha('0,0')<=90);
 assert.ok(alpha('1,0')<249&&alpha('1,0')>=207);
 assert.equal(alpha('-512,-1'),249);assert.equal(alpha('2,0'),249);
 assert.equal(raster.visibility[raster.cellIndex('1,0')],0);
 assert.equal(raster.update(lit,explored),false);
 raster.markCell(0,0);
 assert.equal(raster.update(lit,explored),true);assert.equal(alpha('0,0'),0);
 raster.clearContacts();assert.equal(raster.update(lit,explored),true);
 assert.ok(alpha('0,0')>0);
 let writes=0;
 const paint=raster.paint.bind(raster);raster.paint=i=>{writes++;return paint(i);};
 revealCell(explored,0,1,log);
 raster.update({'0,1':true},explored);
 assert.ok(writes>0&&writes<=27);assert.ok(alpha('0,0')>108);
 assert.deepEqual(Object.keys(explored),['0,0','511,0','0,1']);
 raster.update({},explored,true);assert.equal(alpha('2,0'),0);
 raster.update(lit,explored,false);assert.equal(alpha('2,0'),249);
 assert.ok(alpha('1,0')<249);
});

test('visible runs stay in one batch with their own colors and do not upload again while the view stays still',()=>{
 const group=new T.Group(),mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),3);
 group.add(mesh);
 const matrix=new T.Matrix4(),color=new T.Color();
 for(const [i,x] of [480,-420,0].entries()){
  mesh.setMatrixAt(i,matrix.makeTranslation(x,0,0));
  mesh.setColorAt(i,color.setRGB(i/2,0,0));
 }
 const sectors=scenerySectors({rocks:group});
 const cam=new T.PerspectiveCamera(36,1,.1,12000);
 const move=(x,h)=>{cam.position.set(x,h,18);cam.lookAt(x,0,0);sectors(cam);};
 move(0,50);assert.equal(mesh.count,1);
 mesh.getColorAt(0,color);assert.equal(color.r,1);
 const version=mesh.instanceMatrix.version;
 move(1,50);assert.equal(mesh.instanceMatrix.version,version);
 move(-420,50);assert.equal(mesh.count,1);mesh.getMatrixAt(0,matrix);mesh.getColorAt(0,color);
 assert.equal(matrix.elements[12],-420);assert.equal(color.r,.5);
 move(1000,50);assert.equal(mesh.count,0);
 group.visible=false;
 move(0,2800);assert.equal(mesh.count,0);
 group.visible=true;
 move(0,2800);assert.equal(mesh.count,3);
 move(480,42);assert.equal(mesh.count,1);mesh.getColorAt(0,color);assert.equal(color.r,0);
 mesh.dispose();freeScenery(group);
});

test('a changed span invalidates cached reflections only once, with fully reversible deck geometry and no hanging railings',()=>{
 const bridges=buildSeaBridges(),sync=bindBridgeSpans(bridges,bridges);
 const deck=bridges.getObjectByName('BridgeRoadSurface'),original=deck.geometry.index.array.slice();
 const states=CROSSINGS.map(b=>({id:b.id,phase:'warning'}));
 sync(states);assert.deepEqual(deck.geometry.index.array,original);
 for(const [i,s] of states.entries()){
  s.phase='closed';sync(states);
  const section=deck.userData.spanCuts[i];
  const rail=bridges.getObjectByName('SpanSteel_'+s.id);
  assert.equal(rail.visible,false);
  assert.equal(new Set(deck.geometry.index.array.slice(section.offset,section.offset+section.count)).size,1);
  s.phase='repairing';sync(states);assert.equal(bridges.userData.spanRevision,i+1);
 }
 sync(undefined);assert.deepEqual(deck.geometry.index.array,original);
 assert.ok(states.every(s=>bridges.getObjectByName('SpanSteel_'+s.id).visible));
 freeScenery(bridges);
});

test('an unseen wreck, dock or animal draws nothing, and strategic views skip local art entirely',()=>{
 const sim=battle(),parent=new T.Group(),view=new StraitView(parent),fog={height:48,team:0,visible:()=>false};
 const units=sim.units.length;
 view.update(sim,fog);assert.equal(view.entries.size,0);
 view.update(sim,{height:1200});assert.equal(view.entries.size,0);
 const p=REEF_HARBORS[0],site=sim.frontlineSites[6];site.owner=0;
 view.update(sim,{height:60,team:0});
 assert.ok(view.entries.get(p).boundary.visible);
 const wreck=view.entries.get(SALVAGE_GROUNDS[0]);
 assert.ok(wreck.root.visible);
 const stone=view.entries.get(ROCK_PASSES[0]);assert.ok(stone.root.visible);
 const whale=view.entries.get(ROUTES[0]);assert.ok(whale.root.visible);
 const positions=whale.animal.root.geometry.attributes.position.array.slice();
 view.update(sim,{height:60,team:0});
 assert.deepEqual(whale.animal.root.geometry.attributes.position.array,positions);
 sim.time+=.8;site.contested=true;sim.wrecks.shift();sim.rockPasses[0].phase='open';
 view.update(sim,{height:60,team:0});
 assert.ok(!wreck.root.visible&&!stone.root.visible&&!view.entries.get(p).boundary.visible);
 assert.notDeepEqual(whale.animal.root.geometry.attributes.position.array,positions);
 assert.equal(sim.units.length,units);
 view.update(sim,fog);assert.ok(view.root.children.every(o=>!o.visible));
 let freed=false;whale.animal.root.geometry.addEventListener('dispose',()=>freed=true);
 view.dispose();assert.ok(freed);assert.equal(parent.children.length,0);
});

test('wildlife stays over the snow shelf and unobstructed deep sea for an entire circuit',()=>{
 const {world}=battle();
 for(const p of ROUTES)for(let i=0;i<=360;i++){
  const t=i*Math.PI/180/p.rate,pose=wildlifePose(p,t);
  const natural=sampleFourContinents(pose.x,pose.z);
  if(p.animal==='bear'){
   assert.ok(natural.snowMask>.85&&Math.abs(natural.naturalHeight-2.2)<.5);
   assert.equal(terrainAt(world,pose),'land');
  }else{
   assert.ok(natural.naturalHeight< -8);
   assert.equal(terrainAt(world,pose),'water');
  }
 }
 assert.deepEqual([0,1,2,3,4,5].map(t=>reefLight(t/4,true)),[true,true,true,false,true,false]);
 assert.deepEqual([0,1,2,3,4,5].map(t=>reefLight(t/4,false)),[true,false,true,false,true,false]);
});

test('a single distant station batch switches back to real relays on zoom, retaining only explored markers',()=>{
 const sim=battle(),parent=new T.Group(),view=new FrontlineSiteView(parent);
 view.update(sim,0,p=>p.id!=='strait-7',790);
 assert.equal(view.markers.count,7);assert.ok(view.markers.visible);
 for(const entry of view.entries.values())assert.ok(!entry.root.visible);
 view.update(sim,0,()=>true,70);assert.ok(!view.markers.visible);
 for(const entry of view.entries.values())assert.ok(entry.root.visible);
 view.dispose();assert.equal(parent.children.length,0);
});

test('controls react to phase, range and ownership while other maps have no extra objectives',()=>{
 const s=battle(),site=s.frontlineSites[0],u=s.spawn('builder',0,{x:site.x+4,z:site.z});
 const controls=()=>straitControls(s,0,u,(type,label)=>type+' '+label);
 assert.match(controls(),/bridgeCharge/);
 s.crossings[0].phase='warning';s.crossings[0].until=s.time+11.9;
 assert.match(crossingStatus(s),/北桥.*12秒/);assert.match(controls(),/拆除引信/);
 s.crossings[0].phase='closed';assert.match(controls(),/抢修/);
 s.time=204*.05;s.crossings[0].phase='repairing';s.crossings[0].until=s.time+10;
 assert.match(crossingStatus(s),/抢修中 10秒/);
 s.time+=1.1;assert.match(crossingStatus(s),/抢修中 9秒/);
 assert.equal(straitControls(s,1,u,()=>''),'');
 const q=ROCK_PASSES[0];Object.assign(u,{x:q.x,z:q.z+9});assert.match(controls(),/clearPass/);
 assert.equal(straitControls({mapId:'jade-valley'},0,u,()=>''),'');
 assert.ok(!s.campaignId);assert.ok(!s.result);
});

test('wide tilted views select the distant terrain, a normal RTS view retains its original detail',()=>{
 const cam=new T.PerspectiveCamera(34,1.78,1,16000);
 cam.position.set(0,620,620/Math.tan(56*Math.PI/180));cam.lookAt(0,0,0);
 assert.ok(Math.abs(sceneryHeight(cam)-620)<.01);
 cam.fov=50;cam.updateProjectionMatrix();cam.position.set(0,620,860);cam.lookAt(0,0,0);
 assert.ok(sceneryHeight(cam)>1010);
 cam.position.set(0,19,26);cam.lookAt(0,0,0);
 assert.ok(sceneryHeight(cam)<50);
});

test('distant units share one resizable chart that retains heading, ownership, selection and culling',()=>{
 const sim=battle(),parent=new T.Group(),view=new StraitSymbols(parent);
 const visible=u=>u.id!==2,selected=new Set([1,3]);
 const units=Array.from({length:91},(_,i)=>({id:i+1,kind:i===0?'patrol':'tank',heading:Math.PI/2,
  team:i%3===0?0:1,x:i,z:0}));
 const update=(h,list=units)=>view.update(list,sim.world,0,h,selected,visible);
 assert.equal(update(50),false);assert.equal(parent.children.length,0);
 assert.equal(update(307,units.slice(0,3)),true);
 const small=view.mesh.geometry;
 let freed=false;small.addEventListener('dispose',()=>freed=true);
 assert.equal(small.instanceCount,2);
 assert.ok(update(800));assert.ok(freed);assert.equal(parent.children.length,1);
 const geo=view.mesh.geometry,{anchor,bearing,paint}=geo.attributes;
 assert.equal(geo.instanceCount,90);
 assert.equal(bearing.getX(0),1);assert.ok(Math.abs(bearing.getY(0))<1e-6);
 assert.equal(bearing.getZ(0),2);assert.equal(bearing.getZ(1),5);
 assert.equal(anchor.getX(1),2);
 assert.equal(paint.getW(0),1);assert.equal(paint.getW(1),0);
 assert.notEqual(paint.getX(0),paint.getX(1));
 assert.ok(update(266));assert.equal(update(222),false);
 assert.ok(!view.mesh.visible);assert.equal(update(266),false);
 assert.equal(update(420,[]),false);assert.ok(!view.mesh.visible);
 view.dispose();assert.equal(parent.children.length,0);
});

test('water under the missing span loses its deck shadow without erasing any foam or changing neighbouring tiles',()=>{
 const [b]=CROSSINGS;
 const world={minX:b.x-96,minZ:b.z-64,width:192,depth:128};
 const {atlas,pages}=packWaterContacts(createWaterContactMap(world));
 const sync=bindSpanShadows(world,atlas,pages),data=atlas.image.data,before=data.slice(),v=atlas.version;
 const set=phase=>sync([{id:b.id,phase}]);
 set('warning');assert.equal(atlas.version,v);
 set('closed');assert.equal(atlas.version,v+1);
 let affected=0,survived=0;
 for(let i=0;i<before.length;i+=2){
  assert.equal(data[i],before[i]);
  if(before[i+1]>0&&data[i+1]===0)affected++;
  if(before[i+1]>0&&data[i+1]===before[i+1])survived++;
 }
 assert.ok(affected>100&&survived>affected);
 set('repairing');assert.equal(atlas.version,v+1);
 set('open');assert.equal(atlas.version,v+2);assert.deepEqual(data,before);
 atlas.dispose();pages.dispose();
});

test('zooming back to the coast restores only the original sun casters, with a stable transition band',()=>{
 const root=new T.Group(),cliff=new T.Mesh(),distant=new T.Mesh();
 root.add(cliff,distant);cliff.castShadow=true;
 const update=sceneryShadows(root);
 update(660,false);assert.ok(!cliff.castShadow&&!distant.castShadow);
 update(461,false);assert.equal(cliff.castShadow,false);
 update(380,false);assert.ok(cliff.castShadow&&!distant.castShadow);
 update(210,true);assert.equal(cliff.castShadow,false);
 update(160,true);assert.equal(cliff.castShadow,false);
 update(110,true);assert.ok(cliff.castShadow&&!distant.castShadow);
 freeScenery(root);
});

test('fine terrain keeps its height samples, normals and road attributes while clipping individual tiles in a shared strip',()=>{
 const detail=new T.Group(),mat=new T.MeshStandardMaterial(),source=[];
 for(let n=0;n<9;n++){
  const tile=new T.PlaneGeometry(100,100,2,2).rotateX(-Math.PI/2);
  const lane=new Int16Array(27).fill(200+n);
  tile.setAttribute('lane',new T.BufferAttribute(lane,3,true));
  tile.attributes.position.setY(4,n+.25);
  tile.computeVertexNormals();
  source.push(tile.attributes.position);
  const mesh=new T.Mesh(tile,mat);
  mesh.position.x=100*n;
  mesh.matrixAutoUpdate=false;mesh.updateMatrix();detail.add(mesh);
 }
 const origin=detail.children[3].geometry.attributes.normal.array.slice();
 const sectors=scenerySectors({detail}),cam=new T.PerspectiveCamera(34,1,.1,16000);
 assert.equal(detail.children.length,2);
 const [strip,end]=detail.children,g=strip.geometry;
 assert.equal(g.index.count,8*24);assert.ok(g.index.array instanceof Uint16Array);
 assert.ok(g.attributes.lane.normalized);assert.equal(g.attributes.lane.array[3*27],203);
 assert.deepEqual(g.attributes.normal.array.slice(3*27,4*27),origin);
 for(const [i,p] of source.entries()){
  assert.equal(p.getY(4),i+.25);
  if(i<8)assert.equal(p.array.buffer,g.attributes.position.array.buffer);
 }
 const show=(x,h)=>{cam.position.set(x,h,1);cam.lookAt(x,0,0);sectors(cam);};
 show(300,30);
 assert.ok(strip.visible&&!end.visible);
 assert.deepEqual(g.drawRange,{start:72,count:24});
 show(350,30);assert.deepEqual(g.drawRange,{start:72,count:48});
 show(800,30);assert.ok(!strip.visible&&end.visible);
 show(400,1800);assert.ok(strip.visible&&end.visible);
 assert.deepEqual(g.drawRange,{start:0,count:192});
 freeScenery(detail);
});
