import {shorePoint} from './maps.js';
import {sameArchipelagoRegion} from './archipelago-navigation.js';

// Public chart, independent of participants. A yard foundation sits back from
// the water; the boarding pair is a separate four-metre crossing beside it.
// Test both endpoints after every terrain revision.
export const shores=[
 [-756, -474, -740, -470, -740, -466],
 [558, 648, 554, 664, 550, 664],
 [614, -664, 610, -680, 606, -680],
 [-916, 1110, -900, 1114, -900, 1118],
 [-1196, -1206, -1180, -1210, -1180, -1214],
 [788, 1214, 804, 1218, 804, 1222],
 [628, -1454, 612, -1458, 612, -1462],
 [-1140, 1134, -1124, 1138, -1124, 1142],
 [-476, -1198, -492, -1202, -492, -1206],
 [590, 744, 586, 760, 582, 760],
 [1474, -368, 1478, -352, 1482, -352],
 [-524, 646, -508, 650, -508, 654],
 [-1388, -250, -1372, -246, -1372, -242],
 [508, 914, 492, 910, 492, 906],
 [1396, -802, 1380, -798, 1380, -794],
 [-756, 394, -772, 390, -772, 386],
 [460, -550, 444, -554, 444, -558],
 [590, 792, 586, 776, 582, 776],
 [932, -234, 948, -230, 948, -226],
 [582, 824, 578, 808, 574, 808],
 [-1172, 346, -1188, 342, -1188, 338],
 [924, 266, 908, 262, 908, 258],
 [-574, 680, -570, 696, -566, 696],
 [748, 202, 732, 198, 732, 194],
 [350, -288, 346, -304, 342, -304],
 [1116, 1302, 1132, 1306, 1132, 1310],
 [-1220, -1214, -1204, -1218, -1204, -1222],
 [-1215, 1200, -1210, 1216, -1206, 1216],
 [-1372, 203, -1356, 198, -1356, 194],
 [972, 234, 988, 230, 988, 226],
 [580, -84, 564, -78, 564, -74],
 [684, -1460, 668, -1466, 668, -1470],
 // Keep existing indices stable for task forces already at sea in old saves.
 [-880, -360, -874, -344, -870, -344],
 [-1236, -306, -1252, -302, -1252, -298],
 [468, 930, 452, 926, 452, 922],
 [572, -614, 556, -618, 556, -622],
 [444, -836, 460, -830, 460, -826],
 [1140, -298, 1124, -294, 1124, -290],
 [-358, 488, -354, 472, -350, 472],
 [-940, 354, -956, 350, -956, 346],
 [-988, 1116, -1004, 1122, -1004, 1126],
 [-1148, -1189, -1132, -1194, -1132, -1198],
 [-636, -522, -620, -518, -620, -514],
 [508, -835, 492, -830, 492, -826],
 [-582, 712, -578, 728, -574, 728],
 [-582, 768, -578, 752, -574, 752],
 [-692, -1062, -708, -1066, -708, -1070],
 [-388, -554, -404, -550, -404, -546],
 [350, -344, 346, -360, 342, -360],
 [1420, -315, 1436, -310, 1436, -306],
 [1108, -290, 1092, -286, 1092, -282],
 [-652, 364, -668, 358, -668, 354],
 [1354, -792, 1358, -776, 1362, -776],
].map(([x,z,lx,lz,sx,sz])=>({yard:{x,z},land:{x:lx,z:lz},sea:{x:sx,z:sz}}));

export const islandBeaches=[
 [-236, -302, -236, -298],
 [-292, 378, -292, 382],
 [-884, 1530, -884, 1534],
 [1652, 1234, 1652, 1238],
].map(([lx,lz,sx,sz])=>({land:{x:lx,z:lz},sea:{x:sx,z:sz}}));

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function nearestShore(point){
 return shores.reduce((a,b)=>distance(a.yard,point)<=distance(b.yard,point)?a:b);
}

export function shipyardSites(sim,team,home,{range=680,limit=5}={}){
 const result=[];
 for(const {yard,sea,land} of [...shores].sort((a,b)=>distance(a.yard,home)-distance(b.yard,home))){
  if(distance(yard,home)>range||!sameArchipelagoRegion(sim.world,home,land,'ground'))continue;
  const dock=shorePoint(sim.world,yard,12);
  if(!dock||!sameArchipelagoRegion(sim.world,dock,sea,'naval'))continue;
  const launch=sim.spawnPoint({...yard,kind:'shipyard',team},'patrol');
  if(launch&&sameArchipelagoRegion(sim.world,launch,{x:0,z:0},'naval'))result.push(yard);
  if(result.length>=limit)break;
 }
 return result;
}
