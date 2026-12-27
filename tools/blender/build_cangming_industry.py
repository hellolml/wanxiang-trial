"""Rebuild the editable bridge and oil island kit for 沧溟四洲.
Run with Blender --background --factory-startup --python tools/blender/build_cangming_industry.py.
Coordinates are metres, +Z up. The pier and portal origins sit on the road,
and the island origin sits at sea level with its slipway towards -Y.
"""
import math
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from architectural_ao import bake

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'art/source/four-continents'
RUNTIME = ROOT / 'web-art-lab/public/maps/four-continents'
if os.environ.get('CANGMING_BAKE_STAGE'):
    SOURCE = RUNTIME = Path(os.environ['CANGMING_BAKE_STAGE']).resolve()
SOURCE.mkdir(parents=True, exist_ok=True)
RUNTIME.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = 'METRIC'
bpy.context.preferences.filepaths.save_version = 0

# Pale marine concrete, dark enamel steel and safety paint. Vertex colours keep
# all fittings in a single runtime material and allow baked corner occlusion.
STONE, LIGHT, EDGE = 'a0a9a3', 'd8d8c9', '77827e'
TEAL, DEEP, STEEL = '297774', '293e44', '516567'
DARK, GOLD, ORANGE, RED = '202f34', 'edb444', 'db7638', 'd54c35'
GLASS, LAMP = '285360', 'fff1b9'


def linear(color):
    def decode(channel):
        v = int(channel, 16) / 255
        return v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4
    return tuple(decode(color[i:i + 2]) for i in (0, 2, 4))


def ring(count, radius, phase=0):
    return [(radius * math.cos(i * math.tau / count + phase),
             radius * math.sin(i * math.tau / count + phase)) for i in range(count)]


class Assembly:
    """Each component can be edited as linked geometry in Blender edit mode."""
    def __init__(self):
        self.positions, self.faces, self.tints = [], [], []

    def loft(self, sections, color):
        n = len(sections[0])
        first = len(self.positions)
        for section in sections:
            self.positions.extend(section)
        self.faces.append(tuple(first + j for j in reversed(range(n))))
        for k in range(len(sections) - 1):
            for i in range(n):
                a = first + k * n + i
                b = first + k * n + (i + 1) % n
                self.faces.append((a, b, b + n, a + n))
        self.faces.append(tuple(len(self.positions) - n + j for j in range(n)))
        self.tints.extend([linear(color)] * (len(self.faces) - len(self.tints)))

    def box(self, center, size, color, cut=0, angle=0):
        x, y, z = center
        w, d, h = (m / 2 for m in size)
        a, b = math.cos(angle), math.sin(angle)
        c = min(cut, w * .8, d * .8)
        outline = [(-w, -d), (w, -d), (w, d), (-w, d)]
        if c:
            outline = [(-w+c, -d), (w-c, -d), (w, -d+c), (w, d-c),
                       (w-c, d), (-w+c, d), (-w, d-c), (-w, -d+c)]
        self.loft([[(x + u*a - v*b, y + u*b + v*a, z + t)
                    for u, v in outline] for t in (-h, h)], color)

    def pipe(self, start, end, radius, color, sides=8, phase=0):
        axis = (Vector(end) - Vector(start)).normalized()
        u = axis.cross(Vector((0, 1, 0)) if abs(axis.z) > .9 else Vector((0, 0, 1))).normalized()
        v = axis.cross(u)
        offset = [a*u + b*v for a, b in ring(sides, radius, phase)]
        self.loft([[Vector(p) + q for q in offset] for p in (start, end)], color)

    def finish(self, name, offset):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.positions, [], self.faces)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = offset
        mat = bpy.data.materials.new(name + ' paint')
        mat.use_nodes = True
        mesh.materials.append(mat)
        bpy.context.view_layer.update()
        # Bake at mesh corners before folding paint into the AO vertex layer.
        ao = bake([(obj, None)])[name]
        attr = mesh.color_attributes['ArchitecturalAO']
        attr.name = 'Finish'
        for polygon, tint in zip(mesh.polygons, self.tints):
            for index in polygon.loop_indices:
                attr.data[index].color = tuple(c * ao[index] for c in tint) + (1.,)
        mesh.materials[0] = mat
        shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        vertex = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        vertex.layer_name = attr.name
        mat.node_tree.links.new(vertex.outputs['Color'], shader.inputs['Base Color'])
        shader.inputs['Roughness'].default_value = .76
        shader.inputs['Metallic'].default_value = .12
        mesh.calc_loop_triangles()
        print(name, len(mesh.loop_triangles), 'triangles')


def build_portal():
    p = Assembly()
    for side in (-1, 1):
        x = 10.6 * side
        p.box((x, 0, .45), (3.5, 5.5, 3.5), DEEP, .45)
        p.box((x, 0, 2.45), (3.4, 5.25, .55), GOLD, .36)
        # Tapered legs, chamfered concrete corners, straight cable anchor zone.
        rings = []
        for z, cx, w, d in [(2.72, 10.6, 1.5, 2.3), (12, 10.6, 1.4, 2),
                            (22, 8.3, 1.2, 1.75), (37, 8.3, 1.1, 1.55)]:
            edge = [(-w+.32, -d), (w-.32, -d), (w, -d+.32), (w, d-.32),
                    (w-.32, d), (-w+.32, d), (-w, d-.32), (-w, -d+.32)]
            rings.append([(cx * side + u, v, z) for u, v in edge])
        p.loft(rings, LIGHT)
        # The fixed RTS camera sees this elevation almost straight on at the
        # north bridge. Recessed service panels break up the long pilaster.
        p.box((side*12.04, 0, 7.4), (.17, 2.4, 8.35), STEEL, .035)
        for z in (4.4, 7.4, 10.4):
            p.box((side*12.14, 0, z), (.12, 2.04, 2.44), STONE, .04)
            p.box((side*12.22, 0, z+.85), (.08, 1.28, .15), TEAL)
        x = side * 8.3
        for face in (-1, 1):
            p.box((x, face * 1.66, 28.7), (1.05, .44, 12.4), TEAL, .12)
            for i in range(7):
                p.box((x, face * 1.91, 23 + 1.8*i), (1.42, .54, .64), DEEP, .14)
                p.box((x, face * 2.2, 23 + 1.8*i), (.85, .15, .42), STONE)
        p.box((side*9.44, 0, 28.55), (.23, 2.2, 12.55), TEAL, .08)
        for face in (-1, 1):
            p.box((side*9.64, face*.48, 28.6), (.21, .13, 11.85), GOLD)
        for k in range(19):
            p.box((side*9.72, 0, 23.2+.6*k), (.13, .96, .11), LIGHT)
        for k in range(3):
            p.box((side*9.77, 0, 22.6+5.97*k), (.76, 2.43, .27), DEEP)
            p.box((side*10.17, 0, 22.6+5.97*k), (.11, 2.43, .13), ORANGE)
        p.box((x, 0, 35.6), (2.45, 3.55, .55), ORANGE, .26)
        p.box((x, 0, 37.1), (2.7, 3.86, .62), TEAL, .32)
        p.box((x, 0, 37.51), (2.4, 3.5, .2), STONE, .25)
        for dy in (-1.1, 1.1):
            p.pipe((x, dy, 37.6), (x, dy, 38.2), .24, RED)
            p.pipe((x, dy, 38.2), (x, dy, 38.45), .2, LAMP)
    for z, shade, h in [(17.1, DEEP, .24), (18, STONE, 1.6), (18.9, LIGHT, .24)]:
        p.box((0, 0, z), (17, 2.8, h), shade, .2)
    for face in (-1, 1):
        p.box((0, face*1.42, 18), (14.7, .1, .63), TEAL)
        for x in (-6.5, 0, 6.5):
            p.box((x, face*1.55, 17.86), (.77, .34, .34), GOLD)
    p.finish('Portal', (-34, 0, 13))


def build_pier():
    p = Assembly()
    p.box((0, 0, -1.85), (24.1, 6, 1.45), STONE, .75)
    p.box((0, 0, -2.7), (22, 5.1, .35), DEEP, .4)
    for x in (-7.8, 7.8):
        p.box((x, 0, -6.75), (3.3, 4.1, 8.5), EDGE, .48)
        p.box((x, 0, -7.1), (3.5, 4.3, .45), LIGHT, .48)
        p.box((x, 0, -10.8), (5.25, 6.6, 2.25), DEEP, .95)
        p.box((x, 0, -10.45), (5.4, 6.8, .55), GOLD, .95)
        p.box((x, 0, -22), (4.6, 5.2, 21), EDGE, .8)
    p.finish('Pier', (0, 0, 13))


def build_island():
    p = Assembly()
    # Top plane at 2.2m. The innermost 7 m are reserved for the extractor.
    for low, high, radius, color in [(-2, .55, 15.3, DEEP), (.55, 1.85, 15.1, EDGE),
                                     (1.85, 2.1, 15.38, STEEL), (2.1, 2.2, 15, STONE)]:
        p.pipe((0, 0, low), (0, 0, high), radius, color, 8, math.pi/8)
    for i in range(8):
        a = math.pi/4*i
        c, s = math.cos(a), math.sin(a)

        def point(x, y, z):
            return (x*c - y*s, x*s + y*c, z)

        def rail(x, y, z, w, d, h, color):
            p.box(point(x, y, z), (w, d, h), color, angle=a)

        # Painted inset hatches, curb, and paired mooring bollards. Leave the
        # flat face at -Y open, aligned with each island's approach slip.
        rail(0, -6.6, 2.214, 5.52, .2, .028, GOLD)
        if i in (0, 1, 3, 5, 7):
            for sign in (-1, 1):
                rail(2.95*sign, -10.65, 2.212, 1.36, 1.66, .024, STEEL)
                for k in range(5):
                    rail(2.95*sign, -11.22+k*.29, 2.23, 1.16, .112, .029, EDGE)
        if i in (1, 3, 5, 7):
            rail(0, -9.37, 2.214, 2.61, 2.12, .028, EDGE)
            rail(0, -9.37, 2.24, 2.32, 1.83, .035, STONE)
            for sign in (-1, 1):
                rail(.83*sign, -9.37, 2.27, .16, .61, .04, DEEP)
        if not i:
            for k in range(-4, 5):
                p.box((.72*k, -13.25, 2.224), (.39, .79, .048), GOLD, angle=.56)
        if i:
            rail(0, -13.4, 2.35, 11.1, .48, .3, DEEP)
            for k in range(-2, 3):
                rail(k*2.65, -13.45, 2.93, .13, .15, 1.03, ORANGE)
            rail(0, -13.45, 3.45, 10.8, .14, .12, GOLD)
            rail(0, -13.45, 2.98, 10.8, .1, .08, GOLD)
        for sign in (-1, 1):
            x = sign * 4.5
            rail(x, -14, 1.13, .78, 1.35, 2.1, DARK)
            rail(x, -14, 1.67, .81, 1.38, .34, GOLD)
            p.pipe(point(x, -12.7, 2.2), point(x, -12.7, 2.94), .22, STEEL)
            p.pipe(point(x, -12.7, 2.9), point(x, -12.7, 3.08), .32, GOLD)
    # Slightly inset ramp with two painted curbs and anti-slip cross strips.
    p.loft([[(-3.6, -24, z-2.85), (3.6, -24, z-2.85),
             (3.6, -13.78, z), (-3.6, -13.78, z)] for z in (1.48, 2.2)], EDGE)
    for x in (-3.27, 3.27):
        p.pipe((x, -13.85, 2.22), (x, -23.6, -.5), .16, GOLD, 6)
    for i in range(7):
        p.box((0, -14.37-i, 2.07-i*.279), (5.45, .1, .09), STEEL)
    # Twin horizontal storage tanks on saddles.
    p.box((0, 10.05, 2.36), (7.8, 4.9, .32), DEEP, .36)
    for y in (8.94, 11.2):
        p.pipe((-3.25, y, 3.67), (3.25, y, 3.67), 1.02, LIGHT, 14)
        for x in (-2.17, 2.17):
            p.box((x, y, 2.79), (.58, 2.16, .57), STEEL)
            p.pipe((x-.13, y, 3.67), (x+.13, y, 3.67), 1.07, TEAL, 14)
        p.pipe((0, y, 4.51), (0, y, 4.92), .4, STEEL)
        p.pipe((0, y, 4.92), (0, y, 5.01), .43, GOLD)
        p.pipe((3.2, y, 3.67), (4.21, y, 3.67), .18, ORANGE)
        p.pipe((4.21, y, 3.67), (4.21, y, 2.22), .18, ORANGE)
    # Enclosed control cabin, roof vents, perimeter service pipes.
    p.box((-10.34, 0, 2.41), (4.74, 6.72, .42), DEEP, .2)
    p.box((-10.34, 0, 3.98), (4.15, 6.13, 2.75), TEAL, .18)
    p.box((-10.34, 0, 5.43), (4.52, 6.52, .24), LIGHT, .2)
    for y in (-1.97, 0, 1.97):
        p.box((-8.24, y, 4.17), (.12, 1.66, 1.09), GLASS)
        p.box((-8.17, y, 3.64), (.12, 1.74, .12), LIGHT)
    for y in (-1.3, 1.3):
        p.box((-10.8, y, 5.87), (1.8, 1.9, .64), STEEL, .15)
        for j in range(5):
            p.box((-10.8, y-.6+j*.3, 6.2), (1.45, .15, .08), EDGE)
    for i, color in enumerate((GOLD, LIGHT, STEEL)):
        x = 8.1 + .47 * i
        p.pipe((x, -4.23, 2.64), (x, 4.2, 2.64), .18, color)
        p.pipe((x, 4.2, 2.64), (x-3.33, 7.53, 2.64), .18, color)
        p.pipe((x, -4.2, 2.64), (x-1.91, -6.11, 2.64), .18, color)
    for y in (-4, -1, 2, 4):
        p.box((8.56, y, 2.38), (1.65, .37, .36), STEEL)
    # Open steel lattice on one side keeps the central resource socket visible.
    p.box((11, -.6, 2.45), (3.55, 4, .5), DEEP, .21)
    for k in range(4):
        z = 2.68 + 2.5 * k
        r = 1.37 - k*.22
        q = r - .22
        color = ORANGE if k % 2 == 0 else LIGHT
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            foot = (11+a*r, -.6+b*r, z)
            p.pipe(foot, (11+a*q, -.6+b*q, z+2.5), .13, color, 6)
            p.pipe(foot, (11-b*q, -.6+a*q, z+2.5), .084, color, 5)
            p.pipe(foot, (11-b*r, -.6+a*r, z), .082, STEEL, 5)
    p.box((11, -.6, 12.72), (1.63, 1.63, .25), DEEP)
    p.pipe((11, -.6, 12.85), (11, -.6, 13.8), .16, GOLD)
    p.pipe((11, -.6, 13.8), (11, -.6, 14.2), .28, RED)
    p.finish('Island', (33, 0, 0))


def build_socket(ore=False):
    """Flush segmented aprons. Leave the actual resource models unobstructed."""
    p = Assembly()
    paint = '54cdbb' if ore else GOLD
    inner, outer = (1.80, 3.52) if ore else (1.23, 3.05)
    count = 6 if ore else 8
    for i in range(count):
        a = 2 * math.pi * i / count
        half = math.pi / count - .011
        # Individual recessed joints separate the poured slabs.
        section = [(r * math.cos(t), r * math.sin(t)) for r, t in
                   [(inner, a-half), (outer, a-half), (outer, a+half), (inner, a+half)]]
        p.loft([[(x, y, h) for x, y in section] for h in (-.22, .046)],
               ('88877a', '8e9082', '9c9d8d')[i % 3])
        def strip(radius, lateral, size, z, tint):
            c, s = math.cos(a), math.sin(a)
            p.box((radius*c-lateral*s, radius*s+lateral*c, z), size, tint, angle=a)
        d = (outer-.28)*math.cos(half)
        strip(d, 0, (.15, .97 if not ore else 1.42, .018), .054, paint)
        if i % 2:
            for k in (-1, 1):
                strip(d-.31, k*.62, (.16, .16, .042), .065, STEEL)
        else:
            strip(d-.37, 0, (.38, 1.1, .024), .056, DEEP)
            for k in range(-2, 3):
                strip(d-.37, k*.194, (.34, .069, .023), .074, EDGE)
    p.finish('OreBase' if ore else 'WellBase', (17 if ore else 7, 20, 0))


def build_landing():
    """Two quay cheeks flank a low, open launch ramp. Blender -Y faces the sea."""
    p = Assembly()
    # Slab sinks into the beach and disappears below the waterline.
    for i in range(6):
        y = -2.5 + (i+.5) * .84
        outline = [(-4.3,y-.408), (4.3,y-.408), (4.3,y+.408), (-4.3,y+.408)]
        p.loft([[(x, t, t*.235+z) for x, t in outline] for z in (-.35, .12)],
               '888f84' if i % 2 else '919888')
        for side in (-1, 1):
            p.box((side*3.78, y, y*.235+.158), (.43, .088, .048), GOLD)
    for side in (-1, 1):
        x = 5.7 * side
        p.box((x, .13, -.72), (3.05, 5.48, 2.25), EDGE, .39)
        p.box((x, .13, .45), (3.1, 5.52, .33), STONE, .42)
        p.box((x, -2.57, -.03), (2.37, .29, .34), DEEP, .08)
        for k in (-1, 1):
            p.box((x+k*.81, -2.65, -.05), (.46, .42, 1.28), DARK, .1)
            p.box((x+k*.81, -2.65, .39), (.47, .43, .145), GOLD, .1)
            p.box((x+k*.81, -1.84, .65), (.65, .78, .076), STEEL, .08)
            p.pipe((x+k*.81, -1.84, .67), (x+k*.81, -1.84, 1.12), .17, DEEP)
            p.pipe((x+k*.81, -1.84, 1.10), (x+k*.81, -1.84, 1.19), .255, GOLD)
        # Chipped edge paint, recessed utility hatch, reflector and mooring cleat.
        for k in range(6):
            p.box((x-side*1.14, -1.89+k*.75, .626), (.17, .49, .021), LIGHT)
        p.box((x, .63, .618), (1.26, 1.8, .039), DEEP, .13)
        p.box((x, .63, .646), (1.08, 1.58, .048), '677b76', .075)
        for y in (.12,.37,.62,.87,1.12):
            p.box((x, y, .675), (.84, .058, .02), STEEL)
        u = x+side*.98
        for j in range(4):
            p.pipe((u, 1.95, .60+j*.36), (u, 1.95, .96+j*.36), .145, ORANGE if j%2 else LIGHT)
        p.pipe((u, 1.95, 2.04), (u, 1.95, 2.23), .208, LAMP)
        p.pipe((u, -.81, .69), (u, -.81, .94), .12, DARK)
        p.pipe((u, -1.10, .94), (u, -.52, .94), .10, STEEL)
    p.finish('Landing', (-8, 22, 0))


def build_wingwall():
    """A descending concrete return, open drainage channel and painted end cap."""
    p = Assembly()
    for i in range(4):
        y = -1.2 - 2.4*i
        h = .97-i*.20
        p.box((0, y, (h-.42)*.5), (1.05, 2.36, h+.42), EDGE, .105)
        p.box((0, y, h+.03), (1.11, 2.37, .13), STONE, .094)
        p.box((0, y-.88, h+.107), (1.01, .28, .03), GOLD)
        for side in (-1,1):
            p.box((side*.535, y, .12), (.26, 2.25, .15), STEEL)
    p.box((0, -9.63, .16), (.89, .24, .48), GOLD)
    p.finish('Wingwall', (-16, 8, 0))


build_portal()
build_pier()
build_island()
build_socket()
build_socket(ore=True)
build_landing()
build_wingwall()
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / 'industry.blend'))
bpy.ops.export_scene.gltf(filepath=str(RUNTIME / 'industry.glb'), export_format='GLB',
                          export_vertex_color='MATERIAL', export_materials='EXPORT')
