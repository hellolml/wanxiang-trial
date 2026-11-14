import bpy
from pathlib import Path
root=Path(__file__).resolve().parents[2]
folder=root/'art/source/tactical-b/oilworks'
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(folder/'extractor-mk1.glb'))
bpy.ops.wm.save_as_mainfile(filepath=str(folder/'extractor-complete.blend'))
print('SAVED COMPLETE OILWORKS ASSEMBLY')
