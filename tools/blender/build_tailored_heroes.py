#!/usr/bin/env python3
"""v0.16: fitted clothing, continuous elbow skinning, shaped legs and footwear."""
import sys, os, math, json
from pathlib import Path
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, str(Path(__file__).parent))
import build_companion_portraits as c
h=c.h; b=c.b; p=c.p; surface=c.surface
for attr, folder in [('SOURCE','art/source/tailored-v016'),('EXPORT','art/export/tailored-v016'),('MODELS','game/assets/models/tailored-v016'),('QA','work/tailored-v016')]:
    setattr(b,attr,b.ROOT/folder);getattr(b,attr).mkdir(parents=True,exist_ok=True)
BASE=dict(c.BASE)
PALETTES={
 'pan':{'blue':'283E60','blue_dark':'1B293D','blue_light':'536B89','pants':'273443','pants_light':'53616A','leather':'302B2B','leather_light':'644D3A','gold':'AE8B54','ivory':'E5DDC9','amber':'B75F4B'},
 'xian':{'hair':'282A32','hair_mid':'41414A','hair_light':'6D6A6C','blue':'29384A','blue_dark':'1F2835','blue_light':'4B6074','pants':'2A3440','pants_light':'53606D','leather':'352D2A','leather_light':'775742','ivory':'E9DFCD','amber':'B7624E','gold':'B99763'},
 'deng':{'hair':'292932','hair_mid':'41404A','hair_light':'69616B','blue':'355574','blue_dark':'243B52','blue_light':'6485A0','pants':'2B3845','pants_light':'526777','leather':'3D302A','leather_light':'785D46','ivory':'E9DDC9','gold':'BDA06E','cyan':'6CD8D5'}
}

def clamp(v):return max(0.,min(1.,v))
def smooth(v):v=clamp(v);return v*v*(3-2*v)
def reweight(obj,fn):
    obj.vertex_groups.clear()
    for v in obj.data.vertices:
        for key,w in fn(obj.matrix_world@v.co).items():
            if w<.0001:continue
            g=obj.vertex_groups.get(key) or obj.vertex_groups.new(name=key);g.add([v.index],w,'REPLACE')
    return obj
def torso_weights(v):
    t=smooth((v.z-1.095)/.15);return {'hips':1-t,'torso':t}
def leg_weights(side):
    def fn(v):
        t=smooth((v.z-.49)/.22);hip=smooth((v.z-.88)/.15)
        return {'shin.'+side:1-t,'thigh.'+side:t*(1-hip),'hips':hip*t}
    return fn
def sleeve_weights(side):
    def fn(v):
        fore=1-smooth((v.z-1.265)/.13);shoulder=smooth((v.z-1.49)/.08)*.34
        return {'forearm.'+side:fore,'upper_arm.'+side:(1-fore)*(1-shoulder),'torso':(1-fore)*shoulder}
    return fn
def skirt_weights(side):
    def fn(v):
        leg=.88*smooth((1.13-v.z)/.26)
        return {'hips':1-leg,'thigh.'+side:leg}
    return fn
def section(rows,z):
    i=next((i for i in range(len(rows)-1) if rows[i][0]<=z<=rows[i+1][0]),len(rows)-2)
    a,d=rows[i:i+2];t=clamp((z-a[0])/(d[0]-a[0]));return tuple(a[k]*(1-t)+d[k]*t for k in range(1,len(a)))

def fit_front(obj,targets,clearance=.009):
    vertices=[];polygons=[]
    for target in targets:
        start=len(vertices);vertices.extend(target.matrix_world@v.co for v in target.data.vertices)
        polygons.extend(tuple(start+i for i in polygon.vertices) for polygon in target.data.polygons)
    tree=BVHTree.FromPolygons(vertices,polygons)
    inverse=obj.matrix_world.inverted()
    for v in obj.data.vertices:
        world=obj.matrix_world@v.co;hit,normal,index,distance=tree.ray_cast(Vector((world.x,2,world.z)),Vector((0,-1,0)),4)
        if hit is not None:
            world.y=hit.y+clearance+(.003 if v.normal.y>0 else 0);v.co=inverse@world
    obj.data.update()

def fit_garments():
    body=[o for o in b.PARTS if o.name.startswith(('Fitted ivory shirt','Waisted navy jacket'))]
    for obj in b.PARTS:
        if obj.name.startswith(('Leather diagonal chest harness','Shaped leather apron bib')):fit_front(obj,body,.012)
    bib=[o for o in b.PARTS if o.name.startswith('Shaped leather apron bib')]
    if bib:
        for obj in b.PARTS:
            if obj.name.startswith('Apron fitted utility pocket'):fit_front(obj,bib,.013)
    for cap in [o for o in b.PARTS if o.name.startswith('Curved boot toe reinforcement')]:
        center=sum(v.co.x for v in cap.data.vertices)/len(cap.data.vertices)
        target=min((o for o in b.PARTS if o.name.startswith('Stitched shaped boot leather')),key=lambda o:abs(sum(v.co.x for v in o.data.vertices)/len(o.data.vertices)-center))
        fit_front(cap,[target],.004)

def garment(name,corners,color,bone='torso',fold=.012,trim=True,weights=None):
    """Grid cloth with sewn-in broad folds and a surface-following flat border."""
    cols=24;rows=26;vv=[];ff=[]
    def point(u,t):
        a=Vector(corners[0]).lerp(Vector(corners[3]),t);d=Vector(corners[1]).lerp(Vector(corners[2]),t);q=a.lerp(d,u)
        q.y+=.012*math.sin(math.pi*u)+fold*math.sin(u*9+t*2)*math.sin(math.pi*u)*math.sin(math.pi*t)
        return q
    for j in range(rows+1):
        for i in range(cols+1):vv.append(point(i/cols,j/rows))
    for j in range(rows):
        for i in range(cols):
            k=j*(cols+1)+i;ff.append((k,k+1,k+cols+2,k+cols+1))
    obj=b.mesh_object(name,vv,ff,color,bone,subdiv=0,weights=weights)
    bpy.context.view_layer.objects.active=obj;solid=obj.modifiers.new('Garment lining','SOLIDIFY');solid.thickness=.009;bpy.ops.object.modifier_apply(modifier=solid.name)
    if trim:
        pts=[point(.03,i/25)+Vector((0,.004,0)) for i in range(1,25)]
        pts+=[point(i/25,.96)+Vector((0,.004,0)) for i in range(1,25)]
        line=b.line(name+' sewn border',pts,.0015,'stitch',bone)
        if weights:reweight(line,weights)
    return obj

def torso(hero):
    broad=1.05 if hero=='pan' else .95 if hero=='deng' else .96
    rows=[(1.055,.199,.139),(1.12,.202,.147),(1.20,.217,.158),(1.32,.259,.180),(1.43,.283,.178),(1.51,.285,.157),(1.566,.222,.129),(1.585,.117,.086)]
    vv=[];ff=[];n=56;m=45
    for j in range(m+1):
        z=1.055+(.53*j/m);rx,ry=section(rows,z)
        for i in range(n):
            a=i*math.tau/n
            front=max(0,math.cos(a));pull=.010*math.sin(11*a+z*21)*math.exp(-((z-1.18)/.115)**2)
            chest=.009*math.exp(-((z-1.42)/.07)**2)*front**2
            vv.append((broad*(rx+pull)*math.sin(a),(ry+pull+chest)*math.cos(a)-.014,z))
    for j in range(m):
        for i in range(n):ff.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    b.mesh_object('Fitted ivory shirt with waist tension',vv,ff,'ivory',weights=torso_weights,subdiv=1)
    b.loft('Natural continuous neck',[(0,-.021,1.554,.089,.078),(0,-.022,1.64,.080,.074),(0,-.023,1.724,.078,.070)],'skin','head',segments=36,subdiv=1)
    # Open jacket follows the chest and waist; sleeves attach under the armhole.
    vv=[];ff=[];rows=[(1.091,.224,.161),(1.18,.234,.174),(1.32,.278,.198),(1.46,.309,.190),(1.535,.300,.16),(1.574,.230,.14)]
    for j in range(30):
        z=1.091+(1.574-1.091)*j/29;rx,ry=section(rows,z)
        for i in range(49):
            a=.65+i/48*(math.tau-1.3);vv.append((rx*broad*math.sin(a),(ry+.003*math.sin(a*8+z*15))*math.cos(a)-.021,z))
    for j in range(29):
        for i in range(48):
            k=j*49+i;ff.append((k,k+1,k+50,k+49))
    obj=b.mesh_object('Waisted navy jacket shell',vv,ff,'blue',weights=torso_weights)
    bpy.context.view_layer.objects.active=obj;mod=obj.modifiers.new('Jacket inner lining','SOLIDIFY');mod.thickness=.015;bpy.ops.object.modifier_apply(modifier=mod.name)
    for s in [-1,1]:
        garment('Turned notched jacket lapel',[(s*.13,.139,1.576),(s*.27,.112,1.546),(s*.20,.203,1.331),(s*.104,.209,1.405)],'blue_dark',fold=.009,trim=hero=='pan')
        garment('Collar ivory fold',[(s*.03,.103,1.591),(s*.121,.095,1.594),(s*.148,.170,1.491),(s*.063,.183,1.525)],'ivory',fold=.004,trim=False)
    if hero!='deng':
        for z,y in [(1.207,.158),(1.315,.185),(1.416,.180)]:b.ellipsoid('Small inset brass shirt button',(0,y+.005,z),(.008,.006,.008),'gold_dark','torso',segments=12,rings=8)

def sleeves(hero):
    for s,side in [(-1,'R'),(1,'L')]:
        color='ivory' if hero=='xian' else 'blue'
        points=[(s*.278,-.024,1.52),(s*.317,-.018,1.512),(s*.362,-.012,1.479),(s*.405,0,1.424),(s*.441,.010,1.37),(s*.465,.016,1.331),(s*.485,.021,1.292),(s*.505,.030,1.251),(s*.525,.039,1.207),(s*.535,.046,1.164),(s*.535,.048,1.145)]
        radii=[.088,.107,.113,.108,.100,.095,.094,.089,.084,.077,.075]
        obj=b.tube('Continuous fitted sleeve '+side,points,radii,color,segments=32,subdiv=2)
        # Sculpt shallow directional folds into the garment before weighting.
        for v in obj.data.vertices:
            z=v.co.z;x=abs(v.co.x);center=.535 if z<1.17 else .471+(1.32-z)*.43 if z<1.32 else .33+(1.49-z)*.78
            a=math.atan2(v.co.y-.02,x-center)
            amount=.005*math.sin(z*74+a*2)*math.exp(-((z-1.31)/.085)**2)
            v.co.y+=amount
        reweight(obj,sleeve_weights(side))
        if hero in ['xian','deng']:
            # A rolled fabric cuff wraps the same continuous elbow volume.
            ring=b.tube('Folded sleeve cuff '+side,[(s*.433,.010,1.391),(s*.437,.012,1.383),(s*.457,.015,1.349),(s*.461,.017,1.342)],[.116,.127,.124,.112],'ivory',segments=32,subdiv=1)
            reweight(ring,sleeve_weights(side))
        for i in range(2):
            mark=b.line('Sleeve sewn tension fold',[(s*.354,.081,1.49-i*.033),(s*.401,.102,1.452-i*.031),(s*.429,.085,1.423-i*.03)],.0018,'shirt_shadow' if hero=='xian' else 'blue_light')
            reweight(mark,sleeve_weights(side))
        # Rounded leather bracer follows the forearm, rather than a front rectangle.
        arm=b.tube('Fitted leather vambrace '+side,[(s*.501,.029,1.285),(s*.505,.031,1.275),(s*.523,.039,1.216),(s*.535,.046,1.152),(s*.535,.048,1.141)],[.098,.112,.111,.097,.087],'leather','forearm.'+side,segments=28,subdiv=1)
        if hero=='deng' and side=='L':
            b.PARTS.remove(arm);bpy.data.objects.remove(arm,do_unlink=True)
        else:
            for z,x in [(1.252,.514),(1.178,.532)]:
                b.tube('Bracer leather binding',[(s*x,.037,z+.018),(s*x,.037,z+.012),(s*x,.037,z-.012),(s*x,.037,z-.018)],[.113,.121,.119,.109],'leather_light','forearm.'+side,segments=24,subdiv=1)
            c.gem('Bracer inset clasp',s*.527,.154,1.216,.021,'forearm.'+side,'gold')

def trousers(hero):
    b.loft('Tailored trouser hip',[(0,-.015,.885,.209,.13),(0,-.014,1.03,.218,.147),(0,-.013,1.104,.208,.14)],'pants','hips',segments=40,subdiv=1)
    for s,side in [(-1,'R'),(1,'L')]:
        width=1.07 if hero=='pan' else 1.04 if hero=='deng' else .95
        rows=[(.388,.083,.078),(.447,.098,.095),(.483,.108,.099),(.545,.108,.106),(.617,.108,.108),(.70,.121,.12),(.795,.140,.138),(.89,.139,.14),(1.035,.117,.134)]
        vv=[];ff=[];m=54;n=40
        for j in range(m+1):
            z=.388+(1.035-.388)*j/m;rx,ry=section(rows,z);cx=s*(.184-.020*smooth((z-.88)/.155))
            for i in range(n):
                a=i*math.tau/n;front=max(0,math.cos(a));fold=0
                for center,amp,tilt in [(.49,.012,.04),(.56,-.008,-.06),(.63,.008,.07),(.84,-.006,-.06)]:
                    fold+=amp*math.exp(-((z-center-tilt*math.sin(a))/.019)**2)*front
                vv.append((cx+(rx*width+fold)*math.sin(a),-.008+(ry+fold)*math.cos(a),z))
        for j in range(m):
            for i in range(n):ff.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
        b.mesh_object('Sculpted tapered cloth leg '+side,vv,ff,'pants',weights=leg_weights(side),subdiv=1)
        # Inset side pocket sits on the outside thigh, away from the knee bend.
        if hero=='deng':
            obj=garment('Pleated work trouser pocket',[(s*.244,.110,.881),(s*.315,.07,.872),(s*.31,.068,.74),(s*.242,.115,.752)],'pants_light','thigh.'+side,fold=.005,trim=False)
        if hero=='xian':
            b.loft('Leather thigh quiver cinch',[(s*.181,-.007,.793,.138,.139),(s*.181,-.007,.798,.144,.145),(s*.181,-.007,.812,.145,.146),(s*.181,-.007,.817,.141,.142)],'leather_light','thigh.'+side,segments=40,subdiv=1)

def boots(hero):
    for s,side in [(-1,'R'),(1,'L')]:
        x=s*.184
        def weight(v):
            t=smooth((v.z-.17)/.18);return {'foot.'+side:1-t,'shin.'+side:t}
        b.loft('Stitched shaped boot leather',[(x,.057,.050,.120,.163),(x,.076,.10,.125,.174),(x,.072,.157,.118,.160),(x,.015,.23,.091,.105),(x,-.009,.335,.085,.088),(x,-.012,.429,.10,.094),(x,-.012,.455,.105,.099)],'leather',segments=40,subdiv=2,weights=weight)
        b.loft('Dark leather stacked outsole',[(x,.063,.014,.121,.176),(x,.063,.027,.129,.184),(x,.063,.050,.127,.181),(x,.063,.062,.120,.174)],'sole','foot.'+side,segments=40,subdiv=1)
        b.loft('Boot upper rolled leather edge',[(x,-.012,.429,.104,.098),(x,-.012,.45,.108,.102),(x,-.012,.466,.103,.098)],'leather_light','shin.'+side,segments=40,subdiv=1)
        # Broad toe cap, curved to the toe box instead of a protruding block.
        vv=[];ff=[]
        for j in range(8):
            t=j/7;z=.062+t*.090;rx=.126-.014*t;ry=.183-.017*t
            for i in range(25):
                a=-1.13+2.26*i/24;vv.append((x+rx*math.sin(a),.070+ry*math.cos(a),z))
        for j in range(7):
            for i in range(24):k=j*25+i;ff.append((k,k+1,k+26,k+25))
        b.mesh_object('Curved boot toe reinforcement',vv,ff,'gold_dark' if hero=='pan' else 'leather_light','foot.'+side,'metal' if hero=='pan' else 'cloth',subdiv=1)
        b.loft('Boot ankle wrap',[(x,-.002,.247,.096,.108),(x,-.006,.277,.099,.104),(x,-.006,.295,.094,.100)],'leather_light','shin.'+side,segments=36,subdiv=1)
        c.gem('Boot ankle fastener',x+s*.074,.08,.272,.023,'shin.'+side,'iris' if hero=='deng' else 'gold')
        if hero!='deng':
            outline=[(-.064,.126),(.05,.112),(.067,.032),(.05,-.093),(0,-.123),(-.062,-.076)]
            b.plate('Tapered shin leather armor',outline,(x,.098,.411),.028,'gold_dark' if hero=='pan' else 'leather_light','shin.'+side,'metal' if hero=='pan' else 'cloth',bevel=.012)
            b.plate('Shin navy inner face',[(a*.75,z*.82) for a,z in outline],(x,.119,.413),.012,'blue_dark','shin.'+side,bevel=.007)

def belt(hero):
    b.loft('Fitted waist belt',[(0,-.010,1.068,.222,.163),(0,-.01,1.085,.228,.170),(0,-.010,1.131,.226,.167),(0,-.01,1.145,.217,.157)],'leather','hips',segments=44,subdiv=1)
    for s in [-1,1]:
        b.rounded('Leather waist belt keeper',(s*.112,.148,1.103),(.030,.045,.086),'leather_light','hips',bevel=.006,rotation=(0,0,s*.07))
        b.rounded('Shaped belt pouch',(s*.261,.082,1.03),(.103,.11,.137),'leather_light','hips',bevel=.018)
        b.plate('Pointed pouch flap',[(-.046,.017),(.046,.017),(.040,-.025),(0,-.038),(-.041,-.027)],(s*.261,.143,1.065),.012,'leather','hips',bevel=.005)
        c.gem('Pouch fastener',s*.261,.157,1.048,.008,'hips','gold')
    c.gem('Waist bronze buckle',0,.184,1.107,.047,'hips','iris')

def shoulder_plate(s,hero):
    side='L' if s>0 else 'R'
    # Curved faceted pauldrons wrap over the shoulder and overlap the sleeve.
    for layer in range(2 if hero=='pan' else 1):
        x=s*(.339+layer*.057);z=1.505-layer*.061
        outline=[(-.093,.064),(-.034,.109),(.080,.076),(.133,-.031),(.071,-.093),(-.075,-.053)]
        b.plate('Layered shaped shoulder rim',[(s*a,k) for a,k in outline],(x,.041-layer*.035,z),.172,'gold_dark','upper_arm.'+side,'metal',bevel=.018)
        b.plate('Navy shoulder enamel inset',[(s*a*.82,k*.77) for a,k in outline],(x,.139-layer*.035,z+.006),.020,'blue','upper_arm.'+side,bevel=.01)
        if layer==0:c.gem('Shoulder riveted insignia',x,.160,z+.025,.020,'upper_arm.'+side)

def outfits(hero):
    if hero in ['pan','xian']:
        b.loft('Soft folded coral scarf',[(0,-.020,1.578,.124,.099),(0,-.020,1.610,.147,.115),(0,-.020,1.659,.135,.107),(0,-.019,1.683,.117,.086)],'amber','torso',segments=48,subdiv=2)
        garment('Asymmetric scarf front fold',[(-.153,.104,1.675),(.163,.101,1.65),(.072,.189,1.556),(-.151,.154,1.604)],'amber',fold=.015,trim=False)
        garment('Leather diagonal chest harness',[(-.210,.132,1.549),(-.158,.158,1.567),(.186,.178,1.194),(.132,.189,1.179)],'leather_light',fold=.002,trim=False)
        c.gem('Harness brass clasp',-.007,.224,1.39,.030,'torso','gold')
        for s in [-1,1]:
            garment('Layered ivory shirt tail',[(s*.023,.175,1.080),(s*.167,.155,1.086),(s*.218,.184,.872),(s*.057,.224,.894)],'ivory','hips',fold=.012,trim=False,weights=skirt_weights('L' if s>0 else 'R'))
            garment('Cutaway navy coat skirt',[(s*.166,.145,1.132),(s*.266,.071,1.141),(s*.339,.090,.807 if hero=='pan' else .921),(s*.225,.199,.84 if hero=='pan' else .94)],'blue','hips',fold=.019,trim=hero=='pan',weights=skirt_weights('L' if s>0 else 'R'))
        if hero=='pan':
            shoulder_plate(-1,hero);shoulder_plate(1,hero)
            garment('Split coat back tail',[(-.223,-.131,1.132),(.215,-.141,1.133),(.25,-.228,.835),(-.239,-.215,.811)],'blue','cape',fold=.020,trim=False)
            garment('Coral scarf free tail',[(-.13,-.10,1.653),(.04,-.15,1.641),(-.14,-.48,1.501),(-.36,-.34,1.487)],'amber','cape',fold=.019)
        else:
            shoulder_plate(-1,hero)
            garment('Swept coral travel cape',[(-.16,-.11,1.649),(.20,-.16,1.619),(.63,-.49,.964),(.23,-.49,.844)],'amber','cape',fold=.034)
    else:
        b.loft('Tailored short work collar',[(0,-.024,1.554,.121,.097),(0,-.024,1.603,.118,.095),(0,-.022,1.645,.101,.079)],'blue_dark','torso',segments=40,subdiv=1)
        garment('Shaped leather apron bib',[(-.151,.156,1.471),(.151,.156,1.471),(.201,.205,1.112),(-.201,.205,1.112)],'leather_light',fold=.015,weights=torso_weights)
        for s in [-1,1]:
            garment('Split flared working apron',[(s*.018,.210,1.134),(s*.207,.183,1.134),(s*.282,.218,.787),(s*.074,.248,.760)],'leather_light','hips',fold=.022,weights=skirt_weights('L' if s>0 else 'R'))
            c.strap('Work apron shoulder strap',[(s*.149,.177,1.471),(s*.191,.126,1.551),(s*.177,-.096,1.579),(s*.175,-.176,1.333)],.019)
            b.plate('Cast suspender buckle',[(-.021,.030),(.021,.030),(.021,-.030),(-.021,-.030)],(s*.145,.186,1.445),.014,'gold','torso','metal',bevel=.004)
            b.plate('Suspender buckle center',[(-.010,.019),(.010,.019),(.010,-.019),(-.010,-.019)],(s*.145,.197,1.445),.004,'leather','torso',bevel=.002)
        garment('Apron fitted utility pocket',[(-.092,.198,1.341),(.092,.198,1.341),(.086,.226,1.221),(-.086,.226,1.221)],'leather',fold=.009,trim=True)
        for x in [-.092,.022,.124]:
            b.line('Suspended work tool shank',[(x,.245,1.116),(x,.256,.948)],.006,'gold_dark','hips','metal')
            b.rounded('Wooden tool handle',(x,.254,.945),(.025,.028,.070),'gold' if x<0 else 'blue_dark','hips',bevel=.009)

def gloves():
    # Retain the fitted finger meshes; the rest of the body is newly authored.
    h.previous.tailored_body()
    keep=['Fitted leather palm','Sculpted curled leather finger','Leather thumb','Glove knuckle stitched crease']
    for obj in list(b.PARTS):
        if not any(obj.name.startswith(k) for k in keep):b.PARTS.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)

def materials():
    for family,mat in surface.MATERIALS.items():
        bsdf=mat.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Roughness'].default_value={'cloth':.86,'leather':.51,'bronze':.34,'jade':.25,'hair':.78,'skin':.78}.get(family,.7)
        bsdf.inputs['Specular IOR Level'].default_value=.20 if family in ['cloth','hair'] else .32
        if family=='cloth':
            ns=mat.node_tree.nodes;links=mat.node_tree.links;coord=ns.new('ShaderNodeTexCoord');wave=ns.new('ShaderNodeTexWave');wave.wave_type='BANDS';wave.bands_direction='X';wave.inputs['Scale'].default_value=170
            links.new(coord.outputs['Generated'],wave.inputs['Vector']);bump=ns.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.12;bump.inputs['Distance'].default_value=.00045;links.new(wave.outputs['Color'],bump.inputs['Height']);links.new(bump.outputs['Normal'],bsdf.inputs['Normal'])

def main():
    heroes=[os.environ['TAILORED_HERO']] if 'TAILORED_HERO' in os.environ else ['pan','xian','deng'];records=[]
    for hero in heroes:
        b.reset();b.MATS={};surface.MATERIALS.clear();b.COLORS.update(BASE);b.COLORS.update(PALETTES[hero]);p.atlas()
        gloves();torso(hero);sleeves(hero);trousers(hero);boots(hero);belt(hero);outfits(hero);fit_garments()
        face_path=b.ROOT/('art/source/portrait-v015/pan-face-albedo.png' if hero=='pan' else 'art/source/heroes-v015/'+hero+'-face-albedo.png')
        h.face(face_path,hero=='deng')
        if hero=='pan':h.hair();h.previous.shield()
        elif hero=='xian':c.xian_hair();c.quiver_and_bow()
        else:c.deng_hair_and_hat();c.engineer_tools()
        materials()
        if os.environ.get('TAILORED_QUICK')!='1':
            head=next(o for o in b.PARTS if o.name=='Continuous portrait face surface');b.PARTS.remove(head);body=b.join_character(hero+' tailored outfit')
            surface.bake(body,b.SOURCE,hero+'_body',2048,.08);surface.bake(head,b.SOURCE,hero+'_face',1024,.04);b.PARTS=[body,head]
        mesh=b.join_character(hero+' fitted outfit and portrait');rig=p.rig()
        if hero=='pan':h.body_shape(mesh,rig)
        else:c.reshape(mesh,rig,hero)
        mesh.parent=rig;mod=mesh.modifiers.new('Playable skinning','ARMATURE');mod.object=rig
        if hero=='pan':clips=b.animate_brawler(rig);h.expressive_idle(rig)
        else:clips=c.motions(rig,hero)
        record=b.export_model('char_'+hero,mesh,rig,clips);record['body_revision']='tailored-v016';records.append(record)
        (b.EXPORT/(hero+'-manifest.json')).write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n')
        if not b.args.skip_render:
            rig.animation_data.action=next(a for a in bpy.data.actions if a.name=='idle');bpy.context.scene.frame_set(1)
            b.render_view(hero+'_outfit',(2.8,8,3.1),(0,0,1.16),2.76,1000,background=(.34,.32,.29,1))
            b.render_view(hero+'_clothing',(.8,7,2.2),(0,0,1.03),1.52,1000,background=(.34,.32,.29,1))
    print('TAILORED_HEROES_READY',flush=True)
if __name__=='__main__':main()
