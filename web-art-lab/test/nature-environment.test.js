import test from 'node:test';import assert from 'node:assert/strict';import {createMapWorld,terrainAt} from '../src/rts/maps.js';import {naturePlacements,addNatureEnvironment} from '../src/rts/nature-environment.js';import * as T from 'three';
test('imported environment respects blocked trees and clear resource zones for 2 to 32 seats',()=>{
 for(const seats of [2,8,32]){const world=createMapWorld('jade-valley',seats),before=[...world.terrain],items=naturePlacements(world);assert.ok(items.length>40);assert.ok(items.length<900);for(const p of items){assert.ok([p.x,p.y,p.z,p.height,p.width].every(Number.isFinite));if(p.height>1)assert.equal(terrainAt(world,p),'rock');else if(p.kind!=='Rock_Medium_1'){assert.equal(terrainAt(world,p),p.woodland?'rock':'land');if(p.woodland)for(let i=0;i<8;i++)assert.equal(terrainAt(world,{x:p.x+Math.cos(i*Math.PI/4)*.7,z:p.z+Math.sin(i*Math.PI/4)*.7}),'rock');for(const r of [...world.oil,...world.nodes])assert.ok(Math.hypot(p.x-r.x,p.z-r.z)>=5);}}assert.deepEqual(world.terrain,before);}
});
test('environment uses textured glTF UVs and bounded instanced batches instead of per-tree objects',()=>{
 const root=new T.Group(),world=createMapWorld('jade-valley',32),env=addNatureEnvironment(root,world);assert.ok(env.children.length<=16);assert.ok(env.userData.triangles<1800000);let count=0;env.traverse(o=>{if(!o.isMesh)return;assert.ok(o.isInstancedMesh);assert.ok(o.geometry.attributes.uv);assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));for(let i=0;i<o.count;i++){const m=new T.Matrix4();o.getMatrixAt(i,m);assert.ok(m.elements.every(Number.isFinite));}count+=o.count;o.geometry.dispose();o.material.dispose();o.dispose();});assert.ok(count>0);
});

test('modern secondary rocks share mineral shading with river granite while preserving legacy atlases',()=>{
 for(const revision of [13,16]){
  const world={...createMapWorld('jade-valley',2),layoutRevision:revision},root=new T.Group(),env=addNatureEnvironment(root,world);
  const rocks=env.children.filter(o=>o.name.startsWith('Nature_Rock_'));assert.ok(rocks.length);
  for(const rock of rocks){
   const mat=rock.material;assert.equal(!!mat.userData.valleyMineral,revision>=14);
   if(revision>=14){
    assert.equal(mat.color.getHexString(),'ffffff');assert.equal(mat.roughness,.96);
    const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};mat.onBeforeCompile(shader);
    assert.ok(shader.vertexShader.includes('rockLocal=instanceMatrix*rockLocal'));
    assert.ok(shader.fragmentShader.includes('graniteMoss')&&shader.fragmentShader.includes('rockGradient'));
    const a=new T.Matrix4(),b=new T.Matrix4();rock.getMatrixAt(0,a);rock.getMatrixAt(rock.count-1,b);assert.notDeepEqual(a.elements,b.elements,'stones use distinct transformed locations');
   }
  }
  env.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();o.dispose();}});
 }
});
