// Four Continents Archipelago ("沧溟四洲") — 4096×3416m epic macro scale (8m logic grid).
// 512×427 = 218,624 cells (still below navigation.js 262,144 fixed typed-buffer limit!).
// Continents, straits, bays & mountain ranges scale up 2.67× while bridges (18–20m),
// oil pads (24m), streams, trees, and naval fleets remain true-to-life military scale.
// Local copy of TERRAIN enum values avoids circular ESM import with maps.js (which imports FOUR_CONTINENTS).
import {gridRuns,gridTopology} from './four-continents-grid.js';
const TERRAIN = Object.freeze({LAND: 0, WATER: 1, ROCK: 2, BRIDGE: 3, LAVA: 4});

const S = 4096 / 1536; // ~2.6667 macro geography scale factor

export const FOUR_CONTINENTS = Object.freeze({
 id: 'four-continents',
 generation: 6,
 topologyVersion: 2,
 layoutRevision: 6,
 maxPlayers: 16,
 recommendedPlayers: [4,8,16],
 name: '沧溟四洲',
 subtitle: '4km 级史诗海陆空战区 · 四大洲跨海争夺',
 description: '四大洲环绕十字深水海峡，支持 2 至 16 方作战。工程单位可在桥头临时断桥、抢修，也可炸开侧坡岩堆。中立礁站提供预警与船台维修，渡工和归澜可打捞沉船。',
 width: 4096,
 depth: 3416,
 cellSize: 8,
 naval: true,
 waterLevel: 0,
 plainsHeight: 2.2,
 highGroundHeight: 22.0, // Dramatic ~20m cliff mesas at 4km strategic altitude (logical tier T1)
 palette: {
  ground: '#849a58',
  groundAlt: '#9fb068',
  sand: '#e8deb6',
  waterShallow: '#2da59e',
  waterDeep: '#0d263e',
  water: '#164c66',
  rock: '#827f75',
  snow: '#e6eef4',
  road: '#b7a983',
  vegetation: '#2d522a',
  accent: '#d6b261',
 },
});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) => {
 const t = clamp((x - e0) / (e1 - e0), 0, 1);
 return t * t * (3 - 2 * t);
};

function hash2(ix, iz) {
 const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
 return n - Math.floor(n);
}
function valueNoise(x, z) {
 const ix = Math.floor(x), iz = Math.floor(z);
 const fx = x - ix, fz = z - iz;
 const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
 const a = hash2(ix, iz), b = hash2(ix + 1, iz);
 const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
 return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
export function fbm(x, z, octaves = 4) {
 let sum = 0, amp = 0.5, freq = 1, norm = 0;
 for (let i = 0; i < octaves; i++) {
  sum += valueNoise(x * freq, z * freq) * amp;
  norm += amp;
  amp *= 0.5;
  freq *= 2.04;
 }
 return sum / norm;
}

export function ridgedFbm(x, z, octaves = 4) {
 let sum = 0, amp = 0.56, freq = 1, norm = 0, weight = 1;
 for (let i = 0; i < octaves; i++) {
  let n = 1 - Math.abs(valueNoise(x * freq, z * freq) * 2 - 1);
  n = n * n * weight;
  weight = clamp(n * 1.9, 0.18, 1.0);
  sum += n * amp;
  norm += amp;
  amp *= 0.48;
  freq *= 2.15;
 }
 return sum / norm;
}

function ellipseMask(x, z, cx, cz, rx, rz, angle = 0) {
 const dx = x - cx, dz = z - cz;
 const ca = Math.cos(angle), sa = Math.sin(angle);
 const lx = dx * ca + dz * sa;
 const lz = -dx * sa + dz * ca;
 return Math.hypot(lx / rx, lz / rz);
}

function segmentDistance(x, z, x1, z1, x2, z2) {
 const dx = x2 - x1, dz = z2 - z1;
 const len2 = dx * dx + dz * dz;
 const t = len2 > 1e-6 ? clamp(((x - x1) * dx + (z - z1) * dz) / len2, 0, 1) : 0;
 return {dist: Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t)), t};
}

// Helper to scale base reference macro coordinates cleanly to 4096×3416m
const scaleLobe = ([cx, cz, rx, rz, ang, w]) => [cx * S, cz * S, rx * S, rz * S, ang, w];

const LAND_LOBES = [
 // NW Continent
 [-385, -255, 205, 152, -0.25, 1.0],
 [-540, -148, 138, 68, -0.62, 0.95],
 [-628, -68, 86, 36, -0.72, 0.90],
 [-208, -295, 132, 108, 0.14, 0.95],
 [-148, -402, 88, 52, -0.08, 0.92],
 [-465, -405, 118, 64, 0.42, 0.90],
 [-525, -478, 72, 34, 0.15, 0.85],
 // NE Continent + sweeping eastern double-arc archipelago
 [318, -255, 215, 158, 0.16, 1.0],
 [285, -470, 195, 92, -0.05, 0.97],
 [505, -372, 132, 74, 0.38, 0.93],
 [162, -395, 94, 58, -0.18, 0.92],
 [248, -102, 132, 88, 0.22, 0.94],
 [538, -172, 122, 66, 0.58, 0.90],
 [618, -95, 58, 22, 0.92, 0.86],
 [658, -12, 54, 19, 1.25, 0.86],
 [682, 78, 48, 17, 1.48, 0.85],
 [688, 162, 36, 16, 1.38, 0.83],
 [652, 232, 28, 15, 1.05, 0.81],
 [598, -24, 34, 15, 1.15, 0.80],
 // SW Continent
 [-410, 285, 202, 162, 0.18, 1.0],
 [-552, 435, 152, 98, -0.38, 0.96],
 [-255, 198, 108, 66, -0.25, 0.93],
 [-518, 152, 82, 68, 0.42, 0.92],
 [-318, 405, 112, 74, 0.12, 0.90],
 // SE Continent
 [375, 275, 208, 172, -0.14, 1.0],
 [258, 158, 112, 86, 0.18, 0.94],
 [488, 408, 128, 92, -0.36, 0.93],
 [228, 402, 112, 82, 0.14, 0.92],
 // Contested Strait & Outer Archipelago Islets
 [-92, -138, 46, 26, -0.38, 0.91],
 [-108, 126, 48, 26, 0.24, 0.91],
 [-335, 558, 44, 23, 0.08, 0.87],
 [610, 455, 46, 24, -0.45, 0.87],
 [-585, -495, 42, 21, 0.22, 0.83],
 [-355, -545, 52, 18, -0.08, 0.83],
 [-218, 538, 24, 13, -0.2, 0.80],
 [-425, 565, 22, 12, 0.3, 0.80],
 [545, 518, 26, 14, 0.4, 0.80],
 [652, 385, 28, 14, 1.1, 0.80],
 [-648, -345, 26, 14, -0.5, 0.80],
 [-72, -172, 18, 11, 0.2, 0.78],
 [-142, 155, 18, 11, -0.3, 0.78],
].map(scaleLobe);

const BAY_CARVERS = [
 [-245, -128, 96, 66, 0.24, 0.92],
 [-488, -285, 56, 38, -0.4, 0.55],
 [172, -248, 94, 66, -0.14, 0.88],
 [382, -40, 98, 62, 0.1, 0.90],
 [590, -108, 48, 72, 0.45, 0.72],
 [-365, 485, 126, 76, -0.08, 0.96],
 [152, 278, 94, 78, 0.14, 0.90],
 [310, 512, 102, 66, 0.1, 0.88],
 [0, 0, 128, 118, 0, 1.0],
 [0, -255, 94, 122, 0, 0.96],
 [0, 265, 118, 148, 0, 0.96],
 [-335, 15, 144, 92, -0.15, 0.94],
 [405, 15, 108, 82, 0.1, 0.94],
].map(scaleLobe);

const scaleRamp = r => ({x1: r.x1 * S, z1: r.z1 * S, x2: r.x2 * S, z2: r.z2 * S, width: 28});

export const PLATEAUS = Object.freeze([
 {
  id: 'nw-mesa', continent: 'NW',
  cx: -252 * S, cz: -248 * S, rx: 74 * S, rz: 58 * S, angle: -0.12,
  ramps: [
   {x1: -322, z1: -248, x2: -282, z2: -248},
   {x1: -266, z1: -183, x2: -255, z2: -216},
   {x1: -182, z1: -262, x2: -214, z2: -256},
  ].map(scaleRamp),
 },
 {
  id: 'ne-north-mesa', continent: 'NE',
  cx: 392 * S, cz: -292 * S, rx: 64 * S, rz: 46 * S, angle: 0.1,
  ramps: [
   {x1: 326, z1: -292, x2: 358, z2: -292},
   {x1: 396, z1: -244, x2: 394, z2: -268},
  ].map(scaleRamp),
 },
 {
  id: 'ne-south-mesa', continent: 'NE',
  cx: 282 * S, cz: -135 * S, rx: 86 * S, rz: 48 * S, angle: -0.16,
  ramps: [
   {x1: 280, z1: -188, x2: 280, z2: -158},
   {x1: 196, z1: -125, x2: 232, z2: -130},
   {x1: 368, z1: -145, x2: 332, z2: -140},
  ].map(scaleRamp),
 },
 {
  id: 'sw-north-mesa', continent: 'SW',
  cx: -385 * S, cz: 175 * S, rx: 78 * S, rz: 42 * S, angle: 0.08,
  ramps: [
   {x1: -385, z1: 222, x2: -385, z2: 195},
   {x1: -306, z1: 178, x2: -340, z2: 176},
  ].map(scaleRamp),
 },
 {
  id: 'sw-west-mesa', continent: 'SW',
  cx: -522 * S, cz: 305 * S, rx: 48 * S, rz: 68 * S, angle: -0.22,
  ramps: [
   {x1: -470, z1: 305, x2: -496, z2: 305},
   {x1: -535, z1: 376, x2: -528, z2: 344},
  ].map(scaleRamp),
 },
 {
  id: 'se-east-mesa', continent: 'SE',
  cx: 392 * S, cz: 315 * S, rx: 68 * S, rz: 54 * S, angle: 0.25,
  ramps: [
   {x1: 322, z1: 305, x2: 356, z2: 310},
   {x1: 385, z1: 256, x2: 388, z2: 286},
   {x1: 388, z1: 374, x2: 390, z2: 344},
  ].map(scaleRamp),
 },
]);

export const MOUNTAIN_RIDGES = Object.freeze([
 {id: 'nw-spine', x1: -570 * S, z1: -162 * S, x2: -405 * S, z2: -395 * S, halfWidth: 50 * S, peak: 66.0},
 {id: 'nw-spur', x1: -495 * S, z1: -275 * S, x2: -565 * S, z2: -345 * S, halfWidth: 30 * S, peak: 40.0},
 {id: 'ne-north-peak', x1: 235 * S, z1: -445 * S, x2: 378 * S, z2: -485 * S, halfWidth: 46 * S, peak: 58.0},
 {id: 'ne-spur', x1: 320 * S, z1: -468 * S, x2: 355 * S, z2: -405 * S, halfWidth: 28 * S, peak: 34.0},
 {id: 'sw-corner-spine', x1: -660 * S, z1: 445 * S, x2: -508 * S, z2: 542 * S, halfWidth: 48 * S, peak: 62.0},
 {id: 'se-east-spine', x1: 498 * S, z1: 152 * S, x2: 532 * S, z2: 430 * S, halfWidth: 50 * S, peak: 66.0},
 {id: 'se-spur', x1: 515 * S, z1: 295 * S, x2: 575 * S, z2: 345 * S, halfWidth: 30 * S, peak: 38.0},
]);

// Removed artificial straight inland stream lines; natural terrain valleys come from hydraulic erosion.
const INLAND_STREAMS = [];

// True-to-life 20m wide high-clearance sea bridges (slender silver threads at 4km scale!)
export const BRIDGE_GAP_HALF_LENGTH=16;
export const BRIDGES = Object.freeze([
 {id: 'north-bridge', label: '北跨海大桥', x1: -102 * S, z1: -412 * S, x2: 112 * S, z2: -412 * S, width: 20, full: true},
 {id: 'west-bridge', label: '西跨海大桥', x1: -614 * S, z1: -72 * S, x2: -528 * S, z2: 122 * S, width: 20, full: true},
 {id: 'east-bridge', label: '东跨海大桥', x1: 238 * S, z1: -32 * S, x2: 266 * S, z2: 102 * S, width: 20, full: true},
 {id: 'sw-islet-bridge', label: '西南礁引桥', x1: -214 * S, z1: 168 * S, x2: -126 * S, z2: 132 * S, width: 18, full: false},
]);

// Stations are measured along the deck from (x1,z1); negative stations are on
// the approach. Vehicles, bridge meshes and the planting exclusion use this axis.
export function bridgeProfile(b) {
 const length = Math.hypot(b.x2 - b.x1, b.z2 - b.z1);
 return {length, extension: b.full ? 52 : 12, ramp: b.full ? 64 : 34, top: b.full ? 12 : 7, approach: 40};
}

export function bridgeHeightAt(b, along) {
 const {length, extension, ramp, top} = bridgeProfile(b);
 const rise = clamp((Math.min(along, length - along) + extension) / ramp, 0, 1);
 return FOUR_CONTINENTS.plainsHeight + (top - FOUR_CONTINENTS.plainsHeight) * rise;
}

const corridors = BRIDGES.map(b => {
 const {length, extension, approach} = bridgeProfile(b);
 return {b, length, extension, approach, dx: (b.x2 - b.x1) / length, dz: (b.z2 - b.z1) / length};
});
export function bridgeSurface(x, z, margin = 0) {
 for (const {b, length, extension, dx, dz} of corridors) {
  const u = x - b.x1, v = z - b.z1, along = u * dx + v * dz;
  if (along < -extension - margin || along > length + extension + margin) continue;
  if (Math.abs(u * dz - v * dx) <= b.width * 0.5 + margin) return bridgeHeightAt(b, along);
 }
 return null;
}

export function onAccessLane(x, z, margin = 0) {
 for (const {b, length, extension, approach, dx, dz} of corridors) {
  const u = x-b.x1, v = z-b.z1, along = u*dx+v*dz;
  const reach = extension + approach + margin;
  if (along >= -reach && along <= length + reach && Math.abs(u*dz-v*dx) <= b.width*.5+margin) return true;
 }
 return PLATEAUS.some(p => p.ramps.some(r =>
  segmentDistance(x, z, r.x1, r.z1, r.x2, r.z2).dist <= r.width * 0.5 + margin));
}

// True-scale offshore oil platforms (radius 14m = 28m diameter concrete octagonal pad)
export const OFFSHORE_PLATFORMS = Object.freeze([
 {id: 'offshore-nw', x: -58 * S, z: -265 * S, radius: 14, rampAngle: Math.PI * 0.75},
 {id: 'offshore-ne', x: 110 * S, z: -235 * S, radius: 14, rampAngle: Math.PI * 0.25},
 {id: 'offshore-sw', x: -125 * S, z: 275 * S, radius: 14, rampAngle: -Math.PI * 0.75},
 {id: 'offshore-se', x: 115 * S, z: 255 * S, radius: 14, rampAngle: -Math.PI * 0.25},
 {id: 'offshore-outer-nw', x: -590 * S, z: -396 * S, radius: 14, rampAngle: 0.4},
 {id: 'offshore-outer-ne', x: 585 * S, z: -255 * S, radius: 14, rampAngle: Math.PI * 0.8},
 {id: 'offshore-outer-sw', x: -644 * S, z: 270 * S, radius: 14, rampAngle: -0.3},
 {id: 'offshore-outer-se', x: 590 * S, z: 275 * S, radius: 14, rampAngle: Math.PI},
]);

export const HARBORS = Object.freeze([
 {id: 'nw-inner-harbor', continent: 'NW', x: -245 * S, z: -165 * S, facing: 1.45, length: 160},
 {id: 'nw-west-harbor', continent: 'NW', x: -495 * S, z: -98 * S, facing: 2.1, length: 140},
 {id: 'ne-west-harbor', continent: 'NE', x: 195 * S, z: -245 * S, facing: Math.PI, length: 150},
 {id: 'ne-south-harbor', continent: 'NE', x: 375 * S, z: -78 * S, facing: 1.55, length: 160},
 {id: 'sw-north-harbor', continent: 'SW', x: -265 * S, z: 162 * S, facing: -1.1, length: 140},
 {id: 'sw-south-harbor', continent: 'SW', x: -365 * S, z: 432 * S, facing: 1.55, length: 200},
 {id: 'se-west-harbor', continent: 'SE', x: 188 * S, z: 275 * S, facing: Math.PI, length: 170},
 {id: 'se-north-harbor', continent: 'SE', x: 345 * S, z: 122 * S, facing: -1.55, length: 150},
]);

const SPAWN_POOL_16 = Object.freeze([
 {seat: 0, continent: 'NW', role: '主城', x: -376 * S, z: -244 * S},
 {seat: 1, continent: 'SE', role: '主城', x: 320 * S, z: 248 * S},
 {seat: 2, continent: 'NE', role: '主城', x: 316 * S, z: -260 * S},
 {seat: 3, continent: 'SW', role: '主城', x: -368 * S, z: 292 * S},
 {seat: 4, continent: 'NW', role: '外海副城', x: -456 * S, z: -376 * S},
 {seat: 5, continent: 'SE', role: '外海副城', x: 436 * S, z: 416 * S},
 {seat: 6, continent: 'NE', role: '雪原副城', x: 256 * S, z: -420 * S},
 {seat: 7, continent: 'SW', role: '西南副城', x: -508 * S, z: 424 * S},
 {seat: 8, continent: 'NW', role: '北桥前哨', x: -188 * S, z: -368 * S},
 {seat: 9, continent: 'SE', role: '东桥前哨', x: 272 * S, z: 152 * S},
 {seat: 10, continent: 'NE', role: '东港前哨', x: 488 * S, z: -184 * S},
 {seat: 11, continent: 'SW', role: '北港前哨', x: -272 * S, z: 224 * S},
 {seat: 12, continent: 'NW', role: '西桥前哨', x: -532 * S, z: -120 * S},
 {seat: 13, continent: 'SE', role: '南湾前哨', x: 236 * S, z: 384 * S},
 {seat: 14, continent: 'NE', role: '东北前哨', x: 488 * S, z: -364 * S},
 {seat: 15, continent: 'SW', role: '西港前哨', x: -488 * S, z: 168 * S},
].map(sp => ({...sp, x: Math.round(sp.x / 8) * 8, z: Math.round(sp.z / 8) * 8})));

// Compact deployments face one another across the east crossing. Slots
// alternate shores so the existing alternating alliance preset stays useful.
const ENCOUNTER_SPAWNS = [
 ['NE',504,-240], ['SE',552,424], ['NE',776,-192], ['SE',904,424],
].map(([continent,x,z],seat)=>({continent,x,z,seat,role:'东桥前线'}));

export function getFourContinentsSpawns(playerCount = 4, deployment = 'classic') {
 const pool = deployment === 'encounter' ? ENCOUNTER_SPAWNS : SPAWN_POOL_16;
 const n = clamp(Math.round(playerCount), 2, pool.length);
 return pool.slice(0, n).map(s => ({...s}));
}

// Only submerged points use this curve. The same bathymetry continues
// underneath engineered platforms for the ocean shader's depth channel.
function seabedHeight(field) {
 if (field < 0.16) return -20.0 + (field / 0.16) * 14.0;
 return -6.0 + Math.pow((field - 0.16) / 0.30, 1.35) * 6.0;
}

export function sampleFourContinents(x, z) {
 // Multi-scale domain warp scaled proportionally to 4km theater
 const fx = x / S, fz = z / S;
 const warpX = ((fbm(fx * 0.0048 + 3.1, fz * 0.0048 - 1.7, 3) - 0.5) * 58 +
                (fbm(fx * 0.016 - 2.3, fz * 0.016 + 4.1, 2) - 0.5) * 18 +
                (fbm(fx * 0.042 + 1.1, fz * 0.042 - 3.7, 2) - 0.5) * 5.5) * S;
 const warpZ = ((fbm(fx * 0.0048 - 4.3, fz * 0.0048 + 2.9, 3) - 0.5) * 58 +
                (fbm(fx * 0.016 + 5.1, fz * 0.016 - 1.9, 2) - 0.5) * 18 +
                (fbm(fx * 0.042 - 2.9, fz * 0.042 + 1.4, 2) - 0.5) * 5.5) * S;
 const wx = x + warpX, wz = z + warpZ;

 let landField = 0;
 for (const [cx, cz, rx, rz, ang, weight] of LAND_LOBES) {
  const d = ellipseMask(wx, wz, cx, cz, rx, rz, ang);
  const v = smoothstep(1.42, 0.56, d) * weight;
  if (v > landField) landField = v;
 }

 for (const [cx, cz, rx, rz, ang, strength] of BAY_CARVERS) {
  const d = ellipseMask(wx, wz, cx, cz, rx, rz, ang);
  const cut = smoothstep(1.12, 0.48, d) * strength;
  landField = Math.max(0, landField - cut * 0.90);
 }

 const coastDetail = (fbm(fx * 0.028, fz * 0.028, 3) - 0.5) * 0.14;
 landField = clamp(landField + coastDetail * smoothstep(0.16, 0.76, landField), 0, 1);

 const naturalField = landField;
 let platformMask = 0;
 for (const p of OFFSHORE_PLATFORMS) {
  const d = Math.hypot(x - p.x, z - p.z);
  const pad = smoothstep(p.radius + 5.0, p.radius - 1.5, d);
  if (pad > platformMask) platformMask = pad;
 }
 if (platformMask > 0) landField = Math.max(landField, platformMask * 0.94);

 // Bathymetry (-20m abyssal ocean -> wide glowing turquoise shelf -6m..0m -> T0 plains +2.2m)
 let height;
 if (landField < 0.46) {
  height = seabedHeight(landField);
 } else {
  const t = smoothstep(0.46, 0.62, landField);
  const gentleRoll = (fbm(fx * 0.008, fz * 0.008, 3) - 0.5) * 0.22;
  height = t * FOUR_CONTINENTS.plainsHeight + gentleRoll * t * (1 - platformMask);
 }

 // Crisp T1 plateaus (+19.8m cliff step at 4km scale) + carved wide ramps
 let plateauMask = 0;
 for (const p of PLATEAUS) {
  if (Math.hypot(x - p.cx, z - p.cz) > Math.max(p.rx, p.rz) * 1.35) continue;
  const d = ellipseMask(x + warpX * 0.24, z + warpZ * 0.24, p.cx, p.cz, p.rx, p.rz, p.angle);
  // Break up the long rim into headlands and smaller fractures. Taper the
  // displacement near access cuts so the same ramp remains legible and open.
  let nearest = Infinity;
  for (const r of p.ramps) nearest = Math.min(nearest, segmentDistance(x, z, r.x1, r.z1, r.x2, r.z2).dist);
  const edgeCrag = smoothstep(16, 48, nearest) * (
   (fbm(x * 0.009, z * 0.009, 3) - 0.5) * 0.32 +
   (ridgedFbm(x * 0.026, z * 0.026, 2) - 0.4) * 0.10);
  let pMask = smoothstep(1.01 + edgeCrag, 0.925 + edgeCrag, d);
  if (nearest < 21) {
   let rampOverride = -1;
   for (const r of p.ramps) {
    const seg = segmentDistance(x, z, r.x1, r.z1, r.x2, r.z2);
    if (seg.dist < r.width * 0.72) {
     const blend = smoothstep(r.width * 0.72, r.width * 0.36, seg.dist);
     const rampH = smoothstep(0.05, 0.95, seg.t);
     rampOverride = rampOverride < 0 ? pMask * (1 - blend) + rampH * blend : Math.max(rampOverride, rampH * blend);
    }
   }
   if (rampOverride >= 0) pMask = rampOverride;
  }
  if (pMask > plateauMask) plateauMask = pMask;
 }
 if (plateauMask > 0 && landField > 0.50) {
  const topDetail = (fbm(fx * 0.022, fz * 0.022, 2) - 0.5) * 0.12 * smoothstep(0.85, 1.0, plateauMask);
  height += plateauMask * (FOUR_CONTINENTS.highGroundHeight - FOUR_CONTINENTS.plainsHeight) + topDetail;
 }

 // Dramatic alpine mountain massifs
 let ridgeMask = 0;
 for (const m of MOUNTAIN_RIDGES) {
  const {dist, t} = segmentDistance(x + warpX * 0.22, z + warpZ * 0.22, m.x1, m.z1, m.x2, m.z2);
  const taper = Math.sin(clamp(t, 0, 1) * Math.PI);
  const w = m.halfWidth * (0.45 + 0.65 * taper);
  if (dist < w) {
   const profile = Math.pow(1 - dist / w, 1.32) * Math.pow(taper, 0.72);
   const mainCrest = 0.42 + 1.05 * ridgedFbm(fx * 0.022, fz * 0.022, 4);
   const erosionGully = 0.80 + 0.38 * ridgedFbm(fx * 0.068 + 4.1, fz * 0.068 - 2.2, 3);
   height += profile * m.peak * mainCrest * erosionGully;
   ridgeMask = Math.max(ridgeMask, smoothstep(0.12, 0.48, profile));
  }
 }

 // Hair-thin meandering inland rivers
 let streamMask = 0;
 if (landField > 0.54 && plateauMask < 0.08 && ridgeMask < 0.14) {
  const sx = x + (fbm(fx * 0.018, fz * 0.018, 2) - 0.5) * 68;
  const sz = z + (fbm(fx * 0.018 + 7.2, fz * 0.018 - 3.4, 2) - 0.5) * 68;
  for (const [x1, z1, x2, z2] of INLAND_STREAMS) {
   const seg = segmentDistance(sx, sz, x1, z1, x2, z2);
   const s = smoothstep(8.5, 1.8, seg.dist);
   if (s > streamMask) streamMask = s;
  }
  height -= streamMask * 0.9;
 }

 // Flatten last, so ridges and streams cannot intersect any starting foundation.
 for (const s of SPAWN_POOL_16) {
  const d = Math.hypot(x - s.x, z - s.z);
  if (d < 84) {
   const flat = smoothstep(84, 56, d);
   plateauMask *= 1 - flat;
   ridgeMask *= 1 - flat;
   streamMask *= 1 - flat;
   height = height * (1 - flat) + FOUR_CONTINENTS.plainsHeight * flat;
  }
 }

 const snowMask = smoothstep(-385, -465, fz) * smoothstep(130, 225, fx) * smoothstep(0.48, 0.66, landField);

 const patchNoise = fbm(fx * 0.011 + 6.2, fz * 0.011 - 4.8, 3);
 const detailNoise = fbm(fx * 0.032 - 2.1, fz * 0.032 + 3.4, 2);
 const fringeBand = smoothstep(0.49, 0.58, landField) * (1 - smoothstep(0.75, 0.92, landField));
 const foothillBand = smoothstep(0.03, 0.28, ridgeMask) * (1 - smoothstep(0.42, 0.68, ridgeMask));
 const plateauSkirt = smoothstep(0.01, 0.18, plateauMask) * (1 - smoothstep(0.25, 0.55, plateauMask));
 const rawForest = Math.max(fringeBand * 0.92, foothillBand * 1.15, plateauSkirt * 0.75);
 const forestMask = clamp(rawForest * smoothstep(0.32, 0.60, patchNoise * 0.75 + detailNoise * 0.35), 0, 1);

 const naturalHeight = platformMask > 0 && naturalField < 0.46 ? seabedHeight(naturalField) : height;
 return {height, naturalHeight, landMask: landField, plateauMask, ridgeMask, snowMask, forestMask, platformMask, streamMask};
}

export function sampleFourContinentsGrid() {
 const {width, depth, cellSize} = FOUR_CONTINENTS;
 const cols = width / cellSize; // 512
 const rows = depth / cellSize; // 427
 const minX = -width / 2, maxX = width / 2;
 const minZ = -depth / 2, maxZ = depth / 2;

 const total = cols * rows; // 218,624 (< 262,144 nav typed-buffer limit!)
 const terrain = new Uint8Array(total);
 const elevation = new Int8Array(total);

 for (let r = 0; r < rows; r++) {
  const z = minZ + (r + 0.5) * cellSize;
  for (let c = 0; c < cols; c++) {
   const x = minX + (c + 0.5) * cellSize;
   const idx = r * cols + c;
   const s = sampleFourContinents(x, z);

   let tile = TERRAIN.LAND;
   let tier = 0;
   if (s.height < -0.05) {
    tile = TERRAIN.WATER;
    tier = -1;
   } else if (s.ridgeMask > 0.36) {
    tile = TERRAIN.ROCK;
    tier = 2;
   } else if (s.plateauMask > 0.65) {
    tile = TERRAIN.LAND;
    tier = 1;
   } else if (s.plateauMask > 0.12 && s.plateauMask <= 0.65) {
    let onRamp = false;
    for (const p of PLATEAUS) {
     for (const ramp of p.ramps) {
      if (segmentDistance(x, z, ramp.x1, ramp.z1, ramp.x2, ramp.z2).dist <= ramp.width * 0.65) {
       onRamp = true;
       break;
      }
     }
     if (onRamp) break;
    }
    tile = onRamp ? TERRAIN.LAND : TERRAIN.ROCK;
    tier = onRamp ? 0 : 1;
   }

   for (const b of BRIDGES) {
    const seg = segmentDistance(x, z, b.x1, b.z1, b.x2, b.z2);
    if (seg.dist <= b.width * 0.55) {
     tile = tile === TERRAIN.WATER ? TERRAIN.BRIDGE : TERRAIN.LAND;
     tier = 0;
    }
   }

   terrain[idx] = tile;
   elevation[idx] = tier;
  }
 }

 return {terrain, elevation};
}

// One immutable source per JS realm. Never let a preview, save or match mutate
// the base grid or reuse another match's clearings.
let baseGrid;
export function packFourContinentsGrid(terrain,elevation) {
 const runs=[];
 let last=-1,length=0;
 for(let i=0;i<terrain.length;i++){
  const value=(elevation[i]+1)*8+terrain[i];
  if(last!==value&&length){runs.push(length*32+last);length=0;}
  last=value;length++;
 }
 if(length)runs.push(length*32+last);
 return runs;
}

export function unpackFourContinentsGrid(runs=gridRuns) {
 const {width, depth, cellSize, topologyVersion} = FOUR_CONTINENTS;
 const cells = width * depth / (cellSize * cellSize);
 if (runs===gridRuns && gridTopology !== topologyVersion) return sampleFourContinentsGrid();
 if (!Array.isArray(runs)||runs.length>cells) throw new Error('沧溟四洲地形数据无效');
 const terrain = new Uint8Array(cells), elevation = new Int8Array(cells);
 let i = 0;
 for (const run of runs) {
  if(!Number.isSafeInteger(run)||run<32||run>cells*32+31||(run&7)>4)throw new Error('沧溟四洲地形数据无效');
  const end = i + (run >>> 5);
  if(end>cells)throw new Error('沧溟四洲地形数据越界');
  terrain.fill(run & 7, i, end);
  elevation.fill(((run >>> 3) & 3) - 1, i, end);
  i = end;
 }
 if (i !== cells) throw new Error('沧溟四洲地形数据不完整');
 return {terrain, elevation};
}

export function createFourContinentsWorld(playerCount = 4, deployment = 'classic') {
 if (!['classic','encounter'].includes(deployment) || (deployment === 'encounter' && playerCount > 4)) throw new Error('快速遭遇战支持 2 至 4 方');
 const {width, depth, cellSize} = FOUR_CONTINENTS;
 const cols = width / cellSize, rows = depth / cellSize;
 const minX = -width / 2, maxX = width / 2;
 const minZ = -depth / 2, maxZ = depth / 2;
 baseGrid ??= unpackFourContinentsGrid();
 const terrain = baseGrid.terrain.slice(), elevation = baseGrid.elevation.slice();
 const spawnLocations = getFourContinentsSpawns(playerCount, deployment);

 // The forward bases already sit on natural flat ground. Do not fill the coast.
 for (const s of deployment === 'encounter' ? [] : spawnLocations) {
  const minC = Math.max(1, Math.floor((s.x - 64 - minX) / cellSize));
  const maxC = Math.min(cols - 2, Math.floor((s.x + 64 - minX) / cellSize));
  const minR = Math.max(1, Math.floor((s.z - 64 - minZ) / cellSize));
  const maxR = Math.min(rows - 2, Math.floor((s.z + 64 - minZ) / cellSize));
  for (let r = minR; r <= maxR; r++) {
   for (let c = minC; c <= maxC; c++) {
    const x = minX + (c + 0.5) * cellSize, z = minZ + (r + 0.5) * cellSize;
    if (Math.hypot(x - s.x, z - s.z) <= 64) {
     const idx = r * cols + c;
     terrain[idx] = TERRAIN.LAND;
     elevation[idx] = 0;
    }
   }
  }
 }

 const oil = [];
 const nodes = [];

 spawnLocations.forEach((s, i) => {
  oil.push({id: oil.length, x: s.x - 24, z: s.z + 24, homeTeam: i, tier: 'home'});
  oil.push({id: oil.length, x: s.x + 24, z: s.z + 24, homeTeam: i, tier: 'home'});
  nodes.push({id: `crystal-home-${i}`, x: s.x, z: s.z + 36, amount: 2400, initialAmount: 2400, tier: 'home'});
 });

 // One distinct first expansion for each seat. Coordinates are in metres.
 // The highland wells keep their authored ramp approaches.
 const wells = [
  [-848,-776], [1020,784,true], [984,-796,true], [-844,916],
  [-1024,-1052], [988,1012], [552,-968], [-1468,964],
  [-636,-832], [628,580], [1116,-420], [-792,420],
  [-1288,-472], [784,896], [1220,-788], [-1432,600],
 ];
 if (deployment === 'encounter') {
  wells[2] = [436,-428]; wells[1] = [536,224];
  wells[10] = [964,-260]; wells[9] = [1092,492];
 }
 for (const [x,z,plateau=false] of wells) {
  oil.push({id:oil.length, x,z, contested:false, tier:'expansion', plateau});
 }
 for (const [x,z,plateau=false] of [
  [-268,-232,true], [-400,-315], [-180,-335],
  [376,-276,true], [300,-125,true], [311,-411],
  [-365,175,true], [-445,255,true], [-315,405],
  [376,315,true], [350,195], [315,395],
 ]) {
  nodes.push({id:'crystal-exp-'+nodes.length, x:x*S, z:z*S, amount:3000, initialAmount:3000, tier:'expansion', plateau});
 }

 const straitIslets = [
  {x: -92 * S, z: -138 * S, label: '中北礁'},
  {x: -108 * S, z: 126 * S, label: '中南礁'},
  {x: -335 * S, z: 558 * S, label: '西南礁'},
  {x: 610 * S, z: 455 * S, label: '东南礁'},
 ];
 for (const isl of straitIslets) {
  oil.push({id: oil.length, x: isl.x - 20, z: isl.z, contested: true, tier: 'islet'});
  oil.push({id: oil.length, x: isl.x + 20, z: isl.z, contested: true, tier: 'islet'});
  nodes.push({id: `crystal-islet-${nodes.length}`, x: isl.x, z: isl.z + 18, amount: 3600, initialAmount: 3600, tier: 'islet'});
 }

 for (const p of OFFSHORE_PLATFORMS) {
  oil.push({id: oil.length, x: p.x, z: p.z, contested: true, offshore: true, tier: 'offshore'});
 }

 // Guarantee >= 12m flat LAND clearance around every oil well (accounting for 8m cell centres)
 for (const o of oil) {
  const minC = Math.max(1, Math.floor((o.x - 16 - minX) / cellSize));
  const maxC = Math.min(cols - 2, Math.floor((o.x + 16 - minX) / cellSize));
  const minR = Math.max(1, Math.floor((o.z - 16 - minZ) / cellSize));
  const maxR = Math.min(rows - 2, Math.floor((o.z + 16 - minZ) / cellSize));
  for (let r = minR; r <= maxR; r++) {
   for (let c = minC; c <= maxC; c++) {
    const x = minX + (c + 0.5) * cellSize, z = minZ + (r + 0.5) * cellSize;
    if (Math.hypot(x - o.x, z - o.z) <= 15.0) {
     const idx = r * cols + c;
     terrain[idx] = TERRAIN.LAND;
    }
   }
  }
 }

 return {
  mapId: FOUR_CONTINENTS.id,
  topologyVersion: FOUR_CONTINENTS.topologyVersion,
  layoutRevision: FOUR_CONTINENTS.layoutRevision,
  deployment,
  naval: true,
  biome: 'archipelago',
  minX, maxX, minZ, maxZ,
  cellSize, cols, rows,
  palette: {...FOUR_CONTINENTS.palette},
  terrain,
  elevation,
  spawnLocations,
  roads: BRIDGES.map(b => ({x1: b.x1, z1: b.z1, x2: b.x2, z2: b.z2, width: b.width, bridge: true})),
  bridges: BRIDGES,
  plateaus: PLATEAUS,
  harbors: HARBORS,
  offshorePlatforms: OFFSHORE_PLATFORMS,
  oil,
  nodes,
 };
}
