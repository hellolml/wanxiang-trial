#!/usr/bin/env python3
"""Original v0.5 crystal pickup, short-blade scout and goggled ember gunner.

Blender --background --factory-startup --python tools/blender/build_courtyard_npcs.py
Accepts --output-root / --skip-render. Old characters and artifacts are untouched.
NPCs use a single palette-textured skinned mesh, 14 semantic bones and five clips.
"""
import importlib.util
import json
import math
import shutil
import struct
from contextlib import contextmanager
from pathlib import Path

import bpy
from mathutils import Vector

spec = importlib.util.spec_from_file_location("npc_art_helpers", Path(__file__).with_name("build_brawler_artifacts.py"))
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)
b.QA = b.ROOT / "work/art/brawler/npcs"
b.QA.mkdir(parents=True, exist_ok=True)
b.COLORS["ivory"] = "E4AD82"  # warm skin; isolated NPC palette, not an old asset edit
b.COLORS["cyan"] = "FFF1D7"   # eye whites and blade highlights


@contextmanager
def part(bone):
    start = len(b.PARTS)
    yield
    for obj in b.PARTS[start:]:
        group = obj.vertex_groups.new(name=bone)
        group.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def loft(name, sections, color, sides=16, smooth=True):
    vertices = []
    for x, y, z, rx, ry in sections:
        for i in range(sides):
            a = math.tau * i / sides
            vertices.append((x + rx * math.sin(a), y + ry * math.cos(a), z))
    faces = [tuple(reversed(range(sides)))]
    for row in range(len(sections) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((row * sides + i, row * sides + j, (row + 1) * sides + j, (row + 1) * sides + i))
    faces.append(tuple((len(sections) - 1) * sides + i for i in range(sides)))
    return b.mesh_part(name, vertices, faces, color, smooth=smooth)


def orb(name, center, scale, color, kind="enamel", rotation=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, location=center)
    obj = bpy.context.object
    obj.scale = scale
    if rotation:
        obj.rotation_euler = rotation
    return b.finish(obj, name, color, kind, smooth=True)


def cylinder(name, center, radius, depth, color, kind="metal", axis="Z", vertices=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=center)
    obj = bpy.context.object
    if axis == "Y":
        obj.rotation_euler.x = math.pi / 2
    return b.finish(obj, name, color, kind, bevel=.008)


def glove(sign, z, bone, gunner=False):
    x = sign * (.43 if not gunner else .48)
    y = .025 if not gunner else .10
    with part(bone):
        b.box("Broad glove %s" % sign, (x, y, z), (.18, .18, .17), "coral" if not gunner else "navy", bevel=.043)
        orb("Thumb %s" % sign, (x - sign * .079, y + .059, z + .018), (.056, .067, .075), "coral_light" if not gunner else "purple_dark")
        for i in range(3):
            b.box("Glove finger %s %d" % (sign, i), (x + (i - 1) * .044, y + .085, z - .033), (.044, .038, .083), "coral_light" if not gunner else "blue", bevel=.012)


def boots_and_legs(gunner=False):
    hip = .69 if gunner else .60
    knee = .37 if gunner else .32
    for sign, side in [(1, "L"), (-1, "R")]:
        x = sign * (.155 if gunner else .135)
        with part("thigh." + side):
            loft("Short trouser thigh " + side, [(x, 0, knee-.02, .105, .105), (x, 0, knee+.11, .123, .12), (x, 0, hip+.04, .13, .125)], "purple_dark" if gunner else "navy")
        with part("shin." + side):
            loft("Boot shaft " + side, [(x, -.005, .14, .092, .095), (x, -.005, knee+.025, .104, .103)], "navy")
            b.box("Broad knee pad " + side, (x, .102, knee), (.17, .065, .14), "gold" if gunner else "teal", bevel=.027)
        with part("foot." + side):
            b.box("Thick flat sole " + side, (x, .063, .035), (.215, .34, .07), "orange", bevel=.014)
            b.box("Rounded boot toe " + side, (x, .075, .112), (.208, .33, .15), "navy", bevel=.045)
            b.box("Boot front seam " + side, (x, .231, .09), (.18, .025, .06), "teal_dark" if not gunner else "purple", bevel=.010)


def face(base, gunner=False):
    # Broad jaw, cheek planes, nose, mouth and separate ears keep it human.
    with part("head"):
        loft("Rounded square face", [(0, .016, base, .092, .086), (0, .025, base+.047, .15, .133),
             (0, .015, base+.18, .207, .169), (0, .002, base+.31, .198, .163),
             (0, -.003, base+.40, .13, .125)], "ivory", sides=20)
        for sign in [-1, 1]:
            orb("Separate ear %s" % sign, (sign * .206, .004, base+.22), (.054, .044, .087), "ivory")
            orb("Ear inner %s" % sign, (sign * .228, .038, base+.22), (.025, .011, .052), "coral_light")
        b.box("Simple sculpted nose", (0, .192, base+.164), (.095, .088, .086), "ivory", bevel=.025)
        if not gunner:
            for sign in [-1, 1]:
                orb("Clear eye white %s" % sign, (sign*.084, .165, base+.25), (.070, .022, .071), "cyan")
                orb("Dark eye pupil %s" % sign, (sign*.079, .184, base+.25), (.028, .011, .042), "navy")
                b.box("Bold slanted brow %s" % sign, (sign*.085, .17, base+.32), (.143, .032, .035), "navy", bevel=.008, rotation=(0, sign*-.13, 0))
        b.plate("Confident grin", [(-.078, .0), (-.035, -.025), (.065, -.015), (.080, .011)], (0, .162, base+.082), .023, "navy", bevel=.005)
        if not gunner:
            b.plate("Single grin tooth", [(-.030, .001), (-.025, -.016), (.012, -.017), (.015, .002)], (0, .176, base+.084), .008, "cyan", bevel=.002)
        else:
            b.plate("Left moustache wedge", [(-.08, .0), (-.03, .031), (.005, .0), (-.033, -.010)], (-.02, .182, base+.096), .025, "navy", bevel=.008)
            b.plate("Right moustache wedge", [(.08, .0), (.03, .031), (-.005, .0), (.033, -.010)], (.02, .182, base+.096), .025, "navy", bevel=.008)


def build_scout():
    boots_and_legs()
    with part("hips"):
        loft("Scout compact hips", [(0, 0, .51, .19, .12), (0, 0, .66, .207, .128)], "navy")
        loft("Wide orange sash", [(0, 0, .63, .211, .134), (0, 0, .725, .203, .13)], "orange")
        b.box("Sash brass buckle", (0, .148, .681), (.105, .048, .079), "gold", "metal", .012)
    with part("torso"):
        loft("Tapered plum brigand vest", [(0, 0, .70, .188, .125), (0, 0, .85, .245, .16), (0, 0, 1.00, .284, .165), (0, 0, 1.065, .206, .132)], "purple")
        b.plate("Cream broad chest insert", [(-.07, -.14), (.06, -.14), (.075, .12), (-.075, .12)], (0, .16, .889), .043, "cyan", bevel=.016)
        b.plate("Teal diagonal bandolier", [(-.21, -.15), (-.12, -.18), (.205, .125), (.148, .165)], (0, .195, .86), .052, "teal_dark", bevel=.010)
        cylinder("Visible neck", (0, 0, 1.11), .097, .14, "ivory", "enamel")
        for sign in [-1, 1]:
            orb("Teal shoulder cap %s" % sign, (sign * .275, -.01, .994), (.119, .133, .12), "teal")
    for sign, side in [(1, "L"), (-1, "R")]:
        with part("upper_arm." + side):
            b.tube("Short exposed arm " + side, [(sign*.29, -.01, .976), (sign*.34, -.008, .865), (sign*.397, .007, .778)], .090, "ivory", "enamel", 12)
        with part("forearm." + side):
            b.tube("Forearm " + side, [(sign*.395, .007, .795), (sign*.432, .018, .685)], .082, "ivory", "enamel", 12)
            b.box("Cuff " + side, (sign*.427, .02, .681), (.183, .164, .081), "teal_dark", bevel=.018)
        glove(sign, .606, "forearm." + side)
    with part("forearm.R"):
        b.box("Dagger wrapped grip", (-.443, .104, .64), (.08, .072, .23), "navy", bevel=.014)
        b.box("Dagger gold guard", (-.443, .109, .769), (.226, .103, .045), "gold", "metal", .012)
        b.plate("Broad curved short blade", [(-.075, .01), (-.079, .22), (.065, .38), (.048, .16), (.057, .01)], (-.443, .108, .782), .061, "blue_light", "metal", .009)
        b.plate("Blade polished bevel", [(-.07, .04), (-.067, .218), (.055, .362), (.025, .186)], (-.443, .144, .782), .012, "cyan", "metal", .003)
    face(1.155)
    with part("head"):
        # A compact angular hood with an open face, not the hero's sculpted hair.
        loft("Teal hood back", [(0, -.053, 1.28, .215, .156), (0, -.074, 1.42, .242, .183), (0, -.083, 1.54, .225, .183),
             (-.045, -.094, 1.645, .065, .085)], "teal_dark", sides=16)
        for sign in [-1, 1]:
            b.tube("Hood face border %s" % sign, [(sign*.175, .075, 1.245), (sign*.214, .095, 1.37), (sign*.196, .095, 1.514), (sign*.12, .054, 1.579)], .045, "teal", "enamel", 10)
        b.plate("Hood forehead chevron", [(-.17, .0), (-.083, .081), (.074, .077), (.17, .0), (.025, -.042)], (0, .121, 1.50), .056, "teal", bevel=.012)
        b.plate("Short hood tail", [(-.08, .0), (-.155, -.11), (-.1, -.24), (.03, -.14), (.065, .0)], (0, -.209, 1.26), .055, "teal_dark", bevel=.012)


def build_gunner():
    boots_and_legs(True)
    with part("hips"):
        loft("Gunner wide hips", [(0, 0, .61, .206, .136), (0, 0, .78, .231, .15)], "purple_dark")
        loft("Dark utility belt", [(0, 0, .731, .237, .154), (0, 0, .808, .237, .15)], "navy")
        b.box("Gunner square buckle", (0, .168, .77), (.139, .052, .086), "gold", "metal", .018)
    with part("torso"):
        loft("Coral padded bombardier coat", [(0, 0, .784, .22, .14), (0, 0, .94, .282, .194), (0, 0, 1.115, .313, .194), (0, 0, 1.20, .218, .146)], "coral")
        cylinder("Gunner neck", (0, 0, 1.239), .104, .14, "ivory", "enamel")
        b.box("Wide coat breast panel", (0, .191, 1.014), (.284, .054, .27), "orange", bevel=.043)
        b.box("Gold chest latch", (0, .223, 1.043), (.084, .032, .12), "gold_light", "metal", .016)
        for sign in [-1, 1]:
            b.box("Shoulder harness %s" % sign, (sign*.237, .126, 1.104), (.076, .092, .257), "navy", bevel=.02, rotation=(0, sign*-.2, 0))
            cylinder("Backpack fuel tank %s" % sign, (sign*.142, -.225, .994), .108, .43, "purple", "enamel")
            cylinder("Tank brass top %s" % sign, (sign*.142, -.225, 1.211), .093, .043, "gold", "metal")
    for sign, side in [(1, "L"), (-1, "R")]:
        with part("upper_arm." + side):
            b.tube("Padded gunner sleeve " + side, [(sign*.304, 0, 1.141), (sign*.373, .029, 1.025), (sign*.435, .077, .954)], .121, "coral", "enamel", 12)
            b.box("Gold shoulder guard " + side, (sign*.32, -.005, 1.138), (.197, .244, .119), "gold", "metal", .032)
        with part("forearm." + side):
            b.tube("Gunner cuff " + side, [(sign*.431, .075, .976), (sign*.478, .107, .870)], .102, "navy", "enamel", 12)
        glove(sign, .805, "forearm." + side, True)
    with part("forearm.R"):
        # A chunky front-facing launcher with visible dark muzzle and ember bore.
        b.box("Launcher rear receiver", (-.485, .135, .987), (.276, .25, .235), "navy", bevel=.04)
        cylinder("Launcher coral barrel", (-.485, .325, .987), .148, .33, "coral", "enamel", axis="Y")
        cylinder("Launcher gold muzzle rim", (-.485, .505, .987), .176, .085, "gold", "metal", axis="Y")
        cylinder("Dark recessed muzzle", (-.485, .554, .987), .128, .022, "navy", "enamel", axis="Y")
        cylinder("Orange ember bore", (-.485, .568, .987), .074, .012, "orange", "core", axis="Y")
        b.box("Launcher rear grip", (-.485, .11, .832), (.114, .146, .206), "navy", bevel=.023)
        b.box("Gold aiming sight", (-.485, .18, 1.13), (.066, .111, .061), "gold_light", "metal", .012)
    face(1.267, True)
    with part("head"):
        loft("Coral pilot turban", [(0, -.021, 1.545, .226, .18), (0, -.042, 1.70, .246, .21),
             (0, -.052, 1.799, .18, .171), (0, -.05, 1.85, .081, .071)], "coral", sides=20)
        loft("Broad navy turban band", [(0, -.02, 1.592, .245, .203), (0, -.02, 1.672, .255, .21)], "navy", sides=20)
        b.box("Broad forward cap brim", (0, .175, 1.648), (.58, .36, .068), "navy", bevel=.032)
        b.box("Goggle strap", (0, .173, 1.516), (.466, .065, .124), "purple_dark", bevel=.025)
        for sign in [-1, 1]:
            b.box("Golden oversized goggle %s" % sign, (sign*.105, .21, 1.527), (.197, .106, .151), "gold", "metal", .034)
            b.box("Blue goggle glass %s" % sign, (sign*.105, .270, 1.527), (.144, .03, .108), "blue_light", "enamel", .026)
            b.box("Dark goggle pupil %s" % sign, (sign*.108, .291, 1.52), (.052, .013, .047), "navy", bevel=.010)
        b.box("Goggle bridge", (0, .263, 1.531), (.077, .058, .039), "gold_light", "metal", .008)
        b.plate("Turban side knot", [(-.11, .01), (-.16, .095), (-.065, .15), (.04, .09), (.10, -.015)], (.177, -.119, 1.68), .118, "coral_light", bevel=.022)


def build_shard():
    for i, (x, y, height, radius, tilt) in enumerate([(0, 0, .52, .087, 0), (-.13, .025, .33, .061, -.30), (.12, .035, .37, .065, .28), (.034, -.12, .26, .052, .13)]):
        sections = [(0, 0, .04, radius*.48, radius*.48), (0, 0, height*.60, radius, radius), (0, 0, height*.76, radius*.84, radius*.84), (0, 0, height, 0.001, 0.001)]
        obj = loft("Spirit crystal cluster %d" % i, sections, "blue_light", sides=6, smooth=False)
        obj.location = (x, y, 0)
        obj.rotation_euler.y = tilt
        layer = obj.data.uv_layers["Palette"]
        for polygon in obj.data.polygons:
            color = ["blue", "blue_light", "mint"][polygon.index % 3]
            index = list(b.COLORS).index(color)
            for loop in polygon.loop_indices:
                layer.data[loop].uv = ((index%4+.5)/4, (index//4+.5)/4)
    bpy.ops.mesh.primitive_torus_add(major_segments=24, minor_segments=6, major_radius=.17, minor_radius=.026, location=(0,0,.032))
    b.finish(bpy.context.object, "Small golden spirit cradle", "gold", "metal", smooth=True)
    for sign in [-1,1]:
        b.box("Gold crystal clasp %d" % sign, (sign*.15, .015, .094), (.066, .075, .16), "gold", "metal", .014, rotation=(0,sign*-.25,0))


def join_mesh(asset_id):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in b.PARTS:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = b.PARTS[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = asset_id + "Mesh"
    bpy.context.scene.cursor.location = (0,0,0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    obj.data.validate(clean_customdata=False)
    return obj


def create_rig(gunner):
    hip, torso, shoulder, neck = (.70,.85,1.14,1.235) if gunner else (.61,.76,.985,1.11)
    specs = [("root",(0,0,0),(0,0,.10),None), ("hips",(0,0,hip),(0,0,torso),"root"),
             ("torso",(0,0,torso),(0,0,neck),"hips"), ("head",(0,0,neck),(0,0,neck+.5),"torso")]
    for sign, side in [(1,"L"),(-1,"R")]:
        arm = (sign*(.304 if gunner else .29),0,shoulder)
        elbow = (sign*(.431 if gunner else .395),.075 if gunner else .007,.976 if gunner else .795)
        wrist = (sign*(.478 if gunner else .432),.107 if gunner else .018,.80 if gunner else .606)
        x = sign*(.155 if gunner else .135)
        knee = .37 if gunner else .32
        specs += [("upper_arm."+side,arm,elbow,"torso"), ("forearm."+side,elbow,wrist,"upper_arm."+side),
                  ("thigh."+side,(x,0,hip),(x,0,knee),"hips"), ("shin."+side,(x,0,knee),(x,0,.14),"thigh."+side),
                  ("foot."+side,(x,0,.14),(x,.20,.10),"shin."+side)]
    data=bpy.data.armatures.new("Courtyard NPC Skeleton")
    rig=bpy.data.objects.new("GunnerRig" if gunner else "ScoutRig",data)
    bpy.context.collection.objects.link(rig)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True);bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name,head,tail,parent in specs:
        bone=data.edit_bones.new(name);bone.head=head;bone.tail=tail
        if parent:bone.parent=data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.show_in_front=True
    return rig


def animate(rig, mesh, gunner):
    durations={"idle":48,"run":24,"attack":18,"hurt":10,"death":30}
    rig.animation_data_create()
    for name,duration in durations.items():
        action=bpy.data.actions.new(name);action.use_fake_user=True;rig.animation_data.action=action
        for frame in [1,1+duration//4,1+duration//2,1+duration*3//4,1+duration]:
            t=(frame-1)/duration;phase=t*math.tau
            for bone in rig.pose.bones:
                bone.rotation_mode="XYZ";bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
            def rot(bone,x=0,y=0,z=0):rig.pose.bones[bone].rotation_euler=tuple(math.radians(v) for v in (x,y,z))
            if name=="idle":
                rot("torso",x=1.7*math.sin(phase));rot("head",z=1.4*math.sin(phase))
            elif name=="run":
                stride=math.sin(phase)
                rot("torso",x=-7,z=3*stride);rot("head",z=-2*stride)
                for side,sign in [("L",1),("R",-1)]:
                    rot("thigh."+side,x=sign*27*stride);rot("shin."+side,x=max(0,-sign*stride)*34)
                    rot("foot."+side,x=-sign*8*stride);rot("upper_arm."+side,x=-sign*(12 if gunner else 23)*stride)
            elif name=="attack":
                strike=math.sin(math.pi*t)
                if gunner:
                    rot("torso",x=8*strike);rot("upper_arm.R",x=-14*strike);rot("forearm.R",x=10*strike);rot("head",x=-4*strike)
                else:
                    rot("torso",z=-24*strike);rot("upper_arm.R",x=64*strike,z=-13*strike);rot("forearm.R",x=20*strike);rot("head",z=12*strike)
            elif name=="hurt":
                a=math.sin(math.pi*t);rot("torso",x=12*a,z=5*a);rot("head",x=8*a)
            elif name=="death":
                a=min(1,t*1.45);rot("hips",x=84*a);rig.pose.bones["hips"].location.y=-.40*a**3
                rot("thigh.L",x=18*a);rot("thigh.R",x=11*a);rot("upper_arm.L",z=22*a);rot("upper_arm.R",z=-30*a)
            for bone in rig.pose.bones:
                bone.keyframe_insert(data_path="rotation_euler",frame=frame,group=bone.name)
                if bone.name=="hips":bone.keyframe_insert(data_path="location",frame=frame,group=bone.name)
        # Bake ground clearance for actual deformed feet/weapon through the clip.
        for frame in range(1,duration+2):
            bpy.context.scene.frame_set(frame);bpy.context.view_layer.update()
            posed=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
            lowest=min(vertex.co.z for vertex in posed.data.vertices)
            if lowest<0:
                rig.pose.bones["hips"].location.y += -lowest
            rig.pose.bones["hips"].keyframe_insert(data_path="location",frame=frame,group="hips")
        track=rig.animation_data.nla_tracks.new();track.name=name
        track.strips.new(name,1,action);track.mute=True
    rig.animation_data.action=None
    for bone in rig.pose.bones:bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
    bpy.context.scene.frame_set(1);bpy.context.view_layer.update()
    return [{"name":name,"seconds":duration/30,"loop":name in ("idle","run")} for name,duration in durations.items()]


def export(asset_id, mesh, rig=None, animations=None):
    bpy.ops.object.select_all(action="DESELECT");mesh.select_set(True)
    if rig:rig.select_set(True)
    bpy.context.view_layer.objects.active=rig or mesh
    bpy.context.scene.render.fps=30
    source=b.SOURCE/(asset_id+".blend")
    bpy.ops.wm.save_as_mainfile(filepath=str(source))
    path=b.EXPORT/(asset_id+".glb")
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,export_yup=True,
        export_animations=bool(rig),export_animation_mode="ACTIONS",export_frame_range=False,
        export_force_sampling=True,export_anim_slide_to_zero=True,export_skins=bool(rig),
        export_leaf_bone=False,export_cameras=False,export_lights=False,export_image_format="AUTO")
    shutil.copy2(path,b.MODELS/path.name)
    raw=path.read_bytes();size=struct.unpack_from("<I",raw,12)[0];doc=json.loads(raw[20:20+size])
    mesh.data.calc_loop_triangles();triangles=len(mesh.data.loop_triangles)
    assert triangles < (12000 if rig else 3000), (asset_id,triangles)
    names=[a["name"] for a in doc.get("animations",[])]
    assert set(names)==set(a["name"] for a in (animations or [])),names
    assert all("bufferView" in img for img in doc["images"])
    record={"id":asset_id,"source":str(source.relative_to(b.ROOT)),"export":str(path.relative_to(b.ROOT)),
        "game":str((b.MODELS/path.name).relative_to(b.ROOT)),"triangles":triangles,"materials":len(doc["materials"]),
        "dimensions_godot_xyz":[mesh.dimensions.x,mesh.dimensions.z,mesh.dimensions.y],"source_forward":"+Y","godot_forward":"-Z",
        "origin":"ground centre","bones":len(rig.data.bones) if rig else 0,"bone_names":[bone.name for bone in rig.data.bones] if rig else [],
        "animations":animations or [],"exported_animation_names":names,"texture_strategy":"embedded sRGB palette; no vertex colour dependency"}
    print("COURTYARD_ASSET_READY",asset_id,record,flush=True)
    return record


def render(asset_id, mesh, label="preview", rig=None, motion=None):
    scene=bpy.context.scene
    for obj in list(scene.objects):
        if obj.type in ("CAMERA","LIGHT"):bpy.data.objects.remove(obj,do_unlink=True)
    if rig and motion:
        rig.animation_data.action=bpy.data.actions[motion]
        scene.frame_set(7 if motion=="run" else (13 if motion=="attack" else 30))
    scene.render.engine="CYCLES";scene.cycles.device="CPU";scene.cycles.samples=28;scene.cycles.use_denoising=True
    scene.render.resolution_x=800;scene.render.resolution_y=900;scene.render.resolution_percentage=100
    scene.render.film_transparent=label=="transparent";scene.render.image_settings.file_format="PNG";scene.render.image_settings.color_mode="RGBA"
    scene.view_settings.view_transform="AgX";scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.028,.045,.105,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.4
    h=mesh.dimensions.z;target=Vector((0,0,h*.49))
    bpy.ops.object.camera_add(location=(2.0,5.4,h*.49+2.0));cam=bpy.context.object
    cam.rotation_euler=(target-cam.location).to_track_quat("-Z","Y").to_euler();cam.data.type="ORTHO"
    cam.data.ortho_scale=max(h,mesh.dimensions.x)*1.30;scene.camera=cam
    for pos,energy,size,color in [((3,4,5),350,4,(1,.90,.80)),((-3,3,3),230,3,(.66,.83,1)),((0,-3,4),380,3,(.70,.90,1))]:
        bpy.ops.object.light_add(type="AREA",location=pos);light=bpy.context.object;light.data.energy=energy;light.data.shape="DISK";light.data.size=size;light.data.color=color
        light.rotation_euler=(target-light.location).to_track_quat("-Z","Y").to_euler()
    scene.render.filepath=str(b.QA/(asset_id+"_"+label+".png"));bpy.ops.render.render(write_still=True)
    if rig and motion:
        rig.animation_data.action=None
        for bone in rig.pose.bones:bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
        scene.frame_set(1);bpy.context.view_layer.update()


def main():
    b.make_palette();records=[]
    for asset_id,builder,gunner in [("pickup_spirit_shard",build_shard,None),("npc_courtyard_scout",build_scout,False),("npc_courtyard_gunner",build_gunner,True)]:
        b.reset()
        for action in list(bpy.data.actions):bpy.data.actions.remove(action)
        builder();mesh=join_mesh(asset_id);rig=None;animations=[]
        if gunner is not None:
            rig=create_rig(gunner);mesh.parent=rig
            mod=mesh.modifiers.new("Rigid segmented NPC skin","ARMATURE");mod.object=rig
            animations=animate(rig,mesh,gunner)
        else:
            floor=min((mesh.matrix_world@v.co).z for v in mesh.data.vertices)
            for vertex in mesh.data.vertices:vertex.co.z-=floor
        records.append(export(asset_id,mesh,rig,animations))
        if not b.args.skip_render:
            render(asset_id,mesh)
            if rig:
                render(asset_id,mesh,"run",rig,"run")
                render(asset_id,mesh,"attack",rig,"attack")
            else:render(asset_id,mesh,"transparent")
    report={"generator":"tools/blender/build_courtyard_npcs.py","blender_version":bpy.app.version_string,"assets":records}
    (b.EXPORT/"courtyard-npc-manifest.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print("COURTYARD_NPCS_COMPLETE",flush=True)


if __name__=="__main__":main()
