import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {makeUnitModel} from '../src/units/models.js';
import {projectTouchBounds,distanceToTouchBounds,touchBoundsScore,touchBoundsPadding} from '../src/rts/mobile-picking.js';
import {ENTITIES,statsFor} from '../src/rts/definitions.js';
import {domain} from '../src/units/combat.js';
import {isVisibleTo} from '../src/rts/visibility.js';
const source=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8');
function camera(height=15){const c=new T.PerspectiveCamera(42,960/432,.1,1500);c.position.set(0,height,height);c.lookAt(0,0,0);c.updateMatrixWorld();return c;}
function picker(units,models,camera){const context={sim:{units,fogEnabled:false},camera,statsFor,ENTITIES,domain,localTeam:0,battle:{actors:new Map(models.map(([id,model])=>[id,{model}])),visualById:new Map()},world:()=>({}),terrainElevation:()=>0,isVisibleTo,projectTouchBounds,distanceToTouchBounds,touchBoundsScore,touchBoundsPadding};vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function mobileHits('),source.indexOf('\n function setMobileBoxMode(')),context);return context;}

test('a large real factory can be selected at its rendered edge far beyond the old center radius',()=>{
 const model=makeBuildingModel('factory',{level:3}),unit={id:1,kind:'factory',team:0,hp:100,x:0,z:0,level:3},c=camera(10),context=picker([unit],[[1,model]],c);
 const bounds=projectTouchBounds({root:model.root,position:{x:0,y:0,z:0},camera:c,width:960,height:432});const p={x:bounds.left+4,y:bounds.y,w:960,h:432};assert.ok(Math.abs(p.x-bounds.x)>38);assert.equal(context.mobileHits(p)[0]?.id,1);assert.equal(context.mobileHits({...p,x:bounds.left-40}).length,0);model.dispose();
});

test('small distant LOD units retain a minimum finger-sized target, while invisible units remain unselectable',()=>{
 const c=camera(250),unit={id:1,kind:'scout',team:0,hp:100,x:0,z:0,level:1},context=picker([unit],[],c),bounds=projectTouchBounds({position:{x:0,y:0,z:0},radius:ENTITIES.scout.radius,bodyHeight:1.8,camera:c,width:960,height:432});
 assert.ok(bounds.right-bounds.left<15);const p={x:bounds.x+18,y:bounds.y,w:960,h:432};assert.equal(context.mobileHits(p)[0]?.id,1);unit.embarkedIn=5;assert.equal(context.mobileHits(p).length,0);delete unit.embarkedIn;unit.hp=0;assert.equal(context.mobileHits(p).length,0);
});

test('touch bounds follow the displayed unit transform and respond to camera zoom instead of a stale model center',()=>{
 const model=makeUnitModel('tank'),c=camera(18);model.root.scale.setScalar(.48);model.root.position.set(8,0,0);const unit={id:1,kind:'tank',team:0,hp:100,x:-8,z:0,level:1},context=picker([unit],[[1,model]],c);
 let bounds=projectTouchBounds({root:model.root,position:{x:-8,y:0,z:0},camera:c,width:960,height:432});assert.equal(context.mobileHits({x:bounds.x,y:bounds.y,w:960,h:432})[0]?.id,1);const width=bounds.right-bounds.left;c.position.multiplyScalar(2);c.updateMatrixWorld();bounds=projectTouchBounds({root:model.root,position:{x:-8,y:0,z:0},camera:c,width:960,height:432});assert.ok(bounds.right-bounds.left<width*.65);model.dispose();
});

test('objects behind the camera and zero-sized hidden viewports cannot become touch candidates',()=>{
 const c=camera();assert.equal(projectTouchBounds({position:{x:0,y:100,z:100},camera:c,width:960,height:432}),null);assert.equal(projectTouchBounds({position:{x:0,y:0,z:0},camera:c,width:0,height:432}),null);
});
