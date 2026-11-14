"""Bake subtle contact occlusion into a unique model UV; retain editable PBR materials."""
import bpy,math

def bake(mesh, directory, asset, size=1024, distance=.22):
 bpy.ops.object.select_all(action='DESELECT');mesh.select_set(True);bpy.context.view_layer.objects.active=mesh
 # Preserve the authored palette sampling independently of the destination UV map.
 for mat in mesh.data.materials:
  nodes=mat.node_tree.nodes;links=mat.node_tree.links
  for tex in [n for n in nodes if n.type=='TEX_IMAGE']:
   uv=nodes.new('ShaderNodeUVMap');uv.uv_map='Palette';links.new(uv.outputs['UV'],tex.inputs['Vector'])
 mesh.data.uv_layers.new(name='SurfaceBake');mesh.data.uv_layers.active_index=len(mesh.data.uv_layers)-1
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=1.05,island_margin=.008,area_weight=.3);bpy.ops.object.mode_set(mode='OBJECT')
 mesh.data.uv_layers['SurfaceBake'].active_render=True
 image=bpy.data.images.new(asset+' painted contact shading',width=size,height=size,alpha=False)
 image.generated_color=(.1,.1,.1,1);image.filepath_raw=str(directory/(asset+'-surface.png'));image.file_format='PNG';image.colorspace_settings.name='sRGB'
 original=[]
 for mat in mesh.data.materials:
  nodes=mat.node_tree.nodes;links=mat.node_tree.links;bsdf=nodes.get('Principled BSDF');out=nodes.get('Material Output');source=bsdf.inputs['Base Color'].links[0].from_socket
  ao=nodes.new('ShaderNodeAmbientOcclusion');ao.inputs['Distance'].default_value=distance;ao.samples=16
  ramp=nodes.new('ShaderNodeMapRange');ramp.inputs['To Min'].default_value=.49;ramp.inputs['To Max'].default_value=1.;links.new(ao.outputs['AO'],ramp.inputs['Value'])
  mix=nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;links.new(source,mix.inputs[1]);links.new(ramp.outputs['Result'],mix.inputs[2])
  emission=nodes.new('ShaderNodeEmission');links.new(mix.outputs[0],emission.inputs[0]);links.new(emission.outputs[0],out.inputs['Surface'])
  target=nodes.new('ShaderNodeTexImage');target.image=image;nodes.active=target;target.select=True
  original.append((mat,bsdf,out,target))
 scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=16;scene.render.bake.margin=4
 bpy.ops.object.bake(type='EMIT')
 image.save();image.pack()
 for mat,bsdf,out,target in original:
  links=mat.node_tree.links;nodes=mat.node_tree.nodes;links.new(bsdf.outputs[0],out.inputs['Surface']);links.new(target.outputs['Color'],bsdf.inputs['Base Color'])
  uv=nodes.new('ShaderNodeUVMap');uv.uv_map='SurfaceBake';links.new(uv.outputs[0],target.inputs['Vector'])
  if 'glow' in mat.name:
   links.new(target.outputs['Color'],bsdf.inputs['Emission Color']);bsdf.inputs['Emission Strength'].default_value=.7
 # Keep only the final texture UV. The original palette remains in editable source node trees.
 mesh.data.uv_layers.remove(mesh.data.uv_layers['Palette'])
 print('SURFACE_BAKED',asset,flush=True)
