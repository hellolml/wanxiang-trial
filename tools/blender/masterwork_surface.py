"""Baked, portable surface detail for the three v0.14 art samples."""
import bpy,math
from pathlib import Path
MATERIALS={}

def family(color,kind):
    if color in ['skin','skin_light','skin_shadow','ear','lip_light']:return 'skin'
    if color=='amber' and kind=='glow':return 'lantern'
    if kind=='eye':return 'eye'
    if kind=='hair':return 'hair'
    if color in ['iris','iris_light','cyan'] and kind in ['metal','glow']:return 'jade'
    if kind=='metal':return 'bronze'
    if color.startswith('leather') or color=='sole':return 'leather'
    return 'cloth'

def augment(obj,color,kind,b,override=None):
    key=override or family(color,kind)
    if key not in MATERIALS:
        mat=obj.data.materials[0].copy();mat.name='Masterwork '+key
        ns=mat.node_tree.nodes;links=mat.node_tree.links;bsdf=ns.get('Principled BSDF')
        base=bsdf.inputs['Base Color'].links[0].from_socket
        for link in list(bsdf.inputs['Emission Color'].links):links.remove(link)
        bsdf.inputs['Emission Strength'].default_value=0
        geometry=ns.new('ShaderNodeNewGeometry');coord=geometry.outputs['Position']
        noise=ns.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value={'cloth':170,'leather':110,'skin':260,'eye':12,'hair':50,'bronze':65,'jade':8,'stone':4.2,'wood':8,'foliage':20}.get(key,40);noise.inputs['Detail'].default_value=3
        links.new(coord,noise.inputs['Vector'])
        ramp=ns.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].position=.19;ramp.color_ramp.elements[0].color=(.70,.72,.73,1) if key=='stone' else (.82,.85,.87,1)
        ramp.color_ramp.elements[1].position=.82;ramp.color_ramp.elements[1].color=(1.10,1.08,1.04,1)
        links.new(noise.outputs['Fac'],ramp.inputs[0])
        mix=ns.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=.55 if key in ['stone','jade','bronze'] else .28
        links.new(base,mix.inputs[1]);links.new(ramp.outputs[0],mix.inputs[2]);links.new(mix.outputs[0],bsdf.inputs['Base Color'])
        roughness={'skin':.66,'cloth':.82,'leather':.62,'bronze':.34,'jade':.23,'eye':.23,'hair':.56,'stone':.88,'wood':.77,'foliage':.79}.get(key,.75)
        bsdf.inputs['Roughness'].default_value=roughness;bsdf.inputs['Metallic'].default_value=.62 if key=='bronze' else .08 if key=='jade' else 0
        if key not in ['eye','hair','skin','foliage']:
            bump=ns.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.24
            bump.inputs['Distance'].default_value={'cloth':.0009,'leather':.0012,'bronze':.0005,'jade':.0015,'stone':.022,'wood':.013}.get(key,.001)
            links.new(noise.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs['Normal'],bsdf.inputs['Normal'])
        if key=='jade':
            # Soft cloudy mineral growth. No regular cellular outlines on polished jade.
            cloud=ns.new('ShaderNodeTexNoise');cloud.inputs['Scale'].default_value=8;cloud.inputs['Detail'].default_value=4;cloud.inputs['Roughness'].default_value=.7;cloud.inputs['Distortion'].default_value=3.4;links.new(coord,cloud.inputs['Vector'])
            vr=ns.new('ShaderNodeValToRGB');vr.color_ramp.elements[0].position=.30;vr.color_ramp.elements[0].color=(.025,.075,.07,1);vr.color_ramp.elements[1].position=.72;vr.color_ramp.elements[1].color=(.65,.92,.80,1);links.new(cloud.outputs['Fac'],vr.inputs[0])
            jade=ns.new('ShaderNodeMixRGB');jade.blend_type='MULTIPLY';jade.inputs[0].default_value=.44;links.new(mix.outputs[0],jade.inputs[1]);links.new(vr.outputs[0],jade.inputs[2]);links.new(jade.outputs[0],bsdf.inputs['Base Color'])
        if key=='skin':
            # Vertex tint is baked away, avoiding runtime vertex-color differences.
            tint=ns.new('ShaderNodeVertexColor');tint.layer_name='SkinTint'
            skin=ns.new('ShaderNodeMixRGB');skin.blend_type='MULTIPLY';skin.inputs[0].default_value=.55;links.new(mix.outputs[0],skin.inputs[1]);links.new(tint.outputs['Color'],skin.inputs[2]);links.new(skin.outputs[0],bsdf.inputs['Base Color'])
        MATERIALS[key]=mat
    obj.data.materials.clear();obj.data.materials.append(MATERIALS[key])
    tint=obj.data.color_attributes.get('SkinTint') or obj.data.color_attributes.new(name='SkinTint',type='FLOAT_COLOR',domain='POINT')
    for v in obj.data.vertices:
        pos=obj.matrix_world@v.co
        cheek=math.exp(-((abs(pos.x)-.185)/.055)**2-((pos.z-1.855)/.055)**2)*max(0,min(1,pos.y/.12)) if key=='skin' and pos.z>1.6 else 0
        tint.data[v.index].color=(1.0,1.-cheek*.20,1.-cheek*.23,1)
    return obj

def bake(mesh,directory,asset,size=2048,distance=.2,normal=True):
    bpy.ops.object.select_all(action='DESELECT');mesh.select_set(True);bpy.context.view_layer.objects.active=mesh
    for mat in mesh.data.materials:
        for tex in [n for n in mat.node_tree.nodes if n.type=='TEX_IMAGE']:
            if tex.inputs['Vector'].is_linked:continue
            uv=mat.node_tree.nodes.new('ShaderNodeUVMap');uv.uv_map='Palette';mat.node_tree.links.new(uv.outputs[0],tex.inputs['Vector'])
    mesh.data.uv_layers.new(name='SurfaceBake');mesh.data.uv_layers.active_index=len(mesh.data.uv_layers)-1
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=1.15,island_margin=.005,area_weight=.5);bpy.ops.object.mode_set(mode='OBJECT')
    mesh.data.uv_layers['SurfaceBake'].active_render=True
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=12;scene.render.bake.margin=6
    original=[]
    def image(name,noncolor=False):
        im=bpy.data.images.new(asset+' '+name,width=size,height=size,alpha=False);im.colorspace_settings.name='Non-Color' if noncolor else 'sRGB';im.filepath_raw=str(directory/(asset+'-'+name+'.png'));im.file_format='PNG';return im
    albedo=image('albedo');normal_image=image('normal',True) if normal else None
    for mat in mesh.data.materials:
        ns=mat.node_tree.nodes;links=mat.node_tree.links;bsdf=ns.get('Principled BSDF');out=ns.get('Material Output');source=bsdf.inputs['Base Color'].links[0].from_socket
        ao=ns.new('ShaderNodeAmbientOcclusion');ao.inputs['Distance'].default_value=distance;ao.samples=16
        ramp=ns.new('ShaderNodeMapRange');ramp.inputs['To Min'].default_value=.46;ramp.inputs['To Max'].default_value=1;links.new(ao.outputs['AO'],ramp.inputs['Value'])
        mix=ns.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;links.new(source,mix.inputs[1]);links.new(ramp.outputs[0],mix.inputs[2])
        emission=ns.new('ShaderNodeEmission');links.new(mix.outputs[0],emission.inputs[0]);links.new(emission.outputs[0],out.inputs['Surface'])
        target=ns.new('ShaderNodeTexImage');target.image=albedo;ns.active=target
        original.append((mat,bsdf,out,target))
    bpy.ops.object.bake(type='EMIT');albedo.save();albedo.pack();print('MASTERWORK_ALBEDO_BAKED',asset,flush=True)
    for mat,bsdf,out,target in original:
        mat.node_tree.links.new(bsdf.outputs[0],out.inputs['Surface'])
        if normal:
            target=mat.node_tree.nodes.new('ShaderNodeTexImage');target.image=normal_image;mat.node_tree.nodes.active=target
    if normal:
        bpy.ops.object.bake(type='NORMAL',normal_space='TANGENT');normal_image.save();normal_image.pack();print('MASTERWORK_NORMAL_BAKED',asset,flush=True)
    for mat,bsdf,out,target in original:
        ns=mat.node_tree.nodes;links=mat.node_tree.links
        uv=ns.new('ShaderNodeUVMap');uv.uv_map='SurfaceBake';links.new(uv.outputs[0],target.inputs['Vector']);links.new(target.outputs['Color'],bsdf.inputs['Base Color'])
        # Dedicated names preserve distinct PBR responses after the atlas bake.
        if mat.name.endswith('jade') or mat.name.endswith('lantern'):
            links.new(target.outputs['Color'],bsdf.inputs['Emission Color']);bsdf.inputs['Emission Strength'].default_value=.45 if mat.name.endswith('lantern') else .08
        if normal:
            tex=ns.new('ShaderNodeTexImage');tex.image=normal_image;links.new(uv.outputs[0],tex.inputs['Vector']);node=ns.new('ShaderNodeNormalMap');links.new(tex.outputs['Color'],node.inputs['Color']);links.new(node.outputs[0],bsdf.inputs['Normal'])
        # Remove unsupported vertex attributes only after their tint has been baked.
    for layer in list(mesh.data.uv_layers):
        if layer.name!='SurfaceBake':mesh.data.uv_layers.remove(layer)
    for attr in list(mesh.data.color_attributes):mesh.data.color_attributes.remove(attr)
    return albedo
