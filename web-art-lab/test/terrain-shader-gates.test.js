import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {MEADOW_GLSL} from '../src/rts/meadow-shading.js';
import {applyValleyGroundArt} from '../src/rts/valley-ground.js';
import {weatherValleyRock} from '../src/rts/valley-rock-material.js';
import {makeRiverShoreMaterial} from '../src/rts/river-shore.js';
import {createMapWorld} from '../src/rts/maps.js';
import {gateZeroContribution,restoreZeroContribution} from '../qa/terrain-shader-variants.js';

const compile=material=>{const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};material.onBeforeCompile(shader);return shader;};
const smoothstep=(lower,upper,value)=>{const fraction=Math.max(0,Math.min(1,(value-lower)/(upper-lower)));return fraction*fraction*(3-2*fraction);};
const normalize=source=>source.replace(/\/\/[^\n]*/g,'').replace(/\s+/g,'');

test('detail guards use existing exact zero-contribution boundaries, not new LOD fade distances',()=>{
 for(const pixel of [.001,.12,.13,.399999,.4,.449999,.45,1,10]){
  const bladeFade=1-smoothstep(.13,.45,pixel),grainFade=1-smoothstep(.12,.4,pixel);
  if(pixel>=.45)assert.equal(bladeFade,0);else assert.ok(bladeFade>0);
  if(pixel>=.4)assert.equal(grainFade,0);else assert.ok(grainFade>0);
 }
 for(const distance of [-20,0,1.5,12.999,13,200])for(const habitat of [0,.03,.3,.48,.9,1]){
  const bank=1-smoothstep(1.5,13,Math.max(0,distance)),verge=smoothstep(.03,.3,habitat)*(1-smoothstep(.48,.9,habitat));if(bank<=0&&verge<=0){assert.equal(bank,0);assert.equal(verge,0);}
 }
 for(const footprint of [.001,.35,1.1999,1.2,4]){const detail=1-smoothstep(.35,1.2,footprint);if(footprint>=1.2)assert.equal(detail,0);else assert.ok(detail>0);}
});

test('derivative footprints are evaluated before branches and meadow palettes and fades remain intact',()=>{
 const blade=MEADOW_GLSL.slice(MEADOW_GLSL.indexOf('float meadowBlade'),MEADOW_GLSL.indexOf('float bladeRelief'));
 assert.ok(blade.indexOf('fwidth(p)')<blade.indexOf('if(pixel>=.45)'));assert.equal((blade.match(/fwidth/g)??[]).length,1);assert.ok(blade.includes('smoothstep(.13,.45,pixel)'));
 const grain=MEADOW_GLSL.slice(MEADOW_GLSL.indexOf('vec2 grainP='),MEADOW_GLSL.indexOf('return meadow;'));
 assert.ok(grain.indexOf('fwidth(grainP)')<grain.indexOf('if(grainPixel<.4)'));assert.equal((grain.match(/fwidth/g)??[]).length,1);assert.ok(grain.includes('smoothstep(.12,.4,grainPixel)'));
 assert.ok(MEADOW_GLSL.includes('if(habitat.a<=0.)return grass;'));assert.ok(MEADOW_GLSL.includes('if(bank<=0.&&verge<=0.)return grass;'));
});

test('actual meadow, shore and both rock programs use the guarded shader with unchanged material contracts',()=>{
 const world=createMapWorld('jade-valley',2),terrain=[...world.terrain],ground=new T.MeshStandardMaterial(),approach=ground.clone();applyValleyGroundArt(ground,approach,world);const paint=ground.userData.valleyPaint,shore=makeRiverShoreMaterial(paint,world),shelf=weatherValleyRock(new T.MeshStandardMaterial(),paint,{shelfMask:true}),granite=weatherValleyRock(new T.MeshStandardMaterial(),paint,{exposedStone:true});
 for(const material of [ground,approach,shore,shelf,granite]){
  const shader=compile(material),original=shader.fragmentShader;assert.ok(original.includes(MEADOW_GLSL));assert.equal(material.transparent,false);assert.equal(material.depthWrite,true);assert.ok(original.includes('dFdx('));
  restoreZeroContribution(shader);assert.ok(!shader.fragmentShader.includes('if(pixel>=.45)return 0.;'));assert.ok(!shader.fragmentShader.includes('if(grainPixel<.4)'));gateZeroContribution(shader);assert.equal(normalize(shader.fragmentShader),normalize(original));gateZeroContribution(shader);assert.equal(normalize(shader.fragmentShader),normalize(original));
  if(material===shelf||material===granite){assert.ok(original.indexOf('fwidth(p*3.7)')<original.indexOf('visible>0.?rockVolume(p*3.7):0.'));assert.ok(original.includes('visible-rockCrack(p)*.013'));}
  material.dispose();
 }
 assert.deepEqual(world.terrain,terrain);
});
