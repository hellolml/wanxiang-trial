#!/usr/bin/env python3
"""Approved Pan study: sculpted features, layered clothing and articulated jade shield.
Reuse the proven animation contract; author visual geometry in a separate asset family.
"""
import importlib.util, math, json, struct, zlib, shutil
from pathlib import Path
import bpy
from mathutils import Vector
spec=importlib.util.spec_from_file_location('pan_helpers',Path(__file__).with_name('build_brawler_character.py'))
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
ROOT=b.ROOT
b.SOURCE=ROOT/'art/source/polish';b.EXPORT=ROOT/'art/export/polish';b.MODELS=ROOT/'game/assets/models/polish';b.QA=ROOT/'work/qa/polish'
for d in (b.SOURCE,b.EXPORT,b.MODELS,b.QA):d.mkdir(parents=True,exist_ok=True)
b.COLORS.update({'skin':'E6AD87','skin_light':'F5C8A5','skin_shadow':'B8785C','ear':'C78269',
 'mouth':'703F38','ivory':'EEE2C9','shirt_shadow':'B5A997','ceramic':'E6D9BF',
 'blue':'344D69','blue_light':'607B94','blue_dark':'1C2D40','gold':'B69A67',
 'gold_light':'E8CB91','gold_dark':'66543D','pants':'293648','pants_light':'414B5A',
 'leather':'222C34','leather_light':'4A4945','hair':'223E4A','hair_mid':'39596A','hair_light':'64818B',
 'eye_white':'F8E8D8','iris':'428F88','iris_light':'79BDB0','pupil':'42332D','white':'FFF3D7',
 'cyan':'76E8E5','amber':'C16B52','sole':'786750','stitch':'CAB282'})

def atlas():
    w=h=512;keys=list(b.COLORS);data=bytearray()
    for y in range(h):
        data.append(0)
        row=3-y//128;v=1-(y%128)/127
        for x in range(w):
            col=x//64;u=(x%64)/63;c=bytes.fromhex(b.COLORS[keys[row*8+col]])
            # Broad painted light planes, intentionally no noisy texture grain.
            light=.81+.21*v+.085*math.sin(u*math.pi)
            data.extend(bytes(min(255,round(a*light)) for a in c)+b'\xff')
    def chunk(k,v):return struct.pack('>I',len(v))+k+v+struct.pack('>I',zlib.crc32(k+v)&0xffffffff)
    png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,6,0,0,0))+chunk(b'sRGB',b'\0')+chunk(b'IDAT',zlib.compress(bytes(data),9))+chunk(b'IEND',b'')
    p=b.QA/'pan-painted-atlas.png';p.write_bytes(png)
    b.PALETTE_IMAGE=bpy.data.images.load(str(p));b.PALETTE_IMAGE.colorspace_settings.name='sRGB';b.PALETTE_IMAGE.pack()

original_finish=b.finish
def finish(obj,name,color,bone=None,kind='cloth',smooth=True,subdiv=0,weights=None):
    result=original_finish(obj,name,color,bone,kind,smooth,subdiv,weights)
    mesh=result.data;idx=list(b.COLORS).index(color);uv=mesh.uv_layers.active
    zmin=min(v.co.z for v in mesh.vertices);zmax=max(v.co.z for v in mesh.vertices)
    xmin=min(v.co.x for v in mesh.vertices);xmax=max(v.co.x for v in mesh.vertices)
    for loop in mesh.loops:
        p=mesh.vertices[loop.vertex_index].co
        u=.13+.74*(p.x-xmin)/max(.0001,xmax-xmin)
        v=.14+.72*(p.z-zmin)/max(.0001,zmax-zmin)
        uv.data[loop.index].uv=((idx%8+u)/8,(idx//8+v)/4)
    return result
b.finish=finish

ZMAP=[(0,0),(.157,.18),(.53,.59),(.889,1.025),(1.04,1.18),(1.32,1.49),(1.371,1.585),(1.5,1.735),(1.95,2.16)]
def height(z):
    for (a,c),(d,e) in zip(ZMAP,ZMAP[1:]):
        if z<=d:return c+(z-a)*(e-c)/(d-a)
    return ZMAP[-1][1]+z-ZMAP[-1][0]

def remove(words):
    for obj in list(b.PARTS):
        if any(w in obj.name for w in words):b.PARTS.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)

def pin(name,loc,r=.019,bone='torso'):
    b.ring(name,loc,r,.005,'gold_light',bone,rotation=(math.pi/2,0,0))

def body():
    b.make_brawler_body()
    remove(['Big knee guard','Large square belt buckle','Buckle split bolt','Big glove palm','Cream glove back','Large simplified knuckle','Oversized glove thumb','Glove cyan charge badge','Wide wrist cuff','Thick boot sole','Boot dark lower band','Large squared boot toe','Broad boot upper','One chunky boot strap','Big boot buckle'])
    for obj in b.PARTS:
        inv=obj.matrix_world.inverted()
        for vertex in obj.data.vertices:
            p=obj.matrix_world@vertex.co;p.z=height(p.z);vertex.co=inv@p
    # Coattails have real thickness; each hem follows its plate instead of floating.
    for s,side in [(1,'L'),(-1,'R')]:
        points=[(s*.10,.194,1.12),(s*.27,.155,1.14),(s*.35,.10,.79),(s*.27,.168,.76),(s*.11,.204,.90)]
        b.panel('Layered navy coat tail '+side,points,'blue','cape',thickness=.022)
        b.line('Copper tailored hem '+side,[points[1],points[2],points[3]],.011,'gold','cape','metal')
        b.panel('Ivory split shirt '+side,[(s*.02,.209,1.14),(s*.15,.206,1.12),(s*.21,.215,.91),(s*.075,.244,.88),(s*.01,.223,1.00)],'ivory','hips',thickness=.014)
        b.line('Shirt hem stitching '+side,[(s*.185,.232,.92),(s*.078,.257,.90),(s*.025,.24,.99)],.0035,'shirt_shadow','hips')
        # Tailored seams from collar to waist and a harness buckle on each lapel.
        b.line('Jacket front piping '+side,[(s*.205,.20,1.58),(s*.214,.232,1.46),(s*.16,.227,1.28),(s*.13,.205,1.15)],.008,'gold','torso','metal')
        b.plate('Lapel clasp '+side,[(-.032,.026),(.032,.026),(.039,-.028),(-.026,-.036)],(s*.23,.24,1.46),.022,'gold','torso','metal')
        pin('Lapel stud '+side,(s*.23,.259,1.46),.012)
        # Angular overlapping pauldrons, with broad stable highlight planes.
        contour=[(-.14,.09),(-.045,.17),(.13,.115),(.20,-.01),(.125,-.14),(-.105,-.09)]
        contour=[(s*x,z) for x,z in contour]
        b.plate('Pauldron bronze structural lip '+side,contour,(s*.39,.035,1.49),.22,'gold','upper_arm.'+side,'metal',bevel=.018)
        b.plate('Pauldron blue enamel '+side,[(x*.86,z*.82) for x,z in contour],(s*.39,.16,1.49),.036,'blue','upper_arm.'+side,'metal',bevel=.016)
        b.plate('Pauldron lower articulated plate '+side,[(s*x,z) for x,z in [(-.095,.03),(.12,.045),(.155,-.08),(.055,-.115),(-.10,-.04)]],(s*.435,.125,1.36),.09,'blue_dark','upper_arm.'+side,'metal',bevel=.012)
        pin('Shoulder bolt '+side,(s*.40,.19,1.52),.021,'upper_arm.'+side)
        b.plate('Layered forearm bracer '+side,[(-.103,.105),(.099,.088),(.104,-.082),(.059,-.138),(-.087,-.115)],(s*.52,.132,1.215),.08,'gold_dark','forearm.'+side,'metal',bevel=.014)
        b.plate('Bracer raised face '+side,[(-.077,.085),(.068,.072),(.079,-.078),(0,-.112),(-.065,-.073)],(s*.52,.18,1.215),.025,'gold','forearm.'+side,'metal',bevel=.01)
        b.plate('Bracer jade inlay '+side,[(-.014,.025),(.012,.032),(.015,-.035),(-.01,-.024)],(s*.52,.2,1.215),.012,'iris','forearm.'+side,'metal',bevel=.005)
        glove(s,side);boot(s,side)
        for z in [1.22,1.36,1.50]:pin('Shirt closure', (s*.018,.225,z),.009)
    b.plate('Diamond belt buckle',[(-.08,0),(0,.067),(.08,0),(0,-.067)],(0,.213,1.125),.05,'gold','hips','metal',bevel=.009)
    b.plate('Inset buckle jade',[(-.042,0),(0,.036),(.042,0),(0,-.036)],(0,.244,1.125),.016,'iris','hips','metal',bevel=.006)
    b.panel('Scarf shoulder drape',[(-.16,.17,1.65),(.16,.14,1.64),(.20,.16,1.60),(-.045,.225,1.52),(-.19,.202,1.56)],'amber','torso',thickness=.024)
    b.line('Scarf fold ridge',[(-.16,.205,1.61),(-.035,.245,1.57),(.15,.195,1.635)],.011,'lip_light','torso')
    b.panel('Trailing scarf behind shoulder',[(-.13,-.10,1.64),(-.20,-.17,1.59),(-.30,-.34,1.48),(-.18,-.39,1.49),(-.13,-.30,1.56)],'amber','torso',thickness=.018)

def glove(s,side):
    x=s*.535;bone='hand.'+side
    b.loft('Closed fitted leather glove '+side,[(x,.055,.970,.076,.082),(x,.06,1.025,.101,.094),(x,.053,1.109,.097,.088),(x,.047,1.145,.083,.08)],'leather',bone,segments=16,subdiv=1)
    b.plate('Glove dorsal armor '+side,[(-.088,.056),(.076,.056),(.095,-.013),(.065,-.077),(-.07,-.077),(-.094,-.01)],(x,.155,1.06),.034,'gold_dark',bone,'metal',bevel=.012)
    for i in range(4):
        xx=x+(i-1.5)*.043
        b.tube('Curled glove finger '+side,[(xx,.077,1.034),(xx,.17,1.016),(xx,.169,.975),(xx,.116,.964)],[.027,.029,.028,.019],'leather',bone,segments=8,subdiv=1)
        b.rounded('Individual metal knuckle '+side,(xx,.182,1.013),(.036,.021,.032),'gold',bone,'metal',bevel=.009)
    b.tube('Wrapped thumb '+side,[(x-s*.083,.079,1.092),(x-s*.125,.13,1.050),(x-s*.075,.18,1.024)],[.035,.038,.025],'leather',bone,segments=10,subdiv=1)
    b.line('Leather cuff piping '+side,[(x-.077,.131,1.115),(x,.147,1.124),(x+.077,.131,1.115)],.008,'gold',bone,'metal')

def boot(s,side):
    x=s*.184
    b.rounded('Layered sculpted boot sole '+side,(x,.061,.045),(.291,.420,.083),'sole','foot.'+side,bevel=.035)
    b.loft('Shaped leather boot upper '+side,[(x,.09,.086,.137,.20),(x,.10,.16,.138,.18),(x,.052,.255,.121,.142),(x,-.008,.325,.10,.115),(x,-.008,.445,.108,.106)],'leather','foot.'+side,segments=20,subdiv=1)
    b.plate('Boot toe cap '+side,[(-.133,.005),(-.089,.065),(.088,.065),(.131,.012),(.128,-.045),(-.129,-.045)],(x,.258,.112),.062,'gold','foot.'+side,'metal',bevel=.018)
    b.line('Boot instep band '+side,[(x-.126,.087,.225),(x-.079,.185,.215),(x+.079,.185,.215),(x+.126,.087,.225)],.023,'gold','foot.'+side,'metal')
    b.plate('Tall shaped shin guard '+side,[(-.105,.161),(.064,.176),(.112,.092),(.093,-.156),(-.089,-.170),(-.12,.056)],(x,.116,.433),.06,'gold_dark','shin.'+side,'metal',bevel=.012)
    b.plate('Shin inset black enamel '+side,[(-.069,.117),(.046,.139),(.073,.083),(.058,-.128),(-.055,-.13)],(x,.154,.433),.016,'blue_dark','shin.'+side,'metal',bevel=.009)
    b.plate('Angular knee plate '+side,[(-.106,.02),(-.032,.083),(.09,.055),(.108,-.029),(.01,-.078),(-.093,-.049)],(x,.15,.632),.044,'gold','shin.'+side,'metal',bevel=.016)

def head():
    # The approved image has a tapered jaw, angular eyes, and a sculpted brow.
    profile=[(1.694,.078,.086),(1.719,.145,.114),(1.77,.196,.142),(1.842,.232,.161),(1.948,.239,.181),(2.025,.228,.173),(2.087,.19,.142),(2.115,.085,.073)]
    b.loft('Sculpted tapered face',[(0,0,z,rx,ry) for z,rx,ry in profile],'skin','head',segments=32,subdiv=2)
    for s in [-1,1]:
        x=s*.105
        eye=[(-.070,-.011),(-.039,.021),(.023,.035),(.067,.017),(.060,-.016),(.018,-.032),(-.030,-.029)]
        eye=[(s*a,z) for a,z in eye]
        b.plate('Eye socket dark contour',[(a*1.095,z*1.15) for a,z in eye],(x,.178,1.957),.023,'mouth','head','eye',bevel=.006)
        b.plate('Sculpted almond eye',eye,(x,.194,1.957),.014,'eye_white','head','eye',bevel=.007)
        b.ellipsoid('Amber iris',(x-s*.012,.207,1.958),(.027,.005,.031),'gold_dark','head','eye',segments=20,rings=12)
        b.ellipsoid('Focused pupil',(x-s*.014,.212,1.958),(.014,.004,.025),'pupil','head','eye',segments=16,rings=10)
        b.ellipsoid('Eye catchlight',(x-s*.021,.216,1.972),(.006,.002,.008),'white','head','eye',segments=10,rings=8)
        b.line('Shaped upper eyelid',[(x-s*.067,.212,1.950),(x-s*.038,.218,1.978),(x+s*.022,.216,1.991),(x+s*.063,.207,1.974)],.009,'hair','head','hair')
        brow=[(-.074,.012),(-.052,.041),(.045,.023),(.078,.002),(.065,-.008),(-.013,.012)]
        b.plate('Tapered expressive eyebrow',[(s*a,z) for a,z in brow],(x,.17,2.016),.027,'hair','head','hair',bevel=.006)
        b.ellipsoid('Formed ear',(s*.23,-.008,1.868),(.046,.032,.072),'skin','head',segments=18,rings=12)
        b.line('Ear fold',[(s*.24,.019,1.90),(s*.258,.022,1.87),(s*.244,.021,1.837)],.010,'ear','head')
    b.loft('Sculpted small nose',[(0,.178,1.856,.031,.018),(0,.205,1.879,.042,.028),(0,.203,1.905,.028,.035),(0,.176,1.94,.014,.01)],'skin_light','head',segments=12,subdiv=1)
    b.line('Subtle confident mouth',[(-.057,.151,1.790),(-.005,.165,1.784),(.038,.155,1.803)],.005,'mouth','head')
    b.line('Lower lip plane',[(-.026,.16,1.773),(.004,.166,1.769),(.027,.157,1.782)],.006,'lip_light','head')
    # Fitted scalp, then authored tapered locks: silhouette follows the approved sweep.
    verts=[];faces=[];n=28
    for j in range(9):
        t=(j+.03)/8.03
        for i in range(n):
            a=i*math.tau/n;polar=t*(.97+.95*(1-math.cos(a))/2)
            verts.append((.248*math.sin(polar)*math.sin(a),-.032+.19*math.sin(polar)*math.cos(a),2.014+.139*math.cos(polar)))
    for j in range(8):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    b.mesh_object('Fitted sculpted hair base',verts,faces,'hair','head','hair',subdiv=1)
    locks=[([(-.14,-.04,2.10),(-.16,.03,2.19),(-.08,.14,2.15),(-.02,.207,2.02)],[.080,.09,.070,.003]),
    ([(.03,-.03,2.10),(.06,.02,2.235),(.17,.10,2.17),(.14,.207,2.01)],[.085,.084,.065,.004]),
    ([(.12,-.04,2.095),(.23,.02,2.15),(.26,.11,2.07),(.222,.136,1.932)],[.080,.08,.061,.003]),
    ([(-.18,-.01,2.10),(-.285,.041,2.13),(-.246,.128,2.041),(-.21,.141,1.93)],[.080,.055,.051,.002]),
    ([(-.06,-.10,2.10),(-.04,-.09,2.19),(-.125,-.11,2.252)],[.082,.072,.001]),
    ([(.08,-.11,2.08),(.185,-.13,2.145),(.25,-.18,2.19)],[.086,.075,.002]),
    ([(-.18,-.10,2.07),(-.26,-.13,2.11),(-.32,-.10,2.16)],[.071,.061,.002]),
    ([(.20,-.10,2.035),(.27,-.09,2.04),(.30,-.075,1.99)],[.071,.045,.002])]
    for i,(points,radii) in enumerate(locks):
        b.tube('Defined swept hair lock '+str(i),points,radii,'hair_mid' if i%3 else 'hair','head','hair',segments=6,subdiv=1,flat=.55)
        if i<4:
            middle=points[1:];b.line('Hair sculpt ridge '+str(i),[(x,y+.025,z+.015) for x,y,z in middle[:-1]],.003,'hair_light','head','hair')

def shield(center=(.615,.177,1.15),bone='shield'):
    x,y,z=center;contour=[(-.29,.60),(-.12,.755),(.205,.715),(.37,.50),(.33,-.36),(.055,-.80),(-.30,-.49),(-.37,.32)]
    b.plate('Shield armored dark backing',contour,center,.15,'blue_dark',bone,'metal',bevel=.019)
    b.plate('Shield recessed jade face',[(a*.84,c*.89) for a,c in contour],(x,y+.092,z),.05,'iris',bone,'metal',bevel=.018)
    # Individual border segments expose real thickness and inset joints.
    for i,p in enumerate(contour):
        q=contour[(i+1)%len(contour)]
        strip=[p,q,(q[0]*.84,q[1]*.89),(p[0]*.84,p[1]*.89)]
        b.plate('Separate bronze shield rail '+str(i),strip,(x,y+.089,z),.098,'gold' if i%3 else 'gold_light',bone,'metal',bevel=.012)
        mx=(p[0]+q[0])*.46;mz=(p[1]+q[1])*.47
        pin('Rail recessed fastener '+str(i),(x+mx,y+.147,z+mz),.014,bone)
    # Inset jade facets, a central trident and blue diamond power cell.
    b.panel('Jade upper light plane',[(x-.205,y+.127,z+.40),(x-.08,y+.14,z+.63),(x+.16,y+.14,z+.59),(x+.26,y+.126,z+.40),(x+.05,y+.145,z+.24)],'iris_light',bone,thickness=.005)
    emblem=[(-.03,.46),(.01,.56),(.065,.44),(.042,.08),(.13,-.04),(.06,-.10),(.006,-.02),(-.05,-.10),(-.10,-.055),(-.035,.09)]
    b.plate('Bronze trident central spine',emblem,(x,y+.17,z+.04),.024,'gold_light',bone,'metal',bevel=.008)
    for s in [-1,1]:
        b.plate('Trident side branch',[(s*a,c) for a,c in [(.027,.18),(.16,.32),(.145,.48),(.095,.43),(.10,.30),(.02,.23)]],(x,y+.168,z+.04),.022,'gold',bone,'metal',bevel=.006)
    gemz=z-.32
    b.plate('Core diamond socket',[(-.15,0),(0,.19),(.15,0),(0,-.20)],(x,y+.166,gemz),.064,'gold_dark',bone,'metal',bevel=.010)
    b.plate('Core raised gold setting',[(-.125,0),(0,.157),(.125,0),(0,-.16)],(x,y+.207,gemz),.023,'gold_light',bone,'metal',bevel=.008)
    b.plate('Diamond luminous blue core',[(-.078,0),(0,.112),(.078,0),(0,-.109)],(x,y+.224,gemz),.043,'cyan',bone,'glow',bevel=.006)
    for s in [-1,1]:
        b.plate('Angular corner brace',[(s*a,c) for a,c in [(.19,.70),(.25,.68),(.27,.57),(.21,.54),(.17,.58)]],(x,y+.15,z),.046,'gold_dark',bone,'metal',bevel=.009)
    b.line('Functional shield back handle',[(x-.08,y-.08,z-.07),(x-.08,y-.13,z-.035),(x-.08,y-.13,z+.07),(x-.08,y-.08,z+.10)],.03,'leather',bone)
    b.rounded('Shield forearm strap',(x-.075,y-.077,z+.19),(.23,.06,.073),'leather',bone,bevel=.018)

def rig():
    r=b.make_brawler_rig();bpy.context.view_layer.objects.active=r;bpy.ops.object.mode_set(mode='EDIT')
    for bone in r.data.edit_bones:
        bone.head.z=height(bone.head.z);bone.tail.z=height(bone.tail.z)
    bpy.ops.object.mode_set(mode='OBJECT');return r

def main():
    b.reset();atlas();body();head();shield()
    mesh=b.join_character('Pan approved direction - layered guardian');r=rig();mesh.parent=r
    mod=mesh.modifiers.new('Existing gameplay animation contract','ARMATURE');mod.object=r
    clips=b.animate_brawler(r)
    for mat in b.MATS.values():
        p=mat.node_tree.nodes.get('Principled BSDF');p.inputs['Roughness'].default_value=.43 if 'metal' in mat.name else .73
        if 'metal' in mat.name:p.inputs['Metallic'].default_value=.52
    records=[b.export_model('char_pan',mesh,r,clips)]
    if not b.args.skip_render:
        b.render_view('polished_pan',(3.3,8,3.3),(0,0,1.13),2.62,1000,background=(.19,.21,.22,1))
        b.render_view('polished_face',(.8,7,2.7),(0,.02,1.94),.79,850)
    b.reset();shield((.08,.126,-.011),None);mesh=b.join_character('Polished jade shield - grip origin');records.append(b.export_model('shield_pan',mesh))
    (b.EXPORT/'pan-polish-manifest.json').write_text(json.dumps({'approved_reference':'art/concepts/polish-v0.11/02-heroes-artifacts.png','assets':records,'note':'First modeled interpretation; same 20-bone/10-animation contract, gradient atlas and layered geometry.'},ensure_ascii=False,indent=2)+'\n')
    print('POLISHED_PAN_COMPLETE',flush=True)
if __name__=='__main__':main()
