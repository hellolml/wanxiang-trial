import test from 'node:test';
import assert from 'node:assert/strict';
import {HalfFloatType,UnsignedByteType} from 'three';
import {sceneTextureType,supportedSamples,createSceneTarget,createEdgePass,configureAntialiasing,resizeEdgePass} from '../src/rts/render-quality.js';
import {renderProfile} from '../src/rts/legion-settings.js';

const renderer=(available=[4,2,1],maxSamples=8,hdr=true)=>({extensions:{has:name=>name==='EXT_color_buffer_float'&&hdr},capabilities:{maxSamples},getContext:()=>({RENDERBUFFER:1,RGBA16F:2,RGBA8:4,SAMPLES:3,getInternalformatParameter:(target,format,param)=>{assert.equal(format,hdr?2:4);return available;}}),getDrawingBufferSize:vector=>vector.set(2560,1600)});
test('postprocessed scene really allocates multisampled HDR buffers within device format support',()=>{
 const r=renderer([4,2]),target=createSceneTarget(r);assert.equal(target.samples,4);assert.equal(target.texture.type,HalfFloatType);assert.equal(supportedSamples(renderer([2],8)),2);assert.equal(createSceneTarget(renderer([],8)).samples,0);target.dispose();
});
test('quality switching reinitializes both composer framebuffers and uses FXAA only when MSAA is unavailable',()=>{
 let released=0;const a={samples:0,dispose(){released++;}},b={samples:0,dispose(){released++;}},composer={renderTarget1:a,renderTarget2:b},edgePass=createEdgePass();
 assert.deepEqual(configureAntialiasing({renderer:renderer(),composer,edgePass,samples:4}),{samples:4,method:'MSAA 4×'});assert.equal(a.samples,4);assert.equal(b.samples,4);assert.equal(released,2);assert.equal(edgePass.enabled,false);
 configureAntialiasing({renderer:renderer(),composer,edgePass,samples:4});assert.equal(released,2);
 configureAntialiasing({renderer:renderer([]),composer,edgePass,samples:4});assert.equal(a.samples,0);assert.equal(b.samples,0);assert.equal(edgePass.enabled,true);assert.equal(released,4);
 resizeEdgePass(renderer(),edgePass);assert.equal(edgePass.uniforms.resolution.value.x,1/2560);assert.equal(edgePass.uniforms.resolution.value.y,1/1600);edgePass.dispose();
});
test('WebGL 2 devices without floating color attachments use RGBA8 with its own supported sample counts',()=>{
 const low=renderer([4,2],4,false),target=createSceneTarget(low);assert.equal(sceneTextureType(low),UnsignedByteType);assert.equal(target.texture.type,UnsignedByteType);assert.equal(target.samples,4);
 const other=target.clone(),edgePass=createEdgePass();configureAntialiasing({renderer:low,composer:{renderTarget1:target,renderTarget2:other},edgePass,samples:2});assert.equal(target.samples,2);assert.equal(other.samples,2);assert.equal(edgePass.enabled,false);target.dispose();other.dispose();edgePass.dispose();
});
test('non-contiguous format sample support never allocates an unsupported requested count',()=>{
 const r=renderer([8,4],8),target=createSceneTarget(r);assert.equal(target.samples,4);assert.equal(supportedSamples(r,HalfFloatType,6),4);assert.equal(supportedSamples(r,HalfFloatType,2),0);assert.equal(supportedSamples(renderer([8,4],6)),4);assert.equal(supportedSamples(renderer([1],8)),0);
 const edgePass=createEdgePass(),other=target.clone();configureAntialiasing({renderer:r,composer:{renderTarget1:target,renderTarget2:other},edgePass,samples:2});assert.equal(target.samples,0);assert.equal(other.samples,0);assert.equal(edgePass.enabled,true);target.dispose();other.dispose();edgePass.dispose();
});
test('balanced and high preserve native Retina clarity while performance retains edge smoothing fallback',()=>{
 assert.equal(renderProfile({quality:'balanced'},2).pixelRatio,2);assert.equal(renderProfile({quality:'high'},3).pixelRatio,2);assert.equal(renderProfile({quality:'performance'},2).samples,0);assert.equal(renderProfile({quality:'balanced'},2).samples,4);
});
