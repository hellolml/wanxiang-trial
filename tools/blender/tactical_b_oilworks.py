"""Authored pumpjack, separating grounded plant from articulated mechanisms.
All helpers use the project's (x, height, z) convention and existing 3 m pad.
"""
import math
import bpy

def profile(api,name,points,x,width,mat,bevel=.015):
    verts=[(x+s*width/2,z,y) for s in [-1,1] for z,y in points]
    n=len(points)
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,n*2))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
    obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
    return api['finish'](obj,mat,bevel)

def station(api):
    cube,cyl,beam,equipment=[api[k] for k in ['cube','cyl','beam','equipment']]
    cube('Oilworks concrete service plinth',(0,.36,0),(2.94,.10,2.94),'ceramic',.055)
    cube('Pump drive foundation',(.36,.45,-.18),(1.3,.14,2.42),'dark',.025)
    # Triangulated saddle, with a clear well underneath the horsehead.
    for side in [-1,1]:
        x=.35+side*.32
        for z in [-.53,.46]:
            cube('Anchor foot',(x,.54,z),(.3,.12,.33),'steel',.025)
            for dx in [-.09,.09]:cyl('Anchor bolt',(x+dx,.615,z),.032,.04,'edge',vertices=12)
            beam('Saddle leg',(x,.60,z),(x,2.57,0),.067,'dark')
        beam('Saddle cross brace',(x,.79,-.47),(x,1.97,.15),.027,'steel')
        beam('Saddle cross brace',(x,.79,.4),(x,1.97,-.16),.027,'steel')
        cube('Saddle bearing block',(x,2.60,0),(.20,.20,.29),'teal',.027)
        cyl('Saddle axle cap',(x+side*.12,2.65,0),.11,.065,'edge','x',20)
        cube('Saddle identification plate',(x+side*.045,1.34,.1),(.035,.33,.24),'red',.008)
    beam('Saddle tie',(.03,2.45,0),(.67,2.45,0),.055,'steel')
    cyl('Saddle axle',(.35,2.65,0),.075,.74,'steel','x',24)
    cyl('Wellhead gland',(.35,.63,1.20),.15,.31,'dark',vertices=24)
    cyl('Wellhead seal',(.35,.81,1.20),.18,.09,'edge',vertices=24)
    cyl('Wellhead flange',(.35,.48,1.20),.23,.075,'steel',vertices=24)
    # Compact motor and real ribbed gearbox drive the separate rotating crank.
    equipment('Drive motor',(.97,.75,-.91),(.59,.43,.54))
    for z in [-1.08,-.97,-.86,-.75]:cube('Motor cooling rib',(1.03,.99,z),(.43,.04,.047),'dark',.004)
    cyl('Gearbox axle',(.57,.98,-.91),.085,.61,'steel','x',24)
    cube('Gearbox bed',(.47,.62,-.91),(.56,.25,.5),'teal',.035)
    # Separator with a recessed inspection panel and attached pipe manifold.
    x,z=-.99,-.83
    cyl('Separator vessel',(x,1.12,z),.29,1.23,'teal',vertices=32)
    for y in [.53,1.66]:cyl('Separator band',(x,y,z),.32,.10,'ceramic',vertices=32)
    cyl('Separator domed cap',(x,1.76,z),.30,.11,'edge',vertices=32)
    cyl('Separator pressure neck',(x,1.88,z),.06,.17,'steel',vertices=20)
    cyl('Separator gauge',(x,1.91,z+.095),.085,.045,'ceramic','z',24)
    cube('Gauge needle',(x,1.92,z+.126),(.015,.09,.012),'dark',.002,rot=(0,0,-.35))
    cube('Vessel label',(x,1.11,z+.297),(.23,.48,.027),'dark',.018)
    # Original droplet emblem rather than text too small for a battlefield.
    points=[(-.085,0),(-.095,.045),(-.056,.125),(0,.225),(.056,.125),(.095,.045),(.085,0),(0,-.045)]
    verts=[(x+px,z+.319,1.0+py) for px,py in points]
    mesh=bpy.data.meshes.new('Oil droplet emblem');mesh.from_pydata(verts,[],[tuple(range(len(verts)))]);mesh.update()
    obj=bpy.data.objects.new('Oil droplet emblem',mesh);bpy.context.collection.objects.link(obj);api['finish'](obj,'red')
    equipment('Oilworks control cabinet',(-1.0,.82,.48),(.61,.77,.54))
    cube('Control recessed screen',(-1.,.98,.76),(.37,.23,.025),'black',.012)
    cube('Control screen',(-1.,.99,.779),(.28,.12,.018),'glass',.005)
    for dx in [-.11,0,.11]:cyl('Control switch',(-1.+dx,.8,.782),.032,.022,'edge','z',12)
    for a,b in [((x,.64,z),(x,.64,-.25)),((x,.64,-.25),(-.48,.64,-.25)),((-.48,.64,-.25),(-.48,.57,.92)),((-.48,.57,.92),(.35,.57,.92)),((.35,.57,.92),(.35,.57,1.2))]:beam('Connected oil manifold',a,b,.038,'steel')
    cyl('Manifold handwheel',(-.48,.77,.82),.105,.025,'red',vertices=20)
    # Narrow perforated inspection strips and orange rail around the equipment.
    for i in range(10):cube('Inspection grate',(.98,.439,-.05+i*.09),(.45,.02,.027),'steel',.004)
    for x in [-1.35,1.35]:
        for z in [-1.31,.15]:beam('Safety post',(x,.42,z),(x,.92,z),.022,'steel')
        beam('Safety rail',(x,.91,-1.31),(x,.91,.15),.025,'red')
    for x in [-1.15,-.78,.83,1.19]:cube('Service edge marker',(x,.431,1.37),(.23,.016,.065),'edge',.003)

def walking_beam(api):
    cube,cyl,beam=[api[k] for k in ['cube','cyl','beam']]
    for side in [-1,1]:
        x=side*.10
        cube('Walking beam web',(x,0,-.04),(.055,.18,2.21),'dark',.012)
        for y in [-.102,.102]:cube('Walking beam flange',(x,y,-.04),(.12,.035,2.21),'steel',.007)
    cyl('Beam pivot bearing',(0,0,0),.145,.36,'dark','x',24)
    for side in [-1,1]:
        cyl('Beam bearing cover',(side*.205,0,0),.105,.035,'edge','x',20)
        for z in [-.8,-.32,.38,.84]:cube('Beam tie plate',(0,0,z),(.25,.08,.07),'teal',.006)
    # Crescent profile has a curved front, with its centre at the beam pivot height.
    arc=[(.70+.62*math.cos(a),.62*math.sin(a)) for a in [-1.13+i*2.26/18 for i in range(19)]]
    points=arc+[(.80,.53),(.84,-.53)]
    profile(api,'Curved horsehead',points,0,.27,'red',.018)
    for side in [-1,1]:
        profile(api,'Horsehead face',[((z-.7)*.84+.7,y*.84) for z,y in points],side*.147,.016,'edge',.005)
        cyl('Head fastening',(side*.16,.05,.98),.052,.035,'dark','x',16)
    cube('Rear beam counterweight',(0,-.08,-1.01),(.42,.38,.29),'dark',.045)
    for side in [-1,1]:cube('Counterweight cheek',(side*.23,-.08,-1.01),(.035,.28,.21),'teal',.009)

def drive_crank(api):
    cube,cyl=[api[k] for k in ['cube','cyl']]
    cyl('Crank hub',(0,0,0),.13,.17,'steel','x',24)
    cyl('Crank wheel',(0,0,0),.34,.07,'dark','x',32)
    cyl('Crank inset',(0,0,0),.27,.082,'teal','x',32)
    for side in [-1,1]:
        cube('Crank radial arm',(side*.08,.13,0),(.045,.36,.095),'steel',.012)
        cyl('Crank eccentric pin',(side*.11,.29,0),.055,.1,'edge','x',16)
    cube('Crank balance weight',(0,-.23,0),(.16,.16,.37),'dark',.03)
