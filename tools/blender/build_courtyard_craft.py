#!/usr/bin/env python3
"""v0.18 courtyard craft: shingled ceramics, dressed masonry, timber and botanical foliage."""
import sys, math, json, os, random
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).parent))
import build_gate_masterwork as g
import build_refined_environment as e
import build_polished_environment as pe
b=g.b;p=g.p;surface=g.surface
e.b=b;e.p=p;pe.b=b
for attr,folder in [('SOURCE','art/source/courtyard-v018'),('EXPORT','art/export/courtyard-v018'),('MODELS','game/assets/models/courtyard-v018'),('QA','work/courtyard-v018')]:
    setattr(b,attr,b.ROOT/folder);getattr(b,attr).mkdir(parents=True,exist_ok=True)
b.COLORS.update({'ivory':'C2B69D','shirt_shadow':'9F927C','blue':'365B58','blue_light':'50736B','blue_dark':'263D3C','gold':'9E8258','gold_light':'C7AD7B','gold_dark':'66533A','iris':'476342','iris_light':'80965D','cyan':'52A99E','leather':'433629','leather_light':'756047','amber':'BB784F','stitch':'D1C4A5'})
rng=random.Random(1804)

def finish(obj,name,color,bone=None,kind='cloth',smooth=True,subdiv=0,weights=None):
    obj=g.original(obj,name,color,bone,kind,smooth,subdiv,weights)
    key='stone' if color in ['ivory','shirt_shadow'] else 'foliage' if color in ['iris','iris_light'] and kind!='metal' else 'wood' if color.startswith('leather') else 'glaze' if any(s in name.lower() for s in ['tile','roof sheathing','ceramic']) else None
    return surface.augment(obj,color,kind,b,key)
b.finish=finish

def box(name,at,size,col='ivory',bevel=.022):
    return b.rounded(name,at,size,col,kind='metal' if col.startswith('gold') else 'cloth',bevel=bevel)
def stone(name,at,size,col=None,bevel=.024):
    obj=box(name,at,size,col or ('shirt_shadow' if rng.random()<.18 else 'ivory'),bevel)
    for v in obj.data.vertices:
        v.co+=Vector((rng.uniform(-.006,.006),rng.uniform(-.005,.005),rng.uniform(-.004,.004)))
    return obj
def beam(name,points,r=.025,col='leather_light'):
    return b.line(name,points,r,col,kind='metal' if col.startswith('gold') else 'cloth')

def roof(cx,cy,z,width,depth):
    """Short overlapping semicircular tiles replace uninterrupted tube ridges."""
    cols=round(width/.255);pitch=width/cols;rows=7
    def height(x,t):return z+.86*(1-t)**2+.23*(abs(x-cx)/(width/2))**6*t**3
    for sign in [-1,1]:
        verts=[];faces=[]
        for i in range(cols+1):
            x=cx-width/2+width*i/cols
            for j in range(rows+1):
                v=j/rows;verts.append((x,cy+sign*depth*.5*v,height(x,v)-.034))
        for i in range(cols):
            for j in range(rows):
                k=i*(rows+1)+j;faces.append((k,k+1,k+rows+2,k+rows+1))
        b.mesh_object('Continuous curved roof sheathing',verts,faces,'blue_dark')
        # Batched meshes preserve each tile's curve and exposed overlapping lip.
        groups=[([],[]) for _ in range(3)]
        for col in range(cols):
            x0=cx-width/2+(col+.5)*pitch
            for row in range(rows):
                vertices,polygons=groups[(col*17+row*7)%3];base=len(vertices)
                for j in range(4):
                    v=max(0,(row-.12+j*.37)/rows)
                    for k in range(9):
                        a=-math.pi*.5+math.pi*k/8;x=x0+math.sin(a)*pitch*.49
                        raised=math.cos(a)*.061+.015*(1-j/3)
                        vertices.append((x,cy+sign*depth*.5*v,height(x,v)+raised))
                for j in range(3):
                    for k in range(8):
                        n=base+j*9+k;polygons.append((n,n+1,n+10,n+9))
                # The exposed bottom edge has actual thickness, not a line decal.
                for k in range(9):
                    v=Vector(vertices[base+27+k]);v.z-=.024;vertices.append(v)
                for k in range(8):polygons.append((base+27+k,base+28+k,base+37+k,base+36+k))
            end=(x0,cy+sign*depth*.5,height(x0,1.))
            # Solid, low-poly stamped tile end disks are cheap at combat distance.
            pts=[(math.sin(a)*.064,math.cos(a)*.064) for a in [math.tau*k/12 for k in range(12)]]
            b.plate('Stamped ceramic eave end',pts,(end[0],end[1],end[2]+.010),.035,'blue_light',bevel=.005)
        for i,(vertices,polygons) in enumerate(groups):b.mesh_object('Overlapping glazed tile field '+str(i),vertices,polygons,['blue','blue_light','blue'][i])
        beam('Carved timber eave fascia',[(cx-width*.51,cy+sign*depth*.5,z+.18),(cx-width*.28,cy+sign*depth*.5,z-.065),(cx,cy+sign*depth*.5,z-.095),(cx+width*.28,cy+sign*depth*.5,z-.065),(cx+width*.51,cy+sign*depth*.5,z+.18)],.058)
        for x in [cx-width*.40,cx,cx+width*.40]:
            beam('Eave bronze clasp',[(x-.055,cy+sign*(depth*.5+.02),height(x,1)-.10),(x,cy+sign*(depth*.5+.03),height(x,1)-.15),(x+.055,cy+sign*(depth*.5+.02),height(x,1)-.10)],.014,'gold')
    beam('Carved double ridge',[(cx-width*.55,cy,z+1.07),(cx-width*.39,cy,z+.92),(cx,cy,z+.925),(cx+width*.39,cy,z+.92),(cx+width*.55,cy,z+1.07)],.083,'blue_dark')
    for s in [-1,1]:
        beam('Ridge curl ornament',[(cx+s*width*.46,cy,z+1.01),(cx+s*width*.52,cy,z+1.21),(cx+s*width*.49,cy,z+1.35),(cx+s*width*.44,cy,z+1.25)],.030,'gold_dark')
    for i in range(5):box('Ridge segment clasp',(cx+(i-2)*width*.14,cy,z+.97),(.09,.19,.10),'gold_dark',.013)
g.roof=roof;e.roof=roof

def leaf_batch(name,leaves):
    groups=[([],[]) for _ in range(2)]
    for index,(at,direction,length,width) in enumerate(leaves):
        vs,fs=groups[index%2];base=len(vs);origin=Vector(at);axis=Vector(direction).normalized()
        normal=Vector((rng.uniform(-.35,.35),rng.uniform(-.35,.35),1)).normalized();side=axis.cross(normal).normalized()
        if side.length<.1:side=Vector((1,0,0))
        for j in range(5):
            v=j/4;center=origin+axis*length*v+normal*.035*math.sin(math.pi*v)
            w=width*math.sin(math.pi*v)**.75
            vs.extend([center-side*w,center+normal*.018*math.sin(math.pi*v),center+side*w])
        for j in range(4):
            for k in range(2):
                # glTF material is double sided: one surface is enough. A reversed
                # duplicate cancels smooth normals and competes for the same depth.
                a=base+j*3+k;fs.append((a,a+1,a+4,a+3))
    for i,(verts,faces) in enumerate(groups):
        if verts:b.mesh_object(name+str(i),verts,faces,'iris' if i==0 else 'iris_light')

def shrub(center=(0,0,0),radius=.9,height=.64,count=200):
    leaves=[];origin=Vector(center)
    for i in range(count):
        a=rng.random()*math.tau;r=radius*math.sqrt(rng.random());x=math.cos(a)*r;y=math.sin(a)*r*.72
        z=height*(.28+.72*(1-(r/radius)**2))
        at=origin+Vector((x,y,z+rng.uniform(-.08,.1)))
        length=rng.uniform(.16,.29);leaves.append((at,(math.cos(a),math.sin(a),rng.uniform(.1,.85)),length,length*.34))
    leaf_batch('Curved shrub leaves ',leaves)
    for i in range(6):
        a=i*math.tau/6;at=origin+Vector((math.cos(a)*radius*.45,math.sin(a)*radius*.25,height*.65))
        beam('Visible shrub branch',[origin+Vector((0,0,.06)),at],.011)

def foliage():
    shrub(radius=.93,height=.66,count=245)
    for i in range(9):
        a=rng.random()*math.tau;r=rng.uniform(.20,.73);x=math.cos(a)*r;y=math.sin(a)*r*.66;z=rng.uniform(.43,.67)
        beam('Small wildflower stalk',[(x,y,.12),(x,y,z)],.006,'iris')
        for k in range(5):
            a=k*math.tau/5;b.ellipsoid('Ivory flower petal',(x+math.cos(a)*.028,y+math.sin(a)*.028,z),(.028,.017,.01),'stitch',segments=8,rings=4)

def tree():
    b.tube('Sculpted branching trunk',[(0,0,0),(.12,.02,.55),(.02,.02,1.24),(-.20,.05,1.79),(-.03,.01,2.28)],[.24,.21,.17,.125,.08],'leather_light',segments=10,subdiv=1)
    for i in range(6):
        a=i*math.tau/6
        b.tube('Exposed root flare',[(0,0,.35),(math.cos(a)*.22,math.sin(a)*.19,.13),(math.cos(a)*.49,math.sin(a)*.42,.018)],[.12,.077,.012],'leather_light',segments=7,subdiv=1)
    canopy=[(-.80,.05,2.13,.70),(.69,.10,2.32,.80),(-.18,-.63,2.53,.79),(.14,.57,2.71,.76),(-.44,.21,2.97,.68)]
    for i,(x,y,z,r) in enumerate(canopy):
        b.tube('Tapered canopy bough',[(.01,.02,1.28),(-.16,.01,1.90),(x*.55,y*.55,z-.15),(x,y,z+.05)],[.14,.10,.060,.014],'leather_light',segments=8,subdiv=1)
        shrub((x,y,z-.20),r,.45,135)
    for i in range(5):
        a=i*math.tau/5
        beam('Trunk directional bark ridge',[(math.cos(a)*.17,math.sin(a)*.17,.23),(.1+math.cos(a)*.16,math.sin(a)*.16,.68),(math.cos(a)*.125,math.sin(a)*.125,1.29),(-.2+math.cos(a)*.09,math.sin(a)*.10,1.75)],.008,'leather')

def wall():
    stone('Continuous masonry footing',(0,0,.085),(4.18,.87,.17),'shirt_shadow')
    for row in range(3):
        cuts=[-1.68,-.85,0,.83,1.68] if row%2==0 else [-1.68,-1.24,-.40,.44,1.28,1.68]
        for i in range(len(cuts)-1):
            x=(cuts[i]+cuts[i+1])*.5
            stone('Dressed wall ashlar',(x,0,.32+row*.245),(cuts[i+1]-cuts[i]-.023,.62,.23),bevel=.018)
    for i in range(5):stone('Separate coping slab',(-1.44+i*.72,0,1.035),(.701,.79,.16),'ivory',.026)
    for s in [-1,1]:
        x=s*1.92
        for z,w,d,h in [(.14,.50,.78,.22),(.50,.37,.57,.56),(.83,.43,.64,.09),(1.01,.52,.76,.20),(1.16,.42,.65,.10)]:stone('Garden pier molding',(x,0,z),(w,d,h),'ivory',.026)
        for y in [-.30,.30]:
            box('Pier inset ceramic panel',(x,y,.52),(.21,.023,.33),'blue',.012)
            g.emblem(x,y+(.02 if y>0 else -.02),.52,.31,'gold_dark')
        b.loft('Carved pier crown',[(x,0,1.2,.16,.19),(x,0,1.33,.12,.15),(x,0,1.46,.018,.021)],'ivory',segments=8,subdiv=1)
    for x,y in [(-1.28,.36),(.98,-.36)]:g.ivy(x,y,.10,.75)
    for y in [-.37,.37]:
        for x in [-.62,.64]:
            beam('Fine stone fracture',[(x,y,.16),(x+.03,y,.29),(x-.06,y,.35)],.006,'shirt_shadow')

def pavilion():
    e.pavilion()
    # Stone footing seams and hardwood members read from the overhead view.
    for x in [-2.62,0,2.62]:
        for y in [-1.65,1.65]:
            stone('Column dressed stone shoe',(x,y,.61),(.50,.48,.29),'shirt_shadow')
            for z,w in [(3.05,.42),(3.22,.59)]:box('Layered timber bracket',(x,y,z),(w,.42,.10),'leather_light',.014)
    for y in [-1.67,1.67]:
        for x in [-2.5,-1.25,0,1.25,2.5]:
            g.scroll(x,y+(.20 if y>0 else -.20),3.39,.32,.115,'gold_dark')
    for x in [-2.8,-2,-1.2,-.4,.4,1.2,2,2.8]:
        # Follow the concave roof underlay rather than a straight ridge-to-eave
        # line, which cuts through the tiled surface midway down the slope.
        beam('Exposed eave rafter',[(x,2.525*t,3.48+.86*(1-abs(t))**2+.23*(abs(x)/3.5)**6*abs(t)**3) for t in [-1,-.75,-.5,-.25,0,.25,.5,.75,1]],.035)
    for x in [-1.30,1.30]:
        for i in range(3):
            for j in range(3):
                xx=x-.45+i*.45;zz=1.49+j*.43
                beam('Window inset diamond',[(xx,-1.277,zz+.17),(xx+.17,-1.277,zz),(xx,-1.277,zz-.17),(xx-.17,-1.277,zz),(xx,-1.277,zz+.17)],.013,'leather_light')
    for x in [-2.2,2.15]:
        b.loft('Storage ceramic jar',[(x,-.87,.45,.14,.14),(x,-.87,.60,.27,.25),(x,-.87,.97,.29,.26),(x,-.87,1.13,.16,.16),(x,-.87,1.19,.18,.18)],'blue',segments=18,subdiv=1)
        b.ring('Jar rolled ceramic lip',(x,-.87,1.19),.17,.024,'gold_dark')
    for s in [-1,1]:
        g.ivy(s*2.66,1.83,.46,1.05)
        shrub((s*2.85,1.65,.38),.38,.34,36)

def crate(at,scale=1):
    x,y,z=at
    for i in range(5):box('Crate separate wood slat',(x-.29*scale+i*.145*scale,y,z+.34*scale),(.137*scale,.66*scale,.68*scale),'leather_light',.009)
    for dx in [-.255,.255]:box('Crate iron binding',(x+dx*scale,y,z+.34*scale),(.04*scale,.682*scale,.71*scale),'gold_dark',.006)
    for yy in [-.341,.341]:
        for dx in [-.254,.254]:
            for zz in [.10,.59]:b.ellipsoid('Crate binding rivet',(x+dx*scale,y+yy*scale,z+zz*scale),(.012,.010,.012),'gold',kind='metal',segments=8,rings=4)

def workshop():
    for x in [-2.15,2.15]:
        for y in [-1.2,1.2]:
            box('Workshop timber mast',(x,y,1.5),(.12,.12,3),'leather_light',.018)
            stone('Mast stone socket',(x,y,.14),(.32,.32,.28),'shirt_shadow')
            b.ellipsoid('Tent post bronze finial',(x,y,3.15),(.09,.09,.14),'gold',kind='metal',segments=12,rings=8)
    nx=36;ny=20;verts=[];faces=[]
    def canopy(u,v):
        x=(u-.5)*4.80;y=-1.48+v*3.06
        z=3.21-.26*v-.15*abs(u-.5)*2-.16*math.sin(math.pi*u)*math.sin(math.pi*v)
        z+=.025*math.sin(u*math.pi*12)*math.sin(v*math.pi)
        return Vector((x,y,z))
    for j in range(ny+1):
        for i in range(nx+1):verts.append(canopy(i/nx,j/ny))
    for j in range(ny):
        for i in range(nx):
            k=j*(nx+1)+i;faces.append((k,k+1,k+nx+2,k+nx+1))
    obj=b.mesh_object('Sewn canvas canopy with weighted sag',verts,faces,'amber')
    bpy.context.view_layer.objects.active=obj;mod=obj.modifiers.new('Canvas thickness','SOLIDIFY');mod.thickness=.026;bpy.ops.object.modifier_apply(modifier=mod.name)
    for i in range(7):beam('Canvas sewn panel seam',[canopy(i/6,j/12)+Vector((0,0,.016)) for j in range(13)],.006,'stitch')
    for v in [0,1]:
        points=[canopy(i/36,v) for i in range(37)];beam('Rolled awning edge',points,.025,'amber')
        vs=[];fs=[]
        for i,pt in enumerate(points):
            vs.extend([pt,pt+Vector((0,.017,.01)),pt+Vector((0,.035,-.15-.055*(1-math.cos(i*math.pi/3))))])
        for i in range(36):
            for j in range(2):k=i*3+j;fs.append((k,k+1,k+4,k+3))
        b.mesh_object('Scalloped cloth valance',vs,fs,'amber')
    for x in [-2.15,2.15]:
        beam('Awning braided tie cord',[(x,-1.20,3.04),(x,0,3.10),(x,1.20,2.83)],.014,'stitch')
    for i in range(6):box('Counter seasoned wood plank',(0,.21+i*.14,.95),(3.57,.133,.12),'leather_light',.010)
    for x in [-1.55,1.55]:
        for y in [.22,.84]:box('Counter timber trestle',(x,y,.48),(.14,.14,.91),'leather',.017)
    box('Counter lower shelf',(0,.53,.29),(3.38,.62,.11),'leather_light',.011)
    for at,s in [((-1.3,-.68,.0),1.),((1.4,-.66,0),.9),((-1.3,-.68,.69),.72),((-2.12,.49,0),.85)]:crate(at,s)
    for x in [-.82,.80]:
        b.loft('Workshop alchemical glass',[(x,.58,1.04,.165,.165),(x,.58,1.6,.165,.165)],'cyan',kind='metal',segments=20,subdiv=1)
        for z in [1.05,1.30,1.58]:b.ring('Reactor engraved bronze collar',(x,.58,z),.182,.032,'gold_dark',kind='metal')
        b.loft('Reactor ridged cap',[(x,.58,1.61,.21,.21),(x,.58,1.70,.14,.14),(x,.58,1.80,.045,.045)],'gold',kind='metal',segments=12,subdiv=1)
        for s in [-1,1]:beam('Reactor vertical brace',[(x+s*.125,.44,1.08),(x+s*.125,.44,1.63)],.012,'gold')
    beam('Connecting workshop copper hose',[(-.82,.42,1.19),(-.4,.19,1.09),(.10,.17,1.07),(.8,.43,1.35)],.028,'gold_dark')
    for x in [-.26,.08,.35]:box('Workshop tool handle',(x,.23,1.07),(.035,.32,.035),'leather',.012)
    e.banner(2.17,1.30,2.40);g.lantern(-2.17,1.23,1.47)

def cover():
    pe.cover()
    for x in [-.53,.52]:
        for y in [-.54,.54]:g.scroll(x,y,.55,.19,.14,'gold_dark')
    for x,y in [(-.76,.53),(.67,-.53)]:g.ivy(x,y,.04,.40)

def bush():
    for z,w,d,h in [(.09,1.74,.96,.18),(.28,1.60,.84,.27),(.44,1.72,.94,.08)]:stone('Garden trough dressed stone',(0,0,z),(w,d,h),'ivory')
    box('Recessed damp planter soil',(0,0,.475),(1.43,.64,.03),'leather',.012)
    shrub((0,0,.48),.69,.41,130)
    for x in [-.55,0,.55]:
        for y in [-.435,.435]:g.emblem(x,y,.27,.24,'gold_dark')

def planter():
    bush()
    for obj in b.PARTS:
        for v in obj.data.vertices:v.co.x*=1.68
        obj.location.x*=1.68

def lamp():
    stone('Lantern dressed foot',(0,0,.09),(.42,.42,.18),'shirt_shadow')
    stone('Lantern shaped plinth',(0,0,.27),(.32,.32,.19),'ivory')
    b.loft('Octagonal lantern stem',[(0,0,.34,.083,.083),(0,0,1.06,.065,.065)],'gold_dark',segments=8,subdiv=0,kind='metal')
    for z in [.36,.99]:b.ring('Lamp stem milled collar',(0,0,z),.083,.013,'gold',kind='metal')
    start=len(b.PARTS);g.lantern(0,0,0)
    for obj in b.PARTS[start:]:
        obj.location*=.74
        for v in obj.data.vertices:v.co*=.74
        obj.location.z+=1.04

def beacon():
    pe.beacon()
    for s in [-1,1]:
        beam('Beacon fork bracket',[(s*.16,0,.83),(s*.26,0,1.04),(s*.21,0,1.27)],.024,'gold_dark')
    for y in [-.20,.20]:g.emblem(0,y,.57,.40,'gold')

def balustrade():
    wall()
    for obj in b.PARTS:
        for v in obj.data.vertices:v.co.x*=.72
        obj.location.x*=.72

def refine_materials():
    for family,mat in surface.MATERIALS.items():
        ns=mat.node_tree.nodes;links=mat.node_tree.links;bsdf=ns.get('Principled BSDF')
        bsdf.inputs['Roughness'].default_value={'stone':.88,'wood':.81,'bronze':.50,'glaze':.55,'foliage':.86,'cloth':.89,'jade':.36,'lantern':.68}.get(family,.78)
        bsdf.inputs['Specular IOR Level'].default_value=.23
        if family=='stone':
            base=bsdf.inputs['Base Color'].links[0].from_socket
            geo=ns.new('ShaderNodeNewGeometry');noise=ns.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=8;noise.inputs['Detail'].default_value=4;links.new(geo.outputs['Position'],noise.inputs['Vector'])
            ramp=ns.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].position=.18;ramp.color_ramp.elements[0].color=(.59,.58,.55,1);ramp.color_ramp.elements[1].position=.82;ramp.color_ramp.elements[1].color=(1.05,1.02,.95,1);links.new(noise.outputs['Fac'],ramp.inputs[0])
            mix=ns.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=.55;links.new(base,mix.inputs[1]);links.new(ramp.outputs[0],mix.inputs[2]);links.new(mix.outputs[0],bsdf.inputs['Base Color'])
            bump=ns.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.24;bump.inputs['Distance'].default_value=.006;links.new(noise.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs[0],bsdf.inputs['Normal'])
        if family=='wood':
            coord=ns.new('ShaderNodeTexCoord');mapping=ns.new('ShaderNodeVectorMath');mapping.operation='MULTIPLY';mapping.inputs[1].default_value=(23,23,2.4);links.new(coord.outputs['Generated'],mapping.inputs[0]);noise=ns.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=3.4;noise.inputs['Detail'].default_value=3;links.new(mapping.outputs[0],noise.inputs['Vector'])
            base=bsdf.inputs['Base Color'].links[0].from_socket;mix=ns.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=.28;links.new(base,mix.inputs[1]);links.new(noise.outputs['Fac'],mix.inputs[2]);links.new(mix.outputs[0],bsdf.inputs['Base Color'])
            bump=ns.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.15;bump.inputs['Distance'].default_value=.004;links.new(noise.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs[0],bsdf.inputs['Normal'])

def main():
    jobs={'env_gate':g.gate,'env_pavilion':pavilion,'env_wall':wall,'env_workshop':workshop,'env_tree':tree,'env_foliage':foliage,'env_cover_block':cover,'env_bush':bush,'env_lamp':lamp,'env_totem':beacon,'env_planter':planter,'env_balustrade':balustrade}
    if os.environ.get('COURTYARD_ASSET'):jobs={k:jobs[k] for k in os.environ['COURTYARD_ASSET'].split(',')}
    records=[]
    for asset,fn in jobs.items():
        b.reset();b.MATS={};surface.MATERIALS.clear();rng.seed(1804);g.rng.seed(142);p.atlas();fn();refine_materials()
        mesh=b.join_character(asset+' crafted courtyard');size=2048 if asset in ['env_gate','env_pavilion','env_workshop'] else 1024
        surface.bake(mesh,b.SOURCE,asset,size,.36 if asset not in ['env_tree','env_foliage','env_bush'] else .12)
        record=b.export_model(asset,mesh);record['revision']='courtyard-v018';record['atlas_size']=size
        record['texture_strategy']='unique UV; procedural color/contact AO and tangent-space normal baked in Blender'
        record['origin']='ground base; Blender +Z up'
        records.append(record)
        (b.EXPORT/(asset+'-manifest.json')).write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n')
    records=[json.loads(path.read_text()) for path in sorted(b.EXPORT.glob('env_*-manifest.json'))]
    (b.EXPORT/'environment-manifest.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
    print('COURTYARD_CRAFT_READY',flush=True)
if __name__=='__main__':main()
