"""B military art master. Blender bevel/weighted normals; runtime mesh archive + GLB."""
import bpy, math, json, base64, struct, sys
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'art/source/tactical-b';OUT.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(Path(__file__).parent))
from architectural_ao import bake as bake_architectural_ao
from tactical_b_architecture import headquarters as remake_headquarters, factory as remake_factory
from tactical_b_oilworks import station as remake_oilworks, walking_beam, drive_crank
PALETTE={'teal':'3C887A','ceramic':'ADBDB4','dark':'1D3440','steel':'697E83','edge':'C7A66C','red':'CE793E','black':'17252B','rubber':'1D2628','glass':'50AAC1','glow':'92E3E4'}
# HQ/factory master finish follows their live palette. These values are scoped
# to those two exports; legacy vehicles and oilworks keep their authored finish.
# colour, roughness, metalness, clearcoat, coat roughness, emission, intensity
B_ARCHITECTURE_FINISH={
 'ceramic':('C7C1AD',.79,.06,.03,.43,None,0),
 'teal':('237C70',.48,.23,.24,.43,None,0),
 'dark':('162E3B',.48,.23,.24,.43,None,0),
 'steel':('455969',.38,.70,0,0,None,0),
 'edge':('C99A47',.63,.56,0,0,None,0),
 'red':('C27B38',.67,.12,.24,.43,None,0),
 'black':('111E29',.67,.25,0,0,None,0),
 'rubber':('172124',.94,0,0,0,None,0),
 'glass':('258DA8',.23,.30,1,0,'08758E',.32),
 'glow':('62D9EF',.28,0,0,0,'20BDE8',1.25),
}
def linear_rgb(color):
 rgb=tuple(int(color[i:i+2],16)/255 for i in (0,2,4))
 return tuple(c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in rgb)
mats={};archive={};lodArchive={};DETAIL=2
for key,color in PALETTE.items():
 m=bpy.data.materials.new(key);m.diffuse_color=tuple(int(color[i:i+2],16)/255 for i in (0,2,4))+(1,);m.use_nodes=True
 bs=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None) or m.node_tree.nodes.new('ShaderNodeBsdfPrincipled');bs.inputs['Base Color'].default_value=m.diffuse_color;bs.inputs['Roughness'].default_value=.55;bs.inputs['Metallic'].default_value=.25
 mats[key]=m
parts=[]
def cube(name,p,s,mat='teal',bevel=.045,rot=(0,0,0)):
 bpy.ops.mesh.primitive_cube_add(size=1,location=(p[0],p[2],p[1]),rotation=(rot[0],rot[2],rot[1]));o=bpy.context.object;o.name=name;o.dimensions=(s[0],s[2],s[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);return finish(o,mat,bevel)
def finish(o,mat,bevel=0):
 o.data.materials.append(mats[mat]);
 # Cylindrical service fittings already have smooth silhouettes; bevel rings
 # on every tool and ladder tube add cost without changing the RTS outline.
 if o.name.startswith(('Workshop fan','Roof access ladder','Hung service tool','Spare transmission','Motor cooling')):bevel=0
 if DETAIL==1 and o.name.startswith(('Assembly maintenance','Bench cabinet','Workshop tool','Tool head','Service task')):bevel=0
 # Small headquarters fittings keep their silhouette at strategic distance.
 if DETAIL==1 and o.name.startswith(('Satellite rear','Entry wall lamp','Entry canopy','Wing sloped concrete crown','Loading bay caution stripe','Access cover marking')):bevel=0
 # At strategic distance retain the crane's complete assembly, but stop spending
 # bevel rings on its sub-pixel rails, cables and fittings. Close view keeps them.
 if DETAIL==1 and o.name.startswith(('Crane','Roof panel lifting','Access cover hinge','Cooling angled','Factory base scuff','Conduit isolation','Raised shutter lamella','Roof service panel shadow','Roof removable jade panel','Roof edge inspection strip','Cooling armored frame','Loading door runner','Shutter motor cover','Factory chimney','Factory fluted stack','Stack lower collar','Chimney top rim','Chimney dark mouth','Side supply conduit','Supply conduit bracket')):bevel=0
 if bevel:
  b=o.modifiers.new('Machined bevel','BEVEL');b.width=bevel;b.segments=DETAIL;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=b.name)
 for face in o.data.polygons:face.use_smooth=True
 n=o.modifiers.new('Weighted panel normals','WEIGHTED_NORMAL');n.keep_sharp=True;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=n.name)
 parts.append((o,mat));return o
def cyl(name,p,r,h,mat='steel',axis='y',vertices=16):
 if DETAIL==1:vertices=min(vertices,16)
 bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=r,depth=h,location=(p[0],p[2],p[1]));o=bpy.context.object;o.name=name
 if axis=='x':o.rotation_euler[1]=math.pi/2
 if axis=='z':o.rotation_euler[0]=math.pi/2
 return finish(o,mat,.008)
def shell(name,rings,mat='teal',z=0):
 # Faceted chamfered hull with intentionally planar armour panels.
 verts=[]
 for y,x,d,c in rings:
  for px,pz in [(x,d-c),(x-c,d),(-x+c,d),(-x,d-c),(-x,-d+c),(-x+c,-d),(x-c,-d),(x,-d+c)]:verts.append((px,pz+z,y))
 faces=[tuple(range(7,-1,-1)),tuple(range((len(rings)-1)*8,len(rings)*8))]
 for row in range(len(rings)-1):
  for j in range(8):faces.append((row*8+j,row*8+(j+1)%8,(row+1)*8+(j+1)%8,(row+1)*8+j))
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update();o=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(o);return finish(o,mat,.025)
def louvers(x,y,z,side=False):
 for j in range(5):cube('Cooling fins',(x,y+j*.105,z),(.045,.055,.72) if side else (.7,.045,.045),'steel',.008)
def windows(x,y,z,width=1.8):
 cube('Window recess',(x,y,z),(width,.43,.085),'black',.025)
 for j in range(5):cube('Glazing',(x+(j-2)*width/5,y,z+.05),(width/6,.29,.06),'glass',.015)
def beam(name,a,b,r,mat='steel'):
 start=Vector((a[0],a[2],a[1]));end=Vector((b[0],b[2],b[1]));delta=end-start
 bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=r,depth=delta.length,location=(start+end)/2);o=bpy.context.object;o.name=name;o.rotation_euler=delta.to_track_quat('Z','Y').to_euler();return finish(o,mat,.004)
def equipment(name,p,s=(.38,.48,.4)):
 cube(name,p,s,'teal',.03)
 for j in range(3):cube(name+' vent',(p[0],p[1]+(j-1)*.09,p[2]+s[2]/2+.012),(s[0]*.65,.035,.025),'dark',.005)
 cube(name+' service latch',(p[0]+s[0]*.3,p[1],p[2]+s[2]/2+.03),(.035,.09,.02),'edge',.003)
def architectural_finish(kind):
 if kind not in ['hq','factory','repair_bay','extractor']:return
 if kind=='hq':
  # Ivory structural piers divide a deep teal command facade into readable bays.
  for side in [-1,1]:
   for z in [-1.21,-.52,.17,.86]:
    cube('Command structural pier',(side*1.63,1.02,z),(.22,1.15,.14),'ceramic',.02)
    cube('Pier inset',(side*1.755,1.03,z),(.035,.66,.07),'dark',.005)
   cube('Wing roof fascia',(side*1.72,1.7,-.15),(.4,.17,2.48),'ceramic',.025)
   cube('Wing teal stripe',(side*1.73,1.79,-.15),(.22,.025,2.19),'teal',.006)
   for z in [-1.08,-.21,.66]:cube('Wing inspection cover',(side*1.76,1.81,z),(.18,.022,.42),'steel',.01)
   for j in range(3):cube('Command vertical rib',(side*1.02,2.14,-.86+j*.79),(.13,.77,.13),'ceramic',.015)
   beam('Conduit rise',(side*1.99,.5,-1.22),(side*1.99,1.25,-1.22),.035)
   beam('Conduit return',(side*1.99,1.25,-1.22),(side*1.99,1.25,.82),.035)
   equipment('Perimeter utility box',(side*2.06,.68,.82),(.4,.58,.54))
  cube('Roof communications deck',(-.46,2.93,.13),(1.2,.19,1.2),'ceramic',.035)
  cyl('Dish plinth',(-.46,3.16,.13),.2,.4,'steel')
  # Parabolic reflector, separate rim and feed create a clear roof silhouette.
  verts=[];faces=[];cx,cz=-.46,.13
  for ring in range(9):
   r=ring/8*.59
   for j in range(24):
    a=j*math.tau/24;verts.append((cx+r*math.cos(a),cz+r*math.sin(a),3.35+r*r*.55))
  for ring in range(8):
   for j in range(24):faces.append((ring*24+j,(ring+1)*24+j,(ring+1)*24+(j+1)%24,ring*24+(j+1)%24))
  mesh=bpy.data.meshes.new('Command satellite dish');mesh.from_pydata(verts,[],faces);mesh.update();o=bpy.data.objects.new('Command satellite dish',mesh);bpy.context.collection.objects.link(o);finish(o,'ceramic')
  beam('Dish feed',(-.46,3.35,.13),(-.46,3.94,.13),.03,'dark')
  for j in range(3):
   a=j*math.tau/3;beam('Feed strut',(-.46+math.cos(a)*.5,3.52,.13+math.sin(a)*.5),(-.46,3.94,.13),.015)
  for x,h in [(.84,1.21),(1.09,.83)]:
   cyl('Communications antenna',(x,2.87+h/2,-.87),.027,h,'steel');cyl('Antenna base',(x,2.93,-.87),.09,.17,'dark');cyl('Antenna beacon',(x,2.87+h,-.87),.045,.09,'glow')
  cube('Command crest backing',(0,2.05,1.09),(.48,.49,.035),'ceramic',.02)
  cube('Command crest',(0,2.05,1.115),(.2,.29,.022),'teal',.004,rot=(0,0,.65))
  for z in [-1.42,-.83,-.24]:equipment('Roof power module',(-1.18,1.97,z),(.42,.34,.43))
 elif kind in ['factory','repair_bay']:
  for side in [-1,1]:
   for j in range(5):
    z=-1.43+j*.68
    cube('Workshop wall pier',(side*2.025,1.17,z),(.11,1.23,.10),'dark',.012)
    cube('Workshop inset panel',(side*2.085,1.25,z),(.035,.55,.46),'teal',.01)
    cube('Panel service marking',(side*2.109,1.2,z),(.013,.035,.26),'edge',.003)
   cube('Orange gantry rail',(side*1.56,2.70,-.03),(.16,.23,3.59),'red',.025)
   for z in [-1.55,1.48]:cube('Gantry support',(side*1.56,2.47,z),(.15,.51,.16),'steel',.015)
   beam('Factory side plumbing',(side*2.15,.64,-1.57),(side*2.15,.64,1.25),.045)
   for z in [-1.46,1.18]:beam('Pipe elbow',(side*2.15,.64,z),(side*2.15,1.17,z),.045)
   equipment('Factory service cabinet',(side*1.9,.8,1.97),(.52,.65,.37))
  cube('Travelling crane bridge',(0,2.88,-.55),(3.3,.25,.26),'red',.03)
  cube('Crane carriage',(.39,3.07,-.55),(.65,.18,.43),'dark',.035)
  beam('Crane lift cable',(.39,2.8,-.55),(.39,1.73,-.55),.018,'steel');cube('Crane hook',(.39,1.72,-.55),(.16,.18,.12),'edge',.015)
  for j in range(8):cube('Roof ventilation bank',(-.45+j*.13,2.51,-1.15),(.055,.08,.48),'steel',.006)
  cube('Production sign',(0,2.13,1.92),(.7,.17,.035),'dark',.005)
  for j in range(3):cube('Production sign light',((j-1)*.18,2.13,1.947),(.11,.08,.015),'glow',.003)
  for side in [-1,1]:
   for z in [-1.3,-.7,-.1,.5]:cube('Roof tie bolt',(side*1.99,2.255,z),(.06,.04,.06),'edge',.006)
 else:
  for side in [-1,1]:
   cube('Oil service housing',(side*.98,.56,.82),(.48,.27,.4),'ceramic',.03)
   for j in range(4):cube('Oil motor cooling',(side*.98,.73,.69+j*.09),(.33,.045,.035),'dark',.006)
   beam('Oil return pipe',(side,.52,-.7),(side,.52,.66),.05)
   cyl('Tank valve',(side,.76,-.72),.09,.08,'edge')
  cube('Pump service panel',(0,.99,.56),(.4,.25,.08),'dark',.025)
  for x in [-.12,.12]:cube('Pump status indicator',(x,1.04,.61),(.06,.075,.025),'glow',.006)
def make(kind):
 global parts
 # Only the newly rebuilt command and production architecture uses the warmer
 # B master finish. Reset material datablocks on every asset so incremental
 # exports do not leak this palette into unrelated vehicles or oil equipment.
 for key,material in mats.items():
  authored=kind in ['hq','factory']
  color,roughness,metalness,coat,coat_roughness,emission,intensity=B_ARCHITECTURE_FINISH[key] if authored else (PALETTE[key],.55,.25,0,.03,None,0)
  rgb=tuple(int(color[i:i+2],16)/255 for i in (0,2,4))
  # Three.Color.set(hex) converts authored sRGB paint to linear. Matching that
  # conversion keeps these editable source masters equal to their live finish.
  if authored:rgb=linear_rgb(color)
  rgba=rgb+(1,)
  material.diffuse_color=rgba
  bs=next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
  bs.inputs['Base Color'].default_value=rgba
  bs.inputs['Roughness'].default_value=roughness
  bs.inputs['Metallic'].default_value=metalness
  bs.inputs['Coat Weight'].default_value=coat
  bs.inputs['Coat Roughness'].default_value=coat_roughness
  bs.inputs['Emission Color'].default_value=(*linear_rgb(emission),1) if emission else (0,0,0,1)
  bs.inputs['Emission Strength'].default_value=intensity
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);parts=[]
 if kind=='hq':
  remake_headquarters(globals())
 elif kind=='factory':
  remake_factory(globals())
 elif kind=='repair_bay':
  for s in [-1,1]:
   cube('Armoured side hall',(s*1.67,1.25,-.16),(.66,1.55,3.5),'ceramic',.07)
   cube('Roof shoulder',(s*1.67,2.12,-.16),(.75,.22,3.75),'ceramic',.055)
   cube('Loading pillar',(s*1.45,1.24,1.68),(.34,1.56,.42),'red',.045)
   cube('Signal strip',(s*1.45,1.58,1.91),(.11,.45,.05),'glow',.01)
   louvers(s*2.015,.85,-.7,True)
   cyl('Exhaust stack',(s*1.52,2.73,-1.36),.16,1.02)
   cyl('Stack cap',(s*1.52,3.24,-1.36),.24,.14,'dark')
  cube('Rear enclosure',(0,1.15,-1.74),(2.7,1.42,.2),'dark')
  cube('Workshop roof',(0,2.14,-.16),(2.7,.17,3.52),'dark')
  for s in [-1,1]:cube('Roof slope',(s*.73,2.36,-.16),(1.54,.18,3.57),'teal',.05,rot=(0,0,-s*.15))
  for j in range(5):cube('Skylight frame',((j-2)*.47,2.49,-.3),(.37,.055,1.71),'ceramic',.01);cube('Skylight',((j-2)*.47,2.53,-.3),(.23,.045,1.47),'glass',.01)
  cube('Loading header',(0,1.98,1.74),(2.66,.25,.26),'red',.045)
  cube('Interior lamp',(0,1.76,1.62),(2.08,.07,.065),'glow',.01)
  for s in [-1,1]:
   cube('Assembly track',(s*.73,.51,.5),(.13,.07,3.0),'steel',.015)
   for j in range(5):cube('Loading marker',(s*1.15,.5,1.3+j*.22),(.17,.025,.09),'edge',.005,rot=(0,.5,0))
 elif kind=='extractor':
  remake_oilworks(globals())
 elif kind=='extractor_beam':walking_beam(globals())
 elif kind=='extractor_crank':drive_crank(globals())
 elif kind=='airfield':
  cube('Landing pad',(0,.49,0),(4.6,.15,4.6),'dark',.1)
  for s in [-1,1]:cube('Pad marking',(s*.43,.58,0),(.09,.03,1.6),'ceramic',.008)
  cube('Pad marking',(0,.58,0),(.85,.03,.09),'ceramic',.008)
  cube('Control tower',(-1.65,1.11,-1.5),(1.08,1.22,1.1),'teal',.09)
  cube('Observation deck',(-1.65,1.83,-1.5),(1.14,.3,1.16),'glass',.045)
  cube('Tower roof',(-1.65,2.06,-1.5),(1.44,.14,1.4),'ceramic')
  for x in [-2,2]:
   for z in [-2,2]:cyl('Pad lamp',(x,.63,z),.06,.09,'glow')
 elif kind in ['turret','aa_tower','artillery_tower','lab']:
  if kind=='lab':
   shell('Laboratory bunker',[(.43,1.88,1.75,.18),(1.45,1.67,1.53,.22)])
   cube('Lab roof',(0,1.59,-.07),(3.94,.19,3.65),'ceramic',.075);windows(0,1.04,1.58,1.8)
   for s in [-1,1]:cube('Reactor equipment',(s*1.43,1.89,-.35),(.47,.45,1.63),'dark',.04)
  else:
   cyl('Defence bearing',(0,.7,0),.75,.52,'teal',vertices=12);cyl('Armour collar',(0,1.02,0),.64,.12,'ceramic')
   for s in [-1,1]:cube('Anchored buttress',(s*.75,.7,0),(.24,.41,1.03),'dark')
 elif kind.endswith('_hull'):
  role=kind[:-5];length=3.6 if role=='artillery' else 3.15
  shell('Hull glacis',[(.71,.91,length*.38,.24),(1.08,1.15,length*.48,.24),(1.26,.86,length*.37,.22)])
  for s in [-1,1]:
   for j in range(4):cube('Side skirt',(s*1.38,.98,-.93+j*.6),(.22,.32,.52),'teal',.02)
   cube('Fender',(s*1.19,1.12,0),(.29,.12,length*.88),'ceramic',.025)
   cube('Headlight recess',(s*.72,1.14,length*.41),(.31,.18,.08),'dark',.025)
   cube('Headlight',(s*.72,1.15,length*.43),(.17,.065,.04),'glow',.008)
   cube('Rear stripe',(s*.69,1.28,-.81),(.17,.035,.38),'red',.008)
   cyl('Tow eye',(s*.72,.85,length*.47),.075,.045,'steel','z',12)
  for j in range(6):cube('Engine grille',(0,1.27,-.55-j*.095),(.62,.035,.045),'dark',.005)
  if role in ['scout','builder','engineer','miner']:
   shell('Sloped driving cabin',[(1.27,.58,.67,.16),(1.83,.46,.48,.14)],'ceramic',.32)
   windows(0,1.59,.86,.88)
 elif kind=='tank_turret':
  cyl('Turret ring',(0,.02,0),.61,.12,'dark')
  shell('Cast angular turret',[(.07,.88,.75,.27),(.43,.69,.61,.22),(.57,.48,.46,.16)])
  for s in [-1,1]:
   for j in range(3):cube('Reactive cheek',(s*.78,.26,-.4+j*.32),(.17,.26,.25),'ceramic',.025)
   cube('Turret marking',(s*.39,.59,-.01),(.12,.035,.6),'red',.008)
  cyl('Commander hatch',(-.19,.59,-.12),.22,.075,'dark')
  cube('Optics',(.3,.63,.17),(.32,.14,.28),'dark',.025);cube('Lens',(.3,.66,.32),(.22,.07,.025),'glass',.005)
  cube('Rear bustle',(0,.24,-.81),(1.08,.3,.37),'dark',.035)
 if kind not in ['hq','factory','extractor']:architectural_finish(kind)
 export(kind)
def export(kind):
 payload=[]
 ao=bake_architectural_ao(parts) if kind in ['hq','factory','extractor','extractor_beam','extractor_crank'] else {}
 for o,mat in parts:
  o.data.calc_loop_triangles();o.data.update();normal_matrix=o.matrix_world.to_3x3().inverted().transposed();p=[];n=[];colors=[]
  for tri in o.data.loop_triangles:
   # Blender coordinates -> Three coordinates, preserving handedness (negate z).
   for idx in reversed(tri.loops):
    loop=o.data.loops[idx];v=o.matrix_world@o.data.vertices[loop.vertex_index].co;normal=normal_matrix@o.data.corner_normals[idx].vector
    p.extend([round(v.x,5),round(v.z,5),round(v.y,5)]);n.extend([round(normal.x,5),round(normal.z,5),round(normal.y,5)])
    if o.name in ao:colors.append(round(ao[o.name][idx],4))
  payload.append({'name':o.name,'material':mat,'positions':p,'normals':n,**({'ao':colors} if colors else {})})
 if DETAIL==1:
  lodArchive[kind]=payload;return
 archive[kind]=payload
 bpy.ops.wm.save_as_mainfile(filepath=str(OUT/(kind+'.blend')))
 if kind in ['hq','factory']:
  # glTF cannot retain the editable legacy MixRGB base-paint × AO graph. Export
  # the exact product as linear vertex colour instead; the saved .blend keeps
  # its separate paint and baked AO so it remains straightforward to edit.
  for obj,_ in parts:
   material=obj.data.materials[0];paint=material.diffuse_color
   layer=obj.data.color_attributes.get('ArchitecturalAO')
   if layer is None:continue
   for corner in layer.data:
    ao=corner.color[0];corner.color=(paint[0]*ao,paint[1]*ao,paint[2]*ao,1)
   nodes=material.node_tree.nodes;links=material.node_tree.links
   bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
   for link in list(bs.inputs['Base Color'].links):links.remove(link)
   bs.inputs['Base Color'].default_value=(1,1,1,1)
   color=next(n for n in nodes if n.type=='VERTEX_COLOR');links.new(color.outputs['Color'],bs.inputs['Base Color'])
 bpy.ops.export_scene.gltf(filepath=str(OUT/(kind+'.glb')),export_format='GLB',export_yup=True)
KINDS=['hq','factory','extractor','extractor_beam','extractor_crank','airfield','lab','repair_bay','turret','aa_tower','artillery_tower','tank_hull','scout_hull','builder_hull','engineer_hull','miner_hull','artillery_hull','antiair_hull','flamer_hull','tank_turret']
# Incremental authoring preserves unrelated encoded meshes exactly.
existing={}
if '--only' in sys.argv:
 KINDS=sys.argv[sys.argv.index('--only')+1:]
 source=(ROOT/'web-art-lab/src/art/tactical-b-data.js').read_text()
 existing=json.loads(source.split('export default decodeMeshArchive(',1)[1].rsplit(');',1)[0])
for kind in KINDS:make(kind)
DETAIL=1
for kind in KINDS:make(kind)
for kind in KINDS:
 assert len(archive[kind])==len(lodArchive[kind])
 for detailed,lean in zip(archive[kind],lodArchive[kind]):
  detailed['lodPositions']=lean['positions'];detailed['lodNormals']=lean['normals']
  if 'ao' in lean:detailed['lodAo']=lean['ao']
for parts in archive.values():
 for part in parts:
  for key in ['ao','lodAo']:
   if key in part:part[key]=base64.b64encode(bytes(round(v*255) for v in part[key])).decode('ascii')
  for key in ['positions','normals','lodPositions','lodNormals']:
   scale=32767 if 'normal' in key.lower() else 4096
   values=[round(v*scale) for v in part[key]]
   assert all(-32768<=v<=32767 for v in values),key
   part[key]=base64.b64encode(struct.pack('<%dh'%len(values),*values)).decode('ascii')
(ROOT/'web-art-lab/src/art/tactical-b-data.js').write_text("import {decodeMeshArchive} from './decode-mesh-archive.js';\nexport default decodeMeshArchive("+json.dumps({**existing,**archive},separators=(',',':'))+');\n')
print('TACTICAL B BUILT',len(archive),'with authored tactical LODs')
