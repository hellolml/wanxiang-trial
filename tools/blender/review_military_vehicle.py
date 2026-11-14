import bpy, math, sys
from mathutils import Vector
from pathlib import Path
root=Path(__file__).resolve().parents[2];out=root/'work/military-vehicle-review12';out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(root/'art/vendor/ithappy-military-free/Military_Free_glb/Separate_Assets_glb/Hummer_003.glb'))
objects=list(bpy.context.scene.objects);bpy.context.view_layer.update();corners=[o.matrix_world@Vector(v) for o in objects if o.type=='MESH' for v in o.bound_box];lo=Vector(tuple(min(v[i] for v in corners) for i in range(3)));hi=Vector(tuple(max(v[i] for v in corners) for i in range(3)));print('HUMMER bounds',tuple(lo),tuple(hi))
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,lo.z-.015));floor=bpy.context.object;mat=bpy.data.materials.new('Floor');mat.diffuse_color=(.19,.25,.22,1);floor.data.materials.append(mat)
bpy.ops.object.light_add(type='AREA',location=(-5,-5,9));bpy.context.object.data.energy=1300;bpy.context.object.data.size=7
bpy.ops.object.camera_add(location=(5,-7,5.4));camera=bpy.context.object;camera.rotation_euler=(Vector((0,0,1))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=6.8;bpy.context.scene.camera=camera
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.world.color=(.26,.31,.36);scene.render.resolution_x=1100;scene.render.resolution_y=850;scene.view_settings.view_transform='AgX';scene.render.filepath=str(out/'hummer-source.png');bpy.ops.render.render(write_still=True)
