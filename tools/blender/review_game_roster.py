"""Render the actual exported game models, with three marks side by side.

Blender background invocation: --python review_game_roster.py -- INPUT OUTPUT
The evenly lit audit sheets expose silhouettes, attached hardware, and colour.
They are offline model renders, not in-game screenshots.
"""
import bpy, json, sys, math
from pathlib import Path
from mathutils import Vector

args=sys.argv[sys.argv.index('--')+1:]
source=Path(args[0]);out=Path(args[1]);out.mkdir(parents=True,exist_ok=True)
manifest=json.loads((source/'manifest.json').read_text())['units']
requested_pages={int(value) for value in args[2].split(',')} if len(args)>2 else None
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.samples=20
scene.render.resolution_x=1800;scene.render.resolution_y=1440;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
scene.view_settings.view_transform='Standard';scene.view_settings.look='None'
scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.12,.17,.19,1)
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.7
view=args[3] if len(args)>3 else 'front'
if view not in ('front','rear','front-low','rear-low'):raise ValueError('Unknown audit view')
direction=-1 if view.startswith('rear') else 1
height=.24 if view.endswith('-low') else .62
right=Vector((.8*direction,.6*direction,0));forward=Vector((.6*direction,-.8*direction,height)).normalized();up=forward.cross(right).normalized()

def material(name,color):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
 shader=next((node for node in m.node_tree.nodes if node.type=='BSDF_PRINCIPLED'),None)
 if shader is None:
  shader=m.node_tree.nodes.new('ShaderNodeBsdfPrincipled')
  output=next((node for node in m.node_tree.nodes if node.type=='OUTPUT_MATERIAL'),None)
  if output is None:output=m.node_tree.nodes.new('ShaderNodeOutputMaterial')
  output.is_active_output=True
  m.node_tree.links.new(shader.outputs['BSDF'],output.inputs['Surface'])
 shader.name='Principled BSDF'
 shader.inputs['Base Color'].default_value=(*color,1)
 shader.inputs['Roughness'].default_value=.95
 return m

def text(body,location,size=.21):
 c=bpy.data.curves.new('AuditLabel','FONT');c.body=body;c.align_x='CENTER';c.size=size
 o=bpy.data.objects.new('AuditLabel',c);scene.collection.objects.link(o);o.location=location
 o.rotation_euler=forward.to_track_quat('Z','Y').to_euler()
 c.materials.append(label_material)

rendered=[]
for page in range(math.ceil(len(manifest)/3)):
 if requested_pages is not None and page+1 not in requested_pages:continue
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 floor_material=material('NeutralAuditFloor',(.045,.07,.075));label_material=material('AuditText',(.72,.80,.75))
 label_shader=label_material.node_tree.nodes.get('Principled BSDF')
 label_shader.inputs['Emission Color'].default_value=(.72,.80,.75,1);label_shader.inputs['Emission Strength'].default_value=1
 rows=manifest[page*3:page*3+3]
 for row,entry in enumerate(rows):
  # Every mark of this unit has the same framing, so growth remains visible.
  span=max(max(level['size']) for level in entry['levels']);scale=3.55/span
  for col,level in enumerate(entry['levels']):
   before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(source/level['file']))
   imported=[o for o in bpy.data.objects if o not in before];meshes=[o for o in imported if o.type=='MESH']
   bpy.context.view_layer.update();corners=[o.matrix_world@Vector(v) for o in meshes for v in o.bound_box]
   lo=Vector(tuple(min(v[i] for v in corners) for i in range(3)));hi=Vector(tuple(max(v[i] for v in corners) for i in range(3)))
   center=(lo+hi)*.5;target=right*((col-1)*5.25)+up*((1-row)*4.5)
   parent=bpy.data.objects.new('AuditUnit',None);scene.collection.objects.link(parent)
   for o in imported:
    if o.parent is None:o.parent=parent
   parent.scale=(scale,scale,scale);parent.location=target-center*scale
   floor_z=target.z-(hi.z-lo.z)*scale*.5-.015
   bpy.ops.mesh.primitive_circle_add(vertices=64,radius=1.85,fill_type='NGON',location=(target.x,target.y,floor_z));bpy.context.object.data.materials.append(floor_material)
   text(f"{entry['id']}   /   Mk {['I','II','III'][col]}",target-up*(2.05 if view.endswith('-low') else 1.85)+forward*4,.20)
 for pos,energy,size in[((-16,-24,36),18000,18),((25,10,25),9000,20)]:
  bpy.ops.object.light_add(type='AREA',location=pos);light=bpy.context.object;light.data.energy=energy;light.data.shape='DISK';light.data.size=size
  light.rotation_euler=(-light.location).to_track_quat('-Z','Y').to_euler()
 bpy.ops.object.camera_add(location=forward*32);camera=bpy.context.object
 camera.rotation_euler=(-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=18.3;scene.camera=camera
 scene.render.filepath=str(out/f'roster-{page+1:02d}.png');bpy.ops.render.render(write_still=True)
 print('AUDIT_SHEET',page+1,[entry['id'] for entry in rows],flush=True)
 rendered.append({'file':f'roster-{page+1:02d}.png','units':[entry['id'] for entry in rows],'marks':[1,2,3]})
 # Imported materials and mesh blocks are discarded between pages to keep
 # the full 150-model audit bounded in memory.
 for collection in[bpy.data.meshes,bpy.data.materials,bpy.data.curves]:
  for block in list(collection):
   if block.users==0:collection.remove(block)
(out/'sheets.json').write_text(json.dumps({'kind':'offline actual-game-model render','view':view,'pages':rendered},indent=2)+'\n')
