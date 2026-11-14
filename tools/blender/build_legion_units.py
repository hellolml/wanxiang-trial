#!/usr/bin/env python3
"""Authored RTS unit meshes. Blender sources + atlas/AO + rigged GLB, no runtime primitives.
Run with Blender --background --python this_file.py [-- --only tank,guard].
The v0.17 hero masters remain untouched; RTS derivatives retain their UV and skeleton.
"""
import bpy, bmesh, math, json, sys, shutil, struct
from pathlib import Path
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/'art/source/legion-v025'; EXPORT=ROOT/'art/export/legion-v025'; GAME=ROOT/'game/assets/models/legion-v025'
for directory in (SOURCE,EXPORT,GAME):directory.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(Path(__file__).parent))
from bake_model_surface import bake
PARTS=[];MATS={};BONE=None;GROUP='Body'
PALETTE={'navy':('283D51',.42,.4),'steel':('7A9095',.68,.34),'brass':('BE9863',.72,.32),'edge':('ECD0A0',.62,.33),'rubber':('182633',.12,.87),'ivory':('D6DACD',.18,.6),'leather':('5C4536',.05,.83),'jade':('62DCC9',.35,.3),'glass':('2D838E',.45,.2),'team':('D8DDD4',.35,.48)}

def linear(hexcode):
    return tuple(((int(hexcode[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4))
def mat(key):
    if key in MATS:return MATS[key]
    color,metal,rough=PALETTE[key]
    m=bpy.data.materials.new(('Team_' if key=='team' else 'Legion_')+key);m.use_nodes=True
    bs=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');bs.name='Principled BSDF'
    next(n for n in m.node_tree.nodes if n.type=='OUTPUT_MATERIAL').name='Material Output'
    rgb=m.node_tree.nodes.new('ShaderNodeRGB');rgb.outputs[0].default_value=(*linear(color),1)
    m.node_tree.links.new(rgb.outputs[0],bs.inputs['Base Color']);bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
    if key=='jade':bs.inputs['Emission Color'].default_value=(*linear(color),1);bs.inputs['Emission Strength'].default_value=.2
    MATS[key]=m;return m
def attach(obj,name,key):
    obj.name=name;obj.data.materials.append(mat(key));obj['assembly']=GROUP
    if BONE:
        g=obj.vertex_groups.new(name=BONE);g.add(list(range(len(obj.data.vertices))),1,'REPLACE')
    if not obj.data.uv_layers:obj.data.uv_layers.new(name='Palette')
    else:obj.data.uv_layers[0].name='Palette'
    PARTS.append(obj);return obj
def finish_bevel(obj,width=.025):
    bpy.context.view_layer.objects.active=obj
    if width>0:
        bevel=obj.modifiers.new('Rounded machined edges','BEVEL');bevel.width=width;bevel.segments=2
        bpy.ops.object.modifier_apply(modifier=bevel.name)
        for p in obj.data.polygons:p.use_smooth=True
        weighted=obj.modifiers.new('Weighted panel normals','WEIGHTED_NORMAL');weighted.keep_sharp=True
        bpy.ops.object.modifier_apply(modifier=weighted.name)
    return obj
def box(name,pos,size,key='navy',bevel=.025,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=pos,rotation=rot)
    o=bpy.context.object;o.dimensions=size;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    finish_bevel(o,min(bevel,min(size)*.4));return attach(o,name,key)
def cyl(name,pos,radius,depth,key='brass',vertices=16,axis=(0,0,1),r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=radius,radius2=radius if r2 is None else r2,depth=depth,location=pos)
    o=bpy.context.object;o.rotation_euler=Vector(axis).to_track_quat('Z','Y').to_euler()
    finish_bevel(o,min(.012,depth*.15,radius*.1));return attach(o,name,key)
def sphere(name,pos,scale,key='jade'):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=8,radius=1,location=pos)
    o=bpy.context.object;o.scale=scale;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for p in o.data.polygons:p.use_smooth=True
    return attach(o,name,key)
def beam(name,a,b,r,key='brass',vertices=12):
    a,b=Vector(a),Vector(b);return cyl(name,(a+b)*.5,r,(a-b).length,key,vertices,b-a)
def curve(name,points,r,key='brass',bone=None):
    data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.bevel_depth=r;data.bevel_resolution=2;data.resolution_u=8
    spl=data.splines.new('BEZIER');spl.bezier_points.add(len(points)-1)
    for p,co in zip(spl.bezier_points,points):p.co=co;p.handle_left_type='AUTO';p.handle_right_type='AUTO'
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);bpy.context.view_layer.objects.active=o;o.select_set(True)
    bpy.ops.object.convert(target='MESH');o=bpy.context.object
    return attach(o,name,key)
def torus(name,pos,major,minor,key='brass',axis=(0,0,1)):
    bpy.ops.mesh.primitive_torus_add(major_segments=24,minor_segments=6,location=pos,major_radius=major,minor_radius=minor)
    o=bpy.context.object;o.rotation_euler=Vector(axis).to_track_quat('Z','Y').to_euler()
    for p in o.data.polygons:p.use_smooth=True
    return attach(o,name,key)
def mesh(name,verts,faces,key='navy',bevel=.018):
    data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
    bm=bmesh.new();bm.from_mesh(data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(data);bm.free()
    finish_bevel(o,bevel);return attach(o,name,key)
def plate(name,points,depth,key='navy'):
    # Polygon in XZ, outward toward +Y.
    verts=[(x,y+offset,z) for offset in (-depth*.5,depth*.5) for x,y,z in points];n=len(points)
    faces=[tuple(reversed(range(n))),tuple(range(n,n*2))]
    for i in range(n):j=(i+1)%n;faces.append((i,j,j+n,i+n))
    return mesh(name,verts,faces,key,min(depth*.2,.014))
def join(objects,name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();o=bpy.context.object;o.name=name
    bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR');return o

def hull(length=2.7,width=1.45):
    box('Cast lower chassis',(0,0,.49),(width,.92*length,.35),'rubber',.09)
    # Eight sloped corners form a broad, rounded armoured glacis.
    verts=[]
    for z,w,l in [(.58,width/2,length/2),(.96,width*.46,length*.44)]:
        verts += [(-w+.18,-l,z),(w-.18,-l,z),(w,-l+.18,z),(w,l-.25,z),(w-.2,l,z),(-w+.2,l,z),(-w,l-.25,z),(-w,-l+.18,z)]
    faces=[tuple(reversed(range(8))),tuple(range(8,16))]+[(i,(i+1)%8,(i+1)%8+8,i+8) for i in range(8)]
    mesh('Sloped armoured hull',verts,faces,'navy',.055)
    for s in [-1,1]:
        x=s*(width/2+.20);run=length*.35
        # Continuous track belt with separate shoe pads and inset rubber rollers.
        profile=[(-run,.14),(run,.14),(run+.34,.33),(run+.34,.56),(run,.77),(-run,.77),(-run-.34,.56),(-run-.34,.33)]
        vv=[(x+offset,y,z) for offset in (-.22,.22) for y,z in profile]
        ff=[tuple(reversed(range(8))),tuple(range(8,16))]+[(i,(i+1)%8,(i+1)%8+8,i+8) for i in range(8)]
        mesh('Continuous track carcass',vv,ff,'rubber',.065)
        for i in range(6):
            y=-run+2*run*i/5
            cyl('Inset road wheel',(x+s*.24,y,.44),.235,.06,'steel',16,(1,0,0))
            cyl('Recessed hub',(x+s*.278,y,.44),.122,.038,'navy',12,(1,0,0))
            cyl('Brass axle nut',(x+s*.305,y,.44),.063,.02,'brass',6,(1,0,0))
            for a in [0,math.pi*.5,math.pi,math.pi*1.5]:
                cyl('Hub fastener',(x+s*.278,y+math.sin(a)*.168,.44+math.cos(a)*.168),.018,.025,'edge',6,(1,0,0))
        for z in [.17,.75]:
            for i in range(13):
                y=-run+2*run*i/12;box('Interlocking tread shoe',(x,y,z),(.49,.11,.058),'steel',.013)
        for end in [-1,1]:
            for angle in [-.9,-.45,0,.45,.9]:
                y=end*(run+.27*math.cos(angle));z=.45+.29*math.sin(angle)
                box('Curved end tread shoe',(x,y,z),(.49,.11,.068),'steel',.01,rot=(angle+math.pi*.5,0,0))
        box('Floating armoured track skirt',(x,0,.89),(.49,length*.90,.15),'navy',.04)
        box('Team skirt stripe',(x+s*.25,.18,.84),(.025,length*.43,.12),'team',.01)
        for y in [-length*.34,0,length*.34]:
            box('Suspension skirt bracket',(x,y,.85),(.53,.12,.23),'brass',.02)
        for y in [-length*.36,length*.36]:
            cyl('Headlamp bezel',(s*.51,y,1.01),.095,.075,'brass',16,(0,1,0))
            cyl('Headlamp glass',(s*.51,y+.05,1.01),.066,.02,'jade',16,(0,1,0))
    for y in [-length*.33,length*.35]:box('Armour edge seam',(0,y,.99),(width*.64,.04,.04),'steel',.006)
    for x in [-.31,-.2,-.09,.02,.13,.24]:box('Engine louver',(x,-length*.34,1.02),(.055,.36,.035),'rubber',.006)
    for s in [-1,1]:
        curve('Rear tow cable',[(s*.52,-length*.38,.78),(s*.52,-length*.53,.64),(s*.23,-length*.54,.61)],.035,'steel')
        torus('Tow shackle',(s*.24,-length*.54,.61),.082,.02,'brass',(0,1,0))

def cannon(pos,length,radius=.12):
    x,y,z=pos
    cyl('Recoil barrel sleeve',(x,y,z),radius*1.55,length*.55,'navy',16,(0,1,0))
    cyl('Long rifled barrel',(x,y+length*.33,z),radius,length*.8,'steel',16,(0,1,0))
    for offset in [-.12,.16,.43]:torus('Reinforced cannon collar',(x,y+length*offset,z),radius*1.48,.033,'brass',(0,1,0))
    end=y+length*.75
    cyl('Muzzle shroud',(x,end,z),radius*1.65,.28,'navy',8,(0,1,0))
    cyl('Recessed black bore',(x,end+.146,z),radius*1.10,.025,'rubber',16,(0,1,0))
    torus('Machined muzzle lip',(x,end+.163,z),radius*1.3,.022,'brass',(0,1,0))
    for s in [-1,1]:box('Muzzle vent',(x+s*radius*1.61,end-.015,z),(.014,.17,.055),'rubber',.004)

def machinery(kind):
    global GROUP
    bpy.ops.wm.read_factory_settings(use_empty=True);PARTS.clear();MATS.clear()
    length=3.05 if kind=='siege' else 2.7 if kind=='miner' else 2.85
    GROUP='Body';hull(length,1.38 if kind=='miner' else 1.55)
    if kind=='miner':
        # Front cabin with wraparound faceted windows, roof hatch, steps and exhaust.
        box('Rounded operator cab',(0,.61,1.27),(1.15,1.05,.8),'ivory',.10)
        box('Front panoramic windshield',(0,1.15,1.42),(.88,.045,.39),'glass',.025,rot=(.15,0,0))
        box('Windshield centre divider',(0,1.18,1.42),(.035,.045,.39),'brass',.006)
        for s in [-1,1]:
            box('Cab side glass',(s*.58,.61,1.43),(.035,.67,.35),'glass',.025)
            box('Door handle',(s*.608,.46,1.14),(.024,.17,.035),'brass',.006)
            box('Cab access step',(s*.74,.64,.94),(.25,.57,.065),'steel',.014)
            beam('Grab rail',(s*.67,.38,1.23),(s*.67,.76,1.23),.025,'brass')
            cyl('Rear exhaust stack',(s*.54,-.95,1.23),.085,.61,'rubber')
            torus('Exhaust collar',(s*.54,-.95,1.44),.095,.017,'brass')
        box('Cab team forehead',(0,1.055,1.71),(.75,.06,.10),'team',.012)
        cyl('Access hatch',(0,.52,1.72),.29,.055,'navy',16)
        torus('Roof beacon guard',(.38,.68,1.80),.072,.016,'brass')
        sphere('Amber roof beacon',(.38,.68,1.82),(.06,.06,.09),'jade')
        box('Deep ore bed',(0,-.58,1.12),(1.21,1.13,.40),'rubber',.04)
        for s in [-1,1]:
            box('Cargo retaining wall',(s*.63,-.58,1.30),(.085,1.24,.46),'navy',.025)
            for y in [-1.03,-.62,-.21]:box('Bed reinforcing rib',(s*.69,y,1.3),(.08,.095,.49),'brass',.018)
        box('Cargo tailgate',(0,-1.19,1.29),(1.25,.07,.45),'team',.018)
        GROUP='Cargo'
        for i in range(9):
            x=(i%3-1)*.31;y=-.9+(i//3)*.31
            cyl('Cut crystal ore',(x,y,1.50+(i%2)*.08),.14,.52+(i%3)*.07,'jade',5,(.12*(i%3-1),.1,1),0)
        GROUP='Body'
        for s in [-1,1]:
            beam('Drill support piston',(s*.34,.99,.75),(s*.34,1.66,.61),.075,'steel')
            cyl('Drill motor joint',(s*.34,1.57,.65),.13,.22,'brass',12,(1,0,0))
        GROUP='Drill';cyl('Rotary mining nose',(0,1.67,.64),.25,.50,'steel',16,(0,1,0),.035)
        for i in range(3):torus('Spiral cutting ridge',(0,1.58+i*.11,.64),.23-i*.052,.035,'brass',(0,1,0))
    elif kind=='tank':
        GROUP='Body';cyl('Turret bearing',(0,-.12,1.05),.69,.12,'brass',24)
        GROUP='Turret'
        box('Faceted cast turret',(0,-.10,1.40),(1.33,1.34,.59),'navy',.17)
        box('Reinforced front mantlet',(0,.58,1.43),(.65,.36,.45),'brass',.085)
        for s in [-1,1]:
            box('Turret cheek armour',(s*.55,.23,1.42),(.20,.71,.41),'team',.055,rot=(0,0,s*-.15))
            for y in [-.37,-.11,.15]:
                cyl('Cheek bolt',(s*.67,y,1.54),.038,.03,'edge',6,(1,0,0))
            box('Equipment stowage',(s*.49,-.76,1.36),(.32,.30,.41),'leather',.05)
            beam('Stowage clasp',(s*.49,-.925,1.22),(s*.49,-.925,1.52),.022,'brass')
        cyl('Commander hatch',(-.21,-.35,1.73),.29,.07,'steel',20)
        torus('Hatch rim',(-.21,-.35,1.77),.24,.023,'brass')
        box('Periscope',(-.22,-.11,1.80),(.25,.18,.13),'navy',.03)
        box('Periscope jade lens',(-.22,-.005,1.80),(.18,.025,.055),'jade',.005)
        beam('Radio aerial',(.48,-.59,1.62),(.48,-.61,2.17),.016,'rubber',8)
        sphere('Aerial tip',(.48,-.61,2.17),(.03,.03,.03),'brass')
        GROUP='Barrel';cannon((0,.80,1.46),1.05,.108)
        for s in [-1,1]:beam('Hydraulic recoil rail',(s*.2,.44,1.45),(s*.2,1.05,1.45),.045,'steel')
    else:
        GROUP='Body'
        for s in [-1,1]:
            box('Rear ammunition magazine',(s*.56,-.94,1.14),(.40,.65,.4),'navy',.06)
            for y in [-1.08,-.87]:cyl('Stored shell cap',(s*.56,y,1.40),.095,.14,'brass',10)
            beam('Stabilizer folded strut',(s*.69,-.60,.74),(s*.94,-1.3,.39),.07,'steel')
            box('Folded recoil foot',(s*.94,-1.32,.35),(.40,.35,.12),'brass',.035)
        cyl('Artillery traverse bearing',(0,-.03,1.05),.63,.15,'brass',24)
        GROUP='Turret'
        for s in [-1,1]:
            box('Heavy gun cheek support',(s*.44,-.03,1.32),(.22,.8,.62),'team',.05)
            cyl('Elevation trunnion',(s*.59,.04,1.51),.24,.075,'brass',16,(1,0,0))
            cyl('Trunnion inset',(s*.636,.04,1.51),.16,.028,'navy',16,(1,0,0))
        GROUP='Barrel';cannon((0,.61,1.60),1.68,.17)
        cyl('Arc reactor breech',(0,-.19,1.60),.28,.62,'navy',20,(0,1,0))
        for y in [-.37,-.19,0,.19,.38]:
            torus('Induction winding',(0,y,1.60),.30,.047,'brass',(0,1,0))
            torus('Exposed energized coil',(0,y+.065,1.60),.263,.021,'jade',(0,1,0))
        for s in [-1,1]:beam('Long recoil cylinder',(s*.32,-.45,1.53),(s*.32,.97,1.53),.061,'steel')
    GROUP='Body'

def infantry(kind):
    global BONE,GROUP
    hero='xian' if kind=='ranger' else 'pan'
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/f'art/source/hair-v017/char_{hero}.blend'))
    PARTS.clear();MATS.clear();GROUP='Equipment'
    rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');rig.animation_data.action=None;rig.data.pose_position='REST'
    original=next(o for o in bpy.context.scene.objects if o.type=='MESH')
    # Remove expensive source hair and the hero's large shield from regular guards.
    if kind=='guard':
        bm=bmesh.new();bm.from_mesh(original.data);deform=bm.verts.layers.deform.active
        shield=original.vertex_groups.get('shield');shield_index=shield.index if shield else -1
        remove=[]
        for face in bm.faces:
            material=original.data.materials[face.material_index].name.lower()
            if 'hair' in material or (deform and shield_index>=0 and all(v[deform].get(shield_index,0)>.5 for v in face.verts)):remove.append(face)
        bmesh.ops.delete(bm,geom=remove,context='FACES');bm.to_mesh(original.data);bm.free()
    # Preserve face and texture islands while reducing the 260k+ source to an RTS budget.
    bpy.ops.object.select_all(action='DESELECT');original.select_set(True);bpy.context.view_layer.objects.active=original
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.separate(type='MATERIAL');bpy.ops.object.mode_set(mode='OBJECT')
    reduced=[]
    for o in [o for o in bpy.context.scene.objects if o.type=='MESH']:
        bpy.context.view_layer.objects.active=o
        name=o.data.materials[0].name.lower()
        dec=o.modifiers.new('RTS silhouette reduction','DECIMATE')
        dec.ratio=(.20 if 'face' in name else .065 if kind=='commander' else .045 if 'hair' in name else .055)
        dec.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier=dec.name)
        reduced.append(o)
    body=join(reduced,'Legion_'+kind+'_skinned')
    if kind=='guard':
        BONE='head'
        # Open-faced fitted helmet: rounded crown, cheek guards and narrow crest.
        sphere('Fitted steel helmet crown',(0,-.035,2.072),(.273,.225,.222),'navy')
        torus('Swept helmet brow',(0,-.012,2.048),.236,.025,'brass')
        for s in [-1,1]:
            plate('Cheek guard',[(s*.17,.162,2.02),(s*.263,.109,2.025),(s*.23,.122,1.80),(s*.16,.174,1.85)],.026,'brass')
            cyl('Helmet hinge',(s*.26,.04,1.995),.046,.024,'steel',10,(1,0,0))
        curve('Helmet crest spine',[(0,-.23,2.10),(0,-.13,2.29),(0,.06,2.33),(0,.16,2.18)],.04,'brass')
        plate('Compact team crest',[(-.028,-.18,2.20),(.028,-.18,2.20),(.027,.08,2.43),(-.027,.08,2.43)],.065,'team')
        BONE='torso'
        plate('Layered breastplate',[(-.20,.225,1.54),(.20,.225,1.54),(.245,.224,1.31),(0,.25,1.20),(-.245,.224,1.31)],.036,'navy')
        for z in [1.27,1.35,1.43]:beam('Breastplate inlay',(-.16,.264,z),(.16,.264,z),.012,'brass')
        BONE='shield'
        shield=[(.34,.36,1.55),(.66,.36,1.55),(.83,.36,1.36),(.79,.36,.73),(.54,.36,.50),(.29,.36,.73),(.25,.36,1.36)]
        plate('Kite shield brass frame',shield,.11,'brass')
        plate('Kite shield lacquer',[(.54+(x-.54)*.82,y+.069,1.05+(z-1.05)*.84) for x,y,z in shield],.024,'navy')
        plate('Shield team enamel',[(.45,.457,1.40),(.63,.457,1.40),(.63,.457,.82),(.54,.457,.68),(.45,.457,.82)],.021,'team')
        for x,z in [(.35,1.31),(.73,1.31),(.38,.82),(.70,.82)]:sphere('Shield rivet',(x,.442,z),(.026,.014,.026),'edge')
        BONE='hand.R'
        beam('Infantry spear haft',(-.55,.13,.30),(-.55,.13,2.07),.033,'leather')
        for z in [1.85,1.94]:torus('Spear socket binding',(-.55,.13,z),.046,.015,'brass')
        plate('Leaf spear point',[(-.55,.13,2.44),(-.67,.13,2.15),(-.55,.13,1.99),(-.43,.13,2.15)],.047,'steel')
        beam('Spear polished ridge',(-.55,.159,2.04),(-.55,.159,2.37),.012,'edge')
    elif kind=='ranger':
        BONE='torso'
        # The master contains the bow and quiver; add a distinct scout harness and squad insignia.
        for s in [-1,1]:
            cyl('Field arrow case',(s*.16,-.25,1.38),.065,.61,'leather',10)
            for i in range(3):
                beam('Spare arrow',(s*.16+(i-1)*.03,-.25,1.25),(s*.16+(i-1)*.03,-.25,1.91),.008,'brass',6)
                plate('Arrow fletching',[(s*.16+(i-1)*.03-.018,-.25,1.81),(s*.16+(i-1)*.03+.018,-.25,1.81),(s*.16+(i-1)*.03+.018,-.25,1.89)],.009,'ivory')
        plate('Scout chest insignia',[(-.055,.244,1.47),(.055,.244,1.47),(.055,.244,1.34),(0,.255,1.29),(-.055,.244,1.34)],.018,'team')
        BONE='upper_arm.L';box('Scout shoulder team patch',(.29,.03,1.58),(.16,.19,.027),'team',.018)
    else:
        BONE='torso'
        for s in [-1,1]:
            sphere('Officer engraved shoulder boss',(s*.30,.035,1.58),(.12,.12,.055),'brass')
            for i in range(3):box('Officer shoulder braid',(s*(.27+i*.035),.12,1.61),(.023,.10,.036),'edge',.007)
        plate('Commander enamel crest',[(-.055,.252,1.48),(.055,.252,1.48),(.068,.258,1.38),(0,.272,1.30),(-.068,.258,1.38)],.021,'team')
        BONE='shield'
        for z in [.8,1.14,1.47]:sphere('Shield energy socket',(.535,.354,z),(.028,.025,.05),'jade')
    BONE=None
    return body,rig

def optimize_materials(obj):
    # New mechanical parts share a single atlas, with only the physical surface classes split.
    originals=list(obj.data.materials);shared={};replacement=[]
    for material in originals:
        name=material.name
        key='Team' if name.startswith('Team_') else 'Glow' if name.endswith('jade') else 'Soft' if name.endswith(('rubber','leather','ivory')) else 'Metal'
        if key not in shared:
            m=material.copy();m.name='Team_Enamel' if key=='Team' else 'Legion_'+key
            shared[key]=m
        replacement.append(list(shared).index(key))
    indices=[replacement[polygon.material_index] for polygon in obj.data.polygons]
    obj.data.materials.clear()
    for m in shared.values():obj.data.materials.append(m)
    for polygon,index in zip(obj.data.polygons,indices):polygon.material_index=index

def runtime_atlas(obj,kind):
    """Transfer existing skin/cloth/metal to two PBR surfaces; preserve squad enamel separately."""
    bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
    old_materials=list(obj.data.materials)
    team_faces=[old_materials[p.material_index].name.startswith('Team_') for p in obj.data.polygons]
    uv=obj.data.uv_layers.new(name='RTSAtlas');obj.data.uv_layers.active_index=len(obj.data.uv_layers)-1;uv.active_render=True
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=1.1,island_margin=.003,area_weight=.5);bpy.ops.object.mode_set(mode='OBJECT')
    size=2048 if kind in ['guard','ranger','commander'] else 1024
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=8;scene.render.bake.margin=4
    records=[]
    for m in old_materials:
        nodes=m.node_tree.nodes;links=m.node_tree.links
        bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED');out=next(n for n in nodes if n.type=='OUTPUT_MATERIAL')
        emission=nodes.new('ShaderNodeEmission');emission.inputs[1].default_value=1
        source=bs.inputs['Base Color'].links[0].from_socket if bs.inputs['Base Color'].is_linked else None
        if source:links.new(source,emission.inputs[0])
        else:emission.inputs[0].default_value=bs.inputs['Base Color'].default_value
        target=nodes.new('ShaderNodeTexImage')
        records.append((m,bs,out,emission,target))
    images={}
    for channel in ['color','normal','orm']:
        image=bpy.data.images.new(kind+' RTS '+channel,width=size,height=size,alpha=False)
        image.filepath_raw=str(SOURCE/f'{kind}-{channel}.png');image.file_format='PNG'
        image.colorspace_settings.name='sRGB' if channel=='color' else 'Non-Color'
        image.generated_color=(.5,.5,1,1) if channel=='normal' else (0,0,0,1)
        for m,bs,out,emission,target in records:
            nodes=m.node_tree.nodes;links=m.node_tree.links;target.image=image;nodes.active=target
            if channel=='normal':links.new(bs.outputs[0],out.inputs['Surface'])
            else:
                links.new(emission.outputs[0],out.inputs['Surface'])
                if channel=='orm':
                    for link in list(emission.inputs[0].links):links.remove(link)
                    emission.inputs[0].default_value=(1,float(bs.inputs['Roughness'].default_value),float(bs.inputs['Metallic'].default_value),1)
        bpy.ops.object.bake(type='NORMAL' if channel=='normal' else 'EMIT')
        image.save();image.pack();images[channel]=image
    surfaces=[]
    for team in [False,True]:
        material=bpy.data.materials.new('Team_Enamel' if team else 'Legion_Surface');material.use_nodes=True
        nodes=material.node_tree.nodes;links=material.node_tree.links;bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
        textures={}
        for channel,image in images.items():
            texture=nodes.new('ShaderNodeTexImage');texture.image=image;textures[channel]=texture
        links.new(textures['color'].outputs['Color'],bs.inputs['Base Color'])
        normal=nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.65;links.new(textures['normal'].outputs['Color'],normal.inputs['Color']);links.new(normal.outputs[0],bs.inputs['Normal'])
        channels=nodes.new('ShaderNodeSeparateColor');links.new(textures['orm'].outputs['Color'],channels.inputs[0]);links.new(channels.outputs['Green'],bs.inputs['Roughness']);links.new(channels.outputs['Blue'],bs.inputs['Metallic'])
        surfaces.append(material)
    obj.data.materials.clear()
    for material in surfaces:obj.data.materials.append(material)
    for p,team in zip(obj.data.polygons,team_faces):p.material_index=1 if team else 0
    for layer in list(obj.data.uv_layers):
        if layer.name!='RTSAtlas':obj.data.uv_layers.remove(layer)
    print('RTS_ATLAS',kind,flush=True)

def export(kind):
    body=None;rig=None
    if kind in ['guard','ranger','commander']:body,rig=infantry(kind)
    else:machinery(kind)
    # Store animation assemblies as vertex groups while atlas-baking all touching parts together.
    if not rig:
        for o in PARTS:
            group=o.vertex_groups.new(name='Assembly_'+o['assembly']);group.add(list(range(len(o.data.vertices))),1,'REPLACE')
    equipment=join(PARTS,kind+'_equipment')
    bake(equipment,SOURCE,kind,1024,.22 if not rig else .035)
    optimize_materials(equipment)
    if rig:
        body=join([body,equipment],'Legion_'+kind+'_skinned')
        # Keep one armature modifier; all added pieces carry authored rigid bone weights.
        for mod in list(body.modifiers):
            if mod.type=='ARMATURE':body.modifiers.remove(mod)
        mod=body.modifiers.new('Legion skin','ARMATURE');mod.object=rig;body.parent=rig
        runtime_atlas(body,kind)
        rig.data.pose_position='POSE';rig.animation_data.action=None
        for bone in rig.pose.bones:bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
        # Limit RTS clips to actually used movement and combat; preserve original action data in masters.
        for track in list(rig.animation_data.nla_tracks):rig.animation_data.nla_tracks.remove(track)
        for action in list(bpy.data.actions):
            if action.name not in ['idle','run','attack','block_loop']:bpy.data.actions.remove(action)
        selected=[body,rig]
    else:
        runtime_atlas(equipment,kind)
        # Split by animation assembly after baking; this keeps one shared atlas and a few draw nodes.
        selected=[]
        for group_name in ['Body','Turret','Barrel','Drill','Cargo']:
            group=equipment.vertex_groups.get('Assembly_'+group_name)
            if not group:continue
            clone=equipment.copy();clone.data=equipment.data.copy();bpy.context.collection.objects.link(clone)
            bm=bmesh.new();bm.from_mesh(clone.data);layer=bm.verts.layers.deform.active
            remove=[v for v in bm.verts if v[layer].get(group.index,0)<.5]
            bmesh.ops.delete(bm,geom=remove,context='VERTS');bm.to_mesh(clone.data);bm.free();clone.name=group_name
            clone.vertex_groups.clear();selected.append(clone)
        bpy.data.objects.remove(equipment,do_unlink=True)
        turret=next((o for o in selected if o.name=='Turret'),None)
        for o in selected:
            pivot=(0,0,0)
            if o.name=='Turret':pivot=(0,-.1,1.05)
            elif o.name=='Barrel':pivot=(0,.45,1.46 if kind=='tank' else 1.60)
            elif o.name=='Drill':pivot=(0,1.67,.64)
            bpy.context.scene.cursor.location=pivot;bpy.context.view_layer.objects.active=o
            bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
            if o.name=='Barrel' and turret:
                world=o.matrix_world.copy();o.parent=turret;o.matrix_world=world
    bpy.ops.object.select_all(action='DESELECT')
    for o in selected:o.select_set(True)
    bpy.context.view_layer.objects.active=rig or selected[0]
    scene=bpy.context.scene;scene.frame_set(1);scene.frame_start=1;scene.frame_end=61
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/f'{kind}.blend'))
    target=EXPORT/f'{kind}.glb'
    bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_animations=bool(rig),export_animation_mode='ACTIONS',export_anim_slide_to_zero=True,export_frame_range=False,export_force_sampling=True,export_skins=bool(rig),export_leaf_bone=False,export_cameras=False,export_lights=False)
    shutil.copy2(target,GAME/target.name)
    blob=target.read_bytes();n=struct.unpack_from('<I',blob,12)[0];doc=json.loads(blob[20:20+n])
    triangles=sum(doc['accessors'][p['indices']]['count']//3 for m in doc['meshes'] for p in m['primitives'])
    record={'kind':kind,'triangles':triangles,'surfaces':sum(len(m['primitives']) for m in doc['meshes']),'meshes':len(doc['meshes']),'bytes':len(blob),'animations':[a['name'] for a in doc.get('animations',[])],'source':str((SOURCE/f'{kind}.blend').relative_to(ROOT)),'forward':'Blender +Y / Godot -Z; runtime rotates model by PI','textures':'Infantry: 2048 color/normal/ORM atlas; vehicles: 1024 color/normal/ORM atlas; baked from original materials, two physical surfaces plus separate animated assemblies'}
    (EXPORT/f'{kind}.json').write_text(json.dumps(record,ensure_ascii=False,indent=2));print('LEGION_ASSET',json.dumps(record),flush=True)

if __name__=='__main__':
    kinds=['guard','ranger','commander','miner','tank','siege']
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    if '--only' in args:kinds=args[args.index('--only')+1].split(',')
    for kind in kinds:export(kind)
    print('LEGION_UNITS_COMPLETE',flush=True)
