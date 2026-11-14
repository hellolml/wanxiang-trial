#!/usr/bin/env python3
"""Distinct archer and engineer meshes, portrait textures, equipment and poses."""
import sys,math,json,os
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).parent))
import build_pan_portrait as h
b=h.b;p=h.p;surface=h.surface
for attr,folder in [('SOURCE','art/source/heroes-v015'),('EXPORT','art/export/heroes-v015'),('MODELS','game/assets/models/heroes-v015'),('QA','work/heroes-v015')]:
    setattr(b,attr,b.ROOT/folder);getattr(b,attr).mkdir(parents=True,exist_ok=True)
BASE=dict(b.COLORS)

def gem(name,x,y,z,r,bone='torso',color='iris'):
    outline=[(-r,0),(0,r*1.3),(r,0),(0,-r*1.3)]
    b.plate(name+' cast socket',outline,(x,y,z),r*.4,'gold_dark',bone,'metal',bevel=r*.12)
    b.plate(name+' inset stone',[(xx*.70,zz*.70) for xx,zz in outline],(x,y+r*.28,z),r*.24,color,bone,'metal',bevel=r*.06)

def strap(name,points,width,bone='torso',color='leather'):
    b.tube(name,points,[width]*len(points),color,bone,segments=8,subdiv=1,flat=.23)

def cloth_seam(name,corners,uvs,bone,fold=.010):
    points=[]
    for (u0,t0),(u1,t1) in zip(uvs,uvs[1:]):
        for j in range(12):
            v=j/11;u=u0+(u1-u0)*v;t=t0+(t1-t0)*v
            left=Vector(corners[0]).lerp(Vector(corners[3]),t);right=Vector(corners[1]).lerp(Vector(corners[2]),t);pt=left.lerp(right,u)
            pt.y+=fold*math.sin(t*5+u*11)*math.sin(math.pi*u)*math.sin(math.pi*t)+.02*math.sin(math.pi*u)+.003
            if not points or (pt-Vector(points[-1])).length>1e-6:points.append(tuple(pt))
    b.line(name,points,.0018,'stitch',bone)

def base_clothes(hero):
    h.previous.tailored_body()
    p.remove(['Articulated shoulder bronze','Navy shoulder inset','Shoulder engraved','Tapered layered forearm guard','Bronze guard face','Guard cut jade','New sculpted shin plate','Shin inset enamel','Small faceted knee guard','Linen collar embroidery','Tailored shirt front seam','Small lapel clasp','Lapel bronze piping','Sewn sleeve','Bare forearm between cuff','Boot toe leather seam'])
    for side_sign,side in [(-1,'R'),(1,'L')]:
        b.tube('Shaped tailored sleeve',[(side_sign*.29,-.019,1.511),(side_sign*.336,-.015,1.489),(side_sign*.387,-.006,1.434),(side_sign*.438,.006,1.358),(side_sign*.467,.016,1.32)],[.093,.112,.114,.102,.092],'blue','upper_arm.'+side,segments=28,subdiv=1)
        b.tube('Fitted undersleeve',[(side_sign*.476,.015,1.306),(side_sign*.524,.032,1.219),(side_sign*.535,.041,1.139)],[.083,.089,.077],'ivory' if hero=='xian' else 'blue','forearm.'+side,segments=24,subdiv=1)
        b.line('Sleeve diagonal seam',[(side_sign*.328,.086,1.486),(side_sign*.378,.110,1.43),(side_sign*.43,.098,1.369)],.002,'blue_light','upper_arm.'+side)
    for obj in b.PARTS:
        if 'New tapered folded trousers' not in obj.name:continue
        inv=obj.matrix_world.inverted()
        for vertex in obj.data.vertices:
            v=obj.matrix_world@vertex.co;s=1 if v.x>0 else -1;factor=1+(.22 if hero=='deng' else .06)*math.exp(-((v.z-.77)/.17)**2)
            v.x=s*.184+(v.x-s*.184)*factor;v.y*=factor;vertex.co=inv@v
    if hero=='xian':
        p.remove(['Wind lifted scarf tail','Scarf hand sewn hem','Front coat skirt','Back coat vent','Turned coat skirt hem'])
        for s,side in [(-1,'R'),(1,'L')]:
            h.previous.drape('Archer tailored short jacket hem',[(s*.17,.145,1.137),(s*.27,.060,1.135),(s*.31,.074,.948),(s*.185,.18,.912)],'blue','hips',.010)
            # The hem is formed by the garment surface; avoid an offset wire seam.
            b.plate('Supple leather archery bracer',[(-.074,.103),(.066,.095),(.077,-.066),(.033,-.11),(-.06,-.079)],(s*.525,.138,1.219),.030,'leather','forearm.'+side,bevel=.015)
            for zz in [1.16,1.26]:strap('Bracer binding',[(s*.45,.11,zz),(s*.522,.163,zz),(s*.595,.11,zz)],.015,'forearm.'+side,'gold_dark')
            for z in [.31,.42]:strap('Archer boot straps',[(s*.184-.10,.03,z),(s*.184,.128,z-.008),(s*.184+.10,.03,z)],.014,'foot.'+side,'leather_light')
            gem('Boot clasp',s*.27,.072,.325,.016,'foot.'+side,'gold')
        h.previous.drape('Cross chest leather harness',[(-.20,.18,1.559),(-.147,.186,1.575),(.188,.20,1.196),(.12,.209,1.186)],'leather_light','torso',.002)
        b.line('Harness hand sewn border',[(-.162,.206,1.54),(-.065,.218,1.43),(.062,.230,1.30),(.154,.222,1.21)],.002,'stitch','torso')
        gem('Archer harness clasp',-.014,.238,1.379,.032)
        # Long draped cloth establishes the archer's directional silhouette.
        h.previous.drape('Wide windswept travel cape',[(-.15,-.116,1.642),(.22,-.14,1.61),(.68,-.49,.997),(.25,-.51,.872)],'amber','cape',.025)
        cloth_seam('Cape fitted hem',[(-.15,-.116,1.642),(.22,-.14,1.61),(.68,-.49,.997),(.25,-.51,.872)],[(.97,.03),(.97,.97),(.03,.97)],'cape',.025)
    else:
        p.remove(['Front coat skirt','Back coat vent','Turned coat skirt hem','Ivory split hem','Shirt hem seam','Neck scarf wrap','Diagonal scarf front','Scarf turned diagonal fold','Wind lifted scarf tail','Scarf hand sewn hem','Geometric belt buckle','Buckle inset jade','Shaped lapel'])
        b.loft('Standing engineer jacket collar',[(0,-.025,1.535,.148,.117),(0,-.025,1.605,.128,.100),(0,-.022,1.658,.112,.088)],'blue_dark','torso',segments=32,subdiv=1)
        for s,side in [(-1,'R'),(1,'L')]:
            h.previous.drape('Split tailored leather apron',[(s*.015,.205,1.43),(s*.184,.182,1.43),(s*.269,.213,.826),(s*.062,.245,.807)],'leather_light','torso',.010)
            cloth_seam('Apron fitted stitching',[(s*.015,.205,1.43),(s*.184,.182,1.43),(s*.269,.213,.826),(s*.062,.245,.807)],[(.97,.04),(.97,.97),(.03,.97)],'torso')
            strap('Apron shoulder suspender',[(s*.164,.211,1.425),(s*.222,.164,1.555),(s*.222,-.07,1.574),(s*.18,-.193,1.34)],.027)
            b.plate('Apron buckle frame',[(-.030,.033),(.03,.033),(.03,-.033),(-.03,-.033)],(s*.166,.236,1.415),.017,'gold','torso','metal',bevel=.005)
            b.plate('Apron buckle dark inset',[(-.014,.016),(.014,.016),(.014,-.016),(-.014,-.016)],(s*.166,.248,1.415),.006,'leather','torso',bevel=.003)
            # Toe leather volume is kept unbroken to avoid ornament clipping.
        b.rounded('Stitched apron chest pocket',(0,.249,1.267),(.255,.038,.137),'leather','torso',bevel=.014)
        b.line('Pocket top stitch',[(-.098,.272,1.316),(.098,.272,1.316)],.0018,'stitch','torso')
        strap('Utility apron waist belt',[(-.24,.213,1.115),(-.12,.27,1.115),(.12,.27,1.115),(.24,.213,1.115)],.037,'hips')
        for x in [-.095,.02,.125]:
            b.line('Apron tool shank',[(x,.285,1.11),(x,.29,.946)],.009,'gold_dark','hips','metal')
            b.rounded('Colored tool handle',(x,.288,.963),(.031,.031,.072),'blue_dark' if x<0 else 'gold','hips',bevel=.01)

def hair_cap():
    verts=[];faces=[];n=48
    for j in range(16):
        t=(j+.015)/15.015
        for i in range(n):
            a=i*math.tau/n;angle=t*(1.29+.75*(1-math.cos(a))*.5)
            verts.append((.263*math.sin(angle)*math.sin(a),-.025+.235*math.sin(angle)*math.cos(a),2.025+.214*math.cos(angle)))
    for j in range(15):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    b.mesh_object('Fitted character hair cap',verts,faces,'hair','head','hair',subdiv=1)

def xian_hair():
    hair_cap()
    locks=[
      ([(-.08,-.11,2.18),(-.03,.027,2.261),(.086,.154,2.181),(.136,.212,2.063)],[.077,.093,.063,.0005]),
      ([(-.12,-.11,2.14),(-.193,.01,2.253),(-.209,.14,2.15),(-.168,.21,2.025)],[.083,.081,.065,.0005]),
      ([(.015,-.13,2.17),(.112,-.013,2.261),(.242,.074,2.221),(.299,.142,2.157)],[.069,.080,.062,.0005]),
      ([(-.16,-.11,2.105),(-.291,-.035,2.19),(-.351,.069,2.161)],[.080,.073,.0005]),
      ([(-.17,-.16,2.068),(-.30,-.119,2.12),(-.36,-.033,2.092)],[.074,.065,.0005]),
      ([(.13,-.10,2.119),(.278,-.043,2.17),(.35,.061,2.121)],[.080,.066,.0005]),
      ([(-.065,-.16,2.155),(-.03,-.14,2.275),(.09,-.10,2.337)],[.073,.082,.0005]),
      ([(-.125,-.16,2.122),(-.197,-.137,2.253),(-.245,-.072,2.287)],[.076,.063,.0005]),
      ([(.13,-.17,2.106),(.216,-.16,2.203),(.303,-.094,2.228)],[.072,.062,.0005])]
    for i,(pts,widths) in enumerate(locks):h.hair_lock('Archer windswept hair %02d'%i,pts,widths,.023,'hair_mid' if i%3 else 'hair')
    for points,widths in [
        ([(-.105,.012,2.227),(-.086,.169,2.172),(-.061,.218,2.056)],[.065,.075,.0004]),
        ([(.033,.016,2.242),(.176,.136,2.176),(.209,.206,2.063)],[.060,.072,.0004]),
        ([(-.173,.015,2.184),(-.25,.132,2.116),(-.231,.184,2.016)],[.053,.058,.0004])]:h.hair_lock('Layered archer fringe',points,widths,.020,'hair_mid')
    for s in [-1,1]:
        for i in range(4):
            h.hair_lock('Archer temple layers',[(s*.20,-.06,2.085-i*.043),(s*.275,.01,2.071-i*.043),(s*.286,.072,2.019-i*.043)],[.052,.045,.0004],.018,'hair_mid')
        h.hair_lock('Archer sideburn',[(s*.22,.081,2.039),(s*.247,.105,1.955),(s*.231,.108,1.891)],[.038,.03,.0005],.015,'hair')

def quiver_and_bow():
    b.loft('Sewn leather arrow quiver',[(.178,-.29,1.055,.081,.075),(.178,-.29,1.13,.097,.089),(.178,-.29,1.51,.104,.099),(.178,-.29,1.55,.113,.108)],'leather_light','torso',segments=24,subdiv=1)
    for z in [1.12,1.48,1.55]:b.ring('Quiver bronze bands',(.178,-.29,z),.103,.011,'gold_dark','torso',scale=(1,.91,1))
    for i in range(6):
        x=.11+(i%3)*.060;y=-.25-(i//3)*.057;z=1.765+(i%3)*.03
        b.line('Arrow ash shaft',[(x,y,1.16),(x,y,z+.045)],.006,'gold_dark','torso')
        for s in [-1,1]:
            feather=[(x,y,z-.073),(x+s*.034,y,z-.042),(x+s*.036,y,z+.026),(x,y,z+.059)]
            b.panel('Arrow feather vane',feather,'blue_light','torso',thickness=.003)
            b.line('Feather central rib',[(x,y+.004,z-.061),(x,y+.004,z+.05)],.0016,'gold','torso')
    # The bow grip passes through the left hand; all parts share hand.L weights.
    x=.535;y=.14;z=1.043;bone='hand.L'
    points=[(x-.12,y,z-.72),(x+.035,y,z-.65),(x+.12,y,z-.46),(x+.04,y,z-.23),(x,y,z),(x+.04,y,z+.23),(x+.12,y,z+.46),(x+.035,y,z+.65),(x-.12,y,z+.72)]
    b.tube('Laminated recurve bow wood',points,[.012,.033,.037,.038,.034,.038,.037,.033,.012],'leather_light',bone,segments=12,subdiv=1,flat=.67)
    b.line('Bow bronze outer laminate',[(a+.018,c+.026,d) for a,c,d in points],.010,'gold',bone,'metal')
    b.line('Bow jade inner inlay',[(a-.01,c+.027,d) for a,c,d in points[1:4]],.004,'iris',bone,'metal')
    b.line('Bow jade inner inlay',[(a-.01,c+.027,d) for a,c,d in points[5:8]],.004,'iris',bone,'metal')
    b.line('Taut luminous bow string',[points[0],(x-.105,y,z),points[-1]],.0028,'cyan',bone,'glow')
    for dz in [-.64,.64]:
        gem('Bow limb jewel',x+.039,y+.038,z+dz,.031,bone)
    for dz in [-.46,.46]:
        b.ring('Bow bronze mechanism axle',(x+.115,y+.034,z+dz),.029,.008,'gold',bone,rotation=(math.pi/2,0,0))
    b.loft('Wrapped bow hand grip',[(x,y,z-.079,.039,.034),(x,y,z+.079,.039,.034)],'leather',bone,segments=16,subdiv=1)
    for dz in [-.05,-.022,.008,.038]:b.ring('Grip leather wrap seam',(x,y,z+dz),.038,.004,'leather_light',bone,scale=(1,.87,1))

def deng_hair_and_hat():
    hair_cap()
    for s in [-1,1]:
        for i in range(6):
            y=.035-i*.042;x=s*(.229+.023*math.sin(i*.9));z=1.985+.035*math.sin(i)
            h.hair_lock('Engineer layered bob',[(x,y,2.083),(x+s*.039,y+.004,z),(x+s*.019,y+.027,1.825+.03*(i%3))],[.056,.059,.0006],.022,'hair_mid' if i%3==0 else 'hair')
        h.hair_lock('Engineer framing fringe',[(s*.145,.111,2.119),(s*.197,.193,2.042),(s*.186,.212,1.95)],[.069,.060,.0006],.019,'hair')
    for i in range(5):
        x=-.16+i*.08
        h.hair_lock('Bob back tapered fringe',[(x,-.182,2.019),(x*1.15,-.24,1.895),(x*1.14,-.227,1.817)],[.049,.057,.0006],.02,'hair')
    # Leather cap with an inset metal brow, rather than a flat slab brim.
    b.loft('Sculpted leather engineer cap',[(0,-.03,2.092,.264,.219),(0,-.03,2.134,.270,.224),(0,-.035,2.22,.232,.199),(0,-.039,2.285,.153,.14),(0,-.04,2.306,.057,.06)],'leather_light','head',segments=40,subdiv=2)
    b.loft('Cap bronze lower rim',[(0,-.03,2.089,.273,.224),(0,-.03,2.108,.276,.226),(0,-.03,2.124,.267,.219)],'gold_dark','head',segments=40,subdiv=1,kind='metal')
    for s in [-1,1]:
        b.line('Cap radial metal seam',[(s*.231,-.035,2.15),(s*.194,-.035,2.245),(s*.073,-.039,2.302)],.009,'gold','head','metal')
    b.line('Cap central stitched seam',[(0,.187,2.13),(0,.147,2.228),(0,.015,2.314),(0,-.16,2.267)],.003,'stitch','head')
    for x in [-.114,.114]:
        for radius,thickness,color,y in [(.080,.012,'gold_dark',.190),(.068,.012,'gold',.204),(.058,.005,'gold_light',.218)]:b.ring('Goggle nested bronze housing',(x,y,2.178),radius,thickness,color,'head','metal',rotation=(math.pi/2,0,0))
        b.ellipsoid('Polished turquoise goggle lens',(x,.212,2.178),(.053,.019,.055),'cyan','head','glow',segments=32,rings=20)
        b.ellipsoid('Goggle soft reflected glint',(x-.017,.232,2.201),(.009,.002,.015),'white','head',segments=16,rings=12)
    strap('Goggle bridge',[(-.043,.209,2.178),(.043,.209,2.178)],.013,'head')
    for s in [-1,1]:strap('Goggle side leather belt',[(s*.188,.168,2.174),(s*.254,.045,2.182),(s*.223,-.13,2.18)],.021,'head')

def engineer_tools():
    b.rounded('Leather reactor backpack body',(0,-.275,1.276),(.35,.20,.48),'leather','torso',bevel=.046)
    for s in [-1,1]:
        x=s*.224;y=-.294
        b.loft('Backpack luminous reactor tube',[(x,y,1.035,.078,.081),(x,y,1.59,.078,.081)],'cyan','torso',segments=28,subdiv=1,kind='glow')
        for z in [1.047,1.20,1.56]:b.ring('Reactor brass hoop',(x,y,z),.084,.013,'gold_dark','torso')
        for z in [1.00,1.60]:
            b.loft('Reactor octagonal cap',[(x,y,z,.09,.091),(x,y,z+.04,.089,.088),(x,y,z+.078,.039,.039)],'gold','torso',segments=12,subdiv=1,kind='metal')
        for dx in [-.06,.06]:b.line('Reactor side protective rail',[(x+dx,y-.068,1.064),(x+dx,y-.068,1.56)],.01,'gold','torso','metal')
        for zz in [1.10,1.49]:gem('Reactor fitting bolt',x,y-.091,zz,.015,'torso','gold')
    b.line('Flexible braided reactor hose',[(-.23,-.28,1.04),(-.34,-.23,.99),(-.38,-.05,1.13),(-.46,.05,1.20)],.022,'leather','torso')
    for obj in list(b.PARTS):
        if obj.vertex_groups.get('hand.L') is not None:b.PARTS.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)
    x=.535;y=.061;z=1.045;bone='hand.L'
    b.loft('Gauntlet articulated wrist collar',[(x,y,1.119,.115,.104),(x,y,1.18,.111,.101)],'gold_dark','forearm.L',segments=20,subdiv=1,kind='metal')
    b.rounded('Engineering glove leather palm',(x,y,z),(.235,.205,.204),'leather',bone,bevel=.039)
    b.plate('Sculpted gauntlet back armor',[(-.121,.079),(.102,.087),(.131,.015),(.091,-.08),(-.09,-.091),(-.131,-.011)],(x,.177,z+.008),.047,'gold_dark',bone,'metal',bevel=.016)
    b.plate('Gauntlet inset bronze face',[(-.081,.050),(.068,.06),(.085,.011),(.048,-.05),(-.072,-.05)],(x,.207,z+.018),.018,'gold',bone,'metal',bevel=.009)
    gem('Gauntlet cut jade core',x,.225,z+.036,.036,bone,'iris')
    for i in range(4):
        xx=x+(i-1.5)*.055
        b.tube('Gauntlet segmented finger',[(xx,.113,1.034),(xx,.218,1.027),(xx,.232,.976),(xx,.177,.957)],[.033,.033,.031,.023],'gold_dark',bone,'metal',segments=10,subdiv=1)
        b.rounded('Finger articulated top plate',(xx,.246,1.013),(.043,.014,.042),'gold',bone,'metal',bevel=.007)
    b.tube('Gauntlet opposed thumb',[(x-.11,.078,1.087),(x-.155,.155,1.042),(x-.103,.208,1.006)],[.042,.044,.031],'gold',bone,'metal',segments=12,subdiv=1)
    # Wrench shaft passes through the right glove at the actual hand position.
    x=-.535;y=.143;bone='hand.R'
    b.rounded('Wrench bronze shaft',(x,y,1.148),(.055,.048,.432),'gold_dark',bone,'metal',bevel=.012)
    b.rounded('Wrench wrapped grip',(x,y,1.023),(.071,.064,.183),'leather',bone,bevel=.013)
    for z in [.965,1.005,1.045,1.085]:b.ring('Wrench grip binding',(x,y,z),.034,.003,'leather_light',bone,scale=(1,.86,1))
    contour=[(-.075,-.079),(-.13,.015),(-.104,.16),(-.056,.183),(-.048,.077),(.022,.039),(.079,.095),(.041,.188),(.091,.177),(.153,.067),(.113,-.037),(.051,-.081)]
    b.plate('Forged open wrench jaw',contour,(x,y,1.436),.058,'gold',bone,'metal',bevel=.009)
    gem('Wrench jaw joint',x+.023,y+.037,1.402,.026,bone,'gold_dark')

def reshape(mesh,rig,hero):
    def f(v):
        v.x*=.97 if hero=='xian' else 1.0
        if v.z<1.10 and abs(v.x)>.02:v.x+=math.copysign(.055*(1-min(1,v.z/1.18)),v.x)
        if hero=='deng':
            v.z-=.032*max(0,min(1,(v.z-1.62)/.10))
            v*=.96
        return v
    for v in mesh.data.vertices:v.co=f(v.co)
    bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT')
    for bone in rig.data.edit_bones:bone.head=f(bone.head.copy());bone.tail=f(bone.tail.copy())
    bpy.ops.object.mode_set(mode='OBJECT')

def motions(rig,hero):
    clips=b.animate_brawler(rig)
    for name in ['idle','attack']:
        action=next(a for a in bpy.data.actions if a.name==name);rig.animation_data.action=action
        duration=60 if name=='idle' else 18
        for frame in [1,1+duration//4,1+duration//2,1+duration*3//4,duration+1]:
            t=(frame-1)/duration;wave=math.sin(t*math.tau)
            for bone in rig.pose.bones:bone.rotation_mode='XYZ';bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
            def rot(k,x=0,y=0,z=0):rig.pose.bones[k].rotation_euler=tuple(math.radians(a) for a in (x,y,z))
            if name=='idle':
                rot('torso',x=-1+wave*.7,z=-3 if hero=='xian' else 2);rot('head',z=4 if hero=='xian' else -3)
                rot('upper_arm.L',x=8,z=7);rot('upper_arm.R',x=8 if hero=='xian' else 18,z=-4);rot('forearm.R',x=12)
                rot('cape',x=wave*2.0);rot('thigh.L',x=-4);rot('shin.L',x=7);rot('foot.L',x=-3,z=-5);rot('thigh.R',x=3);rot('foot.R',x=-3,z=4)
            elif hero=='xian':
                a=math.sin(math.pi*t);rot('torso',z=-12*a);rot('head',z=10*a)
                rot('upper_arm.L',x=70*a,z=10*a);rot('forearm.L',x=-10*a)
                rot('upper_arm.R',x=32*a,z=-46*a);rot('forearm.R',x=46*a);rot('hand.R',x=-18*a)
            else:
                a=math.sin(math.pi*t);rot('torso',z=-16*a);rot('head',z=9*a);rot('upper_arm.R',x=73*a,z=-15*a);rot('forearm.R',x=-20*a);rot('upper_arm.L',x=13*a)
            for bone in rig.pose.bones:
                if bone.name.startswith('socket_'):continue
                bone.keyframe_insert(data_path='rotation_euler',frame=frame,group=bone.name)
                if bone.name in ('hips','shield','hand.L'):bone.keyframe_insert(data_path='location',frame=frame,group=bone.name)
        # Sample actual skinned geometry to keep boots above the floor in the new poses.
        model=next(c for c in rig.children if c.type=='MESH')
        for frame in range(1,duration+2):
            bpy.context.scene.frame_set(frame);bpy.context.view_layer.update();posed=model.evaluated_get(bpy.context.evaluated_depsgraph_get());low=min(v.co.z for v in posed.data.vertices)
            rig.pose.bones['hips'].location.y+=.003-low;rig.pose.bones['hips'].keyframe_insert(data_path='location',frame=frame,group='hips')
    rig.animation_data.action=None
    for bone in rig.pose.bones:bone.rotation_euler=(0,0,0);bone.location=(0,0,0)
    return clips

def main():
    records=[]
    heroes=[os.environ['PORTRAIT_HERO']] if 'PORTRAIT_HERO' in os.environ else ['xian','deng']
    for hero in heroes:
        b.reset();b.MATS={};surface.MATERIALS.clear();b.COLORS.update(BASE)
        b.COLORS.update({'hair':'282A32','hair_mid':'41414A','hair_light':'6D6A6C','leather_light':'665040','blue':'35495F','amber':'AD5C49'} if hero=='xian' else {'hair':'292932','hair_mid':'41404A','hair_light':'69616B','leather_light':'65503F','blue':'425F7D','gold':'B49963','cyan':'6CD8D5'})
        p.atlas();base_clothes(hero);h.face(b.SOURCE/(hero+'-face-albedo.png'),hero=='deng')
        if hero=='xian':xian_hair();quiver_and_bow()
        else:deng_hair_and_hat();engineer_tools()
        for mat in surface.MATERIALS.values():
            bsdf=mat.node_tree.nodes.get('Principled BSDF')
            if mat.name.endswith('hair'):bsdf.inputs['Roughness'].default_value=.78;bsdf.inputs['Specular IOR Level'].default_value=.25
        if os.environ.get('COMPANION_QUICK')!='1':
            head=next(o for o in b.PARTS if o.name=='Continuous portrait face surface');b.PARTS.remove(head);body=b.join_character(hero+' outfit and equipment')
            surface.bake(body,b.SOURCE,hero+'_body',2048,.10);surface.bake(head,b.SOURCE,hero+'_face',1024,.04);b.PARTS=[body,head]
        mesh=b.join_character(hero+' portrait hero');rig=p.rig();reshape(mesh,rig,hero);mesh.parent=rig;mod=mesh.modifiers.new('Playable hero rig','ARMATURE');mod.object=rig;clips=motions(rig,hero)
        records.append(b.export_model('char_'+hero,mesh,rig,clips))
        records[-1]['texture_strategy']='Dedicated 1024 face and 2048 body albedo/normal atlases; four embedded images.'
        records[-1]['face_texture_provenance']='art/source/heroes-v015/face-texture-provenance.md'
        if not b.args.skip_render:
            rig.animation_data.action=next(a for a in bpy.data.actions if a.name=='idle');bpy.context.scene.frame_set(1)
            b.render_view(hero+'_portrait',(3.0,8,3.0),(0,0,1.17),2.74,1000,background=(.35,.33,.30,1))
            b.render_view(hero+'_face',(.5,7,2.4),(0,0,2.02 if hero=='xian' else 1.96),.84,1000,background=(.35,.33,.30,1))
        (b.EXPORT/(hero+'-manifest.json')).write_text(json.dumps(records[-1],ensure_ascii=False,indent=2)+'\n')
    print('COMPANION_PORTRAITS_READY',flush=True)
if __name__=='__main__':main()
