import * as T from 'three';
import {finishScenery} from './four-continents-build.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {fbm, getFourContinentsSpawns, onAccessLane, sampleFourContinents} from './four-continents.js';
import {campGroundClearance} from './four-continents-camp.js';
import {buildCanopies,loadCanopies,fitFoliageTexture} from './four-continents-canopy.js';
import {onTrail} from './four-continents-trails.js';
import {shadeVerge} from './verge-shading.js';

// Repeatable independent offsets within a patch. Low-frequency noise controls
// habitat, not the spacing and size of individual plants.
function scatter(x, z, salt) {
 const n = Math.sin(x * 77.41 + z * 139.501 + salt * 19.1) * 30643.391;
 return n - Math.floor(n);
}

/**
 * Load pine trees and understory plants from
 * public/vendor/quaternius-nature-megakit and extract normalized part lists for InstancedMesh.
 */
export async function loadNatureGltfKits(baseUrl = './vendor/quaternius-nature-megakit',mapUrl='./maps/four-continents',mobile=false) {
 if (typeof fetch !== 'function' || typeof document === 'undefined') return null;
 try {
  const loader = new GLTFLoader();
  const extractParts = async file => {
   const gltf = await loader.loadAsync(`${baseUrl}/${file}`);
   gltf.scene.updateMatrixWorld(true);
   const box = new T.Box3().setFromObject(gltf.scene);
   const size = box.getSize(new T.Vector3());
   const center = box.getCenter(new T.Vector3());
   const scale = 1 / Math.max(size.y, 1e-4);
   const parts = [];
   gltf.scene.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    g.translate(-center.x, -box.min.y, -center.z);
    g.scale(scale, scale, scale);

    const rawMat = Array.isArray(o.material) ? o.material[0] : o.material;
    const mat = rawMat ? rawMat.clone() : new T.MeshStandardMaterial({color: '#6b7568', roughness: 0.9});
    const isLeaf = /leaf|leaves|pine|foliage|grass/i.test(mat.name || '') || /leaf|pine/i.test(mat.map?.name || '') || mat.transparent || mat.alphaMap;
    if (isLeaf) {
     mat.alphaTest = 0.42;
     mat.transparent = false;
     mat.side = T.DoubleSide;
     mat.roughness = 0.86;
     mat.color = new T.Color('#d8e6d0');
    } else {
     mat.roughness = Math.max(mat.roughness ?? 0.85, 0.88);
    }
    mat.needsUpdate = true;
    parts.push({geometry: g, material: mat, isLeaf});
   });
   if(mobile)await Promise.all(parts.map(({material})=>fitFoliageTexture(material.map)));
   return parts;
  };

  const [trees, bush, grass, fern] = await Promise.all([
   loadCanopies(loader,baseUrl,mapUrl,mobile),
   extractParts('Bush_Common.gltf'),
   extractParts('Grass_Common_Short.gltf'),
   extractParts('Fern_1.gltf').catch(()=>null),
  ]);
  return {trees, bush, grass, fern};
 } catch (err) {
  console.warn('[four-continents] Failed to load nature GLTF kits, falling back to procedural:', err);
  return null;
 }
}

export function buildInstancedForests(...args){return finishScenery(buildInstancedForestsSteps(...args));}
export function* buildInstancedForestsSteps(world, sampleHeight, natureKits, contact, landings=[], landColor) {
 const positions = [], cells=new Map();
 const spawns = world.spawnLocations ?? getFourContinentsSpawns(4);
 const stride=Math.ceil((world.maxX-world.minX)/8)+3;
 function tree(x,z,s,grove,young=false,y=sampleHeight(x,z)){
  if(s.height<1.96 || s.height>35 || s.platformMask>.1 || s.streamMask>.35) return;
  if(s.plateauMask>.025 && s.plateauMask<.98) return;
  if(onAccessLane(x,z,7)||onTrail(x,z,s.height,4.5)) return;
  if(world.nodes.some(n=>(x-n.x)**2+(z-n.z)**2<196) || world.oil.some(o=>(x-o.x)**2+(z-o.z)**2<484)) return;
  if(landings.some(p=>(x-p.x)**2+(z-p.z)**2<196) || spawns.some(sp=>(x-sp.x)**2+(z-sp.z)**2<3364)) return;
  if(y<1.55 || Math.max(Math.abs(sampleHeight(x+1.8,z)-y),Math.abs(sampleHeight(x-1.8,z)-y),
    Math.abs(sampleHeight(x,z+1.8)-y),Math.abs(sampleHeight(x,z-1.8)-y))>1.47) return;
  const r=k=>scatter(x,z,k);
  const scale=(young ? .31+.28*r(1) : .64+.72*r(1))*(1-.42*s.snowMask)*(grove ? .84 : 1);
  // A minimum gap keeps saplings from growing through a neighbouring trunk.
  const cell=Math.floor((z-world.minZ)/8)*stride+Math.floor((x-world.minX)/8);
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
   const near=cells.get(cell+j*stride+i);
   if(near && near.some(q=>(q.x-x)**2+(q.z-z)**2<(1.6+1.94*(q.scale+scale))**2))return;
  }
  const patch=fbm(x*.012+41,z*.012,2);
  const broad=s.snowMask<.16 && y<25 && r(2)<(z>0 ? .24 : .04)+Math.max(0,patch-.42)*1.4;
  const variant=broad ? 3 : r(3)<patch*.54 ? 2 : r(4)<.52 ? 1 : 0;
  const width=(broad?1.33:.89)*(.84+r(5)*.26);
  const tint=new T.Color(broad ? (x<0&&z>0?'#eed988':'#d9edac') : z<0?'#c0ded2':'#d9dfbb');
  tint.offsetHSL((r(6)-.5)*.068,0,(r(7)-.5)*.14);
  tint.multiplyScalar(1.16+.61*r(8));
  const p={x,y,z,scale,width,variant,tint,snow:s.snowMask,pitch:(r(9)-.47)*.095,roll:(r(10)-.42)*.11,yaw:r(11)*Math.PI*2};
  if(!cells.has(cell))cells.set(cell,[]);
  cells.get(cell).push(p);
  positions.push(p);
  contact(x,z,(broad?7.4:6.7)*scale,young ? .37 : .49);
  return p;
 }

 for (let z = world.minZ + 40; z < world.maxZ - 40; z += 14.5) {
  yield;
  for (let x = world.minX + 40; x < world.maxX - 40; x += 14.5) {
   const jx = x + (scatter(x, z, 0) - .5) * 15;
   const jz = z + (scatter(x, z, 1) - .5) * 15;
   // Reject submerged sites using the same height check as tree().
   // Avoid evaluating every terrain field at tens of thousands of sea sites.
   const y=sampleHeight(jx,jz);
   if(y<1.55)continue;
   const s=sampleFourContinents(jx,jz);
   if(s.height<1.96 || s.height>35 || (s.snowMask>.75 && scatter(x,z,3)<.71))continue;
   const stand=fbm(jx*.015,jz*.015,3);
   const woodland=s.forestMask>.23 && scatter(x,z,4)<.62+s.forestMask*.62;
   const grove=stand>.71 && scatter(x,z,3)>.25;
   if((!woodland&&!grove)||!tree(jx,jz,s,grove,false,y))continue;
   // Young trees follow sheltered pockets along the edge of a stand.
   if(scatter(x,z,5)<.21+.34*s.forestMask){
    const angle=scatter(x,z,6)*Math.PI*2;
    const count=scatter(x,z,7)>.67?2:1;
    for(let i=0;i<count;i++){
     const d=5.3+3*scatter(x,z,8+i);
     const a=jx+Math.sin(angle+i*1.31)*d,b=jz+Math.cos(angle+i*1.31)*d;
     const height=sampleHeight(a,b);
     if(height>=1.55)tree(a,b,sampleFourContinents(a,b),grove,true,height);
    }
   }
  }
 }
 yield;
 const group=new T.Group();
 group.name='FourContinentsForests';
 if(natureKits?.trees) return {...buildCanopies(natureKits.trees,positions,group,landColor),positions};
 const dummy = new T.Object3D();
 const tint = new T.Color();

 // Headless / fallback procedural pine clusters
 const count = positions.length;
 const trunkGeo = new T.CylinderGeometry(0.45, 0.7, 3.0, 5);
 trunkGeo.translate(0, 1.5, 0);

 const c1 = new T.ConeGeometry(3.4, 5.2, 6).toNonIndexed(); c1.translate(0, 4.4, 0);
 const c2 = new T.ConeGeometry(2.6, 4.6, 6).toNonIndexed(); c2.translate(0, 6.8, 0);
 const c3 = new T.ConeGeometry(1.7, 3.8, 6).toNonIndexed(); c3.translate(0, 9.0, 0);
 const crownGeo = mergeGeometries([c1, c2, c3], false);
 c1.dispose(); c2.dispose(); c3.dispose();

 const trunkMat = new T.MeshStandardMaterial({color: '#4b3e30', roughness: 0.95});
 const crownMat = new T.MeshStandardMaterial({color: '#ffffff', roughness: 0.88});

 const trunks = new T.InstancedMesh(trunkGeo, trunkMat, count);
 const crowns = new T.InstancedMesh(crownGeo, crownMat, count);
 crowns.castShadow = true;
 crowns.receiveShadow = true;

 for (let i = 0; i < count; i++) {
  const p = positions[i];
  dummy.position.set(p.x, p.y - 0.4, p.z);
  dummy.rotation.set(0, (i * 2.399) % (Math.PI * 2), 0);
  dummy.scale.setScalar(p.scale);
  dummy.updateMatrix();
  trunks.setMatrixAt(i, dummy.matrix);
  crowns.setMatrixAt(i, dummy.matrix);
  tint.set('#2a4e26').offsetHSL(((i % 9) - 4) * 0.008, ((i % 5) - 2) * 0.025, ((i % 7) - 3) * 0.022);
  crowns.setColorAt(i, tint);
 }
 trunks.instanceMatrix.needsUpdate = true;
 crowns.instanceMatrix.needsUpdate = true;
 if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;

 group.add(trunks, crowns);
 return {group, treeCount: count};
}

// Non-blocking close-up ground foliage: instanced grass tufts & low bushes across plains & plateaus.
export function buildGroundFoliage(...args){return finishScenery(buildGroundFoliageSteps(...args));}
export function* buildGroundFoliageSteps(world, sampleHeight, natureKits, contact,trees=[]) {
 const group = new T.Group();
 group.name = 'GroundFoliage';
 const spawns = world.spawnLocations ?? getFourContinentsSpawns(4);

 const grassSpots = [];
 const bushSpots = [];
 const fernSpots = [];

 const deposits = [...world.oil, ...world.nodes];
 function patch(x, z, density, nearBase, woodland=false) {
  const random = k => scatter(x,z,k);
  const shrubs = density > .62 && (!nearBase || density > .73);
  const count = woodland ? 4 : (nearBase ? 6 : 3) + Math.floor(random(1) * (shrubs ? 6 : 4));
  const tilt = random(2) * Math.PI, c = Math.cos(tilt), s = Math.sin(tilt);
  const spread = woodland ? 2.7 : nearBase ? 3.4 : 5.1;
  for (let i = 0; i < count; i++) {
   const u = (random(6*i+3) - .5) * 2 * spread;
   const v = (random(6*i+4) - .5) * spread;
   const a = x + u*c - v*s, b = z + u*s + v*c;
   if (spawns.some(sp => campGroundClearance(a-sp.x,b-sp.z,shrubs ? .95 : .35)) ||
       deposits.some(o => (a-o.x)**2 + (b-o.z)**2 < (o.offshore ? 400 : o.tier==='home'?25:72)) ||
       onAccessLane(a,b,1.5)) continue;
   const y = sampleHeight(a,b);
   if (y < 1.65 || y > 26 || onTrail(a,b,y,1.2) ||
     Math.max(Math.abs(sampleHeight(a+.8,b+.8)-y),Math.abs(sampleHeight(a+.8,b-.8)-y)) > .31) continue;
   const bush = shrubs && i < (density > .76 && !woodland ? 3 : 1);
   const fern=woodland && !bush && i<3;
   const scale = (bush ? .56 + random(i+67) * .76 : .28 + random(i+53) * .54) * (nearBase ? .78 : 1);
   (bush ? bushSpots : fern ? fernSpots : grassSpots).push({x:a, y, z:b, scale});
   if (bush) contact(a,b,1.65 + scale,.34);
   else if (i===1) contact(a,b,spread,.16);
  }
 }
 // The lower tier is tied to sheltered sides of mature trees. Avoid the
 // open snowfields, saplings and the interior of clearance zones.
 if(natureKits?.fern)for(const p of trees){
  if(p.snow>.37 || p.scale<.65 || scatter(p.x,p.z,41)<.29)continue;
  const d=1.8+1.7*scatter(p.x,p.z,42),angle=1.6*scatter(p.x,p.z,43);
  patch(p.x+Math.cos(angle)*d,p.z+Math.sin(angle)*d,scatter(p.x,p.z,44),false,true);
 }

 for (let z = world.minZ + 40; z < world.maxZ - 40; z += 23) {
  yield;
  for (let x = world.minX + 40; x < world.maxX - 40; x += 23) {
   const jx = x + (scatter(x,z,7)-.5) * 24;
   const jz = z + (scatter(x,z,8)-.5) * 24;
   const density = fbm(jx * .019 + 2.4, jz * .019 - 3.1, 2);
   if (density < .45) continue;
   const s = sampleFourContinents(jx, jz);
   if (s.height < 1.8 || s.height > 26 || s.snowMask > .35 || s.ridgeMask > .25 || s.platformMask > .1) continue;
   if (s.plateauMask > .04 && s.plateauMask < .97) continue;
   patch(jx,jz,density,false);
  }
 }
 // Short tufts follow the perimeter of the hardstand. No undergrowth on wheel
 // tracks, mineral pads, or on the concrete under a starting building.
 for (const sp of spawns) {
  for (let k=0; k<170; k++) {
   const angle = k * 2.39996 + sp.seat;
   const r = 12 + 51 * scatter(sp.x,sp.z,k) ** 1.5;
   const x = sp.x + Math.cos(angle)*r, z = sp.z + Math.sin(angle)*r;
   const density = fbm(x*.063, z*.063, 2);
   if (density > .35) patch(x,z,density,true);
  }
 }

 const dummy = new T.Object3D();

 const addKitInstances = (spots, parts, fallbackGeo, fallbackColor, kind) => {
  if (!spots.length) return;
  const bush=kind==='Bush_Common',fern=kind==='Fern_1';
  const list = parts?.length
   ? parts
   : [{geometry: fallbackGeo, material: new T.MeshStandardMaterial({color: fallbackColor, roughness: 0.92}), isLeaf: true}];
  for (const part of list) {
   const inst = new T.InstancedMesh(part.geometry, part.material, spots.length);
   part.geometry.computeBoundingBox();
   inst.name=kind;
   shadeVerge(part.material,kind,part.geometry.boundingBox);
   // Thin leaves transmit skylight. Lift back-facing cards at the tips while
   // keeping root shadows and the authored alpha cutout.
   const shade = part.material.onBeforeCompile;
   part.material.onBeforeCompile = shader => {
    shade(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
     totalEmissiveRadiance += diffuseColor.rgb * (${bush || fern ? '.28' : '.56'} + .26*vergeHeight);`);
   };
   part.material.customProgramCacheKey = () => 'cm-'+kind;
   inst.castShadow = false;
   inst.receiveShadow = true;
   for (let i = 0; i < spots.length; i++) {
    const p = spots[i];
    dummy.position.set(p.x, p.y - (bush ? .09 : .04), p.z);
    dummy.rotation.set(0, (i * 1.91) % (Math.PI * 2), 0);
    const breadth = p.scale * (bush ? 1.24 : fern ? 1.04 : 2.1);
    dummy.scale.set(breadth,p.scale,breadth);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
   }
   inst.instanceMatrix.needsUpdate = true;
   group.add(inst);
  }
 };

 const grassFallback = new T.ConeGeometry(0.9, 1.3, 4);
 grassFallback.translate(0, 0.65, 0);
 const bushFallback = new T.DodecahedronGeometry(0.9, 0);
 bushFallback.scale(1.2, 0.72, 1.1);
 bushFallback.translate(0, 0.55, 0);

 yield;
 addKitInstances(grassSpots, natureKits?.grass, grassFallback, '#5c7c3e', 'Grass_Common_Short');
 addKitInstances(bushSpots, natureKits?.bush, bushFallback, '#3d6334', 'Bush_Common');
 addKitInstances(fernSpots, natureKits?.fern, null, null, 'Fern_1');

 return {group, foliageCount: grassSpots.length + bushSpots.length + fernSpots.length};
}
