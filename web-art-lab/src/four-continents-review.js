import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createFourContinentsWorld} from './rts/four-continents.js';
import {makeOilPad,makeCrystalDeposit} from './rts/resource-models.js';
import {ResourceView} from './rts/resource-view.js';
import {StraitView} from './rts/strait-view.js';
import {ROUTES,wildlifePose} from './rts/strait-wildlife.js';
import {initialSalvage} from './rts/reef-harbors.js';
import {CROSSINGS,ROCK_PASSES} from './rts/strait-works.js';
import {createFrontlineSites} from './rts/frontline-sites.js';
import {FrontlineSiteView} from './rts/frontline-site-view.js';
import {terrainElevation} from './rts/terrain-elevation.js';
import {
 buildFourContinentsScene,
 buildTacticalOverlay,
 loadBakedFourContinentsAssets,
 loadNatureGltfKits,
} from './rts/four-continents-scene.js';

const scene = new T.Scene();
scene.background = new T.Color('#9bc0da');
scene.fog = new T.Fog('#9bc0da', 160, 310);

const renderer = new T.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
document.body.append(renderer.domElement);

const camera = new T.PerspectiveCamera(50, innerWidth / innerHeight, 5, 16000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 11;
camera.near=1;camera.updateProjectionMatrix();
controls.maxDistance = 6400;

// Physically balanced PBR lighting for sRGB baked albedo
const hemi = new T.HemisphereLight('#d9eeff', '#2e4429', 0.95);
scene.add(hemi);

const sun = new T.DirectionalLight('#fff2d4', 2.65);
sun.position.set(-25,48,-22).normalize().multiplyScalar(2350);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {left: -2300, right: 2300, top: 2000, bottom: -2000, near: 200, far: 6000});
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.8;
scene.add(sun, sun.target);
const sunVector = sun.position.clone();

const CAMERA_PRESETS = {
 overview: {pos: [0, 2260, 2960], target: [0, 0, -140]},
 center: {pos: [0, 720, 880], target: [0, 0, 0]},
 nw: {pos: [-960, 620, 180], target: [-920, 0, -680]},
 ne: {pos: [920, 660, 180], target: [880, 0, -680]},
 sw: {pos: [-980, 620, 1580], target: [-980, 0, 740]},
 se: {pos: [960, 620, 1560], target: [960, 0, 720]},
 bridge: {pos: [-16, 57, -1042], target: [-82, 23, -1099]},
 coast: {pos: [-632, 71, -448], target: [-683, 10, -526]},
 platform: {pos: [-118, 30, -674], target: [-155, 4, -707]},
 shoal: {pos: [-1161, 19, -256], target: [-1198, 0, -283]},
 pier: {pos: [-51, 12, -1066], target: [-82, 4, -1090]},
 islet: {pos: [-245, 307, -174], target: [-245, 0, -368]},
 south: {pos: [-288, 300, 542], target: [-288, 0, 336]},
 landing: {pos: [-280, 19, -264], target: [-293, 0, -298]},
 deposits: {pos: [-241, 46, -326], target: [-245, 2, -361]},
 abutment: {pos: [-360, 36, -1058], target: [-331, 2.2, -1099]},
 harbor: {pos:[-281,19,-266],target:[-298,2,-291]},
 salvage: {pos:[-49,10,-132],target:[-60,1,-148]},
 span: {pos:[34,43,-1055],target:[13,9,-1099]},
 pass: {pos:[-683,29,-463],target:[-700,6,-512]},
 whale: {pos:[-79,12,3],target:[-82,0,-17],route:0},
 dolphins: {pos:[116,8,-75],target:[113,1,-86],route:1},
 snow: {pos:[856,8,-1385],target:[863,3,-1397],route:3},
 ridge: {pos: [-1194, 140, -733], target: [-1239, 40, -799]},
 snowline: {pos: [901, 155, -1070], target: [888, 20, -1171]},
 sandstone: {pos: [-1468, 242, 1532], target: [-1560, 20, 1310]},
 spires: {pos: [1458, 163, 855], target: [1385, 60, 771]},
 ramp: {pos: [-800, 103, -603], target: [-833, 10, -658]},
 grove: {pos: [-1590, 37, -1320], target: [-1606, 5, -1346]},
 quarry: {pos: [-705, 40, -607], target: [-714.67, 22, -618.67]},
 well: {pos: [-837, 18, -765], target: [-848, 2.2, -776]},
 yard: {pos: [-1004, 37, -618], target: [-1004, 2.2, -638]},
};

let previewStart=0,follow=null,previousPose=null,viewKey;
controls.addEventListener('start',()=>{follow=null;});
function setCamera(key) {
 viewKey=key;previewStart=performance.now();
 const p = CAMERA_PRESETS[key] || CAMERA_PRESETS.overview;
 follow=ROUTES[p.route]??null;
 previousPose=follow?wildlifePose(follow,0):null;
 camera.position.set(...p.pos);
 controls.target.set(...p.target);
 controls.update();
}
const requestedView = new URLSearchParams(location.search).get('view');
const initialView = Object.hasOwn(CAMERA_PRESETS,requestedView) ? requestedView : 'overview';
setCamera(initialView);

let playerCount = 4;
let showOverlay = false;
let world = createFourContinentsWorld(playerCount);
const [bakedAssets, natureKits] = await Promise.all([
 loadBakedFourContinentsAssets('./maps/four-continents'),
 loadNatureGltfKits('./vendor/quaternius-nature-megakit'),
]);
const built = buildFourContinentsScene(world, bakedAssets, natureKits, {marineFog:true});
scene.add(built.root);
const northQuay=built.landings.find(site=>site.z<0);
if(northQuay){
 const {x,z}=northQuay;
 CAMERA_PRESETS.landing={pos:[x+13,19,z+34],target:[x,0,z]};
 if(initialView==='landing') setCamera(initialView);
}
// Use the battle's resource batches, relay LOD and shore art. Demonstrate
// a cut span only on its own camera. There is no simulation or game save.
const resources=new ResourceView(scene),scenery=new StraitView(scene),relays=new FrontlineSiteView(scene);
function depositModel(p,create){
 const model=create(p,world);
 model.position.y=terrainElevation(world,p);
 return model;
}
const pads=world.oil.filter(p=>!p.offshore).map(p=>depositModel(p,makeOilPad));
const ore=world.nodes.map(p=>({root:depositModel(p,makeCrystalDeposit)}));
const preview={world,mapId:world.mapId,time:0,wrecks:initialSalvage(),
 crossings:CROSSINGS.map(b=>({id:b.id,phase:'open'})),
 rockPasses:ROCK_PASSES.map(p=>({id:p.id,phase:'blocked'}))};
preview.frontlineSites=createFrontlineSites(preview);
const frustum=new T.Frustum(),clip=new T.Matrix4(),sphere=new T.Sphere();
function onScreen(p,r){
 sphere.center.set(p.x,p.y??0,p.z);sphere.radius=r;
 return frustum.intersectsSphere(sphere);
}
function updateScenery(){
 preview.time=(performance.now()-previewStart)*.001;
 if(follow){
  const pose=wildlifePose(follow,preview.time);
  for(const point of [camera.position,controls.target]){
   point.x+=pose.x-previousPose.x;point.z+=pose.z-previousPose.z;
  }
  previousPose=pose;
 }
 controls.update();
 // A low grazing view used to submit the full 4 km forest behind a single
 // mooring. Fade distant terrain and water together before the far plane.
 const far=T.MathUtils.clamp(controls.getDistance()*4.1,310,16000);
 if(Math.abs(far-camera.far)>.1){
  camera.far=far;
  camera.updateProjectionMatrix();
 }
 scene.fog.near=far*.43;
 scene.fog.far=far*.96;
 camera.updateMatrixWorld();
 frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 preview.crossings[0].phase=viewKey==='span'?'closed':'open';
 built.updateCrossings(preview.crossings);
 const surface=built.updateCamera(camera);
 const height=camera.position.y;
 scenery.update(preview,{height,onScreen,surface});
 relays.update(preview,null,p=>onScreen(p,32),height);
 for(const pad of pads)pad.visible=height<620 && onScreen(pad.position,4);
 for(const {root}of ore)root.visible=height<620 && onScreen(root.position,5);
 resources.update(pads,ore);
}
previewStart=performance.now();

let overlay = buildTacticalOverlay(world, playerCount);
overlay.visible = showOverlay;
scene.add(overlay);

function rebuildOverlay() {
 if (overlay) {
  scene.remove(overlay);
  overlay.traverse(o => {
   if (o.geometry) o.geometry.dispose();
   if (o.material) o.material.dispose();
  });
 }
 world = createFourContinentsWorld(playerCount);
 overlay = buildTacticalOverlay(world, playerCount);
 overlay.visible = showOverlay;
 scene.add(overlay);
 updateStatus();
}

const statusEl = document.querySelector('#status');
function updateStatus() {
 const {width, depth, detailTiles, terrainChunks, treeCount, rockCount, source} = built.stats;
 const {calls, triangles} = renderer.info.render;
 const detail=built.root.getObjectByName('FourContinentsTerrainDetail');
 const layer=detail.visible?detail:built.root.getObjectByName('FourContinentsTerrainChunks');
 const tiles=layer.children.filter(o=>o.visible).length+'/'+(detail.visible?detailTiles:terrainChunks);
 statusEl.textContent =
  `${width}×${depth} m · ${source} · ${tiles} 个地形分块 · 树木 ${treeCount.toLocaleString()} 棵 · 岩石 ${rockCount.toLocaleString()} 组 · ` +
  `当前帧 ${triangles.toLocaleString()} 个三角面 / ${calls} 次绘制`;
}

document.querySelectorAll('#spawn-buttons button[data-count]').forEach(btn => {
 btn.addEventListener('click', () => {
  playerCount = Number(btn.dataset.count);
  document.querySelectorAll('#spawn-buttons button[data-count]').forEach(b => b.classList.toggle('active', b === btn));
  rebuildOverlay();
 });
});

const toggleBtn = document.querySelector('#toggle-overlay');
toggleBtn.addEventListener('click', () => {
 showOverlay = !showOverlay;
 overlay.visible = showOverlay;
 toggleBtn.classList.toggle('active', showOverlay);
 toggleBtn.textContent = `战术标注：${showOverlay ? '开' : '关'}`;
});

document.querySelectorAll('#camera-buttons button[data-cam]').forEach(btn => {
 btn.classList.toggle('active', btn.dataset.cam === initialView);
 if(btn.dataset.cam===initialView && matchMedia('(max-width: 730px)').matches)
  btn.scrollIntoView({block:'nearest',inline:'center'});
 btn.addEventListener('click', () => {
  document.querySelectorAll('#camera-buttons button[data-cam]').forEach(b => b.classList.toggle('active', b === btn));
  btn.scrollIntoView({block:'nearest',inline:'nearest'});
  setCamera(btn.dataset.cam);
 });
});

function resize() {
 renderer.setSize(innerWidth, innerHeight);
 camera.aspect = innerWidth / innerHeight;
 camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

let lastCalls = -1, lastTriangles = -1;
renderer.setAnimationLoop(() => {
 updateScenery();
 const span = Math.min(2450, Math.max(95, controls.getDistance()*1.1));
 sun.target.position.copy(controls.target);
 sun.position.copy(controls.target).add(sunVector);
 Object.assign(sun.shadow.camera, {left:-span,right:span,top:span,bottom:-span});
 sun.shadow.normalBias = Math.min(.8, span/1900);
 sun.shadow.bias = -Math.min(.0004,span*.00000017);
 sun.shadow.camera.updateProjectionMatrix();
 renderer.render(scene, camera);
 const {calls, triangles} = renderer.info.render;
 if (calls!==lastCalls || triangles!==lastTriangles) {
  updateStatus();
  lastCalls=calls;
  lastTriangles=triangles;
 }
});
