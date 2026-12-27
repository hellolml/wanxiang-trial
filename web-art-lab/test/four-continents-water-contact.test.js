import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BRIDGES, OFFSHORE_PLATFORMS, bridgeProfile} from '../src/rts/four-continents.js';
import {createWaterContactMap,packWaterContacts,CONTACT_TILE,CONTACT_BORDER} from '../src/rts/four-continents-water-contact.js';

const world = {minX:-2048,maxX:2048,minZ:-1708,maxZ:1708};
const mask = createWaterContactMap(world);
function sample(x,z,channel=0,texture=mask,bounds=world) {
 const {width,data} = texture;
 const i = Math.floor(x-bounds.minX), j = Math.floor(z-bounds.minZ);
 return data[2*(j*width+i)+channel]/255;
}

test('one-metre RG8 water contacts retain every texel and filter border after packing', () => {
 const {atlas,pages}=packWaterContacts(mask);
 assert.equal(atlas.format,T.RGFormat);
 assert.equal(atlas.type,T.UnsignedByteType);
 assert.equal(atlas.flipY,false);
 assert.equal(mask.width,4096);
 assert.equal(mask.height,3416);
 assert.ok(atlas.image.data.byteLength<mask.data.byteLength/4);
 const {width:cols,height:rows,data:lookup}=pages.image;
 const tile=CONTACT_TILE, pad=CONTACT_BORDER, stride=tile+2*pad;
 const expected=new Uint16Array(mask.data.buffer), packed=new Uint16Array(atlas.image.data.buffer);
 for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
  const k=(j*cols+i)*2, tx=lookup[k], ty=lookup[k+1];
  for(let v=0;v<stride;v++) for(let u=0;u<stride;u++){
   const x=i*tile-pad+u, y=j*tile-pad+v;
   if(x<0 || x>=mask.width || y<0 || y>=mask.height) continue;
   const value=packed[(ty*stride+v)*atlas.image.width+tx*stride+u];
   if(value!==expected[y*mask.width+x]) assert.fail('mismatched contact at '+x+', '+y);
  }
 }
 assert.equal(sample(0,0),0);
 assert.equal(sample(0,0,1),0);
});

test('breaking waves follow the two legs of every pier, leaving the middle open', () => {
 for (const b of BRIDGES) {
  const {length} = bridgeProfile(b);
  const dx = (b.x2-b.x1)/length, dz = (b.z2-b.z1)/length;
  for (const f of b.full ? [1/6,1/3,2/3,5/6] : [.3,.57,.82]) {
   const x = b.x1+dx*length*f, z = b.z1+dz*length*f;
   assert.equal(sample(x,z),0,b.id+' centre');
   for (const side of [-1,1]) {
    const across = side*7.8*b.width/20;
    const edge = d => sample(x+dz*across+d*dx,z-dx*across+d*dz);
    assert.ok(edge(3.35)>.93,b.id+' wet edge');
    assert.ok(edge(5.5)>0 && edge(5.5)<.85,b.id+' falloff');
    assert.equal(edge(8.5),0,b.id+' outside');
   }
  }
 }
});

test('the north span casts one soft shadow in the match sun direction without deck foam', () => {
 const b = BRIDGES[0], x = (b.x1+b.x2)*.5;
 const shadow = dz => sample(x,b.z1+dz,1);
 assert.equal(sample(x,b.z1),0);
 assert.equal(shadow(-10),0);
 assert.ok(shadow(10)>.7 && shadow(10)<.8);
 assert.ok(shadow(16)>0 && shadow(16)<shadow(10));
 assert.equal(shadow(20),0);
});

test('the eight platforms break waves around octagonal faces, corners and slipways', () => {
 for (const p of OFFSHORE_PLATFORMS) {
  const wave = (a,d) => sample(p.x+Math.cos(a)*d,p.z+Math.sin(a)*d);
  assert.equal(sample(p.x,p.z),0);
  assert.ok(sample(p.x,p.z,1)>.9);
  assert.ok(wave(p.rampAngle,22.4)>.9,p.id+' slipway');
  assert.equal(wave(p.rampAngle+Math.PI,22.4),0);
  for (let i=1;i<8;i++) {
   const a = p.rampAngle+i*Math.PI/4;
   assert.ok(wave(a,14.9)>.93,p.id+' face');
   assert.ok(wave(a+Math.PI/8,16.1)>.93,p.id+' corner');
  }
 }
});

test('rock foam follows the transformed mesh slice, ignoring dry and submerged rocks', () => {
 const bounds = {minX:-40,minZ:-35,maxX:40,maxZ:35};
 const rocks = new T.Group();
 rocks.position.set(4,0,-6);
 const box = new T.InstancedMesh(new T.BoxGeometry(14,4,2),new T.MeshBasicMaterial(),3);
 box.setMatrixAt(0,new T.Matrix4().makeRotationY(Math.PI/2));
 box.setMatrixAt(1,new T.Matrix4().makeTranslation(-20,5,0));
 box.setMatrixAt(2,new T.Matrix4().makeTranslation(20,-5,0));
 rocks.add(box);
 const texture = createWaterContactMap(bounds,rocks);
 const foam = (x,z) => sample(x,z,0,texture,bounds);
 assert.ok(foam(4,1.5)>.95);
 assert.equal(foam(11,-6),0);
 assert.equal(foam(-16,-6),0);
 assert.equal(foam(24,-6),0);
 assert.ok(sample(5,-6,1,texture,bounds)>.5);
});
