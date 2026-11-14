#!/usr/bin/env python3
"""Original v0.4 orbit blade and thunder sprite. Never rebuilds the earlier artifacts.

Blender --background --factory-startup --python tools/blender/build_passive_artifacts.py
Accepts --output-root and --skip-render through the shared palette/mesh helpers.
"""
import importlib.util
import json
import math
from pathlib import Path

import bpy
from mathutils import Vector

spec = importlib.util.spec_from_file_location("artifact_helpers", Path(__file__).with_name("build_brawler_artifacts.py"))
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)
# Keep new previews and the new packed palette separate from prior deliverables.
b.QA = b.ROOT / "work/art/brawler/passive"
b.QA.mkdir(parents=True, exist_ok=True)


def build_orbit_blade():
    # A wide swept crescent with two cutting wings and a chunky mechanical hub.
    for sign in [-1, 1]:
        outline = [(sign * x, z) for x, z in [(.07, .12), (.27, .105), (.46, .22), (.55, .43), (.40, .35), (.23, .30), (.085, .33)]]
        b.plate("Gold swept blade back %d" % sign, outline, (0, -.005, 0), .115, "gold", "metal", .012)
        edge = [(sign * x, z) for x, z in [(.105, .155), (.27, .146), (.43, .25), (.518, .399), (.394, .31), (.23, .264), (.112, .288)]]
        b.plate("Teal curved cutting plane %d" % sign, edge, (0, .065, 0), .051, "teal", "enamel", .008)
        line = [(sign * x, z) for x, z in [(.27, .15), (.437, .249), (.515, .392), (.45, .275), (.30, .195)]]
        b.plate("Mint cutting edge %d" % sign, line, (0, .098, 0), .021, "mint", "core", .004)
        b.box("Dark shoulder joint %d" % sign, (sign * .15, -.02, .23), (.14, .19, .15), "teal_dark", bevel=.027)
        b.plate("Gold leading vane %d" % sign, [(sign * .10, .20), (sign * .15, .12), (sign * .20, .105), (sign * .18, .23)], (0, .116, 0), .036, "gold_light", "metal", .006)
    b.hex_ring("Gold mechanical rotor rim", (0, .02, .24), .168, .105, .17, "gold", "metal", .013)
    b.plate("Dark rotor socket", [(-.10, -.07), (-.10, .07), (0, .13), (.10, .07), (.10, -.07), (0, -.13)], (0, .087, .24), .07, "navy", bevel=.013)
    b.plate("Bright rotor diamond", [(0, -.085), (-.073, 0), (0, .085), (.073, 0)], (0, .145, .24), .055, "blue_light", "core", .01)
    b.plate("Rotor lower fin", [(-.07, .14), (0, .015), (.07, .14)], (0, -.015, 0), .12, "gold", "metal", .009)


def build_storm_sprite():
    # Low-poly crystal shell is deliberately faceted, with an expressive visor.
    sides = 8
    sections = [(0.17, .06, .065), (.33, .17, .12), (.51, .205, .155), (.65, .125, .11), (.73, .06, .065)]
    vertices = []
    for z, rx, ry in sections:
        for i in range(sides):
            a = math.tau * i / sides + math.pi / 8
            vertices.append((math.sin(a) * rx, math.cos(a) * ry, z))
    faces = [tuple(reversed(range(sides)))]
    for row in range(len(sections) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((row * sides + i, row * sides + j, (row + 1) * sides + j, (row + 1) * sides + i))
    faces.append(tuple((len(sections) - 1) * sides + i for i in range(sides)))
    shell = b.mesh_part("Purple blue faceted sprite shell", vertices, faces, "purple", "enamel")
    layer = shell.data.uv_layers["Palette"]
    colors = ["purple", "blue", "purple_dark", "purple", "blue", "purple", "violet", "blue"]
    for poly in shell.data.polygons:
        key = "violet" if poly.index == len(faces) - 1 else colors[(poly.index - 1) % sides]
        index = list(b.COLORS).index(key)
        uv = ((index % 4 + .5) / 4, (index // 4 + .5) / 4)
        for loop in poly.loop_indices:
            layer.data[loop].uv = uv
    b.plate("Gold angular brow armor", [(-.18, .55), (-.11, .63), (.11, .63), (.18, .55), (.12, .535), (-.12, .535)], (0, .112, 0), .085, "gold", "metal", .016)
    b.plate("Navy face visor", [(-.16, .43), (-.16, .535), (-.10, .565), (.10, .565), (.16, .535), (.16, .43), (.09, .407), (-.09, .407)], (0, .168, 0), .075, "navy", bevel=.023)
    for sign in [-1, 1]:
        eye = [(sign * .031, .453), (sign * .122, .485), (sign * .122, .528), (sign * .028, .505)]
        b.plate("Cyan assertive eye %d" % sign, eye, (0, .214, 0), .025, "cyan", "core", .006)
        wing = [(sign * x, z) for x, z in [(.15, .40), (.29, .38), (.46, .51), (.425, .70), (.29, .60), (.17, .575)]]
        b.plate("Gold up-swept turbine wing %d" % sign, wing, (0, -.018, 0), .14, "gold", "metal", .018)
        wing_inset = [(sign * x, z) for x, z in [(.255, .425), (.395, .535), (.392, .641), (.30, .56), (.235, .54)]]
        b.plate("Blue wing turbine inset %d" % sign, wing_inset, (0, .064, 0), .035, "blue", bevel=.011)
        b.box("Gold wing root knuckle %d" % sign, (sign * .20, .003, .49), (.105, .20, .15), "gold_light", "metal", .025)
    b.plate("Violet crown antenna", [(-.045, .68), (-.058, .766), (0, .835), (.058, .766), (.045, .68)], (0, -.01, 0), .12, "violet", bevel=.009)
    b.plate("Cyan antenna center", [(-.022, .746), (0, .790), (.022, .746), (0, .721)], (0, .058, 0), .022, "blue_light", "core", .004)
    b.plate("Gold lower thruster collar", [(-.11, .27), (-.065, .19), (.065, .19), (.11, .27)], (0, -.008, 0), .16, "gold", "metal", .013)
    b.plate("Floating purple lightning tail", [(-.045, .225), (-.088, .10), (-.025, .115), (0, .005), (.07, .17), (.019, .15), (.046, .225)], (0, 0, 0), .082, "blue_light", "core", .005)


def render(asset_id, height, width, transparent=False):
    scene = bpy.context.scene
    for obj in list(scene.objects):
        if obj.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(obj, do_unlink=True)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 28
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = 700
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "AgX"
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.028, .045, .105, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .4
    target = Vector((0, 0, height * .5))
    bpy.ops.object.camera_add(location=(1.6, 4.6, target.z + 2.1))
    camera = bpy.context.object
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = max(width, height) * 1.22
    scene.camera = camera
    for pos, energy, size, color in [((2, 3, 4), 220, 3, (1, .91, .80)), ((-3, 2, 2), 140, 3, (.60, .81, 1)), ((0, -3, 3), 250, 2, (.68, .88, 1))]:
        bpy.ops.object.light_add(type="AREA", location=pos)
        light = bpy.context.object
        light.data.energy = energy
        light.data.shape = "DISK"
        light.data.size = size
        light.data.color = color
        light.rotation_euler = (target - light.location).to_track_quat("-Z", "Y").to_euler()
    suffix = "_transparent" if transparent else "_preview"
    scene.render.filepath = str(b.QA / (asset_id + suffix + ".png"))
    bpy.ops.render.render(write_still=True)


def main():
    b.make_palette()
    records = []
    for asset_id, builder, description in [
        ("artifact_orbit_blades", build_orbit_blade, "Single swept teal crescent blade with gold rotor hub, intended for three to five orbiting copies"),
        ("artifact_storm_sprite", build_storm_sprite, "Faceted purple-blue thunder sprite, cyan visor, golden swept wings and lightning thruster"),
    ]:
        b.reset()
        builder()
        record = b.join_and_export(asset_id, description)
        record["motion"] = "runtime transform only; static editable mesh without bones"
        if asset_id == "artifact_orbit_blades":
            record["recommended_orbit_scale"] = .55
        else:
            record["recommended_orbit_scale"] = .65
        records.append(record)
        if not b.args.skip_render:
            dims = record["dimensions_godot_xyz"]
            render(asset_id, dims[1], dims[0])
            render(asset_id, dims[1], dims[0], transparent=True)
    report = {"generator": "tools/blender/build_passive_artifacts.py", "blender_version": bpy.app.version_string, "assets": records}
    (b.EXPORT / "passive-artifact-brawler-manifest.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print("PASSIVE_ARTIFACTS_COMPLETE", flush=True)


if __name__ == "__main__":
    main()
