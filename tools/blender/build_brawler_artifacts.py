#!/usr/bin/env python3
"""Build three original chunky arcade artifacts with embedded sRGB palette textures.

Blender --background --factory-startup --python tools/blender/build_brawler_artifacts.py
The three silhouettes are a forked capacitor, an open hexagonal router, and a
double-helix tuning fork. No external model, image generator, or vertex colour
post-import fix is required. Blender +Y front exports as Godot -Z.
"""
import argparse
import json
import math
import shutil
import struct
import sys
import zlib
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument("--output-root", type=Path, default=Path(__file__).resolve().parents[2])
parser.add_argument("--skip-render", action="store_true")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
ROOT = args.output_root.resolve()
SOURCE = ROOT / "art/source/brawler"
EXPORT = ROOT / "art/export/brawler"
MODELS = ROOT / "game/assets/models/brawler"
QA = ROOT / "work/art/brawler"
for folder in [SOURCE, EXPORT, MODELS, QA]:
    folder.mkdir(parents=True, exist_ok=True)

COLORS = {
    "gold": "F6B940", "gold_light": "FFDC76", "orange": "DE792C", "navy": "19345C",
    "blue": "267ED4", "blue_light": "70DBFF", "teal": "20A88C", "mint": "77F8D5",
    "teal_dark": "17616B", "purple": "7C48C6", "violet": "BB83F5", "purple_dark": "4D336F",
    "coral": "E86472", "coral_light": "FF9990", "ivory": "FFF0C8", "cyan": "B0FFF0",
}
PARTS = []
MATERIALS = {}
PALETTE = None


def make_palette():
    global PALETTE
    width = height = 128
    keys = list(COLORS)
    data = bytearray()
    for y in range(height):
        data.append(0)
        for x in range(width):
            color = COLORS[keys[(3 - y // 32) * 4 + x // 32]]
            data.extend(bytes.fromhex(color) + b"\xff")
    def chunk(kind, content):
        return struct.pack(">I", len(content)) + kind + content + struct.pack(">I", zlib.crc32(kind + content) & 0xFFFFFFFF)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"sRGB", b"\x00") + chunk(b"IDAT", zlib.compress(bytes(data), 9)) + chunk(b"IEND", b"")
    file = QA / "artifact_palette.png"
    file.write_bytes(png)
    PALETTE = bpy.data.images.load(str(file), check_existing=False)
    PALETTE.name = "Original artifacts - embedded sRGB palette"
    PALETTE.colorspace_settings.name = "sRGB"
    PALETTE.pack()


def material(kind):
    if kind in MATERIALS:
        return MATERIALS[kind]
    mat = bpy.data.materials.new("Artifact " + kind)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = PALETTE
    tex.interpolation = "Closest"
    mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = {"enamel": .40, "metal": .38, "core": .32}[kind]
    bsdf.inputs["Metallic"].default_value = .25 if kind == "metal" else .0
    if kind == "core":
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = .6
    MATERIALS[kind] = mat
    return mat


def reset():
    global PARTS
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    PARTS = []
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1


def finish(obj, name, color, kind="enamel", smooth=False, bevel=0):
    obj.name = name
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel:
        mod = obj.modifiers.new("Broad rounded edge", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for face in mesh.polygons:
        face.use_smooth = smooth
    # Delete every primitive's UVMap, then author exactly the same named UV layer.
    # This also makes joining safe: glTF cannot silently select a stale UVMap.
    for layer in list(mesh.uv_layers):
        mesh.uv_layers.remove(layer)
    layer = mesh.uv_layers.new(name="Palette")
    index = list(COLORS).index(color)
    uv = ((index % 4 + .5) / 4, (index // 4 + .5) / 4)
    for corner in layer.data:
        corner.uv = uv
    mesh.materials.clear()
    mesh.materials.append(material(kind))
    PARTS.append(obj)
    return obj


def mesh_part(name, verts, faces, color, kind="enamel", smooth=False, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, color, kind, smooth, bevel)


def plate(name, outline, center, depth, color, kind="enamel", bevel=.012):
    cx, cy, cz = center
    count = len(outline)
    vertices = [(x + cx, cy + y, z + cz) for y in [-depth / 2, depth / 2] for x, z in outline]
    faces = [tuple(reversed(range(count))), tuple(count + i for i in range(count))]
    faces += [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    return mesh_part(name, vertices, faces, color, kind, bevel=bevel)


def box(name, position, dimensions, color, kind="enamel", bevel=.02, rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=position)
    obj = bpy.context.object
    obj.scale = dimensions
    if rotation:
        obj.rotation_euler = rotation
    return finish(obj, name, color, kind, bevel=bevel)


def sphere(name, position, scale, color, kind="core"):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, location=position)
    obj = bpy.context.object
    obj.scale = scale
    return finish(obj, name, color, kind, smooth=True)


def tube(name, points, radius, color, kind="metal", sides=8):
    points = [Vector(p) for p in points]
    vertices = []
    for i, point in enumerate(points):
        tangent = (points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]).normalized()
        wide = tangent.cross(Vector((0, 1, 0)))
        if wide.length < .01:
            wide = tangent.cross(Vector((1, 0, 0)))
        wide.normalize()
        deep = tangent.cross(wide).normalized()
        for j in range(sides):
            a = math.tau * j / sides
            vertices.append(point + radius * (math.cos(a) * wide + math.sin(a) * deep))
    faces = []
    for i in range(len(points) - 1):
        faces += [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for j in range(sides)]
    faces += [tuple(reversed(range(sides))), tuple((len(points) - 1) * sides + j for j in range(sides))]
    return mesh_part(name, vertices, faces, color, kind, smooth=True)


def hex_ring(name, center, outer, inner, depth, color, kind="enamel", bevel=.012):
    cx, cy, cz = center
    vertices = []
    for y, radius in [(-depth / 2, outer), (-depth / 2, inner), (depth / 2, outer), (depth / 2, inner)]:
        vertices += [(cx + math.sin(i * math.tau / 6 + math.pi / 6) * radius, cy + y, cz + math.cos(i * math.tau / 6 + math.pi / 6) * radius) for i in range(6)]
    faces = []
    for i in range(6):
        j = (i + 1) % 6
        faces += [(i, j, 6 + j, 6 + i), (12 + i, 18 + i, 18 + j, 12 + j),
                  (i, 12 + i, 12 + j, j), (6 + i, 6 + j, 18 + j, 18 + i)]
    return mesh_part(name, vertices, faces, color, kind, bevel=bevel)


def build_charge_pin():
    # An angular capacitor, a large visible charge window and split electrodes.
    plate("Capacitor gold silhouette", [(-.16, .05), (-.255, .18), (-.255, .54), (-.16, .69), (.16, .69), (.255, .54), (.255, .18), (.16, .05)], (0, 0, 0), .30, "gold", "metal", .025)
    plate("Navy inset shadow", [(-.13, .15), (-.19, .24), (-.19, .49), (-.12, .58), (.12, .58), (.19, .49), (.19, .24), (.13, .15)], (0, .156, 0), .05, "navy", bevel=.016)
    plate("Blue charge reservoir", [(-.105, .18), (-.155, .25), (-.155, .48), (-.10, .55), (.10, .55), (.155, .48), (.155, .25), (.105, .18)], (0, .19, 0), .06, "blue", bevel=.018)
    plate("Big original fork charge glyph", [(-.045, .23), (.035, .23), (.035, .35), (.115, .44), (.078, .48), (0, .405), (-.078, .48), (-.115, .44), (-.045, .35)], (0, .227, 0), .025, "blue_light", "core", .006)
    box("Heavy orange lower connector", (0, -.02, .065), (.31, .26, .13), "orange", "metal", .022)
    box("Gold sole connector", (0, 0, .016), (.23, .26, .032), "gold_light", "metal", .007)
    for sign in [-1, 1]:
        plate("Fork electrode %s" % sign, [(sign * .09, .60), (sign * .21, .60), (sign * .21, .76), (sign * .31, .84), (sign * .31, .93), (sign * .225, .93), (sign * .105, .82)], (0, -.008, 0), .22, "gold", "metal", .015)
        box("Blue electrode cap %s" % sign, (sign * .268, -.008, .934), (.10, .23, .05), "blue_light", "core", .012)
        box("Orange side grip %s" % sign, (sign * .252, -.015, .38), (.07, .26, .20), "orange", "enamel", .018)
    box("Top bridge capacitor", (0, -.015, .67), (.16, .22, .085), "navy", bevel=.015)


def build_conduction_ring():
    # A genuine aperture, not a solid medallion. Large ports make its direction readable.
    hex_ring("Deep teal hexagon body", (0, 0, .47), .395, .245, .22, "teal_dark", bevel=.018)
    hex_ring("Mint green front frame", (0, .105, .47), .392, .271, .065, "teal", bevel=.012)
    hex_ring("Luminous inner circuit", (0, .144, .47), .288, .267, .022, "mint", "core", .006)
    for sign in [-1, 1]:
        box("Gold side input %s" % sign, (sign * .421, -.005, .47), (.15, .23, .18), "gold", "metal", .02)
        box("Teal side socket %s" % sign, (sign * .49, .003, .47), (.045, .18, .12), "mint", "core", .01)
    for z in [.076, .864]:
        box("Gold vertical coupler %.2f" % z, (0, -.005, z), (.19, .25, .15), "gold", "metal", .02)
        box("Teal vertical socket %.2f" % z, (0, .018, .004 if z < .1 else .938), (.13, .18, .035), "mint", "core", .008)
    # A detached, faceted diamond floats in the open centre.
    plate("Floating gold diamond", [(0, -.15), (-.13, 0), (0, .15), (.13, 0)], (0, .0, .47), .12, "gold_light", "metal", .013)
    plate("Floating green core", [(0, -.10), (-.082, 0), (0, .10), (.082, 0)], (0, .084, .47), .062, "mint", "core", .008)
    for sign in [-1, 1]:
        plate("Diagonal circuit panel %s" % sign, [(-.038, -.045), (.038, -.045), (.038, .045), (-.038, .045)], (sign * .224, .149, .702), .029, "gold_light", "metal", .009)


def build_echo_coil():
    # A tuning-fork body with two helical windings: distinctly open at the crown.
    plate("Coral resonator housing", [(-.20, .055), (-.30, .14), (-.26, .34), (.26, .34), (.30, .14), (.20, .055)], (0, 0, 0), .30, "coral", bevel=.025)
    box("Purple foot", (0, -.005, .045), (.39, .29, .09), "purple_dark", bevel=.018)
    box("Gold foot line", (0, .01, .027), (.36, .30, .04), "gold_light", "metal", .009)
    plate("Coral front bezel", [(-.18, -.04), (-.21, .04), (-.14, .12), (.14, .12), (.21, .04), (.18, -.04)], (0, .173, .16), .06, "coral_light", bevel=.013)
    plate("Violet resonator diamond", [(0, -.065), (-.076, 0), (0, .065), (.076, 0)], (0, .22, .20), .035, "violet", "core", .01)
    for sign in [-1, 1]:
        # Two outward-swept prongs with broad, flat candy-coloured crown faces.
        points = [(sign * .19, 0, .23), (sign * .25, 0, .33), (sign * .28, 0, .50), (sign * .285, 0, .71), (sign * .33, 0, .86)]
        tube("Purple tuning fork prong %s" % sign, points, .088, "purple", "enamel", 10)
        box("Violet crown %s" % sign, (sign * .334, 0, .882), (.19, .23, .17), "violet", bevel=.035, rotation=(0, sign * -.17, 0))
        box("Crown gold conductor %s" % sign, (sign * .346, .008, .948), (.17, .24, .055), "gold_light", "metal", .015, rotation=(0, sign * -.17, 0))
        points = []
        for i in range(25):
            t = i / 24
            a = t * math.tau * 1.7 + sign * .8
            z = .36 + t * .42
            axis = .26 + .025 * t
            points.append((sign * axis + math.cos(a) * .119, math.sin(a) * .119, z))
        tube("Broad gold helical winding %s" % sign, points, .031, "gold", "metal", 8)
    # The bright return bridge visually joins both windings at their base.
    tube("Mint resonance bridge", [(-.24, .055, .35), (-.15, .12, .39), (0, .14, .40), (.15, .12, .39), (.24, .055, .35)], .025, "cyan", "core", 8)


def join_and_export(asset_id, design):
    bpy.ops.object.select_all(action="DESELECT")
    for part in PARTS:
        part.select_set(True)
    bpy.context.view_layer.objects.active = PARTS[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = asset_id
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    minimum = min((obj.matrix_world @ vertex.co).z for vertex in obj.data.vertices)
    for vertex in obj.data.vertices:
        vertex.co.z -= minimum
    obj.data.update()
    bpy.context.view_layer.update()
    obj["asset_id"] = asset_id
    obj["design"] = design
    obj["origin_contract"] = "bottom centre; +Y display front; Godot -Z"
    obj.data.calc_loop_triangles()
    triangles = len(obj.data.loop_triangles)
    assert triangles <= 5000, (asset_id, triangles)
    source = SOURCE / (asset_id + ".blend")
    bpy.ops.wm.save_as_mainfile(filepath=str(source))
    file = EXPORT / (asset_id + ".glb")
    bpy.ops.export_scene.gltf(filepath=str(file), export_format="GLB", use_selection=True,
        export_yup=True, export_animations=False, export_skins=False,
        export_cameras=False, export_lights=False, export_image_format="AUTO")
    shutil.copy2(file, MODELS / file.name)
    blob = file.read_bytes()
    size = struct.unpack_from("<I", blob, 12)[0]
    gltf = json.loads(blob[20:20 + size])
    assert gltf.get("images") and all("bufferView" in image for image in gltf["images"])
    assert all("COLOR_0" not in primitive["attributes"] for mesh in gltf["meshes"] for primitive in mesh["primitives"])
    dimensions = list(obj.dimensions)
    record = {
        "id": asset_id, "design": design, "source": str(source.relative_to(ROOT)),
        "export": str(file.relative_to(ROOT)), "game": str((MODELS / file.name).relative_to(ROOT)),
        "triangles": triangles, "materials": len(gltf.get("materials", [])),
        "material_names": [mat["name"] for mat in gltf["materials"]],
        "dimensions_blender_xyz": dimensions,
        "dimensions_godot_xyz": [dimensions[0], dimensions[2], dimensions[1]],
        "origin": "bottom centre", "source_forward": "+Y", "godot_forward": "-Z",
        "texture_strategy": "embedded sRGB palette; UV Palette; no COLOR_0 or post-import dependency",
        "previews": [str((QA / (asset_id + suffix + ".png")).relative_to(ROOT)) for suffix in ["_preview", "_transparent"]],
    }
    print("ARTIFACT_READY", asset_id, triangles, dimensions, flush=True)
    return record


def render(asset_id, transparent=False):
    scene = bpy.context.scene
    for obj in list(scene.objects):
        if obj.type in ["CAMERA", "LIGHT"]:
            bpy.data.objects.remove(obj, do_unlink=True)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 28
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 700
    scene.render.resolution_y = 700
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "AgX"
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.028, .045, .105, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .4
    target = Vector((0, 0, .48))
    bpy.ops.object.camera_add(location=(1.7, 4.6, 2.8))
    camera = bpy.context.object
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 1.27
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
    scene.render.filepath = str(QA / (asset_id + suffix + ".png"))
    bpy.ops.render.render(write_still=True)


def main():
    make_palette()
    records = []
    for asset_id, builder, description in [
        ("artifact_charge_pin", build_charge_pin, "Gold-orange forked capacitor with blue charge window"),
        ("artifact_conduction_ring", build_conduction_ring, "Open mint hexagon router, four gold ports and floating diamond core"),
        ("artifact_echo_coil", build_echo_coil, "Coral tuning-fork resonator with violet horns and twin gold helices"),
    ]:
        reset()
        builder()
        records.append(join_and_export(asset_id, description))
        if not args.skip_render:
            render(asset_id)
            render(asset_id, transparent=True)
    report = {"generator": "tools/blender/build_brawler_artifacts.py", "blender_version": bpy.app.version_string, "assets": records}
    (EXPORT / "artifact-brawler-manifest.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print("ALL_ARTIFACTS_COMPLETE", flush=True)


if __name__ == "__main__":
    main()
