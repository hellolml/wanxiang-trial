import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MAPS, createMapWorld, terrainAt, terrainLineClear, terrainPassable, shorePoint} from '../src/rts/maps.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {deserializeBattle,serializeBattle,snapshotForTeam} from '../src/rts/serialization.js';
import {terrainRectangles} from '../src/rts/terrain-grid.js';
import {terrainElevation} from '../src/rts/terrain-elevation.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {
 FOUR_CONTINENTS,
 BRIDGES,
 PLATEAUS,
 OFFSHORE_PLATFORMS,
 bridgeHeightAt,
 bridgeProfile,
 createFourContinentsWorld,
 onAccessLane,
 sampleFourContinents,
} from '../src/rts/four-continents.js';
import {buildFourContinentsScene, buildTacticalOverlay} from '../src/rts/four-continents-scene.js';
import {buildIsletResources, planLandings} from '../src/rts/four-continents-islets.js';
import {WINGWALL_OFFSET} from '../src/rts/four-continents-industry.js';

// The terrain checks below only read the same four-player layout.
const terrainWorld = createFourContinentsWorld(4);
const pointAlong = (line, t) => ({
 x: line.x1 + t * (line.x2 - line.x1),
 z: line.z1 + t * (line.z2 - line.z1),
});

test('four-continents fits inside navigation.js fixed typed-buffer limit (262,144)', () => {
 const world = terrainWorld;
 assert.equal(world.cols, 512);
 assert.equal(world.rows, 427);
 assert.equal(world.terrain.length, 218624);
 assert.equal(world.elevation.length, 218624);
 assert.ok(world.terrain.length < 262144);
 assert.equal(FOUR_CONTINENTS.width, 4096);
 assert.equal(FOUR_CONTINENTS.depth, 3416);
});

test('deployment preview covers the typed terrain including all bridge cells', () => {
 const w=terrainWorld;
 const preview=new Uint8Array(w.terrain.length).fill(255);
 for(const r of terrainRectangles(w)){
  for(let z=r.minZ; z<r.maxZ; z+=w.cellSize){
   const row=(z-w.minZ)/w.cellSize*w.cols;
   preview.fill(r.value,row+(r.minX-w.minX)/w.cellSize,row+(r.maxX-w.minX)/w.cellSize);
  }
 }
 assert.deepEqual(preview,w.terrain);
});

test('new 8m map saves and team snapshots round-trip without accepting a different grid', () => {
 const sim=new BaseBattle({mapId:FOUR_CONTINENTS.id,playerCount:4,ai:false});
 const save=serializeBattle(sim);
 const loaded=deserializeBattle(save);
 assert.deepEqual(loaded.world.terrain,sim.world.terrain);
 assert.deepEqual(loaded.world.elevation,sim.world.elevation);
 const team=deserializeBattle(snapshotForTeam(sim,0));
 assert.ok(Object.isFrozen(team.world.terrain));
 assert.deepEqual(team.world.terrain,Array.from(sim.world.terrain));
 save.state.world.cellSize=4;
 assert.throws(()=>deserializeBattle(save),/拓扑/);
});

test('4 / 8 / 16 player spawns sit on flat T0 LAND with >= 32m clear radius', () => {
 for (const count of [4, 8, 16]) {
  const world = count === 4 ? terrainWorld : createFourContinentsWorld(count);
  assert.equal(world.spawnLocations.length, count);
  for (const sp of world.spawnLocations) {
   for (const [dx, dz] of [[0, 0], [28, 0], [-28, 0], [0, 28], [0, -28], [20, 20], [-20, -20]]) {
    const p = {x: sp.x + dx, z: sp.z + dz};
    assert.equal(sampleFourContinents(p.x, p.z).height, FOUR_CONTINENTS.plainsHeight, `spawn ${sp.seat} must have flat geometry`);
    assert.equal(terrainAt(world, p), 'land', `spawn ${sp.seat} offset (${dx},${dz}) must be land`);
    const col = Math.floor((p.x - world.minX) / world.cellSize);
    const row = Math.floor((p.z - world.minZ) / world.cellSize);
    assert.equal(world.elevation[row * world.cols + col], 0, `spawn ${sp.seat} must be T0 elevation`);
   }
  }
 }
});

test('all oil wells including 8 offshore platforms have >= 6m buildable LAND clearance', () => {
 const world = createFourContinentsWorld(8);
 assert.equal(OFFSHORE_PLATFORMS.length, 8);
 for (const o of world.oil) {
  for (const [dx, dz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [-4, -4]]) {
   assert.equal(
    terrainAt(world, {x: o.x + dx, z: o.z + dz}),
    'land',
    `oil ${o.id} at (${o.x},${o.z}) offset (${dx},${dz}) must be LAND`,
   );
  }
 }
});

test('3 full 20m bridges and the islet bridge connect land across both approaches at deck height', () => {
 const world = terrainWorld;
 assert.equal(BRIDGES.length, 4);
 assert.equal(BRIDGES.filter(b => b.full).length, 3);
 for (const b of BRIDGES) {
  const {length, extension, ramp, top} = bridgeProfile(b);
  const at = distance => pointAlong(b, distance / length);
  const start = at(-extension), end = at(length + extension);
  assert.equal(terrainAt(world, start), 'land', b.id + ' start');
  assert.equal(terrainAt(world, end), 'land', b.id + ' end');
  assert.ok(terrainLineClear(world, start, end, 'ground', 1), b.id + ' has a gap');
  if (b.full) {
   assert.equal(b.width, 20);
   assert.equal(terrainAt(world, at(length / 2)), 'bridge', b.id + ' midpoint');
  }
  assert.equal(top, b.full ? 12 : 7);
  assert.equal(bridgeHeightAt(b, length / 2), top);
  for (const distance of [0, ramp / 2, ramp, (length + 2 * extension) / 2]) {
   const expected = FOUR_CONTINENTS.plainsHeight + (top - FOUR_CONTINENTS.plainsHeight) * Math.min(1, distance / ramp);
   for (const station of [distance - extension, length + extension - distance]) {
    const deck = bridgeHeightAt(b, station);
    assert.ok(Math.abs(deck - expected) < 1e-6, `${b.id} deck at ${station}m`);
    assert.ok(Math.abs(terrainElevation(world, at(station)) - deck) < 1e-6, `${b.id} vehicle at ${station}m`);
   }
  }
 }
});

test('T1 plateaus have passable centers and continuous ground vehicle heights up every ramp', () => {
 const world = terrainWorld;
 for (const p of PLATEAUS) {
  assert.equal(terrainAt(world, {x: p.cx, z: p.cz}), 'land', `plateau ${p.id} center must be LAND`);
  const col = Math.floor((p.cx - world.minX) / world.cellSize);
  const row = Math.floor((p.cz - world.minZ) / world.cellSize);
  assert.equal(world.elevation[row * world.cols + col], 1, `plateau ${p.id} center must be T1`);
  assert.ok(p.ramps.length >= 2, `plateau ${p.id} needs >= 2 ramps`);
  for (const r of p.ramps) {
   assert.ok(r.width >= 12);
   const start = pointAlong(r, 0), end = pointAlong(r, 1);
   assert.ok(terrainLineClear(world, start, end, 'ground', 1), p.id + ' ramp blocked');
   assert.equal(terrainElevation(world, start), FOUR_CONTINENTS.plainsHeight);
   assert.equal(terrainElevation(world, end), FOUR_CONTINENTS.highGroundHeight);
   const steps = Math.ceil(Math.hypot(end.x - start.x, end.z - start.z));
   let previous = terrainElevation(world, start);
   for (let i = 1; i <= steps; i++) {
    const q = pointAlong(r, i / steps), height = terrainElevation(world, q);
    assert.equal(terrainAt(world, q), 'land', p.id + ' ramp');
    assert.ok(Math.abs(height - previous) < 0.7, `${p.id} ramp jumps at ${i}m`);
    previous = height;
   }
  }
 }
});

test('crystals stand on passable ground and offshore wells have a ring of navigable water', () => {
 const world = terrainWorld;
 assert.equal(world.nodes.filter(n => n.tier === 'expansion').length, 12);
 for (const node of world.nodes) {
  assert.equal(terrainAt(world, node), 'land', node.id);
  assert.ok(terrainPassable(world, node, 'ground', 2), node.id + ' collection clearance');
  const surface = sampleFourContinents(node.x, node.z).height;
  assert.ok(Math.abs(terrainElevation(world, node) - surface) < 0.12, node.id + ' ground contact');
 }
 for (const pad of OFFSHORE_PLATFORMS) {
  assert.ok(world.oil.some(o => o.offshore && o.x === pad.x && o.z === pad.z), pad.id + ' oil position');
  assert.equal(terrainElevation(world, pad), FOUR_CONTINENTS.plainsHeight, pad.id);
  assert.ok(sampleFourContinents(pad.x,pad.z).naturalHeight < 0, pad.id + ' submerged bed below deck');
  for (let i = 0; i < 36; i++) {
   const angle = i * Math.PI / 18;
   const point = {x: pad.x + 32 * Math.cos(angle), z: pad.z + 32 * Math.sin(angle)};
   assert.equal(terrainAt(world, point), 'water', `${pad.id} at ${i * 10} degrees`);
   assert.ok(sampleFourContinents(point.x, point.z).height < 0, pad.id + ' submerged shelf');
  }
 }
});

test('Blender scenery kits load with mesh geometry and baked vertex colors', async () => {
 for (const name of ['rocks', 'industry']) {
  const bytes = await readFile(new URL(`../public/maps/four-continents/${name}.glb`, import.meta.url));
  const {scene} = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const meshes = [];
  scene.traverse(obj => { if (obj.isMesh) meshes.push(obj); });
  assert.ok(meshes.length, name + ' has no meshes');
  for (const {geometry, material} of meshes) {
   const {position, normal, color} = geometry.attributes;
   assert.ok(position.count >= 3, name);
   assert.equal(normal.count, position.count, name);
   assert.equal(color.count, position.count, name);
   assert.equal(material.vertexColors, true, name);
  }
  const expected = name === 'rocks'
   ? ['CliffA','CliffB','CliffC','CliffD','CliffE','RockA','RockB','RockC','Scree']
   : ['Island','Portal','Pier','WellBase','OreBase','Wingwall','Landing'];
  for (const part of expected) assert.ok(scene.getObjectByName(part)?.isMesh,part);
  if (name === 'industry') {
   const wall=scene.getObjectByName('Wingwall').geometry;
   wall.computeBoundingBox();
   const extent=Math.max(wall.boundingBox.max.x,-wall.boundingBox.min.x);
   assert.ok(WINGWALL_OFFSET-extent>.1,'leave clearance between the outer drain and the traffic lane');
   assert.ok(wall.boundingBox.max.z<10,'wingwall misses the near-islet well');
   for(const part of ['WellBase','OreBase']){
    const base=scene.getObjectByName(part).geometry;
    base.computeBoundingBox();
    assert.ok(base.boundingBox.max.y<.1,'the new fittings stay flush');
   }
  }
 }
});

test('four resource quays follow the swash and avoid bridge and ramp corridors',()=>{
 const height=(x,z)=>sampleFourContinents(x,z).naturalHeight;
 const sites=planLandings(terrainWorld,height);
 assert.equal(sites.length,4);
 for(const {x,z,yaw} of sites){
  const dx=Math.sin(yaw), dz=Math.cos(yaw);
  assert.ok(Math.abs(height(x,z))<.05);
  assert.ok(height(x+9*dx,z+9*dz)<-1);
  assert.ok(height(x-8*dx,z-8*dz)>.45);
  assert.equal(onAccessLane(x,z,12),false);
 }
});

test('islet markers use explored positions and last observed ore, without resending idle batches',()=>{
 const {group,update}=buildIsletResources(terrainWorld);
 const markers=group.getObjectByName('IsletResourceMarkers'),soil=group.getObjectByName('ResourceGravel');
 const well=terrainWorld.oil.find(n=>n.tier==='islet');
 const crystal=terrainWorld.nodes.find(n=>n.tier==='islet');
 const known=p=>p===well || p===crystal;
 const remaining=p=>{assert.equal(p,crystal,'never inspect hidden deposits');return true;};
 update(382,()=>false,remaining);
 assert.equal(markers.count,0);
 update(382,known,remaining);
 assert.equal(markers.count,2);
 assert.equal(soil.count,2);
 const version=markers.instanceMatrix.version;
 update(383,known,remaining);
 assert.equal(markers.instanceMatrix.version,version);
 update(383,known,()=>false);
 assert.equal(markers.count,1);
 assert.equal(soil.count,2);
 update(55,known,remaining);
 assert.equal(markers.visible,false);
 assert.equal(soil.visible,true);
 update(1060);
 assert.equal(markers.count,12);
 assert.equal(soil.visible,false);
});

test('3D chunked scene and tactical overlay build cleanly headless', () => {
 const world = createFourContinentsWorld(8);
 const {root, stats} = buildFourContinentsScene(world);
 assert.ok(root.children.length >= 5);
 assert.ok(root.getObjectByName('FourContinentsOcean')?.isMesh);
 assert.equal(root.getObjectByName('NavalScaleFleets'),undefined);
 assert.equal(stats.terrainChunks, 16);
 assert.ok(stats.terrainTriangles > 50000);
 assert.ok(stats.treeCount > 100);
 const overlay = buildTacticalOverlay(world, 8);
 assert.ok(overlay.children.length > 20);
});

test('four-player outposts each start with one extractor on their own home well', () => {
 const battle = new BaseBattle({mapId: 'four-continents', playerCount: 4, opening: 'outpost', ai: false});
 for (const team of battle.teams) {
  const built = battle.units.filter(u => u.kind === 'extractor' && u.team === team);
  assert.equal(built.length, 1, `team ${team} starting extractor count`);
  const well = battle.oil.find(o => o.x === built[0].x && o.z === built[0].z);
  assert.equal(well?.homeTeam, team, `team ${team} must occupy its own well`);
 }
});

test('BaseBattle formally registers four-continents and builds land, oil, offshore, plateau & shipyard structures', () => {
 assert.ok(MAPS.some(m => m.id === 'four-continents'), 'four-continents must be listed in MAPS');
 const worldViaRegistry = createMapWorld('four-continents', 4);
 assert.equal(worldViaRegistry.mapId, 'four-continents');

 const battle = new BaseBattle({mapId: 'four-continents', playerCount: 4, opening: 'hq', fogEnabled: false});
 battle.wallet[0] = 50000;
 battle.units.find(u => u.team === 0 && u.kind === 'hq').level = 3;
 const home = battle.spawnLocations[0];
 const lab = battle.spawn('lab', 0, {x: home.x - 24, z: home.z - 22});
 lab.level = 3;
 assert.equal(terrainElevation(battle.world, home, 'ground'), FOUR_CONTINENTS.plainsHeight);

 // 1. Plains military buildings (factory, airfield, experimental, turret)
 for (const [kind, dx, dz] of [
  ['factory', 16, -12],
  ['airfield', -18, -16],
  ['experimental', 28, 6],
  ['turret', -22, 10],
 ]) {
  const res = battle.build(kind, {x: home.x + dx, z: home.z + dz}, 0);
  assert.equal(res.ok, true, `expected ${kind} to build on plains, got: ${res.reason}`);
 }

 // 2. Mainland engineers can reach home wells, but cannot walk onto offshore pads.
 const homeOil = battle.oil[0];
 const homeExt = battle.build('extractor', {x: homeOil.x, z: homeOil.z}, 0);
 assert.equal(homeExt.ok, true, `home extractor failed: ${homeExt.reason}`);

 const offshoreOil = battle.oil.find(o => o.offshore);
 assert.ok(offshoreOil, 'must have offshore oil well');
 assert.equal(battle.placement('extractor', offshoreOil, 0).ok, false);

 // 3. T1 plateau top building (radar / turret at +22m)
 const plateau = PLATEAUS[0];
 const platCenter = {x: plateau.cx + 12, z: plateau.cz + 12};
 assert.equal(terrainElevation(battle.world, platCenter, 'ground'), FOUR_CONTINENTS.highGroundHeight);
 const platRes = battle.build('turret', platCenter, 0);
 assert.equal(platRes.ok, true, `T1 plateau turret failed: ${platRes.reason}`);

 // 4. Coastal shipyard along shoreline (search outward from home until valid shore land cell)
 let shipyardPoint = null;
 for (let r = 80; r < 600 && !shipyardPoint; r += 8) {
  for (let a = 0; a < 24 && !shipyardPoint; a++) {
   const ang = (a * Math.PI * 2) / 24;
   const cand = {x: home.x + Math.cos(ang) * r, z: home.z + Math.sin(ang) * r};
   const check = battle.placement('shipyard', cand, 0);
   if (check.ok) shipyardPoint = cand;
  }
 }
 assert.ok(shipyardPoint, 'must find valid coastal shipyard site on NW continent');
 const shipRes = battle.build('shipyard', shipyardPoint, 0);
 assert.equal(shipRes.ok, true, `shipyard build failed: ${shipRes.reason}`);
 assert.ok(shorePoint(battle.world, shipyardPoint, 16), 'shipyard must have reachable naval water');

 const builder = battle.spawn('amphibious_builder', 0, battle.world.harbors[0]);
 const offExt = battle.build('extractor', offshoreOil, 0);
 assert.equal(offExt.ok, true, `offshore extractor failed: ${offExt.reason}`);
 assert.ok(builder.buildJobs.includes(offExt.unit.id));

 // 5. Deep water must reject land buildings
 const waterCheck = battle.placement('factory', {x: 0, z: 0}, 0);
 assert.equal(waterCheck.ok, false, 'factory must be rejected in deep ocean');

 // 6. makeFrontier hook returns valid FrontierTerrain group
 const frontier = makeFrontier(battle.world);
 assert.equal(frontier.name, 'FrontierTerrain');
 assert.equal(frontier.userData.surfaceStyle, 'wanxiang-four-continents');
});
