import test from 'node:test';
import assert from 'node:assert/strict';
import {findRoute} from '../src/rts/navigation.js';
import {createNavigationField,createNavigationWorkspace} from '../src/rts/navigation-workspace.js';

function fixture(bounds,step=2,separateEdges=false){
 const workspace=createNavigationWorkspace(bounds,step),edgeWorkspace=separateEdges?createNavigationWorkspace(bounds,step):workspace,validity=createNavigationField(workspace),edges=createNavigationField(edgeWorkspace,true),trace=[];let indices=0;
 const original=workspace.index;workspace.index=function(column,row){indices++;return original.call(this,column,row);};
 return{workspace,validity,edges,trace,get indices(){return indices;},reset(){indices=0;trace.length=0;},search(start,goal,obstacles=[],maxVisits=2200){return findRoute(start,goal,obstacles,point=>{trace.push(['point',point.x,point.z]);return point.x>=bounds.minX+2&&point.x<=bounds.maxX-2&&point.z>=bounds.minZ+2&&point.z<=bounds.maxZ-2;},validity,{workspace,step,maxVisits,edgeValidity:edges,segmentClear:(first,last)=>{trace.push(['edge',first.x,first.z,last.x,last.z]);return !(first.x<0&&last.x>=0&&first.z>8);}});}};
}

function compareState(fast,generic,label){
 assert.deepEqual(fast.trace,generic.trace,`${label} predicate order`);assert.deepEqual(fast.validity.values,generic.validity.values,`${label} validity`);assert.deepEqual(fast.edges.values,generic.edges.values,`${label} edges`);assert.equal(fast.validity.count,generic.validity.count);assert.equal(fast.edges.count,generic.edges.count);
 for(const name of ['seen','closed','costs'])assert.deepEqual(fast.workspace[name],generic.workspace[name],`${label} ${name}`);assert.equal(fast.workspace.used,generic.workspace.used,`${label} node count`);assert.equal(fast.workspace.heap.length,0);assert.equal(generic.workspace.heap.length,0);
 const nodes=workspace=>workspace.pool.slice(0,workspace.used).map(node=>({x:node.x,z:node.z,g:node.g,f:node.f,sequence:node.sequence,parent:node.parent?[node.parent.x,node.parent.z,node.parent.g,node.parent.sequence]:null}));assert.deepEqual(nodes(fast.workspace),nodes(generic.workspace),`${label} stable node order`);
}

test('dense search preserves generic predicate, heap and cache operations while avoiding repeated index lookups',()=>{
 const bounds={minX:-30,maxX:30,minZ:-30,maxZ:30},fast=fixture(bounds),generic=fixture(bounds,2,true),start={x:-22,z:-4},goal={x:22,z:4},obstacles=[{x:0,z:0,radius:4}];
 assert.deepEqual(fast.search(start,goal,obstacles),generic.search(start,goal,obstacles));compareState(fast,generic,'cold');fast.reset();generic.reset();assert.deepEqual(fast.search(start,goal,obstacles),generic.search(start,goal,obstacles));compareState(fast,generic,'warm');assert.ok(fast.indices<generic.indices*.1,`${fast.indices} vs ${generic.indices}`);
 fast.workspace.epoch=generic.workspace.epoch=0xffffffff;fast.reset();generic.reset();assert.deepEqual(fast.search(start,goal,obstacles),generic.search(start,goal,obstacles));compareState(fast,generic,'epoch wrap');assert.equal(fast.workspace.epoch,1);
});

test('dense fast and generic searches preserve exact visit caps, ties and pool order across offsets and steps',()=>{
 let seed=95317;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(const offset of [-100000,0,100000])for(const step of [1.5,2])for(const maxVisits of [0,1,5,30,2200]){
  const bounds={minX:offset-24,maxX:offset+24,minZ:-24,maxZ:24},fast=fixture(bounds,step),generic=fixture(bounds,step,true),start={x:offset+random()*30-15,z:random()*30-15},goal={x:offset+random()*30-15,z:random()*30-15},obstacles=Array.from({length:5},()=>({x:offset+random()*24-12,z:random()*24-12,radius:random()*2+.5}));
  assert.deepEqual(fast.search(start,goal,obstacles,maxVisits),generic.search(start,goal,obstacles,maxVisits),`${offset}/${step}/${maxVisits}`);compareState(fast,generic,`${offset}/${step}/${maxVisits}`);
 }
});

test('workspace reuse preserves exact route priorities across goals and changed obstacles',()=>{
 const bounds={minX:-44,maxX:26,minZ:-18,maxZ:32},fast=fixture(bounds),generic=fixture(bounds,2,true),points=[{x:-36,z:-10},{x:18,z:24},{x:-8,z:10},{x:20,z:-8}];
 for(let round=0;round<3;round++)for(const start of points)for(const goal of points){
  const obstacles=round?[{x:round*4-10,z:4,radius:round+1}]:[];
  for(const state of [fast,generic]){state.reset();state.validity.values.fill(0);state.validity.count=0;state.edges.values.fill(0);state.edges.count=0;}
  assert.deepEqual(fast.search(start,goal,obstacles),generic.search(start,goal,obstacles));compareState(fast,generic,`round ${round}, ${start.x}/${start.z} to ${goal.x}/${goal.z}`);
 }
});

test('different field workspaces and out-of-workspace endpoints retain the generic fallback',()=>{
 const bounds={minX:-30,maxX:30,minZ:-30,maxZ:30},workspace=createNavigationWorkspace(bounds),fieldWorkspace=createNavigationWorkspace({minX:-40,maxX:40,minZ:-40,maxZ:40}),edgeWorkspace=createNavigationWorkspace({minX:-50,maxX:50,minZ:-50,maxZ:50}),validity=createNavigationField(fieldWorkspace),edges=createNavigationField(edgeWorkspace,true),accessible=point=>Math.abs(point.x)<=24&&Math.abs(point.z)<=24,segmentClear=()=>true,obstacles=[{x:0,z:0,radius:4}],start={x:-20,z:0},goal={x:20,z:0},expected=findRoute(start,goal,obstacles,accessible,new Map(),{step:2,segmentClear});
 assert.deepEqual(findRoute(start,goal,obstacles,accessible,validity,{step:2,workspace,edgeValidity:edges,segmentClear}),expected);assert.ok(validity.count>0);assert.ok(edges.count>0);
 const narrow=createNavigationWorkspace({minX:-8,maxX:8,minZ:-8,maxZ:8}),narrowValidity=createNavigationField(narrow),narrowEdges=createNavigationField(narrow,true);assert.deepEqual(findRoute(start,goal,obstacles,accessible,narrowValidity,{step:2,workspace:narrow,edgeValidity:narrowEdges,segmentClear}),expected);assert.ok(narrowValidity.overflow.size>0);assert.ok(narrowEdges.overflow.size>0);
});
