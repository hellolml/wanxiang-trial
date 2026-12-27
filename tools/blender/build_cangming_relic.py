"""Bake the existing jade shield as a small, weathered landscape prop.

Run with blender --background --factory-startup --disable-autoexec
--python tools/blender/build_cangming_relic.py. Never write the source scene.
"""
from pathlib import Path
from math import sin
import bpy

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "art/source/masterwork/shield_pan.blend"
ASSET = ROOT / "web-art-lab/public/maps/four-continents/jade-shield.glb"

bpy.ops.wm.open_mainfile(filepath=str(SOURCE), load_ui=False)
obj = bpy.data.objects["Shield masterwork"]
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
obj.name = "JadeShield"
for uv in list(obj.data.uv_layers):
    obj.data.uv_layers.remove(uv)
decimate = obj.modifiers.new("Landscape relief", "DECIMATE")
decimate.ratio = .205
decimate.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier=decimate.name)

mesh = obj.data
layer = mesh.color_attributes.new(name="Patina", type="FLOAT_COLOR", domain="CORNER")
for face in mesh.polygons:
    name = mesh.materials[face.material_index].name
    for i in face.loop_indices:
        x, y, z = mesh.vertices[mesh.loops[i].vertex_index].co
        grain = .95 + .09*sin(79*x+53*z+13*sin(y*32))
        if "jade" in name:
            base = (.052, .31, .255)
        elif "leather" in name:
            base = (.093, .068, .048)
        elif y > .265:
            base = (.63, .398, .157)
        else:
            base = (.239, .146, .076)
        frost = .55*max(0, face.normal.z-.49)
        layer.data[i].color = tuple((c*grain+frost) for c in base) + (1.,)

mat = bpy.data.materials.new("Sea-worn bronze")
if not mat.node_tree:
    mat.use_nodes = True
principled = mat.node_tree.nodes.get("Principled BSDF")
principled.inputs["Roughness"].default_value = .71
principled.inputs["Metallic"].default_value = .19
color = mat.node_tree.nodes.new("ShaderNodeVertexColor")
color.layer_name = layer.name
mat.node_tree.links.new(color.outputs["Color"], principled.inputs["Base Color"])
mesh.materials.clear()
mesh.materials.append(mat)
for face in mesh.polygons:
    face.material_index = 0
ASSET.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(ASSET), export_format="GLB", use_selection=True,
                          export_vertex_color="MATERIAL", export_animations=False)
