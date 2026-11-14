import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeOilPad,makeCrystalDeposit} from '../src/rts/terrain.js';
import {ResourceView} from '../src/rts/resource-view.js';
import {makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {StrategicView,modelPaintColor,teamColor} from '../src/rts/strategic-view.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {statsFor} from '../src/rts/definitions.js';
const free=root=>{const gs=new Set(),ms=new Set();root.traverse(o=>{if(o.isMesh){gs.add(o.geometry);ms.add(o.material);}});for(const g of gs)g.dispose();for(const m of ms)m.dispose();};

test('resource art stays grounded and legible inside the old placement footprint',()=>{
 for(const [make,maxWidth,maxTriangles]of [[makeOilPad,3.3,6000],[makeCrystalDeposit,3.3,3500]]){
  const root=make({id:'deposit',x:17,z:-25}),bounds=new T.Box3().setFromObject(root),size=bounds.getSize(new T.Vector3());let tris=0;
  assert.ok(bounds.min.y>=-.001);assert.ok(size.x<=maxWidth&&size.z<=maxWidth);assert.ok(size.y>.50&&size.y<1.3);
  root.traverse(o=>{if(!o.isMesh)return;tris+=o.geometry.attributes.position.count/3;assert.ok(o.material.vertexColors);assert.equal(o.geometry.attributes.color.count,o.geometry.attributes.position.count);assert.ok([...o.geometry.attributes.position.array].every(Number.isFinite));assert.ok([...o.geometry.attributes.color.array].every(c=>c>=0&&c<=1));});
  assert.ok(tris<maxTriangles);assert.equal(root.position.x,17);assert.equal(root.position.z,-25);free(root);
 }
});

test('depletion, visibility and a second team resource share four reusable surface batches',()=>{
 const oils=Array.from({length:32},(_,i)=>makeOilPad({id:i,x:i*5,z:2})),crystals=new Map(Array.from({length:64},(_,i)=>[i,{root:makeCrystalDeposit({id:i,x:i*5,z:8})}])),view=new ResourceView(new T.Group());
 const show=()=>{for(const oil of oils)oil.visible=true;for(const {root}of crystals.values())root.visible=true;};show();view.update(oils,crystals);assert.equal(view.batches.size,4);for(const [key,b]of view.batches)assert.equal(b.mesh.count,key.startsWith('oil:')?32:64);
 show();view.update(oils,crystals);assert.equal(view.uploads,0);const geometry=view.batches.get('crystal:1:0').geometry;crystals.get(0).root.userData.ore.visible=false;crystals.get(1).root.userData.ore.scale.setScalar(.5);show();oils[0].visible=false;view.update(oils,crystals);
 assert.equal(view.batches.get('oil:0').mesh.count,31);assert.equal(view.batches.get('crystal:0').mesh.count,64);assert.equal(view.batches.get('crystal:1:0').mesh.count,63);assert.equal(view.batches.get('crystal:1:0').geometry,geometry);assert.ok(view.uploads>0);
 view.dispose();oils.forEach(free);for(const {root}of crystals.values())free(root);
});

test('reference grey jade-green armour survives packed close models and far instances without recolouring architecture or team markers',()=>{
 const architecture=['hq','factory','radar'].map(kind=>({kind,model:makeBuildingModel(kind)}));
 const colours=p=>Object.fromEntries(Object.entries(p).map(([key,material])=>[key,material.color.getHexString()]));
 const original=new Map(architecture.map(({kind,model})=>[kind,colours(model.palette)]));
 assert.equal(original.get('hq').ceramic,'c7c1ad');assert.equal(original.get('factory').ceramic,'c7c1ad');assert.equal(original.get('radar').ceramic,'adbbb3');
 for(const kind of ['tank','artillery','interceptor','frigate']){
  const model=makeUnitModel(kind);assert.equal(model.palette.ceramic.color.getHexString(),'6e826a');assert.equal(model.palette.teal.color.getHexString(),'356f64');assert.ok(model.palette.ceramic.color.g>model.palette.ceramic.color.b);model.palette.teal.color.set('#e54f37');packBattleModel(model);assert.equal(model.battleCost.draws,1);model.dispose();
 }
 for(const {kind,model}of architecture){const fresh=makeBuildingModel(kind);assert.deepEqual(colours(model.palette),original.get(kind),`${kind}: unit repaint never mutates existing building materials`);assert.deepEqual(colours(fresh.palette),original.get(kind),`${kind}: later buildings retain their independent finish`);model.dispose();fresh.dispose();}
 assert.equal(modelPaintColor(0,0),'#356f64');assert.equal(modelPaintColor(0,0,true),teamColor(0,0));assert.notEqual(modelPaintColor(1,0),modelPaintColor(0,0));
 const view=new StrategicView(new T.Group()),units=['scout','hq'].map((kind,i)=>({id:i,kind,team:0,x:i*6,z:0,level:1,hp:statsFor({kind}).hp}));view.update(units,0,{cameraHeight:200});
 const actual=new T.Color();view.batches.get('scout:1:overview').mesh.getColorAt(0,actual);assert.equal(actual.getHexString(),'356f64');view.batches.get('hq:1:overview').mesh.getColorAt(0,actual);assert.equal(actual.getHexString(),new T.Color(teamColor(0,0)).getHexString());view.clear();
});

test('pine cards share a needle silhouette with transparent gaps, mipmaps and a disposable atlas',async()=>{
 const {makePineNeedleAtlas}=await import('../src/rts/pine-needles.js');
 const a=makePineNeedleAtlas(256),b=makePineNeedleAtlas(256);assert.deepEqual(a.image.data,b.image.data);let opaque=0,clear=0;
 for(let i=3;i<a.image.data.length;i+=4){if(a.image.data[i]>127)opaque++;if(a.image.data[i]===0)clear++;}
 assert.ok(opaque>256*256*.15&&opaque<256*256*.45);assert.ok(clear>256*256*.55);assert.equal(a.generateMipmaps,true);a.dispose();b.dispose();
 const {makeFrontier}=await import('../src/rts/terrain.js'),{createMapWorld}=await import('../src/rts/maps.js'),root=makeFrontier(createMapWorld('jade-valley',2)),needles=[];
 root.traverse(o=>{if(o.material?.map?.name==='Wanxiang_PineNeedles')needles.push(o.material.map);});assert.ok(needles.length>0);assert.equal(new Set(needles).size,1);let freed=0;needles[0].addEventListener('dispose',()=>freed++);free(root);assert.equal(freed,1);
});
