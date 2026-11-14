#!/usr/bin/env python3
"""v0.17: replace only hair on the saved v0.16 characters; preserve body/rig/face."""
import sys, math, os, json, hashlib
from pathlib import Path
import bpy, bmesh
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).parent))
import build_tailored_heroes as t
b=t.b; h=t.h; surface=t.surface
for attr, folder in [('SOURCE','art/source/hair-v017'),('EXPORT','art/export/hair-v017'),('MODELS','game/assets/models/hair-v017'),('QA','work/hair-v017')]:
    setattr(b,attr,b.ROOT/folder);getattr(b,attr).mkdir(parents=True,exist_ok=True)

HAIR=[]; MAT=None; HERO='pan'
def linear(hexcode):
    return tuple(((int(hexcode[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4))
def material(hero):
    mat=bpy.data.materials.new('Sculpted directional hair');mat.use_nodes=True
    ns=mat.node_tree.nodes;links=mat.node_tree.links;bsdf=ns.get('Principled BSDF')
    attr=ns.new('ShaderNodeVertexColor');attr.layer_name='HairTint'
    uv=ns.new('ShaderNodeUVMap');uv.uv_map='HairFlow'
    xyz=ns.new('ShaderNodeSeparateXYZ');links.new(uv.outputs[0],xyz.inputs[0])
    scale=ns.new('ShaderNodeMath');scale.operation='MULTIPLY';scale.inputs[1].default_value=62;links.new(xyz.outputs['X'],scale.inputs[0])
    wave=ns.new('ShaderNodeMath');wave.operation='SINE';links.new(scale.outputs[0],wave.inputs[0])
    range_node=ns.new('ShaderNodeMapRange');range_node.inputs['From Min'].default_value=-1;range_node.inputs['To Min'].default_value=.96;range_node.inputs['To Max'].default_value=1.03;links.new(wave.outputs[0],range_node.inputs[0])
    mix=ns.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;links.new(attr.outputs['Color'],mix.inputs[1]);links.new(range_node.outputs[0],mix.inputs[2]);links.new(mix.outputs[0],bsdf.inputs['Base Color'])
    bump=ns.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.09;bump.inputs['Distance'].default_value=.0003;links.new(wave.outputs[0],bump.inputs['Height']);links.new(bump.outputs[0],bsdf.inputs['Normal'])
    bsdf.inputs['Roughness'].default_value=.81;bsdf.inputs['Specular IOR Level'].default_value=.08
    return mat

def mesh(name,verts,faces,uvs,tints):
    data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
    obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj)
    bm=bmesh.new();bm.from_mesh(data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(data);bm.free()
    data.materials.append(MAT)
    uv=data.uv_layers.new(name='HairFlow');attr=data.color_attributes.new(name='HairTint',type='FLOAT_COLOR',domain='POINT')
    for poly in data.polygons:poly.use_smooth=True
    for loop in data.loops:uv.data[loop.index].uv=uvs[loop.vertex_index]
    for v in data.vertices:attr.data[v.index].color=(*tints[v.index],1)
    group=obj.vertex_groups.new(name='head');group.add(list(range(len(verts))),1,'REPLACE')
    HAIR.append(obj);return obj

def tint(u,v,seed=0):
    dark,lit={'pan':('20363F','48646D'),'xian':('222129','514D55'),'deng':('29242A','5B4B4C')}[HERO]
    a=linear(dark);c=linear(lit)
    # Broad longitudinal tonal ribbons, with darker roots and tips.
    blend=(.32+.38*math.exp(-((u-.32)/.25)**2))*(.52+.48*math.sin(math.pi*v)**.5)
    blend*=.93+.07*math.sin(seed*2.17)
    return tuple(x*(1-blend)+y*blend for x,y in zip(a,c))

def clump(name,points,widths,depth=.012,seed=0):
    """Smooth curved volume with continuous taper; no faceted 8-sided blade."""
    verts=[];faces=[];uvs=[];tints=[];length=36;around=20
    previous_wide=None
    for i in range(length+1):
        v=i/length;point=h.previous.catmull(points,v)
        tangent=(h.previous.catmull(points,min(1,v+.002))-h.previous.catmull(points,max(0,v-.002))).normalized()
        outward=Vector((point.x,point.y+.035,(point.z-1.98)*.88)).normalized()
        desired=tangent.cross(outward).normalized()
        if previous_wide is None:wide=desired
        else:
            transported=(previous_wide-tangent*previous_wide.dot(tangent)).normalized()
            if desired.dot(transported)<0:desired=-desired
            wide=transported.lerp(desired,.16).normalized()
        previous_wide=wide.copy();normal=wide.cross(tangent).normalized()
        k=min(len(widths)-2,int(v*(len(widths)-1)));f=v*(len(widths)-1)-k;f=f*f*(3-2*f)
        root=min(1,v/.10);root=root*root*(3-2*root)
        width=(widths[k]*(1-f)+widths[k+1]*f)*(.05+.95*root)
        thickness=min(depth*max(.016,(1-v**3)),width*.42)
        for j in range(around):
            angle=math.tau*j/around;u=math.sin(angle)
            ridge=(1+.045*math.cos(u*math.pi*3+v*.6))
            p=point+wide*(u*width)+normal*(math.cos(angle)*thickness*ridge)
            verts.append(p);uvs.append(((u+1)*.5,v));tints.append(tint((u+1)*.5,v,seed))
    for i in range(length):
        for j in range(around):faces.append((i*around+j,i*around+(j+1)%around,(i+1)*around+(j+1)%around,(i+1)*around+j))
    faces.extend([tuple(reversed(range(around))),tuple(length*around+j for j in range(around))])
    return mesh(name,verts,faces,uvs,tints)

def scalp(bob=False):
    verts=[];faces=[];uvs=[];tints=[];n=88;rings=38
    for j in range(rings+1):
        v=(j+.004)/(rings+.004)
        for i in range(n):
            a=math.tau*i/n;back=(1-math.cos(a))*.5
            # Curved, irregular hairline hidden beneath overlapping roots.
            frontal=min(a,math.tau-a)
            end=(1.13 if bob else 1.04)+(1.35 if bob else 1.08)*back+.025*math.sin(a*7+.4)
            if not bob:end-=.29*math.exp(-(frontal/.56)**2)
            polar=end*v
            x=.256*math.sin(polar)*math.sin(a)
            y=-.033+.222*math.sin(polar)*math.cos(a)
            z=2.015+.225*math.cos(polar)
            verts.append((x,y,z));uvs.append((i/n,v));tints.append(tint(i/n,v,3))
    for j in range(rings):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    mesh('Continuous recessed hair foundation',verts,faces,uvs,tints)

def pan():
    scalp()
    # Side part: roots share a flow across the crown; only a few silhouette tips lift.
    locks=[
      ([(.11,-.075,2.19),(.10,.025,2.28),(-.055,.151,2.257),(-.194,.192,2.172),(-.255,.144,2.100)],[.036,.052,.064,.047,.0008]),
      ([(.10,-.115,2.175),(.044,-.015,2.294),(-.113,.075,2.277),(-.276,.093,2.213),(-.328,.040,2.196)],[.044,.062,.065,.041,.0007]),
      ([(.065,-.155,2.147),(-.012,-.100,2.279),(-.157,-.024,2.291),(-.294,-.004,2.276),(-.350,.018,2.265)],[.047,.06,.062,.033,.0006]),
      ([(.043,-.181,2.111),(-.067,-.166,2.232),(-.198,-.105,2.270),(-.326,-.109,2.255)],[.045,.054,.053,.0006]),
      ([(.145,-.111,2.15),(.213,-.013,2.215),(.259,.092,2.128),(.255,.132,2.017)],[.046,.052,.051,.0007]),
      ([(.146,-.152,2.129),(.244,-.09,2.194),(.297,.002,2.121),(.308,.008,2.073)],[.042,.057,.041,.0005]),
      ([(.145,-.188,2.086),(.247,-.158,2.148),(.297,-.071,2.114),(.327,-.064,2.091)],[.04,.052,.031,.0005]),
      ([(.067,.013,2.253),(.083,.134,2.227),(.017,.212,2.146),(-.056,.222,2.050)],[.025,.044,.043,.0005]),
      ([(.104,.008,2.24),(.150,.122,2.208),(.160,.202,2.121),(.185,.195,2.065)],[.027,.047,.037,.0005]),
      ([(.004,.030,2.26),(-.059,.155,2.23),(-.15,.218,2.122),(-.186,.202,2.039)],[.028,.042,.038,.0005]),
    ]
    for i,(pts,widths) in enumerate(locks):clump('Pan swept group %02d'%i,pts,widths,.013 if i<7 else .010,i)
    side_layers(short=True)
    # Narrow complementary tips break the large groups without a radial hedgehog shape.
    for i in range(5):
        z=2.11+i*.035;y=-.17+i*.040
        clump('Pan soft flyaway %02d'%i,[(-.14,y-.025,z),(-.25,y,z+.065),(-.322-i*.003,y+.019,z+.046)],[.026,.028,.0004],.007,20+i)

def side_layers(short=False):
    # Draped crown-to-nape groups cover the cap in side/back views.
    for i in range(21):
        a=.78+(math.tau-1.56)*i/20
        points=[]
        end=1.77+.53*(1-math.cos(a))*.5+.075*math.sin(i*2.12)
        for j in range(6):
            v=j/5;polar=.49+(end-.49)*v;angle=a+.15*math.sin(v*math.pi)
            points.append((.268*math.sin(polar)*math.sin(angle),-.033+.243*math.sin(polar)*math.cos(angle),2.022+.240*math.cos(polar)))
        clump('Combed crown to nape %02d'%i,points,[.024,.033,.043,.044,.033,.0005],.009,60+i)
    for s in [-1,1]:
        clump('Curved fine sideburn',[(s*.223,.086,2.037),(s*.251,.099,1.962),(s*.229,.107,1.887)],[.027,.023,.0004],.009,40)

def xian():
    scalp()
    locks=[
      ([(.105,-.081,2.196),(.07,.038,2.266),(-.059,.149,2.223),(-.157,.223,2.092),(-.187,.203,2.024)],[.038,.048,.063,.044,.0005]),
      ([(.125,-.133,2.162),(.042,-.058,2.27),(-.092,.046,2.271),(-.263,.113,2.178),(-.31,.085,2.174)],[.044,.059,.065,.037,.0005]),
      ([(.106,-.18,2.12),(.01,-.147,2.234),(-.161,-.04,2.249),(-.301,-.012,2.224),(-.344,.011,2.200)],[.05,.06,.058,.035,.0005]),
      ([(.145,-.084,2.15),(.205,.025,2.224),(.249,.145,2.148),(.223,.213,2.025)],[.047,.055,.047,.0005]),
      ([(.161,-.149,2.126),(.251,-.092,2.197),(.297,.022,2.145),(.326,.042,2.155)],[.036,.051,.034,.0004]),
      ([(.11,-.195,2.12),(.14,-.135,2.255),(.12,-.02,2.31),(.052,.045,2.285)],[.018,.026,.022,.0004]),
      ([(.009,-.164,2.162),(-.074,-.136,2.295),(-.18,-.083,2.316),(-.238,-.045,2.303)],[.027,.035,.024,.0004]),
      ([(.076,.016,2.237),(.039,.12,2.226),(-.025,.22,2.109),(-.040,.224,2.015)],[.026,.046,.032,.0005]),
      ([(.11,.014,2.241),(.172,.113,2.195),(.178,.212,2.099),(.130,.224,2.051)],[.025,.045,.035,.0005]),
      ([(-.058,.02,2.25),(-.168,.104,2.181),(-.232,.177,2.095),(-.226,.199,2.019)],[.032,.046,.031,.0005]),
    ]
    for i,(pts,widths) in enumerate(locks):clump('Xian loose flowing group %02d'%i,pts,widths,.0105,i)
    side_layers()
    for s in [-1,1]:
        for i in range(4):
            z=2.063+i*.040;y=-.158+i*.030
            clump('Archer fine loose silhouette',[(s*.174,y,z),(s*.277,y+.018,z+.039),(s*(.323+(i%2)*.02),y+.065,z+.017)],[.025,.024,.0004],.006,50+i)

def deng():
    scalp(True)
    # Coherent bob wraps around the back, leaving the eyes and cheeks readable.
    for i in range(17):
        a=1.15+(math.tau-2.30)*i/16
        x=.240*math.sin(a);y=-.033+.212*math.cos(a)
        tx=.278*math.sin(a);ty=-.033+.245*math.cos(a)
        clump('Engineer soft layered bob %02d'%i,[(x,y,2.125),(tx,ty,1.985),(tx*1.015,ty,1.887),(tx*.95,ty+.012,1.846+.020*math.sin(i*1.8))],[.032,.043,.035,.0006],.009,i)
    fringes=[
      ([(.103,.136,2.132),(.02,.188,2.113),(-.08,.201,2.072),(-.168,.188,2.014)],[.020,.035,.037,.0005]),
      ([(-.030,.130,2.140),(-.142,.161,2.112),(-.213,.131,2.014),(-.246,.102,1.971)],[.022,.028,.027,.0005]),
      ([(.135,.13,2.14),(.202,.165,2.078),(.226,.163,1.986),(.237,.114,1.93)],[.020,.030,.029,.0005]),
    ]
    for i,(pts,widths) in enumerate(fringes):clump('Engineer airy swept fringe %02d'%i,pts,widths,.010,i+25)
    for s in [-1,1]:
        clump('Soft bob cheek curl',[(s*.23,.089,1.999),(s*.275,.088,1.913),(s*.281,.082,1.837),(s*.252,.104,1.815)],[.023,.031,.023,.0005],.008,40)
        for i in range(2):
            clump('Fine bob end curl',[(s*.215,-.10-i*.054,1.962),(s*.276,-.11-i*.049,1.866),(s*.29,-.079-i*.055,1.846+i*.02)],[.018,.020,.0004],.006,44+i)

def drop_old_hair(obj):
    indices={i for i,m in enumerate(obj.data.materials) if 'hair' in m.name.lower()}
    assert len(indices)==1,indices
    bm=bmesh.new();bm.from_mesh(obj.data)
    old=[f for f in bm.faces if f.material_index in indices]
    count=len(old);assert count>1000,count
    bmesh.ops.delete(bm,geom=old,context='FACES')
    loose=[v for v in bm.verts if not v.link_faces]
    if loose:bmesh.ops.delete(bm,geom=loose,context='VERTS')
    bm.to_mesh(obj.data);bm.free();obj.data.update()
    return count

def body_digest(obj):
    indices={i for i,m in enumerate(obj.data.materials) if 'hair' in m.name.lower()}
    # Order-independent position/UV fingerprint for every non-hair polygon.
    uv=obj.data.uv_layers.active.data;parts=[]
    for poly in obj.data.polygons:
        if poly.material_index in indices:continue
        corners=[]
        for index in poly.loop_indices:
            v=obj.data.vertices[obj.data.loops[index].vertex_index]
            corners.append(tuple(round(x,6) for x in (*v.co,*uv[index].uv)))
        parts.append(tuple(sorted(corners)))
    return hashlib.sha256(repr(sorted(parts)).encode()).hexdigest()

def main():
    global HERO,HAIR,MAT
    for hero in ([os.environ['HAIR_HERO']] if 'HAIR_HERO' in os.environ else ['pan','xian','deng']):
        HERO=hero;HAIR=[]
        bpy.ops.wm.open_mainfile(filepath=str(b.ROOT/f'art/source/tailored-v016/char_{hero}.blend'))
        model=next(o for o in bpy.context.scene.objects if o.type=='MESH');rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
        before=body_digest(model);removed=drop_old_hair(model);assert body_digest(model)==before
        rig.data.pose_position='REST';rig.animation_data.action=None
        MAT=material(hero);globals()[hero]()
        b.PARTS=HAIR;hair=b.join_character(hero+' flowing hair')
        if os.environ.get('HAIR_QUICK')!='1':surface.bake(hair,b.SOURCE,hero+'_hair',1024,.024)
        for v in hair.data.vertices:
            if hero=='xian':v.co.x*=.97
            elif hero=='deng':v.co.z-=.032;v.co*=.96
        b.PARTS=[model,hair];model=b.join_character(hero+' tailored body and flowing hair')
        after=body_digest(model);assert before==after,'Existing outfit/face UV or geometry changed'
        rig.data.pose_position='POSE'
        record=json.loads((b.ROOT/f'art/export/tailored-v016/{hero}-manifest.json').read_text())
        result=b.export_model('char_'+hero,model,rig,record['animations'])
        result.update(body_revision='tailored-v016',hair_revision='hair-v017',body_preserved_sha256=before,removed_old_hair_faces=removed,texture_strategy='Body 2048, face 1024 preserved; dedicated hair 1024 albedo/normal')
        (b.EXPORT/f'{hero}-manifest.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
        print('HAIR_REBUILD_OK',hero,flush=True)
    print('FLOWING_HAIR_READY',flush=True)
if __name__=='__main__':main()
