#!/usr/bin/env python3
"""Build the Tideglass Academy environment kit using only local Blender.

/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
  --python tools/blender/build_academy_environment.py -- --output-root .

Authors meshes, shared vertex-colour PBR materials, editable blend files, GLBs,
and a rendered contact sheet. Metres; source +Y faces front; glTF faces -Z.
No collision, textures, external asset downloads or transparent render surfaces.
"""
from __future__ import annotations
import argparse
import json
import math
import random
import shutil
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument('--output-root', type=Path, default=Path(__file__).resolve().parents[2])
parser.add_argument('--skip-render', action='store_true')
parser.add_argument('--render-only', action='store_true')
parser.add_argument('--only', default='')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
ROOT = args.output_root.resolve()
SRC = ROOT / 'art/source/academy'
EXP = ROOT / 'art/export/academy'
GAME = ROOT / 'game/assets/models/academy'
QA = ROOT / 'work/art/academy'
for folder in (SRC, EXP, GAME, QA):
    folder.mkdir(parents=True, exist_ok=True)

PALETTE = {
    'ivory': 'D6D5C6', 'stone_light': 'ECE8D7', 'stone_shade': 'ABAFA8',
    'stone_blue': '9FAFB0', 'bronze': 'B79C69', 'gold': 'D8C18A',
    'bronze_dark': '605D4C', 'wood': '4A5A55', 'wood_dark': '253D3D',
    'wood_light': '6E7A67', 'tile': '355B65', 'tile_light': '577C83',
    'tile_dark': '294550', 'teal': '608A8C', 'crystal': '61C4D2',
    'crystal_light': 'AFE8E8', 'crystal_dark': '288DA5',
    'leaf': '5D805D', 'leaf_light': '8AA06B', 'leaf_dark': '345A45',
    'leaf_silver': 'A5B689', 'bark': '665F4C', 'bark_light': '827B5C',
    'soil': '464D41', 'flower': 'DDDABD', 'blue_flower': '75B7C1'
}
MATS = {}
PARTS = []
RNG = random.Random(5931)
MANIFEST = []


def rgba(color):
    value = PALETTE.get(color, color).lstrip('#')
    rgb = [int(value[k:k + 2], 16) / 255 for k in (0, 2, 4)]
    return tuple(c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb) + (1.0,)


def reset():
    global PARTS, MATS
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    PARTS, MATS = [], {}
    if bpy.context.scene.world is None:
        bpy.context.scene.world = bpy.data.worlds.new('AcademyWorld')
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.context.scene.unit_settings.scale_length = 1.0


def material(kind):
    if kind in MATS:
        return MATS[kind]
    mat = bpy.data.materials.new('academy_' + kind)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get('Principled BSDF')
    vertex = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    vertex.layer_name = 'Tint'
    mat.node_tree.links.new(vertex.outputs['Color'], bs.inputs['Base Color'])
    roughness, metallic = {
        'stone': (.69, .0), 'metal': (.29, .78), 'wood': (.66, .0),
        'tile': (.28, .12), 'plant': (.76, .0), 'crystal': (.18, .24),
        'soil': (.96, .0),
    }[kind]
    bs.inputs['Roughness'].default_value = roughness
    bs.inputs['Metallic'].default_value = metallic
    if kind == 'tile':
        bs.inputs['Coat Weight'].default_value = .24
        bs.inputs['Coat Roughness'].default_value = .2
    if kind == 'crystal':
        mat.node_tree.links.new(vertex.outputs['Color'], bs.inputs['Emission Color'])
        bs.inputs['Emission Strength'].default_value = .18
        bs.inputs['Coat Weight'].default_value = .3
    # Intentionally opaque: readable facets without sorting artifacts in Godot.
    mat.diffuse_color = (.65, .68, .65, 1)
    MATS[kind] = mat
    return mat


def finish(obj, name, color, kind='stone', smooth=False):
    obj.name = name
    bpy.context.view_layer.objects.active = obj
    if obj.type != 'MESH':
        bpy.ops.object.convert(target='MESH')
        obj = bpy.context.object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    attr = obj.data.color_attributes.get('Tint') or obj.data.color_attributes.new(name='Tint', type='FLOAT_COLOR', domain='CORNER')
    tint = rgba(color)
    for item in attr.data:
        item.color = tint
    obj.data.materials.clear()
    obj.data.materials.append(material(kind))
    for polygon in obj.data.polygons:
        polygon.use_smooth = smooth
    PARTS.append(obj)
    return obj


def mesh(name, vertices, faces, color, kind='stone', smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    if 'leaf' not in name and 'botanical' not in name and 'glazed_roof' not in name:
        bm = bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(data)
        bm.free()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    return finish(obj, name, color, kind, smooth)


def bevel_box(name, loc, size, color='ivory', kind='stone', bevel=.025, rot=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.scale = size
    if rot:
        obj.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel:
        modifier = obj.modifiers.new('Soft worked edges', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 3
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        weighted = obj.modifiers.new('Weighted corner normals', 'WEIGHTED_NORMAL')
        weighted.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier=weighted.name)
    return finish(obj, name, color, kind)


def cone(name, loc, r1, r2, depth, color='ivory', kind='stone', sides=12):
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r1, radius2=r2, depth=depth, location=loc)
    obj = bpy.context.object
    return finish(obj, name, color, kind)


def sphere(name, loc, scale, color='ivory', kind='stone', segments=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=loc)
    obj = bpy.context.object
    obj.scale = scale
    return finish(obj, name, color, kind, True)


def prism_polygon(name, outline_xz, depth, color='ivory', kind='stone', center_y=0):
    n = len(outline_xz)
    vertices = [(x, center_y - depth / 2, z) for x, z in outline_xz] + [(x, center_y + depth / 2, z) for x, z in outline_xz]
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    return mesh(name, vertices, faces, color, kind)


def tube(name, points, radius, color='bronze', kind='metal', sides=8, taper=1.0):
    pts = [Vector(p) for p in points]
    verts, faces = [], []
    for i, p in enumerate(pts):
        tangent = (pts[min(i+1, len(pts)-1)] - pts[max(i-1, 0)]).normalized()
        ref = Vector((0, 0, 1)) if abs(tangent.z) < .93 else Vector((1, 0, 0))
        side = tangent.cross(ref).normalized()
        up = side.cross(tangent).normalized()
        rad = radius * (1 - (1 - taper) * i / max(1, len(pts)-1))
        for j in range(sides):
            angle = j / sides * math.tau
            verts.append(tuple(p + rad * (math.cos(angle) * side + math.sin(angle) * up)))
    for i in range(len(pts)-1):
        for j in range(sides):
            faces.append((i*sides+j, i*sides+(j+1)%sides, (i+1)*sides+(j+1)%sides, (i+1)*sides+j))
    faces.append(tuple(range(sides-1, -1, -1)))
    faces.append(tuple((len(pts)-1)*sides+j for j in range(sides)))
    return mesh(name, verts, faces, color, kind, True)


def ring(name, loc, radius, thickness, color='bronze', kind='metal', major=24, minor=6, rotation=None):
    bpy.ops.mesh.primitive_torus_add(major_segments=major, minor_segments=minor, location=loc, major_radius=radius, minor_radius=thickness)
    obj = bpy.context.object
    if rotation:
        obj.rotation_euler = rotation
    return finish(obj, name, color, kind, True)


def cylinder_between(name, a, b, radius, color='bronze', kind='metal', sides=12):
    return tube(name, [a, b], radius, color, kind, sides)


def layered_plinth(width, depth, height, name='plinth'):
    bevel_box(name+'_lower', (0, 0, height*.2), (width, depth, height*.4), 'stone_shade', bevel=.06)
    bevel_box(name+'_bead', (0, 0, height*.45), (width*.97, depth*.97, height*.12), 'bronze', 'metal', .012)
    bevel_box(name+'_upper', (0, 0, height*.74), (width*.94, depth*.94, height*.48), 'stone_light', bevel=.045)


def roof_point(u, t, sx, sy, ridge_half, base_z, rise, side):
    if side in (0, 1):
        x = u*sx
        inner_x = max(-ridge_half, min(ridge_half, x))
        y = sy * (1 if side == 0 else -1)
        px, py = inner_x*(1-t)+x*t, y*t
    else:
        x = sx * (1 if side == 2 else -1)
        y = u*sy
        px, py = (ridge_half*(1 if side == 2 else -1))*(1-t)+x*t, y*t
    z = base_z + rise*(1-t)**1.65 + .13*t**5 + .29*abs(u)**8*t**3
    return Vector((px, py, z))


def roof(name, sx, sy, ridge_half, base_z, rise, pitch=.155):
    for side in range(4):
        nu, nt = (22 if side < 2 else 16), 12
        verts, faces = [], []
        for j in range(nt+1):
            t = .012 + .988*j/nt
            for i in range(nu+1):
                verts.append(tuple(roof_point(-1+2*i/nu, t, sx, sy, ridge_half, base_z, rise, side)))
        for j in range(nt):
            for i in range(nu):
                k = j*(nu+1)+i
                faces.append((k, k+1, k+nu+2, k+nu+1))
        if side in (1, 2):
            faces = [tuple(reversed(face)) for face in faces]
        shell = mesh(name+'_glazed_roof_'+str(side), verts, faces, 'tile_dark', 'tile', True)
        bpy.context.view_layer.objects.active = shell
        solid = shell.modifiers.new('Glazed tile substrate', 'SOLIDIFY')
        solid.thickness = .045
        bpy.ops.object.modifier_apply(modifier=solid.name)
        edge = [roof_point(-1+2*i/30, 1, sx, sy, ridge_half, base_z, rise, side) for i in range(31)]
        tube(name+'_carved_eave_'+str(side), [p-Vector((0,0,.065)) for p in edge], .06, 'wood', 'wood', 8)
        tube(name+'_fine_copper_edge_'+str(side), [p+Vector((0,0,.025)) for p in edge], .024, 'bronze', 'metal', 6)
        tile_count = int(2*(sx if side < 2 else sy)/pitch)
        for i in range(tile_count+1):
            u = -.98+1.96*i/tile_count
            path = [roof_point(u,.07+.93*j/13,sx,sy,ridge_half,base_z,rise,side)+Vector((0,0,.028)) for j in range(14)]
            shade = 'tile_light' if i % 7 == 0 else ('tile' if i % 3 else 'tile_dark')
            # Actual raised barrel courses, not a texture or a smooth roof slab.
            tube(name+'_barrel_tile', path, .038, shade, 'tile', 6)
        for u in (-1, 1):
            path = [roof_point(u,j/20,sx,sy,ridge_half,base_z,rise,side)+Vector((0,0,.035)) for j in range(21)]
            tube(name+'_hip_cap', path, .059, 'bronze', 'metal', 8)
    ridge_z = base_z+rise+.06
    tube(name+'_ridge', [(-ridge_half-.08,0,ridge_z+.02),(-ridge_half,0,ridge_z),(ridge_half,0,ridge_z),(ridge_half+.08,0,ridge_z+.02)], .085, 'tile_light', 'tile', 10)
    for sign in (-1,1):
        x = sign*ridge_half
        tube(name+'_ridge_finial', [(x,0,ridge_z),(x+sign*.12,0,ridge_z+.12),(x+sign*.14,0,ridge_z+.28)], .045, 'gold', 'metal', 8, .3)


def build_pavilion():
    layered_plinth(5.5, 4.0, .35, 'pavilion_dais')
    for y, z, width in [(2.1,.075,3.2),(1.9,.175,3.0)]:
        bevel_box('entry_step',(0,y,z),(width,.62,.15),'ivory',bevel=.035)
    for x in (-2.1,2.1):
        for y in (-1.35,1.35):
            bevel_box('pillar_foot',(x,y,.48),(.6,.6,.28),'stone_light',bevel=.06)
            cone('lotus_column_foot',(x,y,.68),.29,.215,.2,'bronze','metal',12)
            cone('octagonal_cedar_column',(x,y,1.94),.16,.13,2.43,'wood','wood',12)
            for z in (.86,2.9,3.12):
                ring('column_ferrule',(x,y,z),.17,.025,'bronze','metal',16,6)
            bevel_box('column_cap',(x,y,3.10),(.54,.48,.19),'wood_light','wood',.035)
            for layer in range(3):
                span=.57+layer*.25
                z=3.14+layer*.125
                bevel_box('dougong_crossbeam',(x,y,z),(span,.16,.12),'wood','wood',.025)
                bevel_box('dougong_crossbeam',(x,y,z+.035),(.16,span*.86,.12),'wood','wood',.022)
            for sign in (-1,1):
                tube('swept_corner_bracket',[(x,y,2.68),(x+sign*.18,y,2.94),(x+sign*.48,y,3.16)],.075,'bronze_dark','metal',8,.8)
    for y in (-1.35,1.35):
        bevel_box('long_entablature',(0,y,3.31),(4.9,.24,.34),'wood','wood',.04)
        bevel_box('frieze_copper_ribbon',(0,y+.135*(1 if y>0 else -1),3.36),(4.77,.025,.038),'bronze','metal',.007)
        for x in (-1.4,-.7,0,.7,1.4):
            prism_polygon('frieze_diamond',[(x-.1,3.31),(x,3.42),(x+.1,3.31),(x,3.2)],.035,'gold','metal',y+.15*(1 if y>0 else -1))
    for x in (-2.1,2.1):
        bevel_box('end_entablature',(x,0,3.31),(.24,3.5,.34),'wood','wood',.04)
    bevel_box('lacquered_coffered_ceiling',(0,0,3.43),(4.4,2.85,.14),'wood_dark','wood',.03)
    for x in (-1.4,-.7,0,.7,1.4):
        bevel_box('ceiling_joist',(x,0,3.32),(.065,2.72,.08),'wood_light','wood',.009)
    for y in (-.7,0,.7):
        bevel_box('ceiling_joist',(0,y,3.30),(4.23,.065,.08),'wood_light','wood',.009)
    roof('lower',3.2,2.5,1.22,3.49,.82)
    # Open clerestory gives a genuine second roof tier and a legible silhouette.
    for x in (-1.07,1.07):
        for y in (-.63,.63):
            bevel_box('clerestory_pillar',(x,y,4.39),(.13,.13,.5),'wood','wood',.015)
    for y in (-.65,.65):
        bevel_box('clerestory_lintel',(0,y,4.57),(2.45,.12,.14),'bronze','metal',.025)
        for x in (-.8,-.4,0,.4,.8):
            bevel_box('clerestory_louver',(x,y,4.38),(.045,.06,.28),'wood_light','wood',.005)
    roof('upper',1.63,1.08,.55,4.57,.55,.14)
    cone('ridge_spire',(0,0,5.22),.14,.04,.29,'gold','metal',10)
    sphere('ridge_pearl',(0,0,5.41),(.072,.072,.09),'stone_light','stone',12,8)


def build_gate():
    for side in (-1,1):
        x=side*2.12
        bevel_box('gate_foundation',(x,0,.17),(.92,1.18,.34),'stone_shade',bevel=.065)
        bevel_box('gate_plinth',(x,0,.4),(.74,.92,.17),'stone_light',bevel=.035)
        # Polygonal rising piers and a stepped setback, with open central passage.
        outline=[(x-.32,.45),(x+.32,.45),(x+.27,3.6),(x,3.95),(x-.27,3.6)]
        prism_polygon('gate_carved_pier',outline,.6,'ivory')
        for y in (-.335,.335):
            bevel_box('pier_copper_flute',(x,y,2.04),(.045,.035,2.94),'bronze','metal',.01)
            prism_polygon('pier_crown_inlay',[(x-.17,3.2),(x,3.7),(x+.17,3.2),(x,3.35)],.035,'bronze','metal',y)
            prism_polygon('pier_crystal_slit',[(x-.045,1.17),(x-.045,2.7),(x,2.87),(x+.045,2.7),(x+.045,1.17)],.02,'crystal','crystal',y+.023*(1 if y>0 else -1))
        for z in (.69,3.11):
            bevel_box('pier_collar',(x,0,z),(.77,.74,.11),'bronze','metal',.027)
        tube('gate_outer_swept_brace',[(x+side*.3,0,2.5),(x+side*.42,0,3.33),(x+side*.37,0,3.87)],.055,'gold','metal',8,.55)
    prism_polygon('angular_architrave',[(-2.5,3.49),(-1.65,3.66),(0,3.96),(1.65,3.66),(2.5,3.49),(2.39,3.92),(0,4.37),(-2.39,3.92)],.64,'stone_light')
    for y in (-.35,.35):
        tube('arch_gold_outline',[(-2.44,y,3.93),(-1.2,y,4.16),(0,y,4.4),(1.2,y,4.16),(2.44,y,3.93)],.035,'bronze','metal',8)
        prism_polygon('arch_central_sigil',[(-.16,3.85),(0,4.14),(.16,3.85),(0,3.65)],.03,'bronze','metal',y)
        prism_polygon('arch_sigil_core',[(-.062,3.85),(0,3.97),(.062,3.85),(0,3.73)],.015,'crystal','crystal',y+.02*(1 if y>0 else -1))


def baluster_post(x, y, height=1.0):
    bevel_box('rail_post_base',(x,y,.09),(.37,.38,.18),'ivory',bevel=.035)
    bevel_box('rail_post',(x,y,height*.49),(.24,.25,height*.7),'stone_light',bevel=.018)
    bevel_box('rail_post_collar',(x,y,height-.15),(.30,.31,.10),'bronze','metal',.014)
    cone('rail_post_cap',(x,y,height-.035),.21,.11,.17,'ivory','stone',4)
    cone('rail_post_gold_tip',(x,y,height+.06),.072,.025,.07,'gold','metal',8)


def build_balustrade():
    for x in (-1.3,1.3):
        baluster_post(x,0,1.0)
    bevel_box('balustrade_footing',(0,0,.085),(3,.43,.17),'stone_shade',bevel=.028)
    bevel_box('balustrade_low_sill',(0,0,.29),(2.55,.23,.16),'ivory',bevel=.025)
    bevel_box('balustrade_top_sill',(0,0,.88),(2.68,.3,.13),'stone_light',bevel=.033)
    bevel_box('handrail_copper_edge',(0,.156,.91),(2.58,.022,.025),'bronze','metal',.007)
    for x in (-.94,-.57,-.2,.2,.57,.94):
        cone('lathed_baluster_foot',(x,0,.4),.074,.048,.13,'stone_shade','stone',8)
        cone('lathed_baluster_body',(x,0,.61),.048,.057,.31,'ivory','stone',8)
        cone('lathed_baluster_cap',(x,0,.785),.057,.085,.065,'ivory','stone',8)
    for center in (-.72,0,.72):
        tube('rail_diamond_openwork',[(center-.135,0,.6),(center,0,.75),(center+.135,0,.6),(center,0,.46),(center-.135,0,.6)],.013,'bronze','metal',5)


def leaf_blade(name, origin, direction, length, width, color='leaf', bend=.25):
    origin, direction = Vector(origin), Vector(direction).normalized()
    across = direction.cross(Vector((0,0,1)))
    if across.length < .1:
        across=Vector((1,0,0))
    across.normalize()
    verts=[]
    for i in range(6):
        t=i/5
        p=origin+direction*length*t+Vector((0,0,-bend*t*t))
        w=width*(math.sin(math.pi*t)**.85)
        verts.extend([tuple(p-across*w),tuple(p+Vector((0,0,w*.2))),tuple(p+across*w)])
    faces=[]
    for i in range(5):
        for j in range(2):
            k=i*3+j
            faces.append((k,k+1,k+4,k+3))
    # Double sided geometry is reliable without relying on material flags.
    faces += [tuple(reversed(face)) for face in faces]
    return mesh(name,verts,faces,color,'plant',True)


def grass_tuft(origin, size=1.0, reed=False):
    ox,oy,oz=origin
    for i in range(8):
        angle=i*math.tau/8+RNG.uniform(-.25,.25)
        length=RNG.uniform(.34,.62)*size
        direction=(math.cos(angle)*.7,math.sin(angle)*.7,1)
        leaf_blade('arched_botanical_leaf',(ox,oy,oz),direction,length,.035*size,RNG.choice(['leaf','leaf_light','leaf_dark']),.20*size)
    if reed:
        for i in range(3):
            dx,dy=RNG.uniform(-.12,.12)*size,RNG.uniform(-.12,.12)*size
            h=RNG.uniform(.65,.9)*size
            stem=[(ox+dx,oy+dy,oz),(ox+dx+.035,oy+dy,oz+h)]
            tube('flowering_reed_stem',stem,.009*size,'leaf_light','plant',5,.55)
            for j in range(4):
                sphere('ivory_reed_floret',(ox+dx+.035,oy+dy,oz+h-j*.045*size),(.033*size,.03*size,.058*size),'flower','plant',8,5)


def foliage_cluster(origin, scale, color='leaf'):
    center=Vector(origin)
    sx,sy,sz=scale
    rings,segments=8,14
    vertices=[]
    seed=RNG.uniform(0,9)
    for j in range(rings+1):
        theta=.025+(math.pi-.05)*j/rings
        for i in range(segments):
            phi=math.tau*i/segments
            displacement=1+.10*math.sin(phi*5+seed)+.065*math.cos(theta*7+phi*3)
            vertices.append(tuple(center+Vector((sx*math.sin(theta)*math.cos(phi)*displacement,sy*math.sin(theta)*math.sin(phi)*displacement,sz*math.cos(theta)*displacement))))
    faces=[]
    for j in range(rings):
        for i in range(segments):
            k=j*segments+i
            n=j*segments+(i+1)%segments
            faces.append((k,n,n+segments,k+segments))
    obj=mesh('irregular_foliage_mass',vertices,faces,color,'plant',True)
    # Irregular individual leaf fans break the volume outline and catch light.
    for n in range(24):
        phi=RNG.uniform(0,math.tau)
        theta=RNG.uniform(.3,2.45)
        d=Vector((math.sin(theta)*math.cos(phi),math.sin(theta)*math.sin(phi),math.cos(theta)))
        p=center+Vector((d.x*sx,d.y*sy,d.z*sz))*.95
        leaf_blade('leaf_edge_detail',p,(d.x,d.y,max(-.05,d.z*.6)),RNG.uniform(.13,.23),RNG.uniform(.038,.06),RNG.choice(['leaf','leaf_light','leaf_dark','leaf_silver']),.025)
    return obj


def build_planter():
    bevel_box('planter_plinth',(0,0,.085),(3,1.20,.17),'stone_shade',bevel=.045)
    bevel_box('planter_body',(0,0,.32),(2.87,1.08,.40),'ivory',bevel=.055)
    bevel_box('planter_soil',(0,0,.535),(2.65,.86,.045),'soil','soil',.03)
    for y in (-.535,.535):
        bevel_box('planter_rim',(0,y,.555),(3.0,.13,.14),'stone_light',bevel=.028)
        bevel_box('planter_gold_thread',(0,y*1.025,.385),(2.77,.018,.034),'bronze','metal',.007)
        for x in (-1,0,1):
            prism_polygon('planter_rosette',[(x-.045,.32),(x,.4),(x+.045,.32),(x,.24)],.018,'bronze','metal',y*1.016)
    for x in (-1.43,1.43):
        bevel_box('planter_rim_end',(x,0,.555),(.14,1.07,.14),'stone_light',bevel=.028)
    for i in range(13):
        x=-1.15+(i%7)*.38+RNG.uniform(-.055,.055)
        y=(-.18 if i<7 else .2)+RNG.uniform(-.1,.1)
        grass_tuft((x,y,.55),RNG.uniform(.74,1.0),reed=(i%2==0))
    for x in (-.9,.05,.88):
        foliage_cluster((x,.01,.73),(.3,.27,.18),'leaf_dark')
        for j in range(3):
            phi=RNG.uniform(0,math.tau)
            cx,cy=x+math.cos(phi)*.2,math.sin(phi)*.17
            sphere('small_blue_bloom',(cx,cy,.93),(.045,.045,.034),'blue_flower','plant',8,5)


def build_tree():
    # Tapered bent trunk, visible roots, subdividing branches, broad layered crown.
    tube('old_tree_trunk',[(0,0,0),(-.07,.02,.65),(.11,.02,1.5),(.0,.12,2.35),(.2,.14,3.3),(.02,.15,4.3)],.29,'bark','wood',12,.22)
    for i in range(7):
        angle=i*math.tau/7
        tube('surface_root',[(math.cos(angle)*.66,math.sin(angle)*.66,.035),(math.cos(angle)*.27,math.sin(angle)*.27,.10),(0,0,.45)],.095,'bark','wood',8,.75)
    branch_specs=[(-1.5,.10,2.55),(1.45,.15,2.88),(-.85,-1.25,3.1),(1.0,-1.2,3.5),(-1.35,1.0,3.67),(1.30,1.2,3.9),(-.65,.05,4.32),(.60,-.3,4.62)]
    for i,(x,y,z) in enumerate(branch_specs):
        start=Vector((.06,.06,z-1.15))
        mid=Vector((x*.58,y*.58,z-.16))
        end=Vector((x,y,z))
        tube('sculpted_spreading_branch',[start,(start+mid)*.5+Vector((0,0,.12)),mid,end],.13 if i<4 else .09,'bark','wood',9,.21)
        for j in range(3):
            phi=j*math.tau/3+i*.6
            tip=end+Vector((math.cos(phi)*.47,math.sin(phi)*.43,.19+.12*(j%2)))
            tube('fine_crown_branch',[mid,end,tip],.035,'bark_light','wood',7,.17)
            foliage_cluster(tip,(RNG.uniform(.6,.78),RNG.uniform(.55,.73),RNG.uniform(.34,.45)),RNG.choice(['leaf','leaf_light','leaf_dark']))
    foliage_cluster((.15,.02,4.86),(.72,.64,.36),'leaf_light')
    # Small moss tufts root the model visually without embedding a ground plane.
    for i in range(5):
        angle=i*math.tau/5
        grass_tuft((math.cos(angle)*.4,math.sin(angle)*.4,.035),.30)


def crystal(name, center, radius, height, sides=6, color='crystal'):
    cx,cy,cz=center
    verts=[(cx,cy,cz-height*.5)]
    for z,rad in ((cz-height*.28,radius*.68),(cz+height*.2,radius),(cz+height*.29,radius*.75)):
        for i in range(sides):
            a=math.tau*i/sides+math.pi/4
            verts.append((cx+math.cos(a)*rad,cy+math.sin(a)*rad,z))
    verts.append((cx,cy,cz+height*.5))
    top=len(verts)-1
    faces=[]
    for i in range(sides):
        faces.append((0,1+(i+1)%sides,1+i))
        for row in range(2):
            k=1+row*sides
            faces.append((k+i,k+(i+1)%sides,k+sides+(i+1)%sides,k+sides+i))
        faces.append((1+2*sides+i,1+2*sides+(i+1)%sides,top))
    obj=mesh(name,verts,faces,color,'crystal')
    attr=obj.data.color_attributes['Tint']
    for polygon in obj.data.polygons:
        shade=['crystal','crystal_light','crystal_dark','crystal'][polygon.index%4]
        for index in polygon.loop_indices:
            attr.data[index].color=rgba(shade)
    return obj


def obelisk_support(angle, height, radius, thickness, slender=False):
    # Angular free-standing ivory struts create negative spaces around the crystal.
    width=thickness
    outline=[(-width*.65,.2),(-width*.50,height*.42),(-width*.26,height*.78),(0,height),(width*.22,height*.79),(width*.53,height*.40),(width*.65,.2)]
    obj=prism_polygon('ivory_ascending_petal',outline,.12 if slender else .16,'stone_light')
    obj.location=(math.cos(angle)*radius,math.sin(angle)*radius,0)
    obj.rotation_euler.z=angle-math.pi/2
    path=[]
    for lateral,z in [(width*.58,.24),(width*.40,height*.42),(width*.13,height*.78),(0,height+.025)]:
        base=Vector((lateral,.10 if not slender else .08,z))
        phi=angle-math.pi/2
        path.append((base.x*math.cos(phi)-base.y*math.sin(phi)+math.cos(angle)*radius,base.x*math.sin(phi)+base.y*math.cos(phi)+math.sin(angle)*radius,z))
    tube('petal_gold_edging',path,.019 if not slender else .013,'bronze','metal',6)


def build_obelisk():
    for z,r1,r2,depth,shade in [(.075,.55,.55,.15,'stone_shade'),(.18,.50,.45,.08,'bronze'),(.285,.44,.40,.13,'ivory')]:
        cone('obelisk_octagonal_step',(0,0,z),r1,r2,depth,shade,'metal' if shade=='bronze' else 'stone',8)
    for angle in [math.pi/4,3*math.pi/4,5*math.pi/4,7*math.pi/4]:
        obelisk_support(angle,2.65,.33,.25)
    crystal('obelisk_cut_tideglass',(0,0,1.63),.225,1.68,6)
    ring('obelisk_lower_lock',(0,0,.62),.27,.037,'bronze','metal',16,6)
    for i in range(4):
        a=i*math.pi/2
        tube('crystal_cradle',[(math.cos(a)*.28,math.sin(a)*.28,.39),(math.cos(a)*.20,math.sin(a)*.20,.95)],.023,'gold','metal',6)


def build_totem():
    cone('totem_octagonal_foot',(0,0,.075),.36,.34,.15,'bronze_dark','metal',8)
    cone('totem_porcelain_step',(0,0,.17),.31,.27,.09,'stone_light','stone',8)
    cone('totem_metal_socket',(0,0,.3),.25,.20,.19,'bronze','metal',8)
    crystal('totem_tideglass',(0,0,1.0),.22,1.18,5)
    for a in [i*math.pi/2+math.pi/4 for i in range(4)]:
        obelisk_support(a,1.30,.22,.18,True)
    ring('totem_energy_collar',(0,0,.52),.225,.025,'gold','metal',16,6)


def build_chest():
    bevel_box('chest_chassis',(0,0,.38),(1.25,.82,.60),'wood_dark','metal',.075)
    bevel_box('chest_porcelain_front',(0,.416,.39),(1.03,.055,.44),'stone_light','stone',.028)
    bevel_box('chest_porcelain_back',(0,-.416,.39),(1.03,.055,.44),'ivory','stone',.028)
    for x in (-.637,.637):
        bevel_box('chest_porcelain_side',(x,0,.39),(.045,.62,.42),'ivory','stone',.026)
    for x in (-.51,.51):
        for y in (-.32,.32):
            bevel_box('chest_forged_foot',(x,y,.08),(.20,.20,.15),'bronze_dark','metal',.035)
            bevel_box('chest_corner_guard',(x,y*1.29,.37),(.105,.07,.48),'bronze','metal',.014)
            for z in (.18,.55):
                sphere('rivet_head',(x,y*1.41,z),(.026,.014,.026),'gold','metal',10,6)
    # Rounded sloping lid with an actual curved cross-section and fitted ribs.
    section=[(-.41,.65),(-.39,.76),(-.30,.86),(-.16,.90),(.16,.90),(.30,.86),(.39,.76),(.41,.65)]
    verts=[(x,y,z) for x in (-.625,.625) for y,z in section]
    n=len(section)
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    mesh('curved_ceramic_lid',verts,faces,'ivory','stone')
    for x in (-.49,.49):
        tube('fitted_lid_bronze_rib',[(x,y,z+.012) for y,z in section],.031,'bronze','metal',8)
    bevel_box('lid_center_inlay',(0,0,.909),(.62,.24,.013),'wood_dark','metal',.012)
    bevel_box('lid_center_bronze_line',(0,0,.92),(.44,.055,.02),'gold','metal',.01)
    for y in (-.422,.422):
        bevel_box('lid_seam',(0,y,.646),(1.19,.025,.048),'bronze_dark','metal',.012)
    bevel_box('front_lock_mount',(0,.466,.48),(.22,.09,.34),'bronze_dark','metal',.031)
    bevel_box('front_lock_porcelain',(0,.522,.51),(.15,.025,.22),'bronze','metal',.016)
    crystal('tiny_lock_crystal',(0,.555,.515),.055,.135,4)
    for x in (-.695,.695):
        tube('side_carrying_handle',[(x,-.16,.55),(x+(.03 if x>0 else -.03),-.16,.36),(x+(.03 if x>0 else -.03),.16,.36),(x,.16,.55)],.029,'bronze_dark','metal',8)
    for x in (-.35,.35):
        tube('rear_hinge',[(x-.08,-.449,.645),(x+.08,-.449,.645)],.049,'bronze','metal',10)


def build_lamp():
    cone('lamp_octagonal_foot',(0,0,.07),.24,.21,.14,'stone_shade','stone',8)
    cone('lamp_foot_metal_step',(0,0,.18),.19,.12,.10,'bronze','metal',8)
    cone('lamp_fluted_shaft',(0,0,.60),.09,.064,.74,'stone_light','stone',12)
    ring('lamp_shaft_ring',(0,0,.36),.10,.015,'bronze','metal',16,6)
    cone('lamp_lantern_base',(0,0,1.025),.19,.22,.09,'bronze','metal',4)
    crystal('lamp_opaque_glass_glow',(0,0,1.24),.12,.40,4,'crystal_light')
    for a in [math.pi/4+i*math.pi/2 for i in range(4)]:
        x,y=math.cos(a)*.18,math.sin(a)*.18
        tube('lamp_fine_frame',[(x,y,1.02),(x,y,1.4)],.019,'bronze','metal',6)
    cone('lamp_pyramidal_cap',(0,0,1.435),.25,.08,.15,'tile','tile',4)
    sphere('lamp_finial',(0,0,1.54),(.037,.037,.058),'gold','metal',10,6)


BUILDERS={
    'env_pavilion':build_pavilion, 'env_gate':build_gate,
    'env_balustrade':build_balustrade,'env_planter':build_planter,
    'env_tree':build_tree,'env_obelisk':build_obelisk,
    'env_chest':build_chest,'env_totem':build_totem,'env_lamp':build_lamp,
}


def join_parts(name):
    bpy.ops.object.select_all(action='DESELECT')
    for part in PARTS:
        part.select_set(True)
    bpy.context.view_layer.objects.active=PARTS[0]
    bpy.ops.object.join()
    obj=bpy.context.object
    obj.name=name
    bpy.context.scene.cursor.location=(0,0,0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    # Normalize every model to a ground-plane origin, retaining horizontal origin.
    min_z=min(v.co.z for v in obj.data.vertices)
    if abs(min_z)>.0001:
        for v in obj.data.vertices:
            v.co.z-=min_z
    bpy.context.view_layer.update()
    # Join consolidates references to the shared category materials. Do not clear
    # material slots here: Blender resets polygon indices when slots are cleared.
    # Consistent exterior normals; leaves intentionally have back-facing twins.
    obj.data.validate(verbose=False)
    return obj


def export_asset(asset_id,obj):
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    bpy.context.scene.world.color=(.6,.65,.7)
    bpy.ops.wm.save_as_mainfile(filepath=str(SRC/f'{asset_id}.blend'))
    path=EXP/f'{asset_id}.glb'
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_animations=False,export_cameras=False,export_lights=False,export_extras=True)
    shutil.copy2(path,GAME/path.name)
    obj.data.calc_loop_triangles()
    dimensions=[round(float(v),4) for v in obj.dimensions]
    return {'id':asset_id,'source':str((SRC/f'{asset_id}.blend').relative_to(ROOT)),
            'export':str(path.relative_to(ROOT)),'game_file':str((GAME/path.name).relative_to(ROOT)),
            'dimensions_blender_xyz_m':dimensions,'dimensions_godot_xyz_m':[dimensions[0],dimensions[2],dimensions[1]],
            'triangles':len(obj.data.loop_triangles),'vertices':len(obj.data.vertices),
            'material_slots':len(obj.data.materials),'materials':[m.name for m in obj.data.materials],
            'origin':'ground, horizontal centre','source_forward':'+Y','source_up':'+Z',
            'engine_forward':'-Z','engine_up':'+Y','collision':False,
            'transparent_materials':False}


def camera_at(position,target,ortho):
    bpy.ops.object.camera_add(location=position)
    camera=bpy.context.object
    camera.rotation_euler=(Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='ORTHO'
    camera.data.ortho_scale=ortho
    bpy.context.scene.camera=camera
    return camera


def set_render(width=1800,height=1400):
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.samples=32
    scene.cycles.use_denoising=True
    scene.render.resolution_x=width
    scene.render.resolution_y=height
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.world.use_nodes=True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.50,.64,.78,1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.5
    scene.view_settings.view_transform='AgX'
    bpy.ops.object.light_add(type='AREA',location=(-6,1,14))
    light=bpy.context.object
    light.data.energy=2100
    light.data.shape='DISK'
    light.data.size=9
    light.rotation_euler=(Vector((0,0,0))-light.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.light_add(type='AREA',location=(8,-4,8))
    light=bpy.context.object
    light.data.energy=1300
    light.data.size=7
    light.rotation_euler=(Vector((0,0,1))-light.location).to_track_quat('-Z','Y').to_euler()


def render_qa():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    reset()
    # Kit layout is just a QA contact sheet, never shipped as a world scene.
    positions={
        'env_pavilion':(-4.1,2.3,0),'env_gate':(3.5,2.6,0),
        'env_tree':(-4.5,-3.1,0),'env_planter':(.0,-2.4,0),
        'env_balustrade':(3.5,-1.8,0),'env_obelisk':(1.7,-5.1,0),
        'env_chest':(-1.8,-5.2,0),'env_totem':(4.15,-5.1,0),'env_lamp':(5.55,-4.8,0),
    }
    for asset_id,loc in positions.items():
        path=SRC/f'{asset_id}.blend'
        if not path.exists():
            continue
        with bpy.data.libraries.load(str(path),link=False) as (source,destination):
            destination.objects=[name for name in source.objects if name==asset_id]
        for obj in destination.objects:
            bpy.context.collection.objects.link(obj)
            obj.location=loc
    # Neutral studio ground is QA-only and never included in any GLB.
    ground_mat=bpy.data.materials.new('qa_neutral_ground')
    ground_mat.diffuse_color=(.57,.63,.64,1)
    ground_mat.use_nodes=True
    ground_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.57,.63,.64,1)
    ground_mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.86
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.035))
    bpy.context.object.data.materials.append(ground_mat)
    set_render(2000,1500)
    camera_at((14,20,19),(0,-.5,1.4),19.0)
    bpy.context.scene.render.filepath=str(QA/'env_kit_contact_sheet.png')
    bpy.ops.render.render(write_still=True)
    # A closer architectural study verifies barrel tile courses and brackets.
    for obj in list(bpy.context.scene.objects):
        if obj.type=='MESH' and obj.name.startswith('env_') and obj.name!='env_pavilion':
            obj.hide_render=True
    camera_at((3,12,8),(-4.1,2.3,2.4),9.4)
    bpy.context.scene.render.resolution_x=1500
    bpy.context.scene.render.resolution_y=1400
    bpy.context.scene.render.filepath=str(QA/'env_pavilion_detail.png')
    bpy.ops.render.render(write_still=True)
    # Isolate small modules so gate and roof silhouettes cannot conceal them.
    props_positions = {
        'env_obelisk': (-3.3, -1.7, 0), 'env_chest': (-.6, -1.8, 0),
        'env_totem': (1.5, -1.7, 0), 'env_lamp': (3.0, -1.8, 0),
        'env_planter': (-1.65, 1.45, 0), 'env_balustrade': (2.0, 1.3, 0),
    }
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH' and obj.name.startswith('env_'):
            obj.hide_render = obj.name not in props_positions
            if obj.name in props_positions:
                obj.location = props_positions[obj.name]
    camera_at((7, 12, 11), (0, 0, 1.0), 10.2)
    bpy.context.scene.render.resolution_x = 1600
    bpy.context.scene.render.resolution_y = 1250
    bpy.context.scene.render.filepath = str(QA/'env_props_detail.png')
    bpy.ops.render.render(write_still=True)


def main():
    existing={}
    manifest_path=EXP/'env-academy-manifest.json'
    if manifest_path.exists():
        existing={a['id']:a for a in json.loads(manifest_path.read_text())['assets']}
    for asset_id,builder in BUILDERS.items():
        if args.render_only or (args.only and asset_id not in args.only.split(',')):
            continue
        print('BUILDING',asset_id,flush=True)
        reset()
        builder()
        obj=join_parts(asset_id)
        entry=export_asset(asset_id,obj)
        existing[asset_id]=entry
        print('EXPORTED',asset_id,entry['dimensions_blender_xyz_m'],entry['triangles'],'triangles',flush=True)
    manifest={'schema_version':1,'generator':'tools/blender/build_academy_environment.py',
              'blender_version':bpy.app.version_string,'unit':'metre','source_front':'+Y','engine_front':'-Z',
              'style':'Tideglass Academy: carved ivory stone, glazed teal barrel tiles, bronze detail, shaped foliage and opaque cut tideglass',
              'assets':[existing[k] for k in BUILDERS if k in existing],
              'material_strategy':'Per-surface vertex-colour PBR; opaque material primitives; no textures, external files, or alpha sorting',
              'qa_images':['work/art/academy/env_kit_contact_sheet.png','work/art/academy/env_pavilion_detail.png','work/art/academy/env_props_detail.png'],
              'limitations':['Decorative environment modules; host scene must define collision and gameplay semantics',
                             'Tree leaf geometry is deliberately double-sided; canopy uses shaped volumes plus individual botanical edges',
                             'GLB material count is recorded per asset; full-scene batching and frame-time must be checked by game integration']}
    manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
    if not args.skip_render:
        render_qa()
    print('ACADEMY_ENVIRONMENT_COMPLETE',len(manifest['assets']),flush=True)

if __name__=='__main__':
    main()
