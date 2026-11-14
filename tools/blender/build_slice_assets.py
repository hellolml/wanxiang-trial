#!/usr/bin/env python3
"""Build the Wanxiang Trial first-slice art in local Blender.

Run: Blender --background --factory-startup --python tools/blender/build_slice_assets.py -- --output-root .
All geometry, materials, rig and animation are authored procedurally here.
Blender +Y is the authored front; glTF conversion maps it to Godot -Z.
No external textures, fonts, add-ons or licensed asset dependencies are used.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import shutil
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

PARSER = argparse.ArgumentParser()
PARSER.add_argument("--output-root", type=Path, default=Path(__file__).resolve().parents[2])
PARSER.add_argument("--skip-render", action="store_true")
ARGS = PARSER.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
ROOT = ARGS.output_root.resolve()
SOURCE = ROOT / "art/source/slice"
EXPORT = ROOT / "art/export"
MODELS = ROOT / "game/assets/models"
ICONS = ROOT / "game/assets/icons"
QA = ROOT / "work/art"
for directory in (SOURCE, EXPORT, MODELS, ICONS, QA):
    directory.mkdir(parents=True, exist_ok=True)

PALETTE = {
    "armor": "173E43", "armor_light": "386568", "armor_dark": "10272F",
    "copper": "BC8951", "copper_light": "EBC891", "copper_dark": "755333",
    "cloth": "243444", "cloth_light": "405066", "leather": "332B2A",
    "ivory": "D8D0AC", "black": "101D24", "amber": "FFCB59", "cyan": "80E9DD",
    "stone": "58646A", "stone_light": "738085", "stone_dark": "39474F",
    "floor": "3E5057", "floor_light": "465B61", "floor_dark": "2C3C43",
    "red": "B56C4A", "wood": "6B513E",
}
MATERIALS = {}
PARTS = []
MANIFEST = []


def rgba(hex_color):
    value = PALETTE.get(hex_color, hex_color).lstrip("#")
    rgb = [int(value[index:index + 2], 16) / 255 for index in (0, 2, 4)]
    return tuple(c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb) + (1.,)


def reset_scene():
    global PARTS, MATERIALS
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in list(bpy.data.actions):
        bpy.data.actions.remove(block)
    PARTS = []
    MATERIALS = {}
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    scene.render.fps = 30
    scene.world.color = (.16, .18, .21)


def material(glow=False):
    key = "wanxiang_glow" if glow else "wanxiang_surface"
    if key in MATERIALS:
        return MATERIALS[key]
    mat = bpy.data.materials.new(key)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    vertex = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    vertex.layer_name = "Tint"
    mat.node_tree.links.new(vertex.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = .54 if not glow else .32
    shader.inputs["Metallic"].default_value = .25 if not glow else .12
    if glow:
        mat.node_tree.links.new(vertex.outputs["Color"], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = 2.0
    MATERIALS[key] = mat
    return mat


def finish(obj, name, color, bone=None, glow=False):
    obj.name = name
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if obj.type != "MESH":
        bpy.ops.object.convert(target="MESH")
        obj = bpy.context.object
    attr = obj.data.color_attributes.new(name="Tint", type="FLOAT_COLOR", domain="CORNER")
    tint = rgba(color)
    for item in attr.data:
        item.color = tint
    obj.data.materials.append(material(glow))
    if bone:
        group = obj.vertex_groups.new(name=bone)
        group.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    PARTS.append(obj)
    return obj


def box(name, location, scale, color, bevel=.025, bone=None, rotation=None, glow=False):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.scale = scale
    if rotation:
        obj.rotation_euler = rotation
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel:
        modifier = obj.modifiers.new("Forged edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 1
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return finish(obj, name, color, bone, glow)


def sphere(name, location, scale, color, bone=None, subdivisions=2, glow=False):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=1, location=location)
    obj = bpy.context.object
    obj.scale = scale
    return finish(obj, name, color, bone, glow)


def cylinder(name, location, radius, depth, color, bone=None, vertices=12, rotation=None, radius_top=None, glow=False):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius,
        radius2=radius if radius_top is None else radius_top, depth=depth, location=location)
    obj = bpy.context.object
    if rotation:
        obj.rotation_euler = rotation
    return finish(obj, name, color, bone, glow)


def rod(name, start, end, radius, color, bone=None, glow=False, vertices=8):
    direction = Vector(end) - Vector(start)
    return cylinder(name, (Vector(start) + Vector(end)) / 2, radius, direction.length,
        color, bone, vertices, direction.to_track_quat("Z", "Y").to_euler(), glow=glow)


def ring(name, location, major, minor, color, bone=None, rotation=None, glow=False, segments=20):
    bpy.ops.mesh.primitive_torus_add(major_segments=segments, minor_segments=6,
        major_radius=major, minor_radius=minor, location=location)
    obj = bpy.context.object
    if rotation:
        obj.rotation_euler = rotation
    return finish(obj, name, color, bone, glow)


def polyplate(name, contour, center, depth, color, bone=None, glow=False):
    """Extruded XZ silhouette; front is the +Y plane."""
    count = len(contour)
    vertices = [(center[0] + x, center[1] + y, center[2] + z)
                for y in (-depth / 2, depth / 2) for x, z in contour]
    faces = [tuple(reversed(range(count))), tuple(range(count, count * 2))]
    faces.extend((i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    # All primitives use explicitly authored surfaces; recalculate this polygon shell.
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    return finish(obj, name, color, bone, glow)


def join_parts(name):
    bpy.ops.object.select_all(action="DESELECT")
    meshes = [obj for obj in PARTS if obj.type == "MESH"]
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return obj


def build_shield(center=(0, 0, .65), bone=None):
    x, y, z = center
    shape = [(-.36, .48), (-.24, .61), (.24, .61), (.36, .48), (.32, -.38), (0, -.60), (-.32, -.38)]
    polyplate("Shield bronze rim", shape, center, .13, "copper", bone)
    polyplate("Shield jade armor", [(a*.86,b*.91) for a,b in shape], (x,y+.08,z), .08, "armor", bone)
    polyplate("Shield raised face", [(-.10,.40),(.10,.40),(.16,-.27),(0,-.43),(-.16,-.27)],
              (x,y+.14,z), .04, "armor_light", bone)
    # The crest is visible from the play camera and reads as a single amber circuit.
    polyplate("Amber crest", [(0,.32),(.115,.12),(0,-.13),(-.115,.12)],
              (x,y+.169,z), .018, "amber", bone, True)
    rod("Upper shield circuit L", (x-.23,y+.14,z+.45), (x-.13,y+.17,z+.19), .018, "amber", bone, True)
    rod("Upper shield circuit R", (x+.23,y+.14,z+.45), (x+.13,y+.17,z+.19), .018, "amber", bone, True)
    rod("Lower shield circuit", (x,y+.18,z-.13), (x,y+.13,z-.43), .017, "amber", bone, True)
    for sign in (-1, 1):
        for height in (-.28, .40):
            sphere("Shield rivet", (x+sign*.265,y+.13,z+height), (.031,.018,.031), "copper_light", bone, 1)
    box("Shield grip", (x,y-.13,z+.04), (.30,.09,.07), "leather", .015, bone)


def make_rig():
    data = bpy.data.armatures.new("Pan skeleton")
    obj = bpy.data.objects.new("PanRig", data)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    specs = [
        ("root", (0,0,0), (0,0,.16), None),
        ("hips", (0,0,.86), (0,0,1.05), "root"),
        ("torso", (0,0,1.05), (0,0,1.52), "hips"),
        ("head", (0,0,1.52), (0,0,1.91), "torso"),
        ("cape", (0,-.21,1.47), (0,-.25,.76), "torso"),
    ]
    for sign, side in ((1,"L"),(-1,"R")):
        specs.extend([
            (f"upper_arm.{side}", (sign*.40,0,1.46), (sign*.58,.07,1.18), "torso"),
            (f"forearm.{side}", (sign*.58,.07,1.18), (sign*.58,.24,.96), f"upper_arm.{side}"),
            (f"hand.{side}", (sign*.58,.24,.96), (sign*.58,.25,.85), f"forearm.{side}"),
            (f"thigh.{side}", (sign*.18,0,.89), (sign*.19,.01,.47), "hips"),
            (f"shin.{side}", (sign*.19,.01,.47), (sign*.19,0,.13), f"thigh.{side}"),
            (f"foot.{side}", (sign*.19,0,.13), (sign*.19,.21,.10), f"shin.{side}"),
        ])
    specs.extend([
        ("shield", (.59,.20,1.06), (.59,.20,1.24), "forearm.L"),
        ("socket_shield", (.58,.24,.96), (.58,.36,.96), "forearm.L"),
        ("socket_cast", (-.58,.25,.91), (-.58,.42,.91), "hand.R"),
    ])
    for name, head, tail, parent in specs:
        bone = data.edit_bones.new(name)
        bone.head = head
        bone.tail = tail
        if parent:
            bone.parent = data.edit_bones[parent]
        bone.use_deform = not name.startswith("socket_")
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.show_in_front = True
    return obj


def add_animations(rig):
    durations = {"idle":60, "run":24, "attack":18, "block_enter":8, "block_loop":40,
                 "block_hit":8, "block_exit":8, "dash":15, "hurt":12, "death":36}
    rig.animation_data_create()
    for name, length in durations.items():
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        rig.animation_data.action = action
        for bone in rig.pose.bones:
            bone.rotation_mode = "XYZ"
        # Shared timing across all channels keeps import deterministic; no root translation.
        frames = sorted(set([1, round(length*.25)+1, round(length*.5)+1, round(length*.75)+1, length+1]))
        for frame in frames:
            t = (frame-1)/length
            phase = t*math.tau
            for bone in rig.pose.bones:
                bone.location = (0,0,0)
                bone.rotation_euler = (0,0,0)
                bone.scale = (1,1,1)
            def rot(bone, x=0, y=0, z=0):
                rig.pose.bones[bone].rotation_euler = tuple(math.radians(a) for a in (x,y,z))
            if name == "idle":
                rot("torso", x=1.2*math.sin(phase))
                rot("cape", x=3+2*math.sin(phase))
                rot("head", z=1.4*math.sin(phase))
            elif name == "run":
                stride = math.sin(phase)
                rot("torso", x=-7, y=2*stride)
                for side, sign in (("L",1),("R",-1)):
                    rot("thigh."+side, x=sign*31*stride)
                    rot("shin."+side, x=max(0,-sign*stride)*33)
                    rot("foot."+side, x=-sign*9*stride)
                    rot("upper_arm."+side, x=-sign*13*stride)
                # Blender bones use local Y along their length, here world Z.
                rig.pose.bones["hips"].location.y = .026*(1-math.cos(phase*2))
                rot("cape", x=17+5*math.sin(phase*2))
            elif name == "attack":
                punch = math.sin(math.pi*t)
                rot("torso", z=-23*punch)
                rot("upper_arm.R", x=-74*punch, z=-16*punch)
                rot("forearm.R", x=18*punch)
                rot("head", z=12*punch)
                rot("cape", x=10*punch)
            elif name in ("block_enter","block_loop","block_hit","block_exit"):
                amount = t if name=="block_enter" else (1-t if name=="block_exit" else 1)
                recoil = math.sin(math.pi*t) if name=="block_hit" else 0
                rot("upper_arm.L", x=20*amount-7*recoil, z=65*amount)
                rot("forearm.L", x=-3*amount)
                rot("torso", x=5*amount+6*recoil, z=-9*amount)
                rot("head", x=-4*amount,z=9*amount)
                rot("upper_arm.R", x=-15*amount)
                rot("cape", x=3)
            elif name == "dash":
                amount = .65+.35*math.sin(math.pi*t)
                rot("torso", x=-20*amount)
                rot("upper_arm.L", x=25, z=55)
                rot("forearm.L", x=-3)
                rot("thigh.L", x=-23)
                rot("thigh.R", x=24)
                rot("shin.R", x=25)
                rot("cape", x=39*amount)
                rig.pose.bones["hips"].location.y = .04
            elif name == "hurt":
                amount = math.sin(math.pi*t)
                rot("torso", x=18*amount,z=8*amount)
                rot("head", x=12*amount)
                rot("upper_arm.R", x=25*amount)
            elif name == "death":
                amount = min(1,t*1.7)
                rot("hips", x=82*amount)
                # Hip local Y points along global Z; lower while falling backwards.
                rig.pose.bones["hips"].location.y = -.54*amount
                rot("thigh.L", x=32*amount)
                rot("thigh.R", x=19*amount)
                rot("shin.L", x=-23*amount)
                rot("upper_arm.R", z=-38*amount)
                rot("upper_arm.L", z=18*amount)
            if name in ("block_enter","block_loop","block_hit","block_exit","dash"):
                # Articulate the wrist: the shield keeps its grip on the forearm,
                # but turns its broad face toward the threat rather than lying flat.
                bpy.context.view_layer.update()
                arm=rig.pose.bones["forearm.L"]
                arm_rest=rig.data.bones["forearm.L"]
                shield=rig.pose.bones["shield"]
                shield_rest=rig.data.bones["shield"]
                grip=arm.matrix @ arm_rest.matrix_local.inverted() @ shield_rest.head_local
                orientation=shield_rest.matrix_local.to_3x3().to_4x4()
                shield.matrix=Matrix.Translation(grip) @ orientation
            for bone in rig.pose.bones:
                if bone.name.startswith("socket_"):
                    continue
                bone.keyframe_insert(data_path="rotation_euler", frame=frame, group=bone.name)
                if bone.name in ("hips","shield"):
                    bone.keyframe_insert(data_path="location", frame=frame, group=bone.name)
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, action)
        strip.name = name
        track.mute = True
    rig.animation_data.action = None
    for bone in rig.pose.bones:
        bone.location = (0,0,0)
        bone.rotation_euler = (0,0,0)
    return [{"name": name, "duration_seconds": frames/30, "loop": name in ("idle","run","block_loop")}
            for name, frames in durations.items()]


def build_character():
    # Layered armor and beveled silhouettes remain readable at 80-110 screen pixels.
    for sign, side in ((1,"L"),(-1,"R")):
        x = sign*.19
        box("Boot sole "+side,(x,.065,.06),(.30,.46,.12),"black",.025,"foot."+side)
        box("Boot armor "+side,(x,.06,.18),(.275,.40,.22),"armor",.035,"foot."+side)
        box("Boot toe cap "+side,(x,.235,.15),(.27,.10,.11),"copper",.018,"foot."+side)
        box("Shin leather "+side,(x,0,.37),(.22,.23,.30),"leather",.025,"shin."+side)
        polyplate("Shin lamellar "+side,[(-.13,.16),(.13,.16),(.10,-.14),(-.10,-.14)],
                  (x,.135,.36),.07,"armor_light","shin."+side)
        box("Knee bronze "+side,(x,.07,.50),(.285,.25,.17),"copper",.045,"shin."+side)
        box("Thigh undercloth "+side,(x,-.02,.67),(.27,.27,.30),"cloth",.04,"thigh."+side)
        polyplate("Thigh armor "+side,[(-.17,.16),(.17,.16),(.14,-.19),(-.14,-.19)],
                  (x,.15,.70),.08,"armor","thigh."+side)
        box("Thigh hem "+side,(x,.19,.55),(.24,.045,.035),"copper",.008,"thigh."+side)
    box("Waist underlayer",(0,0,.99),(.56,.32,.25),"cloth",.05,"hips")
    box("Copper belt",(0,.015,1.06),(.61,.39,.11),"copper",.025,"hips")
    polyplate("Belt medallion",[(0,.09),(.10,0),(0,-.09),(-.10,0)],(0,.24,1.06),.04,"amber","hips",True)
    chest=[(-.35,.20),(-.25,.29),(.25,.29),(.35,.20),(.29,-.23),(-.29,-.23)]
    polyplate("Chest bronze underframe",chest,(0,.025,1.31),.39,"copper","torso")
    polyplate("Chest carved jade",[(x*.92,z*.87) for x,z in chest],(0,.055,1.32),.41,"armor","torso")
    polyplate("Chest center plate",[(-.19,.16),(.19,.16),(.22,-.05),(0,-.19),(-.22,-.05)],
              (0,.285,1.34),.035,"armor_light","torso")
    polyplate("Chest copper chevron",[(-.22,.03),(0,-.04),(.22,.03),(.20,-.02),(0,-.10),(-.20,-.02)],
              (0,.308,1.38),.017,"copper_light","torso")
    cylinder("Neck collar",(0,0,1.59),.21,.105,"copper","head",10)
    sphere("Helmet dome",(0,0,1.76),(.265,.23,.255),"armor","head",2)
    polyplate("Ivory faceplate",[(-.19,.15),(.19,.15),(.17,-.12),(0,-.20),(-.17,-.12)],
              (0,.196,1.77),.095,"ivory","head")
    box("Visor slit",(0,.253,1.81),(.315,.025,.063),"black",.01,"head")
    for sign in (-1,1):
        box("Amber visor eye",(sign*.083,.27,1.814),(.075,.013,.016),"amber",.004,"head",glow=True)
    polyplate("Helmet brow",[(-.24,.015),(0,.075),(.24,.015),(.22,-.032),(0,.027),(-.22,-.032)],
              (0,.25,1.91),.06,"copper","head")
    box("Helmet ridge",(0,-.005,1.992),(.070,.38,.04),"copper",.012,"head")
    for sign,side in ((1,"L"),(-1,"R")):
        box("Upper arm cloth "+side,(sign*.47,.02,1.31),(.24,.28,.37),"cloth",.05,"upper_arm."+side)
        sphere("Shoulder copper "+side,(sign*.435,-.005,1.49),(.255,.255,.20),"copper","upper_arm."+side,1)
        sphere("Shoulder jade "+side,(sign*.442,.005,1.52),(.225,.24,.175),"armor_light","upper_arm."+side,1)
        box("Shoulder raised ridge "+side,(sign*.45,.055,1.64),(.22,.28,.025),"copper_light",.01,"upper_arm."+side)
        rod("Forearm sleeve "+side,(sign*.58,.07,1.16),(sign*.58,.23,.98),.135,"cloth","forearm."+side,vertices=8)
        box("Bracer "+side,(sign*.58,.16,1.075),(.27,.27,.225),"armor",.035,"forearm."+side)
        box("Bracer brass edge "+side,(sign*.58,.205,1.00),(.28,.20,.055),"copper",.018,"forearm."+side)
        sphere("Glove "+side,(sign*.58,.25,.91),(.115,.13,.12),"leather","hand."+side,1)
    # The short cape consists of three shaped panels, bound to a dedicated bone.
    polyplate("Cape silhouette",[(-.31,.36),(.31,.36),(.41,-.32),(.13,-.40),(0,-.33),(-.25,-.42),(-.40,-.30)],
              (0,-.258,1.11),.045,"cloth","cape")
    polyplate("Cape border",[(-.40,-.28),(-.25,-.40),(0,-.31),(.13,-.38),(.40,-.30),(.40,-.33),(.13,-.42),(0,-.35),(-.25,-.44),(-.41,-.32)],
              (0,-.287,1.11),.012,"copper_dark","cape")
    polyplate("Cape center fold",[(-.045,.31),(.06,.31),(.11,-.35),(0,-.29),(-.10,-.33)],
              (0,-.285,1.11),.021,"cloth_light","cape")
    build_shield((.59,.33,1.02),"shield")
    # Short baton provides a silhouette and a readable normal attack.
    rod("Baton leather grip",(-.58,.27,.85),(-.58,.27,.62),.043,"leather","hand.R")
    rod("Baton bronze core",(-.58,.27,.62),(-.58,.27,.30),.060,"copper","hand.R")
    cylinder("Baton jade head",(-.58,.27,.39),.115,.20,"armor_light","hand.R",6)
    ring("Baton light band",(-.58,.27,.45),.113,.018,"amber","hand.R",glow=True,segments=12)
    mesh = join_parts("PanArmor")
    rig = make_rig()
    mesh.parent = rig
    modifier = mesh.modifiers.new("Pan armature", "ARMATURE")
    modifier.object = rig
    animations = add_animations(rig)
    return mesh, rig, animations


def build_charge_pin():
    cylinder("Pin forged shaft",(0,0,.37),.075,.57,"copper",vertices=8,radius_top=.105)
    cylinder("Pin pointed end",(0,0,.045),.0,.13,"copper_light",vertices=8,radius_top=.076)
    cylinder("Pin jade collar",(0,0,.62),.18,.09,"armor",vertices=8)
    cylinder("Pin brass rim",(0,0,.67),.21,.055,"copper",vertices=8)
    sphere("Pin lightning crystal",(0,0,.79),(.13,.13,.19),"amber",subdivisions=1,glow=True)
    for i in range(4):
        angle=i*math.tau/4
        x,y=.19*math.cos(angle),.19*math.sin(angle)
        rod("Pin crown tine",(x,y,.64),(x*.8,y*.8,.84),.024,"copper_light")
    ring("Pin coil",(0,0,.43),.09,.020,"armor_light",segments=12)
    ring("Pin coil",(0,0,.49),.09,.020,"armor_light",segments=12)


def build_conduction_ring():
    ring("Conductor outer ring",(0,0,.42),.31,.052,"copper",rotation=(math.pi/2,0,0),segments=24)
    ring("Conductor jade inlay",(0,.026,.42),.31,.021,"armor_light",rotation=(math.pi/2,0,0),segments=24)
    for i in range(4):
        angle=i*math.tau/4
        x,z=.31*math.cos(angle),.42+.31*math.sin(angle)
        box("Conductor clamps",(x,0,z),(.12,.14,.12),"armor",.020,rotation=(0,angle,0))
        sphere("Conductor nodes",(x,.09,z),(.045,.025,.045),"cyan",subdivisions=1,glow=True)
    polyplate("Conductor suspended sigil",[(0,.14),(.11,0),(0,-.14),(-.11,0)],(0,0,.42),.07,"cyan",glow=True)
    for sign in (-1,1):
        rod("Conductor linkage",(sign*.11,0,.42),(sign*.25,0,.42),.017,"copper_light")


def build_echo_coil():
    cylinder("Coil foot",(0,0,.06),.21,.12,"copper",vertices=10)
    cylinder("Coil jade core",(0,0,.36),.12,.55,"armor",vertices=10)
    cylinder("Coil cap",(0,0,.68),.19,.10,"copper",vertices=10)
    # A continuous helix, converted to mesh, makes this distinct from the ring.
    curve=bpy.data.curves.new("Wound copper helix","CURVE")
    curve.dimensions="3D"
    curve.bevel_depth=.036
    curve.bevel_resolution=1
    spline=curve.splines.new("POLY")
    spline.points.add(64)
    for i,point in enumerate(spline.points):
        angle=i/64*math.tau*3.6
        point.co=(.18*math.cos(angle),.18*math.sin(angle),.14+i/64*.45,1)
    obj=bpy.data.objects.new("Echo coil winding",curve)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    finish(obj,"Echo coil winding","copper_light")
    sphere("Coil resonant lens",(0,0,.77),(.11,.11,.13),"cyan",subdivisions=1,glow=True)
    for sign in (-1,1):
        rod("Coil brace",(sign*.16,0,.13),(sign*.16,0,.64),.024,"armor_light")


def build_totem():
    cylinder("Totem stone plinth",(0,0,.07),.37,.14,"stone_dark",vertices=8)
    cylinder("Totem copper base",(0,0,.16),.27,.10,"copper",vertices=8)
    cylinder("Totem taper shaft",(0,0,.56),.17,.76,"armor",vertices=6,radius_top=.12)
    for sign in (-1,1):
        box("Totem upright",(sign*.19,0,.72),(.075,.10,.82),"copper",.01,rotation=(0,sign*.15,0))
        rod("Totem upper prong",(sign*.13,0,1.07),(sign*.23,0,1.27),.034,"copper_light")
    ring("Totem floating halo",(0,0,1.11),.20,.027,"copper",rotation=(math.pi/2,0,0),segments=16)
    sphere("Totem crystal",(0,0,1.09),(.10,.10,.21),"cyan",subdivisions=1,glow=True)
    ring("Totem ground circuit",(0,0,.153),.295,.017,"cyan",glow=True,segments=16)
    for h in (.30,.55,.80):
        box("Totem front tracer",(0,.153,h),(.032,.025,.14),"cyan",.004,glow=True)


def build_floor(marked=False):
    # Keep the foundation below the paving top (Z=0) to avoid coplanar
    # surfaces flickering in the fixed overhead camera.
    box("Floor foundation",(0,0,-.14),(2,2,.20),"floor_dark",.035)
    for x in (-.495,.495):
        for y in (-.495,.495):
            box("Hand cut paving",(x,y,-.026),(.97,.97,.052),"floor_light" if x*y>0 else "floor",.017)
    if marked:
        ring("Floor compass brass",(0,0,.014),.73,.023,"copper_dark",segments=32)
        for i in range(4):
            a=i*math.pi/2
            box("Floor compass tick",(.80*math.cos(a),.80*math.sin(a),.012),(.18,.045,.012),"copper",.003,rotation=(0,0,a))
        cylinder("Floor compass center",(0,0,.008),.09,.012,"copper",vertices=4)


def build_wall(corner=False):
    if corner:
        box("Corner stone foot",(0,0,.10),(.76,.76,.20),"stone_dark",.04)
        box("Corner cut stone",(0,0,.66),(.60,.60,1.04),"stone",.06)
        box("Corner cap",(0,0,1.22),(.74,.74,.15),"stone_light",.04)
        cylinder("Corner finial",(0,0,1.37),.19,.17,"copper_dark",vertices=4,radius_top=.11)
    else:
        box("Wall foot",(0,0,.10),(2,.65,.20),"stone_dark",.025)
        for x in (-.5,.5):
            box("Wall lower course",(x,0,.37),(.975,.48,.39),"stone",.028)
        for x,width in ((-.76,.46),(0,.99),(.76,.46)):
            box("Wall upper course",(x,0,.80),(width,.48,.42),"stone",.028)
        box("Wall crown",(0,0,1.085),(2,.65,.14),"stone_light",.028)
        box("Wall inlay",(0,.253,.81),(1.4,.018,.028),"copper_dark",.006)


def build_cover():
    box("Cover footing",(0,0,.07),(1.30,.72,.14),"stone_dark",.03)
    box("Cover stone",(0,0,.36),(1.16,.60,.48),"stone",.07)
    box("Cover cap",(0,0,.65),(1.30,.73,.10),"stone_light",.03)
    for x in (-.45,.45):
        box("Cover copper binding",(x,0,.41),(.06,.635,.40),"copper_dark",.01)


def build_rock():
    sphere("Weathered boulder",(0,0,.43),(.70,.60,.54),"stone",subdivisions=1)
    sphere("Boulder outcrop",(.46,-.19,.20),(.39,.34,.29),"stone_dark",subdivisions=1)
    sphere("Boulder high facet",(-.17,.03,.72),(.40,.32,.20),"stone_light",subdivisions=1)


def build_pillar():
    box("Pillar bottom course",(0,0,.095),(.80,.80,.19),"stone_dark",.045)
    cylinder("Pillar shaft",(0,0,.89),.285,1.42,"stone",vertices=8)
    cylinder("Pillar bronze collar",(0,0,1.57),.32,.13,"copper_dark",vertices=8)
    box("Pillar crown",(0,0,1.72),(.73,.73,.16),"stone_light",.045)
    cylinder("Pillar lotus",(0,0,1.85),.23,.16,"copper",vertices=8,radius_top=.11)
    for sign in (-1,1):
        box("Pillar carved recess",(sign*.26,0,.90),(.024,.12,.75),"stone_dark",.006)


def build_dummy():
    cylinder("Dummy foot",(0,0,.08),.36,.16,"stone_dark",vertices=8)
    cylinder("Dummy waist",(0,0,.53),.10,.88,"wood",vertices=8)
    ring("Dummy lower collar",(0,0,.36),.105,.027,"copper",segments=12)
    cylinder("Dummy target plate",(0,0,.99),.34,.15,"copper",vertices=12,rotation=(math.pi/2,0,0))
    cylinder("Dummy target padding",(0,.09,.99),.285,.04,"red",vertices=12,rotation=(math.pi/2,0,0))
    ring("Dummy ivory ring",(0,.122,.99),.20,.027,"ivory",rotation=(math.pi/2,0,0),segments=16)
    sphere("Dummy target bullseye",(0,.14,.99),(.082,.021,.082),"amber",subdivisions=1,glow=True)
    rod("Dummy left arm",(-.38,0,1.0),(-.54,.13,.83),.065,"wood")
    rod("Dummy right arm",(.38,0,1.0),(.54,.13,.83),.065,"wood")
    cylinder("Dummy head",(0,0,1.41),.17,.18,"armor",vertices=8,radius_top=.13)
    box("Dummy visor",(0,.155,1.43),(.21,.04,.04),"amber",.008,glow=True)


def build_attack_icon():
    rod("Attack baton grip",(0,0,.06),(0,0,.40),.050,"leather")
    cylinder("Attack baton pommel",(0,0,.06),.07,.10,"copper",vertices=8)
    rod("Attack baton shaft",(0,0,.35),(0,0,.70),.055,"copper")
    cylinder("Attack baton head",(0,0,.67),.17,.25,"armor_light",vertices=6)
    ring("Attack baton amber rim",(0,0,.77),.17,.021,"amber",glow=True,segments=12)
    cylinder("Attack baton striking face",(0,0,.805),.115,.05,"copper_light",vertices=6)
    for i in range(3):
        z=.45+i*.13
        rod("Impact ray",(.23,0,z),(.32+.05*i,0,z+.045),.018,"amber",glow=True)


def build_dash_icon():
    chevron=[(-.18,.25),(.08,0),(-.18,-.25),(-.05,-.25),(.21,0),(-.05,.25)]
    for i in range(3):
        center=(-.28+i*.27,0,.42)
        polyplate("Dash bronze chevron",chevron,center,.10,"copper")
        polyplate("Dash inner light",[(x*.82,z*.80) for x,z in chevron],
                  (center[0],.065,center[2]),.035,"cyan" if i<2 else "amber",glow=True)


def parse_glb(path):
    data=path.read_bytes()
    magic,version,length=struct.unpack_from("<4sII",data)
    assert magic==b"glTF" and version==2 and length==len(data)
    size,kind=struct.unpack_from("<II",data,12)
    assert kind==0x4E4F534A
    return json.loads(data[20:20+size])


def ensure_godot_import(asset_id):
    """Persist palette corrections in Godot's normal import pipeline."""
    importer_source=Path(__file__).with_name("wanxiang_post_import.gd")
    shutil.copy2(importer_source,MODELS/importer_source.name)
    path=MODELS/f"{asset_id}.glb.import"
    setting='import_script/path="res://assets/models/wanxiang_post_import.gd"'
    if path.exists():
        content=path.read_text()
        if re.search(r'^import_script/path=',content,re.M):
            content=re.sub(r'^import_script/path=.*$',setting,content,flags=re.M)
        else:
            content=content.replace('[params]','[params]\n\n'+setting)
    else:
        source=f"res://assets/models/{asset_id}.glb"
        digest=hashlib.md5(source.encode()).hexdigest()
        target=f"res://.godot/imported/{asset_id}.glb-{digest}.scn"
        content=(f'[remap]\n\nimporter="scene"\nimporter_version=1\ntype="PackedScene"\npath="{target}"\n'
                 f'\n[deps]\n\nsource_file="{source}"\ndest_files=["{target}"]\n'
                 f'\n[params]\n\n{setting}\n')
    path.write_text(content)
    # Godot does not consistently invalidate scene caches when only the custom
    # import script changes. Discard only this generated asset's import cache.
    source=f"res://assets/models/{asset_id}.glb"
    digest=hashlib.md5(source.encode()).hexdigest()
    cache=ROOT/"game/.godot/imported"
    for suffix in (".scn",".md5"):
        (cache/f"{asset_id}.glb-{digest}{suffix}").unlink(missing_ok=True)


def export_asset(asset_id, mesh, rig=None, animations=None):
    animations=animations or []
    scene=bpy.context.scene
    scene.frame_set(1)
    scene.frame_start=1
    scene.frame_end=61
    mesh.data.calc_loop_triangles()
    triangle_count=len(mesh.data.loop_triangles)
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    if rig:
        rig.select_set(True)
        bpy.context.view_layer.objects.active=rig
    else:
        bpy.context.view_layer.objects.active=mesh
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / f"{asset_id}.blend"))
    path=EXPORT / f"{asset_id}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,
        export_yup=True,export_animations=bool(rig),export_animation_mode="ACTIONS",
        export_force_sampling=True,export_frame_range=False,export_skins=bool(rig),
        export_anim_slide_to_zero=True,
        export_def_bones=False,export_leaf_bone=False,export_rest_position_armature=True,
        export_vertex_color="MATERIAL",export_materials="EXPORT",export_cameras=False,export_lights=False)
    shutil.copy2(path,MODELS / path.name)
    ensure_godot_import(asset_id)
    document=parse_glb(path)
    exported_animations=[a.get("name","") for a in document.get("animations",[])]
    for animation in animations:
        assert animation["name"] in exported_animations, (asset_id,animation["name"],exported_animations)
    item={"id":asset_id,"source":str((SOURCE/f"{asset_id}.blend").relative_to(ROOT)),
          "export":str(path.relative_to(ROOT)),"game_file":str((MODELS/path.name).relative_to(ROOT)),
          "triangles":triangle_count,"material_slots":len(document.get("materials",[])),
          "dimensions_blender_xyz_m":[round(float(v),4) for v in mesh.dimensions],
          "source_forward":"+Y","source_up":"+Z","engine_forward":"-Z","engine_up":"+Y",
          "origin":("shield grip" if asset_id=="shield_pan" else "top surface center" if asset_id.startswith("floor_") else "ground center"),
          "animations":animations,"exported_animation_names":exported_animations,
          "bones":len(rig.data.bones) if rig else 0,"vertex_weights":"rigid one bone per vertex" if rig else None}
    MANIFEST.append(item)
    (EXPORT/"slice-assets-manifest.json").write_text(json.dumps({"assets":MANIFEST},ensure_ascii=False,indent=2))
    print("ASSET_READY",asset_id,triangle_count,exported_animations,flush=True)
    return item


def setup_render(camera_target, ortho=1.3, camera_location=None, resolution=256):
    scene=bpy.context.scene
    scene.render.engine="CYCLES"
    scene.cycles.device="CPU"
    scene.cycles.samples=24
    scene.cycles.use_denoising=True
    scene.render.resolution_x=resolution
    scene.render.resolution_y=resolution
    scene.render.resolution_percentage=100
    scene.render.film_transparent=True
    scene.render.image_settings.file_format="PNG"
    scene.render.image_settings.color_mode="RGBA"
    scene.view_settings.view_transform="AgX"
    target=Vector(camera_target)
    position=Vector(camera_location or (2.5,4,3.1))
    bpy.ops.object.camera_add(location=position)
    camera=bpy.context.object
    camera.rotation_euler=(target-position).to_track_quat("-Z","Y").to_euler()
    camera.data.type="ORTHO"
    camera.data.ortho_scale=ortho
    scene.camera=camera
    for name,location,energy,size,color in (
            ("Key softbox",(3,4,6),500,4,(1,.85,.66)),
            ("Blue fill",(-3,2,3),350,3,(.58,.81,1)),
            ("Rim softbox",(1,-3,4),600,2,(.60,1,.92))):
        bpy.ops.object.light_add(type="AREA",location=location)
        light=bpy.context.object
        light.name=name
        light.data.energy=energy
        light.data.shape="DISK"
        light.data.size=size
        light.data.color=color
        light.rotation_euler=(target-light.location).to_track_quat("-Z","Y").to_euler()


def render_current(path,target,ortho,resolution=256,camera_location=None):
    setup_render(target,ortho,camera_location,resolution)
    bpy.context.scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)


def main():
    core=[("artifact_charge_pin",build_charge_pin),
          ("artifact_conduction_ring",build_conduction_ring),
          ("artifact_echo_coil",build_echo_coil),
          ("skill_conductor_totem",build_totem)]
    for asset_id,builder in core:
        reset_scene()
        builder()
        mesh=join_parts(asset_id)
        export_asset(asset_id,mesh)
    reset_scene()
    mesh,rig,animations=build_character()
    export_asset("char_pan",mesh,rig,animations)
    print("CORE_MODELS_READY",flush=True)
    if not ARGS.skip_render:
        render_current(QA/"char_pan_preview.png",(0,.04,1.0),2.6,768,(3.0,5.0,3.8))
        # Reuse portrait render camera, crop naturally at the upper torso.
        bpy.context.scene.camera.location=(2.4,4,2.8)
        target=Vector((.05,.08,1.49))
        bpy.context.scene.camera.rotation_euler=(target-bpy.context.scene.camera.location).to_track_quat("-Z","Y").to_euler()
        bpy.context.scene.camera.data.ortho_scale=1.12
        bpy.context.scene.render.resolution_x=256
        bpy.context.scene.render.resolution_y=256
        bpy.context.scene.render.filepath=str(ICONS/"portrait_pan.png")
        bpy.ops.render.render(write_still=True)
    environments=[("shield_pan",lambda:build_shield((0,.13,-.04))),
        ("floor_plain",lambda:build_floor(False)),("floor_marked",lambda:build_floor(True)),
        ("wall_straight",lambda:build_wall(False)),("wall_corner",lambda:build_wall(True)),
        ("cover_low",build_cover),("rock",build_rock),("pillar",build_pillar),("target_dummy",build_dummy)]
    for asset_id,builder in environments:
        reset_scene()
        builder()
        mesh=join_parts(asset_id)
        export_asset(asset_id,mesh)
    if not ARGS.skip_render:
        for asset_id,_ in core:
            if not asset_id.startswith("artifact_"):
                continue
            bpy.ops.wm.open_mainfile(filepath=str(SOURCE/f"{asset_id}.blend"))
            render_current(ICONS/f"icon_{asset_id}.png",(0,0,.45),1.04,256,(2.6,4,2.5))
        for icon_id,model_id,target,ortho in (
                ("icon_skill_block","shield_pan",(0,.10,0),1.5),
                ("icon_skill_totem","skill_conductor_totem",(0,0,.65),1.50)):
            bpy.ops.wm.open_mainfile(filepath=str(SOURCE/f"{model_id}.blend"))
            render_current(ICONS/f"{icon_id}.png",target,ortho,256,(2.0,4,2.5))
        for icon_id,builder in (("icon_skill_attack",build_attack_icon),("icon_skill_dash",build_dash_icon)):
            reset_scene()
            builder()
            join_parts(icon_id)
            bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/f"{icon_id}.blend"))
            render_current(ICONS/f"{icon_id}.png",(0,0,.44),1.08,256,(1.3,4,2.2))
    final={"schema_version":1,"generator":"tools/blender/build_slice_assets.py",
           "blender_version":bpy.app.version_string,"unit":"metre",
           "authored_front":"+Y","gltf_front":"-Z","root_motion":False,
           "material_strategy":"Two shared vertex-color PBR materials, one emissive; no texture dependency",
           "godot_import_script":"game/assets/models/wanxiang_post_import.gd",
           "known_limitations":["Stylized prototype geometry; rigid bone weighting; no finger or cloth simulation",
               "GLB stores animation clips; loop mode is set by game AnimationPlayer integration",
               "Game owns collisions, sockets for effects, hit timing, movement and all damage logic",
               "No performance claim before in-engine multi-entity profiling"],
           "icons":[str(p.relative_to(ROOT)) for p in sorted(ICONS.glob("*.png"))],"assets":MANIFEST}
    (EXPORT/"slice-assets-manifest.json").write_text(json.dumps(final,ensure_ascii=False,indent=2))
    print("FINISHED",len(MANIFEST),"assets",flush=True)


if __name__=="__main__":
    main()
