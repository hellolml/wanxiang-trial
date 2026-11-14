import bpy, math
from mathutils import Vector
from pathlib import Path
root=Path(__file__).resolve().parents[2];out=root/'work/nature-review11';out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
names=['Pine_1','Pine_2','Pine_3','Pine_4','Pine_5','CommonTree_2','CommonTree_4','CommonTree_5']
for i,name in enumerate(names):
 before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(root/'art/vendor/quaternius-nature-megakit/glTF'/f'{name}.gltf'));objects=set(bpy.data.objects)-before;bpy.context.view_layer.update();bounds=[o.matrix_world@Vector(p) for o in objects if o.type=='MESH' for p in o.bound_box];low=Vector(tuple(min(p[a] for p in bounds) for a in range(3)));hi=Vector(tuple(max(p[a] for p in bounds) for a in range(3)));scale=6/(hi.z-low.z);holder=bpy.data.objects.new(name+' holder',None);bpy.context.collection.objects.link(holder)
 for o in objects:
  if o.parent not in objects:
   matrix=o.matrix_world.copy();o.parent=holder;o.matrix_world=matrix
 holder.scale=(scale,scale,scale);holder.location=((i%4-1.5)*6-(low.x+hi.x)/2*scale,(1-i//4)*9-(low.y+hi.y)/2*scale,-low.z*scale)
 # Floating front labels are authored in the same 3D scene.
 bpy.ops.object.text_add(location=((i%4-1.5)*6-2.1,(1-i//4)*9-2.8,.01),rotation=(math.pi/2,0,0));text=bpy.context.object;text.data.body=name;text.data.size=.55;text.data.extrude=.005
 mat=bpy.data.materials.new('Label');mat.diffuse_color=(.04,.08,.09,1);text.data.materials.append(mat)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.04));floor=bpy.context.object;mat=bpy.data.materials.new('Floor');mat.diffuse_color=(.22,.28,.23,1);floor.data.materials.append(mat)
bpy.ops.object.light_add(type='AREA',location=(-12,-9,23));bpy.context.object.data.energy=4500;bpy.context.object.data.shape='DISK';bpy.context.object.data.size=15
bpy.ops.object.camera_add(location=(0,-28,21));camera=bpy.context.object;camera.rotation_euler=(Vector((0,4,2.8))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=27;bpy.context.scene.camera=camera
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.world.color=(.23,.28,.33);scene.render.resolution_x=1600;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.render.filepath=str(out/'nature-contact.png');bpy.ops.render.render(write_still=True)
