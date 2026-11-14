#!/usr/bin/env python3
"""New dressed-stone gate vignette, with carved pilasters and botanical ivy."""
import sys,math,json,random
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).parent))
import build_polished_pan as p
import masterwork_surface as surface
b=p.b
for attr,folder in [('SOURCE','art/source/masterwork'),('EXPORT','art/export/masterwork'),('MODELS','game/assets/models/masterwork'),('QA','work/masterwork-v014')]:
    setattr(b,attr,b.ROOT/folder);getattr(b,attr).mkdir(parents=True,exist_ok=True)
b.COLORS.update({'ivory':'C8BEA6','shirt_shadow':'A4987F','blue':'305B5C','blue_light':'5F8380','blue_dark':'243C3D','gold':'AA8755','gold_light':'DAC293','gold_dark':'60523D','iris':'4C7968','iris_light':'96B77B','cyan':'61C6B7','leather':'3C332B','leather_light':'655342','amber':'EBB86B','stitch':'E2CF9C'})
original=b.finish;rng=random.Random(142)
def finish(obj,name,color,bone=None,kind='cloth',smooth=True,subdiv=0,weights=None):
    obj=original(obj,name,color,bone,kind,smooth,subdiv,weights)
    key='stone' if color in ['ivory','shirt_shadow'] else 'foliage' if color in ['iris','iris_light'] and kind!='metal' else 'wood' if color.startswith('leather') else None
    return surface.augment(obj,color,kind,b,key)
b.finish=finish

def stone(name,loc,size,color='ivory',bevel=.035):
    obj=b.rounded(name,loc,size,color,bevel=bevel)
    # Irregular dressed corners retain large readable planes.
    for v in obj.data.vertices:
        v.co.x+=rng.uniform(-.006,.006);v.co.y+=rng.uniform(-.005,.005);v.co.z+=rng.uniform(-.005,.005)
    return obj

def metal(name,loc,size,color='gold',bevel=.02):return b.rounded(name,loc,size,color,kind='metal',bevel=bevel)

def emblem(x,y,z,scale=1,color='gold'):
    contour=[(-.026,.32),(0,.48),(.045,.30),(.029,-.09),(.11,-.20),(0,-.29),(-.10,-.19),(-.028,-.09)]
    b.plate('New carved guardian emblem',[(a*scale,c*scale) for a,c in contour],(x,y,z),.022*scale,color,kind='metal',bevel=.005)
    for s in [-1,1]:
        b.plate('Carved emblem branch',[(s*a*scale,c*scale) for a,c in [(.04,0),(.19,.16),(.17,.33),(.11,.27),(.12,.15),(.04,.07)]],(x,y,z),.022*scale,color,kind='metal',bevel=.004)

def scroll(x,y,z,w=.32,h=.28,color='gold'):
    for s in [-1,1]:
        b.line('Chased cloud scroll',[(x,y,z-h*.35),(x+s*w*.5,y,z+h*.10),(x+s*w,y,z+h*.45),(x+s*w*.86,y,z+h),(x+s*w*.42,y,z+h*.85),(x+s*w*.50,y,z+h*.48)],.015,color,kind='metal')

def leaf(loc,direction,size,color):
    origin=Vector(loc);axis=Vector(direction).normalized();cross=axis.cross(Vector((0,1,.3))).normalized()
    if cross.length<.1:cross=Vector((1,0,0))
    n=10;verts=[];faces=[]
    for i in range(n+1):
        t=i/n;width=size*.38*math.sin(math.pi*t)**.7*(1+.12*math.sin(t*6*math.pi))
        center=origin+axis*(t*size)+Vector((0,-.025*math.sin(math.pi*t),.04*math.sin(math.pi*t)))
        verts.extend([center-cross*width,center+Vector((0,-.010,0)),center+cross*width])
    for i in range(n):
        for j in range(2):k=i*3+j;faces.append((k,k+1,k+4,k+3))
    obj=b.mesh_object('Pointed ivy leaf with raised midrib',verts,faces,color,smooth=True)
    bpy.context.view_layer.objects.active=obj;mod=obj.modifiers.new('Leaf back face','SOLIDIFY');mod.thickness=.004;bpy.ops.object.modifier_apply(modifier=mod.name)

def ivy(x,y,z,height):
    pts=[(x+math.sin(i*1.22)*.14,y+math.sin(i*.9)*.025,z+i*height/12) for i in range(13)]
    b.line('Climbing ivy woody vine',pts,.012,'leather_light')
    for i,pt in enumerate(pts[1:]):
        for s in [-1,1]:
            size=rng.uniform(.17,.29)
            leaf(pt,(s*.7,-.1,.2 if i%3 else -.25),size,'iris_light' if rng.random()<.24 else 'iris')
            leaf((pt[0]+s*.12,pt[1]-.04,pt[2]-.06),(s*.6,-.18,-.36),size*.85,'iris')

def pillar(x):
    for z,size in [(.11,(1.26,1.2,.22)),(.29,(1.13,1.10,.14)),(.45,(.95,.94,.18))]:stone('Dressed pilaster footing',(x,0,z),size)
    for i in range(7):stone('Individual column ashlar',(x,0,.82+i*.48),(.77,.79,.463),'ivory' if i%3 else 'shirt_shadow',.024)
    stone('Pilaster recessed ornament panel',(x,.406,2.22),(.47,.052,2.69),'shirt_shadow',.012)
    for side in [-1,1]:
        stone('Panel raised stone molding',(x+side*.27,.441,2.21),(.059,.089,2.83),bevel=.012)
        b.line('Bronze inlaid column rule',[(x+side*.187,.444,.94),(x+side*.187,.444,3.44)],.008,'gold',kind='metal')
    emblem(x,.453,2.02,.73,'gold_light');scroll(x,.451,1.16,.15,.15);scroll(x,.451,2.87,.16,.19)
    for z,w,h in [(4.03,.94,.14),(4.22,1.14,.18),(4.40,1.27,.13)]:stone('Layered carved capital',(x,0,z),(w,1.0,h))
    for s in [-1,1]:
        b.line('Carved capital cloud bracket',[(x+s*.28,.58,3.83),(x+s*.47,.58,4.02),(x+s*.53,.58,4.22),(x+s*.30,.58,4.22),(x+s*.29,.58,4.10)],.044,'ivory')
    for z in [.61,3.85]:metal('Column bronze joint collar',(x,0,z),(.83,.84,.068))
    ivy(x-.34,.475,.19,1.80);ivy(x+.29,.465,.07,1.18)

def lantern(x,y,z):
    for zz,r in [(z,.24),(z+.055,.19),(z+.63,.26),(z+.72,.20)]:
        b.loft('Octagonal lantern tier',[(x,y,zz,r,r),(x,y,zz+.065,r*.91,r*.91)],'gold_dark',segments=8,subdiv=0,kind='metal')
    b.loft('Warm lantern glass',[(x,y,z+.13,.135,.135),(x,y,z+.60,.135,.135)],'amber',segments=8,subdiv=0,kind='glow')
    for i in range(8):
        a=i*math.tau/8;xx=x+math.sin(a)*.173;yy=y+math.cos(a)*.173
        b.line('Lantern cast bronze upright',[(xx,yy,z+.08),(xx,yy,z+.67)],.018,'gold',kind='metal')
        b.line('Lantern diamond lattice',[(xx,yy,z+.2),(x+math.sin(a+.35)*.176,y+math.cos(a+.35)*.176,z+.36),(xx,yy,z+.53)],.007,'gold',kind='metal')
    b.loft('Pointed lantern roof',[(x,y,z+.78,.20,.20),(x,y,z+.87,.095,.095),(x,y,z+.98,.02,.02)],'gold',segments=8,subdiv=0,kind='metal')

def banner(x):
    verts=[];faces=[];nx=10;ny=24
    for j in range(ny+1):
        t=j/ny
        for i in range(nx+1):
            u=i/nx;y=.26+math.sin(u*math.tau*1.3+t*4)*.035*t
            verts.append((x+(u-.5)*.59,y,3.68-t*1.85+(abs(u-.5)*.26 if t>.95 else 0)))
    for j in range(ny):
        for i in range(nx):k=j*(nx+1)+i;faces.append((k,k+1,k+nx+2,k+nx+1))
    obj=b.mesh_object('Hanging woven banner',verts,faces,'blue')
    bpy.context.view_layer.objects.active=obj;mod=obj.modifiers.new('Banner thickness','SOLIDIFY');mod.thickness=.018;bpy.ops.object.modifier_apply(modifier=mod.name)
    for s in [-1,1]:b.line('Gold sewn banner border',[(x+s*.255,.28,3.59),(x+s*.255,.31,2.08),(x,.31,1.9)],.010,'gold',kind='metal')
    emblem(x,.32,2.83,.85)
    metal('Banner bronze crossbar',(x,.26,3.72),(.77,.07,.06))

def gate():
    pillar(-3.5);pillar(3.5)
    for s in [-1,1]:
        # Stone side wings introduce layered depth around the central mechanism.
        for row in range(6):
            for j in range(2):stone('Gate wing stone block',(s*(4.20+j*.55),-.27,.32+row*.46),(.53,.66,.44),'shirt_shadow' if (row+j)%4==0 else 'ivory',.025)
        stone('Wing overhanging coping',(s*4.49,-.27,3.08),(1.22,.91,.18))
        for z in [.15,.34,.51]:stone('Lantern plinth',(s*4.65,.56,z),(.69,.69,.17))
        lantern(s*4.65,.56,.61);ivy(s*4.99,.13,.14,2.18)
        banner(s*2.63)
        for i in range(9):
            x=s*(3.68+rng.random()*1.30);y=.59+rng.random()*.5
            b.ellipsoid('Ground stone fragment',(x,y,.07),(rng.uniform(.06,.15),.09,.075),'shirt_shadow',segments=8,rings=5)
        for i in range(28):
            x=s*(3.62+rng.random()*1.38);y=.52+rng.random()*.6
            leaf((x,y,.06),(rng.uniform(-.8,.8),rng.uniform(-.8,.8),.8),rng.uniform(.21,.38),'iris_light' if i%4==0 else 'iris')
    for row in range(4):
        # Non-overlapping dressed stones with recessed joints; no floating decals.
        depth=.40;z=.08+row*.10;y=1.67-row*.40
        for j in range(7):stone('Individually dressed stair stone',(-2.55+j*.85,y,z/2),(.835,depth-.01,z),'ivory' if j%4 else 'shirt_shadow',.015)
    stone('Portal upper lintel',(0,-.12,4.65),(8.03,1.02,.30))
    metal('Lintel continuous bronze fascia',(0,.422,4.65),(7.72,.05,.22),'gold_dark',.01)
    for x in [-3,-2,-1,0,1,2,3]:scroll(x,.46,4.61,.33,.13)
    for rad,thickness,y,c in [(2.31,.125,0,'gold_dark'),(2.14,.068,.05,'gold'),(1.99,.044,.065,'gold_light'),(1.84,.031,.08,'cyan')]:b.ring('Portal cast concentric bearing',(0,y,2.38),rad,thickness,c,kind='metal',rotation=(math.pi/2,0,0))
    # Real flat-cut mineral disk, not an ellipsoid with pole pinching.
    contour=[(math.sin(i*math.tau/96)*1.84,math.cos(i*math.tau/96)*1.84) for i in range(96)]
    b.plate('Portal inset cut jade aperture',contour,(0,-.063,2.38),.10,'cyan',kind='metal',bevel=.023)
    for i in range(20):
        a=i*math.tau/20;x=math.sin(a)*2.245;z=2.38+math.cos(a)*2.245
        o=metal('Radial articulated gear segment',(x,.07,z),(.215,.24,.24),'gold',.023);o.rotation_euler.y=a
        b.ellipsoid('Gear recessed rivet',(x,.208,z),(.022,.011,.022),'gold_light',kind='metal',segments=12,rings=8)
    emblem(0,.06,2.32,2.65,'gold_light')
    for s in [-1,1]:
        b.line('Portal carved flowing channels',[(s*.53,.009,.94),(s*1.20,.009,1.63),(s*.89,.009,2.28),(s*1.29,.009,2.94),(s*.71,.009,3.95)],.019,'iris_light',kind='metal')
    roof(0,-.07,4.99,9.38,3.08)

# Curved tile profile is a reusable architectural construction tool.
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


def main():
    b.reset();b.MATS={};surface.MATERIALS.clear();p.atlas();gate()
    mesh=b.join_character('New carved courtyard gate vignette')
    surface.bake(mesh,b.SOURCE,'env_gate',2048,.55)
    record=b.export_model('env_gate',mesh)
    (b.EXPORT/'gate-manifest.json').write_text(json.dumps([record],ensure_ascii=False,indent=2)+'\n')
    if not b.args.skip_render:b.render_view('gate_masterwork',(9,17,10.5),(0,0,2.4),12.5,1200,background=(.27,.28,.26,1))
if __name__=='__main__':main()
