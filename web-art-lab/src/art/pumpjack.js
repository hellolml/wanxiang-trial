import * as T from 'three';
import {addAuthoredB} from './tactical-b.js';
import {cylinder,V} from '../geometry.js';

const pivot=new T.Vector3(.35,2.65,0),drive=new T.Vector3(.35,.98,-.91);
const tail=new T.Vector3(0,-.04,-.96),bridle=new T.Vector3(0,-.33,1.225);
const linkLength=1.65,crankRadius=.29;

// Circle-circle linkage closes the pitman rod at every crank angle; rocking
// the beam and crank with independent sine waves leaves visible disconnects.
export function pumpjackPose(phase){
 const crank=new T.Vector3(drive.x,drive.y+crankRadius*Math.cos(phase),drive.z+crankRadius*Math.sin(phase));
 const dy=crank.y-pivot.y,dz=crank.z-pivot.z,d=Math.hypot(dy,dz),r=Math.hypot(tail.y,tail.z);
 const angle=Math.atan2(dz,dy)+Math.acos(T.MathUtils.clamp((r*r+d*d-linkLength*linkLength)/(2*r*d),-1,1))-Math.atan2(tail.z,tail.y);
 const rotation=new T.Matrix4().makeRotationX(angle);
 return {angle,crank,upper:tail.clone().applyMatrix4(rotation).add(pivot),wire:bridle.clone().applyMatrix4(rotation).add(pivot)};
}

export function makePumpjack(root,p){
 const group=(name,pos)=>{const g=new T.Group();g.name=name;g.position.copy(pos);root.add(g);return g;};
 const beam=group('PumpWalkingBeam',pivot);addAuthoredB(beam,p,'extractor_beam');
 const crank=group('PumpDriveCrank',drive);addAuthoredB(crank,p,'extractor_crank');
 const rod=group('PumpPolishedRod',V());cylinder(rod,.023,1,p.steel,[0,0,0],'y',.023,16);
 const wire=group('PumpBridleCable',V());cylinder(wire,.012,1,p.black,[0,0,0],'y',.012,12);
 const links=[];
 for(const side of [-1,1]){const g=group('PumpPitmanLink',V());cylinder(g,.032,1,p.steel,[0,0,0],'y',.032,12);links.push({g,side});}
 const pin=(parent,name,pos)=>{const g=new T.Group();g.name=name;g.position.copy(pos);parent.add(g);return g;};
 pin(beam,'PitmanUpperPin',tail);pin(crank,'CrankEccentricPin',V(0,crankRadius,0));
 pin(beam,'HorseheadCableSocket',bridle);
 const orient=(group,a,b)=>{group.position.copy(a).add(b).multiplyScalar(.5);const delta=b.clone().sub(a);group.scale.set(1,delta.length(),1);group.quaternion.setFromUnitVectors(V(0,1,0),delta.normalize());};
 const animated=[[beam,'pumpBeam'],[crank,'pumpCrank'],[rod,'pumpRod'],[wire,'pumpCable'],...links.map(({g})=>[g,'pumpLink'])];
 const update=(time,active)=>{
  const phase=active?time*2.2:Math.PI/2,pose=pumpjackPose(phase);beam.rotation.x=pose.angle;crank.rotation.x=phase;
  const rodTop=V(.35,pose.wire.y-.34,1.2);orient(rod,V(.35,.84,1.2),rodTop);orient(wire,pose.wire,rodTop);
  for(const {g,side}of links){const a=pose.crank.clone(),b=pose.upper.clone();a.x=b.x=.35+side*.13;orient(g,a,b);}
 };
 update(0,false);
 return {animated,update};
}
