#!/usr/bin/env python3
"""Original chunky cartoon arena kit, built entirely in local Blender.

Run Blender --background --factory-startup --python tools/blender/build_brawler_environment.py -- --output-root .
Bright opaque vertex-colour PBR, strong silhouettes and restrained geometry.
Metres, ground origin, Blender +Y front becomes Godot -Z. No game collision.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import math
import random
import re
import shutil
import struct
import sys
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

parser=argparse.ArgumentParser()
parser.add_argument('--output-root',type=Path,default=Path(__file__).resolve().parents[2])
parser.add_argument('--skip-render',action='store_true')
parser.add_argument('--render-only',action='store_true')
parser.add_argument('--only',default='')
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
ROOT=args.output_root.resolve()
SRC=ROOT/'art/source/brawler'
EXP=ROOT/'art/export/brawler'
GAME=ROOT/'game/assets/models/brawler'
QA=ROOT/'work/art/brawler'
for directory in (SRC,EXP,GAME,QA): directory.mkdir(parents=True,exist_ok=True)
PALETTE={
    'cream':'FFE4AD','cream_shade':'E2B97B','cream_light':'FFF0C9',
    'orange':'FFAD38','orange_dark':'D77C23','orange_light':'FFC956',
    'blue':'238BAD','blue_light':'42BED4','blue_dark':'176180',
    'trunk':'A4673D','trunk_light':'C78649','trunk_dark':'765336',
    'green':'60BF45','green_light':'8BDA50','green_dark':'349448',
    'green_mid':'4EAD39','cyan':'35D9E6','cyan_light':'8BF3EB','cyan_dark':'159DBE',
    'soil':'816232','shadow':'565D66','coral':'EC784B','coral_dark':'C55639',
}
MATS={}
PARTS=[]
RNG=random.Random(6184)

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
        bpy.context.scene.world = bpy.data.worlds.new('BrawlerWorld')
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.context.scene.unit_settings.scale_length = 1.0


def material(kind):
    category = 'plant' if kind == 'plant' else ('crystal' if kind == 'crystal' else 'painted')
    if category in MATS:
        return MATS[category]
    mat = bpy.data.materials.new('brawler_' + category)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    tint = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    tint.layer_name = 'Tint'
    mat.node_tree.links.new(tint.outputs['Color'], shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value = .84 if category == 'plant' else .77
    shader.inputs['Metallic'].default_value = .05 if category == 'crystal' else .02
    if category == 'crystal':
        mat.node_tree.links.new(tint.outputs['Color'], shader.inputs['Emission Color'])
        shader.inputs['Emission Strength'].default_value = .10
    MATS[category] = mat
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
        modifier.segments = 2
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



def roof_point(u,t,sx,sy,ridge,base,rise,side):
    if side<2:
        x=u*sx
        point=Vector((max(-ridge,min(ridge,x))*(1-t)+x*t,sy*(1 if side==0 else -1)*t,0))
    else:
        point=Vector(((ridge*(1-t)+sx*t)*(1 if side==2 else -1),u*sy*t,0))
    point.z=base+rise*max(0.0,1-t)**1.55+.12*t**4+.22*abs(u)**4*t*t
    return point


def chunky_roof(name,sx,sy,ridge,base,rise):
    for side in range(4):
        verts=[]
        for j in range(5):
            for i in range(9):
                verts.append(tuple(roof_point(-1+2*i/8,.02+.98*j/4,sx,sy,ridge,base,rise,side)))
        faces=[]
        for j in range(4):
            for i in range(8):
                k=j*9+i
                face=(k,k+1,k+10,k+9)
                faces.append(tuple(reversed(face)) if side in (1,2) else face)
        roofmesh=mesh(name+'_glazed_roof_'+str(side),verts,faces,'blue','tile',True)
        bpy.context.view_layer.objects.active=roofmesh
        modifier=roofmesh.modifiers.new('Thick moulded roof','SOLIDIFY')
        modifier.thickness=.11
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        # Seven broad ridges per slope, deliberately no fine repeated shingles.
        for u in [-.9,-.6,-.3,0,.3,.6,.9]:
            points=[roof_point(u,.08+.92*j/5,sx,sy,ridge,base,rise,side)+Vector((0,0,.025)) for j in range(6)]
            tube(name+'_wide_tile_ridge',points,.085,'blue_light' if u==0 else 'blue','tile',5)
        eave=[roof_point(-1+2*i/10,1,sx,sy,ridge,base,rise,side) for i in range(11)]
        tube(name+'_thick_orange_eave',eave,.13,'orange','metal',7)
        for u in (-1,1):
            points=[roof_point(u,j/6,sx,sy,ridge,base,rise,side)+Vector((0,0,.045)) for j in range(7)]
            tube(name+'_chunky_hip_cap',points,.105,'orange_light','metal',6)
    tube(name+'_ridge_cap',[(-ridge-.15,0,base+rise+.06),(ridge+.15,0,base+rise+.06)],.12,'orange','metal',8)


def build_pavilion():
    bevel_box('broad_foundation',(0,0,.15),(5.5,4,.30),'orange_dark',bevel=.12)
    bevel_box('cream_dais',(0,0,.35),(5.25,3.78,.24),'cream',bevel=.09)
    bevel_box('welcoming_step',(0,2.02,.14),(3,.9,.28),'cream_light',bevel=.10)
    for x in (-2.02,2.02):
        for y in (-1.28,1.28):
            bevel_box('wide_column_shoe',(x,y,.60),(.76,.75,.38),'orange',bevel=.085)
            cone('thick_blue_pillar',(x,y,1.97),.245,.21,2.49,'blue_dark','wood',8)
            bevel_box('simple_column_cap',(x,y,3.17),(.79,.73,.26),'orange',bevel=.08)
    for y in (-1.28,1.28):
        bevel_box('bold_front_beam',(0,y,3.28),(4.85,.40,.34),'orange','wood',.07)
    for x in (-2.02,2.02):
        bevel_box('bold_side_beam',(x,0,3.28),(.40,3.26,.34),'orange','wood',.07)
    bevel_box('roof_shadow_soffit',(0,0,3.41),(4.8,3.2,.20),'blue_dark','wood',.05)
    chunky_roof('lower',3.16,2.45,1.14,3.52,.70)
    bevel_box('upper_roof_spacer',(0,0,4.35),(2.26,1.25,.50),'blue_dark','wood',.075)
    chunky_roof('upper',1.66,1.11,.48,4.54,.52)
    cone('simple_roof_tip',(0,0,5.26),.16,.04,.30,'orange_light','metal',6)


def build_gate():
    for side in (-1,1):
        x=side*2.10
        bevel_box('gate_heavy_foot',(x,0,.22),(1.08,1.22,.44),'orange_dark',bevel=.13)
        bevel_box('gate_cream_base',(x,0,.49),(.88,1.0,.30),'cream',bevel=.09)
        bevel_box('gate_stone_pillar',(x,0,2.0),(.64,.76,2.91),'cream_light',bevel=.09)
        bevel_box('gate_thick_collar',(x,0,3.19),(.98,.95,.31),'orange',bevel=.08)
        for y in (-.40,.40):
            prism_polygon('gate_bold_blue_sigil',[(x-.13,1.15),(x-.13,2.45),(x,2.63),(x+.13,2.45),(x+.13,1.15)],.065,'blue','tile',y)
    prism_polygon('great_cream_lintel',[(-2.55,3.36),(-2.55,3.91),(0,4.40),(2.55,3.91),(2.55,3.36),(0,3.83)],.86,'cream')
    for y in (-.48,.48):
        tube('orange_arch_outline',[(-2.49,y,3.92),(0,y,4.41),(2.49,y,3.92)],.115,'orange','metal',6)
        prism_polygon('arch_central_diamond',[(-.21,3.82),(0,4.10),(.21,3.82),(0,3.56)],.11,'cyan','crystal',y)


def build_balustrade():
    bevel_box('rail_broad_foot',(0,0,.11),(3.04,.53,.22),'orange_dark',bevel=.07)
    for x in (-1.26,-.42,.42,1.26):
        bevel_box('chunky_rail_post',(x,0,.57),(.25,.30,.80),'cream',bevel=.055)
    bevel_box('cream_rail_cap',(0,0,.98),(3.04,.52,.24),'cream_light',bevel=.07)
    bevel_box('orange_hand_grip',(0,0,1.07),(3.12,.37,.12),'orange','metal',.05)
    bevel_box('rail_lower_bar',(0,0,.32),(2.76,.26,.20),'cream',bevel=.04)


def big_leaf(name,origin,direction,length,width,color):
    start=Vector(origin)
    direction=Vector(direction).normalized()
    side=direction.cross(Vector((0,0,1))).normalized()
    if side.length<.1: side=Vector((1,0,0))
    points=[]
    for i in range(4):
        t=i/3
        center=start+direction*length*t+Vector((0,0,-.16*length*t*t))
        w=width*math.sin(math.pi*t)**.65
        points.extend([tuple(center-side*w),tuple(center+Vector((0,0,w*.32))),tuple(center+side*w)])
    faces=[]
    for i in range(3):
        for j in range(2):
            k=i*3+j
            faces.append((k,k+1,k+4,k+3))
    obj=mesh(name,points,faces,color,'plant',False)
    bpy.context.view_layer.objects.active=obj
    mod=obj.modifiers.new('Thick cartoon leaf','SOLIDIFY')
    mod.thickness=.055
    bpy.ops.object.modifier_apply(modifier=mod.name)


def broad_tuft(origin,scale=1,rotation=0):
    for i in range(6):
        angle=rotation+i*math.tau/6
        big_leaf('big_grass_leaf',origin,(math.cos(angle)*.78,math.sin(angle)*.78,1),RNG.uniform(.68,.90)*scale,.18*scale,['green','green_light','green_dark'][i%3])


def canopy(name,center,scale,color,seed=0):
    # Icosphere topology avoids latitude-pole pinching; the silhouette is
    # flattened and asymmetrically sculpted into a broad toy-like leaf mass.
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=1,location=center)
    obj=bpy.context.object
    for vertex in obj.data.vertices:
        co=vertex.co.copy()
        phi=math.atan2(co.y,co.x)
        bulge=1+.075*math.sin(phi*3+seed)+.035*math.cos(co.x*4+co.y*3)
        vertex.co.x=co.x*scale[0]*bulge
        vertex.co.y=co.y*scale[1]*bulge
        vertex.co.z=max(-.92,min(.92,co.z))*scale[2]*bulge
    return finish(obj,name,color,'plant',True)


def build_planter():
    bevel_box('planter_orange_foot',(0,0,.11),(3,1.20,.22),'orange_dark',bevel=.07)
    bevel_box('planter_cream_body',(0,0,.37),(2.84,1.10,.40),'cream',bevel=.10)
    bevel_box('planter_soil',(0,0,.58),(2.60,.85,.05),'soil','soil',.04)
    for y in (-.51,.51):
        bevel_box('wide_orange_rim',(0,y,.59),(3.0,.19,.20),'orange',bevel=.055)
    for x in (-1.4,1.4):
        bevel_box('wide_orange_rim',(x,0,.59),(.20,1.05,.20),'orange',bevel=.055)
    for i in range(5):
        x=-1.02+i*.50
        broad_tuft((x,(-.10 if i%2 else .08),.6),.91 if i%2 else 1.04,i*.8)


def build_tree():
    tube('single_chunky_trunk',[(0,0,0),(-.10,.04,.7),(.02,.08,1.7),(.0,.1,2.7),(.18,.04,3.7)],.38,'trunk','wood',8,.42)
    for i in range(4):
        a=i*math.pi/2+.35
        tube('bold_surface_root',[(math.cos(a)*.69,math.sin(a)*.69,.04),(math.cos(a)*.34,math.sin(a)*.34,.18),(0,0,.6)],.15,'trunk','wood',7,.85)
    branches=[(-1.05,.16,3.38),(1.03,.16,3.58),(-.30,-.77,4.26),(.26,.74,4.47)]
    for i,(x,y,z) in enumerate(branches):
        tube('big_branch',[(0,.07,z-1.40),(x*.65,y*.65,z-.13),(x,y,z)],.21,'trunk_light' if i==1 else 'trunk','wood',7,.48)
    canopy('crown_lower_left',(-1.06,.12,3.73),(1.40,1.48,.66),'green',1)
    canopy('crown_lower_right',(1.01,.07,3.96),(1.42,1.35,.63),'green_dark',2)
    canopy('crown_front',(-.27,-.78,4.47),(1.44,1.37,.67),'green',3)
    canopy('crown_upper',(.20,.65,4.82),(1.45,1.34,.71),'green_light',4)


def fat_crystal(name,center,radius,height,sides=5):
    cx,cy,cz=center
    vertices=[(cx,cy,cz-height*.5)]
    for z,r in ((cz-height*.20,radius*.80),(cz+height*.18,radius)):
        for i in range(sides):
            a=math.tau*i/sides+math.pi/4
            vertices.append((cx+math.cos(a)*r,cy+math.sin(a)*r,z))
    vertices.append((cx,cy,cz+height*.5))
    faces=[]
    for i in range(sides):
        faces.extend([(0,1+(i+1)%sides,1+i),(1+i,1+(i+1)%sides,1+sides+(i+1)%sides,1+sides+i),(1+sides+i,1+sides+(i+1)%sides,len(vertices)-1)])
    obj=mesh(name,vertices,faces,'cyan','crystal')
    tint=obj.data.color_attributes['Tint']
    for polygon in obj.data.polygons:
        color=['cyan','cyan_light','cyan_dark','cyan'][polygon.index%4]
        for i in polygon.loop_indices: tint.data[i].color=rgba(color)


def crystal_frame(height,radius,width):
    for sign in (-1,1):
        x=radius*sign
        outline=[(x-sign*width*.42,.3),(x+sign*width*.48,.3),(x+sign*width*.3,height*.71),(x-sign*.08,height),(x-sign*width*.36,height*.75)]
        prism_polygon('large_orange_crystal_prong',outline,.26,'orange')
    for y in (-radius*.6,radius*.6):
        bevel_box('crystal_cream_cradle',(0,y,.50),(radius*1.75,.22,.21),'cream',bevel=.055)


def build_obelisk():
    cone('obelisk_big_orange_base',(0,0,.12),.58,.55,.24,'orange_dark','stone',6)
    cone('obelisk_cream_step',(0,0,.32),.48,.42,.17,'cream','stone',6)
    fat_crystal('large_obelisk_core',(0,0,1.62),.37,1.95,5)
    crystal_frame(2.67,.40,.26)


def build_totem():
    cone('totem_broad_foot',(0,0,.12),.38,.35,.24,'orange_dark','stone',6)
    cone('totem_cream_step',(0,0,.30),.30,.26,.14,'cream','stone',6)
    fat_crystal('giant_totem_core',(0,0,1.00),.27,1.20,5)
    crystal_frame(1.35,.27,.19)


def build_chest():
    bevel_box('toy_chest_body',(0,0,.43),(1.32,.89,.77),'orange_dark',bevel=.13)
    bevel_box('chest_front_panel',(0,.446,.42),(1.04,.09,.49),'cream_light',bevel=.07)
    bevel_box('chest_back_panel',(0,-.446,.42),(1.04,.09,.49),'cream',bevel=.07)
    for x in (-.662,.662):
        bevel_box('chest_side_panel',(x,0,.42),(.07,.66,.50),'cream',bevel=.06)
    bevel_box('oversized_chest_lid',(0,0,.83),(1.43,.99,.31),'cream_light',bevel=.13)
    for x in (-.47,.47):
        bevel_box('bold_orange_lid_strap',(x,0,.88),(.135,1.025,.30),'orange',bevel=.055)
    bevel_box('cyan_lock_surround',(0,.531,.55),(.28,.13,.33),'blue_dark',bevel=.045)
    bevel_box('cyan_lock_face',(0,.607,.58),(.18,.05,.21),'cyan','crystal',.035)
    for x in (-.51,.51):
        bevel_box('chest_heavy_foot',(x,0,.09),(.22,.77,.18),'orange_dark',bevel=.04)


def build_lamp():
    cone('lamp_big_foot',(0,0,.095),.27,.25,.19,'orange_dark','stone',6)
    cone('lamp_cream_stem',(0,0,.66),.14,.115,.97,'cream','stone',8)
    cone('lamp_head_base',(0,0,1.16),.23,.25,.16,'orange','metal',4)
    fat_crystal('lamp_cyan_core',(0,0,1.35),.20,.41,4)
    cone('lamp_bold_cap',(0,0,1.57),.30,.065,.20,'orange_light','metal',4)


def build_cover_block():
    bevel_box('solid_cover_wall',(0,0,.47),(2.0,1.0,.94),'orange_dark',bevel=.115)
    bevel_box('bright_top_face',(0,0,.89),(1.95,.95,.22),'orange',bevel=.085)
    for x in (-.94,.94):
        bevel_box('cover_block_end',(x,0,.49),(.10,.91,.69),'orange',bevel=.025)


def build_bush():
    # No planter, roots or baked floor: a standalone gameplay grass patch.
    for i,(x,y,s) in enumerate([(-1.05,-.26,.94),(-.42,.28,1.00),(.25,-.22,1.02),(.96,.27,.98)]):
        canopy('bush_dense_core',(x,y,.30),(.52,.46,.29),'green_dark' if i%2 else 'green',i)
        broad_tuft((x,y,.13),s,i*.7)
    for x in (-.74,.7):
        big_leaf('tall_readable_grass_tip',(x,0,.12),(.25,0,1),.92,.21,'green_light')


def build_target_dummy():
    for x in (-.23,.23):
        bevel_box('heavy_robot_boot',(x,.095,.16),(.40,.58,.32),'blue_dark',bevel=.09)
        bevel_box('cream_boot_toe',(x,.235,.245),(.36,.26,.18),'cream',bevel=.065)
        cone('short_thick_robot_leg',(x,0,.48),.13,.14,.36,'coral','stone',8)
    bevel_box('robot_wide_hips',(0,0,.70),(.65,.44,.25),'coral_dark',bevel=.07)
    bevel_box('short_stout_torso',(0,0,1.02),(.76,.53,.52),'coral',bevel=.10)
    bevel_box('large_cream_chest_panel',(0,.28,1.035),(.42,.075,.27),'cream',bevel=.065)
    for side in (-1,1):
        x=side*.50
        sphere('oversized_round_shoulder',(x,0,1.12),(.185,.23,.22),'coral','stone',12,7)
        tube('chunky_robot_arm',[(x,0,1.09),(x+side*.025,.09,.93)],.12,'coral_dark','stone',8)
        bevel_box('big_boxing_glove',(x+side*.02,.16,.83),(.30,.38,.31),'coral_dark',bevel=.105)
    cone('simple_robot_neck',(0,0,1.325),.16,.16,.14,'blue_dark','stone',8)
    bevel_box('cream_square_head',(0,0,1.50),(.78,.65,.46),'cream_light',bevel=.09)
    bevel_box('deep_blue_large_visor',(0,.338,1.51),(.62,.085,.29),'blue_dark',bevel=.045)
    for x in (-.16,.16):
        bevel_box('bright_large_eye_window',(x,.387,1.52),(.18,.038,.16),'cyan','crystal',.035)
    bevel_box('orange_head_brow',(0,.20,1.715),(.64,.36,.07),'coral',bevel=.025)


BUILDERS={
    'env_pavilion':build_pavilion,'env_gate':build_gate,'env_balustrade':build_balustrade,
    'env_planter':build_planter,'env_tree':build_tree,'env_obelisk':build_obelisk,
    'env_chest':build_chest,'env_totem':build_totem,'env_lamp':build_lamp,
    'env_cover_block':build_cover_block,'env_bush':build_bush,'env_target_dummy':build_target_dummy,
}


def ensure_godot_import(asset_id):
    """Keep the per-surface vertex-colour post-import hook across regeneration.

    Existing Godot importer UIDs, resource paths and unrelated settings are left
    intact. The host owns scene_post_import.gd; this generator only references it.
    """
    if not asset_id.startswith('env_'):
        raise ValueError('Environment importer accepts only env_ assets')
    path=GAME/f'{asset_id}.glb.import'
    source=f'res://assets/models/brawler/{asset_id}.glb'
    if path.exists():
        content=path.read_text()
    else:
        digest=hashlib.md5(source.encode()).hexdigest()
        target=f'res://.godot/imported/{asset_id}.glb-{digest}.scn'
        content=(f'[remap]\n\nimporter="scene"\nimporter_version=1\ntype="PackedScene"\npath="{target}"\n'
                 f'\n[deps]\n\nsource_file="{source}"\ndest_files=["{target}"]\n'
                 '\n[params]\n')
    original=content
    if not re.search(r'^\[params\]\s*$',content,re.M):
        content=content.rstrip()+'\n\n[params]\n'
    settings={
        'import_script/path':'"res://assets/models/brawler/scene_post_import.gd"',
        'meshes/generate_lods':'false',
    }
    for key,value in settings.items():
        pattern=r'^[ \t]*'+re.escape(key)+r'[ \t]*=.*$'
        setting=f'{key}={value}'
        if re.search(pattern,content,re.M):
            content=re.sub(pattern,lambda _match:setting,content,flags=re.M)
        else:
            content=content.replace('[params]','[params]\n'+setting,1)
    if content!=original or not path.exists():
        path.write_text(content)
    return path


def finish_asset(asset_id):
    bpy.ops.object.select_all(action='DESELECT')
    for part in PARTS: part.select_set(True)
    bpy.context.view_layer.objects.active=PARTS[0]
    bpy.ops.object.join()
    obj=bpy.context.object
    obj.name=asset_id
    bpy.context.scene.cursor.location=(0,0,0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    min_z=min(v.co.z for v in obj.data.vertices)
    for vertex in obj.data.vertices: vertex.co.z-=min_z
    bpy.context.view_layer.update()
    obj.data.calc_loop_triangles()
    triangles=len(obj.data.loop_triangles)
    if asset_id=='env_pavilion': assert triangles<10000,(asset_id,triangles)
    if asset_id=='env_tree': assert triangles<5000,(asset_id,triangles)
    assert len(obj.data.materials)<=4,(asset_id,len(obj.data.materials))
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(SRC/f'{asset_id}.blend'))
    destination=EXP/f'{asset_id}.glb'
    bpy.ops.export_scene.gltf(filepath=str(destination),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
    shutil.copy2(destination,GAME/destination.name)
    ensure_godot_import(asset_id)
    raw=destination.read_bytes()
    length=struct.unpack_from('<I',raw,12)[0]
    gltf=json.loads(raw[20:20+length])
    assert all(m.get('alphaMode','OPAQUE')=='OPAQUE' for m in gltf.get('materials',[]))
    assert all('COLOR_0' in p['attributes'] for m in gltf['meshes'] for p in m['primitives'])
    dimensions=[round(float(v),4) for v in obj.dimensions]
    return {'id':asset_id,'source':str((SRC/f'{asset_id}.blend').relative_to(ROOT)),
        'export':str(destination.relative_to(ROOT)),'game_file':str((GAME/destination.name).relative_to(ROOT)),
        'dimensions_blender_xyz_m':dimensions,'dimensions_godot_xyz_m':[dimensions[0],dimensions[2],dimensions[1]],
        'triangles':triangles,'vertices':len(obj.data.vertices),'material_slots':len(obj.data.materials),
        'materials':[m.name for m in obj.data.materials],'origin':'ground, module centre; tree rooted at trunk',
        'source_front':'+Y','source_up':'+Z','engine_front':'-Z','engine_up':'+Y',
        'collision':False,'opaque':True,'material_roughness_range':[.77,.84],'metallic_range':[.02,.05]}


def render_qa():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    reset()
    positions={
        'env_pavilion':(-5.0,-2.3,0),'env_gate':(2.4,-3.3,0),'env_tree':(7,-3,0),
        'env_planter':(-5.0,1.8,0),'env_balustrade':(-.8,1.6,0),'env_obelisk':(3.7,.9,0),
        'env_chest':(-6,5.1,0),'env_totem':(-3.2,4.9,0),'env_lamp':(-1,4.9,0),
        'env_cover_block':(1.3,4.8,0),'env_bush':(5.3,4.8,0),'env_target_dummy':(7.6,1.2,0),
    }
    for asset_id,position in positions.items():
        path=SRC/f'{asset_id}.blend'
        if not path.exists(): continue
        with bpy.data.libraries.load(str(path),link=False) as (source,destination):
            destination.objects=[n for n in source.objects if n==asset_id]
        for obj in destination.objects:
            bpy.context.collection.objects.link(obj)
            obj.location=position
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.04))
    ground=bpy.context.object
    mat=bpy.data.materials.new('qa_warm_playfield')
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=rgba('CFA568')
    shader.inputs['Roughness'].default_value=.94
    ground.data.materials.append(mat)
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.samples=20
    scene.cycles.use_denoising=True
    scene.render.resolution_x=2100
    scene.render.resolution_y=1500
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.view_settings.view_transform='Standard'
    scene.view_settings.look='None'
    scene.view_settings.exposure=-.3
    scene.world.use_nodes=True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.55,.69,.90,1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.65
    bpy.ops.object.light_add(type='AREA',location=(-4,6,17))
    light=bpy.context.object
    light.data.energy=1500
    light.data.size=9
    light.rotation_euler=(Vector((0,0,0))-light.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add(location=(12,25,28))
    camera=bpy.context.object
    camera.rotation_euler=(Vector((.2,.2,1.3))-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='ORTHO'
    camera.data.ortho_scale=23.5
    scene.camera=camera
    scene.render.filepath=str(QA/'env_brawler_contact_sheet.png')
    bpy.ops.render.render(write_still=True)


def main():
    manifest_path=EXP/'env-brawler-manifest.json'
    existing={}
    if manifest_path.exists(): existing={a['id']:a for a in json.loads(manifest_path.read_text())['assets']}
    for asset_id,builder in BUILDERS.items():
        if args.render_only or (args.only and asset_id not in args.only.split(',')): continue
        print('BUILDING',asset_id,flush=True)
        reset()
        RNG.seed(6184)  # Partial rebuilds match the corresponding full-build asset.
        builder()
        existing[asset_id]=finish_asset(asset_id)
        print('EXPORTED',asset_id,existing[asset_id]['triangles'],'tris',existing[asset_id]['dimensions_blender_xyz_m'],flush=True)
    manifest={'schema_version':1,'generator':'tools/blender/build_brawler_environment.py','blender_version':bpy.app.version_string,
        'style':'Original bright chunky toy-like arena modules with broad teal roofs, orange trim, cream blocks and oversized green vegetation',
        'unit':'metre','source_front':'+Y','engine_front':'-Z','assets':[existing[n] for n in BUILDERS if n in existing],
        'qa_images':['work/art/brawler/env_brawler_contact_sheet.png'],
        'validated_constraints':['pavilion below 10000 triangles','tree below 5000 triangles','at most 4 materials per module','opaque materials','vertex colours exported','roughness 0.77 to 0.84','metallic 0.02 to 0.05'],
        'limitations':['No baked lighting, collision, grass concealment logic or gameplay semantics','No copied characters, logos or proprietary meshes; geometry is authored by this script']}
    manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
    if not args.skip_render: render_qa()
    print('BRAWLER_ENVIRONMENT_COMPLETE',len(existing),flush=True)

if __name__=='__main__': main()
