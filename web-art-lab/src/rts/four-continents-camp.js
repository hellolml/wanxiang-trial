import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {FOUR_CONTINENTS, getFourContinentsSpawns} from './four-continents.js';

// Coordinates relative to the headquarters, in metres. Each road begins on the
// hardstand and tapers into a work area at one of the three home deposits.
const tracks = [
 [-7, 5, -24, 24],
 [2, 6, 24, 24],
 [-7, 3, 0, 36],
];

export function campGroundClearance(x, z, radius=0) {
 if (z < -9-radius || z > 42+radius || Math.abs(x) > 30+radius) return false;
 if (z < 15+radius && x > -17-radius && x < 12+radius) return true;
 for (const [x0, z0, x1, z1] of tracks) {
  const t = Math.min(1, Math.max(0, (z - z0) / (z1 - z0)));
  const dx = x - x0 - (x1 - x0) * t * t * (2 - t);
  const slope = (x1 - x0) / (z1 - z0) * t * (4 - 3 * t);
  if (Math.hypot(dx / Math.sqrt(1 + slope * slope), Math.max(0, z - z1)) < 3.1+radius ||
      Math.hypot(x - x1, z - z1) < 4.5+radius) return true;
 }
 return false;
}

const trackShader = tracks.map(route => `
 campRoad(p, vec4(${route.map(x => x.toFixed(1)).join(', ')}), road, yard, wheel);`).join('');

const paving = /* glsl */`
varying vec2 vCamp;

float campHash(vec2 p) {
 vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
 a += dot(a, a.yzx + 33.33);
 return fract((a.x + a.y) * a.z);
}
float campNoise(vec2 p) {
 vec2 i = floor(p), f = fract(p);
 f = f * f * (3.0 - 2.0 * f);
 return mix(mix(campHash(i), campHash(i + vec2(1., 0.)), f.x),
            mix(campHash(i + vec2(0., 1.)), campHash(i + 1.), f.x), f.y);
}
float campBand(float d, float halfWidth, float aa) {
 return (1. - smoothstep(halfWidth - aa, halfWidth + aa, abs(d))) * min(1., halfWidth / aa);
}
float campBox(vec2 p, vec2 halfSize) {
 vec2 d = abs(p) - halfSize;
 return max(d.x, d.y);
}
void campRoad(vec2 p, vec4 segment, inout float road, inout float yard, inout float wheel) {
 vec2 span = segment.zw - segment.xy;
 float t = clamp((p.y - segment.y) / span.y, 0., 1.);
 float x = segment.x + span.x * t * t * (2. - t);
 float slope = span.x / span.y * t * (4. - 3. * t);
 float side = (p.x - x) * inversesqrt(1. + slope * slope);
 float ends = max(segment.y - p.y, p.y - segment.w);
 road = min(road, length(vec2(side, max(0., ends))));
 yard = min(yard, length(p - segment.zw));
 wheel = min(wheel, max(abs(abs(side) - .84), ends));
}

vec4 campSurface(vec2 p, out float relief) {
 // Corner cuts at the apron, a crowned pair of ruts on each access track.
 float pixel = max(.004, max(fwidth(p.x), fwidth(p.y)));
 vec2 b = abs(p - vec2(-2.5, 3.5)) - vec2(11.5, 8.5);
 float edge = max(max(b.x, b.y), (b.x + b.y + 1.65) * .7071);
 float road = 100., yard = 100., wheel = 100.;
 ${trackShader}
 if (min(min(edge, road - 2.6), yard - 3.5) > 2.) discard;

 float aa = .65 * pixel;
 float closeUp = 1. - smoothstep(.05, .22, pixel);
 float damp = campNoise(p * .22);
 float dirt = campNoise(p * 1.7);
 float grit = mix(.5, campNoise(p * 10.5), closeUp);
 float grain = mix(.5, campNoise(p * 23.7), 1. - smoothstep(.015, .07, pixel));
 float shoulder = (dirt - .5) * .95 + (damp - .5) * 1.9 + (grit - .5) * .52;
 float footprint = min(edge - .55, min(road - 1.65, yard - 2.35)) + shoulder;
 float opacity = 1. - smoothstep(-.36, 1.22, footprint);
 float concrete = 1. - smoothstep(-.07 - aa, .07 + aa, edge + (grit - .5) * .09);

 // Dust settles in the grooved outer lanes. The broad stains remain on zoom-out.
 vec3 earth = mix(vec3(.195, .143, .087), vec3(.42, .345, .203), .55 * damp + .45 * dirt);
 earth *= 1. + (grit - .5) * .24 + (grain - .5) * .35;
 float pebble = smoothstep(.76, .92, grit) * closeUp;
 earth = mix(earth, vec3(.42,.385,.31), pebble * .5);
 earth *= 1. - .23 * (1. - smoothstep(.01, .47, abs(edge)));
 float rut = 1. - smoothstep(.08, .24 + aa, wheel);
 float rub = 1. - smoothstep(.13, .65, wheel);
 float tread = closeUp * campBand(mod(p.y + .42 * wheel, .225) - .1125, .055, aa);
 float track = (.16 * rub + rut * (.26 + .11 * tread)) * (.38 + dirt * .45 + grit * .22);
 earth *= 1. - track;
 relief = (.008 * pebble + .006 * (grit - .5) - .016 * rut) * closeUp;
 if (concrete <= 0.) return vec4(earth, opacity);

 // Precast slabs, narrow expansion cuts, broken edges and mineral aggregate.
 vec2 tile = (p + vec2(1.65, .4)) / vec2(3.20, 2.40);
 vec2 uv = fract(tile);
 vec2 toCut = (.5 - abs(uv - .5)) * vec2(3.2, 2.4);
 float seam = min(toCut.x, toCut.y);
 float seed = campHash(floor(tile) + 3.51);
 float chip = smoothstep(.7, .91, grit) * .037;
 float joint = campBand(seam, .016 + chip, aa);
 float bevel = 1. - smoothstep(.008, .075 + pixel, seam);
 float wear = 1. - smoothstep(0., .18, seam);
 vec3 slab = mix(vec3(.225,.241,.233), vec3(.312,.31,.271), seed);
 slab *= .89 + .16 * damp + .08 * (dirt - .5) + .10 * (grit - .5) + .19 * (grain - .5);
 slab *= 1. - joint * .52 - bevel * .115 - wear * .05;
 float surface = -.011 * bevel + .002 * (grit - .5);

 // Sparse repaired slabs and short stress cracks terminating at a joint.
 float crack = abs(uv.x - .2 - .44 * uv.y - .055 * (dirt - .5) - .023 * (grit - .5));
 slab *= 1. - .34 * step(.85, seed) * closeUp * campBand(crack * 3.2, .012, aa);
 float repair = campBox(uv - vec2(.6,.46), vec2(.245,.33)) + .024 * (grit - .5);
 slab *= 1. - .115 * step(seed, .07) * (1. - smoothstep(-.02,.02,repair));

 // Six-metre turning radius from the garage to the east service lane.
 vec2 turn = p - vec2(-1., 2.85);
 float bend = turn.x < 0. ? length(turn) - 6. : turn.y - 6.;
 float turning = (1. - smoothstep(3.4, 5.6, p.x)) * smoothstep(2.7, 4.1, p.y);
 float polishing = 1. - smoothstep(.075, .37, abs(abs(bend) - .84));
 slab *= 1. - track * .63 - .125 * polishing * turning * (.54 + .65 * dirt);
 float oil = length((p - vec2(-6.2, 3.8)) * vec2(1.25,.8)) + .28 * (dirt + grit - 1.);
 slab *= .78 + .22 * smoothstep(.1, .76, oil);

 // Galvanised trench grates along the shoulders and across the garage run.
 vec2 drain = vec2(abs(abs(p.x + 2.5) - 10.67), p.y);
 float slotEnd = abs(p.y - 3.5) - 5.7;
 if (abs(p.x + 7.) < 2.9) {
  drain = vec2(abs(p.y - 10.75), p.x);
  slotEnd = abs(p.x + 7.) - 2.75;
 }
 float grate = (1. - smoothstep(-aa, aa, max(drain.x - .22, slotEnd)));
 float grille = campBand(mod(drain.y, .158) - .079, .038, aa) * closeUp;
 float lip = smoothstep(.153-aa, .185+aa, drain.x);
 float bracket = campBand(mod(drain.y, 1.4) - .7, .045, aa);
 vec3 iron = mix(vec3(.058,.065,.06), vec3(.20,.22,.205), max(max(grille,lip),bracket));
 slab = mix(slab, iron, grate);
 surface -= .012 * grate * (1. - lip) * (1. - .5 * grille);
 vec2 hatch = p - vec2(6.2, 8.9);
 float r = length(hatch);
 float cap = 1. - smoothstep(.54-aa, .54+aa, r);
 float ring = campBand(r - .44, .036, aa);
 vec3 lid = vec3(.13,.147,.14) * (.92 + .3 * grit - .55 * ring);
 slab = mix(slab, lid, cap);

 // Worn cream traffic guides and safety paint, concentrated at equipment doors.
 vec2 door = vec2(abs(p.x + 7.), p.y);
 float stopLine = campBox(door - vec2(0., 3.05), vec2(1.92, .083));
 float bay = campBox(vec2(abs(abs(p.x - 2.) - 1.65), p.y - 5.2), vec2(.058, 1.87));
 float corner = min(abs(door.x - 2.43) - .055, abs(p.y + 3.05) - .055);
 corner = max(corner, campBox(p - vec2(-7., -.3), vec2(2.48, 2.79)));
 float guides = min(min(stopLine, bay),corner);
 float dash = campBox(vec2(abs(door.x - 2.), mod(p.y,1.68) - .84), vec2(.058,.44));
 guides = min(guides,max(dash,abs(p.y - 7.85) - 2.24));
 float paint = (1. - smoothstep(-aa,aa,guides)) * (1. - smoothstep(.12,.55,pixel));
 float enamel = .43 + .20 * dirt + .32 * grit;
 slab = mix(slab, vec3(.76,.735,.56), paint * enamel);
 float stripes = campBox(door - vec2(2.04,4.1),vec2(.215,1.35));
 float diagonal = mod(door.x + door.y,.86);
 float yellow = mix(.5,campBand(diagonal-.43,.215,aa),1.-smoothstep(.16,.46,pixel));
 vec3 stripe = mix(vec3(.043,.045,.041),vec3(.91,.53,.043),yellow);
 slab = mix(slab, stripe, enamel * (1.-smoothstep(-aa,aa,stripes)));
 float stripeEdge = campBand(edge + .41, .07, aa) * smoothstep(3., 4.3, road);
 slab = mix(slab, vec3(.79,.47,.072), stripeEdge * enamel);
 slab = mix(slab, earth, .42 * smoothstep(-.92,.06,edge + .29 * (dirt - .5)));
 relief = mix(relief, surface * closeUp, concrete);
 return vec4(mix(earth,slab,concrete), max(opacity, concrete));
}
`;

// Share the land lattice and diagonal exactly, including non-integer Z pitch.
// A flat rectangle clips the approach tracks on the east bridge deployments.
export function apronGeometry(world, site, height) {
 const {dx,dz}=height;
 const x0=world.minX+Math.floor((site.x-32-world.minX)/dx)*dx;
 const z0=world.minZ+Math.floor((site.z-11-world.minZ)/dz)*dz;
 const nx=Math.ceil((site.x+32-x0)/dx),nz=Math.ceil((site.z+43-z0)/dz);
 const pad=new T.PlaneGeometry(nx*dx,nz*dz,nx,nz);
 const {position,uv}=pad.attributes;
 for(let i=0;i<position.count;i++){
  const x=x0+(i%(nx+1))*dx, z=z0+Math.floor(i/(nx+1))*dz;
  position.setXYZ(i,x,height(x,z)+.012,z);
  uv.setXY(i,(x-site.x+32)/64,(43-z+site.z)/54);
 }
 pad.computeVertexNormals();
 return pad;
}

export function buildBaseAprons(world,height) {
 const material = new T.MeshStandardMaterial({
  roughness: .91, metalness: .025, transparent: true, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
 });
 material.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader
   .replace('#include <common>', '#include <common>\nvarying vec2 vCamp;')
   .replace('#include <begin_vertex>', `#include <begin_vertex>
    vCamp = vec2(uv.x * 64. - 32., 43. - uv.y * 54.);
   `);
  shader.fragmentShader = shader.fragmentShader
   .replace('#include <common>', `#include <common>\n${paving}`)
   .replace('#include <color_fragment>', `#include <color_fragment>
    float campRelief;
    diffuseColor = campSurface(vCamp, campRelief);
   `)
   .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    vec3 dxCamp = dFdx(-vViewPosition), dyCamp = dFdy(-vViewPosition);
    vec3 txCamp = cross(dyCamp, normal), tyCamp = cross(normal, dxCamp);
    float detCamp = dot(dxCamp, txCamp);
    vec3 bumpCamp = dFdx(campRelief)*txCamp + dFdy(campRelief)*tyCamp;
    normal = normalize(normal - bumpCamp * sign(detCamp) / max(abs(detCamp), 1.e-7));
   `);
 };
 material.customProgramCacheKey = () => 'four-continents-camp-v1';
 const pads = (world.spawnLocations ?? getFourContinentsSpawns(4)).map(s => {
  if(height?.dx) return apronGeometry(world,s,height);
  const pad = new T.PlaneGeometry(64, 54).rotateX(-Math.PI / 2);
  return pad.translate(s.x, FOUR_CONTINENTS.plainsHeight + .018, s.z + 16);
 });
 const mesh = new T.Mesh(mergeGeometries(pads, false), material);
 pads.forEach(pad => pad.dispose());
 mesh.name = 'BaseConcreteAprons';
 // Paint before selection rings and ghost buildings, even when the combined
 // bounding sphere sorts behind the camera looking out from a corner base.
 mesh.renderOrder = -1;
 mesh.receiveShadow = true;
 return mesh;
}
