import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createValleyWater,enableMobileWater,updateValleyWater} from '../src/rts/valley-water.js';
import {createMapWorld} from '../src/rts/maps.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {BattleView} from '../src/units/battle-view.js';
import {riverProfileGLSL} from '../src/rts/river-shore.js';

const compile=material=>{const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};material.onBeforeCompile(shader);return shader;};
const smallWorld=()=>({cols:4,rows:4,cellSize:4,minX:-8,maxX:8,minZ:-8,maxZ:8,terrain:[0,0,0,0,0,1,3,0,0,1,1,0,0,0,0,0]});

test('only mobile water replaces repeated trigonometric noise with one bounded R8 lookup texture',()=>{
 const material=createValleyWater(smallWorld()),desktop=compile(material),desktopKey=material.customProgramCacheKey();assert.ok(desktop.fragmentShader.includes('float valleyHash'));assert.equal(desktop.uniforms.valleyNoiseMap,undefined);
 assert.equal(enableMobileWater(material),true);const mobile=compile(material),texture=mobile.uniforms.valleyNoiseMap.value;
 assert.notEqual(material.customProgramCacheKey(),desktopKey);assert.ok(!mobile.fragmentShader.includes('float valleyHash'));assert.ok(mobile.fragmentShader.includes('texture2D(valleyNoiseMap,(i+f+vec2(.5))/256.).r'));
 assert.equal(texture.format,T.RedFormat);assert.equal(texture.type,T.UnsignedByteType);assert.equal(texture.image.width,256);assert.equal(texture.image.height,256);assert.equal(texture.image.data.byteLength,65536);assert.equal(texture.wrapS,T.RepeatWrapping);assert.equal(texture.wrapT,T.RepeatWrapping);assert.equal(texture.minFilter,T.LinearFilter);assert.equal(texture.magFilter,T.LinearFilter);assert.equal(texture.generateMipmaps,false);assert.equal(texture.colorSpace,T.NoColorSpace);assert.equal(material.transparent,false);
 assert.equal(enableMobileWater(new T.MeshStandardMaterial()),false);material.dispose();
});

test('baked smooth noise stays bounded, deterministic and continuous across negative coordinates and repeat seams',()=>{
 const first=createValleyWater(smallWorld()),second=createValleyWater(smallWorld());enableMobileWater(first);enableMobileWater(second);const pixels=compile(first).uniforms.valleyNoiseMap.value.image.data;assert.deepEqual(pixels,compile(second).uniforms.valleyNoiseMap.value.image.data);
 const wrap=value=>(value%256+256)%256,hash=(column,row)=>{const value=Math.sin(wrap(column)*127.1+wrap(row)*311.7)*43758.5453;return value-Math.floor(value);};
 const sample=(point,quantized)=>{const column=Math.floor(point.x),row=Math.floor(point.y),fractionX=point.x-column,fractionY=point.y-row,blendX=fractionX*fractionX*(3-2*fractionX),blendY=fractionY*fractionY*(3-2*fractionY),read=(x,y)=>quantized?pixels[wrap(y)*256+wrap(x)]/255:hash(x,y),lower=read(column,row)*(1-blendX)+read(column+1,row)*blendX,upper=read(column,row+1)*(1-blendX)+read(column+1,row+1)*blendX;return lower*(1-blendY)+upper*blendY;};
 for(let index=0;index<1000;index++){const point={x:(index*13.77)%1024-512,y:(index*17.39)%1024-512},value=sample(point,true);assert.ok(value>=0&&value<=1);assert.ok(Math.abs(value-sample(point,false))<=1/510+1e-12);assert.ok(Math.abs(value-sample({x:point.x+256,y:point.y-256},true))<1e-10);}
 for(const boundary of [-256,0,256])assert.ok(Math.abs(sample({x:boundary-1e-7,y:37.25},true)-sample({x:boundary+1e-7,y:37.25},true))<1e-6);
 first.dispose();second.dispose();
});

test('mobile material activation is idempotent and disposes both noise and shoreline textures',()=>{
 const material=createValleyWater(smallWorld()),before=material.version;enableMobileWater(material);const shader=compile(material),texture=shader.uniforms.valleyNoiseMap.value;assert.equal(material.version,before+1);assert.equal(enableMobileWater(material),true);assert.equal(material.version,before+1);assert.equal(compile(material).uniforms.valleyNoiseMap.value,texture);
 let noiseDisposed=0,shoreDisposed=0;texture.addEventListener('dispose',()=>noiseDisposed++);shader.uniforms.valleyShore.value.addEventListener('dispose',()=>shoreDisposed++);material.dispose();assert.equal(noiseDisposed,1);assert.equal(shoreDisposed,1);
});

test('mobile water retains its animation clock, wave normals, palette, coast clipping and legacy separation',()=>{
 const world=createMapWorld('jade-valley',2),terrain=[...world.terrain],keys=[];
 for(const revision of [6,18])for(const mobile of [false,true]){
  const map={...world,layoutRevision:revision},material=createValleyWater(map);if(mobile)enableMobileWater(material);const shader=compile(material);updateValleyWater(material,29);assert.equal(shader.uniforms.valleyTime.value,29);updateValleyWater(material,NaN);assert.equal(shader.uniforms.valleyTime.value,29);
  assert.ok(shader.fragmentShader.includes('valleyWaveHeight(valleyWorld,valleyTime)*waterDetail'));assert.ok(shader.fragmentShader.includes('dFdx(waveHeight)'));assert.ok(shader.fragmentShader.includes('vec3 channelColour'));assert.ok(shader.fragmentShader.includes('float foam='));
  assert.equal(shader.fragmentShader.includes('waterShoreDistance>.05'),revision===18);
  if(revision===18){assert.ok(shader.fragmentShader.includes(riverProfileGLSL(map)));assert.equal((shader.fragmentShader.match(/valleyRiverSignedDistance\(valleyWorld\)/g)??[]).length,1);assert.ok(shader.fragmentShader.includes('max(0.,-waterShoreDistance)'));}
  keys.push(material.customProgramCacheKey());material.dispose();
 }
 assert.equal(new Set(keys).size,4);assert.deepEqual(world.terrain,terrain);
});

test('the actual mobile battle enables water lookup without mutating terrain, and releases it on disposal',()=>{
 const sim=new BaseBattle({ai:false}),terrain=[...sim.world.terrain],view=new BattleView(new T.Scene(),{strategic:true,mobile:true,localTeam:0});view.reset(sim);const water=view.frontier.getObjectByName('JadeWater'),shader=compile(water.material);assert.ok(shader.uniforms.valleyNoiseMap);let disposed=0;shader.uniforms.valleyNoiseMap.value.addEventListener('dispose',()=>disposed++);assert.deepEqual(sim.world.terrain,terrain);view.dispose();assert.equal(disposed,1);
});
