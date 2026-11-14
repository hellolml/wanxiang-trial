#!/usr/bin/env python3
"""Nineteen identifiable object silhouettes; shared atlas and real GLB loot meshes."""
import importlib.util,json,math
from pathlib import Path
spec=importlib.util.spec_from_file_location('pan',Path(__file__).with_name('build_polished_pan.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);b=p.b
for key,path in [('SOURCE','art/source/wanxiang'),('EXPORT','art/export/wanxiang'),('MODELS','game/assets/models/wanxiang'),('QA','work/wanxiang-v012/models')]:
 setattr(b,key,b.ROOT/path);getattr(b,key).mkdir(parents=True,exist_ok=True)
def orb(at,scale,col):b.ellipsoid('Carved core',at,scale,col,segments=16,rings=10)
def bar(at,size,col='gold'):b.rounded('Inset casing',at,size,col,kind='metal',bevel=.025)
def ring(at,rad,col='gold',rot=None):b.ring('Engraved frame',at,rad,.028,col,rotation=rot or (0,0,0))
def plate(points,at,col='cyan',thick=.06):b.plate('Shaped face',points,at,thick,col,kind='metal',bevel=.016)
def model(i):
 z=.45
 if i==0:
  orb((0,0,z),(.17,.13,.2),'amber');b.tube('Tapered flame',[(0,0,.5),(.12,0,.67),(-.025,0,.86)],[.15,.1,.003],'gold_light',segments=12)
  ring((0,0,.24),.17)
 elif i==1:
  for j in range(6):
   a=j*math.tau/6;b.tube('Ice branch',[(0,0,z),(.34*math.cos(a),0,z+.34*math.sin(a))],[.035,.007],'cyan',segments=6)
  plate([(-.08,0),(0,.14),(.08,0),(0,-.14)],(0,.04,z),'ivory')
 elif i==2:
  bar((0,0,z),(.33,.24,.42),'blue');bar((0,0,.71),(.19,.17,.07));plate([(-.07,.16),(.07,.16),(0,.01),(.09,.01),(-.07,-.17),(-.02,-.02)],(0,.14,z),'gold_light')
 elif i==3:
  b.tube('Curved toxic fang',[(-.12,0,.78),(.10,0,.65),(.13,0,.4),(-.08,0,.2)],[.13,.12,.07,.002],'ivory',segments=12)
  ring((-.1,0,.78),.12,'iris');orb((.15,.03,.34),(.05,.06,.11),'iris_light')
 elif i==4:
  orb((0,0,z),(.22,.2,.24),'cyan')
  for s in [-1,1]:b.tube('Shell clasp',[(s*.25,0,.29),(s*.27,.07,.55),(s*.09,0,.7)],[.04,.045,.02],'gold',segments=8)
 elif i==5:
  orb((0,0,z),(.12,.12,.12),'blue_dark')
  for rot in [(0,0,0),(math.pi/2,0,0),(0,math.pi/2,0)]:ring((0,0,z),.28,'iris',rot)
 elif i==6:
  plate([(-.24,-.23),(.24,-.23),(0,.3)],(0,0,z),'cyan',.2)
  for j in range(3):bar(((j-1)*.2,0,.15),(.14,.23,.07),'gold')
 elif i==7:
  plate([(-.3,.15),(-.10,.24),(.29,-.16),(.24,-.27),(-.01,-.12)],(0,0,z),'ivory',.15)
  bar((-.15,.095,.55),(.18,.04,.12),'gold')
 elif i==8:
  orb((0,0,.55),(.26,.045,.3),'gold');orb((0,.055,.55),(.21,.02,.25),'cyan');bar((0,0,.2),(.09,.09,.28))
 elif i==9:
  b.loft('Barrel',[(0,0,.15,.15,.15),(0,0,.25,.24,.24),(0,0,.58,.24,.24),(0,0,.69,.15,.15)],'amber',segments=16)
  for h in [.23,.6]:ring((0,0,h),.23,'gold_dark')
  b.tube('Braided fuse',[(0,0,.67),(.04,0,.8),(.17,0,.78)],[.03,.025,.015],'gold_light')
 elif i==10:
  bar((0,0,.19),(.33,.3,.25),'blue');b.tube('Sprout stem',[(0,0,.25),(0,0,.5),(.07,0,.7)],[.04,.03,.015],'iris')
  for s in [-1,1]:orb((s*.13,0,.51+s*.06),(.16,.055,.1),'iris_light')
 elif i==11:
  plate([(-.28,.09),(-.13,.25),(0,.14),(.14,.25),(.28,.1),(0,-.27)],(0,0,z),'cyan',.14)
  b.line('Heart fissure',[(0,.085,.63),(-.05,.085,.53),(.02,.085,.42),(-.04,.085,.24)],.012,'ivory')
 elif i==12:
  bar((0,0,z),(.3,.22,.4),'blue');orb((0,.13,z),(.12,.04,.12),'cyan')
  for s in [-1,1]:
   b.tube('Charge antenna',[(s*.12,0,.59),(s*.24,0,.76)],[.026,.024],'gold');orb((s*.24,0,.78),(.04,.04,.04),'gold_light')
 elif i==13:
  bar((0,0,z),(.33,.09,.46),'ivory');bar((0,.075,z),(.29,.03,.38),'amber')
  ring((0,.105,z),.08,'gold_light',(math.pi/2,0,0));b.line('Talisman cord',[(-.12,0,.7),(0,0,.8),(.12,0,.7)],.015,'leather')
 elif i==14:
  plate([(-.24,.17),(0,.27),(.24,.17),(.2,-.08),(0,-.29),(-.2,-.08)],(0,0,z),'gold',.09)
  plate([(-.15,.1),(0,.18),(.15,.1),(.13,-.08),(0,-.19),(-.13,-.08)],(0,.07,z),'iris',.055)
 elif i==15:
  for h in [.17,.73]:bar((0,0,h),(.44,.3,.06))
  b.loft('Hourglass glass',[(0,0,.2,.17,.13),(0,0,.43,.025,.025),(0,0,.48,.025,.025),(0,0,.70,.17,.13)],'cyan',segments=16,subdiv=0)
  for s in [-1,1]:bar((s*.2,0,z),(.035,.23,.52),'gold')
 elif i==16:
  for h in [.24,.64]:ring((0,0,h),.25,'gold')
  bar((0,0,z),(.13,.13,.57),'iris');b.line('Helical spindle',[(math.cos(j*.6)*.17,math.sin(j*.6)*.17,.22+j*.017) for j in range(28)],.027,'gold_light')
 elif i==17:
  bar((0,.08,.28),(.30,.42,.19),'leather');bar((0,-.04,.49),(.28,.22,.28),'amber');bar((0,-.04,.65),(.3,.25,.06),'gold')
  plate([(-.1,-.08),(.04,.1),(.1,.07),(.04,-.12)],(0,.31,.34),'gold_light')
 elif i==18:
  b.loft('Bell skirt',[(0,0,.17,.29,.29),(0,0,.24,.25,.25),(0,0,.54,.17,.17),(0,0,.64,.08,.08)],'gold',segments=20)
  ring((0,0,.69),.08,'gold_dark',(math.pi/2,0,0));orb((0,0,.17),(.055,.055,.08),'iris')
 # Ground origin and one intentional hanging/float highlight per item.
for i,id in enumerate(json.loads((b.ROOT/'work/wanxiang-v012/items.json').read_text())):
 b.reset()
 if i==0:p.atlas()
 model(i);mesh=b.join_character(id);record=b.export_model(id,mesh)
 with (b.EXPORT/'manifest.jsonl').open('a') as f:f.write(json.dumps(record)+'\n')
print('WANXIANG_ITEMS_READY 19',flush=True)
