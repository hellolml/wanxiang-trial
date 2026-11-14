import test from 'node:test';
import assert from 'node:assert/strict';
import {paintedSteelShades} from '../src/art/military-tank-palette.js';
test('painted steel preserves the source geometry and lights rounded upper edges above flat sides',()=>{
 const positions=new Float32Array([0,0,0,0,.5,0,0,.5,0,0,1,0]),normals=new Float32Array([0,-1,0,1,0,0,Math.SQRT1_2,Math.SQRT1_2,0,0,1,0]);
 const originalPositions=positions.slice(),originalNormals=normals.slice(),shades=paintedSteelShades(positions,normals);
 assert.deepEqual(positions,originalPositions);assert.deepEqual(normals,originalNormals);assert.deepEqual(shades,paintedSteelShades(positions,normals));
 assert.ok(shades.every(v=>Number.isFinite(v)&&v>=.669&&v<=1));assert.equal(shades.length,positions.length);
 assert.ok(shades[0]<shades[3]-.10,'bottom equipment edges have contact contrast');
 assert.ok(shades[6]>shades[3]+.06,'rounded exposed corner catches light without a new texture');
 assert.ok(shades[9]>shades[0]+.25,'roof and underside remain readable at tactical distance');
 for(let i=0;i<shades.length;i+=3)assert.ok(shades[i]===shades[i+1]&&shades[i]===shades[i+2],'surface shade retains the authored paint hue');
});
