import {terrainSurfaceElevation} from '../../src/rts/terrain-elevation.js';
// Reference height of the pre-existing two-metre PlaneGeometry triangles.
// Clipping may introduce vertices between grid points, but must not move the
// surface away from its original plane (roads use this same triangulation).
export function terrainLatticeHeight(world,x,z){
 const a=world.minX+Math.floor((x-world.minX)/2)*2,b=world.minZ+Math.floor((z-world.minZ)/2)*2,u=(x-a)/2,v=(z-b)/2;
 const A=terrainSurfaceElevation(world,{x:a,z:b}),B=terrainSurfaceElevation(world,{x:a+2,z:b}),C=terrainSurfaceElevation(world,{x:a,z:b+2}),D=terrainSurfaceElevation(world,{x:a+2,z:b+2});
 return (u+v<=1?A*(1-u-v)+B*u+C*v:B*(1-v)+C*(1-u)+D*(u+v-1))-.08;
}
