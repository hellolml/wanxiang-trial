#!/usr/bin/env python3
"""Focused Pan art sample: sculpted facial topology, layered hair and tailored cloth."""
import sys,math,json,importlib.util,os
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).parent))
import build_polished_pan as p
import masterwork_surface as surface
b=p.b
for attr,folder in [('SOURCE','art/source/masterwork'),('EXPORT','art/export/masterwork'),('MODELS','game/assets/models/masterwork'),('QA','work/masterwork-v014')]:
    setattr(b,attr,b.ROOT/folder);getattr(b,attr).mkdir(parents=True,exist_ok=True)
b.COLORS.update({'skin':'E9B496','skin_light':'F5CBB0','skin_shadow':'BF8972','ear':'D49583','mouth':'75494B','hair':'263F49','hair_mid':'3D5964','hair_light':'7C969C','blue':'344761','blue_light':'64738A','blue_dark':'212E43','gold':'AE8D5D','gold_light':'E1C49A','gold_dark':'685640','ivory':'E9DDC9','shirt_shadow':'B9AD98','iris':'409B90','iris_light':'8AD3BA','amber':'BB6656','pants':'313C4D','pants_light':'566073'})
_original_finish=b.finish

def finish(obj,name,color,bone=None,kind='cloth',smooth=True,subdiv=0,weights=None):
    result=_original_finish(obj,name,color,bone,kind,smooth,subdiv,weights)
    return surface.augment(result,color,kind,b)
b.finish=finish

def catmull(points,t):
    index=min(len(points)-2,int(t*(len(points)-1)));f=t*(len(points)-1)-index
    p0=Vector(points[max(0,index-1)]);p1=Vector(points[index]);p2=Vector(points[index+1]);p3=Vector(points[min(len(points)-1,index+2)])
    return .5*((2*p1)+(-p0+p2)*f+(2*p0-5*p1+4*p2-p3)*f*f+(-p0+3*p1-3*p2+p3)*f*f*f)

def lock(name,points,widths,depth=.043,color='hair_mid'):
    verts=[];faces=[];segments=24
    cross=[(-1,0),(-.68,.72),(-.13,1),(.48,.70),(1,0),(.52,-.31),(0,-.44),(-.6,-.3)]
    for i in range(segments+1):
        t=i/segments;pt=catmull(points,t);tangent=(catmull(points,min(1,t+.003))-catmull(points,max(0,t-.003))).normalized()
        outward=Vector((pt.x,pt.y+.025,(pt.z-1.92)*.5)).normalized()
        wide=tangent.cross(outward).normalized();normal=wide.cross(tangent).normalized()
        k=min(len(widths)-2,int(t*(len(widths)-1)));f=t*(len(widths)-1)-k;width=widths[k]*(1-f)+widths[k+1]*f
        taper=max(.012,min(1,(1-t)*7))
        for u,v in cross:verts.append(pt+wide*u*width+normal*v*depth*taper)
    for i in range(segments):
        for j in range(8):faces.append((i*8+j,i*8+(j+1)%8,(i+1)*8+(j+1)%8,(i+1)*8+j))
    faces.extend([tuple(reversed(range(8))),tuple(segments*8+j for j in range(8))])
    obj=b.mesh_object(name,verts,faces,color,'head','hair',subdiv=1)
    return obj

def sculpt_head():
    profile=[(1.66,.043,.075),(1.685,.090,.108),(1.73,.155,.14),(1.81,.219,.172),(1.89,.243,.188),(1.98,.246,.193),(2.075,.227,.176),(2.145,.179,.145),(2.18,.06,.063)]
    verts=[];faces=[];rings=46;n=64
    for j in range(rings):
        z=1.66+(2.18-1.66)*j/(rings-1)
        idx=next((k for k in range(len(profile)-1) if profile[k][0]<=z<=profile[k+1][0]),len(profile)-2)
        a,c=profile[idx],profile[idx+1];t=(z-a[0])/(c[0]-a[0]);sample=catmull([(v[1],v[2],0) for v in profile],(idx+t)/(len(profile)-1));rx=sample.x;ry=sample.y
        for i in range(n):
            angle=i*math.tau/n;x=rx*math.sin(angle);y=ry*math.cos(angle)
            if y>0:
                front=max(0,math.cos(angle))**2
                cheek=.024*math.exp(-((abs(x)-.17)/.09)**2-((z-1.835)/.07)**2)
                socket=-.024*math.exp(-((abs(x)-.11)/.072)**2-((z-1.955)/.045)**2)
                brow=.014*math.exp(-((abs(x)-.1)/.09)**2-((z-2.012)/.023)**2)
                bridge=.026*math.exp(-(x/.021)**2-((z-1.942)/.055)**2)
                nose=.060*math.exp(-(x/.032)**2-((z-1.883)/.022)**2)
                mouth=.009*math.exp(-(x/.07)**2-((z-1.777)/.043)**2)
                y+=(cheek+socket+brow+bridge+nose+mouth)*front
            verts.append((x,y,z))
    for j in range(rings-1):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    faces.extend([tuple(reversed(range(n))),tuple((rings-1)*n+i for i in range(n))])
    b.mesh_object('Continuous cheek brow nose and tapered jaw',verts,faces,'skin','head',subdiv=1)
    for s in [-1,1]:
        b.ellipsoid('Sculpted ear helix',(s*.243,-.008,1.852),(.044,.029,.063),'skin','head',segments=24,rings=16)
        b.ellipsoid('Ear inset concha',(s*.252,.020,1.851),(.022,.008,.037),'ear','head',segments=20,rings=12)
        b.line('Ear cartilage curl',[(s*.25,.027,1.881),(s*.265,.027,1.86),(s*.252,.027,1.831)],.0045,'skin_light','head')
        # Curved almond surface and lids sit inside the sculpted orbital depression.
        eye=[];cx=s*.106;cz=1.956
        for i in range(40):
            a=i*math.tau/40;u=math.cos(a);v=math.sin(a)
            x=cx+s*.080*u;z=cz+.027*v+.012*u
            y=.177+.025*(1-abs(x)/.25)
            eye.append((x,y,z))
        vertices=[(cx,.212,cz)]+eye;faces=[(0,i+1,(i+1)%40+1) for i in range(40)]
        b.mesh_object('Inset almond sclera',vertices,faces,'eye_white','head','eye',subdiv=1)
        upper=[(cx+s*.080*u,.197+.009*(1-abs(u)),cz+.027*math.sqrt(max(0,1-u*u))+.012*u+.001) for u in [-1,-.7,-.25,.25,.70,1]]
        lower=[(cx+s*.080*u,.196+.010*(1-abs(u)),cz-.027*math.sqrt(max(0,1-u*u))+.012*u) for u in [-1,-.65,0,.65,1]]
        b.line('Skin upper eyelid fold',[(x,y-.003,z+.012) for x,y,z in upper],.008,'skin_shadow','head')
        b.line('Tapered dark upper lash',upper,.0057,'hair','head','hair')
        b.line('Soft lower lid',lower,.0036,'skin_shadow','head')
        # Deep limbal rim, warm iris and pupils are concentric curved surfaces.
        ix=cx-s*.010
        def eye_disc(name,rx,rz,y,color,center_z):
            vv=[(ix,y,center_z)];ff=[]
            for k in range(48):
                a=k*math.tau/48;x=ix+rx*math.cos(a);zz=center_z+rz*math.sin(a)
                u=(x-cx)/(.080*s);arc=math.sqrt(max(0,1-u*u))
                zz=max(cz-.027*arc+.012*u+.002,min(cz+.027*arc+.012*u-.003,zz))
                vv.append((x,y-.006*((x-cx)/.08)**2,zz))
            ff=[(0,k+1,(k+1)%48+1) for k in range(48)]
            b.mesh_object(name,vv,ff,color,'head','eye',smooth=True)
        eye_disc('Integrated limbal iris',.031,.035,.216,'pupil',cz+.004)
        eye_disc('Dark warm iris',.026,.031,.218,'gold_dark',cz+.004)
        eye_disc('Deep focused pupil',.019,.028,.220,'pupil',cz+.007)
        b.ellipsoid('Portrait catchlight',(ix-s*.008,.222,cz+.013),(.006,.001,.005),'white','head','eye',segments=16,rings=8)
        b.ellipsoid('Small warm eye reflection',(ix+s*.010,.222,cz-.012),(.002,.001,.002),'stitch','head','eye',segments=12,rings=8)
        brow=[(-.084,-.020),(-.063,.005),(.006,.030),(.062,.021),(.085,.006),(.038,.010),(-.039,-.009)]
        b.plate('Sculpted confident brow',[(s*x,z) for x,z in brow],(cx,.170,2.035),.011,'hair','head','hair',bevel=.004)
        b.line('Nostril subtle wing',[(s*.018,.215,1.874),(s*.027,.209,1.876)],.0015,'skin_shadow','head')
    b.line('Asymmetric small smile',[(-.053,.164,1.783),(-.019,.174,1.778),(.012,.174,1.781),(.047,.164,1.795)],.003,'mouth','head')
    b.line('Lower lip reflected light',[(-.026,.171,1.767),(.001,.177,1.766),(.026,.169,1.777)],.003,'lip_light','head')
    # A fitted cap carries the hair silhouette. Locks are flattened sculpted blades.
    verts=[];faces=[];n=56
    for j in range(16):
        t=(j+.015)/15.015
        for i in range(n):
            a=i*math.tau/n;polar=t*(1.34+.56*(1-math.cos(a))*.5)
            verts.append((.255*math.sin(polar)*math.sin(a),-.035+.218*math.sin(polar)*math.cos(a),2.024+.224*math.cos(polar)))
    for j in range(15):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    b.mesh_object('Fitted continuous hair volume',verts,faces,'hair','head','hair',subdiv=1)
    hair=[
        ([(.11,-.10,2.20),(.045,.105,2.245),(-.082,.189,2.164),(-.124,.214,2.035)],[.079,.10,.078,.001]),
        ([(.12,-.045,2.18),(.174,.075,2.21),(.188,.175,2.114),(.162,.220,2.051)],[.060,.062,.035,.001]),
        ([(.04,-.105,2.195),(-.10,-.015,2.23),(-.221,.089,2.173),(-.28,.10,2.121)],[.070,.082,.046,.001]),
        ([(-.08,-.15,2.16),(-.211,-.07,2.21),(-.294,.015,2.186),(-.331,.023,2.196)],[.072,.077,.044,.001]),
        ([(.03,-.08,2.19),(-.025,-.055,2.27),(-.111,-.078,2.28)],[.067,.054,.001]),
        ([(.13,-.14,2.14),(.172,-.11,2.232),(.129,-.144,2.292)],[.061,.047,.001]),
        ([(-.08,-.20,2.095),(-.196,-.194,2.15),(-.28,-.188,2.15)],[.068,.063,.001]),
        ([(.16,-.095,2.17),(.267,-.01,2.20),(.308,.061,2.157)],[.070,.054,.001]),
        ([(.20,-.15,2.07),(.29,-.11,2.11),(.326,-.05,2.095)],[.061,.043,.001]),
    ]
    for i,(points,widths) in enumerate(hair):lock('New interlocking swept hair blade %02d'%i,points,widths,.029 if i<4 else .027,'hair_mid' if i%3 else 'hair')
    for i in range(3):
        lock('Overlapping left fringe', [(-.086-i*.045,-.02,2.22-i*.018),(-.18-i*.029,.094,2.17-i*.035),(-.23-i*.024,.172,2.067-i*.025)],[.060,.065,.0008],.024,'hair_mid' if i%2 else 'hair')
    for s in [-1,1]:
        for i in range(4):
            lock('Layered temple taper',[(s*.18,-.075,2.08-i*.055),(s*.24,-.02,2.085-i*.055),(s*.29,.008,2.075-i*.055)],[.054,.042,.0007],.018,'hair_mid' if i%2 else 'hair')
        lock('Slim angular sideburn',[(s*.22,.08,2.036),(s*.235,.094,1.955),(s*.218,.094,1.875)],[.035,.028,.0008],.016,'hair')

def drape(name,corners,color,bone='torso',fold=.012):
    verts=[];faces=[];steps=18
    for j in range(steps+1):
        t=j/steps
        left=Vector(corners[0]).lerp(Vector(corners[3]),t);right=Vector(corners[1]).lerp(Vector(corners[2]),t)
        for i in range(steps+1):
            u=i/steps;pt=left.lerp(right,u)
            pt.y+=fold*math.sin(t*5+u*11)*math.sin(math.pi*u)*math.sin(math.pi*t)+.02*math.sin(math.pi*u)
            verts.append(pt)
    for j in range(steps):
        for i in range(steps):faces.append((j*(steps+1)+i,j*(steps+1)+i+1,(j+1)*(steps+1)+i+1,(j+1)*(steps+1)+i))
    obj=b.mesh_object(name,verts,faces,color,bone,subdiv=0)
    bpy.context.view_layer.objects.active=obj;mod=obj.modifiers.new('Tailored fabric thickness','SOLIDIFY');mod.thickness=.012;bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj

def tailored_body():
    # Authored from an empty scene: no previous body mesh/template is used.
    b.loft('Anatomical neck',[(0,-.019,1.55,.10,.078),(0,-.02,1.61,.091,.077),(0,-.024,1.715,.085,.075)],'skin','head',segments=32,subdiv=1)
    b.loft('New linen torso volume',[(0,-.004,1.08,.215,.146),(0,0,1.13,.223,.157),(0,-.009,1.32,.286,.179),(0,-.022,1.49,.319,.174),(0,-.027,1.56,.231,.145)],'ivory',segments=40,subdiv=2,weights=b.mix_weight('hips','torso',1.10,1.23),wrinkle=.035)
    # One open coat shell, explicitly leaving the ivory chest exposed.
    verts=[];faces=[];rows=[(1.09,.246,.177),(1.20,.265,.191),(1.39,.321,.202),(1.51,.347,.186),(1.58,.236,.159)];segments=44
    for z,rx,ry in rows:
        for i in range(segments+1):
            a=.56+i/segments*(math.tau-1.12);verts.append((rx*math.sin(a),ry*math.cos(a)-.017,z))
    for j in range(len(rows)-1):
        for i in range(segments):
            k=j*(segments+1)+i;faces.append((k,k+1,k+segments+2,k+segments+1))
    coat=b.mesh_object('Open tailored navy coat shell',verts,faces,'blue','torso',subdiv=1)
    bpy.context.view_layer.objects.active=coat;mod=coat.modifiers.new('Coat lining thickness','SOLIDIFY');mod.thickness=.013;bpy.ops.object.modifier_apply(modifier=mod.name)
    b.loft('New tailored trouser waist',[(0,-.014,.90,.228,.142),(0,-.009,1.045,.239,.16),(0,0,1.09,.217,.146)],'pants','hips',segments=32,subdiv=1)
    b.loft('Leather belt band',[(0,0,1.065,.24,.174),(0,0,1.086,.247,.18),(0,0,1.136,.246,.18),(0,0,1.145,.236,.169)],'leather','hips',segments=40,subdiv=1)
    for z in [1.068,1.136]:b.line('Belt edge stitch',[(math.sin(a)*.245,math.cos(a)*.182,z) for a in [-1,-.5,0,.5,1]],.0018,'stitch','hips')
    for s,side in [(-1,'R'),(1,'L')]:
        drape('Shaped lapel',[(s*.153,.138,1.576),(s*.253,.108,1.555),(s*.234,.166,1.29),(s*.177,.177,1.34)],'blue_dark',fold=.004)
        b.line('Lapel bronze piping',[(s*.165,.158,1.568),(s*.191,.182,1.426),(s*.177,.199,1.34)],.005,'gold','torso','metal')
        b.plate('Small lapel clasp',[(-.025,.025),(.028,.019),(.024,-.025),(-.02,-.029)],(s*.23,.197,1.40),.017,'gold','torso','metal',bevel=.004)
        drape('Ivory split hem',[(s*.006,.177,1.075),(s*.174,.15,1.082),(s*.24,.175,.851),(s*.064,.21,.875)],'ivory','hips',.016)
        b.line('Shirt hem seam',[(s*.068,.22,.882),(s*.161,.207,.866),(s*.232,.185,.860)],.0025,'shirt_shadow','hips')
        drape('Front coat skirt',[(s*.172,.142,1.134),(s*.29,.048,1.14),(s*.365,.074,.805),(s*.22,.178,.823)],'blue','cape',.013)
        drape('Back coat vent',[(s*.02,-.18,1.12),(s*.234,-.091,1.12),(s*.29,-.125,.814),(s*.048,-.203,.80)],'blue','cape',.011)
        b.line('Turned coat skirt hem',[(s*.294,.06,1.138),(s*.365,.092,.805),(s*.22,.193,.824)],.006,'gold_dark','cape')
        b.tube('Sewn sleeve',[(s*.306,-.019,1.499),(s*.401,-.005,1.442),(s*.467,.016,1.32)],[.120,.142,.110],'blue','upper_arm.'+side,segments=24,subdiv=2)
        b.tube('Turned linen cuff',[(s*.457,.016,1.346),(s*.479,.024,1.291)],[.114,.105],'ivory','upper_arm.'+side,segments=24,subdiv=1)
        b.tube('Bare forearm between cuff and glove',[(s*.475,.015,1.306),(s*.523,.032,1.219),(s*.535,.041,1.139)],[.082,.090,.075],'skin','forearm.'+side,segments=24,subdiv=1)
        # Curved layered shoulder pieces sit over the cloth rather than replace it.
        for i in range(2):
            outline=[(-.11,.052),(-.05,.113),(.07,.107),(.156,.014),(.095,-.080),(-.093,-.060)]
            b.plate('Articulated shoulder bronze edging',[(s*x,z*.85) for x,z in outline],(s*(.351+i*.050),.057,1.516-i*.078),.183-i*.02,'gold_dark','upper_arm.'+side,'metal',bevel=.014)
            b.plate('Navy shoulder inset',[(s*x*.87,z*.70) for x,z in outline],(s*(.351+i*.050),.155-i*.009,1.519-i*.078),.025,'blue','upper_arm.'+side,bevel=.009)
        p.pin('Shoulder engraved fastener',(s*.351,.179,1.541),.019,'upper_arm.'+side)
        b.plate('Tapered layered forearm guard',[(-.074,.096),(.071,.091),(.082,-.06),(.023,-.118),(-.065,-.083)],(s*.524,.133,1.209),.042,'gold_dark','forearm.'+side,'metal',bevel=.013)
        b.plate('Bronze guard face',[(-.052,.074),(.052,.074),(.054,-.045),(.011,-.087),(-.044,-.063)],(s*.524,.159,1.211),.019,'gold','forearm.'+side,'metal',bevel=.009)
        b.plate('Guard cut jade',[(0,.046),(.019,.018),(0,-.042),(-.019,.014)],(s*.524,.175,1.224),.016,'iris','forearm.'+side,'metal',bevel=.003)
        # Leather gloves have actual curled fingers, with restrained armor accents.
        x=s*.535;bone='hand.'+side
        b.loft('Fitted leather palm',[(x,.052,.978,.069,.075),(x,.06,1.029,.091,.086),(x,.048,1.104,.085,.077),(x,.045,1.142,.073,.071)],'leather',bone,segments=24,subdiv=1)
        for j in range(4):
            xx=x+(j-1.5)*.038
            b.tube('Sculpted curled leather finger',[(xx,.072,1.036),(xx,.139,1.034),(xx,.162,1.001),(xx,.132,.972)],[.022,.025,.024,.018],'leather',bone,segments=10,subdiv=1)
            b.line('Glove knuckle stitched crease',[(xx-.013,.163,1.012),(xx+.013,.163,1.012)],.0018,'leather_light',bone)
        b.tube('Leather thumb',[(x-s*.07,.062,1.10),(x-s*.102,.118,1.057),(x-s*.072,.156,1.030)],[.03,.033,.022],'leather',bone,segments=12,subdiv=1)
        b.panel('Glove back inset',[(x-.060,.14,1.11),(x+.058,.14,1.11),(x+.068,.15,1.06),(x,.164,1.039),(x-.064,.15,1.06)],'blue_dark',bone,thickness=.008)
        x=s*.184
        b.loft('New tapered folded trousers',[(x,0,.345,.099,.092),(x,-.01,.40,.119,.108),(x,.006,.49,.144,.129),(x,-.005,.63,.158,.142),(x,-.012,.77,.164,.15),(s*.15,-.018,1.035,.142,.148)],'pants',segments=32,subdiv=2,weights=b.mix_weight('shin.'+side,'thigh.'+side,.49,.67),wrinkle=.052)
        b.loft('New shaped leather boot',[(x,.056,.057,.137,.19),(x,.084,.11,.14,.184),(x,.07,.17,.132,.170),(x,.006,.25,.115,.124),(x,-.01,.37,.105,.106),(x,-.01,.44,.117,.108)],'leather','foot.'+side,segments=32,subdiv=2)
        b.loft('Shaped double sole',[(x,.066,.012,.136,.19),(x,.066,.025,.143,.198),(x,.066,.053,.141,.196),(x,.066,.064,.133,.187)],'sole','foot.'+side,segments=32,subdiv=1)
        b.line('Boot toe leather seam',[(x-.109,.152,.131),(x-.081,.212,.145),(x,.245,.15),(x+.082,.211,.143),(x+.112,.151,.13)],.003,'leather_light','foot.'+side)
        b.line('Boot instep bronze strap',[(x-.107,.035,.262),(x-.07,.136,.237),(x+.06,.142,.237),(x+.112,.039,.261)],.014,'gold_dark','foot.'+side,'metal')
        contour=[(-.071,.159),(.062,.135),(.091,.051),(.064,-.12),(0,-.16),(-.072,-.094)]
        b.plate('New sculpted shin plate',contour,(x,.143,.422),.038,'gold_dark','shin.'+side,'metal',bevel=.012)
        b.plate('Shin inset enamel',[(xx*.71,zz*.82) for xx,zz in contour],(x,.169,.428),.012,'blue_dark','shin.'+side,bevel=.008)
        b.plate('Small faceted knee guard',[(-.085,.01),(-.03,.07),(.068,.048),(.083,-.024),(.01,-.055),(-.073,-.044)],(x,.140,.636),.038,'gold_dark','shin.'+side,'metal',bevel=.01)
        b.rounded('Functional belt pouch',(s*.286,.074,1.058),(.12,.14,.153),'leather_light','hips',bevel=.021)
        b.plate('Pouch folded flap',[(-.06,.02),(.06,.02),(.057,-.027),(0,-.046),(-.056,-.026)],(s*.286,.149,1.09),.014,'leather','hips',bevel=.005)
        p.pin('Pouch press stud',(s*.286,.162,1.071),.008,'hips')
    for sign in [-1,1]:
        b.line('Tailored shirt front seam',[(sign*.014,.166,1.155),(sign*.015,.178,1.30),(sign*.013,.177,1.46),(sign*.006,.154,1.55)],.002,'shirt_shadow','torso')
        for i in range(3):
            z=1.46+i*.024
            b.line('Linen collar embroidery',[(sign*.04,.171,z),(sign*.062,.169,z+.012),(sign*.082,.165,z)],.0018,'gold_dark','torso')
    for z in [1.19,1.30,1.415]:
        b.ellipsoid('Linen button',(0,.181 if z<1.24 else .192,z),(.011,.006,.011),'gold_dark','torso',segments=12,rings=8)
    b.plate('Geometric belt buckle',[(-.063,0),(0,.056),(.063,0),(0,-.056)],(0,.191,1.108),.025,'gold','hips','metal',bevel=.006)
    b.plate('Buckle inset jade',[(-.031,0),(0,.030),(.031,0),(0,-.03)],(0,.209,1.108),.011,'iris','hips','metal',bevel=.004)
    # Asymmetrical wrapped scarf with a broad diagonal fold, authored as fabric surfaces.
    b.loft('Neck scarf wrap',[(0,-.022,1.567,.129,.103),(0,-.022,1.592,.149,.116),(0,-.02,1.66,.144,.113),(0,-.018,1.678,.125,.097)],'amber','torso',segments=36,subdiv=1)
    drape('Diagonal scarf front',[(-.178,.120,1.677),(.178,.10,1.66),(.103,.19,1.539),(-.148,.16,1.598)],'amber','torso',.010)
    b.line('Scarf turned diagonal fold',[(-.159,.159,1.657),(-.054,.206,1.608),(.135,.174,1.602)],.005,'lip_light','torso')
    drape('Wind lifted scarf tail',[(-.13,-.108,1.655),(.053,-.138,1.626),(-.121,-.47,1.495),(-.354,-.35,1.488)],'amber','cape',.019)
    b.line('Scarf hand sewn hem',[(-.35,-.344,1.492),(-.218,-.414,1.48),(-.125,-.461,1.498)],.0025,'stitch','cape')

def shield(center=(.615,.177,1.15),bone='shield'):
    x,y,z=center
    contour=[(-.235,.684),(.16,.704),(.332,.518),(.329,-.363),(.17,-.635),(-.019,-.77),(-.302,-.49),(-.363,.377)]
    b.plate('New shield dark structural frame',contour,(x,y,z),.113,'gold_dark',bone,'metal',bevel=.025)
    b.plate('New chased bronze rim',[(a*.951,c*.955) for a,c in contour],(x,y+.067,z),.044,'gold',bone,'metal',bevel=.012)
    b.plate('Recessed shield lining',[(a*.844,c*.892) for a,c in contour],(x,y+.09,z),.03,'gold_dark',bone,'metal',bevel=.008)
    b.plate('New jade shield face',[(a*.80,c*.858) for a,c in contour],(x,y+.115,z),.029,'iris',bone,'metal',bevel=.009)
    # A central spear motif with divided shoulders and a cut mineral setting.
    emblem=[(-.027,.38),(.015,.50),(.053,.35),(.033,-.10),(.116,-.205),(.032,-.215),(-.017,-.15),(-.066,-.22),(-.13,-.20),(-.054,-.095)]
    b.plate('Shield guardian spear relief',emblem,(x,y+.151,z+.09),.029,'gold_light',bone,'metal',bevel=.007)
    for sign in [-1,1]:
        b.plate('Shield forked relief',[(sign*a,c) for a,c in [(.053,.005),(.17,.108),(.17,.26),(.123,.305),(.114,.134),(.052,.076)]],(x,y+.151,z+.18),.026,'gold',bone,'metal',bevel=.004)
    for scale,c,yy in [(1.0,'gold_dark',.155),(.82,'gold',.181),(.60,'iris_light',.202)]:
        diamond=[(-.13,0),(0,.165),(.13,0),(0,-.166)]
        b.plate('Lower diamond jewel setting',[(a*scale,d*scale) for a,d in diamond],(x-.022,y+yy,z-.445),.029,c,bone,'metal',bevel=.004)
    for a,c in contour:
        p.pin('Flush shield rim rivet',(x+a*.922,y+.098,z+c*.93),.009,bone)
    b.line('New shield leather grip',[(x-.07,y-.066,z-.10),(x-.07,y-.14,z-.06),(x-.07,y-.14,z+.07),(x-.07,y-.066,z+.11)],.028,'leather',bone)

    # Segmented engraved joints and ornamental rivets break up the broad metal border.
    for s in [-1,1]:
        for zz in [-.25,.02,.29]:
            b.plate('Shield chased metal lozenge',[(-.025,0),(0,.05),(.025,0),(0,-.05)],(x+s*.31,y+.152,z+zz),.010,'gold_dark',bone,'metal',bevel=.003)
    for zz in [-.43,.40]:
        b.line('Shield inlaid jade filigree',[(x-.22,y+.155,z+zz),(x-.08,y+.16,z+zz+.09),(x+.13,y+.16,z+zz+.11)],.004,'iris_light',bone,'metal')


def widen_stance(mesh,rig):
    def remap(v):
        if v.z<1.08 and abs(v.x)>.02:
            v.x+=math.copysign(.058*(1-min(1,v.z/1.18)),v.x)
        return v
    for v in mesh.data.vertices:v.co=remap(v.co)
    bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT')
    for bone in rig.data.edit_bones:bone.head=remap(bone.head.copy());bone.tail=remap(bone.tail.copy())
    bpy.ops.object.mode_set(mode='OBJECT')

def main():
    b.reset();b.MATS={};surface.MATERIALS.clear();p.atlas();tailored_body();sculpt_head();shield()
    mesh=b.join_character('Pan sculpted portrait and tailored guardian')
    if os.environ.get('MASTERWORK_QUICK')!='1':surface.bake(mesh,b.SOURCE,'char_pan',2048,.20)
    rig=p.rig();widen_stance(mesh,rig);mesh.parent=rig;mod=mesh.modifiers.new('Pan skinned sample','ARMATURE');mod.object=rig
    clips=b.animate_brawler(rig);records=[b.export_model('char_pan',mesh,rig,clips)]
    if not b.args.skip_render:
        b.render_view('pan_masterwork_front',(0,7,2.8),(0,0,1.20),2.75,900,background=(.32,.30,.27,1))
        b.render_view('pan_masterwork_threequarter',(3.1,8,3.15),(0,0,1.20),2.75,900,background=(.32,.30,.27,1))
    if os.environ.get('MASTERWORK_QUICK')!='1':
        b.reset();b.MATS={};surface.MATERIALS.clear();p.atlas();shield((.08,.126,-.011),None);mesh=b.join_character('Shield masterwork')
        surface.bake(mesh,b.SOURCE,'shield_pan',1024,.12);records.append(b.export_model('shield_pan',mesh))
    (b.EXPORT/'pan-manifest.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
