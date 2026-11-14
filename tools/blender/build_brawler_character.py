#!/usr/bin/env python3
"""Original chunky cartoon PAN character; purpose-built brawler proportions.

Blender --background --factory-startup --python tools/blender/build_brawler_character.py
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
SOURCE=ROOT/"art/source/brawler"
EXPORT=ROOT/"art/export/brawler"
MODELS=ROOT/"game/assets/models/brawler"
QA=ROOT/"work/art/brawler"
for path in (SOURCE,EXPORT,MODELS,QA): path.mkdir(parents=True,exist_ok=True)

COLORS={
    "skin":"E6AF82", "skin_light":"F1C496", "skin_shadow":"BC7F5C", "ear":"D8946E",
    "lip":"B9786E", "lip_light":"D39A8A", "mouth":"775052", "ivory":"E8E2D0",
    "shirt_shadow":"D1C8A7", "ceramic":"F4E9C8", "blue":"287BA5", "blue_light":"3D9BC3",
    "blue_dark":"1C496B", "gold":"E5B348", "gold_light":"F5CE6A", "gold_dark":"A7762F",
    "pants":"253B61", "pants_light":"355778", "leather":"203B4F", "leather_light":"35556A",
    "hair":"153B49", "hair_mid":"1E5160", "hair_light":"2B6270", "eye_white":"FFFAE7",
    "iris":"218D91", "iris_light":"38B4AD", "pupil":"122630", "white":"FFFFFF",
    "cyan":"87F5DB", "amber":"EF7657", "sole":"E4D3A5", "stitch":"8CA0AA",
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
    shader.inputs["Roughness"].default_value={"cloth":.67,"metal":.43,"hair":.55,"eye":.32,"glow":.35}[kind]
    shader.inputs["Metallic"].default_value=.22 if kind=="metal" else 0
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
    
    for old_layer in list(mesh.uv_layers): mesh.uv_layers.remove(old_layer)
    layer=mesh.uv_layers.new(name="Palette")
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
    curve=bpy.data.curves.new(name,"CURVE");curve.dimensions="3D";curve.resolution_u=5
    curve.bevel_depth=radius;curve.bevel_resolution=1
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

def join_character(name):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in PARTS:obj.select_set(True)
    bpy.context.view_layer.objects.active=PARTS[0]
    bpy.ops.object.join()
    mesh=bpy.context.object;mesh.name=name
    mesh.data.validate(clean_customdata=False)
    bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return mesh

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
        "texture_strategy":("unique UV with embedded painted palette and baked contact shading" if mesh.data.uv_layers.get("SurfaceBake") else "embedded sRGB palette PNG; no COLOR_0 dependency"),
        "dimensions_source_xyz":[float(v) for v in mesh.dimensions],"bones":len(rig.data.bones) if rig else 0,
        "source_forward":"+Y","godot_forward":"-Z","origin":"feet center" if rig else "grip",
        "animations":animations or [],"exported_animation_names":names}
    print("BRAWLER_ASSET_READY",asset_id,record["triangles"],record["bones"],names,flush=True)
    return record

def render_view(label,location,target,ortho,resolution=900,background=None):
    scene=bpy.context.scene
    for obj in list(scene.objects):
        if obj.type in ("CAMERA","LIGHT"):bpy.data.objects.remove(obj,do_unlink=True)
    scene.render.engine="CYCLES";scene.cycles.device="CPU";scene.cycles.samples=40;scene.cycles.use_denoising=True
    scene.render.resolution_x=resolution;scene.render.resolution_y=resolution;scene.render.resolution_percentage=100
    scene.render.film_transparent=False;scene.render.image_settings.file_format="PNG";scene.render.image_settings.color_mode="RGBA"
    scene.view_settings.view_transform="AgX"
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=background or (.13,.16,.19,1)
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
def make_brawler_head():
    # Broad cheek planes and a square jaw, not an egg or a capsule.
    profile=[(1.448,.103,.110),(1.477,.173,.136),(1.523,.215,.148),
        (1.615,.244,.166),(1.715,.251,.181),(1.802,.249,.180),
        (1.864,.232,.162),(1.904,.195,.131),(1.928,.092,.075)]
    segments=40;verts=[]
    for z,rx,ry in profile:
        for i in range(segments):
            a=i*math.tau/segments;s=math.sin(a);c=math.cos(a)
            x=rx*math.copysign(abs(s)**.78,s)
            y=ry*math.copysign(abs(c)**.62,c)
            verts.append((x,y,z))
    faces=[]
    for j in range(len(profile)-1):
        for i in range(segments):faces.append((j*segments+i,j*segments+(i+1)%segments,(j+1)*segments+(i+1)%segments,(j+1)*segments+i))
    faces.extend([tuple(reversed(range(segments))),tuple((len(profile)-1)*segments+i for i in range(segments))])
    mesh_object("PAN broad cartoon head",verts,faces,"skin","head",subdiv=2)
    for sign in (-1,1):
        x=sign*.095
        contour=[(-.066,.043),(-.032,.064),(.038,.060),(.069,.027),(.059,-.038),(.026,-.057),(-.044,-.048),(-.068,-.018)]
        plate("Large white eye",contour,(x,.174,1.745),.018,"eye_white","head","eye",bevel=.007)
        ellipsoid("Black cartoon pupil",(x-sign*.006,.189,1.743),(.031,.008,.042),"pupil","head","eye",segments=20,rings=12)
        ellipsoid("Single eye highlight",(x-sign*.014,.197,1.761),(.008,.0015,.011),"white","head","eye",segments=12,rings=8)
        # Thick eyebrow wedges give a confident, readable expression.
        brow=[(-.082,.014),(-.065,.045),(.073,.022),(.079,-.013),(.011,-.009)]
        if sign<0:brow=[(-a,b) for a,b in brow]
        plate("Confident eyebrow",brow,(x,.182,1.819),.033,"hair","head","hair",bevel=.009)
        ellipsoid("Cartoon ear",(sign*.253,-.014,1.657),(.048,.043,.082),"skin","head",segments=20,rings=12)
        ellipsoid("Ear inner shape",(sign*.268,.019,1.655),(.020,.013,.039),"ear","head",segments=16,rings=10)
    # A simple sculpted bridge with a broad, deliberately angular nose tip.
    plate("Chunky stylized nose",[(-.033,.042),(.024,.040),(.055,-.014),(.035,-.039),(-.034,-.033),(-.052,-.007)],
          (0,.185,1.678),.084,"skin_light","head",bevel=.015)
    line("Confident smile",[(-.080,.153,1.584),(-.025,.171,1.574),(.041,.171,1.585),(.080,.155,1.603)],
         .006,"mouth","head")
    plate("Smile tooth accent",[(-.029,.007),(.034,.016),(.025,-.002),(-.022,-.008)],(.025,.175,1.588),.010,"eye_white","head",bevel=.003)
    # The haircut consists of one fitted cap and exactly five large sculpted locks.
    verts=[];segments=32;rings=10
    for j in range(rings):
        t=(j+.04)/(rings-1+.04)
        for i in range(segments):
            a=i*math.tau/segments
            polar=t*(1.03+.83*(1-math.cos(a))/2)
            verts.append((.261*math.sin(polar)*math.sin(a),-.027+.207*math.sin(polar)*math.cos(a),1.809+.174*math.cos(polar)))
    faces=[]
    for j in range(rings-1):
        for i in range(segments):faces.append((j*segments+i,j*segments+(i+1)%segments,(j+1)*segments+(i+1)%segments,(j+1)*segments+i))
    mesh_object("Single fitted hair mass",verts,faces,"hair","head","hair",subdiv=1)
    locks=[
        ([(-.21,-.08,1.895),(-.10,-.021,2.064),(.042,.053,2.069),(.187,.085,1.976)],[.065,.105,.102,.009],"hair_mid"),
        ([(-.128,.023,1.919),(-.060,.155,1.990),(.066,.188,1.944),(.100,.200,1.864)],[.067,.092,.078,.007],"hair"),
        ([(.074,-.040,1.938),(.191,.012,1.993),(.250,.089,1.901),(.246,.098,1.805)],[.074,.080,.070,.008],"hair_mid"),
        ([(-.189,-.079,1.908),(-.261,-.001,1.934),(-.280,.084,1.849),(-.246,.101,1.778)],[.069,.076,.062,.007],"hair"),
        ([(-.031,-.163,1.940),(.048,-.126,2.023),(.160,-.065,2.018),(.251,-.007,1.955)],[.062,.085,.067,.007],"hair_mid"),
    ]
    for index,(points,widths,color) in enumerate(locks):
        tube("Large angular hair lock %d"%(index+1),points,widths,color,"head","hair",segments=5,subdiv=1,flat=.64)


def make_brawler_glove(sign,side):
    x=sign*.535
    # Oversized closed glove: connected palm, broad knuckles and a visible thumb.
    loft("Wide wrist cuff "+side,[(x,.048,.963,.110,.105),(x,.046,1.015,.127,.117),
        (x,.043,1.049,.120,.108)],"gold","hand."+side,segments=20,subdiv=1,kind="metal")
    rounded("Big glove palm "+side,(x,.060,.884),(.242,.219,.239),"blue_dark","hand."+side,bevel=.052)
    rounded("Cream glove back "+side,(x,.167,.904),(.211,.067,.160),"ceramic","hand."+side,bevel=.036)
    for i in range(4):
        fx=x+(i-1.5)*.049
        rounded("Large simplified knuckle "+side,(fx,.153,.811),(.057,.104,.095),"ceramic","hand."+side,bevel=.024)
    # The thumb overlaps the palm instead of floating as a disconnected digit.
    tube("Oversized glove thumb "+side,[(x-sign*.091,.081,.947),(x-sign*.148,.129,.903),(x-sign*.137,.155,.860)],
         [.052,.057,.033],"blue_dark","hand."+side,segments=12,subdiv=1,flat=.95)
    rounded("Glove cyan charge badge "+side,(x,.208,.924),(.075,.012,.036),"cyan","hand."+side,"glow",bevel=.010)


def make_brawler_boot(sign,side):
    x=sign*.184
    rounded("Thick boot sole "+side,(x,.072,.044),(.317,.475,.088),"sole","foot."+side,bevel=.025)
    rounded("Boot dark lower band "+side,(x,.066,.100),(.312,.457,.074),"blue_dark","foot."+side,bevel=.030)
    rounded("Large squared boot toe "+side,(x,.157,.169),(.304,.279,.194),"leather","foot."+side,bevel=.057)
    loft("Broad boot upper "+side,[(x,-.015,.132,.131,.128),(x,-.010,.200,.141,.138),
        (x,-.011,.308,.132,.126),(x,-.014,.376,.137,.126),(x,-.014,.392,.127,.116)],
        "blue_dark","shin."+side,segments=20,subdiv=1)
    rounded("One chunky boot strap "+side,(x,.116,.301),(.246,.050,.082),"blue_light","shin."+side,bevel=.020)
    rounded("Big boot buckle "+side,(x+sign*.052,.148,.301),(.074,.023,.071),"gold","shin."+side,"metal",bevel=.012)


def make_brawler_body():
    # Tapered, fully formed torso: broad shoulders, a clear waist and hips.
    torso=[(0,0,.934,.231,.131),(0,0,1.004,.242,.144),(0,0,1.119,.291,.174),
        (0,-.006,1.268,.370,.184),(0,-.008,1.346,.388,.158),(0,-.008,1.385,.256,.137)]
    loft("Broad tapered blue jacket",torso,"blue",segments=28,subdiv=2,
         weights=mix_weight("hips","torso",.93,1.11))
    # A large cream opening, free of tiny seams and fabric texture.
    # A curved inset follows the chest; a single non-planar n-gon would let the
    # blue torso poke through the middle of the cream panel when triangulated.
    shirt_rows=[(.996,.102,.149,.163),(1.102,.143,.180,.198),
                (1.251,.176,.191,.213),(1.363,.157,.158,.184)]
    verts=[]
    for z,width,edge_y,center_y in shirt_rows:
        for t in (-1,-.5,0,.5,1):
            verts.append((t*width,edge_y+(center_y-edge_y)*(1-t*t),z))
    faces=[(row*5+col,row*5+col+1,(row+1)*5+col+1,(row+1)*5+col)
           for row in range(3) for col in range(4)]
    shirt=mesh_object("Curved cream shirt opening",verts,faces,"ceramic","torso")
    bpy.context.view_layer.objects.active=shirt
    modifier=shirt.modifiers.new("Inset thickness","SOLIDIFY");modifier.thickness=.010
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    panel("Left broad lapel",[(-.205,.176,1.382),(-.132,.207,1.371),(-.117,.228,1.205),(-.186,.226,1.235),(-.254,.193,1.329)],
        "blue_dark","torso",thickness=.018)
    panel("Right broad lapel",[(.205,.176,1.382),(.132,.207,1.371),(.117,.228,1.205),(.186,.226,1.235),(.254,.193,1.329)],
        "blue_dark","torso",thickness=.018)
    loft("Short strong neck",[(0,-.004,1.349,.133,.102),(0,-.004,1.421,.122,.100),(0,-.006,1.50,.120,.100)],
        "skin","head",segments=24,subdiv=1)
    loft("Coral scarf collar",[(0,0,1.358,.162,.119),(0,0,1.374,.174,.129),
        (0,0,1.433,.167,.123),(0,0,1.450,.145,.109)],"amber","torso",segments=24,subdiv=1)
    plate("Coral scarf front knot",[(-.062,.048),(.066,.036),(.076,-.022),(0,-.066),(-.074,-.026)],
          (0,.211,1.374),.054,"amber","torso",bevel=.013)
    panel("Coral scarf broad tail",[(-.067,.229,1.352),(.018,.248,1.334),(.053,.260,1.196),(-.026,.255,1.154),(-.076,.246,1.257)],
          "amber","torso",thickness=.020)
    loft("Broad pants hip",[(0,0,.798,.236,.152),(0,0,.865,.260,.156),(0,0,.954,.240,.144)],
         "pants","hips",segments=24,subdiv=1)
    loft("Wide utility belt",[(0,0,.933,.247,.149),(0,0,.948,.253,.154),
        (0,0,.987,.250,.151),(0,0,.997,.240,.144)],"blue_dark","hips",segments=24,subdiv=1)
    rounded("Large square belt buckle",(0,.171,.965),(.135,.045,.108),"gold","hips","metal",bevel=.018)
    plate("Buckle split bolt",[(-.012,.035),(.024,.035),(.004,.004),(.023,-.005),(-.022,-.041),(-.007,-.005),(-.025,.004)],
          (0,.199,.965),.013,"blue_dark","hips",bevel=.002)
    for sign,side in ((1,"L"),(-1,"R")):
        tube("Large short jacket sleeve "+side,[(sign*.326,-.002,1.311),(sign*.408,.001,1.278),(sign*.465,.009,1.156)],
             [.147,.159,.130],"blue","upper_arm."+side,segments=20,subdiv=2)
        tube("Cream sleeve cuff "+side,[(sign*.453,.009,1.192),(sign*.466,.011,1.146)],
             [.139,.133],"ceramic","upper_arm."+side,segments=20,subdiv=1)
        tube("Thick forearm "+side,[(sign*.471,.010,1.181),(sign*.519,.038,1.095),(sign*.535,.048,1.017)],
             [.107,.114,.090],"skin","forearm."+side,segments=20,subdiv=1)
        make_brawler_glove(sign,side)
        x=sign*.184
        loft("Short sturdy trousers "+side,[(x,0,.342,.109,.105),(x,-.003,.408,.115,.117),
             (x,0,.500,.124,.121),(x,0,.572,.141,.132),(x,-.004,.713,.154,.141),
             (x,-.010,.841,.163,.143),(sign*.158,-.006,.905,.147,.137)],
             "pants",segments=24,subdiv=1,weights=mix_weight("shin."+side,"thigh."+side,.47,.61))
        # Just one broad knee shape, giving the leg a bend and clear mass.
        rounded("Big knee guard "+side,(x,.122,.530),(.198,.050,.155),"pants_light","shin."+side,bevel=.035)
        make_brawler_boot(sign,side)


def make_brawler_shield(center=(.615,.177,1.03),bone="shield"):
    x,y,z=center
    contour=[(-.312,.429),(-.223,.574),(.220,.574),(.322,.431),(.304,-.296),(.011,-.590),(-.304,-.296)]
    plate("Wide chunky gold shield frame",contour,center,.129,"gold",bone,"metal",bevel=.025)
    plate("Shield inset dark rim",[(a*.853,b*.885) for a,b in contour],(x,y+.067,z),.029,"blue_dark",bone,bevel=.014)
    plate("Broad turquoise shield face",[(a*.794,b*.830) for a,b in contour],(x,y+.090,z),.030,"iris",bone,bevel=.018)
    panel("Shield broad upper plane",[(x-.208,y+.108,z+.355),(x-.151,y+.112,z+.455),
         (x+.153,y+.112,z+.455),(x+.209,y+.108,z+.355),(x+.208,y+.110,z+.165),(x-.208,y+.110,z+.165)],
         "iris_light",bone,thickness=.007)
    # Original forked conduction emblem: a bold trunk with two separate branches.
    plate("Fork emblem trunk",[(-.027,.282),(.047,.160),(.006,.039),(.083,-.071),
         (-.061,-.347),(-.024,-.082),(-.084,.032),(-.042,.166)],
         (x,y+.121,z),.020,"cyan",bone,"glow",bevel=.007)
    plate("Fork emblem left branch",[(-.028,.171),(-.187,.328),(-.196,.212),(-.064,.040)],
         (x,y+.122,z),.018,"ceramic",bone,bevel=.008)
    plate("Fork emblem right branch",[(.020,.153),(.181,.332),(.180,.202),(.051,.009)],
         (x,y+.122,z),.018,"ceramic",bone,bevel=.008)
    for sign in (-1,1):
        rounded("Chunky gold shield rivet",(x+sign*.240,y+.093,z+.351),(.052,.032,.058),"gold_light",bone,"metal",bevel=.010)
    line("Shield back grip",[(x-.080,y-.085,z-.045),(x-.080,y-.126,z+.011),(x-.080,y-.085,z+.094)],
         .032,"leather",bone)
    rounded("Shield arm brace",(x-.075,y-.068,z+.173),(.240,.048,.087),"blue_dark",bone,bevel=.020)


def make_brawler_rig():
    data=bpy.data.armatures.new("PAN Brawler skeleton")
    rig=bpy.data.objects.new("PanRig",data);bpy.context.collection.objects.link(rig)
    bpy.ops.object.select_all(action="DESELECT");rig.select_set(True);bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode="EDIT")
    specs=[("root",(0,0,0),(0,0,.15),None),("hips",(0,0,.889),(0,0,1.040),"root"),
        ("torso",(0,0,1.040),(0,0,1.371),"hips"),("head",(0,0,1.371),(0,0,1.95),"torso"),
        ("cape",(0,-.1,1.13),(0,-.1,.82),"hips")]
    for sign,side in ((1,"L"),(-1,"R")):
        specs.extend([
            ("upper_arm."+side,(sign*.330,0,1.320),(sign*.471,.010,1.170),"torso"),
            ("forearm."+side,(sign*.471,.010,1.170),(sign*.535,.048,1.017),"upper_arm."+side),
            ("hand."+side,(sign*.535,.048,1.017),(sign*.535,.060,.841),"forearm."+side),
            ("thigh."+side,(sign*.184,0,.872),(sign*.184,0,.530),"hips"),
            ("shin."+side,(sign*.184,0,.530),(sign*.184,-.008,.157),"thigh."+side),
            ("foot."+side,(sign*.184,-.008,.157),(sign*.184,.196,.113),"shin."+side),
        ])
    specs.extend([("shield",(.535,.051,1.041),(.535,.051,1.211),"forearm.L"),
        ("socket_shield",(.535,.051,1.041),(.535,.171,1.041),"shield"),
        ("socket_cast",(-.535,.168,.910),(-.535,.300,.910),"hand.R")])
    for name,head,tail,parent in specs:
        bone=data.edit_bones.new(name);bone.head=head;bone.tail=tail
        if parent:bone.parent=data.edit_bones[parent]
        bone.use_deform=not name.startswith("socket_")
    bpy.ops.object.mode_set(mode="OBJECT");rig.show_in_front=True
    return rig


def animate_brawler(rig):
    durations={"idle":60,"run":24,"attack":18,"block_enter":8,"block_loop":40,"block_hit":8,"block_exit":8,"dash":15,"hurt":12,"death":36}
    rig.animation_data_create()
    for name,duration in durations.items():
        action=bpy.data.actions.new(name);action.use_fake_user=True;rig.animation_data.action=action
        frames=sorted(set([1,round(duration*.25)+1,round(duration*.5)+1,round(duration*.75)+1,duration+1]))
        for frame in frames:
            t=(frame-1)/duration;phase=t*math.tau
            for bone in rig.pose.bones:
                bone.rotation_mode="XYZ";bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
            def rot(bone,x=0,y=0,z=0):rig.pose.bones[bone].rotation_euler=tuple(math.radians(a) for a in (x,y,z))
            if name=="idle":
                rot("torso",x=1.0*math.sin(phase));rot("head",z=.9*math.sin(phase));rot("upper_arm.R",x=1.5*math.sin(phase))
            elif name=="run":
                stride=math.sin(phase);rot("torso",x=-5,y=3*stride);rot("head",z=-2*stride)
                for side,sign in (("L",1),("R",-1)):
                    rot("thigh."+side,x=sign*29*stride);rot("shin."+side,x=max(0,-sign*stride)*36)
                    rot("foot."+side,x=-sign*10*stride);rot("upper_arm."+side,x=-sign*20*stride)
                rig.pose.bones["hips"].location.y=.016*(1-math.cos(phase*2))
            elif name=="attack":
                punch=math.sin(math.pi*t);rot("torso",z=-24*punch);rot("head",z=13*punch)
                rot("upper_arm.R",x=87*punch,z=-12*punch);rot("forearm.R",x=16*punch);rot("hand.R",x=-12*punch)
            elif name in ("block_enter","block_loop","block_hit","block_exit"):
                amount=t if name=="block_enter" else (1-t if name=="block_exit" else 1)
                recoil=math.sin(math.pi*t) if name=="block_hit" else 0
                rot("upper_arm.L",x=24*amount-9*recoil,z=56*amount);rot("forearm.L",x=-4*amount)
                rot("torso",x=4*amount+6*recoil,z=-8*amount);rot("head",x=-3*amount,z=8*amount)
                rot("upper_arm.R",x=18*amount)
            elif name=="dash":
                a=.7+.3*math.sin(math.pi*t);rot("torso",x=-20*a);rot("head",x=12*a)
                rot("upper_arm.L",x=30,z=48);rot("forearm.L",x=-4)
                rot("thigh.L",x=-19);rot("thigh.R",x=20);rot("shin.R",x=23)
                rig.pose.bones["hips"].location.y=.048
            elif name=="hurt":
                a=math.sin(math.pi*t);rot("torso",x=15*a,z=8*a);rot("head",x=9*a)
            elif name=="death":
                a=min(1,t*1.7);rot("hips",x=84*a)
                # Delay the hip drop until the legs rotate clear of the floor.
                rig.pose.bones["hips"].location.y=-.56*a**3
                rot("thigh.L",x=22*a);rot("thigh.R",x=12*a);rot("shin.L",x=-15*a)
                rot("upper_arm.R",z=-24*a);rot("upper_arm.L",z=13*a)
            if name in ("block_enter","block_loop","block_hit","block_exit","dash"):
                bpy.context.view_layer.update()
                arm=rig.pose.bones["forearm.L"];restarm=rig.data.bones["forearm.L"];rest=rig.data.bones["shield"]
                grip=arm.matrix@restarm.matrix_local.inverted()@rest.head_local
                rig.pose.bones["shield"].matrix=Matrix.Translation(grip)@rest.matrix_local.to_3x3().to_4x4()
                # Keep the oversized closed glove aligned behind the shield,
                # while its wrist remains attached to the animated forearm.
                hand_rest=rig.data.bones["hand.L"]
                wrist=arm.matrix@restarm.matrix_local.inverted()@hand_rest.head_local
                rig.pose.bones["hand.L"].matrix=Matrix.Translation(wrist)@hand_rest.matrix_local.to_3x3().to_4x4()
            for bone in rig.pose.bones:
                if bone.name.startswith("socket_"):continue
                bone.keyframe_insert(data_path="rotation_euler",frame=frame,group=bone.name)
                if bone.name in ("hips","shield","hand.L"):bone.keyframe_insert(data_path="location",frame=frame,group=bone.name)
        if name=="death":
            # Bake clearance at each exported frame. The large boot heels can
            # dip below ground between the broad pose keys even with a delayed
            # hip drop; lift only the pelvis, leaving the gameplay root fixed.
            character=next(child for child in rig.children if child.type=="MESH")
            for sample_frame in range(1,duration+2):
                bpy.context.scene.frame_set(sample_frame)
                bpy.context.view_layer.update()
                posed=character.evaluated_get(bpy.context.evaluated_depsgraph_get())
                lowest=min(vertex.co.z for vertex in posed.data.vertices)
                if lowest<.001:
                    rig.pose.bones["hips"].location.y+=.001-lowest
                rig.pose.bones["hips"].keyframe_insert(data_path="location",frame=sample_frame,group="hips")
        track=rig.animation_data.nla_tracks.new();track.name=name;track.strips.new(name,1,action);track.mute=True
    rig.animation_data.action=None
    for bone in rig.pose.bones:bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
    return [{"name":name,"seconds":duration/30,"loop":name in ("idle","run","block_loop")} for name,duration in durations.items()]


def main():
    reset();create_palette()
    make_brawler_body();make_brawler_head();make_brawler_shield()
    mesh=join_character("PAN Brawler cartoon character")
    rig=make_brawler_rig();mesh.parent=rig
    modifier=mesh.modifiers.new("PAN cartoon skeleton","ARMATURE");modifier.object=rig
    animations=animate_brawler(rig)
    records=[export_model("char_pan",mesh,rig,animations)]
    if not args.skip_render:
        render_view("three_quarter",(3.8,7.2,3.6),(0,0,1.04),2.42,1050)
        render_view("front",(0,7.8,2.5),(0,0,1.04),2.42,1000)
        render_view("side",(7.8,1.0,3.1),(0,0,1.04),2.42,900)
        render_view("face",(1.0,7.2,2.8),(0,.03,1.74),.78,950)
        render_view("portrait",(1.4,7.2,2.2),(0,.02,1.69),1.14,1024,
                    background=(.036,.055,.110,1))
    reset();make_brawler_shield((.080,.126,-.011),None)
    mesh=join_character("PAN Brawler wide conductor shield")
    records.append(export_model("shield_pan",mesh))
    (EXPORT/"char-brawler-manifest.json").write_text(json.dumps({"generator":"tools/blender/build_brawler_character.py",
        "blender_version":bpy.app.version_string,"design":"Original PAN; chunky cartoon shape language with approximately 3.2 head proportions",
        "head_including_hair_m":.68,"palette":"cyan blue jacket, cream insert, coral collar, deep blue pants, gold-rim turquoise shield",
        "assets":records,"notes":["Five large hair locks; white eyes, black pupils, thick brows; enlarged closed gloves and thick boots.",
        "All primitives have the same Palette UV layer; packed sRGB texture avoids vertex-color renderer differences.",
        "Torso and knee blending; shield articulation follows its grip; in-place animation without root displacement."]},ensure_ascii=False,indent=2))
    print("BRAWLER_CHARACTER_FINISHED",flush=True)


if __name__=="__main__":main()
