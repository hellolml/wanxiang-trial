import * as T from 'three';
import { V,mesh,box,cylinder,pipe,consolidate } from './geometry.js';

export function makeCourtyard() {
  const root=new T.Group();root.name='JadeCourtyard';let seed=917;
  const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const mat=(c,r=.85)=>new T.MeshStandardMaterial({color:c,roughness:r});
  const stone=[mat('#74877d'),mat('#84968b'),mat('#637a70'),mat('#93a18b')];
  const dark=mat('#556b61'),cut=mat('#7d9380'),gold=mat('#b8a170',.55),wood=mat('#5f6650'),jade=mat('#2d7364',.48);
  const greens=['#647a3e','#87934a','#adb46d','#4e6846'].map(c=>mat(c));
  // A small cutaway courtyard: the tank is a real mesh on physical paving.
  cylinder(root,5.25,.42,dark,[0,-.49,0],'y',5.25,8);
  cylinder(root,5.3,.12,cut,[0,-.24,0],'y',5.3,8);
  for(let x=-4;x<=4;x++)for(let z=-4;z<=4;z++) {
    if(Math.abs(x)+Math.abs(z)>6||Math.abs(x)===4&&Math.abs(z)>1)continue;
    const m=box(root,[.965,.105,.965],stone[Math.floor(rnd()*4)],[x,-.12+rnd()*.012,z],.026);m.rotation.y=(rnd()-.5)*.016;
    if(rnd()<.22&&Math.hypot(x,z)>2.5) {
      pipe(root,[[x-.35,-.055,z-.25],[x-.13,-.055,z+.08],[x+.23,-.055,z+.28]],.008,dark);
    }
  }
  // Thin metal inlay in the paving, not an opaque selection disk.
  const ring=mesh(root,new T.RingGeometry(2.69,2.712,120),gold,[0,-.057,0],[-Math.PI/2,0,0]);ring.castShadow=false;
  for(let i=0;i<12;i++){const a=i*Math.PI/6;box(root,[.025,.007,.13],gold,[Math.sin(a)*2.62,-.05,Math.cos(a)*2.62],.001,[0,a,0]);}
  // Low wall and sculpted tiled top at the back of the miniature.
  for(const x of [-3,-2,-1,0,1,2,3]) {
    box(root,[.96,.56,.4],stone[(x+4)%4],[x,.17,-3.43],.04);
    box(root,[1.02,.09,.57],cut,[x,.5,-3.43],.04);
    for(let k=0;k<5;k++) {
      const z=-3.48;const g=new T.CylinderGeometry(.083,.083,.5,12,1,false,0,Math.PI);
      mesh(root,g,jade,[x-.4+k*.2,.575,z],[Math.PI/2,0,0]);
    }
  }
  function pillar(x,z) {
    box(root,[.55,.2,.55],stone[1],[x,.03,z],.04);
    box(root,[.4,1.18,.4],stone[0],[x,.66,z],.04);
    box(root,[.49,.12,.49],gold,[x,1.3,z],.035);
    cylinder(root,.4,.18,jade,[x,1.44,z],'y',.09,4).rotation.y=Math.PI/4;
    box(root,[.1,.48,.02],gold,[x,1,z+.212],.015);
  }
  pillar(-3.3,-3.3);pillar(3.3,-3.3);
  function rock(x,z,s) {
    const r=mesh(root,new T.DodecahedronGeometry(s,0),stone[Math.floor(rnd()*4)],[x,.12,z]);r.scale.set(1,.65,.78);r.rotation.set(rnd(),rnd(),rnd());
  }
  for(let i=0;i<35;i++) {
    const a=rnd()*Math.PI*2,r=3.7+rnd()*.55,x=Math.cos(a)*r,z=Math.sin(a)*r;
    if(z>1.9)continue;rock(x,z,.12+rnd()*.17);
    for(let j=0;j<4;j++) {
      const grass=mesh(root,new T.ConeGeometry(.024,.19+rnd()*.19,3),greens[Math.floor(rnd()*4)],[x+rnd()*.23-.1,.09,z+rnd()*.23-.1]);grass.rotation.z=(rnd()-.5)*.6;
    }
  }
  // Twisting miniature pine, built from curved branching trunks and layered crown masses.
  const trunk=new T.Group();root.add(trunk);trunk.position.set(-3.27,0,-2.35);
  pipe(trunk,[[0,0,0],[.13,.58,.08],[-.12,1.15,0],[.08,1.76,-.15],[.24,2.1,-.1]],.105,wood);
  for(const branch of [[[0,1,0],[-.5,1.4,.06],[-1,1.48,.2]],[[0,1.3,0],[.48,1.6,.2],[.83,1.73,.35]],[[0,1.75,-.1],[-.36,2.04,-.12],[-.64,2.16,-.1]]])pipe(trunk,branch,.05,wood);
  const crowns=[[-.85,1.64,.2,.73],[.65,1.85,.29,.72],[-.5,2.25,-.08,.68],[.17,2.44,-.12,.62]];
  for(const [x,y,z,s]of crowns)for(let j=0;j<5;j++) {
    const leaf=mesh(trunk,new T.IcosahedronGeometry(s*(.5+rnd()*.35),1),greens[Math.floor(rnd()*4)],[x+(rnd()-.5)*s,y+(rnd()-.5)*.12,z+(rnd()-.5)*s]);leaf.scale.y=.48;leaf.rotation.y=rnd()*6;
  }
  // Supply crates with inset panels and straps at the rear right.
  for(let i=0;i<3;i++) {
    const x=3.02+(i===1?.48:0),y=i===2?.58:.12,z=-2.24+(i===1?.2:0);
    box(root,[.66,.53,.55],wood,[x,y+.2,z],.04);
    for(const s of [-1,1])box(root,[.055,.57,.59],gold,[x+s*.21,y+.2,z],.018);
    box(root,[.18,.11,.025],dark,[x,y+.27,z+.29],.014);
  }
  const lamps=[];
  for(const x of [-3.25,3.25]) {
    cylinder(root,.3,.13,dark,[x,.02,2.65],'y',.3,8);
    cylinder(root,.13,.68,gold,[x,.42,2.65],'y',.1,8);
    const lightMat=new T.MeshStandardMaterial({color:'#ffe5a3',emissive:'#ffbc53',emissiveIntensity:1.3,roughness:.5});
    box(root,[.22,.28,.22],lightMat,[x,.91,2.65],.025);
    cylinder(root,.29,.16,jade,[x,1.12,2.65],'y',.05,4).rotation.y=Math.PI/4;
    for(const dx of [-.12,.12])for(const dz of [-.12,.12])box(root,[.025,.34,.025],gold,[x+dx,.92,2.65+dz],.005);
    const l=new T.PointLight('#ffc86b',0,3.5,2);l.position.set(x,1,2.65);root.add(l);lamps.push(l);
  }
  consolidate(trunk);consolidate(root);
  return {root,lamps};
}
