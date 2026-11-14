#!/usr/bin/env python3
"""v0.13: three coherent layered anime heroes, authored locks and equipment."""
import importlib.util,math,json,random
from pathlib import Path
import bpy
from mathutils import Vector
spec=importlib.util.spec_from_file_location('polished',Path(__file__).with_name('build_polished_pan.py'))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);b=p.b
for attr,folder in [('SOURCE','art/source/refined'),('EXPORT','art/export/refined'),('MODELS','game/assets/models/refined'),('QA','work/polish-v013/models')]:
 setattr(b,attr,b.ROOT/folder);getattr(b,attr).mkdir(parents=True,exist_ok=True)

def ribbon(name,points,widths,c,bone='head',depth=.025):
 # Broad sculpted hair blades, with a shallow central ridge and pointed tips.
 verts=[]
 for i,pt in enumerate(points):
  v=Vector(pt);t=Vector(points[min(i+1,len(points)-1)])-Vector(points[max(0,i-1)])
  w=t.cross(Vector((0,1,0))).normalized();n=Vector((0,1,0))
  verts.extend([v-w*widths[i],v+n*depth,v+w*widths[i],v-n*depth*.55])
 faces=[]
 for i in range(len(points)-1):
  for j in range(4):faces.append((i*4+j,i*4+(j+1)%4,(i+1)*4+(j+1)%4,(i+1)*4+j))
 faces.extend([(3,2,1,0),tuple((len(points)-1)*4+j for j in range(4))])
 return b.mesh_object(name,verts,faces,c,bone,'hair',subdiv=1)

def face(hero):
 p.head();p.remove(['Defined swept hair','Hair sculpt ridge'])
 # Fine, overlapping locks form an angular swept silhouette instead of round spikes.
 rng=random.Random(65)
 locks=[
 ([(-.14,-.08,2.12),(-.15,.01,2.21),(-.10,.13,2.16),(-.035,.22,1.993)],[.09,.10,.065,.001]),
 ([(.025,-.11,2.12),(.04,-.015,2.25),(.10,.13,2.17),(.12,.212,1.997)],[.10,.095,.072,.001]),
 ([(.15,-.11,2.09),(.21,-.01,2.18),(.23,.1,2.10),(.218,.14,1.92)],[.085,.085,.07,.001]),
 ([(-.21,-.065,2.08),(-.27,.025,2.13),(-.25,.12,2.07),(-.206,.14,1.924)],[.07,.065,.055,.001]),
 ([(-.035,-.15,2.11),(-.055,-.06,2.22),(-.14,.01,2.29)],[.085,.074,.001]),
 ([(.10,-.16,2.085),(.17,-.16,2.19),(.25,-.14,2.25)],[.086,.07,.001])]
 for i,(pts,radii) in enumerate(locks):
  b.tube('Volumetric swept hair lock '+str(i),pts,radii,'hair_mid' if i%2 else 'hair','head','hair',segments=10,subdiv=1,flat=.67)
  if i<4:b.line('Hair sculpt ridge '+str(i),[(x,y+.037,z+.023) for x,y,z in pts[1:-1]],.0025,'hair_light','head','hair')
 for s in [-1,1]:
  for i in range(6):
   z=2.14-i*.043;y=-.04-i*.012
   ribbon('Templed layered hair',[(s*.14,y-.06,z),(s*.24,y,z+.028),(s*(.29+.018*(i%2)),y+.01,z+.056)],[.068,.044,.0005],'hair_mid' if i%3==0 else 'hair',depth=.016)
  ribbon('Pointed sideburn',[(s*.212,.06,2.04),(s*.245,.074,1.964),(s*.219,.065,1.877)],[.05,.031,.001],'hair',depth=.015)
 if hero=='deng':
  for i in range(9):
   a=math.pi*.35+i*math.pi*1.3/8
   x=math.cos(a)*.225;y=-.04-math.sin(a)*.12
   ribbon('Bob haircut tapered end',[(x,y,2.03),(x*1.12,y-.035,1.88),(x*1.16,y-.017,1.80)],[.045,.04,.002],'hair',depth=.02)

def tailored(hero):
 p.body()
 if hero!='pan':p.remove(['Pauldron','Layered forearm bracer','Bracer raised','Bracer jade','Glove dorsal','Individual metal knuckle'])
 # Stitched belt loops, layered buckles, pouches and expressive tailored cloth folds.
 for s,side in [(-1,'R'),(1,'L')]:
  for j in range(6):
   z=1.21+j*.047
   b.line('Lapel hand stitching',[(s*.18,.248,z),(s*.182,.25,z+.016)],.0022,'stitch','torso')
  for z in [.30,.39,.48]:
   b.line('Boot leather side seam',[(s*.282,.066,z),(s*.275,.076,z+.04)],.003,'leather_light','shin.'+side)
  b.rounded('Leather belt pouch',(s*.27,.113,1.055),(.14,.155,.19),'leather_light','hips',bevel=.018)
  b.rounded('Folded leather pouch flap',(s*.27,.200,1.104),(.15,.024,.077),'leather','hips',bevel=.01)
  p.pin('Pouch closure',(s*.27,.222,1.08),.012,'hips')
  for i in range(3):
   b.line('Sculpted trouser fold',[(s*.12,.13,.81-i*.07),(s*.19,.156,.79-i*.07),(s*.27,.10,.77-i*.07)],.007,'pants_light','thigh.'+side)
 for i in range(5):
  b.line('Scarf embroidered hem',[( -.12+i*.046,.235,1.564),(-.095+i*.046,.23,1.573)],.0025,'gold','torso')
 if hero=='xian':
  p.remove(['Layered navy coat tail','Copper tailored hem'])
  b.panel('Travel scarf long split tail',[(-.13,-.15,1.64),(-.28,-.29,1.61),(-.58,-.37,1.41),(-.62,-.4,1.14),(-.46,-.42,1.22),(-.43,-.38,1.10),(-.33,-.31,1.43)],'amber','cape',thickness=.018)
  b.line('Archer cross body harness',[(-.27,.157,1.52),(-.11,.253,1.37),(.07,.25,1.21),(.2,.17,1.14)],.04,'leather_light','torso')
  b.line('Harness stitched border',[(-.25,.193,1.53),(-.1,.291,1.38),(.1,.267,1.21)],.003,'gold','torso')
  b.loft('Back quiver leather',[(.17,-.28,1.06,.086,.08),(.17,-.28,1.45,.10,.10),(.17,-.28,1.50,.105,.105)],'leather_light','torso',segments=16)
  for i in range(7):
   x=.10+(i%3)*.06;y=-.24-(i//3)*.045;z=1.67+(i%3)*.04
   b.line('Arrow wooden shaft',[(x,y,1.2),(x,y,z)],.008,'gold_dark','torso')
   b.plate('Blue feather vanes',[(-.025,-.06),(-.03,.035),(0,.07),(.03,.035),(.025,-.06)],(x,y,z),.008,'blue_light','torso',bevel=.003)
  points=[(-.49,.17,.38),(-.69,.2,.48),(-.76,.20,.70),(-.63,.20,1.04),(-.75,.2,1.30),(-.67,.2,1.59),(-.49,.17,1.70)]
  b.tube('Sculpted recurve bow',points,[.02,.046,.05,.045,.05,.046,.02],'gold','hand.R','metal',segments=10,subdiv=1,flat=.7)
  b.line('Luminous bow string',[points[0],(-.47,.22,1.04),points[-1]],.004,'cyan','hand.R','glow')
  b.rounded('Bound bow handle',(-.628,.20,1.04),(.075,.08,.17),'leather','hand.R',bevel=.016)
  for z in [.69,1.36]:
   b.plate('Bow engraved jade socket',[(-.047,0),(0,.087),(.047,0),(0,-.087)],(-.747,.238,z),.028,'iris','hand.R','metal',bevel=.005)
  for z in [.50,1.58]:p.pin('Bow bronze pivot',(-.685,.24,z),.032,'hand.R')
 if hero=='deng':engineer()

def engineer():
 p.remove(['Layered navy coat tail','Copper tailored hem','Scarf shoulder','Scarf fold','Trailing scarf'])
 b.panel('Double split leather work apron',[(-.22,.235,1.46),(.18,.235,1.46),(.25,.23,.79),(.06,.25,.77),(0,.255,.88),(-.06,.25,.77),(-.27,.23,.79)],'leather_light','torso',thickness=.026)
 for s in [-1,1]:
  b.line('Apron contrasting seam',[(s*.19,.255,1.44),(s*.23,.26,.83),(s*.07,.272,.81)],.0035,'stitch','torso')
  b.line('Leather apron suspenders',[(s*.16,.252,1.40),(s*.20,.2,1.58),(s*.20,-.05,1.59),(s*.17,-.2,1.35)],.024,'leather','torso')
  b.rounded('Apron brass buckle',(s*.16,.264,1.38),(.065,.02,.07),'gold','torso','metal',bevel=.009)
 b.rounded('Tool apron pocket',(0,.275,1.20),(.25,.045,.18),'leather','torso',bevel=.013)
 for x in [-.10,0,.1]:
  b.line('Apron hanging tool',[(x,.30,1.02),(x,.31,1.14)],.014,'gold','hips','metal')
 b.loft('Hardhat sculpted shell',[(0,-.03,2.058,.27,.222),(0,-.03,2.12,.265,.22),(0,-.035,2.27,.16,.15),(0,-.035,2.30,.04,.05)],'gold','head',segments=32,subdiv=2,kind='metal')
 b.rounded('Hardhat broad visor',(0,.055,2.056),(.62,.55,.035),'gold_dark','head','metal',bevel=.015)
 for x in [-.118,.118]:
  b.ring('Goggle bronze rim',(x,.20,2.19),.07,.019,'gold_light','head','metal',rotation=(math.pi/2,0,0))
  b.ellipsoid('Goggle cyan curved lens',(x,.215,2.19),(.057,.023,.058),'cyan','head','glow')
 b.line('Goggle bridge',[(-.045,.22,2.19),(.045,.22,2.19)],.015,'leather','head')
 for s in [-1,1]:
  b.loft('Backpack glowing glass cylinder',[(s*.18,-.31,1.03,.083,.085),(s*.18,-.31,1.52,.083,.085)],'cyan','torso',segments=24,kind='glow')
  for z in [1.02,1.20,1.50]:
   b.ring('Backpack brass bands',(s*.18,-.31,z),.085,.018,'gold','torso','metal')
  for x in [-.058,.058]:b.line('Reactor protective rail',[(s*.18+x,-.383,1.02),(s*.18+x,-.383,1.5)],.012,'gold_dark','torso','metal')
  b.loft('Reactor upper cap',[(s*.18,-.31,1.51,.091,.09),(s*.18,-.31,1.55,.091,.09),(s*.18,-.31,1.61,.03,.03)],'gold','torso',segments=16,kind='metal')
 b.line('Reactor hose',[(-.17,-.34,1.03),(-.30,-.30,.99),(-.34,-.04,1.1),(-.43,.02,1.18)],.027,'leather','torso')
 b.rounded('Engineering gauntlet',(.54,.11,1.065),(.28,.25,.22),'gold_dark','hand.L','metal',bevel=.04)
 for i in range(4):b.rounded('Articulated brass finger',(.44+i*.055,.246,1.045),(.041,.042,.09),'gold','hand.L','metal',bevel=.013)
 b.plate('Gauntlet jade badge',[(-.07,0),(0,.067),(.07,0),(0,-.067)],(.54,.246,1.13),.02,'iris_light','hand.L','metal')
 b.rounded('Wrench leather grip',(-.535,.15,1.23),(.07,.08,.42),'leather','hand.R',bevel=.012)
 b.plate('Wrench bronze open head',[(-.11,-.08),(-.15,.02),(-.1,.17),(-.047,.17),(-.048,.02),(.048,.02),(.047,.17),(.1,.17),(.15,.02),(.11,-.08)],(-.535,.15,1.48),.07,'gold','hand.R','metal',bevel=.008)

def finish_materials():
 for kind,mat in b.MATS.items():
  node=mat.node_tree.nodes.get('Principled BSDF');node.inputs['Roughness'].default_value={'cloth':.82,'metal':.48,'hair':.64,'eye':.36,'glow':.32}[kind]
  if kind=='metal':node.inputs['Metallic'].default_value=.32
  tex=next(n for n in mat.node_tree.nodes if n.type=='TEX_IMAGE');tex.interpolation='Linear'

def main():
 records=[];base=dict(b.COLORS)
 for hero in ['pan','xian','deng']:
  b.reset();b.MATS={};b.COLORS.update(base)
  if hero=='xian':b.COLORS.update({'hair':'242730','hair_mid':'3D3B40','hair_light':'6B6462','blue':'414A56','leather_light':'6A4D3B'})
  if hero=='deng':b.COLORS.update({'hair':'292B32','hair_mid':'45414A','hair_light':'756B68','leather_light':'605043','gold':'BE9A59','blue':'415E7A'})
  p.atlas();tailored(hero);face(hero)
  if hero=='pan':p.shield()
  finish_materials();mesh=b.join_character(hero+' refined layered hero')
  import sys;sys.path.insert(0,str(Path(__file__).parent))
  from bake_model_surface import bake
  import refined_proportions as proportions
  proportions.mesh(mesh)
  bake(mesh,b.SOURCE,hero,1024,.19)
  r=p.rig();proportions.rig(r);mesh.parent=r
  mod=mesh.modifiers.new('Articulated hero','ARMATURE');mod.object=r
  clips=b.animate_brawler(r);records.append(b.export_model('char_'+hero,mesh,r,clips))
  if not b.args.skip_render:b.render_view(hero,(3.0,8,3.1),(0,0,1.13),2.7,1000,background=(.14,.18,.20,1))
 b.reset();b.MATS={};b.COLORS.update(base);p.atlas();p.shield((.08,.126,-.011),None);finish_materials();mesh=b.join_character('Refined shield')
 bake(mesh,b.SOURCE,'shield_pan',512,.12)
 records.append(b.export_model('shield_pan',mesh))
 (b.EXPORT/'heroes-manifest.json').write_text(json.dumps(records,ensure_ascii=False,indent=2))
 print('REFINED_HEROES_COMPLETE',flush=True)
if __name__=='__main__':main()
