"""True lightweight skinned meshes for crowds; same atlas, skeleton and actions as close models."""
import bpy,json,struct,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
for kind in ['guard','ranger','commander']:
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/f'art/source/legion-v025/{kind}.blend'))
    mesh=next(o for o in bpy.context.scene.objects if o.type=='MESH');rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    rig.data.pose_position='REST';rig.animation_data.action=None
    bpy.ops.object.select_all(action='DESELECT');mesh.select_set(True);bpy.context.view_layer.objects.active=mesh
    dec=mesh.modifiers.new('Crowd topology','DECIMATE');dec.ratio=.16;dec.use_collapse_triangulate=True
    bpy.ops.object.modifier_apply(modifier=dec.name)
    rig.data.pose_position='POSE';rig.select_set(True)
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/f'art/source/legion-v025/{kind}_lod.blend'))
    output=ROOT/f'art/export/legion-v025/{kind}_lod.glb'
    bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='ACTIONS',export_anim_slide_to_zero=True,export_frame_range=False,export_force_sampling=True,export_skins=True,export_leaf_bone=False,export_cameras=False,export_lights=False)
    shutil.copy2(output,ROOT/'game/assets/models/legion-v025'/output.name)
    blob=output.read_bytes();n=struct.unpack_from('<I',blob,12)[0];doc=json.loads(blob[20:20+n])
    triangles=sum(doc['accessors'][p['indices']]['count']//3 for m in doc['meshes'] for p in m['primitives'])
    path=ROOT/f'art/export/legion-v025/{kind}.json';record=json.loads(path.read_text());record['crowd_triangles']=triangles;record['crowd_bytes']=len(blob);path.write_text(json.dumps(record,ensure_ascii=False,indent=2))
    print('LEGION_LOD',kind,triangles,flush=True)
