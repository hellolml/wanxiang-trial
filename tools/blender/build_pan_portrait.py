#!/usr/bin/env python3
"""Pan art revision: mapped face painting, directional hair and grounded idle pose."""
import sys,math,json,os
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).parent))
import build_pan_masterwork as previous
b=previous.b;p=previous.p;surface=previous.surface
for attr,folder in [('SOURCE','art/source/portrait-v015'),('EXPORT','art/export/portrait-v015'),('MODELS','game/assets/models/portrait-v015'),('QA','work/pan-portrait-v015')]:
    setattr(b,attr,b.ROOT/folder);getattr(b,attr).mkdir(parents=True,exist_ok=True)
b.COLORS.update({'skin':'E7B79C','skin_light':'F3CEB5','hair':'294754','hair_mid':'3D606D','hair_light':'708E99','blue':'354D6A','blue_light':'617B93','blue_dark':'26364D','gold':'AE915F','gold_light':'DDC29A','ivory':'E2D8C8','leather':'30333B','leather_light':'665647','amber':'B8614C'})
TEXTURE=b.ROOT/'art/source/portrait-v015/pan-face-albedo.png'

def face(texture_path=None, feminine=False):
    # Continuous curved head. Features are painted into the same skin surface.
    profile=[(1.694,.038,.074),(1.713,.092,.103),(1.751,.161,.136),(1.812,.215,.171),(1.89,.244,.193),(1.98,.248,.194),(2.073,.232,.180),(2.145,.183,.145),(2.185,.055,.060)]
    if feminine:
        profile=[(1.704,.044,.078),(1.724,.095,.108),(1.76,.16,.141),(1.821,.225,.175),(1.896,.249,.194),(1.98,.248,.194),(2.073,.232,.180),(2.145,.183,.145),(2.185,.055,.060)]
    verts=[];faces=[];n=72;rings=54
    for j in range(rings):
        z=profile[0][0]+(profile[-1][0]-profile[0][0])*j/(rings-1)
        idx=next((k for k in range(len(profile)-1) if profile[k][0]<=z<=profile[k+1][0]),len(profile)-2)
        a,c=profile[idx:idx+2];t=(z-a[0])/(c[0]-a[0]);section=previous.catmull([(v[1],v[2],0) for v in profile],(idx+t)/(len(profile)-1))
        for i in range(n):
            angle=i*math.tau/n;x=section.x*math.sin(angle);y=section.y*math.cos(angle)
            if y>0:
                front=max(0,math.cos(angle))**2
                cheek=.016*math.exp(-((abs(x)-.17)/.065)**2-((z-1.838)/.065)**2)
                socket=-.008*math.exp(-((abs(x)-.11)/.070)**2-((z-1.956)/.045)**2)
                bridge=.018*math.exp(-(x/.024)**2-((z-1.94)/.055)**2)
                nose=.045*math.exp(-(x/.035)**2-((z-1.876)/.027)**2)
                y+=(cheek+socket+bridge+nose)*front
            verts.append((x,y,z))
    for j in range(rings-1):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    faces.extend([tuple(reversed(range(n))),tuple((rings-1)*n+i for i in range(n))])
    obj=b.mesh_object('Continuous portrait face surface',verts,faces,'skin','head',subdiv=1)
    uv=obj.data.uv_layers.new(name='FacePaint')
    for loop in obj.data.loops:
        v=obj.data.vertices[loop.vertex_index].co
        profile_uv=[(1.69,.13),(1.795,.31),(1.876,.414),(1.956,.590),(2.05,.77),(2.185,1.)]
        k=next((j for j in range(len(profile_uv)-1) if profile_uv[j][0]<=v.z<=profile_uv[j+1][0]),len(profile_uv)-2)
        za,va=profile_uv[k];zb,vb=profile_uv[k+1];paint_v=va+(vb-va)*(v.z-za)/(zb-za)
        uv.data[loop.index].uv=(v.x/.52+.5,paint_v)
    mat=obj.data.materials[0].copy();mat.name='Pan face painted skin';obj.data.materials.clear();obj.data.materials.append(mat)
    nodes=mat.node_tree.nodes;links=mat.node_tree.links;bsdf=nodes.get('Principled BSDF');base=bsdf.inputs['Base Color'].links[0].from_socket
    tex=nodes.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(texture_path or TEXTURE),check_existing=False);tex.image.pack();tex.extension='EXTEND'
    u=nodes.new('ShaderNodeUVMap');u.uv_map='FacePaint';links.new(u.outputs[0],tex.inputs['Vector'])
    geometry=nodes.new('ShaderNodeNewGeometry');xyz=nodes.new('ShaderNodeSeparateXYZ');links.new(geometry.outputs['Position'],xyz.inputs[0])
    mask=nodes.new('ShaderNodeMapRange');mask.inputs['From Min'].default_value=.025;mask.inputs['From Max'].default_value=.12;mask.clamp=True;links.new(xyz.outputs['Y'],mask.inputs['Value'])
    mix=nodes.new('ShaderNodeMixRGB');links.new(mask.outputs[0],mix.inputs[0]);links.new(base,mix.inputs[1]);links.new(tex.outputs['Color'],mix.inputs[2]);links.new(mix.outputs[0],bsdf.inputs['Base Color']);bsdf.inputs['Roughness'].default_value=.78
    for s in [-1,1]:
        b.ellipsoid('Portrait ear',(s*.241,-.014,1.855),(.043,.027,.059),'skin','head',segments=24,rings=16)
        b.ellipsoid('Ear concha',(s*.249,.009,1.854),(.024,.012,.036),'ear','head',segments=20,rings=12)
        b.line('Soft ear cartilage',[(s*.249,.019,1.881),(s*.264,.019,1.860),(s*.251,.020,1.832)],.0045,'skin','head')

def hair_lock(name,points,widths,depth=.024,color='hair_mid'):
    verts=[];faces=[];segments=24
    cross=[(-1,0),(-.6,.52),(-.08,.66),(.53,.40),(1,0),(.54,-.42),(0,-.66),(-.60,-.42)]
    frames=[]
    for i in range(segments+1):
        t=i/segments;point=previous.catmull(points,t)
        tangent=(previous.catmull(points,min(1,t+.003))-previous.catmull(points,max(0,t-.003))).normalized()
        outward=Vector((point.x,point.y+.03,(point.z-1.93)*.75)).normalized();wide=tangent.cross(outward).normalized();normal=wide.cross(tangent).normalized()
        k=min(len(widths)-2,int(t*(len(widths)-1)));f=t*(len(widths)-1)-k;width=widths[k]*(1-f)+widths[k+1]*f
        taper=max(.008,min(1,(1-t)*9));frames.append((point,wide,normal,width,taper))
        for u,v in cross:verts.append(point+wide*u*width+normal*v*depth*taper)
    for i in range(segments):
        for j in range(8):faces.append((i*8+j,i*8+(j+1)%8,(i+1)*8+(j+1)%8,(i+1)*8+j))
    faces.extend([tuple(reversed(range(8))),tuple(segments*8+j for j in range(8))])
    b.mesh_object(name,verts,faces,color,'head','hair',subdiv=1)
    for offset in []:
        points=[pt+wide*(w*offset)+normal*(depth*.62*taper+.0004) for pt,wide,normal,w,taper in frames[5:21]]
        b.line('Fine directional hair ridge',points,.001,'hair_light' if offset<0 else 'hair','head','hair')

def hair():
    verts=[];faces=[];n=52
    for j in range(17):
        t=(j+.015)/16.015
        for i in range(n):
            a=i*math.tau/n;polar=t*(1.27+.72*(1-math.cos(a))*.5)
            verts.append((.252*math.sin(polar)*math.sin(a),-.031+.217*math.sin(polar)*math.cos(a),2.025+.215*math.cos(polar)))
    for j in range(16):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    b.mesh_object('Full directional hair undercut',verts,faces,'hair','head','hair',subdiv=1)
    locks=[
      ([(-.04,-.09,2.18),(-.14,.043,2.246),(-.18,.159,2.198),(-.124,.216,2.044)],[.073,.086,.063,.0004]),
      ([(.02,-.10,2.21),(.063,.045,2.267),(.096,.145,2.204),(.061,.219,2.080)],[.068,.082,.059,.0004]),
      ([(.12,-.07,2.19),(.206,.019,2.232),(.233,.142,2.157),(.212,.180,2.037)],[.073,.076,.048,.0004]),
      ([(-.10,-.14,2.15),(-.245,-.05,2.27),(-.33,.095,2.196)],[.083,.086,.0004]),
      ([(-.14,-.15,2.11),(-.267,-.086,2.18),(-.372,.027,2.152)],[.074,.073,.0004]),
      ([(-.12,-.185,2.068),(-.282,-.14,2.125),(-.371,-.096,2.096)],[.068,.072,.0004]),
      ([(.10,-.17,2.13),(.229,-.122,2.195),(.323,-.044,2.169)],[.078,.073,.0004]),
      ([(.16,-.18,2.063),(.282,-.15,2.125),(.332,-.066,2.117)],[.071,.072,.0004]),
      ([(-.02,-.10,2.19),(-.073,-.11,2.295),(-.182,-.10,2.31)],[.08,.076,.0004]),
      ([(.06,-.16,2.16),(.08,-.175,2.295),(-.046,-.14,2.345)],[.075,.073,.0004]),
      ([(-.08,-.19,2.117),(-.148,-.20,2.233),(-.228,-.172,2.294)],[.085,.069,.0004]),
      ([(.12,-.16,2.11),(.213,-.208,2.220),(.25,-.18,2.272)],[.083,.067,.0004]),
    ]
    for i,(points,widths) in enumerate(locks):hair_lock('Swept pointed lock %02d'%i,points,widths,.028,'hair_mid' if i%3 else 'hair')
    for pts in [
        [(-.182,.057,2.177),(-.219,.154,2.114),(-.202,.205,2.031)],
        [(-.083,.042,2.211),(-.043,.149,2.182),(-.053,.218,2.057)],
        [(.155,.066,2.172),(.163,.172,2.12),(.121,.212,2.069)]]:
        hair_lock('Interlocking front fringe',pts,[.057,.058,.0004],.024,'hair_mid')
    for s in [-1,1]:
        for i in range(3):
            hair_lock('Layered temple wedge',[(s*.205,-.08,2.081-i*.045),(s*.264,-.02,2.082-i*.045),(s*.286,.048,2.033-i*.045)],[.056,.049,.0003],.019,'hair_mid')
        hair_lock('Fitted tapered sideburn',[(s*.221,.073,2.054),(s*.251,.092,1.975),(s*.242,.093,1.886)],[.039,.029,.0003],.015,'hair')

def clothing():
    previous.tailored_body()
    p.remove(['Linen collar embroidery','Tailored shirt front seam','Bare forearm between cuff','Small lapel clasp','Scarf turned diagonal fold'])
    for s,side in [(-1,'R'),(1,'L')]:
        # Overlapping lapels shape the navy silhouette and leave an ivory V.
        previous.drape('Wide turned navy lapel',[(s*.155,.163,1.59),(s*.30,.125,1.548),(s*.255,.209,1.268),(s*.102,.214,1.37)],'blue','torso',.010)
        b.line('Tailored broad lapel border',[(s*.17,.187,1.586),(s*.147,.226,1.47),(s*.103,.236,1.37),(s*.255,.23,1.268)],.007,'gold_dark','torso','metal')
        b.tube('Navy sleeve under bracer',[(s*.476,.015,1.306),(s*.524,.032,1.219),(s*.535,.041,1.139)],[.085,.092,.079],'blue_dark','forearm.'+side,segments=24,subdiv=1)
        b.plate('Lapel inset bronze clasp',[(-.027,.02),(0,.043),(.03,.013),(.020,-.022),(-.025,-.024)],(s*.23,.234,1.424),.018,'gold','torso','metal',bevel=.004)
        b.plate('Lapel clasp turquoise',[(0,.024),(.012,0),(0,-.015),(-.012,0)],(s*.23,.247,1.424),.008,'iris','torso','metal',bevel=.002)
        b.line('Sleeve tension fold',[(s*.32,.132,1.473),(s*.367,.151,1.413),(s*.421,.121,1.398)],.003,'blue_light','upper_arm.'+side)
        x=s*.184
        for z in [.69,.81]:
            b.line('Broad trouser drape fold',[(x-s*.1,.12,z+.03),(x,.161,z),(x+s*.115,.118,z-.018)],.0035,'pants_light','thigh.'+side)
    # Diagonal leather chest strap and stitching instead of an empty straight shirt.
    previous.drape('Diagonal fitted harness', [(-.218,.173,1.537),(-.167,.183,1.558),(.194,.188,1.199),(.13,.205,1.186)],'leather_light','torso',.002)
    b.line('Harness stitched edge',[(-.18,.203,1.535),(-.072,.225,1.425),(.061,.232,1.29),(.17,.215,1.20)],.0018,'stitch','torso')
    b.plate('Harness buckle',[(-.035,.023),(.019,.038),(.039,-.020),(-.013,-.038)],(-.018,.241,1.384),.016,'gold','torso','metal',bevel=.004)


def body_shape(mesh,rig):
    # Restore the broader shoulder/chest silhouette in the approved guardian design.
    def transform(v):
        if v.z<1.68:
            broad=1+.07*math.exp(-((v.z-1.44)/.27)**2)
            v.x*=broad
            if v.z<1.1 and abs(v.x)>.02:v.x+=math.copysign(.075*(1-min(1,v.z/1.2)),v.x)
        return v
    for v in mesh.data.vertices:v.co=transform(v.co)
    bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT')
    for bone in rig.data.edit_bones:bone.head=transform(bone.head.copy());bone.tail=transform(bone.tail.copy())
    bpy.ops.object.mode_set(mode='OBJECT')

def expressive_idle(rig):
    action=next(a for a in bpy.data.actions if a.name=='idle');rig.animation_data.action=action
    for frame in [1,16,31,46,61]:
        phase=(frame-1)/60*math.tau
        for bone in rig.pose.bones:bone.rotation_mode='XYZ';bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
        def rot(name,x=0,y=0,z=0):rig.pose.bones[name].rotation_euler=tuple(math.radians(a) for a in (x,y,z))
        rot('torso',x=-1.5+math.sin(phase)*.8,z=-4)
        rot('head',x=1,z=5)
        rot('upper_arm.L',x=9,z=10);rot('upper_arm.R',x=12,z=-7);rot('forearm.R',x=18)
        rot('thigh.L',x=-5);rot('shin.L',x=9);rot('foot.L',x=-4,z=-7)
        rot('thigh.R',x=4);rot('shin.R',x=3);rot('foot.R',x=-7,z=6)
        for bone in rig.pose.bones:
            if bone.name.startswith('socket_'):continue
            bone.keyframe_insert(data_path='rotation_euler',frame=frame,group=bone.name)
            if bone.name in ('hips','shield','hand.L'):bone.keyframe_insert(data_path='location',frame=frame,group=bone.name)
    # Keep soles grounded while preserving the relaxed knees through interpolation.
    model=next(c for c in rig.children if c.type=='MESH')
    for frame in range(1,62):
        bpy.context.scene.frame_set(frame);bpy.context.view_layer.update();posed=model.evaluated_get(bpy.context.evaluated_depsgraph_get());low=min(v.co.z for v in posed.data.vertices)
        rig.pose.bones['hips'].location.y+=.003-low;rig.pose.bones['hips'].keyframe_insert(data_path='location',frame=frame,group='hips')
    rig.animation_data.action=None
    for bone in rig.pose.bones:bone.rotation_euler=(0,0,0);bone.location=(0,0,0)

def main():
    b.reset();b.MATS={};surface.MATERIALS.clear();p.atlas();clothing();face();hair();previous.shield()
    for mat in surface.MATERIALS.values():
        bsdf=mat.node_tree.nodes.get('Principled BSDF')
        if mat.name.endswith('hair'):bsdf.inputs['Roughness'].default_value=.78;bsdf.inputs['Specular IOR Level'].default_value=.25
    if os.environ.get('PORTRAIT_QUICK')!='1':
        head=next(o for o in b.PARTS if o.name=='Continuous portrait face surface')
        b.PARTS.remove(head);body=b.join_character('Pan clothing and hardware')
        surface.bake(body,b.SOURCE,'char_pan_body',2048,.10)
        surface.bake(head,b.SOURCE,'char_pan_face',1024,.04)
        b.PARTS=[body,head]
    mesh=b.join_character('Pan painted face and expressive silhouette');rig=p.rig();body_shape(mesh,rig)
    mesh.parent=rig;mod=mesh.modifiers.new('Pan rig','ARMATURE');mod.object=rig;clips=b.animate_brawler(rig);expressive_idle(rig)
    records=[b.export_model('char_pan',mesh,rig,clips)]
    if not b.args.skip_render:
        rig.animation_data.action=next(a for a in bpy.data.actions if a.name=='idle');bpy.context.scene.frame_set(1)
        b.render_view('portrait_pan',(2.8,8,3.1),(0,0,1.2),2.74,1000,background=(.35,.33,.30,1))
        b.render_view('portrait_face',(.5,7,2.4),(0,.0,2.025),.84,1000,background=(.35,.33,.30,1))
    (b.EXPORT/'manifest.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
