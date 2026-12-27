import {hasValleyCompound} from '../src/rts/valley-base-layout.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {MAPS,TERRAIN,createMapWorld,terrainAt} from '../src/rts/maps.js';
import {isValleyFord} from '../src/rts/jade-valley.js';
import {terrainRectangles} from '../src/rts/terrain-grid.js';
import {mapPreviewSVG,mapSummary} from '../src/rts/map-picker.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {terrainElevation,terrainSurfaceElevation,BRIDGE_HEIGHT,BRIDGE_RAMP_LENGTH} from '../src/rts/terrain-elevation.js';
import {frameRTSHome,frameRTSOverview,groundFootprint} from '../src/rts/camera-framing.js';
import {disposeModel,makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';

const cameraRig=(width,height)=>{const camera=new T.PerspectiveCamera(34,width/height,.1,600),controls={target:new T.Vector3(),update(){camera.lookAt(this.target);camera.updateMatrixWorld();}};return{camera,controls};};

test('every battlefield keeps map axes straight in home and overview, including earlier valley saves',()=>{
 for(const definition of MAPS)for(const count of [2,8,32]){
  const world=createMapWorld(definition.id,count),worlds=definition.id==='jade-valley'?[world,...[8,12,15].map(layoutRevision=>({...world,layoutRevision}))]:[world];
  for(const savedWorld of worlds)for(const [width,height]of [[1280,720],[896,414]]){
   const {camera,controls}=cameraRig(width,height);
   for(const frame of [()=>frameRTSHome(camera,controls,savedWorld,savedWorld.spawnLocations[0]),()=>frameRTSOverview(camera,controls,savedWorld)]){
    frame();const c=controls.target;
    const west=new T.Vector3(c.x-5,0,c.z).project(camera),east=new T.Vector3(c.x+5,0,c.z).project(camera),north=new T.Vector3(c.x,0,c.z-5).project(camera),south=new T.Vector3(c.x,0,c.z+5).project(camera);
    assert.ok(Math.abs(west.y-east.y)<1e-9,`${definition.id}/${count}: east-west road is horizontal`);
    assert.ok(Math.abs(north.x-south.x)<1e-9,`${definition.id}/${count}: north-south road is vertical`);
    assert.ok(east.x>west.x&&north.y>south.y,`${definition.id}/${count}: orientation agrees with the minimap`);
    assert.equal(controls.enableRotate,false);assert.equal(controls.minAzimuthAngle,0);assert.equal(controls.maxAzimuthAngle,0);
   }
  }
 }
});

test('all atlas map previews preserve every pathfinding tile, starting base and oil deposit',()=>{
 assert.equal(new Set(MAPS.map(map=>map.id)).size,MAPS.length);const previews=new Set();
 for(const definition of MAPS)for(const count of [2,8,definition.maxPlayers??32]){
  const world=createMapWorld(definition.id,count),rectangles=terrainRectangles(world),covered=new Uint8Array(world.terrain.length);
  for(const rect of rectangles)for(let z=rect.minZ;z<rect.maxZ;z+=world.cellSize)for(let x=rect.minX;x<rect.maxX;x+=world.cellSize){const col=(x-world.minX)/world.cellSize,row=(z-world.minZ)/world.cellSize,index=row*world.cols+col;assert.equal(world.terrain[index],rect.value);covered[index]++;}
  assert.ok(covered.every(value=>value===1),`${definition.id} exact nonoverlapping coverage`);
  const svg=mapPreviewSVG(world);assert.equal((svg.match(/data-spawn=/g)??[]).length,count);assert.equal((svg.match(/data-oil=/g)??[]).length,world.oil.length);assert.equal((svg.match(/data-terrain=/g)??[]).length,rectangles.length);
  const summary=mapSummary(definition.id,count);assert.equal(summary.caption,`${world.maxX-world.minX} × ${world.maxZ-world.minZ} 米`);assert.ok(svg.includes(world.palette.water));previews.add(svg);
 }
 assert.equal(previews.size,MAPS.length*3);
});

test('biome scenes use actual colored surfaces and water/bridge/rock/lava topology with bounded render cost',()=>{
 const meanColors=new Set(),names={[TERRAIN.LAND]:'PlayableLand',[TERRAIN.WATER]:'JadeWater',[TERRAIN.ROCK]:'RockBarriers',[TERRAIN.BRIDGE]:'BridgeDecks',[TERRAIN.LAVA]:'LavaRifts'};
 for(const definition of MAPS.filter(map=>map.id!=='jade-valley'))for(const count of [2,32]){
  const world=createMapWorld(definition.id,count),root=makeFrontier(world);root.updateMatrixWorld();let draws=0,triangles=0;
  try{
   assert.equal(root.userData.biome,definition.id);assert.equal(root.userData.courtyardCount,count);root.traverse(o=>{if(o.isMesh){draws++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;}});
   assert.ok(draws<=28,`${definition.id} ${count} players: ${draws} draws`);assert.ok(triangles<240000,`${definition.id} ${count} players: ${triangles} triangles`);
   const ground=root.getObjectByName('PlayableLand'),bytes=ground.material.map.image.data;assert.equal(ground.material.map.image.width,256);assert.equal(ground.material.normalMap.image.width,256);assert.ok(new Set(ground.material.normalMap.image.data).size>8,'ground has actual material relief rather than a flat normal');assert.equal(ground.material.map.anisotropy,8);assert.equal(ground.material.map.generateMipmaps,true);assert.ok(root.userData.groundDetailClusters>0,'low terrain dressing surrounds bases');let totals=[0,0,0];for(let i=0;i<bytes.length;i+=4)for(let c=0;c<3;c++)totals[c]+=bytes[i+c];totals=totals.map(n=>Math.round(n/(bytes.length/4)));assert.ok(Math.max(...totals)<210,'biome ground is colored rather than white');meanColors.add(totals.join(','));
   for(const value of new Set(world.terrain)){const index=world.terrain.indexOf(value),row=Math.floor(index/world.cols),col=index%world.cols,x=world.minX+(col+.5)*world.cellSize,z=world.minZ+(row+.5)*world.cellSize,part=root.getObjectByName(names[value]);assert.ok(part,`${definition.id} visibly renders ${names[value]}`);const ray=new T.Raycaster(new T.Vector3(x,50,z),new T.Vector3(0,-1,0)),hit=ray.intersectObject(part);assert.ok(hit.length,`${names[value]} covers the corresponding movement tile`);if(value===TERRAIN.BRIDGE)assert.ok(Math.abs(hit[0].point.y-(BRIDGE_HEIGHT-.06))<.001);}
   const outcrops=root.getObjectByName('SculptedOutcrops');if(outcrops){const positions=outcrops.geometry.getAttribute('position');for(let i=0;i<positions.count;i++)assert.equal(terrainAt(world,{x:positions.getX(i),z:positions.getZ(i)}),'rock','natural rock clusters never extend over a passable cell');}
   const water=root.getObjectByName('JadeWater');if(water){const data=water.material.map.image.data,size=water.material.map.image.width,means=[];for(let row=0;row<size;row++){let total=0;for(let col=0;col<size;col++)total+=data[(row*size+col)*4];means.push(total/size);}assert.ok(Math.max(...means)-Math.min(...means)<.8,'water has no repeated horizontal brightness bands');}
   for(const name of ['StoneSupplyRoad','BridgePaving']){const part=root.getObjectByName(name);if(!part)continue;const position=part.geometry.getAttribute('position'),index=part.geometry.index;for(let i=0;i<(index?.count??position.count);i+=3){let x=0,z=0;for(let j=0;j<3;j++){const at=index?index.getX(i+j):i+j;x+=position.getX(at)/3;z+=position.getZ(at)/3;}assert.ok(['land','bridge'].includes(terrainAt(world,{x,z})),'diagonal road ribbons remain within traversable topology');}}
   let disposed=0;for(const texture of [ground.material.map,ground.material.normalMap,ground.material.roughnessMap])texture.addEventListener('dispose',()=>disposed++);disposeModel(root);assert.equal(disposed,3,'all terrain texture layers release GPU resources');
  }finally{if(root.parent)root.removeFromParent();}
 }
 assert.equal(meanColors.size,MAPS.filter(map=>map.id!=='jade-valley').length,'each map retains its coherent biome palette');
});

test('ground decals have stable depth layers and match the underlying two-metre ramp triangles',()=>{
 const offsets={BridgeApproaches:-.071,StoneSupplyRoad:-.055,BridgeRim:-.045,BridgePaving:-.035,BaseCourtyards:-.025};
 const triangleSurface=(world,p)=>{const x=world.minX+Math.floor((p.x-world.minX)/2)*2,z=world.minZ+Math.floor((p.z-world.minZ)/2)*2,fx=(p.x-x)/2,fz=(p.z-z)/2,nw=terrainSurfaceElevation(world,{x,z}),ne=terrainSurfaceElevation(world,{x:x+2,z}),sw=terrainSurfaceElevation(world,{x,z:z+2}),se=terrainSurfaceElevation(world,{x:x+2,z:z+2});return fx+fz<=1?nw+(ne-nw)*fx+(sw-nw)*fz:se+(sw-se)*(1-fx)+(ne-se)*(1-fz);};
 let slopeSamples=0;for(const definition of MAPS){const world=createMapWorld(definition.id,8),root=makeFrontier(world);try{
  for(const name of [...Object.keys(offsets),'MeadowPatches']){const part=root.getObjectByName(name);if(!part)continue;assert.equal(part.material.polygonOffset,true,`${name} enables deterministic depth bias`);assert.ok(part.material.polygonOffsetFactor<0&&part.material.polygonOffsetUnits<0);assert.equal(part.renderOrder,-part.material.polygonOffsetFactor);if(name==='MeadowPatches')continue;
   const position=part.geometry.getAttribute('position'),index=part.geometry.index;for(let i=0;i<(index?.count??position.count);i+=3){const point={x:0,y:0,z:0};for(let j=0;j<3;j++){const at=index?index.getX(i+j):i+j;point.x+=position.getX(at)/3;point.y+=position.getY(at)/3;point.z+=position.getZ(at)/3;}const base=triangleSurface(world,point);assert.ok(Math.abs(point.y-base-offsets[name])<2e-5,`${definition.id}/${name}: clipped decal remains parallel to its ground triangle`);if(base>.01&&base<BRIDGE_HEIGHT-.01)slopeSamples++;}
  }
  const road=root.getObjectByName('StoneSupplyRoad'),yard=root.getObjectByName('BaseCourtyards');assert.ok(yard.material.polygonOffsetUnits<road.material.polygonOffsetUnits,'courtyard reliably renders over supply roads');const cliff=root.getObjectByName('RockCliffs');if(cliff){const normal=cliff.geometry.getAttribute('normal'),indices=cliff.geometry.index;assert.ok(!Array.from({length:indices?.count??normal.count},(_,i)=>normal.getY(indices?indices.getX(i):i)).some(y=>y>.99),'rock walls have no duplicate coplanar top face');}
 }finally{disposeModel(root);}}assert.ok(slopeSamples>300,'verification includes actual curved bridge approaches');
});

test('raised bridges and smooth ground approaches leave naval and flying units below/above the deck',()=>{
 const world={minX:-24,maxX:24,minZ:-24,maxZ:24,cellSize:4,cols:12,rows:12,terrain:Array(144).fill(TERRAIN.LAND)};
 for(let row=4;row<8;row++)for(let col=0;col<12;col++)world.terrain[row*12+col]=TERRAIN.WATER;
 for(let row=4;row<8;row++)for(let col=5;col<7;col++)world.terrain[row*12+col]=TERRAIN.BRIDGE;
 assert.equal(terrainAt(world,{x:0,z:0}),'bridge');assert.ok(Math.abs(terrainElevation(world,{x:0,z:0})-BRIDGE_HEIGHT)<1e-6);
 for(const mobility of ['naval','air','flying'])assert.equal(terrainElevation(world,{x:0,z:0},mobility),0);
 assert.equal(terrainElevation(world,{x:8,z:0},'hover'),0);assert.ok(Math.abs(terrainElevation(world,{x:0,z:0},'hover')-BRIDGE_HEIGHT)<1e-6);
 let previous=0;for(let z=-8-BRIDGE_RAMP_LENGTH;z<=-8;z+=.25){const value=terrainElevation(world,{x:0,z});assert.ok(value>=previous-1e-6);assert.ok(value-previous<.16,'approach has no teleporting vertical step');previous=value;}
 assert.equal(terrainElevation(null,{x:0,z:0}),0);assert.equal(terrainSurfaceElevation(world,{x:0,z:-24}),0);
});

test('oil rigs, headquarters and crystal deposits stay level while every bridge keeps naval clearance',()=>{
 for(const definition of MAPS)for(const count of [2,5,16,32]){const world=createMapWorld(definition.id,count);for(const platform of [...world.oil,...world.spawnLocations,...world.nodes])for(let i=0;i<8;i++){const p={x:platform.x+Math.cos(i*Math.PI/4)*1.7,z:platform.z+Math.sin(i*Math.PI/4)*1.7};assert.equal(terrainElevation(world,p),0,`${definition.id}/${count}: resource foundation is level`);}
  for(let row=0;row<world.rows;row++)for(let col=0;col<world.cols;col++)if(world.terrain[row*world.cols+col]===TERRAIN.BRIDGE){const p={x:world.minX+(col+.5)*world.cellSize,z:world.minZ+(row+.5)*world.cellSize};assert.ok(Math.abs(terrainElevation(world,p)-(isValleyFord(world,p.z)?0:BRIDGE_HEIGHT))<1e-6,'crossing height must match its ford or raised-bridge rules');}
 }
});

test('all new map spawn rows retain readable initial models clear of the HUD and a bounded strategic view',()=>{
 const models=new Map(),kinds=[['hq',0,0,true],['factory',-7,0,true],['extractor',0,12,true],['builder',-3,5,false],['builder',1,7,false],['scout',-8,8,false],['tank',-10,5,false]];
 const modelFor=(kind,structure)=>{if(!models.has(kind))models.set(kind,structure?makeBuildingModel(kind,{level:1}):makeUnitModel(kind,{battle:true,level:1}));return models.get(kind);};
 try{for(const definition of MAPS)for(const count of [2,4,32]){const world=createMapWorld(definition.id,count);if(hasValleyCompound(world))continue; // Authored compounds use the reference side HUD, checked in valley-compound.test.js.
  for(const [width,height,rail,dock]of [[960,600,66,154],[1280,780,76,184],[1920,1080,76,198]]){
   const {camera,controls}=cameraRig(width,height);
   for(const base of [world.spawnLocations[0],world.spawnLocations.at(-1)]){frameRTSHome(camera,controls,world,base);
    for(const [kind,x,z,structure]of kinds){const model=modelFor(kind,structure);model.root.position.set(base.x+x,0,base.z+z);model.root.scale.setScalar(structure?1:.48);model.root.rotation.y=0;const box=new T.Box3().setFromObject(model.root),points=[];for(const px of [box.min.x,box.max.x])for(const py of [box.min.y,box.max.y])for(const pz of [box.min.z,box.max.z])points.push(new T.Vector3(px,py,pz).project(camera));const top=Math.min(...points.map(p=>(1-p.y)*height/2)),bottom=Math.max(...points.map(p=>(1-p.y)*height/2));assert.ok(top>=rail+4,`${definition.id}/${count}/${width}: ${kind} clears top HUD (${top})`);assert.ok(bottom<=height-dock-12,`${definition.id}/${count}/${width}: ${kind} clears command dock (${bottom})`);}
   }
   frameRTSOverview(camera,controls,world);for(const p of groundFootprint(camera)){assert.ok(p.x>=world.minX-1e-5&&p.x<=world.maxX+1e-5&&p.z>=world.minZ-1e-5&&p.z<=world.maxZ+1e-5);}
  }
 }}finally{for(const model of models.values())model.dispose();}
});
