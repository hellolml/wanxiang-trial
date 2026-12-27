import {MathUtils} from 'three';

// Half-beam, bow and stern offsets measured on the scaled waterline. They
// also determine the size of each hull's inexpensive reflection silhouette.
export const SURFACE_HULLS = new Map(Object.entries({
 patrol: [.31,.76,.77], sonar_boat: [.31,.76,.91], missile_ship: [.36,1.01,.96],
 frigate: [.40,1.01,.93], repair_ship: [.39,1.01,.98], landing_craft: [.44,.93,1.01],
 amphibious_builder: [.50,.85,.84], battleship: [.47,1.48,1.40], carrier: [.49,1.61,1.54],
}));

// (kx, kz, angular frequency, amplitude). The renderer, foam and ship poses
// all use the same long waves. High frequency texture ripples do not rock a hull.
const waves=[
 [.203,.126,1.53,.094],
 [.382,-.247,2.11,.053],
 [-.16,.72,2.69,.024],
];
const column=i=>'vec3('+waves.map(w=>w[i]).join(',')+')';
export const swellGLSL=/* glsl */`
 vec3 swellAt(vec2 p, vec2 centre, float seconds, float detail, float depth) {
  const vec3 kx=${column(0)}, kz=${column(1)};
  vec3 phases=p.x*kx+p.y*kz-seconds*${column(2)};
  float local=detail*(1.-smoothstep(94.,350.,distance(p,centre)))*smoothstep(0.,.52,depth);
  vec3 amplitude=${column(3)}*local*mix(.36,1.,smoothstep(0.,4.,depth));
  vec3 slope=cos(phases)*amplitude;
  return vec3(dot(sin(phases),amplitude),dot(slope,kx),dot(slope,kz));
 }
`;

export function swellHeight(surface,x,z,depth) {
 const {origin,detail,clock}=surface;
 const gain=detail.value*(1-MathUtils.smoothstep(Math.hypot(x-origin.value.x,z-origin.value.y),94,350))
           *MathUtils.smoothstep(depth,0,.52);
 if(gain<=.01) return 0;
 let level=0;
 for(const [kx,kz,frequency,amplitude] of waves){
  level+=amplitude*Math.sin(x*kx+z*kz-frequency*clock.value);
 }
 return level*gain*(.36+.64*MathUtils.smoothstep(depth,0,4));
}

// Visual pose only. Smooth the short component by sampling over the hull.
// Under a bridge naval units ride the water while the hover builder takes
// the ramp. Selection, navigation, aiming and damage stay in simulation space.
export function rideSwell(root,surface,kind,heading) {
 const shape=SURFACE_HULLS.get(kind);
 if(!shape || !surface || surface.detail.value<=.01) return;
 const {x,z}=root.position;
 const depth=-surface.sampleHeight(x,z);
 if(depth<=0) return;
 const [beam,bow,stern]=shape;
 const fx=Math.sin(heading), fz=Math.cos(heading);
 const center=swellHeight(surface,x,z,depth);
 const fore=swellHeight(surface,x+fx*bow,z+fz*bow,depth);
 const aft=swellHeight(surface,x-fx*stern,z-fz*stern,depth);
 const left=swellHeight(surface,x-fz*beam,z+fx*beam,depth);
 const right=swellHeight(surface,x+fz*beam,z-fx*beam,depth);
 const weight=MathUtils.smoothstep(depth,0,.65)*(surface.hullMotion??1);
 const waterline=(center*2+fore+aft+left+right)/6;
 const hover=kind==='amphibious_builder';
 const response=hover ? .54 : .9;
 const neutral=hover ? root.position.y : -.08;
 root.position.y=MathUtils.lerp(root.position.y,neutral+waterline*response,weight);
 const pitch=-Math.atan((fore-aft)/(bow+stern));
 const roll=Math.atan((right-left)/(2*beam));
 root.rotation.set(pitch*weight*.78,heading,roll*weight*.68,'YXZ');
}
