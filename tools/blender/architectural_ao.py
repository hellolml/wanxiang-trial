"""Bake short-range contact shading into authored architectural corners.
Deterministic rays use actual neighbouring meshes, not random darkening.
"""
import math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def bake(parts):
 vertices=[];triangles=[]
 for obj,_ in parts:
  obj.data.calc_loop_triangles();start=len(vertices);vertices.extend(obj.matrix_world@v.co for v in obj.data.vertices)
  triangles.extend(tuple(start+i for i in t.vertices) for t in obj.data.loop_triangles)
 tree=BVHTree.FromPolygons(vertices,triangles,all_triangles=True);cache={};result={}
 for obj,_ in parts:
  transform=obj.matrix_world;normal_transform=transform.to_3x3().inverted().transposed();data=obj.data;data.update();values=[]
  for i,loop in enumerate(data.loops):
   point=transform@data.vertices[loop.vertex_index].co;normal=(normal_transform@data.corner_normals[i].vector).normalized();key=tuple(round(v,4) for v in [*point,*normal])
   if key not in cache:
    axis=Vector((0,0,1)) if abs(normal.z)<.85 else Vector((0,1,0));u=normal.cross(axis).normalized();v=normal.cross(u).normalized();blocked=0
    for ray in range(12):
     z=math.sqrt((ray+.5)/12);radial=math.sqrt(1-z*z);angle=ray*2.3999632297;direction=normal*z+(u*math.cos(angle)+v*math.sin(angle))*radial
     hit=tree.ray_cast(point+normal*.018,direction,.70)
     if hit[0] is not None:blocked+=max(0,1-hit[3]/.70)
    cache[key]=max(.54,1-blocked/12*.62)
   values.append(cache[key])
  result[obj.name]=values
  layer=data.color_attributes.new(name='ArchitecturalAO',type='FLOAT_COLOR',domain='CORNER')
  for color,ao in zip(layer.data,values):color.color=(ao,ao,ao,1)
  # Exported masters show the same shading as the runtime archive.
  material=obj.data.materials[0].copy();material.name+=' ArchitecturalAO';obj.data.materials[0]=material
  nodes=material.node_tree.nodes;links=material.node_tree.links;bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED');color=nodes.new('ShaderNodeVertexColor');color.layer_name='ArchitecturalAO';multiply=nodes.new('ShaderNodeMixRGB');multiply.blend_type='MULTIPLY';multiply.inputs[0].default_value=1;multiply.inputs[1].default_value=bs.inputs['Base Color'].default_value;links.new(color.outputs['Color'],multiply.inputs[2]);links.new(multiply.outputs[0],bs.inputs['Base Color'])
 return result
