"""Build Cangming's reusable granite outcrops, boulders and shore gravel.

Run with Blender --background --factory-startup --python tools/blender/build_cangming_rocks.py
Each mesh is one metre across and sits on Z=0. The display positions separate
the source pieces in Blender. Only local geometry is instanced in the game.
"""
import math
import os
import random
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "art/source/four-continents/rocks.blend"
ASSET = ROOT / "web-art-lab/public/maps/four-continents/rocks.glb"
if os.environ.get("CANGMING_BAKE_STAGE"):
    stage = Path(os.environ["CANGMING_BAKE_STAGE"]).resolve()
    SOURCE, ASSET = stage / "rocks.blend", stage / "rocks.glb"

# Each row describes a fractured block. Front faces point towards Blender -Y.
# x, y, base, width, depth, height, yaw, cap gradient, lateral shear.
# The blocks overlap inside the rock but remain separately editable islands.
FORMS = {
    "RockA": [
        (-.07, .07, 0, .91, .83, .96, 12, -.19, .08),
        (.32, -.18, .01, .36, .50, .48, -7, -.32, .05),
        (-.12, -.32, .02, .54, .29, .27, 18, .12, .03),
    ],
    "RockB": [
        (-.13, .02, 0, .70, .92, .98, -18, .17, -.18),
        (.24, -.07, 0, .46, .72, .81, -15, -.29, -.14),
        (.31, .22, .02, .28, .42, .46, -18, -.16, -.05),
    ],
    "RockC": [
        (.03, .08, 0, .87, .79, .71, 4, -.30, .10),
        (-.13, .14, .44, .71, .64, .46, 12, -.23, .07),
        (-.23, -.21, .01, .41, .52, .52, -22, .21, .04),
        (.16, -.28, .01, .55, .32, .22, -11, -.18, .03),
    ],
    "CliffA": [
        (-.01, .15, 0, .97, .56, .72, 1, .09, .03),
        (-.30, -.06, 0, .43, .69, .59, 12, -.12, .04),
        (-.26, .05, .42, .52, .71, .45, 5, .16, .01),
        (.13, .02, .02, .36, .73, .96, -8, -.16, -.05),
        (.36, .04, 0, .26, .69, .67, -4, -.05, -.02),
        (.34, -.12, .50, .27, .40, .23, -16, -.25, -.05),
        (-.02, -.28, .02, .18, .31, .52, -8, .11, -.02),
        (.12, -.36, 0, .30, .28, .29, 8, -.09, .04),
        (-.31, -.41, 0, .29, .17, .22, 14, -.24, .03),
        (.35, -.29, 0, .22, .27, .19, 18, .16, -.03),
    ],
    "CliffB": [
        (.01, .19, 0, .88, .57, .69, 3, -.12, -.06),
        (-.27, .04, 0, .38, .73, .99, -11, .17, .11),
        (-.39, -.11, .03, .26, .50, .69, -14, .23, .10),
        (.02, .01, 0, .26, .65, .78, -14, -.15, .11),
        (-.16, -.27, 0, .26, .38, .62, -9, .19, .08),
        (.28, .12, 0, .33, .72, .58, -18, -.28, .07),
        (.31, -.08, .38, .35, .46, .29, -4, -.17, .05),
        (.14, -.24, 0, .33, .41, .31, -2, .24, .08),
        (.37, -.17, 0, .25, .32, .23, -15, -.31, .03),
        (-.29, -.38, 0, .28, .22, .21, 2, -.14, .05),
    ],
    "CliffC": [
        (.01, .14, 0, .92, .62, .62, -6, -.06, -.05),
        (.14, .12, .39, .65, .66, .46, -6, .29, .03),
        (.25, .17, .71, .42, .56, .29, -7, -.11, .03),
        (-.24, .06, .34, .53, .62, .38, 3, .07, -.01),
        (-.30, -.08, 0, .42, .65, .44, 2, .18, -.06),
        (.16, -.19, 0, .59, .48, .36, -12, .11, .01),
        (.29, -.21, .25, .41, .36, .26, -9, .15, .03),
        (-.09, -.17, 0, .26, .44, .54, -5, .11, .03),
        (-.11, -.39, 0, .43, .23, .20, 14, -.04, -.01),
        (.28, -.36, 0, .34, .21, .13, 7, -.17, -.03),
    ],
    # Long horizontal joints and an offset, undercut cap. The exposed
    # seams survive the high oblique camera used on the resource routes.
    "CliffD": [
        (.01, .19, 0, .91, .56, .86, 3, .09, -.03),
        (-.04, -.03, 0, .97, .68, .33, 5, .10, -.02),
        (.02, -.08, .22, .91, .62, .25, 3, .13, -.04),
        (.03, -.03, .39, .85, .55, .26, 4, .17, .03),
        (-.12, .02, .55, .67, .56, .24, 7, .15, .03),
        (-.14, .05, .73, .71, .61, .17, 4, .19, .01),
        (.32, .06, .53, .35, .55, .21, -6, -.08, -.06),
        (-.26, -.32, 0, .45, .30, .24, 10, .23, .04),
        (.29, -.38, .02, .37, .28, .18, 3, -.11, .03),
    ],
    # A leaning wedge, separated spall and two generations of fallen talus.
    "CliffE": [
        (.04, .22, 0, .93, .54, .61, -10, -.18, .04),
        (-.24, .10, 0, .52, .61, .99, 17, -.34, .18),
        (-.32, -.12, 0, .31, .50, .68, 11, -.16, .08),
        (.11, .06, 0, .31, .52, .78, 7, -.35, .22),
        (.29, -.05, 0, .42, .55, .46, -4, -.21, .09),
        (-.15, -.23, .01, .33, .48, .34, 29, .34, -.10),
        (.06, -.31, .01, .20, .23, .25, 7, -.26, .04),
        (.31, -.33, .02, .26, .27, .15, -13, .27, -.02),
        (-.29, -.45, 0, .29, .26, .11, 26, -.16, .04),
        (-.02, -.47, 0, .16, .19, .13, 37, .30, -.02),
    ],
}


def scree(rng):
    """Short runout fan with a fractured chunk at the head and smaller chips."""
    for x, y, size in [
        (-.19, .16, .42), (.15, .12, .28), (-.03, -.14, .23),
        (-.38, -.10, .13), (-.26, -.24, .10), (.30, -.09, .17),
        (.38, .17, .13), (.05, .33, .16), (.13, -.27, .15),
        (.35, -.34, .08), (-.06, -.44, .07), (.21, -.39, .06),
    ]:
        yield (x, y, 0, size, size * rng.uniform(.58, .92), size * rng.uniform(.6, 1.0),
               rng.uniform(-60, 60), rng.uniform(-.27, .27), size * .18)


def add_block(points, faces, tone, rng, block, gravel):
    x, y, base, width, depth, height, yaw, slope, shear = block
    angle = math.radians(yaw)
    c, s = math.cos(angle), math.sin(angle)
    # A rectangular joint system with independent broken corners. Each
    # shoulder follows the cap dip but has its own weathering depth.
    a, b, d, e, f, g, h, j = (rng.uniform(.05, .39) for _ in range(8))
    outline = [(-.5 + a, -.5), (.5 - b, -.5), (.5, -.5 + d), (.5, .5 - e),
               (.5 - f, .5), (-.5 + g, .5), (-.5, .5 - h), (-.5, -.5 + j)]
    if gravel:
        outline = [outline[i] for i in (0, 1, 3, 4, 6)]
    n = len(outline)
    dip = rng.uniform(-.23, .20)
    lean = rng.uniform(-.03, .15)
    shoulder = rng.uniform(.67, .85)
    cap = rng.uniform(.59, .84)
    stone_tone = rng.uniform(.78, 1.13)
    corners = [1 + u * slope + v * dip + rng.uniform(-.045, .045) for u, v in outline]
    profile = [(0, .86), (.20, 1), (shoulder, .94), (1, cap)]
    if gravel:
        profile = [(0, .94), (.58, 1), (1, cap)]
    start = len(points)
    for level, radius in profile:
        ring = len(points)
        for k, (u, v) in enumerate(outline):
            t = level if level in (0, 1) else level + rng.uniform(-.085, .085)
            expand = radius * rng.uniform(.92, 1.08)
            local_x = width * u * expand + t * shear
            local_y = depth * (v * expand + t * lean)
            points.append(Vector((x + local_x*c - local_y*s, y + local_x*s + local_y*c,
                                  base + t * height * corners[k])))
            # Cool dark recesses and a warm quartz-rich weathering rind.
            tone.append(stone_tone * (.79 if level == 0 else 1.07 if level == 1 else 1.0))
            if ring > start:
                i, j = ring + k, ring + (k + 1) % n
                faces.append((i - n, j - n, j, i))
    faces.append(tuple(reversed(range(start, start + n))))
    faces.append(tuple(range(ring, ring + n)))


def color_and_uv(mesh, tone):
    mesh.calc_loop_triangles()
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices],
                                [tri.vertices[:] for tri in mesh.loop_triangles], all_triangles=True)
    colors = mesh.color_attributes.new(name="Granite", type="FLOAT_COLOR", domain="CORNER")
    uv = mesh.uv_layers.new(name="Stone")
    directions = []
    for i in range(24):
        z = math.sqrt((i+.5)/24)
        radius = math.sqrt(1-z*z)
        directions.append((radius*math.cos(i*2.399963), radius*math.sin(i*2.399963), z))
    for face in mesh.polygons:
        normal = face.normal
        axis = Vector((0, 1, 0)) if abs(normal.z) > .85 else Vector((0, 0, 1))
        u = normal.cross(axis).normalized()
        v = normal.cross(u)
        rays = [u*x + v*y + normal*z for x, y, z in directions]
        for index in face.loop_indices:
            vi = mesh.loops[index].vertex_index
            p = mesh.vertices[vi].co
            # Bias into this face so creases do not accidentally shadow their
            # own surface. Rays hit the actual neighbouring blocks.
            origin = p.lerp(face.center, .03) + normal * .004
            occ = 0
            for ray in rays:
                hit = tree.ray_cast(origin, ray, .26)
                if hit[0] is not None:
                    occ += 1 - hit[3] / .26
            warmth = max(0, normal.z) * .65 + p.z * .35
            light = tone[vi] * (.66 + .34*min(1, p.z*2)) * (1 - .73*occ / len(rays))
            color = (.226 + .132*warmth, .228 + .096*warmth, .221 + .062*warmth)
            colors.data[index].color = (*(light*channel for channel in color), 1)
            uv.data[index].uv = (p.dot(u), p.dot(v))


def finish_rock(name, points, faces, tone, material, position, starts):
    for axis in range(3):
        lower, upper = min(p[axis] for p in points), max(p[axis] for p in points)
        for p in points:
            p[axis] = (p[axis] - lower)/(upper - lower) - (.5 if axis < 2 else 0)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    assert not mesh.validate(), name
    color_and_uv(mesh, tone)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    obj.data.materials.append(material)
    # A single instance can span several ground facets. Export the bottom
    # loop of each independent foot, omitting beds stacked on other beds.
    # Encoded in game coordinates as [count, x, y, z, ..., count, ...].
    feet = []
    for start, end in zip(starts, starts[1:]+[len(points)]):
        low = min(v.z for v in points[start:end])
        if low > .085:
            continue
        loop = [v for v in points[start:end] if v.z-low < 1.e-5]
        feet.append(float(len(loop)))
        for v in loop:
            feet.extend(round(k, 5) for k in (v.x, v.z, -v.y))
    obj["feet"] = feet
    print(name, len(mesh.loop_triangles), "triangles")


def make_rock(name, blocks, rng, material, position):
    points, faces, tone, starts = [], [], [], []
    for block in blocks:
        starts.append(len(points))
        add_block(points, faces, tone, rng, block, name == "Scree")
    finish_rock(name, points, faces, tone, material, position, starts)


# The old cliffs stand upright against a 20 m scarp. These separate, shallow
# outcrops follow mountain slopes. The profile runs *along* the strike so
# that its crest, stepped seams and saddles survive a 56 degree camera.
# (left, right, transverse offset, bed width, yaw, dip, crest heights)
CAPS = {
    "CliffSpur": [
        (-.51, .34, .13, .41, 8, .08, (.22, .46, .72, .68, .97, 1, .52)),
        (-.31, .49, -.07, .30, 10, .06, (.31, .62, .48, .72, .74, .32, .17)),
        (-.45, .03, -.25, .22, 16, .04, (.12, .26, .47, .38, .16)),
        (.06, .33, -.27, .17, -12, .02, (.21, .37, .35, .08)),
    ],
    "CliffFin": [
        (-.43, .09, .16, .22, -26, -.10, (.28, .55, .46, .73, 1, .70)),
        (-.27, .27, .04, .26, -24, -.08, (.22, .38, .62, .84, .68, .29)),
        (.03, .47, .12, .22, -32, -.07, (.18, .47, .71, .57, .24)),
        (-.53, .02, -.18, .22, -20, -.05, (.09, .34, .42, .58, .21)),
        (-.14, .22, -.27, .17, -18, -.07, (.12, .41, .27, .13)),
    ],
    "CliffCrown": [
        (-.48, .24, .14, .39, -14, .13, (.20, .53, .63, .48, .97, .84, .39)),
        (.00, .52, .12, .42, 12, .12, (.43, .82, .61, .52, .18)),
        (-.27, .09, -.09, .31, -16, .10, (.25, .64, 1.12, .71, .23)),
        (-.51, -.14, -.15, .22, 25, .06, (.19, .28, .52, .32, .18)),
        (.04, .37, -.22, .23, 15, .09, (.14, .42, .53, .23)),
    ],
    "CliffBench": [
        (-.45, .27, .21, .32, 2, -.04, (.42, .8, .89, 1, .95, .71)),
        (-.25, .52, .05, .33, 7, -.05, (.39, .72, .75, .62, .71, .55, .23)),
        (-.49, .36, -.14, .28, 8, -.04, (.13, .41, .48, .43, .56, .33, .18)),
        (-.33, .23, -.31, .16, 5, -.03, (.07, .23, .33, .36, .23, .14)),
    ],
    "CliffShoulder": [
        (-.53, .37, .12, .46, -6, .12, (.14, .29, .61, .73, .96, .89, .68)),
        (-.31, .27, -.09, .39, -1, .04, (.16, .49, .57, .54, .68, .34)),
        (.12, .52, -.03, .34, 21, .08, (.19, .43, .88, .47, .14)),
        (-.23, .14, -.31, .20, 5, .05, (.13, .26, .38, .22, .08)),
    ],
    "CliffPinnacle": [
        (-.46, .29, .11, .39, -18, .06, (.12, .37, .84, .74, 1.17, .57, .23)),
        (-.12, .46, .21, .34, 4, .02, (.21, .67, .99, .61, .44, .20)),
        (-.33, .28, -.12, .35, -12, .09, (.21, .57, .53, .86, .39, .16)),
        (-.54, -.09, -.06, .26, -36, -.11, (.10, .38, .62, .44, .18)),
        (.03, .51, -.22, .27, -32, .12, (.46, .31, .55, .24, .08)),
        (-.35, .01, -.31, .18, -6, .03, (.13, .36, .29, .11)),
    ],
}


def add_bed(points, faces, tone, rng, bed):
    left, right, transverse, width, yaw, dip, profile = bed
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    start = len(points)
    albedo = rng.uniform(.90, 1.12)
    # The downslope break is a narrow pair of bevels. Heights on either
    # side of the ridge line fall away at different rates.
    section = [(-.48, 0), (.43, 0), (.50, .38), (.37, .72),
               (.08, 1), (-.12, .88), (-.37, .62), (-.51, .32)]
    n = len(section)
    for k, peak in enumerate(profile):
        end = k == 0 or k == len(profile)-1
        t = (k + (0 if end else rng.uniform(-.20, .20))) / (len(profile)-1)
        station = (right-left)*(t-.5)
        span = width * rng.uniform(.42, .69) if end else width * rng.uniform(.9, 1.18)
        offset = rng.uniform(-.13, .13)*width
        ring = len(points)
        for side, level in section:
            z = peak * level * rng.uniform(.91, 1.05)
            along = station + (rng.uniform(-.02, .02) if not end else 0.)
            across = span*side + offset + dip*z
            points.append(Vector(((left+right)*.5 + along*c - across*s,
                                  transverse + along*s + across*c, z)))
            tone.append(albedo * (.78 + .31*level) * rng.uniform(.96, 1.04))
        if k:
            for j in range(n):
                a, b = ring+j, ring+(j+1) % n
                faces.append((a-n, b-n, b, a))
    faces.append(tuple(reversed(range(start, start+n))))
    faces.append(tuple(range(ring, ring+n)))


def make_cap(name, beds, rng, material, position):
    points, faces, tone, starts = [], [], [], []
    for bed in beds:
        starts.append(len(points))
        add_bed(points, faces, tone, rng, bed)
    finish_rock(name, points, faces, tone, material, position, starts)


def make_skyline(source, col):
    """Preserve the local pivot, envelope and AO of a distant outcrop."""
    obj = bpy.data.objects.new(source.name + "_Far", source.data.copy())
    bpy.context.collection.objects.link(obj)
    obj.location = ((col % 6 - 2.5)*1.5, 7.2 + 1.8*(col // 6), 0)
    bpy.context.view_layer.objects.active = obj
    modifier = obj.modifiers.new("Strategic outline", "DECIMATE")
    modifier.ratio = .29
    modifier.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    mesh = obj.data
    mesh.name = obj.name
    # The collapse can place a corner outside the original footprint. Keep
    # all six bounding planes fixed so high points do not pop when zooming.
    for axis in range(3):
        lo = min(v.co[axis] for v in mesh.vertices)
        hi = max(v.co[axis] for v in mesh.vertices)
        for v in mesh.vertices:
            v.co[axis] = (v.co[axis] - lo)/(hi - lo) - (.5 if axis < 2 else 0)
    mesh.update()
    assert not mesh.validate() and mesh.color_attributes.get("Granite")
    assert len(mesh.loop_triangles) <= 180


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = bpy.data.materials.new("Weathered granite")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    vertex = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    vertex.layer_name = "Granite"
    vertex.location = (-400, 300)
    mat.node_tree.links.new(vertex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = .91
    bsdf.inputs["Metallic"].default_value = 0
    for i, (name, blocks) in enumerate(FORMS.items()):
        # Independent seeds keep unrelated silhouettes stable when editing a block.
        make_rock(name, blocks, random.Random(809 + i), mat, ((i % 3-1)*1.5, i//3*1.8, 0))
    make_rock("Scree", list(scree(random.Random(197))), random.Random(283), mat, (3, 0, 0))
    for i, (name, beds) in enumerate(CAPS.items()):
        make_cap(name, beds, random.Random(2320+i), mat, ((i-2)*1.5, 5.4, 0))
    cliffs = [name for name in [*FORMS, *CAPS] if name.startswith("Cliff")]
    for i, name in enumerate(cliffs):
        make_skyline(bpy.data.objects[name], i)
    SOURCE.parent.mkdir(parents=True, exist_ok=True)
    ASSET.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE))
    bpy.ops.export_scene.gltf(filepath=str(ASSET), export_format="GLB", export_vertex_color="MATERIAL",
                              export_extras=True)


if __name__ == "__main__":
    main()
