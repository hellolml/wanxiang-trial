/** One compound definition for simulation, level foundations and scenery.
 * Earlier saves and crowded multiplayer starts keep their original coordinates. */
export const hasValleyCompound=w=>w?.mapId==='jade-valley'&&w.layoutRevision>=13&&w.spawnLocations?.length<=8;
export const hasCompactValleyCompound=w=>hasValleyCompound(w)&&w.layoutRevision>=16;
export function startingCompound(world,base){
 const at=(x,z)=>({x:base.x+x,z:base.z+z});
 if(hasCompactValleyCompound(world))return{hq:at(0,0),factory:at(8,9),oil:at(-8,15),expansionOil:at(16,19),mineral:at(3,23),builders:[at(-1,7),at(2,17)],scout:at(15,9),tank:at(10,17)};
 if(hasValleyCompound(world))return{hq:at(0,0),factory:at(10,11),oil:at(-11,18),expansionOil:at(16,18),mineral:at(4,25),builders:[at(1,8),at(4,18)],scout:at(17,8),tank:at(12,19)};
 return{hq:at(0,0),factory:at(-7,0),oil:at(0,12),expansionOil:at(14,12),mineral:at(5,19),builders:[at(3,5),at(1,7)],scout:at(-8,8),tank:at(-10,5)};
}
