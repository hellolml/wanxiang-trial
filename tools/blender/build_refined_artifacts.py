#!/usr/bin/env python3
"""Five signature artifacts matching the jade / bronze mechanical design language."""
import importlib.util,math,json
from pathlib import Path
import bpy
spec=importlib.util.spec_from_file_location('refined',Path(__file__).with_name('build_refined_heroes.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r);b=r.b;p=r.p
b.COLORS.update({'iris':'56B5AB','iris_light':'96E3CD','blue':'316AB4','cyan':'8FE3FF','gold':'BA9866','gold_light':'EAD1A0'})
def gem(name,loc,scale,c='cyan'):
 bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1,location=loc);o=bpy.context.object;o.scale=scale
 return b.finish(o,name,c,kind='glow',smooth=False)
def collar(z,rad=.17):
 for h,c in [(z-.014,'gold_dark'),(z+.016,'gold')]:b.ring('Machined concentric collar',(0,0,h),rad,.025,c)
 for i in range(8):
  a=i*math.tau/8;b.ellipsoid('Collar recessed rivet',(rad*math.sin(a),rad*math.cos(a),z+.039),(.011,.011,.006),'gold_light',kind='metal',segments=8,rings=6)
def pin():
 b.loft('Long faceted bronze spike',[(0,0,.02,.001,.001),(0,0,.26,.115,.115),(0,0,.31,.14,.14)],'gold',segments=8,subdiv=0,kind='metal')
 b.loft('Dark capacitor glass',[(0,0,.3,.08,.08),(0,0,.71,.08,.08)],'blue',segments=20,kind='metal')
 for z in [.32,.69]:collar(z,.13)
 pts=[]
 for i in range(121):
  a=i/120*math.tau*3.5;pts.append((.11*math.sin(a),.11*math.cos(a),.36+i/120*.28))
 b.line('Visible energized spiral',pts,.016,'cyan',None,'glow')
 b.loft('Faceted pin cap',[(0,0,.70,.14,.14),(0,0,.78,.14,.14),(0,0,.83,.035,.035)],'gold',segments=8,subdiv=0,kind='metal')
 gem('Pin cap lens',(0,0,.83),(.044,.044,.023))
def coil():
 b.loft('Blue resonating chamber',[(0,0,.10,.09,.09),(0,0,.4,.14,.14),(0,0,.65,.08,.08)],'blue',segments=24,kind='glow')
 pts=[]
 for i in range(141):
  t=i/140;a=t*math.tau*4;rad=.12+.085*math.sin(t*math.pi);pts.append((rad*math.cos(a),rad*math.sin(a),.13+t*.51))
 b.line('Thick bronze helix',pts,.028,'gold',None,'metal')
 b.line('Blue plasma inside coil',[(x*.82,y*.82,z) for x,y,z in pts],.009,'cyan',None,'glow')
 for z in [.12,.66]:collar(z,.12)
 for a in [0,math.tau/3,math.tau*2/3]:
  b.tube('Forked resonator foot',[(.08*math.cos(a),.08*math.sin(a),.14),(.12*math.cos(a),.12*math.sin(a),.05),(.12*math.cos(a),.12*math.sin(a),0)],[.026,.024,.021],'gold_dark',kind='metal')
def conduction():
 for rad,c in [(.24,'gold_dark'),(.26,'gold'),(.20,'gold_light')]:b.ring('Segmented conductor ring',(0,0,.22),rad,.040,c)
 for i in range(4):
  a=i*math.tau/4;pos=(math.sin(a)*.25,math.cos(a)*.25,.22)
  o=b.rounded('Jade coil locking segment',pos,(.12,.12,.18),'iris',kind='metal',bevel=.02);o.rotation_euler.z=-a
  gem('Cut jade segment highlight',(pos[0],pos[1],.32),(.050,.05,.012),'iris_light')
  for h in [.15,.29]:
   o=b.rounded('Segment bronze trim',(pos[0],pos[1],h),(.13,.13,.023),'gold',kind='metal',bevel=.005);o.rotation_euler.z=-a
 for i in range(12):
  a=i*math.tau/12;b.ellipsoid('Conductor tiny set screw',(.25*math.sin(a),.25*math.cos(a),.27),(.01,.01,.012),'gold_light',kind='metal',segments=8,rings=6)
def sprite():
 gem('Floating diamond lightning heart',(0,0,.34),(.16,.12,.25),'blue')
 gem('Crystal inner white facet',(.02,-.015,.39),(.09,.09,.15),'cyan')
 for i in range(4):
  a=i*math.tau/4;dx=math.cos(a);dy=math.sin(a)
  b.tube('Articulated bronze satellite claw',[(dx*.10,dy*.10,.22),(dx*.21,dy*.21,.24),(dx*.27,dy*.27,.43),(dx*.21,dy*.21,.53)],[.035,.04,.026,.003],'gold',kind='metal',segments=6,subdiv=0)
  gem('Satellite electric shard',(dx*.24,dy*.24,.15),(.037,.037,.12),'cyan')
 for z in [.12,.57]:gem('Polar focusing prism',(0,0,z),(.06,.06,.10),'cyan')
def blades():
 for rad,c in [(.12,'gold_dark'),(.10,'gold'),(.075,'iris')]:b.ring('Orbit gyroscopic core',(0,0,.18),rad,.024,c)
 gem('Orbit central cut jade',(0,0,.21),(.071,.071,.045),'iris_light')
 for i in range(3):
  a=i*math.tau/3;ca=math.cos(a);sa=math.sin(a)
  contour=[(-.06,.15),(-.08,.25),(.04,.38),(.25,.37),(.36,.22),(.29,.27),(.17,.28),(.04,.22)]
  verts=[(x*ca-y*sa,x*sa+y*ca,.17) for x,y in contour]
  b.panel('Swept crescent jade blade',verts,'iris',thickness=.035)
  b.line('Blade sharpened light edge',[(x*ca-y*sa,x*sa+y*ca,.197) for x,y in contour[1:5]],.009,'iris_light',None,'metal')
  b.tube('Blade hinged bronze arm',[(.06*ca,.06*sa,.17),(.14*ca-.1*sa,.14*sa+.1*ca,.17)],[.032,.025],'gold',kind='metal',subdiv=0)
  b.ring('Blade pivot pin',(.13*ca-.1*sa,.13*sa+.1*ca,.197),.028,.012,'gold_light')
def main():
 b.reset();p.atlas();records=[]
 for name,fn in [('artifact_charge_pin',pin),('artifact_echo_coil',coil),('artifact_conduction_ring',conduction),('artifact_storm_sprite',sprite),('artifact_orbit_blades',blades)]:
  b.reset();b.MATS={};p.atlas();fn();r.finish_materials();mesh=b.join_character(name)
  import sys;sys.path.insert(0,str(Path(__file__).parent));from bake_model_surface import bake
  bake(mesh,b.SOURCE,name,512,.12)
  records.append(b.export_model(name,mesh))
 (b.EXPORT/'artifacts-manifest.json').write_text(json.dumps(records,ensure_ascii=False,indent=2))
 print('REFINED_ARTIFACTS_COMPLETE',flush=True)
if __name__=='__main__':main()
