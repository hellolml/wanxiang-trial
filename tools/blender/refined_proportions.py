"""Shared chibi proportion warp for geometry and rest bones, preserving skinning/UVs."""
import bpy
from mathutils import Vector

def point(v):
    x,y,z=v
    if z<1.10:nz=z*.84
    elif z<1.68:nz=.924+(z-1.10)*.94
    else:nz=1.4692+(z-1.68)*1.22
    t=max(0.,min(1.,(z-1.66)/.18));t=t*t*(3-2*t)
    return Vector((x*(1.06+.18*t),y*(1.04+.16*t),nz))

def mesh(obj):
    if obj.get('wanxiang_proportions_v013'):return
    inverse=obj.matrix_world.inverted()
    for v in obj.data.vertices:v.co=inverse@point(obj.matrix_world@v.co)
    obj['wanxiang_proportions_v013']=True
    obj.data.update()

def rig(obj):
    if obj.get('wanxiang_proportions_v013'):return
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.mode_set(mode='EDIT')
    for bone in obj.data.edit_bones:
        bone.head=point(bone.head);bone.tail=point(bone.tail)
    bpy.ops.object.mode_set(mode='OBJECT')
    obj['wanxiang_proportions_v013']=True
