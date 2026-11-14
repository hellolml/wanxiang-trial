"""Use the authored fracture granite as a budgeted replacement for vendor boulders."""
import bpy,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'art/source/jade-valley/river-granite.blend'))
obj=bpy.data.objects.get('RiverGranite_0')
assert obj is not None
for other in list(bpy.data.objects):
 if other!=obj:bpy.data.objects.remove(other,do_unlink=True)
bpy.context.view_layer.objects.active=obj
obj.select_set(True)
decimate=obj.modifiers.new('Field boulder distance budget','DECIMATE');decimate.ratio=.60
bpy.ops.object.modifier_apply(modifier=decimate.name)
obj.data.update();obj.data.calc_loop_triangles()
positions=[];normals=[];uv=[]
for tri in obj.data.loop_triangles:
 for vi,li in zip(tri.vertices,tri.loops):
  p=obj.data.vertices[vi].co;n=obj.data.corner_normals[li].vector
  positions.extend([round(p.x,5),round(p.z,5),round(-p.y,5)])
  normals.extend([round(n.x,5),round(n.z,5),round(-n.y,5)])
  uv.extend([round(p.x*.2,5),round(p.z*.2,5)])
assert len(positions)//9<342
payload={'positions':positions,'normals':normals,'uv':uv,'indices':list(range(len(positions)//3))}
path=ROOT/'web-art-lab/src/rts/assets/terrain-boulder.js'
path.write_text('// Generated from authored granite by tools/blender/build_terrain_boulder.py.\nexport const TERRAIN_BOULDER='+json.dumps(payload,separators=(',',':'))+';\n')
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/source/jade-valley/terrain-boulder.blend'))
print('TERRAIN_BOULDER triangles',len(positions)//9)
