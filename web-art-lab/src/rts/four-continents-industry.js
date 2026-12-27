// Metre-scale parts from tools/blender/build_cangming_industry.py. Only the
// editable Blender scene uses the assembly offsets. Place the local meshes on
// the same bridge stations used for ground vehicles and terrain clearing.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {BRIDGES, BRIDGE_GAP_HALF_LENGTH, FOUR_CONTINENTS, OFFSHORE_PLATFORMS, bridgeHeightAt, bridgeProfile} from './four-continents.js';

// The drain lip reaches 0.665 m from the centre of the return.
export const WINGWALL_OFFSET=.84;

export async function loadIndustryKit(baseUrl = './maps/four-continents') {
 if (typeof document === 'undefined') return null;
 try {
  const {scene} = await new GLTFLoader().loadAsync(baseUrl + '/industry.glb');
  const kit = {};
  for (const name of ['Portal', 'Pier', 'Island', 'Wingwall', 'WellBase', 'OreBase', 'Landing']) {
   const mesh = scene.getObjectByName(name);
   if (!mesh?.isMesh || !mesh.geometry.attributes.color) throw new Error('Missing painted mesh ' + name);
   mesh.material.side = T.FrontSide;
   kit[name] = mesh;
  }
  finishIslandDeck(kit.Island.material);
  return kit;
 } catch (err) {
  console.warn('[four-continents] Industrial kit unavailable, using basic spans and pads', err);
  return null;
 }
}

// Cut sealed panel joints only into the concrete work surface. Paint and
// machinery sit above it and keep the finish authored in Blender.
function finishIslandDeck(material) {
 material.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader
   .replace('#include <common>', `#include <common>
    varying vec3 vIslandLocal;`)
   .replace('#include <begin_vertex>', `#include <begin_vertex>
    vIslandLocal = position;`);
  shader.fragmentShader = shader.fragmentShader
   .replace('#include <common>', `#include <common>
    varying vec3 vIslandLocal;`)
   .replace('#include <color_fragment>', `#include <color_fragment>
    vec2 slab = vIslandLocal.xz + vec2(1.4, 1.1);
    vec2 line = abs(mod(slab + vec2(1.4,1.1), vec2(2.8,2.2)) - vec2(1.4,1.1));
    float pixelWidth = max(.01, length(fwidth(slab)));
    float joint = 1.0 - smoothstep(.014, .014+pixelWidth, min(line.x,line.y));
    float aa = 1.0 - smoothstep(.055, .33, pixelWidth);
    float concrete = 1.0 - step(.01, abs(vIslandLocal.y-2.2));
    vec3 h = fract(floor(slab.xyx*12.0)*vec3(.1031,.1030,.0973));
    h += dot(h, h.yzx + 33.33);
    float speckle = fract((h.x+h.y)*h.z)-.5;
    diffuseColor.rgb *= 1.0 + concrete * aa * (speckle*.14-joint*.28);
   `);
 };
}

function addInstances(root, name, part, matrices, colors) {
 if (!matrices.length) return;
 const batch = new T.InstancedMesh(part.geometry, part.material, matrices.length);
 batch.name = name;
 batch.castShadow = batch.receiveShadow = true;
 matrices.forEach((m, i) => {
  batch.setMatrixAt(i, m);
  if (colors) batch.setColorAt(i, colors[i]);
 });
 batch.computeBoundingSphere();
 root.add(batch);
}

function boxBatch(root, name) {
 const matrices = [], colors = [];
 return {
  add(matrix, color) {
   matrices.push(matrix);
   colors.push(new T.Color(color));
  },
  finish() {
   const part = {
    geometry: new T.BoxGeometry(),
    material: new T.MeshStandardMaterial({roughness: .71, metalness: .15}),
   };
   addInstances(root, name, part, matrices, colors);
  },
 };
}

function roadMaterial() {
 const mat = new T.MeshStandardMaterial({color: '#737a77', roughness: .92});
 // World-metre paint, expansion cuts and wheel wear. Filter the markings
 // before they become thinner than a pixel in the strategic overview.
 mat.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader
   .replace('#include <common>', `#include <common>
    attribute vec3 roadStation;
    varying vec3 vRoadStation;`)
   .replace('#include <begin_vertex>', `#include <begin_vertex>
    vRoadStation = roadStation;`);
  shader.fragmentShader = shader.fragmentShader
   .replace('#include <common>', `#include <common>
    varying vec3 vRoadStation;
    float aggregate(vec2 p) {
     vec3 h = fract(p.xyx * vec3(.1031, .1030, .0973));
     h += dot(h, h.yzx + 33.33);
     return fract((h.x + h.y) * h.z);
    }`)
   .replace('#include <color_fragment>', `#include <color_fragment>
    vec2 metres = vRoadStation.xy;
    float x = abs(metres.x), lane = (vRoadStation.z - 1.45) * .5;
    float aa = max(fwidth(metres.x), .014), ay = max(fwidth(metres.y), .014);
    float fade = 1.0 - smoothstep(.30, 1.35, max(aa, ay));
    float seam = abs(mod(metres.y + 16.0, 32.0) - 16.0);
    float rut = abs(abs(mod(x, lane) - lane * .5) - .86);
    float grain = aggregate(floor(metres * 11.0));
    float wear = exp(-rut * rut * 9.0);
    diffuseColor.rgb *= .99 + (grain - .5) * .22 * (1.0 - smoothstep(.03,.21,max(aa,ay))) - wear * .13 * fade;
    float shoulder = 1.0 - smoothstep(.11, .11+aa, abs(x - lane*2.0));
    float dash = (1.0 - smoothstep(.08, .08+aa, abs(x-lane))) *
                 (1.0 - smoothstep(2.0, 2.0+ay, abs(mod(metres.y, 10.0) - 5.0)));
    float divider = 1.0 - smoothstep(.09, .09+aa, abs(x-.19));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72,.73,.65), max(shoulder,dash) * fade * .82);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.89,.55,.095), divider * fade);
    diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(.055,.055+ay,seam)) * .55 * fade;
   `);
 };
 return mat;
}

// A shallow gravel apron follows the heightfield outside each abutment. Station
// zero is the end of the asphalt. Tuck the first row under it to close the seam.
function approachGeometry(axis, half, end, direction, run, sampleHeight) {
 const g = new T.PlaneGeometry(2*half+8, run+1, 12, Math.ceil(run/2)).rotateX(-Math.PI/2);
 const p = g.attributes.position, stations = [], point = new T.Vector3();
 for (let i = 0; i < p.count; i++) {
  const x = p.getX(i), distance = direction*p.getZ(i) + (run-1)/2;
  point.set(x, 0, end + direction*distance).applyMatrix4(axis);
  p.setXYZ(i, point.x, sampleHeight(point.x, point.z) + .035, point.z);
  stations.push(x, distance, half, run);
 }
 g.setAttribute('approach', new T.Float32BufferAttribute(stations, 4));
 g.computeVertexNormals();
 return g;
}

function approachMaterial() {
 const mat = new T.MeshStandardMaterial({
  roughness: .98, transparent: true, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
 });
 mat.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader
   .replace('#include <common>', `#include <common>
    attribute vec4 approach;
    varying vec4 vApproach;
    varying vec2 vGroundXZ;`)
   .replace('#include <begin_vertex>', `#include <begin_vertex>
    vApproach = approach;
    vGroundXZ = position.xz;`);
  shader.fragmentShader = shader.fragmentShader
   .replace('#include <common>', `#include <common>
    varying vec4 vApproach;
    varying vec2 vGroundXZ;
    float chip(vec2 p) {
     vec3 h = fract(p.xyx * vec3(.1031,.1030,.0973));
     h += dot(h, h.yzx + 33.33);
     return fract((h.x+h.y)*h.z);
    }
    float grit(vec2 p) {
     vec2 i = floor(p), f = fract(p);
     f = f*f*(3.0-2.0*f);
     return mix(mix(chip(i), chip(i+vec2(1,0)), f.x),
                mix(chip(i+vec2(0,1)), chip(i+vec2(1,1)), f.x), f.y);
    }`)
   .replace('#include <color_fragment>', `#include <color_fragment>
    vec2 p = vApproach.xy;
    float t = clamp(p.y/vApproach.w, 0.0, 1.0);
    float width = mix(vApproach.z, 5.4, smoothstep(.16,.92,t));
    float aa = max(.012,length(fwidth(p)));
    float dirt = grit(vGroundXZ*.54)-.5;
    float stones = (grit(vGroundXZ*3.6)-.5)*(1.0-smoothstep(.16,.72,aa));
    float grain = (chip(floor(vGroundXZ*9.0))-.5)*(1.0-smoothstep(.045,.29,aa));
    float bend = t*(1.85*sin(p.y*.093)+.52*sin(p.y*.34));
    float edge = abs(p.x+bend)-width + dirt*2.1 + stones*1.4;
    float shoulder = smoothstep(-1.4,.3,edge);
    float apron = 1.0-smoothstep(.08,.53,t+dirt*.13);
    float track = abs(p.x+bend) - mix((vApproach.z-1.45)*.25, 1.92, t);
    float rut = 1.0-smoothstep(.12,.36+aa,abs(abs(track)-.86)+stones*.13);
    // The outer pair of lanes leaves shallower tracks in the coarse shoulder.
    float outer = abs(abs(p.x)-(vApproach.z-1.45)*.75*(1.0-.78*t*t));
    rut += .52*apron*(1.0-smoothstep(.12,.36+aa,abs(outer-.86)+stones*.13));
    rut *= 1.0-smoothstep(.36,1.6,aa);
    float drain = (1.-smoothstep(.14,.56+aa,abs(edge+1.06)))*apron;
    float chips = smoothstep(.08,.31,stones+grain*.4)*shoulder;
    vec3 soil = mix(vec3(.33,.252,.157),vec3(.214,.213,.188),apron);
    soil = mix(soil,vec3(.29,.267,.223),shoulder*.85);
    diffuseColor.rgb = soil * (1.+dirt*.43+stones*(.32+shoulder)+grain*.4+chips*.58-rut*.33-drain*.25);
    diffuseColor.a *= (1.-smoothstep(-.43,2.25,edge))
        * (1.-smoothstep(.31,1.,t+dirt*.25+stones*.18-rut*.23))
        * (1.-smoothstep(.84,1.,t))*smoothstep(-1.,-.1,p.y);
   `);
 };
 return mat;
}

// The regional clones and the reflection pass share the small road index
// buffer. Remove only the affected triangles without another deck draw call.
// Instance batches for cut railings have their own visibility in both LODs.
export function bindBridgeSpans(root,bridges) {
 const deck=bridges.getObjectByName('BridgeRoadSurface');
 const index=deck.geometry.index;
 const pieces=deck.userData.spanCuts.map(({id,offset,count})=>{
  const rails=[];
  root.traverse(o=>{if(o.name==='SpanSteel_'+id)rails.push(o);});
  return {id,offset,indices:index.array.slice(offset,offset+count),rails,closed:false};
 });
 bridges.userData.spanRevision=0;
 return states=>{
  for(const piece of pieces){
   const phase=states?.find(s=>s.id===piece.id)?.phase;
   const closed=phase==='closed'||phase==='repairing';
   if(closed===piece.closed)continue;
   piece.closed=closed;
   for(const rail of piece.rails)rail.visible=!closed;
   if(closed)index.array.fill(piece.indices[0],piece.offset,piece.offset+piece.indices.length);
   else index.array.set(piece.indices,piece.offset);
   index.needsUpdate=true;
   bridges.userData.spanRevision++;
  }
 };
}

export function buildSeaBridges(kit = null, sampleHeight = () => FOUR_CONTINENTS.plainsHeight) {
 const group = new T.Group();
 group.name = 'FourContinentsBridges';
 const steel = boxBatch(group, 'RailingsAndStays');
 const decks = [], portals = [], piers = [], approaches = [], returns = [];
 const cuts = [], gap = BRIDGE_GAP_HALF_LENGTH;
 let indexCount = 0;
 for (const b of BRIDGES) {
  const {length, extension, ramp, top, approach} = bridgeProfile(b);
  const half = b.width / 2, first = -extension, last = length + extension;
  const axis = new T.Matrix4().makeRotationY(Math.atan2(b.x2 - b.x1, b.z2 - b.z1));
  axis.setPosition(b.x1, 0, b.z1);
  const at = (x, y, z) => axis.clone().multiply(new T.Matrix4().makeTranslation(x, y, z));
  const mid = length/2, cut = b.full ? boxBatch(group,'SpanSteel_'+b.id) : null;
  const rails = z => cut && z>=mid-gap && z<mid+gap ? cut : steel;
  const box = (x, y, z, w, h, d, color) => rails(z).add(at(x, y, z).scale(new T.Vector3(w, h, d)), color);
  const height = z => bridgeHeightAt(b, z);
  // Shear instead of rotating the slab: both end faces remain vertical so
  // there is neither a gap nor a step at the ramp-to-deck joints.
  const stations = [first, first+ramp, ...(b.full?[mid-gap,mid+gap]:[]), last-ramp, last];
  for (let i = 0; i < stations.length - 1; i++) {
   const a = stations[i], end = stations[i+1], span = end-a;
   const g = new T.BoxGeometry(b.width, 1.2, span);
   const p = g.attributes.position, road = [];
   for (let j = 0; j < p.count; j++) {
    const station = p.getZ(j) + (a+end)/2;
    p.setXYZ(j, p.getX(j), p.getY(j) - .6 + height(station), station);
    road.push(p.getX(j), station-first, half);
   }
   g.setAttribute('roadStation', new T.Float32BufferAttribute(road, 3));
   g.computeVertexNormals();
   if (b.full && i===2) cuts.push({id:b.id, offset:indexCount, count:g.index.count});
   indexCount += g.index.count;
   decks.push(g.applyMatrix4(axis));
   const dy = height(end)-height(a);
   for (const side of [-1, 1]) {
    const edge = side*(half-.46);
    const strip = (x, y, w, h, color) => {
     const local = new T.Matrix4().set(w,0,0,x, 0,h,dy,(height(a)+height(end))/2+y, 0,0,span,(a+end)/2, 0,0,0,1);
     rails((a+end)/2).add(axis.clone().multiply(local), color);
    };
    strip(edge, .15, .93, .31, '#bdbeae');
    strip(edge, .76, .21, .18, '#6e8684');
    strip(edge, 1.34, .28, .21, '#386060');
    strip(side*(half-.17), -.81, .51, .52, '#3a545b');
    const count = Math.ceil(span / 5);
    for (let j = 0; j < count; j++) {
     const z = a + span * j / count;
     box(edge, height(z)+.82, z, .24, 1.22, .24, '#465b60');
     if (j % 3 === 0) box(edge, height(z)+1.48, z, .35, .12, .48, '#ebb650');
    }
   }
  }
  for (const end of [first, last]) {
   // The islet oil well sits only twenty metres beyond the east abutment.
   const run = b.id === 'sw-islet-bridge' && end === last ? 15 : approach+(b.full?26:10);
   const direction=end===first?-1:1;
   approaches.push(approachGeometry(axis, half, end, direction, run, sampleHeight));
   for (const side of [-1, 1]) {
    const x = side * (half-.46);
    box(x, height(end)+.51, end, 1.15, 1.43, 2.55, '#889592');
    box(x, height(end)+1.27, end, 1.2, .16, 2.66, '#e7b24e');
    if (kit?.Wingwall) {
     const base=at(side*(half+WINGWALL_OFFSET),height(end),end);
     if(direction<0) base.multiply(new T.Matrix4().makeRotationY(Math.PI));
     returns.push(base);
    }
   }
  }
  // Buttress blocks anchor the approaches. Slender light standards alternate
  // sides to avoid a double fence across the player's north-facing camera.
  for (const z of [first+ramp*.55, last-ramp*.55]) {
   box(0, height(z)-6, z, b.width-.65, 9.5, 4, '#7c8984');
  }
  const lights = Math.ceil((last-first) / 38);
  for (let j = 0; j < lights; j++) {
   const side = j % 2 ? 1 : -1;
   const z = first+(j+.5)*(last-first)/lights;
   const x = side*(half-.45), y = height(z);
   box(x, y+2.84, z, .155, 5.32, .155, '#384c51');
   box(x-side*.67, y+5.48, z, 1.55, .15, .17, '#384c51');
   box(x-side*1.48, y+5.45, z, .86, .24, .44, '#eae1b4');
  }
  const supports = b.full ? [1/6, 1/3, 2/3, 5/6] : [.3,.57,.82];
  for (const fraction of supports) {
   const z = length*fraction;
   if (kit) piers.push(at(0, top, z).scale(new T.Vector3(b.width/20, top/12, 1)));
   else box(0, top-14, z, b.width*.8, 26, 4, '#7e8c86');
   if (!b.full || (fraction !== 1/3 && fraction !== 2/3)) continue;
   if (kit) portals.push(at(0, top, z));
   for (const side of [-1,1]) {
    if (!kit) box(side*10, top+17, z, 2.2, 36, 3.45, '#cccfc0');
    for (const direction of [-1, 1]) {
     const reach = Math.min(84, length*.15, length/6-gap-2);
     for (let i=0; i<7; i++) {
      const from = new T.Vector3(side*8.3, top+23+i*1.8, z+direction*2.02);
      const to = new T.Vector3(side*(half-.46), top+.35, z+direction*reach*(i+2)/8);
      const delta = to.clone().sub(from);
      const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0), delta.clone().normalize());
      const cable = new T.Matrix4().compose(from.lerp(to,.5), q, new T.Vector3(.19, delta.length(), .19));
      steel.add(axis.clone().multiply(cable), '#c8d0c8');
      box(to.x, top+.75, to.z, .6, 1, 1.18, '#426566');
     }
    }
   }
  }
  cut?.finish();
 }

 const deck = new T.Mesh(mergeGeometries(decks), roadMaterial());
 deck.userData.spanCuts = cuts;
 decks.forEach(g => g.dispose());
 deck.name = 'BridgeRoadSurface';
 deck.receiveShadow = deck.castShadow = true;
 group.add(deck);
 const gravel = new T.Mesh(mergeGeometries(approaches), approachMaterial());
 approaches.forEach(g => g.dispose());
 gravel.name = 'BridgeApproaches';
 gravel.receiveShadow = true;
 gravel.raycast = () => {};
 group.add(gravel);
 steel.finish();
 if (kit) {
  addInstances(group, 'BridgeWingwalls', kit.Wingwall, returns);
  addInstances(group, 'CablePortals', kit.Portal, portals);
  addInstances(group, 'BridgePiers', kit.Pier, piers);
 }
 return group;
}

export function buildOffshorePlatforms(kit = null) {
 const group = new T.Group();
 group.name = 'OffshoreOilPlatforms';
 const part = kit?.Island ?? {
  geometry: new T.CylinderGeometry(15, 15.35, 3, 8).translate(0, .7, 0),
  material: new T.MeshStandardMaterial({color: '#919f98', roughness: .81}),
 };
 const placements = OFFSHORE_PLATFORMS.map(p => {
  const matrix = new T.Matrix4().makeRotationY(Math.PI*.5 - p.rampAngle);
  return matrix.setPosition(p.x, 0, p.z);
 });
 addInstances(group, 'OilIslandDecks', part, placements);
 return group;
}
