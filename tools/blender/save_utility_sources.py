import bpy
from pathlib import Path
root=Path(__file__).resolve().parents[2];folder=root/'art/source/tactical-b/vehicles'
for kind in ['scout','builder','engineer']:
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 bpy.ops.import_scene.gltf(filepath=str(folder/f'{kind}-mk1.glb'))
 bpy.ops.wm.save_as_mainfile(filepath=str(folder/f'{kind}.blend'))
 print('SAVED UTILITY SOURCE',kind)
