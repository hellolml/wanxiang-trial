"""Authored compact fracture boulders with bevel normals, for the B riverbanks.
Export an editable source, a GLB and synchronous runtime arrays. No random runtime
sculpting, image billboards or per-boulder asset downloads.
"""
import bpy, bmesh, json, math, random
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'art/source/jade-valley'
OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
mat=bpy.data.materials.new('Warm grey granite');mat.diffuse_color=(.35,.365,.34,1);mat.use_nodes=True
bsdf=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED');bsdf.inputs['Base Color'].default_value=mat.diffuse_color;bsdf.inputs['Roughness'].default_value=.93
meshes=[];stats=[]
for variant in range(3):
 rng=random.Random(1840+variant)
 # A broad asymmetric foot, off-centre shoulder and sloping cap. Independent
 # fracture faces retain mass; the edge bevel catches light instead of faceting.
 bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=3,radius=1)
 for v in bm.verts:
  x,y,z=v.co;grain=.065*math.sin(x*7+y*4+variant)+.045*math.cos(y*6-z*5)
  radial=1+grain+.11*math.sin(x*3-z*2+variant)
  v.co.x=x*radial*(1.08+variant*.035)+.12*z+.04*math.sin(y*7)
  v.co.y=y*radial*.98-.09*z
  v.co.z=z*radial*1.18+.10*x-.08*y
  # Independent weathered fracture planes chip one shoulder and the crown.
  v.co.x=min(v.co.x,.82+.19*v.co.z-.08*v.co.y)
  v.co.y=max(v.co.y,-.85+.10*v.co.z)
  v.co.z=min(v.co.z,.91-.21*v.co.x+.13*v.co.y)
  v.co.x=max(v.co.x,-.91+.21*v.co.z+.07*v.co.y)
  v.co.y=min(v.co.y,.83-.17*v.co.x-.12*v.co.z)
 bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
 # Bevel only pronounced fracture intersections. Their real edge strips catch
 # sunlight and soften the silhouette; internal triangulation stays untouched.
 edges=[e for e in bm.edges if e.is_manifold and e.calc_face_angle()>math.radians(48)]
 if edges:
  bmesh.ops.bevel(bm,geom=edges,offset=.035,segments=2,affect='EDGES',clamp_overlap=True)
  bmesh.ops.triangulate(bm,faces=list(bm.faces))
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
 mesh=bpy.data.meshes.new('Granite fracture mass');bm.to_mesh(mesh);bm.free();mesh.update()
 obj=bpy.data.objects.new('RiverGranite_'+str(variant),mesh);bpy.context.collection.objects.link(obj);obj.data.materials.append(mat)
 bpy.context.view_layer.objects.active=obj;obj.select_set(True)
 # Selective bevel strips round chipped intersections without subdividing
 # every face. Weighted corner normals retain broad mineral planes.
 for p in obj.data.polygons:
  points=[obj.data.vertices[i].co for i in p.vertices]
  # Preserve planar fracture faces. Smoothing across these caps made the
  # weathered boulder read like a rounded pebble at the actual game camera.
  fracture=any(all(abs(v[axis]-value(v))<.00001 for v in points) for axis,value in [
   (0,lambda v:.82+.19*v.z-.08*v.y),
   (1,lambda v:-.85+.10*v.z),
   (2,lambda v:.91-.21*v.x+.13*v.y),
   (0,lambda v:-.91+.21*v.z+.07*v.y),
   (1,lambda v:.83-.17*v.x-.12*v.z),
  ])
  p.use_smooth=not fracture
 weighted=obj.modifiers.new('Broad fracture normals','WEIGHTED_NORMAL');weighted.keep_sharp=True;weighted.weight=40;bpy.ops.object.modifier_apply(modifier=weighted.name)
 # Exact common dimensions preserve placement scale and full-footprint checks.
 bounds=[(min(v.co[a] for v in obj.data.vertices),max(v.co[a] for v in obj.data.vertices)) for a in range(3)]
 for v in obj.data.vertices:
  v.co.x=(v.co.x-(bounds[0][0]+bounds[0][1])/2)*3.2/(bounds[0][1]-bounds[0][0])
  v.co.y=(v.co.y-(bounds[1][0]+bounds[1][1])/2)*3.2/(bounds[1][1]-bounds[1][0])
  v.co.z=(v.co.z-bounds[2][0])*4.5/(bounds[2][1]-bounds[2][0])
 obj.data.update();obj.data.calc_loop_triangles()
 # Share normals only across shallow shoulder angles. Broad fracture planes
 # retain their own normals instead of blending into the rounded crown.
 incident=[[] for _ in obj.data.vertices]
 for face in obj.data.polygons:
  for vi in face.vertices:incident[vi].append(face)
 corner=[]
 for face in obj.data.polygons:
  for li in face.loop_indices:
   vi=obj.data.loops[li].vertex_index
   n=face.normal.copy()
   if face.use_smooth:
    acc=Vector((0,0,0))
    for adjacent in incident[vi]:
     dot=face.normal.dot(adjacent.normal)
     if adjacent.use_smooth and dot>math.cos(math.radians(36)):
      acc+=adjacent.normal*adjacent.area*dot*dot
    if acc.length>1e-8:n=n.lerp(acc.normalized(),.65).normalized()
   corner.append(n)
 obj.data.normals_split_custom_set(corner)
 obj.data.update()
 pos=[];normal=[];color=[];uv=[]
 for tri in obj.data.loop_triangles:
  for vi,li in zip(tri.vertices,tri.loops):
   p=obj.data.vertices[vi].co;n=obj.data.corner_normals[li].vector
   pos.extend([round(p.x,5),round(p.z,5),round(-p.y,5)]);normal.extend([round(n.x,5),round(n.z,5),round(-n.y,5)])
   uv.extend([round(p.x*.2,5),round(p.z*.2,5)])
   shade=.86+.14*min(1,p.z/4.5);color.extend([round(shade,5),round(shade,5),round(shade*.98,5)])
 meshes.append(dict(position=pos,normal=normal,color=color,uv=uv));stats.append(len(pos)//9);obj.select_set(False)
 obj.location.x=variant*4.5
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'river-granite.blend'))
path=ROOT/'web-art-lab/public/assets/jade-valley/river-granite.glb';path.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB')
path=ROOT/'web-art-lab/src/rts/assets/river-granite.js'
path.write_text('// Generated by tools/blender/build_river_granite.py.\nexport const GRANITE_KIT='+json.dumps(meshes,separators=(',',':'))+';\n')
print('RIVER_GRANITE triangles',stats)
