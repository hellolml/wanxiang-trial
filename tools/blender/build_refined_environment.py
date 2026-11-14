#!/usr/bin/env python3
"""Original modular jade-roof courtyard with real roof tiles, relief and foliage."""
import importlib.util,math,json,random
from pathlib import Path
import bpy
from mathutils import Vector
spec=importlib.util.spec_from_file_location('refined',Path(__file__).with_name('build_refined_heroes.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r);b=r.b;p=r.p
b.COLORS.update({'ivory':'CEC1A5','shirt_shadow':'A5977D','blue':'295157','blue_light':'4E7574','blue_dark':'283A3C','gold':'AE8952','gold_light':'D5B477','gold_dark':'6B543B','iris':'567947','iris_light':'91A56A','leather':'453D30','leather_light':'685344','amber':'BC7848','cyan':'58D7CA','stitch':'BABA7B'})
rng=random.Random(127)
def box(n,loc,s,c='ivory',bev=.025):return b.rounded(n,loc,s,c,kind='metal' if c.startswith('gold') else 'cloth',bevel=bev)
def beam(n,a,c,rad=.07,col='gold_dark'):
 return b.line(n,[a,c],rad,col,None,'metal' if col.startswith('gold') else 'cloth')
def roof(cx,cy,z,width,depth):
 # Four profiled eaves, 34 individually curved rows; tiles have exposed round caps.
 for s in [-1,1]:
  # Continuous curved sheathing closes the roof; tile ribs no longer cast gaps.
  verts=[];faces=[];steps=20
  for i in range(steps+1):
   x=cx-width/2+width*i/steps
   for j in range(7):
    t=j/6;verts.append((x,cy+s*depth/2*t,z+.87*(1-t)**2+.22*(abs(x-cx)/(width/2))**6*t**3-.018))
  for i in range(steps):
   for j in range(6):faces.append((i*7+j,i*7+j+1,(i+1)*7+j+1,(i+1)*7+j))
  backing=b.mesh_object('Solid continuous roof sheathing',verts,faces,'blue')
  bpy.context.view_layer.objects.active=backing;mod=backing.modifiers.new('Roof underlay thickness','SOLIDIFY');mod.thickness=.045;bpy.ops.object.modifier_apply(modifier=mod.name)
  for j in range(1,6):
   t=j/6;points=[]
   for i in range(11):
    x=cx-width/2+width*i/10;points.append((x,cy+s*depth/2*t,z+.87*(1-t)**2+.22*(abs(x-cx)/(width/2))**6*t**3+.048))
   b.line('Glazed tile overlap seam',points,.012,'blue_dark')
  for i in range(int(width/.24)+1):
   x=cx-width/2+i*width/int(width/.24)
   end_lift=.22*(abs(x-cx)/(width/2))**6
   pts=[]
   for j in range(7):
    t=j/6;pts.append((x,cy+s*depth/2*t,z+.87*(1-t)**2+end_lift*t**3))
   b.tube('Individually curved glazed roof tile',pts,[.105]*7,'blue' if i%4 else 'blue_light',None,'cloth',segments=6,subdiv=0,flat=.5)
   b.ring('Circular eave tile end',pts[-1],.07,.022,'blue_light',None,rotation=(math.pi/2,0,0))
  b.line('Carved bronze eave',[(cx-width/2-.1,cy+s*depth/2,z+.2),(cx-width*.32,cy+s*depth/2,z-.1),(cx,cy+s*depth/2,z-.13),(cx+width*.32,cy+s*depth/2,z-.1),(cx+width/2+.1,cy+s*depth/2,z+.2)],.058,'gold')
 b.line('Upturned main ridge',[(cx-width*.55,cy,z+1.12),(cx-width*.4,cy,z+.93),(cx,cy,z+.94),(cx+width*.4,cy,z+.93),(cx+width*.55,cy,z+1.12)],.075,'gold_dark')
 for x in [cx-width*.46,cx+width*.46]:
  b.loft('Roof ridge finial',[(x,cy,z+1,.07,.07),(x,cy,z+1.15,.12,.12),(x,cy,z+1.38,.015,.015)],'gold',segments=10,subdiv=0,kind='metal')

def emblem(x,y,z,scale=1):
 shape=[(-.027,.35),(0,.48),(.06,.33),(.034,-.1),(.12,-.19),(0,-.30),(-.1,-.19),(-.034,-.1)]
 b.plate('Relief fork emblem',[(a*scale,c*scale) for a,c in shape],(x,y,z),.035,'gold_light',kind='metal',bevel=.005)
 for s in [-1,1]:
  b.plate('Relief side fork',[(s*a*scale,c*scale) for a,c in [(.02,.03),(.19,.20),(.17,.36),(.11,.31),(.11,.18),(.02,.10)]],(x,y,z),.03,'gold',kind='metal',bevel=.005)
def banner(x,y,z):
 b.panel('Hanging jade textile',[(x-.32,y,z),(x+.32,y,z),(x+.30,y+.04,z-1.62),(x,y+.06,z-1.86),(x-.30,y+.04,z-1.62)],'blue',thickness=.015)
 b.line('Banner sewn gold border',[(x-.27,y+.03,z-.06),(x-.26,y+.07,z-1.56),(x,y+.09,z-1.76),(x+.26,y+.07,z-1.56),(x+.27,y+.03,z-.06)],.016,'gold')
 emblem(x,y+.06,z-.78,.75)
 beam('Banner crossbar',(x-.44,y,z+.02),(x+.44,y,z+.02),.035,'gold')

def lantern(x,y,z):
 box('Lantern base',(x,y,z),(.40,.4,.10),'gold_dark')
 box('Warm amber glass',(x,y,z+.30),(.27,.27,.50),'amber')
 for sx in [-1,1]:
  for sy in [-1,1]:box('Brass lamp frame',(x+sx*.163,y+sy*.163,z+.30),(.034,.034,.58),'gold')
 for h in [.57,.65]:box('Lantern pagoda cap',(x,y,z+h),(.48 if h==.57 else .32,.48 if h==.57 else .32,.065),'gold_dark')
 b.ellipsoid('Lantern crown',(x,y,z+.74),(.06,.06,.08),'gold',kind='metal',segments=12,rings=8)

def column(x,y,z,h):
 box('Stone footing',(x,y,z+.12),(1.0,1,.24),'shirt_shadow')
 box('Beveled column plinth',(x,y,z+.32),(.82,.82,.20))
 box('Column shaft',(x,y,z+.4+h*.5),(.62,.62,h))
 for zz in [z+.51,z+h+.34]:box('Column bronze collar',(x,y,zz),(.72,.72,.12),'gold')
 for yy in [y-.323,y+.323]:
  box('Recessed column relief',(x,yy,z+.4+h*.5),(.37,.02,h*.66),'shirt_shadow')
  emblem(x,yy+.022,z+.4+h*.5,.55)
 box('Carved capital',(x,y,z+h+.56),(.9,.9,.24))

def gate():
 for s in [-1,1]:
  column(s*3.5,0,0,4.1)
  banner(s*3.5,.38,3.7)
  lantern(s*4.5,.3,.50)
  for z in [.13,.35,.54]:box('Lantern stone pedestal',(s*4.5,.3,z),(.80-z*.2,.8-z*.2,.20))
 for i in range(4):
  # Steps extend forward of the architecture but live beyond the playable boundary.
  box('Dressed gate stair',(0,1.5-i*.36,.07+i*.11),(5.8,.7,.14+i*.22),'ivory')
 box('Decorated gate lintel',(0,0,4.68),(8.1,1,.4),'leather_light')
 for x in [-3,-2,-1,0,1,2,3]:
  beam('Corbel layered bracket',(x,-.15,4.43),(x,.63,4.72),.08,'gold_dark')
 roof(0,0,5.0,9.1,2.9)
 # The central portal is sculpted jade with concentric bronze machinery.
 for rad,thick,c in [(2.35,.13,'gold_dark'),(2.15,.10,'gold'),(1.94,.065,'gold_light'),(1.79,.035,'cyan')]:
  b.ring('Gate concentric mechanism',(0,.02,2.38),rad,thick,c,None,'glow' if c=='cyan' else 'metal',rotation=(math.pi/2,0,0))
 b.ellipsoid('Portal solid jade aperture',(0,-.05,2.38),(1.8,.05,1.8),'blue',segments=48,rings=24)
 for i in range(12):
  a=i*math.tau/12;x=math.sin(a)*2.17;z=2.38+math.cos(a)*2.17
  box('Gate brass gear tooth',(x,.06,z),(.27,.32,.27),'gold')
 for s in [-1,1]:
  b.line('Flowing jade energy filigree',[(s*.9,.1,1.0),(s*1.2,.1,1.65),(s*.64,.1,2.1),(s*1.1,.1,2.7),(s*.58,.1,3.5)],.023,'cyan',None,'glow')
 emblem(0,.16,2.2,3.1)

def pavilion():
 for i in range(3):box('Pavilion tiered stone floor',(0,0,.09+i*.14),(6.7-i*.18,4.6-i*.15,.18),'ivory')
 box('Pavilion recessed back wall',(0,-1.58,1.86),(5.8,.28,2.8),'shirt_shadow')
 for x in [-2.6,0,2.6]:
  for y in [-1.65,1.65]:
   box('Wood structural pillar',(x,y,1.96),(.27,.27,3.05),'leather_light')
   for z in [.64,3.3]:box('Pillar brass collar',(x,y,z),(.36,.36,.09),'gold')
 for y in [-1.65,1.65]:
  box('Carved timber architrave',(0,y,3.4),(5.9,.30,.30),'leather_light')
  for x in [-2.5,-1.25,0,1.25,2.5]:
   beam('Eave supporting corbel',(x,y,3.1),(x,y+.34,3.55),.08,'gold_dark')
 for x in [-1.3,1.3]:
  box('Window dark recess',(x,-1.4,1.95),(1.66,.09,1.9),'blue_dark')
  for xx in [-.6,-.3,0,.3,.6]:box('Lattice upright',(x+xx,-1.33,1.95),(.045,.06,1.77),'gold_dark')
  for zz in [1.25,1.6,1.95,2.3,2.65]:box('Lattice crossbar',(x,-1.33,zz),(1.5,.06,.045),'gold_dark')
 banner(-2.55,1.85,3.10);banner(2.55,1.85,3.10)
 lantern(-1.62,-.98,.50);roof(0,0,3.62,7.0,5.05)

def wall():
 for row in range(3):
  for i in range(4):
   x=-1.5+i*.98+(row%2)*.08
   box('Individually dressed wall stone',(x,0,.22+row*.29),(.93,.66,.27),'ivory' if (i+row)%3 else 'shirt_shadow',.022)
 box('Overhanging wall cap',(0,0,1.05),(4.2,.82,.18))
 for s in [-1,1]:
  column(s*1.98,0,0,.52)
  b.loft('Wall finial',[(s*1.98,0,1.25,.13,.13),(s*1.98,0,1.40,.17,.17),(s*1.98,0,1.57,.055,.055)],'ivory',segments=8,subdiv=0)

def foliage(cluster=1):
 for i in range(140):
  a=rng.random()*math.tau;rad=math.sqrt(rng.random())*cluster
  x=math.cos(a)*rad;y=math.sin(a)*rad*.7;z=.12+(1-rad/cluster)*.7+rng.random()*.24
  leaf=b.ellipsoid('Individual pointed leaf',(x,y,z),(.12,.06,.025),'iris_light' if i%4==0 else 'iris',segments=6,rings=4)
  leaf.rotation_euler=(rng.uniform(-.8,.8),rng.uniform(-.7,.7),a)
 for i in range(9):
  x=rng.uniform(-.7,.7);y=rng.uniform(-.4,.4)
  beam('Flower stalk',(x,y,.15),(x,y,.55),.008,'iris')
  for j in range(5):
   a=j*math.tau/5;b.ellipsoid('Warm little flower petal',(x+math.cos(a)*.035,y+math.sin(a)*.035,.55),(.035,.025,.016),'stitch',segments=8,rings=4)

def tree():
 b.tube('Twisting tree trunk',[(0,0,0),(.08,0,.9),(-.2,.02,1.8),(.18,0,2.5)],[.21,.16,.13,.04],'leather_light',segments=8,subdiv=1)
 for x,y,z in [(-.8,.1,2.25),(.8,0,2.5),(.1,-.7,2.8),(0,.6,2.9)]:
  b.tube('Tree arching branch',[(0,0,1.4),(x*.5,y*.5,z-.25),(x,y,z)],[.1,.065,.015],'leather_light',segments=7,subdiv=1)
  start=len(b.PARTS);foliage(.9)
  for o in b.PARTS[start:]:o.location+=Vector((x,y,z))

def workshop():
 for x in [-2.15,2.15]:
  for y in [-1.2,1.2]:
   box('Tent pole',(x,y,1.5),(.10,.10,3),'gold_dark')
   b.ellipsoid('Tent post finial',(x,y,3.14),(.09,.09,.12),'gold',segments=12,rings=8)
 b.panel('Sculpted ochre tent canopy',[(-2.4,-1.45,3.0),(0,-1.6,3.33),(2.4,-1.45,3.0),(2.4,1.5,2.75),(0,1.7,2.86),(-2.4,1.5,2.75)],'amber',thickness=.03)
 for x in [-2,-1,0,1,2]:
  b.line('Canopy stitched seam',[(x,-1.43,3.08+.2*(1-abs(x)/2)),(x,0,3.0),(x,1.51,2.8)],.011,'gold')
 box('Workshop wooden counter',(0,.55,.9),(3.5,.90,.15),'leather_light')
 for x in [-1.5,1.5]:box('Counter support',(x,.55,.45),(.18,.68,.9),'leather')
 for x,y in [(-1.1,-.6),(1.3,-.7),(-2.2,.3)]:
  box('Shipping crate',(x,y,.36),(.65,.65,.72),'leather_light')
  for dx in [-.27,.27]:box('Crate metal straps',(x+dx,y,.36),(.055,.68,.76),'gold_dark')
  for z in [.18,.40,.60]:box('Crate board seam',(x,y+.331,z),(.58,.014,.012),'leather')
 for x in [-.9,.9]:
  b.loft('Cyan crafting reactor',[(x,.54,.99,.17,.17),(x,.54,1.6,.17,.17)],'cyan',segments=20,kind='glow')
  for z in [1,1.53,1.65]:b.ring('Reactor bronze housing',(x,.54,z),.18,.035,'gold',kind='metal')
  b.loft('Reactor cap',[(x,.54,1.65,.2,.2),(x,.54,1.80,.06,.06)],'gold_dark',segments=12,kind='metal')
 banner(2.17,1.30,2.38);lantern(-2.17,1.23,1.65)

def main():
 b.reset();p.atlas();records=[]
 for asset,fn in [('env_gate',gate),('env_pavilion',pavilion),('env_wall',wall),('env_foliage',foliage),('env_tree',tree),('env_workshop',workshop)]:
  b.reset();b.MATS={};p.atlas();fn();r.finish_materials();mesh=b.join_character(asset)
  if asset not in ['env_foliage','env_tree']:
   import sys;sys.path.insert(0,str(Path(__file__).parent));from bake_model_surface import bake
   bake(mesh,b.SOURCE,asset,1024,.6)
  records.append(b.export_model(asset,mesh))
 (b.EXPORT/'environment-manifest.json').write_text(json.dumps(records,ensure_ascii=False,indent=2))
 print('REFINED_ENVIRONMENT_COMPLETE',flush=True)
if __name__=='__main__':main()
