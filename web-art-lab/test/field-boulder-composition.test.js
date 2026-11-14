import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';
import {naturePlacements} from '../src/rts/nature-environment.js';
import {composeFieldBoulders} from '../src/rts/field-boulder-composition.js';
import {industrialCompoundClearance} from '../src/rts/valley-industrial-layout.js';

test('composed stone families preserve navigation and keep their whole silhouette off usable land and resources',()=>{
 for(const count of [2,8,32]){
  const world=createMapWorld('jade-valley',count),before=JSON.stringify(world),p=naturePlacements(world),families=new Map();
  for(const rock of p.filter(p=>p.rockRole)){
   if(!families.has(rock.rockFamily))families.set(rock.rockFamily,[]);families.get(rock.rockFamily).push(rock);
   const radius=rock.width/2;
   assert.ok(industrialCompoundClearance(world,rock.x,rock.z)>radius);
   for(let i=0;i<16;i++)assert.equal(terrainAt(world,{x:rock.x+Math.cos(i*Math.PI/8)*radius,z:rock.z+Math.sin(i*Math.PI/8)*radius}),'rock');
   for(const q of [...world.oil,...world.nodes])assert.ok(Math.hypot(rock.x-q.x,rock.z-q.z)>=radius+5);
  }
  assert.ok(families.size>20);
  for(const members of families.values()){
   const anchor=members.find(p=>p.rockRole==='anchor');assert.ok(anchor);assert.ok(members.length>=2&&members.length<=3);
   for(const stone of members.filter(p=>p!==anchor)){assert.ok(stone.height<anchor.height);assert.ok(Math.hypot(stone.x-anchor.x,stone.z-anchor.z)<anchor.width);}
  }
  assert.equal(JSON.stringify(world),before);assert.deepEqual(naturePlacements(world),p);
 }
});

test('composition uses existing rocks only and leaves old saved layouts untouched',()=>{
 const world=createMapWorld('jade-valley',2),items=naturePlacements(world),copy=structuredClone(items),originalCount=items.length;
 composeFieldBoulders(world,copy,()=>0);assert.equal(copy.length,originalCount);
 assert.deepEqual(copy.map(p=>p.kind),items.map(p=>p.kind));
 const old={...world,layoutRevision:15},legacy=structuredClone(items),before=structuredClone(legacy);
 composeFieldBoulders(old,legacy,()=>0);assert.deepEqual(legacy,before);
});
