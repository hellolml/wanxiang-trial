#!/usr/bin/env python3
"""Original academy PAN character, rig and animation, authored in local Blender.

Blender --background --factory-startup --python tools/blender/build_academy_character.py
The palette is embedded as an actual sRGB PNG texture, avoiding vertex-color
interpretation differences between Godot Compatibility and Forward+.
"""
import argparse
import json
import math
import shutil
import struct
import sys
import zlib
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

parser = argparse.ArgumentParser()
parser.add_argument("--output-root", type=Path, default=Path(__file__).resolve().parents[2])
parser.add_argument("--skip-render", action="store_true")
args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
ROOT=args.output_root.resolve()
SOURCE=ROOT/"art/source/academy"
EXPORT=ROOT/"art/export/academy"
MODELS=ROOT/"game/assets/models/academy"
QA=ROOT/"work/art/academy"
for path in (SOURCE,EXPORT,MODELS,QA): path.mkdir(parents=True,exist_ok=True)

COLORS={
    "skin":"E8BB9E", "skin_light":"F1CAB0", "skin_shadow":"C99177", "ear":"CE9580",
    "lip":"B9786E", "lip_light":"D39A8A", "mouth":"775052", "ivory":"E8E2D0",
    "shirt_shadow":"C7C4B6", "ceramic":"F1EDDF", "blue":"2C4B5E", "blue_light":"3C6075",
    "blue_dark":"1F3548", "gold":"B89763", "gold_light":"D4BC89", "gold_dark":"7E684E",
    "pants":"252C34", "pants_light":"343C45", "leather":"202930", "leather_light":"37414B",
    "hair":"152B39", "hair_mid":"213B4A", "hair_light":"345060", "eye_white":"E8E6D9",
    "iris":"40887C", "iris_light":"72B4A1", "pupil":"152C34", "white":"FFFFFF",
    "cyan":"72ECDF", "amber":"FFD781", "sole":"5B625E", "stitch":"8CA0AA",
}
MATS={}
PARTS=[]
PALETTE_IMAGE=None


def create_palette():
    global PALETTE_IMAGE
    width,height=256,128
    keys=list(COLORS)
    pixels=bytearray()
    for y in range(height):
        pixels.append(0)
        for x in range(width):
            row=3-y//32
            color=COLORS[keys[row*8+x//32]]
            pixels.extend(bytes.fromhex(color)+b"\xff")
    def chunk(kind,data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
    png=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",width,height,8,6,0,0,0))
    png+=chunk(b"sRGB",b"\x00")+chunk(b"IDAT",zlib.compress(bytes(pixels),9))+chunk(b"IEND",b"")
    target=QA/"char_palette.png"
    target.write_bytes(png)
    PALETTE_IMAGE=bpy.data.images.load(str(target),check_existing=False)
    PALETTE_IMAGE.name="PAN palette - embedded sRGB"
    PALETTE_IMAGE.colorspace_settings.name="sRGB"
    PALETTE_IMAGE.pack()


def material(kind="cloth"):
    if kind in MATS:return MATS[kind]
    mat=bpy.data.materials.new("PAN "+kind)
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get("Principled BSDF")
    texture=mat.node_tree.nodes.new("ShaderNodeTexImage")
    texture.image=PALETTE_IMAGE
    texture.interpolation="Closest"
    mat.node_tree.links.new(texture.outputs["Color"],shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value={"cloth":.63,"metal":.29,"hair":.34,"eye":.20,"glow":.26}[kind]
    shader.inputs["Metallic"].default_value=.68 if kind=="metal" else 0
    if kind=="glow":
        mat.node_tree.links.new(texture.outputs["Color"],shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value=1.35
    MATS[kind]=mat
    return mat


def reset():
    global PARTS
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for action in list(bpy.data.actions):bpy.data.actions.remove(action)
    PARTS=[]
    bpy.context.scene.unit_settings.system="METRIC"
    bpy.context.scene.unit_settings.scale_length=1
    bpy.context.scene.render.fps=30


def finish(obj,name,color,bone=None,kind="cloth",smooth=True,subdiv=0,weights=None):
    obj.name=name
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    if obj.type!="MESH":bpy.ops.object.convert(target="MESH");obj=bpy.context.object
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    mesh=obj.data
    bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(mesh);bm.free()
    for polygon in mesh.polygons:polygon.use_smooth=smooth
    # One atlas texel per primitive preserves clear colors without extra draws.
    index=list(COLORS).index(color)
    uv=((index%8+.5)/8,(index//8+.5)/4)
    layer=mesh.uv_layers.new(name="Palette") if not mesh.uv_layers else mesh.uv_layers.active
    for corner in layer.data:corner.uv=uv
    mesh.materials.clear();mesh.materials.append(material(kind))
    if weights:
        for vertex in mesh.vertices:
            pos=obj.matrix_world@vertex.co
            for name,weight in weights(pos).items():
                if weight<.0001:continue
                group=obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
                group.add([vertex.index],weight,"REPLACE")
    elif bone:
        group=obj.vertex_groups.new(name=bone)
        group.add(list(range(len(mesh.vertices))),1,"REPLACE")
    if subdiv:
        mod=obj.modifiers.new("Smooth shaped surface","SUBSURF");mod.levels=subdiv;mod.render_levels=subdiv
        bpy.ops.object.modifier_apply(modifier=mod.name)
    PARTS.append(obj)
    return obj


def mesh_object(name,verts,faces,color,bone=None,kind="cloth",smooth=True,subdiv=0,weights=None):
    data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
    obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj)
    return finish(obj,name,color,bone,kind,smooth,subdiv,weights)


def loft(name,sections,color,bone=None,segments=20,subdiv=1,kind="cloth",weights=None,wrinkle=0):
    verts=[]
    for index,(x,y,z,rx,ry) in enumerate(sections):
        for i in range(segments):
            a=i*math.tau/segments
            fold=1+wrinkle*math.sin(3*a+index*.8)*math.sin(index*.75)
            verts.append((x+rx*math.sin(a)*fold,y+ry*math.cos(a)*fold,z))
    faces=[]
    for j in range(len(sections)-1):
        for i in range(segments):
            n=(i+1)%segments
            faces.append((j*segments+i,(j+1)*segments+i,(j+1)*segments+n,j*segments+n))
    faces.extend([tuple(reversed(range(segments))),tuple((len(sections)-1)*segments+i for i in range(segments))])
    return mesh_object(name,verts,faces,color,bone,kind,True,subdiv,weights)


def ellipsoid(name,location,scale,color,bone=None,kind="cloth",segments=24,rings=16,rotation=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,radius=1,location=location)
    obj=bpy.context.object;obj.scale=scale
    if rotation:obj.rotation_euler=rotation
    return finish(obj,name,color,bone,kind)


def rounded(name,location,scale,color,bone=None,kind="cloth",bevel=.012,rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1,location=location)
    obj=bpy.context.object;obj.scale=scale
    if rotation:obj.rotation_euler=rotation
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    mod=obj.modifiers.new("Soft tailored edges","BEVEL");mod.width=bevel;mod.segments=3
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return finish(obj,name,color,bone,kind,smooth=False)


def tube(name,points,radii,color,bone=None,kind="cloth",segments=8,subdiv=1,flat=1):
    points=[Vector(p) for p in points]
    verts=[]
    for i,p in enumerate(points):
        tangent=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
        wide=tangent.cross(Vector((0,1,0)))
        if wide.length<.01:wide=tangent.cross(Vector((1,0,0)))
        wide.normalize();deep=tangent.cross(wide).normalized()
        for n in range(segments):
            angle=math.tau*n/segments
            verts.append(p+radii[i]*(wide*math.cos(angle)+deep*math.sin(angle)*flat))
    faces=[]
    for i in range(len(points)-1):
        for j in range(segments):faces.append((i*segments+j,i*segments+(j+1)%segments,(i+1)*segments+(j+1)%segments,(i+1)*segments+j))
    faces.extend([tuple(reversed(range(segments))),tuple((len(points)-1)*segments+j for j in range(segments))])
    return mesh_object(name,verts,faces,color,bone,kind,True,subdiv)


def line(name,points,radius,color,bone=None,kind="cloth"):
    curve=bpy.data.curves.new(name,"CURVE");curve.dimensions="3D";curve.resolution_u=12
    curve.bevel_depth=radius;curve.bevel_resolution=2
    spline=curve.splines.new("BEZIER");spline.bezier_points.add(len(points)-1)
    for point,coordinate in zip(spline.bezier_points,points):
        point.co=coordinate;point.handle_left_type="AUTO";point.handle_right_type="AUTO"
    obj=bpy.data.objects.new(name,curve);bpy.context.collection.objects.link(obj)
    return finish(obj,name,color,bone,kind)


def plate(name,contour,center,thickness,color,bone=None,kind="cloth",bevel=.007):
    n=len(contour);cx,cy,cz=center
    verts=[(cx+x,cy+y,cz+z) for y in (-thickness/2,thickness/2) for x,z in contour]
    faces=[tuple(reversed(range(n))),tuple(n+i for i in range(n))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    obj=mesh_object(name,verts,faces,color,bone,kind,False)
    if bevel:
        bpy.context.view_layer.objects.active=obj
        mod=obj.modifiers.new("Finished edge","BEVEL");mod.width=bevel;mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def panel(name,points,color,bone=None,kind="cloth",thickness=.007):
    obj=mesh_object(name,points,[tuple(range(len(points)))],color,bone,kind,False)
    bpy.context.view_layer.objects.active=obj
    mod=obj.modifiers.new("Fabric thickness","SOLIDIFY");mod.thickness=thickness
    bpy.ops.object.modifier_apply(modifier=mod.name)
    mod=obj.modifiers.new("Rounded hem","BEVEL");mod.width=.004;mod.segments=2
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def ring(name,center,radius,thickness,color,bone=None,kind="metal",rotation=None,scale=None):
    bpy.ops.mesh.primitive_torus_add(major_segments=32,minor_segments=8,major_radius=radius,minor_radius=thickness,location=center)
    obj=bpy.context.object
    if rotation:obj.rotation_euler=rotation
    if scale:obj.scale=scale
    return finish(obj,name,color,bone,kind)


def mix_weight(low,high,zmin,zmax):
    def weight(p):
        t=max(0,min(1,(p.z-zmin)/(zmax-zmin)))
        return {low:1-t,high:t}
    return weight


def make_face():
    # Smooth anatomical rings with a defined jaw, cheeks and a shaped nose bridge.
    profile=[(1.675,.028,.051),(1.69,.057,.073),(1.72,.095,.092),(1.755,.125,.105),
             (1.79,.137,.112),(1.83,.138,.114),(1.87,.136,.111),(1.91,.134,.105),
             (1.945,.119,.091),(1.972,.080,.065),(1.985,.020,.025)]
    def interp(z,k):
        for left,right in zip(profile,profile[1:]):
            if left[0]<=z<=right[0]:
                t=(z-left[0])/(right[0]-left[0]);return left[k]*(1-t)+right[k]*t
        return profile[-1][k]
    verts=[];segments=64;rings=44
    for j in range(rings):
        z=profile[0][0]+(profile[-1][0]-profile[0][0])*j/(rings-1)
        rx,ry=interp(z,1),interp(z,2)
        for i in range(segments):
            a=i*math.tau/segments;x=rx*math.sin(a);c=math.cos(a)
            y=ry*(c**.70 if c>=0 else c)
            if c>0:
                nose=.041*math.exp(-(x/.019)**2-((z-1.806)/.033)**2)
                bridge=.012*math.exp(-(x/.013)**2-((z-1.848)/.033)**2)
                socket=-.012*(math.exp(-((x-.062)/.037)**2-((z-1.854)/.020)**2)+math.exp(-((x+.062)/.037)**2-((z-1.854)/.020)**2))
                cheek=.008*(math.exp(-((x-.070)/.042)**2-((z-1.802)/.036)**2)+math.exp(-((x+.070)/.042)**2-((z-1.802)/.036)**2))
                muzzle=.010*math.exp(-(x/.048)**2-((z-1.752)/.022)**2)
                y+=(nose+bridge+socket+cheek+muzzle)*c
            verts.append((x,y,z))
    faces=[]
    for j in range(rings-1):
        for i in range(segments):faces.append((j*segments+i,j*segments+(i+1)%segments,(j+1)*segments+(i+1)%segments,(j+1)*segments+i))
    faces.extend([tuple(reversed(range(segments))),tuple((rings-1)*segments+i for i in range(segments))])
    mesh_object("PAN sculpted face",verts,faces,"skin","head",subdiv=1)
    ellipsoid("Nose tip",(0,.153,1.806),(.015,.012,.010),"skin_light","head",segments=20,rings=12)
    for sign in (-1,1):
        ellipsoid("Nasal wing",(sign*.015,.141,1.795),(.010,.011,.007),"skin","head",segments=16,rings=10)
        ellipsoid("Nostril recess",(sign*.012,.148,1.791),(.005,.002,.0024),"skin_shadow","head",segments=12,rings=8)
        # Sclera lives inside the sculpted socket; lids determine the opening.
        x=sign*.062
        ellipsoid("Eye sclera",(x,.117,1.852),(.034,.019,.015),"eye_white","head","eye")
        ellipsoid("Green iris",(x-sign*.002,.1355,1.852),(.010,.0029,.0105),"iris","head","eye",segments=24,rings=12)
        ellipsoid("Iris pupil",(x-sign*.002,.1380,1.852),(.0042,.0017,.0071),"pupil","head","eye",segments=16,rings=10)
        ellipsoid("Eye catchlight",(x-sign*.005,.1395,1.856),(.0022,.001,.0023),"white","head","eye",segments=12,rings=8)
        lid=[(sign*.027,.114,1.853),(sign*.044,.133,1.864),(sign*.065,.136,1.866),(sign*.084,.126,1.861),(sign*.096,.104,1.854)]
        line("Upper eyelid",lid,.0048,"skin_shadow","head")
        line("Upper lash",[(a,b+.002,c-.0015) for a,b,c in lid],.0016,"hair","head","hair")
        line("Lower eyelid",[(sign*.027,.114,1.850),(sign*.060,.137,1.840),(sign*.090,.119,1.848)],.0035,"skin","head")
        tube("Shaped eyebrow",[(sign*.026,.119,1.884),(sign*.049,.127,1.891),(sign*.076,.122,1.892),(sign*.105,.097,1.884)],
             [.002,.0055,.005,.0006],"hair","head","hair",subdiv=1,flat=.5)
        ellipsoid("Ear outer cartilage",(sign*.143,-.006,1.818),(.031,.022,.052),"skin","head")
        ellipsoid("Ear concha",(sign*.148,.014,1.817),(.014,.004,.029),"ear","head")
        line("Ear helix",[(sign*.133,.010,1.856),(sign*.158,.012,1.859),(sign*.165,.014,1.832),
                          (sign*.156,.016,1.791),(sign*.141,.015,1.783)],.005,"skin_light","head")
        line("Ear antihelix",[(sign*.146,.020,1.838),(sign*.154,.021,1.825),(sign*.142,.022,1.807)],.003,"skin","head")
    line("Upper lip",[(-.038,.111,1.753),(-.017,.120,1.757),(0,.124,1.754),(.017,.120,1.757),(.038,.111,1.753)],.0035,"lip","head")
    line("Lower lip",[(-.036,.112,1.749),(0,.127,1.744),(.036,.112,1.749)],.0038,"lip_light","head")
    line("Mouth crease",[(-.037,.115,1.752),(0,.128,1.750),(.037,.115,1.752)],.0014,"mouth","head")


def make_hair():
    verts=[];segments=48;rings=16
    for j in range(rings):
        t=(j+.03)/(rings-1+.03)
        for i in range(segments):
            a=i*math.tau/segments
            limit=1.20+.95*(1-math.cos(a))/2
            p=t*limit
            verts.append((.151*math.sin(p)*math.sin(a),-.014+.126*math.sin(p)*math.cos(a),1.890+.132*math.cos(p)))
    faces=[]
    for j in range(rings-1):
        for i in range(segments):faces.append((j*segments+i,j*segments+(i+1)%segments,(j+1)*segments+(i+1)%segments,(j+1)*segments+i))
    mesh_object("Hair fitted scalp",verts,faces,"hair","head","hair",subdiv=1)
    front_locks=[
        ([(-.112,-.025,1.977),(-.050,.025,2.035),(.025,.084,2.013),(.104,.130,1.952)],[.020,.032,.032,.001]),
        ([(-.085,-.043,2.000),(-.017,.014,2.046),(.067,.078,2.012),(.119,.117,1.932)],[.016,.026,.026,.001]),
        ([(-.040,.005,2.016),(-.020,.084,1.996),(-.047,.134,1.944),(-.077,.147,1.889)],[.021,.031,.027,.001]),
        ([(.019,.004,2.026),(.053,.077,1.987),(.074,.132,1.929),(.060,.145,1.879)],[.018,.027,.024,.001]),
        ([(.062,-.005,2.004),(.110,.070,1.963),(.129,.107,1.912),(.113,.127,1.862)],[.024,.027,.021,.001]),
        ([(-.070,.033,1.999),(-.104,.091,1.958),(-.119,.106,1.905),(-.137,.100,1.867)],[.026,.027,.020,.001]),
        ([(.001,.063,2.020),(.022,.120,1.972),(.008,.145,1.943),(-.020,.150,1.908)],[.020,.023,.018,.001]),
    ]
    for i,(points,widths) in enumerate(front_locks):
        tube("Swept front lock %02d"%i,points,widths,"hair_mid" if i%3 else "hair_light","head","hair",segments=8,subdiv=2,flat=.40)
    # Layered side/back locks make the haircut read from the game's high camera.
    for i in range(18):
        a=.72+i*(math.tau-1.44)/17
        radial=Vector((math.sin(a),math.cos(a),0))
        p0=radial*.092+Vector((0,-.018,1.997))
        p1=radial*.146+Vector((0,-.018,1.939))
        p2=radial*.160+Vector((0,-.024,1.875))
        p3=radial*(.157 if i%2 else .174)+Vector((0,-.025,1.817+(i%3)*.010))
        tube("Layered side hair %02d"%i,[p0,p1,p2,p3],[.020,.032,.025,.001],
             "hair_mid" if i%3 else "hair","head","hair",segments=8,subdiv=1,flat=.44)
    for i in range(5):
        x=-.105+i*.050
        tube("Crown strand %02d"%i,[(x,-.075,1.98),(x+.04,-.025,2.036),(x+.09,.033,2.015),(x+.104,.065,1.989)],
             [.012,.020,.017,.0008],"hair_mid","head","hair",segments=8,subdiv=1,flat=.40)


def make_boot(sign,side):
    x=sign*.125
    # Foot uses a shaped horizontal cross-section, with distinct heel and toe.
    verts=[];sections=[(-.103,.079,.068,.064),(-.078,.082,.100,.077),(-.03,.087,.105,.078),
        (.06,.094,.085,.064),(.145,.093,.073,.048),(.197,.080,.063,.037),(.219,.040,.063,.030)]
    seg=20
    for y,rx,cz,rz in sections:
        for i in range(seg):
            a=i*math.tau/seg;verts.append((x+rx*math.sin(a),y,cz+rz*math.cos(a)))
    faces=[]
    for j in range(len(sections)-1):
        for i in range(seg):faces.append((j*seg+i,j*seg+(i+1)%seg,(j+1)*seg+(i+1)%seg,(j+1)*seg+i))
    faces.extend([tuple(reversed(range(seg))),tuple((len(sections)-1)*seg+i for i in range(seg))])
    mesh_object("Sculpted boot foot "+side,verts,faces,"leather","foot."+side,subdiv=1)
    rounded("Boot sole "+side,(x,.051,.021),(.198,.349,.042),"sole","foot."+side,bevel=.016)
    rounded("Boot heel "+side,(x,-.065,.047),(.171,.106,.066),"leather","foot."+side,bevel=.012)
    loft("Boot ankle "+side,[(x,-.015,.085,.083,.078),(x,-.01,.13,.088,.09),(x,-.005,.22,.082,.076),
        (x,0,.29,.079,.074),(x,0,.33,.084,.078),(x,0,.347,.08,.075)],"leather","shin."+side,segments=20)
    for z in (.145,.18,.216,.250):
        line("Boot crossed lace "+side,[(x-.034,.082,z),(x+.030,.083,z+.022)],.0025,"stitch","shin."+side)
        line("Boot crossed lace "+side,[(x+.034,.082,z),(x-.030,.083,z+.022)],.0025,"leather_light","shin."+side)
    ring("Boot cuff piping "+side,(x,0,.335),.080,.005,"leather_light","shin."+side,"cloth",scale=(1,.92,1))
    for z in (.30,.25):
        rounded("Boot buckle "+side,(x+sign*.071,.044,z),(.033,.018,.025),"gold","shin."+side,"metal",bevel=.004)
    if side=="L":
        plate("Asymmetric shin bronze frame",[(-.067,.17),(.070,.22),(.097,.11),(.045,-.20),(-.049,-.13)],
              (x,.090,.445),.029,"gold","shin.L","metal")
        plate("Porcelain shin guard",[(-.050,.15),(.052,.187),(.069,.102),(.031,-.162),(-.033,-.114)],
              (x,.112,.445),.020,"ceramic","shin.L")
        line("Shin inlaid conductor",[(x+.043,.126,.612),(x+.053,.128,.54),(x+.017,.124,.33)],.005,"cyan","shin.L","glow")


FINGERS=[]


def make_hand(sign,side):
    x=sign*.350
    loft("Palm "+side,[(x,.035,.910,.044,.027),(x,.037,.930,.058,.033),(x,.036,.981,.060,.033),
        (x,.037,1.020,.043,.030)],"skin","hand."+side,segments=16,subdiv=1)
    loft("Fingerless leather glove "+side,[(x,.030,.930,.059,.034),(x,.029,.957,.064,.036),
        (x,.027,.997,.053,.035),(x,.032,1.025,.048,.033)],"leather","hand."+side,segments=16,subdiv=1)
    for i,(finger,length) in enumerate((("index",.080),("middle",.097),("ring",.088),("pinky",.069))):
        fx=x+sign*(-.043+i*.027)
        start=(fx,.037,.939);joint=(fx,.051,.939-length*.53);tip=(fx,.064,.939-length)
        name=f"finger_{finger}.01.{side}";last=f"finger_{finger}.02.{side}"
        FINGERS.append((name,start,joint,"hand."+side));FINGERS.append((last,joint,tip,name))
        tube("Finger first joint "+finger+side,[start,((start[0]+joint[0])/2,.040,(start[2]+joint[2])/2),joint],
             [.0125,.012,.0108],"skin",name,segments=10,subdiv=1,flat=.84)
        tube("Finger second joint "+finger+side,[joint,(fx,.060,tip[2]+.010),tip],
             [.0115,.010,.005],"skin",last,segments=10,subdiv=1,flat=.88)
        ellipsoid("Finger nail "+finger+side,(fx,.070,tip[2]+.011),(.0065,.0021,.009),"skin_light",last,segments=12,rings=8)
        line("Finger knuckle crease "+finger+side,[(fx-.006,.061,joint[2]+.001),(fx+.006,.061,joint[2]+.001)],.0008,"skin_shadow",last)
    start=(x-sign*.050,.031,.982);joint=(x-sign*.078,.058,.952);tip=(x-sign*.087,.079,.923)
    first=f"finger_thumb.01.{side}";last=f"finger_thumb.02.{side}"
    FINGERS.extend([(first,start,joint,"hand."+side),(last,joint,tip,first)])
    tube("Thumb base "+side,[start,(x-sign*.068,.040,.966),joint],[.019,.018,.014],"skin",first,segments=12)
    tube("Thumb tip "+side,[joint,(x-sign*.086,.072,.935),tip],[.014,.014,.008],"skin",last,segments=12)
    plate("Glove crest "+side,[(-.025,.021),(.025,.021),(.033,-.008),(0,-.026),(-.030,-.008)],
          (x,.071,.975),.009,"gold", "hand."+side,"metal",bevel=.003)


def make_body():
    loft("Shaped shirt torso",[(0,0,.995,.159,.100),(0,0,1.055,.165,.101),(0,0,1.12,.160,.103),
        (0,0,1.20,.180,.111),(0,0,1.34,.222,.120),(0,-.002,1.45,.247,.103),
        (0,-.005,1.50,.220,.093),(0,0,1.54,.101,.080)],"ivory",segments=28,subdiv=2,
        weights=mix_weight("hips","torso",1.02,1.21),wrinkle=.024)
    loft("Visible neck",[(0,0,1.51,.078,.070),(0,0,1.58,.074,.071),(0,0,1.66,.065,.065),
        (0,0,1.72,.066,.060)],"skin","head",segments=24,subdiv=1)
    # Stand-up cream collar is open at the front, with a teal clasp.
    verts=[];segments=40
    for j in range(2):
        for i in range(segments+1):
            a=.18+i*(math.tau-.36)/segments
            z=1.544 if j==0 else 1.637+.010*(-math.cos(a))
            verts.append((.093*math.sin(a),.085*math.cos(a),z))
    faces=[(i,i+1,segments+2+i,segments+1+i) for i in range(segments)]
    collar=mesh_object("Tailored high collar",verts,faces,"ivory","torso")
    bpy.context.view_layer.objects.active=collar
    mod=collar.modifiers.new("Collar thickness","SOLIDIFY");mod.thickness=.006;bpy.ops.object.modifier_apply(modifier=mod.name)
    line("Collar gold seam",[(.017,.085,1.55),(.022,.09,1.61),(.014,.087,1.63)],.0018,"gold","torso","metal")
    plate("Collar clasp",[(0,.019),(.012,0),(0,-.019),(-.012,0)],(0,.094,1.59),.008,"cyan","torso","glow",.002)
    line("Shirt front placket",[(0,.106,1.11),(0,.120,1.25),(0,.122,1.39),(0,.086,1.54)],.005,"shirt_shadow","torso")
    for z in (1.21,1.31,1.41):ellipsoid("Shirt button",(.018,.124,z),(.004,.002,.004),"ivory","torso",segments=12,rings=8)
    # Open cropped jacket follows the torso around the back and flanks.
    sections=[(1.153,.180,.110),(1.175,.190,.114),(1.285,.217,.128),(1.40,.251,.123),(1.49,.247,.108),(1.53,.123,.092)]
    seg=32;verts=[]
    for z,rx,ry in sections:
        for i in range(seg+1):
            a=.31+i*(math.tau-.62)/seg
            verts.append((rx*math.sin(a),ry*math.cos(a),z))
    faces=[]
    for j in range(len(sections)-1):
        for i in range(seg):faces.append((j*(seg+1)+i,j*(seg+1)+i+1,(j+1)*(seg+1)+i+1,(j+1)*(seg+1)+i))
    jacket=mesh_object("Cropped open jacket",verts,faces,"blue","torso",subdiv=1)
    bpy.context.view_layer.objects.active=jacket
    mod=jacket.modifiers.new("Jacket fabric thickness","SOLIDIFY");mod.thickness=.009;bpy.ops.object.modifier_apply(modifier=mod.name)
    for sign,side in ((1,"L"),(-1,"R")):
        panel("Structured lapel "+side,[(sign*.085,.099,1.548),(sign*.115,.110,1.592),(sign*.178,.080,1.505),
            (sign*.117,.126,1.408),(sign*.088,.126,1.450)],"blue_dark","torso",thickness=.008)
        line("Jacket piped opening "+side,[(sign*.058,.112,1.169),(sign*.072,.133,1.30),(sign*.077,.131,1.404),
            (sign*.089,.111,1.497)],.0028,"stitch","torso")
        line("Jacket cropped hem "+side,[(sign*.059,.112,1.164),(sign*.141,.077,1.164),(sign*.184,0,1.166),
            (sign*.123,-.080,1.164)],.0035,"blue_light","torso")
        # Short jacket sleeves sit over gathered cream undersleeves.
        top=(sign*.237,0,1.466);elbow=(sign*.338,.011,1.260)
        tube("Upper shirt sleeve "+side,[top,(sign*.288,0,1.363),elbow],[.096,.098,.074],"ivory","upper_arm."+side,segments=20,subdiv=2)
        tube("Short jacket sleeve "+side,[top,(sign*.270,-.004,1.406),(sign*.303,.004,1.326)],
             [.106,.112,.101],"blue","upper_arm."+side,segments=20,subdiv=2)
        ring("Sleeve ivory cuff "+side,(sign*.303,.005,1.332),.096,.005,"ivory","upper_arm."+side,"cloth",rotation=(0,sign*.26,0),scale=(1,.90,1))
        tube("Forearm fitted sleeve "+side,[(sign*.338,.011,1.271),(sign*.350,.032,1.151),(sign*.350,.033,1.025)],
             [.066,.060,.049],"leather","forearm."+side,segments=20,subdiv=1)
        # Offset ceramic and brass plates leave actual limb silhouette visible.
        plate("Bracer bronze frame "+side,[(-.059,.108),(.059,.128),(.071,.031),(.032,-.118),(-.037,-.104)],
              (sign*.350,.074,1.15),.020,"gold","forearm."+side,"metal")
        plate("Split ceramic bracer "+side,[(-.043,.090),(.039,.100),(.050,.027),(.020,-.087),(-.022,-.078)],
              (sign*.350,.090,1.15),.020,"ceramic","forearm."+side)
        line("Bracer conductor "+side,[(sign*.350+.025,.105,1.242),(sign*.350+.025,.111,1.185),(sign*.350-.004,.109,1.077)],
             .0035,"cyan","forearm."+side,"glow")
        make_hand(sign,side)
        # Pants have subtle folds and blended knee weights, not disconnected blocks.
        x=sign*.125
        sections=[(x,0,.265,.067,.067),(x,0,.33,.077,.079),(x,.004,.39,.083,.083),(x,.002,.46,.075,.081),
            (x,.012,.52,.087,.088),(x,.016,.588,.092,.099),(x,.009,.65,.097,.104),
            (x,-.004,.76,.104,.109),(x,-.003,.85,.110,.112),(x,0,.97,.114,.111),(sign*.107,0,1.055,.105,.105)]
        loft("Tailored trousers "+side,sections,"pants",segments=24,subdiv=2,
             weights=mix_weight("shin."+side,"thigh."+side,.51,.67),wrinkle=.045)
        line("Trouser pressed seam "+side,[(x,.084,.36),(x+.009*sign,.098,.55),(x,.116,.75),(x,.121,.97)],
             .0015,"pants_light","thigh."+side)
        # Soft external thigh pocket with a pointed flap.
        panel("Thigh pocket "+side,[(x+sign*.088,.059,.946),(x+sign*.111,.045,.930),
            (x+sign*.104,.052,.803),(x+sign*.083,.071,.787)],"pants_light","thigh."+side,thickness=.012)
        make_boot(sign,side)
    loft("Waist trousers",[(0,0,.981,.173,.107),(0,0,1.03,.177,.111),(0,0,1.081,.165,.103)],
         "pants","hips",segments=28,subdiv=1)
    # Belt and fastening are actual separate curved pieces.
    loft("Waist leather belt",[(0,0,1.075,.176,.111),(0,0,1.083,.179,.114),(0,0,1.119,.178,.113),(0,0,1.125,.174,.110)],
         "leather","hips",segments=32,subdiv=1)
    for x in (-.024,.024):rounded("Belt buckle vertical",(x,.119,1.101),(.006,.012,.036),"gold","hips","metal",.002)
    for z in (1.085,1.118):rounded("Belt buckle horizontal",(0,.119,z),(.050,.012,.005),"gold","hips","metal",.0015)
    rounded("Belt clasp pin",(0,.128,1.101),(.007,.006,.029),"gold_light","hips","metal",.0015)
    for x in (-.127,.113):rounded("Belt loop",(x,.085,1.104),(.015,.024,.063),"pants_light","hips",bevel=.004)
    # Narrow teal hip panels and harness echo the approved design without a cape.
    for sign in (-1,1):
        panel("Hip sash",[(sign*.151,.094,1.085),(sign*.188,.072,1.079),(sign*.213,.059,.774),
            (sign*.180,.080,.734)],"blue","hips",thickness=.007)
        line("Sash gold edging",[(sign*.153,.101,1.074),(sign*.166,.10,.932),(sign*.182,.087,.76)],.002,"gold","hips","metal")
    # Diagonal chest strap is made from a flat swept strip, not a round tube.
    strap_points=[(-.184,.067,1.49),(-.115,.125,1.408),(-.019,.140,1.323),(.073,.128,1.235),(.150,.086,1.147)]
    left=[];right=[]
    for x,y,z in strap_points:left.append((x-.015,y+.01,z-.013));right.append((x+.015,y+.01,z+.013))
    panel("Diagonal leather harness",left+list(reversed(right)),"leather","torso",thickness=.006)
    for x,y,z in [(-.160,.105,1.453),(.112,.120,1.202)]:
        rounded("Harness buckle",(x,y,z),(.046,.014,.031),"gold","torso","metal",bevel=.004,rotation=(0,-.7,0))
        rounded("Harness buckle opening",(x,y+.009,z),(.030,.008,.018),"leather","torso",bevel=.003,rotation=(0,-.7,0))


def make_shield(center=(.410,.148,1.022),bone="shield"):
    x,y,z=center
    contour=[(-.165,.469),(-.137,.637),(.027,.420),(.208,.178),(.151,-.339),(.011,-.628),(-.147,-.374),(-.194,.181)]
    plate("Angular shield bronze edge",contour,center,.060,"gold_dark",bone,"metal",.010)
    plate("Shield polished rim",[(a*.958,b*.975) for a,b in contour],(x,y+.035,z),.022,"gold",bone,"metal",.006)
    plate("Shield porcelain body",[(a*.875,b*.908) for a,b in contour],(x,y+.052,z),.035,"ceramic",bone,"cloth",.009)
    plate("Shield sculpted dark recess",[(-.106,.310),(.071,.263),(.145,.127),(.082,-.292),(.012,-.438),(-.075,-.251)],
          (x,y+.075,z),.015,"blue_dark",bone,"cloth",.004)
    plate("Shield upper ceramic wing",[(-.110,.375),(-.025,.233),(.065,.193),(-.015,.078),(-.091,.180)],
          (x,y+.096,z),.016,"ceramic",bone,"cloth",.005)
    plate("Shield lower porcelain chevron",[(-.080,.034),(.026,-.068),(.107,.055),(.070,-.213),(.012,-.346)],
          (x,y+.094,z),.018,"ivory",bone,"cloth",.005)
    line("Shield cyan outer circuit",[(x+.144,y+.084,z+.141),(x+.111,y+.092,z-.070),(x+.079,y+.087,z-.286),(x+.021,y+.071,z-.523)],
         .0048,"cyan",bone,"glow")
    line("Shield gold chevron edge",[(x-.079,y+.108,z+.030),(x+.026,y+.113,z-.074),(x+.103,y+.108,z+.044)],
         .003,"gold_light",bone,"metal")
    plate("Shield upper charge gem",[(0,.035),(.016,0),(0,-.035),(-.016,0)],(x-.112,y+.100,z+.466),.01,"cyan",bone,"glow",.002)
    for a,b in [(-.131,.389),(.129,.169),(-.107,-.284),(.043,-.359)]:
        ellipsoid("Shield bronze pin",(x+a,y+.084,z+b),(.008,.005,.008),"gold_light",bone,"metal",segments=12,rings=8)
    # Grip location equals the dedicated wrist bone head.
    line("Shield leather handle",[(x-.060,y-.077,z-.028),(x-.060,y-.10,z+.028),(x-.060,y-.077,z+.091)],
         .017,"leather",bone)
    line("Shield forearm strap",[(x-.11,y-.041,z+.147),(x-.092,y-.096,z+.188),(x+.015,y-.047,z+.196)],.013,"leather",bone)


def join_character(name):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in PARTS:obj.select_set(True)
    bpy.context.view_layer.objects.active=PARTS[0]
    bpy.ops.object.join()
    mesh=bpy.context.object;mesh.name=name
    bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return mesh


def make_rig():
    data=bpy.data.armatures.new("PAN Academy skeleton")
    rig=bpy.data.objects.new("PanRig",data);bpy.context.collection.objects.link(rig)
    bpy.ops.object.select_all(action="DESELECT");rig.select_set(True);bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode="EDIT")
    specs=[("root",(0,0,0),(0,0,.15),None),("hips",(0,0,1.0),(0,0,1.14),"root"),
        ("torso",(0,0,1.14),(0,0,1.53),"hips"),("head",(0,0,1.53),(0,0,1.98),"torso"),
        ("cape",(0,-.09,1.14),(0,-.11,.77),"hips")]
    for sign,side in ((1,"L"),(-1,"R")):
        specs.extend([
            ("upper_arm."+side,(sign*.240,0,1.465),(sign*.338,.011,1.26),"torso"),
            ("forearm."+side,(sign*.338,.011,1.26),(sign*.350,.033,1.025),"upper_arm."+side),
            ("hand."+side,(sign*.350,.033,1.025),(sign*.350,.037,.93),"forearm."+side),
            ("thigh."+side,(sign*.125,0,1.005),(sign*.125,.016,.586),"hips"),
            ("shin."+side,(sign*.125,.016,.586),(sign*.125,0,.13),"thigh."+side),
            ("foot."+side,(sign*.125,0,.13),(sign*.125,.17,.075),"shin."+side),
        ])
    specs.extend([
        ("shield",(.350,.048,1.056),(.350,.048,1.24),"forearm.L"),
        ("socket_shield",(.350,.048,1.056),(.350,.16,1.056),"shield"),
        ("socket_cast",(-.35,.07,.95),(-.35,.21,.95),"hand.R"),
    ])
    specs.extend(FINGERS)
    for name,head,tail,parent in specs:
        bone=data.edit_bones.new(name);bone.head=head;bone.tail=tail
        if parent:bone.parent=data.edit_bones[parent]
        bone.use_deform=not name.startswith("socket_")
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.show_in_front=True
    return rig


def animate(rig):
    durations={"idle":60,"run":24,"attack":18,"block_enter":8,"block_loop":40,"block_hit":8,"block_exit":8,"dash":15,"hurt":12,"death":36}
    rig.animation_data_create()
    for name,duration in durations.items():
        action=bpy.data.actions.new(name);action.use_fake_user=True;rig.animation_data.action=action
        frames=sorted(set([1,round(duration*.25)+1,round(duration*.50)+1,round(duration*.75)+1,duration+1]))
        for frame in frames:
            t=(frame-1)/duration;phase=t*math.tau
            for bone in rig.pose.bones:
                bone.rotation_mode="XYZ";bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
            def rot(bone,x=0,y=0,z=0):rig.pose.bones[bone].rotation_euler=tuple(math.radians(a) for a in (x,y,z))
            if name=="idle":
                rot("torso",x=.6*math.sin(phase));rot("head",z=.6*math.sin(phase))
                rot("upper_arm.R",x=1.0*math.sin(phase))
            elif name=="run":
                stride=math.sin(phase);rot("torso",x=-5,y=2*stride)
                for side,sign in (("L",1),("R",-1)):
                    rot("thigh."+side,x=sign*28*stride)
                    rot("shin."+side,x=max(0,-sign*stride)*33)
                    rot("foot."+side,x=-sign*9*stride)
                    rot("upper_arm."+side,x=-sign*14*stride)
                rig.pose.bones["hips"].location.y=.017*(1-math.cos(phase*2))
            elif name=="attack":
                punch=math.sin(math.pi*t)
                rot("torso",z=-20*punch);rot("head",z=11*punch)
                rot("upper_arm.R",x=76*punch,z=-12*punch);rot("forearm.R",x=18*punch)
                rot("hand.R",x=-12*punch)
            elif name in ("block_enter","block_loop","block_hit","block_exit"):
                amount=t if name=="block_enter" else (1-t if name=="block_exit" else 1)
                recoil=math.sin(math.pi*t) if name=="block_hit" else 0
                rot("upper_arm.L",x=24*amount-7*recoil,z=48*amount)
                rot("forearm.L",x=-4*amount)
                rot("torso",x=4*amount+5*recoil,z=-7*amount)
                rot("head",x=-3*amount,z=7*amount);rot("upper_arm.R",x=12*amount)
            elif name=="dash":
                amount=.65+.35*math.sin(math.pi*t)
                rot("torso",x=-17*amount);rot("head",x=9*amount)
                rot("upper_arm.L",x=29,z=42);rot("forearm.L",x=-4)
                rot("thigh.L",x=-19);rot("thigh.R",x=19);rot("shin.R",x=23)
                rig.pose.bones["hips"].location.y=.035
            elif name=="hurt":
                amount=math.sin(math.pi*t);rot("torso",x=13*amount,z=7*amount);rot("head",x=9*amount)
            elif name=="death":
                amount=min(1,t*1.7);rot("hips",x=83*amount)
                rig.pose.bones["hips"].location.y=-.72*amount
                rot("thigh.L",x=22*amount);rot("thigh.R",x=12*amount);rot("shin.L",x=-15*amount)
                rot("upper_arm.R",z=-24*amount);rot("upper_arm.L",z=13*amount)
            # Individually articulated fingers curl on impact and when holding guard.
            curl=(math.sin(math.pi*t)*38 if name=="attack" else 10 if name.startswith("block") else 3)
            for bone in rig.pose.bones:
                if bone.name.startswith("finger_"):
                    rot(bone.name,x=curl*(.65 if ".01." in bone.name else 1))
            if name in ("block_enter","block_loop","block_hit","block_exit","dash"):
                bpy.context.view_layer.update()
                arm=rig.pose.bones["forearm.L"];arm_rest=rig.data.bones["forearm.L"]
                rest=rig.data.bones["shield"]
                grip=arm.matrix@arm_rest.matrix_local.inverted()@rest.head_local
                rig.pose.bones["shield"].matrix=Matrix.Translation(grip)@rest.matrix_local.to_3x3().to_4x4()
            for bone in rig.pose.bones:
                if bone.name.startswith("socket_"):continue
                bone.keyframe_insert(data_path="rotation_euler",frame=frame,group=bone.name)
                if bone.name in ("hips","shield"):bone.keyframe_insert(data_path="location",frame=frame,group=bone.name)
        track=rig.animation_data.nla_tracks.new();track.name=name
        track.strips.new(name,1,action);track.mute=True
    rig.animation_data.action=None
    for bone in rig.pose.bones:bone.location=(0,0,0);bone.rotation_euler=(0,0,0)
    return [{"name":name,"seconds":duration/30,"loop":name in ("idle","run","block_loop")} for name,duration in durations.items()]


def export_model(asset_id,mesh,rig=None,animations=None):
    bpy.context.scene.frame_set(1)
    bpy.context.scene.frame_start=1;bpy.context.scene.frame_end=61
    bpy.ops.object.select_all(action="DESELECT");mesh.select_set(True)
    if rig:rig.select_set(True)
    bpy.context.view_layer.objects.active=rig or mesh
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/f"{asset_id}.blend"))
    file=EXPORT/f"{asset_id}.glb"
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_selection=True,
        export_yup=True,export_animations=bool(rig),export_animation_mode="ACTIONS",export_anim_slide_to_zero=True,
        export_frame_range=False,export_force_sampling=True,export_skins=bool(rig),export_def_bones=False,
        export_leaf_bone=False,export_cameras=False,export_lights=False,export_image_format="AUTO")
    shutil.copy2(file,MODELS/file.name)
    blob=file.read_bytes();size=struct.unpack_from("<I",blob,12)[0];doc=json.loads(blob[20:20+size])
    names=[a["name"] for a in doc.get("animations",[])]
    assert len(names)==len(animations or []),(asset_id,names)
    assert doc.get("images"),"The sRGB palette must be embedded in GLB"
    mesh.data.calc_loop_triangles()
    record={"id":asset_id,"source":str((SOURCE/f"{asset_id}.blend").relative_to(ROOT)),
        "export":str(file.relative_to(ROOT)),"game":str((MODELS/file.name).relative_to(ROOT)),
        "triangles":len(mesh.data.loop_triangles),"materials":len(doc.get("materials",[])),
        "texture_strategy":"embedded sRGB palette PNG; no COLOR_0 dependency",
        "dimensions_source_xyz":[float(v) for v in mesh.dimensions],"bones":len(rig.data.bones) if rig else 0,
        "source_forward":"+Y","godot_forward":"-Z","origin":"feet center" if rig else "grip",
        "animations":animations or [],"exported_animation_names":names}
    print("ACADEMY_ASSET_READY",asset_id,record["triangles"],record["bones"],names,flush=True)
    return record


def render_view(label,location,target,ortho,resolution=900):
    scene=bpy.context.scene
    for obj in list(scene.objects):
        if obj.type in ("CAMERA","LIGHT"):bpy.data.objects.remove(obj,do_unlink=True)
    scene.render.engine="CYCLES";scene.cycles.device="CPU";scene.cycles.samples=40;scene.cycles.use_denoising=True
    scene.render.resolution_x=resolution;scene.render.resolution_y=resolution;scene.render.resolution_percentage=100
    scene.render.film_transparent=False;scene.render.image_settings.file_format="PNG";scene.render.image_settings.color_mode="RGBA"
    scene.view_settings.view_transform="AgX"
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.13,.16,.19,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.32
    bpy.ops.object.camera_add(location=location)
    camera=bpy.context.object;camera.rotation_euler=(Vector(target)-camera.location).to_track_quat("-Z","Y").to_euler()
    camera.data.type="ORTHO";camera.data.ortho_scale=ortho;scene.camera=camera
    for pos,energy,size,color in [((3,4,5),400,4,(1,.88,.76)),((-3,3,3),260,3,(.72,.86,1)),((1,-3,4),480,3,(.68,.9,1))]:
        bpy.ops.object.light_add(type="AREA",location=pos);light=bpy.context.object
        light.data.energy=energy;light.data.shape="DISK";light.data.size=size;light.data.color=color
        light.rotation_euler=(Vector(target)-light.location).to_track_quat("-Z","Y").to_euler()
    scene.render.filepath=str(QA/f"char_{label}.png")
    bpy.ops.render.render(write_still=True)


def main():
    reset();create_palette()
    make_body();make_face();make_hair();make_shield()
    mesh=join_character("PAN Academy character")
    rig=make_rig();mesh.parent=rig
    mod=mesh.modifiers.new("PAN skeletal deformation","ARMATURE");mod.object=rig
    animations=animate(rig)
    records=[export_model("char_pan",mesh,rig,animations)]
    if not args.skip_render:
        render_view("three_quarter",(3.4,6.8,3.5),(0,0,1.04),2.34,1100)
        render_view("front",(0,7,2.4),(0,0,1.04),2.34,1000)
        render_view("side",(7,.8,2.8),(0,0,1.04),2.34,1000)
        render_view("face",(1.2,6,2.4),(0,.035,1.827),.52,1000)
    reset()
    # The wearable's rear grip is the standalone asset origin.
    make_shield((.060,.100,-.034),None)
    mesh=join_character("PAN Academy angular shield")
    records.append(export_model("shield_pan",mesh))
    (EXPORT/"character-manifest.json").write_text(json.dumps({"generator":"tools/blender/build_academy_character.py",
        "blender_version":bpy.app.version_string,"design":"Original academy PAN, approved concept 01-stylized-heroes.png",
        "assets":records,"notes":["Editable packed palette; no external asset dependency.",
            "Knees and torso use blended weights; fingers have articulated phalange bones.",
            "Loop flags are set in the game; no root-motion displacement.",
            "Stylized procedural character; hand-authored retopology and facial expressions are future polish."]},ensure_ascii=False,indent=2))
    print("ACADEMY_CHARACTER_FINISHED",flush=True)


if __name__=="__main__":main()
