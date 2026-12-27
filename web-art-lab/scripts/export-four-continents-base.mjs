// Export authoritative 1536×1280 base heightfield & protection masks from four-continents.js
// so Blender hydraulic/thermal erosion stays 100% aligned with game navigation & build aprons.
import fs from 'node:fs';
import path from 'node:path';
import {
 FOUR_CONTINENTS,
 BRIDGES,
 PLATEAUS,
 OFFSHORE_PLATFORMS,
 sampleFourContinents,
 getFourContinentsSpawns,
 createFourContinentsWorld,
} from '../src/rts/four-continents.js';

const texW = 1536;
const texH = 1280;
const outDir = path.resolve(import.meta.dirname, '../../work/four-continents-bake');
fs.mkdirSync(outDir, {recursive: true});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) => {
 const t = clamp((x - e0) / (e1 - e0), 0, 1);
 return t * t * (3 - 2 * t);
};
function segmentDist(x, z, x1, z1, x2, z2) {
 const dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz;
 const t = l2 > 1e-6 ? clamp(((x - x1) * dx + (z - z1) * dz) / l2, 0, 1) : 0;
 return Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t));
}

const world = createFourContinentsWorld(16);
const spawns = getFourContinentsSpawns(16);
const deposits = [...world.oil, ...world.nodes];
const total = texW * texH;

// Float32 height + Uint8 packed masks (R=protect, G=plateauMask, B=ridgeMask, A=forestMask)
// plus Uint8 biome2 (R=snowMask, G=streamMask, B=platformMask, A=landMask)
const heights = new Float32Array(total);
const naturalHeights = new Float32Array(total);
const masks1 = new Uint8Array(total * 4);
const masks2 = new Uint8Array(total * 4);

const minX = world.minX, minZ = world.minZ;
const stepX = FOUR_CONTINENTS.width / texW;
const stepZ = FOUR_CONTINENTS.depth / texH;

const t0 = performance.now();
for (let py = 0; py < texH; py++) {
 const wz = minZ + (py + 0.5) * stepZ;
 for (let px = 0; px < texW; px++) {
  const wx = minX + (px + 0.5) * stepX;
  const idx = py * texW + px;
  const s = sampleFourContinents(wx, wz);
  heights[idx] = s.height;
  naturalHeights[idx] = s.naturalHeight;

  // Protection mask: lock spawns, oil and crystal pads, bridges, offshore platforms, and plateau ramps
  let protect = s.platformMask;
  for (const sp of spawns) {
   const d = Math.hypot(wx - sp.x, wz - sp.z);
   if (d < 84) protect = Math.max(protect, smoothstep(84, 56, d));
  }
  for (const o of deposits) {
   const d = Math.hypot(wx - o.x, wz - o.z);
   if (d < 20) protect = Math.max(protect, smoothstep(20, 12, d));
  }
  for (const b of BRIDGES) {
   const d = segmentDist(wx, wz, b.x1, b.z1, b.x2, b.z2);
   if (d < b.width * 0.9) protect = Math.max(protect, smoothstep(b.width * 0.9, b.width * 0.55, d));
  }
  for (const p of PLATEAUS) {
   for (const r of p.ramps) {
    const d = segmentDist(wx, wz, r.x1, r.z1, r.x2, r.z2);
    if (d < r.width * 0.85) protect = Math.max(protect, smoothstep(r.width * 0.85, r.width * 0.45, d));
   }
  }
  // Protect flat plateau tops so players can build cleanly on T1 mesas
  if (s.plateauMask > 0.88) protect = Math.max(protect, smoothstep(0.88, 0.96, s.plateauMask) * 0.92);

  const o4 = idx * 4;
  masks1[o4] = Math.round(clamp(protect, 0, 1) * 255);
  masks1[o4 + 1] = Math.round(clamp(s.plateauMask, 0, 1) * 255);
  masks1[o4 + 2] = Math.round(clamp(s.ridgeMask, 0, 1) * 255);
  masks1[o4 + 3] = Math.round(clamp(s.forestMask, 0, 1) * 255);

  masks2[o4] = Math.round(clamp(s.snowMask, 0, 1) * 255);
  masks2[o4 + 1] = Math.round(clamp(s.streamMask, 0, 1) * 255);
  masks2[o4 + 2] = Math.round(clamp(s.platformMask, 0, 1) * 255);
  masks2[o4 + 3] = Math.round(clamp(s.landMask, 0, 1) * 255);
 }
}

fs.writeFileSync(path.join(outDir, 'base_height.f32'), Buffer.from(heights.buffer));
fs.writeFileSync(path.join(outDir, 'base_natural_height.f32'), Buffer.from(naturalHeights.buffer));
fs.writeFileSync(path.join(outDir, 'base_masks1.u8'), Buffer.from(masks1.buffer));
fs.writeFileSync(path.join(outDir, 'base_masks2.u8'), Buffer.from(masks2.buffer));
fs.writeFileSync(
 path.join(outDir, 'base_meta.json'),
 JSON.stringify({
  texW, texH,
  width: FOUR_CONTINENTS.width,
  depth: FOUR_CONTINENTS.depth,
  minX, minZ,
  waterLevel: FOUR_CONTINENTS.waterLevel,
  plainsHeight: FOUR_CONTINENTS.plainsHeight,
  highGroundHeight: FOUR_CONTINENTS.highGroundHeight,
 }, null, 2),
);

console.log(`Exported ${texW}×${texH} base terrain in ${Math.round(performance.now() - t0)} ms -> ${outDir}`);
