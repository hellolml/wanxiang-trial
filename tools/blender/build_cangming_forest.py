"""Cangming tree LODs from the project's Quaternius Nature MegaKit (CC0).

Each column is one species. Rows share a metre-high silhouette and the original
trunk pivot. Only local geometry is used in game. Reuse existing texture files.
"""
import json
import math
import os
import random
import struct
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
VENDOR = ROOT / "web-art-lab/public/vendor/quaternius-nature-megakit"
SOURCE = ROOT / "art/source/four-continents/forest.blend"
ASSET = ROOT / "web-art-lab/public/maps/four-continents/forest.glb"
if os.environ.get("CANGMING_BAKE_STAGE"):
    stage = Path(os.environ["CANGMING_BAKE_STAGE"]).resolve()
    SOURCE, ASSET = stage / "forest.blend", stage / "forest.glb"
KINDS = ("Pine_5", "Pine_1", "Pine_4", "CommonTree_3")


def read_tree(kind):
    """Read the two indexed primitives of the bundled, unscaled single-node trees."""
    data = json.loads((VENDOR / f"{kind}.gltf").read_text())
    blob = (VENDOR / data["buffers"][0]["uri"]).read_bytes()

    def unpack(index):
        acc = data["accessors"][index]
        view = data["bufferViews"][acc["bufferView"]]
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        fmt = {"VEC3": "<3f", "VEC2": "<2f", "SCALAR": "<H"}[acc["type"]]
        stride = view.get("byteStride", struct.calcsize(fmt))
        assert acc["componentType"] == (5123 if fmt == "<H" else 5126)
        return [struct.unpack_from(fmt, blob, start+i*stride) for i in range(acc["count"])]

    parts = data["meshes"][0]["primitives"]
    points = [unpack(p["attributes"]["POSITION"]) for p in parts]
    lo = min(y for pts in points for x, y, z in pts)
    hi = max(y for pts in points for x, y, z in pts)
    for part, vertices in zip(parts, points):
        idx = [i for i, in unpack(part["indices"])]
        uv = [(u, 1-v) for u, v in unpack(part["attributes"]["TEXCOORD_0"])]
        yield ([Vector((x, -z, y-lo))/(hi-lo) for x, y, z in vertices],
               [idx[i:i+3] for i in range(0, len(idx), 3)], uv)


def mesh_object(name, location, vertices, faces, uv, material):
    geo = bpy.data.meshes.new(name)
    geo.from_pydata(vertices, [], faces)
    geo.update()
    geo.materials.append(material)
    if uv:
        layer = geo.uv_layers.new(name="UVMap")
        for loop in geo.loops:
            layer.data[loop.index].uv = uv[loop.vertex_index]
    obj = bpy.data.objects.new(name, geo)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    return obj


def simplify_bark(obj, budget):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.000005)
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.polygons) > budget:
        bpy.context.view_layer.objects.active = obj
        modifier = obj.modifiers.new("Reduce trunk and small branches", "DECIMATE")
        modifier.ratio = budget / len(mesh.polygons)
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    for poly in obj.data.polygons:
        poly.use_smooth = True


def fronds(vertices, faces):
    # The original glTF splits some vertices along UV and smoothing seams.
    by_point = {}
    for a, b, c in faces:
        keys = [tuple(round(k, 5) for k in vertices[i]) for i in (a, b, c)]
        cluster = by_point.setdefault(keys[0], {keys[0]})
        for key in keys[1:]:
            other = by_point.get(key, {key})
            if other is cluster:
                continue
            for pt in other:
                by_point[pt] = cluster
                cluster.add(pt)
    groups = {}
    for i, point in enumerate(vertices):
        key = tuple(round(k, 5) for k in point)
        groups.setdefault(id(by_point[key]), {})[key] = i
    return [list(g.values()) for g in groups.values()]


def branches(source, broad, far=False):
    """Keep each pine bough's bent spine. Thin deciduous leaves in local clumps."""
    points, faces, uv = source
    groups = fronds(points, faces)
    rng = random.Random(703)
    vertices, polys, coords = [], [], []
    if broad:
        # Sample over the whole canopy, including the slender outer branches.
        assert all(len(group) == 4 for group in groups)
        for group in rng.sample(groups, 30 if far else 176):
            center = sum((points[i] for i in group), Vector()) / 4
            scale = (4.69 if far else 2.04) * rng.uniform(.85, 1.12)
            offset = len(vertices)
            order = sorted(group, key=lambda i: math.atan2(uv[i][1]-.5, uv[i][0]-.5))
            for i in order:
                vertices.append(center+(points[i]-center)*scale)
                coords.append(uv[i])
            polys.append(tuple(range(offset, offset+4)))
    else:
        for group in groups:
            assert len(group) in (16, 19)
            def nearest(u, v):
                return min(group, key=lambda i: (uv[i][0]-u)**2+(uv[i][1]-v)**2)

            base, tip = nearest(.5, 0), nearest(.5, 1)
            left, right = nearest(.15, .5), nearest(.8, .5)
            if far:
                # One triangle per frond. Move its widest edge toward the
                # root and match the area of the original four-point fan.
                start = len(vertices)
                root = points[left].lerp(points[right], .5).lerp(points[base], .65)
                wing = (points[left]-points[right]) * .61
                vertices.extend((root+wing, points[tip].copy(), root-wing))
                polys.append((start, start+1, start+2))
            else:
                center = nearest(.5, .5)
                edge = [base, nearest(.27, .27), left, nearest(.32, .71),
                        tip, nearest(.71, .71), right, nearest(.74, .26)]
                edge = list(dict.fromkeys(i for i in edge if i != center))
                start = len(vertices)
                for i in [center, *edge]:
                    vertices.append(points[i])
                    coords.append(uv[i])
                for i in range(len(edge)):
                    polys.append((start, start+1+i, start+1+(i+1) % len(edge)))
    # All levels must keep the crown's measured extents.
    if far or broad:
        for axis in range(3):
            lo, hi = min(v[axis] for v in points), max(v[axis] for v in points)
            a, b = min(v[axis] for v in vertices), max(v[axis] for v in vertices)
            for v in vertices:
                v[axis] = lo + (v[axis]-a) * (hi-lo) / (b-a)
    return vertices, polys, coords

def far_tree(name, location, leaves, broad, material):
    # Solid pennants stay visible when sub-pixel texture alpha is mip-filtered.
    points, faces, _ = branches(leaves, broad, far=True)
    base = len(points)
    for z, r in ((0., .026), (.57, .011)):
        for i in range(5):
            angle = math.tau*i/5
            points.append(Vector((r*math.cos(angle), r*math.sin(angle), z)))
    for i in range(5):
        a, b = base+i, base+(i+1) % 5
        faces.append((a, b, b+5, a+5))
    obj = mesh_object(name, location, points, faces, None, material)
    colors = obj.data.color_attributes.new(name="Tint", type="FLOAT_COLOR", domain="POINT")
    foliage = (.093, .16, .036) if broad else (.044, .122, .038)
    for i, v in enumerate(points):
        if i < base:
            colors.data[i].color = (*[c*(.58+.61*v.z) for c in foliage], 1.)
        else:
            colors.data[i].color = (.094, .055, .031, 1.)


def make_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat, next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = {name: make_material(name) for name in ("Bark_NormalTree", "Leaf_Pine_C", "Leaves_NormalTree_C")}
    tint, shader = make_material("Distant canopies")
    attr = tint.node_tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Tint"
    attr.location = (-360, 210)
    tint.node_tree.links.new(attr.outputs["Color"], shader.inputs["Base Color"])
    for column, kind in enumerate(KINDS):
        bark, crown = read_tree(kind)
        broad = kind.startswith("Common")
        leaf_mat = mats["Leaves_NormalTree_C" if broad else "Leaf_Pine_C"][0]
        x = (column-1.5)*1.23
        for level, budget in (("Near", 880), ("Mid", 128)):
            location = (x, 0 if level == "Near" else 1.3, 0)
            trunk = mesh_object(f"{kind}_{level}_Bark", location, *bark, mats["Bark_NormalTree"][0])
            simplify_bark(trunk, budget)
            leaf = crown if level == "Near" else branches(crown, broad)
            mesh_object(f"{kind}_{level}_Leaves", location, *leaf, leaf_mat)
        far_tree(f"{kind}_Far", (x, 2.6, 0), crown, broad, tint)

    SOURCE.parent.mkdir(parents=True, exist_ok=True)
    ASSET.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(ASSET), export_format="GLB", export_vertex_color="MATERIAL")
    # Preview links only. The game loads the original textures just once.
    for name, (mat, shader) in mats.items():
        texture = mat.node_tree.nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(VENDOR / f"{name}.png"))
        texture.image.filepath = "//" + os.path.relpath(VENDOR / f"{name}.png", SOURCE.parent)
        texture.location = (-430, 210)
        mat.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
        mat.node_tree.links.new(texture.outputs["Alpha"], shader.inputs["Alpha"])
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE), relative_remap=False)


if __name__ == "__main__":
    main()
