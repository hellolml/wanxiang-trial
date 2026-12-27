// High-detail 3D terrain (Rev 3): wide turquoise continental shelves, bright white-sand bays,
// warm sunlit olive-green plains, high-contrast warm-granite mesas & eroded alpine massifs,
// custom GLSL bathymetry ocean shader, batched sea bridges, and dense patchy pine forests.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finishScenery,loadScenery} from './four-continents-build.js';
import {TERRAIN} from './maps.js';
import {buildBaseAprons} from './four-continents-camp.js';
import {sceneryClearanceSteps} from './four-continents-clearance.js';
import {bindVisibleGround, gradeAt, gradingSites, tileSampler} from './four-continents-surface.js';
import {localTrails,trailAt} from './four-continents-trails.js';
import {bindBridgeSpans, buildSeaBridges, buildOffshorePlatforms, loadIndustryKit} from './four-continents-industry.js';
import {buildGraniteSteps, loadGraniteKit} from './four-continents-rocks.js';
import {addLandings, buildIsletResources, planLandings} from './four-continents-islets.js';
import {scenerySectorSteps,sceneryHeight,sceneryShadows,sceneryBudget,terrainNormals} from './four-continents-sectors.js';
import {buildGroundFoliageSteps, buildInstancedForestsSteps, loadNatureGltfKits} from './four-continents-flora.js';
export {loadNatureGltfKits};
import {periodicHash} from './four-continents-noise.js';
import {buildOceanSteps} from './four-continents-ocean.js';
import {
 FOUR_CONTINENTS,
 BRIDGES,
 PLATEAUS,
 HARBORS,
 OFFSHORE_PLATFORMS,
 fbm,
 ridgedFbm,
 sampleFourContinents,
 getFourContinentsSpawns,
} from './four-continents.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) => {
 const t = clamp((x - e0) / (e1 - e0), 0, 1);
 return t * t * (3 - 2 * t);
};

function bakeTerrainTextures(world) {
 const texW = 768, texH = 640;
 const total = texW * texH;
 const heights = new Float32Array(total);
 const samples = new Array(total);

 const minX = world.minX, minZ = world.minZ;
 const stepX = FOUR_CONTINENTS.width / texW;
 const stepZ = FOUR_CONTINENTS.depth / texH;

 for (let py = 0; py < texH; py++) {
  const wz = minZ + (py + 0.5) * stepZ;
  for (let px = 0; px < texW; px++) {
   const wx = minX + (px + 0.5) * stepX;
   const idx = py * texW + px;
   const s = sampleFourContinents(wx, wz);
   heights[idx] = s.naturalHeight;
   samples[idx] = s;
  }
 }

 const albedoData = new Uint8Array(total * 4);
 const normalData = new Uint8Array(total * 4);
 const depthData = new Uint8Array(total * 4);

 const cDeepBed = new T.Color('#0a2438');
 const cShallowSand = new T.Color('#d9d2a8');
 const cWetSand = new T.Color('#cfc496');
 const cBeach = new T.Color('#eee4be');
 const cGrassLow = new T.Color('#6c8747');
 const cGrassMid = new T.Color('#869c57');
 const cGrassSun = new T.Color('#a4b16a');
 const cMesaTop = new T.Color('#95a860');
 const cForestFloor = new T.Color('#2c4b27');
 const cCliffDark = new T.Color('#5c5950');
 const cCliffWarm = new T.Color('#9c9484');
 const cMountainDark = new T.Color('#66655e');
 const cMountainWarm = new T.Color('#ada596');
 const cSnow = new T.Color('#e8eff4');
 const cStream = new T.Color('#22606b');
 const cConcrete = new T.Color('#a2a8a2');
 const tmp = new T.Color();
 const aux = new T.Color();

 for (let py = 0; py < texH; py++) {
  const wz = minZ + (py + 0.5) * stepZ;
  const yPrev = Math.max(0, py - 1);
  const yNext = Math.min(texH - 1, py + 1);
  for (let px = 0; px < texW; px++) {
   const wx = minX + (px + 0.5) * stepX;
   const xPrev = Math.max(0, px - 1);
   const xNext = Math.min(texW - 1, px + 1);
   const idx = py * texW + px;
   const s = samples[idx];
   const h = heights[idx];

   const hL = heights[py * texW + xPrev];
   const hR = heights[py * texW + xNext];
   const hU = heights[yPrev * texW + px];
   const hD = heights[yNext * texW + px];

   const dHdx = (hR - hL) / (2 * stepX);
   const dHdz = (hD - hU) / (2 * stepZ);

   const slopeMag = Math.hypot(dHdx, dHdz);
   const rockMicro = (ridgedFbm(wx * 0.11, wz * 0.11, 2) - 0.5) * (0.10 + clamp(slopeMag, 0, 2.0) * 0.45);

   let nx = -(dHdx + rockMicro);
   let ny = 1.0;
   let nz = -(dHdz - rockMicro * 0.85);
   const invLen = 1 / Math.hypot(nx, ny, nz);
   nx *= invLen; ny *= invLen; nz *= invLen;

   const o4 = idx * 4;
   normalData[o4] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
   normalData[o4 + 1] = clamp(Math.round((-nz * 0.5 + 0.5) * 255), 0, 255);
   normalData[o4 + 2] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
   normalData[o4 + 3] = 255;

   // Stronger cavity AO to carve mountain gullies & cliff bases
   const laplacian = (hL + hR + hU + hD) * 0.25 - h;
   const cavityAO = clamp(1.0 - laplacian * 0.46, 0.58, 1.18);

   // Match the blue channel of the Blender height/depth texture.
   depthData[o4 + 2] = Math.round(clamp(-h / 20, 0, 1) * 255);
   depthData[o4 + 3] = 255;

   if (h < -0.08) {
    const dt = smoothstep(-9.5, -0.08, h);
    tmp.copy(cDeepBed).lerp(cShallowSand, Math.pow(dt, 1.45));
   } else if (s.platformMask > 0.45) {
    tmp.copy(cConcrete);
   } else {
    const macro = fbm(wx * 0.0075, wz * 0.0075, 3);
    const fine = fbm(wx * 0.052, wz * 0.052, 2);

    // Sunlit olive-yellow-green plains matching the reference palette
    tmp.copy(cGrassLow).lerp(cGrassMid, smoothstep(0.26, 0.72, macro));
    tmp.lerp(cGrassSun, smoothstep(0.52, 0.84, macro * 0.72 + fine * 0.38) * 0.56);

    // Distinct bright mesa top grass
    if (s.plateauMask > 0.72) {
     tmp.lerp(cMesaTop, smoothstep(0.72, 0.96, s.plateauMask) * 0.65);
    }

    // Broad creamy white-sand beaches in bays & gentle shores
    const beachWidth = 1.18 + (1 - clamp(slopeMag * 1.6, 0, 0.65)) * 0.35;
    const beachT = 1 - smoothstep(0.12, beachWidth, h);
    if (beachT > 0.01) {
     aux.copy(cWetSand).lerp(cBeach, smoothstep(0.0, 0.58, h));
     tmp.lerp(aux, beachT * 0.98);
    }

    // Lush deep-green forest floor canopy shadow
    if (s.forestMask > 0.10 && h > 0.85) {
     tmp.lerp(cForestFloor, clamp(s.forestMask * 0.74, 0, 0.76));
    }

    // Fine inland shallow streams
    if (s.streamMask > 0.05) {
     tmp.lerp(cStream, smoothstep(0.06, 0.52, s.streamMask) * 0.88);
    }

    // Steep warm-granite stratified cliff walls on mesas
    const cliffT = smoothstep(0.24, 0.70, slopeMag);
    if (cliffT > 0.01) {
     const strata = 0.5 + 0.5 * Math.sin(h * 1.45 + fine * 2.5);
     aux.copy(cCliffDark).lerp(cCliffWarm, strata * 0.68 + fine * 0.32);
     tmp.lerp(aux, cliffT * 0.98);
    }

    // Alpine rock spines with sunlit warm-grey ridges and dark eroded gullies
    if (s.ridgeMask > 0.10) {
     const rNoise = ridgedFbm(wx * 0.042, wz * 0.042, 3);
     aux.copy(cMountainDark).lerp(cMountainWarm, smoothstep(0.25, 0.82, rNoise));
     tmp.lerp(aux, smoothstep(0.10, 0.46, s.ridgeMask) * 0.94);
    }

    // Bright northern snow cape + alpine crest dusting
    const peakSnow = smoothstep(18.0, 28.0, h) * smoothstep(0.65, 0.16, slopeMag) * 0.88;
    const snowT = clamp(s.snowMask + peakSnow, 0, 1);
    if (snowT > 0.01) {
     tmp.lerp(cSnow, snowT * 0.96);
    }

    // Cavity AO + subtle micro-grain
    const shade = cavityAO * (0.94 + fine * 0.13);
    tmp.multiplyScalar(shade);
   }

   albedoData[o4] = clamp(Math.round(tmp.r * 255), 0, 255);
   albedoData[o4 + 1] = clamp(Math.round(tmp.g * 255), 0, 255);
   albedoData[o4 + 2] = clamp(Math.round(tmp.b * 255), 0, 255);
   albedoData[o4 + 3] = 255;
  }
 }

 const makeTex = (data, isSRGB) => {
  const tex = new T.DataTexture(data, texW, texH, T.RGBAFormat);
  tex.colorSpace = isSRGB ? T.SRGBColorSpace : T.NoColorSpace;
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.generateMipmaps = true;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
 };

 return {
  albedoTex: makeTex(albedoData, true),
  normalTex: makeTex(normalData, false),
  depthTex: makeTex(depthData, false),
 };
}

/**
 * Generate seamless 256×256 tileable micro-detail textures (Grass/Soil grain + Sharp Granite Rock cracks)
 * and matching tangent-space Detail Normal Maps so zooming in to tactical altitude reveals ~9cm/texel
 * crisp surface detail instead of stretched 2.67m macro pixels.
 */
function createSeamlessDetailTextures() {
 const size = 256;
 const total = size * size;
 const grassH = new Float32Array(total);
 const rockH = new Float32Array(total);

 // Periodic hash for 100% seamless tiling at any repeat frequency
 const pHash=periodicHash(19.3,43758.5453123);
 const pNoise = (u, v, period) => {
  const x = u * period, y = v * period;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = pHash(ix, iy, period), b = pHash(ix + 1, iy, period);
  const c = pHash(ix, iy + 1, period), d = pHash(ix + 1, iy + 1, period);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
 };

 for (let y = 0; y < size; y++) {
  const v = y / size;
  for (let x = 0; x < size; x++) {
   const u = x / size;
   const idx = y * size + x;
   // Grass & soil fine organic tuft height
   const g = pNoise(u, v, 8) * 0.42 + pNoise(u, v, 18) * 0.33 + pNoise(u, v, 42) * 0.25;
   grassH[idx] = g;
   // Sharp fractured granite & stratified rock crevices
   // Periodic domain warping and two oblique sets of fractures prevent
   // axis-aligned squares on the long walls of a cut.
   const s=u+.112*(pNoise(u+.29,v,4)-.5), t=v+.091*(pNoise(u,v+.53,5)-.5);
   const r1 = 1 - Math.abs(pNoise(s+t,t-s,4) * 2 - 1);
   const r2 = 1 - Math.abs(pNoise(2*s-t,s+2*t,7) * 2 - 1);
   const r3 = pNoise(s,t,32);
   const strata = 0.5 + 0.5 * Math.sin((t * 12 - s*2 + r1 * 0.6) * Math.PI * 2);
   rockH[idx] = (r1 * r1 * 0.45 + r2 * r2 * 0.30 + r3 * 0.15 + strata * 0.10);
  }
 }

 const buildDetailPack = (hField, bumpStrength, contrast) => {
  const data = new Uint8Array(total * 4);
  for (let y = 0; y < size; y++) {
   const y0 = (y - 1 + size) % size, y1 = (y + 1) % size;
   for (let x = 0; x < size; x++) {
    const x0 = (x - 1 + size) % size, x1 = (x + 1) % size;
    const idx = y * size + x;
    const dx = (hField[y * size + x1] - hField[y * size + x0]) * bumpStrength;
    const dy = (hField[y1 * size + x] - hField[y0 * size + x]) * bumpStrength;
    const inv = 1 / Math.hypot(dx, dy, 1);
    const o4 = idx * 4;
    // RGB = tangent normal, A = high-frequency albedo modulation centered at 0.5
    data[o4] = clamp(Math.round((-dx * inv * 0.5 + 0.5) * 255), 0, 255);
    data[o4 + 1] = clamp(Math.round((dy * inv * 0.5 + 0.5) * 255), 0, 255);
    data[o4 + 2] = clamp(Math.round((inv * 0.5 + 0.5) * 255), 0, 255);
    const shade = clamp(0.5 + (hField[idx] - 0.5) * contrast, 0.08, 0.92);
    data[o4 + 3] = Math.round(shade * 255);
   }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
  tex.colorSpace = T.NoColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
 };

 return {
  grassDetailTex: buildDetailPack(grassH, 4.2, 0.52),
  rockDetailTex: buildDetailPack(rockH, 8.5, 0.85),
 };
}

// One two-metre texel per contact sample. Soft footprints keep small props
// grounded outside the moving sun-shadow frustum, including in the overview.
function createContactMap(world) {
 const w = FOUR_CONTINENTS.width / 2, h = FOUR_CONTINENTS.depth / 2;
 const data = new Uint8Array(w * h);
 function stamp(x, z, radius, strength) {
  const cx = (x-world.minX)*.5-.5, cy = (z-world.minZ)*.5-.5;
  const r = radius*.5;
  for (let j=Math.max(0,Math.ceil(cy-r)); j<=Math.min(h-1,cy+r); j++) {
   for (let i=Math.max(0,Math.ceil(cx-r)); i<=Math.min(w-1,cx+r); i++) {
    const falloff = 1 - ((i-cx)**2 + (j-cy)**2)/(r*r);
    if (falloff > 0) data[j*w+i] = Math.max(data[j*w+i], 255*strength*falloff*falloff);
   }
  }
 }
 for (const p of OFFSHORE_PLATFORMS) stamp(p.x, p.z, p.radius+10, .84);
 for (const b of BRIDGES) {
  const n = Math.ceil(Math.hypot(b.x2-b.x1,b.z2-b.z1)/3);
  for (let i=0;i<=n;i++) stamp(b.x1+(b.x2-b.x1)*i/n+4,b.z1+(b.z2-b.z1)*i/n+5,b.width*.95,.51);
 }
 const texture = new T.DataTexture(data,w,h,T.RedFormat);
 texture.magFilter = T.LinearFilter;
 texture.minFilter = T.LinearMipmapLinearFilter;
 texture.generateMipmaps = true;
 texture.needsUpdate = true;
 return {stamp,texture};
}

function* buildChunkedTerrain(world, {albedoTex, normalTex, sampleHeight, meta}, contacts, shadowCast = true,mobile=false) {
 const group = new T.Group();
 group.name = 'FourContinentsTerrainChunks';
 const chunksX = 4, chunksZ = 4;
 const chunkW = FOUR_CONTINENTS.width / chunksX;
 const chunkD = FOUR_CONTINENTS.depth / chunksZ;
 const segX = 96, segZ = 80;

 const {grassDetailTex, rockDetailTex} = createSeamlessDetailTextures();

 const surface={map:albedoTex,normalMap:normalTex,normalScale:new T.Vector2(.54,.54)};
 // The terrain is almost entirely diffuse. Keep the baked normals, ruts
 // and contact atlas while avoiding per-pixel environment BRDF on phones.
 const mat=mobile?new T.MeshLambertMaterial(surface)
                 :new T.MeshStandardMaterial({...surface,roughness:.88,metalness:.02});

 // Inject Macro + Micro dual-frequency detail splatting & normal perturbation for razor-sharp close-ups
 mat.onBeforeCompile = shader => {
  shader.uniforms.uGrassDetail = {value: grassDetailTex};
  shader.uniforms.uRockDetail = {value: rockDetailTex};
  shader.uniforms.uContacts = {value: contacts};
  // Mobile strips already store the map coordinates in their vertices.
  // Reconstructing UVs saves two floats per vertex, including hidden rows.
  if(mobile){
   shader.uniforms.uMapBounds={value:new T.Vector4(world.minX,world.minZ,FOUR_CONTINENTS.width,FOUR_CONTINENTS.depth)};
   shader.vertexShader='uniform vec4 uMapBounds;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
    vec2 groundUv=((modelMatrix*vec4(position,1.)).xz-uMapBounds.xy)/uMapBounds.zw;
    vMapUv=(mapTransform*vec3(groundUv,1.)).xy;
    vNormalMapUv=(normalMapTransform*vec3(groundUv,1.)).xy;
   `);
  }

  shader.vertexShader = shader.vertexShader
   .replace(
    '#include <common>',
    `#include <common>
     varying vec3 vTerrainWorldPos;
     varying vec3 vTerrainWorldNormal;
     varying vec3 vLane;
     attribute vec3 lane;`,
   )
   .replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
     vec4 twp = modelMatrix * vec4(transformed, 1.0);
     vTerrainWorldPos = twp.xyz;
     vLane = vec3(lane.x,24.*lane.y,lane.z);
     vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
   );

  shader.fragmentShader = shader.fragmentShader
   .replace(
    '#include <common>',
    `#include <common>
     uniform sampler2D uGrassDetail;
     uniform sampler2D uRockDetail;
     uniform sampler2D uContacts;
     varying vec3 vTerrainWorldPos;
     varying vec3 vTerrainWorldNormal;
     varying vec3 vLane;`,
   )
   .replace(
    '#include <map_fragment>',
    `#include <map_fragment>
     vec3 graniteBump = vec3(0.);
     float cliffBlend = 0.;
     {
      float camDist = length(cameraPosition - vTerrainWorldPos);
      // Fade in micro detail strongly when zoomed in (<1400m), keep subtle breakup at altitude
      float nearFade = 1.0 - smoothstep(260.0, 1850.0, camDist);
      float midFade  = 1.0 - smoothstep(900.0, 3400.0, camDist);
      float slopeAmt = smoothstep(0.08, 0.36, 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0));
      float highRock = smoothstep(24.0, 42.0, vTerrainWorldPos.y);
      float rockWeight = clamp(max(slopeAmt, highRock * 0.7), 0.0, 1.0);

      // Dual-frequency world-space tiling eliminates any visible texture repetition
      vec2 uvNear = vTerrainWorldPos.xz * 0.042;
      vec2 uvMid  = vTerrainWorldPos.xz * 0.013 + vec2(0.37, 0.71);
      vec4 gNear = texture2D(uGrassDetail, uvNear);
      vec4 gMid  = texture2D(uGrassDetail, uvMid);
      // The same world-space grain size as the Blender blocks. Reuse all
      // three RG samples below to light steep walls from their own tangent.
      vec3 weights = pow(abs(vTerrainWorldNormal),vec3(3.));
      weights /= max(.001,weights.x+weights.y+weights.z);
      vec2 slip=vec2(gMid.a-.5,gNear.a-.5)*vec2(.35,.19);
      vec4 sideX = texture2D(uRockDetail, vTerrainWorldPos.zy*vec2(.086,.134)+slip);
      vec4 sideZ = texture2D(uRockDetail, vTerrainWorldPos.xy*vec2(.086,.134)-slip);
      vec4 topY = texture2D(uRockDetail, vTerrainWorldPos.xz*.10+slip);
      float stone = dot(weights,vec3(sideX.a,topY.a,sideZ.a));
      vec2 sx = sideX.rg*2.-1., sy = topY.rg*2.-1., sz = sideZ.rg*2.-1.;
      graniteBump = weights.x*vec3(0.,-sx.y,sx.x) + weights.y*vec3(sy.x,0.,-sy.y)
                  + weights.z*vec3(sz.x,-sz.y,0.);
      cliffBlend = slopeAmt;

      float grassMod = mix(gMid.a, (gNear.a * 0.65 + gMid.a * 0.35), nearFade);
      float rockMod = mix(.5,stone,.35+.65*nearFade);
      float modVal   = mix(grassMod, rockMod, rockWeight);

      float strength = mix(0.65, 0.86, rockWeight) * (0.35 * midFade + 0.65 * nearFade);
      vec2 g = vTerrainWorldPos.xz;
      float grit = texture2D(uGrassDetail, g * .31).a;
      float blades = texture2D(uGrassDetail, mat2(.82,-.57,.57,.82)*g*vec2(.68,1.3)).a;
      float grassMix = gNear.a * .53 + gMid.a * .31 + grit * .16;
      float meadow = smoothstep(1.2,2.1,vTerrainWorldPos.y)*(1.-rockWeight);
      meadow *= 1. - smoothstep(.38,.68,diffuseColor.b);
      // Two rotated frequencies break up broad meadows at tactical zoom.
      // The quieter grass between deposits remains clear for units.
      float broad = texture2D(uGrassDetail,mat2(.85,.53,-.53,.85)*g*vec2(.0021,.0028)).a;
      float wash = texture2D(uGrassDetail,mat2(.68,-.73,.73,.68)*g*vec2(.0038,.0095)).a;
      float field = 3.6*(broad-.5)+1.8*(wash-.5)+.6*(gMid.a-.5);
      vec2 region = smoothstep(vec2(-280.),vec2(280.),g);
      vec3 north = mix(vec3(.86,1.00,.96),vec3(.94,1.03,1.04),region.x);
      vec3 south = mix(vec3(1.25,.99,.79),vec3(.77,.94,.94),region.x);
      diffuseColor.rgb *= mix(vec3(1.),mix(north,south,region.y)*(.99+.28*field),meadow);
      float dry = smoothstep(.11,.49,field+.68*(grassMix-.5)+.7*(grit-.5));
      vec3 loam = mix(vec3(.24,.205,.11),vec3(.44,.32,.16),broad);
      diffuseColor.rgb = mix(diffuseColor.rgb,loam,meadow*dry*(.34+.19*region.y));
      float dirt = smoothstep(.535,.68,grassMix + (grit-.5)*.39);
      float closeRange = 1.-smoothstep(70.,520.,camDist);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.37,.253,.122),meadow*dirt*.58*nearFade);
      float vein = 1.-smoothstep(.19,.34,stone);
      float snow = smoothstep(.27,.68,diffuseColor.b+field*.18+(grit-.5)*.23)*smoothstep(1.5,3.,vTerrainWorldPos.y);
      float bedLine = vTerrainWorldPos.y*.24 + dot(g,vec2(.032,.009)) + (wash-.5)*1.8 + .26*stone;
      float split = 1.-smoothstep(.02,.135+fwidth(bedLine),abs(fract(bedLine)-.5));
      vec3 body = mix(vec3(.207,.183,.151),vec3(.39,.346,.286),clamp(.47+field*.8,0.,1.));
      body *= (.83+.32*stone-.24*split);
      body *= mix(vec3(1.),vec3(.74,.81,.88),region.x*region.y);
      float exposed=max(cliffBlend,.92*highRock);
      diffuseColor.rgb = mix(diffuseColor.rgb,body,exposed*.67*(1.-snow));
      float ice = smoothstep(37.,60.,vTerrainWorldPos.y+field*14.+(stone-.5)*4.);
      ice *= smoothstep(.31,.91,vTerrainWorldNormal.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.63,.70,.78)*(.8+.36*broad),max(ice*.82,snow*.53));
      float fieldGrain = (grit-.5)*nearFade*.51 + (blades-.5)*closeRange*.89;
      diffuseColor.rgb *= 1. + (modVal-.5)*strength + mix(fieldGrain,-vein*.17*nearFade,cliffBlend);
      // The shoulders follow the actual ramp axis. The tyre marks wear away
      // at the ends and widen gently under minification.
      float distanceFromCut = abs(vLane.y);
      float lateral = vLane.y + .58*sin(dot(g,vec2(.073,.056))) + (grit-.5)*.49;
      float width = mix(4.9,9.2,vLane.z)+field*1.2+(gNear.a-.5)*8.;
      float lane = smoothstep(.015,.96,vLane.x*(1.04+.65*field+(grassMix-.5)*1.76));
      lane *= 1.-smoothstep(.43*width,1.3*width,abs(lateral));
      float wheel = abs(abs(abs(lateral)-mix(2.12,3.12,vLane.z))-.93);
      float px = length(fwidth(g));
      float rut = (1.-smoothstep(.085,.4+px*.47,wheel))*(1.-smoothstep(.22,2.,px));
      float chalk = smoothstep(.59,.72,blades+(grit-.5)*.46)*closeRange;
      vec3 soil = vec3(.37,.288,.163)*(.42+grit+(blades-.5)*.84*closeRange);
      soil *= 1. + chalk*.62 - rut*(.37 + .9*(gNear.a-.5));
      float shoulder = vLane.z*smoothstep(6.,13.,distanceFromCut+field*4.);
      shoulder *= 1.-smoothstep(15.,23.,distanceFromCut);
      vec3 gravel = mix(body*1.13,soil,.4+grit*.24);
      diffuseColor.rgb = mix(diffuseColor.rgb,gravel,shoulder*(.53+.27*field)*(1.-snow));
      diffuseColor.rgb = mix(diffuseColor.rgb,soil,lane*(.81+.18*rut));
      diffuseColor.rgb += vec3(.022,.020,.019)*rockWeight;
      float wet = 1.-smoothstep(.02,.74,vTerrainWorldPos.y+(grit-.5)*.36+(gNear.a-.5)*.27);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.54,.59,.58),wet);
      float contact=texture2D(uContacts, vMapUv).r;
      float litter=smoothstep(.04,.31,contact + .52*(grit-.5) + .45*(gNear.a-.5));
      vec3 humus=mix(vec3(.12,.089,.041),vec3(.245,.192,.093),broad);
      humus*=1.+.53*(blades-.5)+.41*(grit-.5);
      diffuseColor.rgb=mix(diffuseColor.rgb,humus,meadow*litter*.58*(1.-lane));
      diffuseColor.rgb *= 1. - contact*(1.-.5*highRock);

     }`,
   )
   .replace(
    '#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>
     {
      float camDistN = length(cameraPosition - vTerrainWorldPos);
      float nearN = 1.0 - smoothstep(180.0, 1450.0, camDistN);
      if (nearN > 0.01) {
       vec2 gN = texture2D(uGrassDetail,vTerrainWorldPos.xz*.045).rg*2.-1.;
       vec3 bump = mix(vec3(gN.x,0.,-gN.y)*.30,graniteBump*.25,cliffBlend);
       vec3 axis = normalize(vTerrainWorldNormal);
       bump -= axis*dot(axis,bump);
       // The large scale XZ normal map double-counts the nearly vertical
       // slope. Prefer the actual mesh normal there.
       normal = normalize(mix(normal,nonPerturbedNormal,cliffBlend*.86)
                         + mat3(viewMatrix)*bump*nearN);
      }
     }`,
   );
 };

 mat.addEventListener('dispose', () => {
  grassDetailTex.dispose();
  rockDetailTex.dispose();
  albedoTex.dispose();
  normalTex.dispose();
  contacts.dispose();
 });
 const detail = new T.Group();
 detail.name = 'FourContinentsTerrainDetail';
 const tilePositions = new Map();
 const coarsePositions = new Map();
 const grading=gradingSites(world);
 const divisions = 4;
 const columns = chunksX*divisions;
 let totalTriangles=0;
 const groundHeight=tileSampler(world,tilePositions,columns,chunksZ*divisions,segX,segZ,sampleHeight);
 const coarseHeight=tileSampler(world,coarsePositions,chunksX,chunksZ,segX,segZ,sampleHeight);

 // Mobile strips share the same connectivity at each resolution. Clone
 // the typed grid instead of tessellating over two million cells in JS.
 const grids=[];
 function mobileGrid(width,depth,fine){
  const grid=grids[+fine]??=new T.PlaneGeometry(width,depth,segX,segZ).rotateX(-Math.PI/2);
  const tile=new T.BufferGeometry();
  tile.parameters=grid.parameters;
  tile.setIndex(grid.index);
  tile.setAttribute('position',grid.attributes.position.clone());
  return tile;
 }
 // A common lattice on both sides of every tile edge. The detailed layer
 // follows the source heightfield at 2.67 m. Cull deep ocean tiles entirely.
 function tile(parent, x0, z0, width, depth, fine) {
  const x1=x0+width, z1=z0+depth;
  const localRamps = localTrails(x0,z0,x1,z1);
  const geo=mobile?mobileGrid(width,depth,fine):new T.PlaneGeometry(width,depth,segX,segZ).rotateX(-Math.PI/2);
  // Edge normals also sample the first point in the neighbouring tile.
  const dx=width/segX,dz=depth/segZ;
  const sites=grading.filter(s=>s.x+s.rx+5>=x0-dx&&s.x-s.rx-5<=x1+dx&&
                               s.z+s.rz+5>=z0-dz&&s.z-s.rz-5<=z1+dz);
  const at=(a,b)=>gradeAt(sites,a,b,sampleHeight(a,b));
  const {position,uv}=geo.attributes;
  const lane = new Int16Array(position.count*3);
  let highest = -Infinity;
  for (let i=0;i<position.count;i++) {
   const x=x0+(i%(segX+1))*width/segX, z=z0+Math.floor(i/(segX+1))*depth/segZ;
   const h=at(x,z);
   if(localRamps.length) trailAt(localRamps,x,z,h,lane,3*i);
   highest=Math.max(highest,h);
   position.setY(i,h);
   if(uv)uv.setXY(i,(x-world.minX)/FOUR_CONTINENTS.width,(z-world.minZ)/FOUR_CONTINENTS.depth);
  }
  if (fine && highest < -4) { geo.dispose(); return; }
  const tx=Math.round((x0-world.minX)/width),tz=Math.round((z0-world.minZ)/depth);
  (fine?tilePositions:coarsePositions).set(tz*(fine?columns:chunksX)+tx,position);
  geo.setAttribute('lane',new T.BufferAttribute(lane,3,true));
  if(mobile)terrainNormals(geo,dx,dz);
  else geo.computeVertexNormals();
  // Both tiles on a seam use the same central difference. Averaging only
  // their own half-fan of triangles leaves a line across illuminated cliffs.
  const normal=new T.Vector3();
  function smoothEdge(i,j){
   const x=x0+i*dx,z=z0+j*dz;
   normal.set((at(x-dx,z)-at(x+dx,z))/(2*dx),1,(at(x,z-dz)-at(x,z+dz))/(2*dz)).normalize();
   geo.attributes.normal.setXYZ(j*(segX+1)+i,normal.x,normal.y,normal.z);
  }
  for(let i=0;i<=segX;i++){smoothEdge(i,0);smoothEdge(i,segZ);}
  for(let j=1;j<segZ;j++){smoothEdge(0,j);smoothEdge(segX,j);}
  const mesh=new T.Mesh(geo,mat);
  mesh.position.set(x0+width*.5,0,z0+depth*.5);
  mesh.receiveShadow=true;
  mesh.castShadow=shadowCast;
  mesh.matrixAutoUpdate=false;
  mesh.updateMatrix();
  parent.add(mesh);
  if (fine || !meta) totalTriangles+=geo.index.count/3;
 }
 for (let cz=0;cz<chunksZ;cz++) for (let cx=0;cx<chunksX;cx++) {
  const x=world.minX+cx*chunkW, z=world.minZ+cz*chunkD;
  yield;
  tile(group,x,z,chunkW,chunkD,false);
  if (!meta) continue;
  for (let j=0;j<divisions;j++) for (let i=0;i<divisions;i++) {
   yield;
   tile(detail,x+i*chunkW/divisions,z+j*chunkD/divisions,chunkW/divisions,chunkD/divisions,true);
  }
 }
 for(const grid of grids)grid?.dispose();
 // At strategic distances, a quadrant can share one draw without changing
 // the lattice or its normals. Keep the small tiles for the unbaked fallback,
 // which also serves near cameras when there is no detailed terrain layer.
 if(meta&&!mobile){
  const coarse=group.children.slice();
  group.clear();
  for(let z=0;z<chunksZ;z+=2)for(let x=0;x<chunksX;x+=2){
   const pieces=[0,1,chunksX,chunksX+1].map(i=>{
    const piece=coarse[z*chunksX+x+i];
    return piece.geometry.applyMatrix4(piece.matrix);
   });
   const quadrant=new T.Mesh(mergeGeometries(pieces),mat);
   quadrant.receiveShadow=true;quadrant.castShadow=shadowCast;quadrant.matrixAutoUpdate=false;
   group.add(quadrant);
   for(const geometry of pieces)geometry.dispose();
  }
 }
 detail.visible=false;
 return {group,detail,totalTriangles,rockDetailTex,groundHeight:meta?groundHeight:coarseHeight,coarseHeight};
}

function buildHighClouds() {
 const size = 256;
 const data = new Uint8Array(size * size * 4);
 for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
   const nx = (x / size) * 2 - 1, ny = (y / size) * 2 - 1;
   const radial = 1 - smoothstep(0.18, 0.95, Math.hypot(nx, ny));
   const n = fbm(x * 0.032 + 2.1, y * 0.032 - 1.4, 4);
   const a = clamp(radial * smoothstep(0.38, 0.72, n) * 0.42, 0, 0.42);
   const i = (y * size + x) * 4;
   data[i] = 244; data[i + 1] = 250; data[i + 2] = 255;
   data[i + 3] = Math.round(a * 255);
  }
 }
 const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
 tex.colorSpace = T.SRGBColorSpace;
 tex.needsUpdate = true;

 const mat = new T.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false});
 const geo = new T.PlaneGeometry(980, 620);
 geo.rotateX(-Math.PI / 2);

 const group = new T.Group();
 group.name = 'HighAltitudeClouds';
 for (const [x, y, z, s, rot] of [
  [210, 290, -960, 1.35, 0.2],
  [-1150, 310, -1180, 1.15, -0.4],
  [1420, 300, 860, 1.1, 0.6],
 ]) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.setScalar(s);
  m.rotation.y = rot;
  group.add(m);
 }
 return group;
}

export function buildTacticalOverlay(world, playerCount = 4) {
 const group = new T.Group();
 group.name = 'TacticalOverlay';

 const factionColors = ['#38e0d0', '#f05a4f', '#f4c553', '#60a5fa'];
 const spawns = getFourContinentsSpawns(playerCount);

 spawns.forEach((s, idx) => {
  const h = sampleFourContinents(s.x, s.z).height;
  const color = factionColors[idx % factionColors.length];
  const ring = new T.Mesh(
   new T.RingGeometry(18, 22, 32),
   new T.MeshBasicMaterial({color, side: T.DoubleSide, transparent: true, opacity: 0.85}),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(s.x, h + 0.6, s.z);
  group.add(ring);

  const beacon = new T.Mesh(
   new T.CylinderGeometry(2.4, 3.2, 22, 12),
   new T.MeshBasicMaterial({color, transparent: true, opacity: 0.72}),
  );
  beacon.position.set(s.x, h + 11, s.z);
  group.add(beacon);
 });

 const oilGeo = new T.CylinderGeometry(2.0, 2.6, 8, 8);
 const oilInst = new T.InstancedMesh(oilGeo, new T.MeshBasicMaterial({color: '#f59e0b'}), world.oil.length);
 const dummy = new T.Object3D();
 world.oil.forEach((o, i) => {
  dummy.position.set(o.x, Math.max(1.8, sampleFourContinents(o.x, o.z).height) + 4.2, o.z);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.setScalar(1);
  dummy.updateMatrix();
  oilInst.setMatrixAt(i, dummy.matrix);
 });
 oilInst.instanceMatrix.needsUpdate = true;
 group.add(oilInst);

 const crysGeo = new T.OctahedronGeometry(3.4, 0);
 const crysInst = new T.InstancedMesh(crysGeo, new T.MeshBasicMaterial({color: '#22d3ee'}), world.nodes.length);
 world.nodes.forEach((n, i) => {
  dummy.position.set(n.x, sampleFourContinents(n.x, n.z).height + 4.2, n.z);
  dummy.updateMatrix();
  crysInst.setMatrixAt(i, dummy.matrix);
 });
 crysInst.instanceMatrix.needsUpdate = true;
 group.add(crysInst);

 const harborMat = new T.MeshBasicMaterial({color: '#38bdf8', transparent: true, opacity: 0.68, side: T.DoubleSide});
 for (const hb of HARBORS) {
  const strip = new T.Mesh(new T.PlaneGeometry(hb.length, 6), harborMat);
  strip.rotation.x = -Math.PI / 2;
  strip.rotation.z = hb.facing;
  strip.position.set(hb.x, 1.5, hb.z);
  group.add(strip);
 }

 const rampMat = new T.MeshBasicMaterial({color: '#a3e635', transparent: true, opacity: 0.75, side: T.DoubleSide});
 for (const p of PLATEAUS) {
  for (const r of p.ramps) {
   const dx = r.x2 - r.x1, dz = r.z2 - r.z1;
   const len = Math.hypot(dx, dz);
   const mx = (r.x1 + r.x2) * 0.5, mz = (r.z1 + r.z2) * 0.5;
   const m = new T.Mesh(new T.PlaneGeometry(r.width, len), rampMat);
   m.rotation.x = -Math.PI / 2;
   m.rotation.z = -Math.atan2(dx, dz);
   m.position.set(mx, 6.2, mz);
   group.add(m);
  }
 }

 return group;
}

/**
 * Load offline Blender-baked 1536×1280 hydraulic-erosion Albedo, Normal & 16-bit Height-Depth maps.
 * Returns null gracefully if running headless or if files are absent.
 */
export async function loadBakedFourContinentsAssets(baseUrl = './maps/four-continents') {
 if (typeof fetch !== 'function' || typeof document === 'undefined') return null;
 try {
  const metaRes = await fetch(`${baseUrl}/meta.json`);
  if (!metaRes.ok) return null;
  const meta = await metaRes.json();

  const loader = new T.TextureLoader();
  const loadTex = (url, isSRGB) => new Promise((resolve, reject) => {
   loader.load(url, tex => {
    tex.colorSpace = isSRGB ? T.SRGBColorSpace : T.NoColorSpace;
    tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.magFilter = T.LinearFilter;
    tex.generateMipmaps = true;
    tex.flipY = false;
    tex.needsUpdate = true;
    resolve(tex);
   }, undefined, reject);
  });

  const [albedoTex, normalTex, heightDepthTex, industry, granite] = await Promise.all([
   loadTex(`${baseUrl}/albedo.png`, true),
   loadTex(`${baseUrl}/normal.png`, false),
   loadTex(`${baseUrl}/height-depth.png`, false),
   loadIndustryKit(baseUrl), loadGraniteKit(baseUrl),
  ]);

  // Decode 16-bit eroded heightfield from height-depth.png via offscreen canvas
  const img = heightDepthTex.image;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, img.width, img.height).data;
  const heights = new Float32Array(img.width * img.height);
  const range = meta.maxHeight - meta.minHeight;
  for (let i = 0; i < heights.length; i++) {
   const hi = px[i * 4];
   const lo = px[i * 4 + 1];
   const u16 = (hi << 8) | lo;
   // Blender sculpts the deeper shelf in B. Retain the 16-bit swash and
   // land profile in RG to keep tiny height differences on the beach.
   const depth = 20 * px[i * 4 + 2] / 255;
   heights[i] = depth > 1.9 ? -depth : meta.minHeight + (u16 / 65535) * range;
  }

  // Game collision includes raised landing pads. Under each real deck the
  // visible mesh follows the undisturbed seabed, including its outer shelf.
  for (const p of OFFSHORE_PLATFORMS) {
   const cx=(p.x-meta.minX)*img.width/meta.width-.5;
   const cy=(p.z-meta.minZ)*img.height/meta.depth-.5;
   const r=Math.ceil((p.radius+6)*img.width/meta.width);
   for (let y=Math.max(0,Math.floor(cy-r));y<=Math.min(img.height-1,cy+r);y++) {
    for (let x=Math.max(0,Math.floor(cx-r));x<=Math.min(img.width-1,cx+r);x++) {
     if ((x-cx)**2+(y-cy)**2>r*r) continue;
     const i=y*img.width+x;
     heights[i]=-20*px[i*4+2]/255;
    }
   }
  }
  const sampleHeight = (wx, wz) => {
   const u = clamp((wx - meta.minX) / meta.width * img.width - 0.5, 0, img.width - 1);
   const v = clamp((wz - meta.minZ) / meta.depth * img.height - 0.5, 0, img.height - 1);
   const x0 = Math.floor(u), y0 = Math.floor(v);
   const x1 = Math.min(img.width - 1, x0 + 1), y1 = Math.min(img.height - 1, y0 + 1);
   const fx = u - x0, fy = v - y0;
   const h00 = heights[y0 * img.width + x0];
   const h10 = heights[y0 * img.width + x1];
   const h01 = heights[y1 * img.width + x0];
   const h11 = heights[y1 * img.width + x1];
   return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
  };

  return {albedoTex, normalTex, depthTex: heightDepthTex, sampleHeight, meta, industry, granite};
 } catch (err) {
  console.warn('[four-continents] Failed to load Blender baked assets, falling back to procedural:', err);
  return null;
 }
}

export function buildFourContinentsScene(...args){
 return finishScenery(sceneSteps(...args));
}

function* sceneSteps(world,bakedAssets=null,natureKits=null,options={}) {
 const {shadowCastScenery = true} = options;
 const mobile=!!options.mobileQuality;
 const root = new T.Group();
 root.name = 'FourContinentsScene';

 const useBaked = !!bakedAssets;
 const textures = useBaked
  ? bakedAssets
  : {...bakeTerrainTextures(world), sampleHeight: (x, z) => sampleFourContinents(x, z).naturalHeight};

 const {stamp, texture: contacts} = createContactMap(world);
 const {group: terrainChunks, detail, totalTriangles, rockDetailTex, groundHeight,coarseHeight} = yield* buildChunkedTerrain(world, textures, contacts, shadowCastScenery,mobile);
 yield;
 const bridges = buildSeaBridges(bakedAssets?.industry, groundHeight);
 const platforms = buildOffshorePlatforms(bakedAssets?.industry);
 const islets = buildIsletResources(world,bakedAssets?.industry,rockDetailTex,groundHeight);
 const landings = bakedAssets?.industry?.Landing ? planLandings(world,groundHeight) : [];
 const aprons = buildBaseAprons(world,groundHeight);
 const distantAprons = buildBaseAprons(world,coarseHeight);
 distantAprons.name='DistantBaseAprons';
 distantAprons.visible=false;
 root.add(distantAprons);
 const {group: forests, treeCount, canopy, middle, updateTrees,positions} = yield* buildInstancedForestsSteps(world, groundHeight, natureKits, stamp, landings,textures.albedoTex);
 const {group: rocks, rockCount} = yield* buildGraniteSteps(world, groundHeight, bakedAssets?.granite, stamp, rockDetailTex, landings,textures.albedoTex);
 addLandings(rocks,bakedAssets?.industry?.Landing,landings);
 if(options.battle)groundHeight.clearance=yield* sceneryClearanceSteps(world,rocks,positions);
 const {group: foliage, foliageCount} = yield* buildGroundFoliageSteps(world, groundHeight, natureKits, stamp,positions);
 const ocean = yield* buildOceanSteps(world, textures, rocks, bridges, platforms, options.marineFog);
 yield;
 const clouds = buildHighClouds();

 root.add(terrainChunks, detail, ocean.mesh, bridges, platforms, aprons, forests, rocks, foliage, clouds, islets.group);
 if (canopy) {
  root.add(canopy,middle);
  canopy.visible=false;
  middle.visible=false;
 }
 const skyline = new T.Group();
 skyline.name = 'DistantCliffs';
 skyline.visible = false;
 for (const mesh of rocks.children) {
  if (!mesh.name.startsWith('Cliff')) continue;
  const distant = mesh.clone();
  // Keep the exact placement and tint. Both LODs share a local envelope.
  distant.geometry=bakedAssets?.granite?.[mesh.name+'_Far']?.geometry??mesh.geometry;
  distant.castShadow = false;
  skyline.add(distant);
 }
 root.add(skyline);
 yield;
 const updateSectors=yield* scenerySectorSteps({bridges,platforms,skyline,canopy,forests,middle,rocks,foliage,terrainChunks,detail,mobile});
 const updateShadows=options.battle?sceneryShadows(root):null;
 const updateDecks=bindBridgeSpans(root,bridges);
 const scree = rocks.getObjectByName('Scree');
 const updateCamera = (camera, actors, low, tracks, seconds) => {
  const surface=ocean.updateCamera(camera, actors, low, tracks, seconds);
  surface.granite=bakedAssets?.granite;
  surface.rockTexture=rockDetailTex;
  surface.groundHeight=groundHeight;
  const h = sceneryHeight(camera);
  const budget=sceneryBudget(options.mobileQuality?.());
  detail.visible = !!bakedAssets && h < budget.terrain-(detail.visible ? 0 : 70);
  terrainChunks.visible = !detail.visible;
  aprons.visible=detail.visible;
  distantAprons.visible=!detail.visible;
  updateTrees?.(h*budget.treeScale,h,budget.overview);
  foliage.visible = h < budget.foliage-(mobile&&!foliage.visible?12:0);
  rocks.visible = h < budget.rocks-(rocks.visible ? 0 : 50);
  skyline.visible = !rocks.visible;
  if (scree) scree.visible = h < budget.scree;
  clouds.visible = camera.position.y > 1500;
  updateShadows?.(Math.abs(camera.position.y),low);
  updateSectors(camera);
  if(!options.battle) islets.update(camera.position.y);
  return surface;
 };

 // Local workers can replace the initial world with a structured clone
 // before the asynchronous terrain load resolves.
 let detach,current;
 function bindGround(next){
  if(current===next) return;
  detach?.();
  current=next;
  detach=next?.mapId===world.mapId ? bindVisibleGround(next,groundHeight) : null;
 }
 if(options.battle){
  bindGround(world);
  // BattleView releases each geometry/material once. Textures and the
  // per-mesh instance buffers need their own release, including hidden LODs.
  // Terrain and ocean materials already own their separate texture atlases.
  const release=()=>{
   aprons.geometry.removeEventListener('dispose',release);
   bindGround(null);
   const maps=new Set();
   for(const layer of [forests,middle,canopy,foliage,clouds])layer?.traverse(mesh=>{
    if(mesh.isMesh)for(const value of Object.values(mesh.material))if(value?.isTexture)maps.add(value);
   });
   for(const map of maps)map.dispose();
   root.traverse(mesh=>{if(mesh.isInstancedMesh)mesh.dispose();});
  };
  aprons.geometry.addEventListener('dispose',release);
 }
 return {
  root,
  bindGround,
  updateCamera,
  updateCrossings(states){updateDecks(states);ocean.updateShadows(states);},
  updateIslets:islets.update,
  landings,
  stats: {
   width: FOUR_CONTINENTS.width,
   depth: FOUR_CONTINENTS.depth,
   gridCells: world.cols * world.rows,
   terrainChunks: terrainChunks.children.length,
   terrainTriangles: Math.round(totalTriangles),
   detailTiles: detail.children.length,
   treeCount,
   rockCount,
   foliageCount,
   bridgeCount: BRIDGES.length,
   platformCount: OFFSHORE_PLATFORMS.length,
   harborCount: HARBORS.length,
   graniteKit: !!bakedAssets?.granite,
   industryKit: !!bakedAssets?.industry,
   source: useBaked
    ? `Blender 地形 ${bakedAssets.meta.texW}×${bakedAssets.meta.texH}`
    : '程序化实时烘焙',
  },
 };
}

// Draw a cheap public terrain preview immediately while Blender assets and
// geometry stream in. No units, resource deposits or fog data are baked in.
function previewGround(world){
 const {cols,rows,terrain}=world;
 if(!cols||!rows||terrain?.length!==cols*rows)return null;
 const p=world.palette??FOUR_CONTINENTS.palette;
 const colors=[];
 for(const [type,name] of [[TERRAIN.LAND,'ground'],[TERRAIN.WATER,'water'],[TERRAIN.ROCK,'rock'],[TERRAIN.BRIDGE,'road']]){
  colors[type]=new T.Color(p[name]??FOUR_CONTINENTS.palette[name]).getHex();
 }
 const data=new Uint8Array(cols*rows*4);
 for(let i=0;i<terrain.length;i++){
  const rgb=colors[terrain[i]]??colors[TERRAIN.LAND];
  data[4*i]=rgb>>16;data[4*i+1]=rgb>>8;data[4*i+2]=rgb;data[4*i+3]=255;
 }
 const map=new T.DataTexture(data,cols,rows);
 map.colorSpace=T.SRGBColorSpace;
 map.flipY=true;
 map.minFilter=map.magFilter=T.LinearFilter;
 map.needsUpdate=true;
 return map;
}

/**
 * Synchronous entry point for BattleView / makeFrontier(world).
 * Immediately returns a valid FrontierTerrain Group with matching userData, and
 * asynchronously streams in the 1536×1280 Blender baked maps + real GLTF forests & rocks.
 */
export function createFourContinentsFrontier(world,mobileQuality=null) {
 const root = new T.Group();
 root.name = 'FrontierTerrain';
 root.userData.world = {
  mapId: world.mapId,
  minX: world.minX,
  maxX: world.maxX,
  minZ: world.minZ,
  maxZ: world.maxZ,
 };
 root.userData.surfaceStyle = 'wanxiang-four-continents';
 root.userData.topologyVersion = world.topologyVersion;
 root.userData.courtyardCount = world.spawnLocations?.length ?? 4;
 root.userData.biome = world.mapId;
 root.userData.detailVersion = 15;

 const preview=mobileQuality?previewGround(world):null;
 const extra=preview?0:4000;
 const placeholder = new T.Mesh(
  new T.PlaneGeometry(FOUR_CONTINENTS.width + extra, FOUR_CONTINENTS.depth + extra).rotateX(-Math.PI / 2),
  preview?new T.MeshBasicMaterial({map:preview}):new T.MeshStandardMaterial({color: '#0d263e', roughness: 0.4, metalness: 0.15}),
 );
 placeholder.position.y = -0.1;
 placeholder.name = 'FourContinentsBackdrop';
 root.add(placeholder);
 const camp=preview?buildBaseAprons(world):null;
 if(camp)root.add(camp);
 let released=false;
 placeholder.geometry.addEventListener('dispose',()=>{released=true;preview?.dispose();});

 if (typeof fetch === 'function' && typeof document !== 'undefined') {
  Promise.all([
   loadBakedFourContinentsAssets('./maps/four-continents'),
   loadNatureGltfKits('./vendor/quaternius-nature-megakit','./maps/four-continents',!!mobileQuality),
  ]).then(async ([baked,natureKits])=>{
   const active=()=>!released&&!!root.parent;
   if(!active())return;
   const steps=sceneSteps(world,baked,natureKits,{shadowCastScenery:false,battle:true,mobileQuality});
   const built=mobileQuality?await loadScenery(steps,active):finishScenery(steps);
   if(!built)return;
   root.remove(placeholder);
   placeholder.geometry.dispose();
   placeholder.material.dispose();
   if(camp){
    root.remove(camp);
    camp.geometry.dispose();
    // Keep the already compiled paving material when the fitted mesh arrives.
    const fitted=built.root.getObjectByName('BaseConcreteAprons');
    fitted.material.dispose();
    fitted.material=camp.material;
   }
   root.add(built.root);
   root.userData.stats = built.stats;
   root.userData.bindGround = built.bindGround;
   root.userData.updateCamera = built.updateCamera;
   root.userData.updateIslets = built.updateIslets;
   root.userData.updateCrossings = built.updateCrossings;
  }).catch(err => {
   console.warn('[four-continents] Async frontier load failed:', err);
  });
 }

 return root;
}
