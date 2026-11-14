"""Hand-composed B command centre and industrial hall, within existing footprints.
Helpers use Three-style coordinates (x, height, z). All visible recesses have
actual backing geometry; roof service equipment is composed for the RTS camera.
"""
import math

def headquarters(api):
 cube,cyl,beam,shell,equipment=[api[k] for k in ['cube','cyl','beam','shell','equipment']]
 # The command centre is a continuous architectural compound, rather than
 # three stacked painted blocks. Broad concrete shoulders support inset jade
 # offices and the tall observation deck; their setbacks are visible in play.
 cube('Foundation shadow course',(0,.36,-.06),(4.78,.18,4.62),'dark',.075)
 cube('Concrete ground floor',(0,.83,-.12),(4.48,.84,4.02),'ceramic',.10)
 cube('Ground floor inset belt',(0,.48,-.12),(4.57,.10,4.10),'dark',.025)
 for side in [-1,1]:
  x=side*1.67;roof=2.26 if side<0 else 2.10
  # Unequal low wings fill the existing slab. At field-camera distance their
  # broad roof tiers read as a compound around the central observation tower.
  cube('Armoured office wing',(x,(roof+.51)/2,-.10),(1.33,roof-.51,4.12),'ceramic',.10)
  cube('Wing outer inset jade facade',(side*2.35,1.28,-.10),(.055,1.30,3.66),'teal',.025)
  cube('Wing cornice shadow',(x,roof-.16,-.10),(1.45,.12,4.31),'dark',.04)
  crown=shell('Wing sloped concrete crown',[(roof-.115,.765,2.18,.13),(roof+.065,.765,2.18,.13),(roof+.115,.675,2.09,.13)],'ceramic',-.10)
  crown.location.x=x
  cube('Wing inset roof',(x,roof+.125,-.13),(1.18,.045,3.83),'teal',.024)
  cube('Wing front jade fascia',(x,roof+.085,2.105),(1.11,.10,.045),'teal',.012)
  for z in [-1.48,-.46,.56,1.55]:
   cube('Office wall piers',(side*2.36,1.24,z),(.20,1.52,.25),'ceramic',.04)
   cube('Office pier foot',(side*2.39,.61,z),(.17,.24,.32),'dark',.018)
  for z in [-.96,.06,1.08]:
   cube('Office window recess',(side*2.387,1.35,z),(.043,.65,.72),'black',.018)
   cube('Office window glass',(side*2.414,1.40,z),(.025,.43,.56),'glass',.008)
   for dy in [-.29,.29]:cube('Office window lintel',(side*2.435,1.35+dy,z),(.038,.075,.81),'ceramic',.009)
   cube('Office sill shadow',(side*2.435,1.11,z),(.06,.055,.72),'dark',.008)
  # Forward wing faces remain readable from the fixed battle camera.
  cube('Front wing teal panel',(x,1.26,1.989),(1.06,1.29,.10),'teal',.04)
  cube('Front wing access door',(x,1.10,2.047),(.69,.94,.055),'dark',.025)
  cube('Door inspection slot',(x,1.42,2.087),(.47,.23,.026),'glass',.008)
  cube('Door top lintel',(x,1.87,2.10),(1.13,.19,.23),'ceramic',.035)
  cube('Door hazard sill',(x,.62,2.17),(.95,.09,.29),'edge',.012)
  # Raised side tanks with plumbing, not unconnected decorative boxes.
  cube('Wing ochre utility pod',(x,roof+.30,-.10),(.87,.35,.81),'edge',.055)
  cube('Utility pod shadow skirt',(x,roof+.16,-.10),(.93,.08,.86),'dark',.018)
  cube('Utility pod inspection lid',(x,roof+.485,-.10),(.69,.025,.58),'steel',.012)
  for j in range(3):cube('Utility pod cooling louvre',(x+(j-1)*.16,roof+.32,.322),(.055,.17,.035),'dark',.005)
  for z in [-1.48,-.90,.85]:
   cube('Roof inset maintenance cover',(x,roof+.155,z),(.89,.03,.48),'dark',.013)
   cube('Cover rim',(x,roof+.17,z),(.71,.025,.35),'ceramic',.009)
  beam('Wing conduit',(side*2.46,.75,-1.5),(side*2.46,1.77,-1.5),.027)
 # Central foyer and deep entrance: both sides and the dark vestibule are geometry.
 cube('Command foyer',(0,1.37,.82),(1.90,1.52,1.90),'ceramic',.085)
 cube('Foyer recessed jade face',(0,1.32,1.79),(1.41,1.29,.10),'teal',.03)
 cube('Entry dark vestibule',(0,1.09,1.82),(1.39,1.08,.20),'black',.025)
 for side in [-1,1]:
  cube('Entry concrete buttress',(side*.83,1.24,1.88),(.28,1.46,.57),'ceramic',.035)
  cube('Entry armoured jamb',(side*.63,1.15,2.035),(.14,1.02,.17),'dark',.02)
  cube('Door leaf',(side*.286,1.10,1.92),(.55,.92,.05),'teal',.018)
  cube('Door inset seam',(side*.286,1.12,1.956),(.36,.025,.017),'steel',.002)
 cube('Entry heavy hood',(0,2.02,1.88),(2.13,.34,.85),'ceramic',.065)
 cube('Entry hood inset',(0,2.20,1.97),(1.69,.06,.56),'teal',.022)
 cube('Entry glow light',(0,1.82,2.316),(1.12,.055,.026),'glow',.003)
 cube('Entry plaque backing',(0,1.98,2.32),(.84,.15,.027),'dark',.006)
 # Recessed framed lamps and an articulated hood give the public entry a
 # useful silhouette. They remain within the original foundation footprint.
 for side in [-1,1]:
  cube('Entry wall lamp casing',(side*.96,1.51,2.18),(.15,.35,.16),'dark',.024)
  cube('Entry wall lamp diffuser',(side*.96,1.51,2.274),(.095,.23,.025),'glow',.008)
  cube('Entry canopy underside rib',(side*.67,1.86,2.12),(.055,.09,.48),'steel',.009)
 for j in range(4):cube('Entry canopy roof seam',((j-1.5)*.39,2.241,1.98),(.022,.018,.44),'dark',.004)

 for j in range(4):cube('Wide entrance stairs',(0,.60-j*.065,1.99+j*.12),(1.90,.13,.25),'ceramic',.02)
 # Central command deck: ivory piers, continuous glazing, a stepped armoured crown.
 shell('Tower chamfered core',[(1.68,1.07,1.04,.17),(3.34,1.00,.99,.16)],'teal',-.39)
 cube('Tower bottom collar',(0,2.04,-.39),(2.43,.25,2.40),'ceramic',.07)
 cube('Tower lower front inset',(0,2.50,.72),(1.46,.66,.08),'teal',.035)
 cube('Tower observation band',(0,3.05,-.39),(2.20,.54,2.16),'black',.045)
 for side in [-1,1]:
  for z in [-1.22,-.39,.43]:
   cube('Tower side glazing',(side*1.114,3.07,z),(.037,.34,.61),'glass',.009)
  for x in [-.68,0,.68]:cube('Tower front glazing',(x,3.07,.705),(.52,.33,.04),'glass',.012)
  for z in [-1.19,-.36,.47]:
   cube('Tall concrete pier',(side*1.15,2.68,z),(.26,1.44,.24),'ceramic',.04)
   cube('Pier cap',(side*1.16,3.40,z),(.31,.17,.29),'ceramic',.025)
   cube('Pier shadow insert',(side*1.245,2.44,z),(.032,.48,.095),'dark',.004)
  cube('Tower front corner',(side*.92,2.66,.75),(.31,1.50,.27),'ceramic',.045)
  cube('Tower rear corner',(side*.92,2.66,-1.49),(.31,1.50,.27),'ceramic',.045)
 shell('Tower crown shadow',[(3.4,1.17,1.17,.21),(3.52,1.27,1.26,.22)],'dark',-.39)
 shell('Tower concrete crown',[(3.53,1.30,1.29,.23),(3.68,1.30,1.29,.23)],'ceramic',-.39)
 shell('Tower teal crown',[(3.68,1.27,1.26,.23),(3.79,1.27,1.26,.23),(3.91,1.14,1.13,.20)],'teal',-.39)
 cube('Crown ivory trim',(0,3.61,.910),(1.91,.075,.057),'ceramic',.01)
 cube('Recessed roof deck',(0,3.90,-.39),(1.77,.042,1.71),'dark',.025)
 # Crest is embossed geometry, with a border, shield and vertical line.
 cube('Command crest plate',(0,2.48,.81),(.70,.69,.07),'ceramic',.045)
 cube('Command crest teal',(0,2.50,.860),(.52,.51,.034),'teal',.035)
 cube('Command crest diamond',(0,2.51,.887),(.20,.20,.022),'edge',.012,rot=(0,0,math.pi/4))
 cube('Command crest stem',(0,2.36,.891),(.055,.23,.02),'edge',.005)
 # The broad satellite dish stands on the low forward wing. Its 1.90m width is
 # retained without raising the headquarters above the mobile HUD envelope;
 # the central roof stays available to the T2 observation-deck upgrade.
 cyl('Dish mount',(-1.52,3.16,1.10),.18,1.60,'steel',vertices=16)
 # Construct a tilted reflector from facets; silhouette reads as a satellite dish.
 import bpy
 from mathutils import Vector
 verts=[];faces=[];rings=8 if api['DETAIL']>1 else 6;segments=40 if api['DETAIL']>1 else 24;center=Vector((-1.52,1.10,3.95));angle=-.75
 for ring in range(rings+1):
  r=ring/rings*.95
  for j in range(segments):
   a=j*math.tau/segments;x=r*math.cos(a);y=r*math.sin(a);z=r*r*.37
   verts.append(tuple(center+Vector((x,y*math.cos(angle)-z*math.sin(angle),y*math.sin(angle)+z*math.cos(angle)))))
 for ring in range(rings):
  for j in range(segments):faces.append((ring*segments+j,(ring+1)*segments+j,(ring+1)*segments+(j+1)%segments,ring*segments+(j+1)%segments))
 me=bpy.data.meshes.new('Tilted satellite reflector');me.from_pydata(verts,[],faces);me.update();o=bpy.data.objects.new('Tilted satellite reflector',me);bpy.context.collection.objects.link(o);api['finish'](o,'ceramic')
 # The reflector's thin rolled rim and rear radial basket distinguish a
 # manufactured communications antenna from an unsupported white saucer.
 rim_vertices=[];rim_faces=[]
 for radius in [.908,.949]:
  for j in range(segments):
   a=j*math.tau/segments;xx=radius*math.cos(a);yy=radius*math.sin(a);zz=radius*radius*.37+.008
   rim_vertices.append(tuple(center+Vector((xx,yy*math.cos(angle)-zz*math.sin(angle),yy*math.sin(angle)+zz*math.cos(angle)))))
 for j in range(segments):rim_faces.append((j,(j+1)%segments,segments+(j+1)%segments,segments+j))
 me=bpy.data.meshes.new('Satellite rolled perimeter');me.from_pydata(rim_vertices,[],rim_faces);me.update()
 o=bpy.data.objects.new('Satellite rolled perimeter',me);bpy.context.collection.objects.link(o);api['finish'](o,'steel')
 for j in range(6):
  a=j*math.tau/6;r=.79;yy=r*math.sin(a);zz=r*r*.37-.034
  endpoint=center+Vector((r*math.cos(a),yy*math.cos(angle)-zz*math.sin(angle),yy*math.sin(angle)+zz*math.cos(angle)))
  beam('Satellite rear radial rib',(-1.52,3.91,1.06),(endpoint.x,endpoint.z,endpoint.y),.018,'steel')
 cyl('Satellite rear mount hub',(-1.52,3.91,1.06),.14,.13,'dark',axis='z',vertices=16)

 beam('Satellite feed',(-1.52,3.95,1.10),(-1.52,4.37,1.68),.045,'dark')
 for side in [-1,1]:beam('Satellite support',(-1.52+side*.79,4.04,1.20),(-1.52,4.37,1.68),.027,'steel')
 for x,h in [(1.00,.80)]:
  cyl('Roof antenna foot',(x,4.02,-1.05),.075,.16,'dark',vertices=12)
  cyl('Roof antenna mast',(x,4.08+h/2,-1.05),.018,h,'steel',vertices=12)
  cyl('Roof antenna indicator',(x,4.08+h,-1.05),.035,.07,'glow',vertices=12)
 for j in range(4):cube('Roof cooling fins',(.65,4.01,-.33+j*.12),(.41,.12,.055),'steel',.008)
 # A cloth standard identifies the headquarters from the normal game camera.
 # Its pole is rooted on the existing wing, with a genuinely folded silhouette.
 cyl('Command standard socket',(-2.07,2.39,-.72),.13,.20,'dark',vertices=12)
 cyl('Command standard pole',(-2.07,3.00,-.72),.032,2.20,'steel',vertices=12)
 cyl('Command standard finial',(-2.07,4.14,-.72),.065,.13,'edge',vertices=12)
 verts=[];faces=[];columns=10;rows=4
 for row in range(rows+1):
  for col in range(columns+1):
   u=col/columns;v=row/rows
   x=-2.04+u*.65;z=-.705+math.sin(u*math.pi*2.5)*.075*u
   h=4.03-v*.50-.055*u*u
   verts.append((x,z,h))
 for row in range(rows):
  for col in range(columns):
   a=row*(columns+1)+col;faces.append((a,a+columns+1,a+columns+2,a+1))
 me=bpy.data.meshes.new('Folded command banner');me.from_pydata(verts,[],faces);me.update()
 o=bpy.data.objects.new('Folded command banner',me);bpy.context.collection.objects.link(o)
 thick=o.modifiers.new('Cloth thickness','SOLIDIFY');thick.thickness=.006
 bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=thick.name);api['finish'](o,'teal')
 cube('Banner ivory diamond',(-1.71,3.765,-.705),(.16,.16,.014),'ceramic',.007,rot=(0,0,math.pi/4))
 cube('Banner diamond inset',(-1.71,3.765,-.694),(.085,.085,.012),'teal',.003,rot=(0,0,math.pi/4))
 cube('Banner crest stem',(-1.71,3.655,-.70),(.030,.13,.012),'ceramic',.003)


def factory(api):
 cube,cyl,beam,equipment=[api[k] for k in ['cube','cyl','beam','equipment']]
 cube('Hall undercroft',(0,.39,-.06),(4.23,.18,4.12),'dark',.07)
 cube('Assembly floor',(0,.53,.08),(3.7,.15,3.77),'steel',.035)
 # Clear open loading bay. The side halls carry the roof, never a filled cube.
 for side in [-1,1]:
  x=side*1.66
  cube('Concrete workshop wall',(x,1.51,-.12),(.65,1.80,3.79),'ceramic',.085)
  cube('Workshop concrete lower course',(x,.73,-.12),(.81,.27,3.93),'ceramic',.055)
  cube('Workshop inset jade cladding',(side*2.00,1.54,-.12),(.055,1.29,3.51),'teal',.025)
  for z in [-1.58,-.43,.72,1.65]:
   cube('Workshop wall column',(side*2.04,1.57,z),(.21,1.74,.27),'ceramic',.035)
   cube('Wall column foot',(side*2.08,.72,z),(.21,.22,.35),'dark',.02)
  for z in [-1.04,.12,1.24]:
   cube('Wall inset frame',(side*2.046,1.49,z),(.065,.87,.69),'dark',.025)
   cube('Workshop teal access cover',(side*2.088,1.49,z),(.035,.72,.56),'teal',.02)
   cube('Access cover marking',(side*2.111,1.43,z),(.015,.04,.35),'edge',.003)
   cube('High workshop glazing',(side*2.053,2.13,z),(.035,.26,.55),'glass',.006)
  cube('Workshop stepped cornice',(x,2.49,-.12),(.93,.25,4.07),'ceramic',.06)
  cube('Factory roof lip',(x,2.66,-.12),(.70,.10,3.83),'teal',.025)
  cube('Open bay ivory pier',(side*1.31,1.59,1.84),(.39,2.04,.43),'ceramic',.065)
  cube('Orange pier inset',(side*1.295,1.64,2.075),(.16,1.60,.060),'red',.018)
  cube('Pier metal foot',(side*1.31,.71,2.085),(.35,.28,.12),'dark',.022)
  cube('Loading jamb',(side*1.10,1.55,1.91),(.15,1.72,.32),'dark',.025)
  cube('Bay warning lamp',(side*1.31,2.03,2.128),(.09,.30,.026),'glow',.005)
  # Pipes and yellow utility lockers form a believable workshop service side.
  beam('Side supply conduit',(side*2.10,.98,-1.5),(side*2.10,.98,1.47),.034)
  for z in [-1.49,.15,1.47]:beam('Supply conduit bracket',(side*2.10,.98,z),(side*2.10,1.15,z),.022,'edge')
  cube('Ochre factory switchgear',(side*1.82,1.05,2.00),(.49,.90,.36),'edge',.045)
  cube('Switchgear inspection panel',(side*1.82,1.10,2.198),(.36,.48,.035),'dark',.014)
  cube('Switchgear warning slit',(side*1.82,1.43,2.226),(.25,.065,.018),'glow',.004)
  # Recessed heat exchanger and tilted slats replace a blank service-side panel.
  cube('Cooling louver shadow',(side*2.143,1.52,.12),(.11,.74,.67),'dark',.022)
  for j in range(6):
   cube('Cooling angled louver',(side*2.221,1.25+j*.10,.12),(.09,.055,.56),'steel',.006,rot=(0,0,side*.28))
  for z in [-.20,.44]:cube('Cooling armored frame',(side*2.230,1.52,z),(.075,.78,.065),'ceramic',.012)
  for z in [-1.04,1.24]:
   for y in [1.24,1.75]:cube('Access cover hinge',(side*2.126,y,z-.21),(.05,.075,.055),'steel',.005)
  cube('Factory base scuff rail',(side*2.105,.86,-.12),(.075,.095,3.16),'dark',.012)
  for z in [-1.21,.84]:cube('Conduit isolation valve',(side*2.144,.98,z),(.075,.18,.12),'edge',.012)
 cube('Hall back wall',(0,1.52,-1.94),(2.70,1.85,.22),'ceramic',.06)
 cube('Hall dark interior',(0,1.55,-1.78),(2.18,1.31,.05),'black',.025)
 cube('Rear workshop control cabinet',(-.78,1.08,-1.67),(.50,.91,.19),'teal',.026)
 # This broad roof is split into an assembly monitor at the rear and a lower
 # maintenance terrace at the front. It reads as a factory even before the
 # crane is visible, while the central forward deck stays available for T2/T3.
 cube('Workshop roof panel',(0,2.48,-.12),(2.73,.22,3.86),'ceramic',.055)
 cube('Roof recessed teal deck',(0,2.62,-.12),(2.48,.075,3.44),'teal',.035)
 cube('Roof service panel shadow',(0,2.670,.38),(2.19,.025,1.36),'dark',.018)
 for x in [-.70,0,.70]:
  cube('Roof removable jade panel',(x,2.702,.38),(.665,.046,1.28),'teal',.028)
  for z in [-.15,.89]:cube('Roof panel lifting tab',(x,2.741,z),(.15,.025,.06),'steel',.006)
 for side in [-1,1]:
  cube('Roof edge inspection strip',(side*1.185,2.67,.40),(.065,.035,1.40),'steel',.008)
 for side in [-1,1]:cube('Roof orange crane rail',(side*1.28,2.77,-.12),(.13,.19,3.67),'red',.025)
 cube('Roof bridge rail',(0,2.78,.89),(2.74,.18,.14),'red',.025)
 cube('Deep bay header',(0,2.37,1.91),(2.47,.31,.34),'dark',.035)
 cube('Bay concrete lintel',(0,2.54,2.045),(3.25,.32,.40),'ceramic',.06)
 cube('Orange header trim',(0,2.735,2.13),(2.80,.13,.13),'red',.018)
 cube('Manufacturing sign recess',(0,2.52,2.239),(.88,.17,.027),'dark',.006)
 for j in range(4):cube('Manufacturing sign glyph',((j-1.5)*.17,2.52,2.264),(.095,.063,.018),'edge',.003)
 cube('Interior overhead lamp',(0,2.17,1.74),(1.93,.055,.04),'glow',.008)
 # Raised shutter housing/slats remain above the clear vehicle opening.
 cube('Raised shutter roller housing',(0,2.26,1.728),(2.05,.22,.21),'steel',.032)
 for y in [2.20,2.255,2.31]:cube('Raised shutter lamella',(0,y,1.846),(1.96,.033,.03),'dark',.004)
 for side in [-1,1]:
  cube('Loading door runner',(side*1.025,1.48,1.98),(.045,1.57,.095),'steel',.008)
  cube('Shutter motor cover',(side*1.085,2.28,1.75),(.19,.27,.30),'dark',.025)
 for side in [-1,1]:
  for j in range(7):
   cube('Loading bay caution stripe',(side*.96,.625,.60+j*.21),(.12,.025,.09),'edge',.003,rot=(0,.65,0))
  cube('Production floor guide rail',(side*.68,.63,.19),(.073,.06,3.0),'dark',.01)
 # One raised monitor roof creates a recognisable industrial mass. The front
 # deck stays clear for the existing T2/T3 fabrication machinery.
 cube('Rear monitor roof base',(0,2.80,-1.12),(2.06,.34,1.22),'dark',.055)
 cube('Rear monitor teal wall',(0,3.00,-1.12),(1.95,.41,1.13),'teal',.07)
 for side in [-1,1]:
  cube('Monitor clerestory recess',(side*.993,3.06,-1.12),(.038,.25,.90),'black',.008)
  cube('Monitor clerestory glass',(side*1.018,3.07,-1.12),(.022,.17,.78),'glass',.005)
  for z in [-1.37,-1.12,-.87]:cube('Monitor window divider',(side*1.038,3.07,z),(.029,.22,.04),'ceramic',.005)
  cube('Monitor pitched roof',(side*.515,3.27,-1.12),(1.13,.17,1.33),'ceramic',.04,rot=(0,0,-side*.15))
 cube('Monitor roof ridge',(0,3.36,-1.12),(.17,.13,1.34),'dark',.024)
 cube('Monitor front jade clerestory',(0,3.025,-.553),(1.45,.26,.05),'glass',.016)
 for x in [-.52,0,.52]:cube('Monitor clerestory mullion',(x,3.025,-.518),(.072,.34,.04),'ceramic',.009)
 for side in [-1,1]:
  x=side*1.66
  cyl('Factory chimney pedestal',(x,2.86,-1.46),.25,.40,'dark',vertices=16)
  cyl('Factory fluted stack',(x,3.45,-1.46),.18,.90,'steel',vertices=20)
  cyl('Stack lower collar',(x,3.13,-1.46),.24,.12,'edge',vertices=16)
  cyl('Chimney top rim',(x,3.91,-1.46),.23,.13,'dark',vertices=20)
  cyl('Chimney dark mouth',(x,3.982,-1.46),.17,.012,'black',vertices=20)
 for j in range(3):cube('Side utility drum',(2.09,.78,-.82+j*.55),(.27,.39,.30),'dark',.025)
 # A real service bay, with the machinery kept behind the vehicle passage.
 # Large readable shapes first: bench, tool backboard and a spare drive unit.
 cube('Assembly maintenance bench',(0,.94,-1.48),(1.68,.10,.44),'steel',.018)
 for x in [-.72,.72]:
  cube('Bench cabinet',(x,.75,-1.48),(.22,.31,.38),'teal',.024)
  cube('Bench cabinet drawer',(x,.80,-1.238),(.15,.10,.025),'dark',.006)
 cube('Workshop tool backboard',(.20,1.56,-1.70),(1.06,.66,.055),'steel',.02)
 for x in [-.20,.10,.40,.63]:
  beam('Hung service tool',(x,1.37,-1.658),(x,1.71,-1.658),.022,'edge')
  cube('Tool head',(x,1.70,-1.647),(.105,.07,.038),'steel',.006)
 cyl('Spare transmission motor',(.29,1.115,-1.46),.13,.35,'dark',axis='x',vertices=20)
 for x in [.15,.28,.41]:cyl('Motor cooling collar',(x,1.115,-1.46),.16,.032,'steel',axis='x',vertices=20)
 cube('Service task lamp',(.45,1.97,-1.61),(.62,.065,.11),'glow',.009)
 # External cooling fan has a recessed dark throat and broad angled vanes;
 # unlike painted stripes, its depth remains visible in the tactical camera.
 for side in [-1,1]:
  cyl('Workshop fan armored housing',(side*2.15,1.52,-1.04),.30,.10,'steel',axis='x',vertices=24)
  cyl('Workshop fan dark throat',(side*2.207,1.52,-1.04),.24,.018,'black',axis='x',vertices=24)
  for j in range(5):
   angle=j*math.pi*2/5
   cube('Workshop fan blade',(side*2.222,1.52+math.cos(angle)*.115,-1.04+math.sin(angle)*.115),(.026,.225,.065),'steel',.005,rot=(angle,0,0))
  cyl('Workshop fan hub',(side*2.240,1.52,-1.04),.075,.038,'edge',axis='x',vertices=16)
 # Rear roof access has actual stiles/rungs rather than a texture silhouette.
 for x in [.69,1.11]:beam('Roof access ladder stile',(x,.70,-2.105),(x,2.80,-2.105),.027,'steel')
 for j in range(8):beam('Roof access ladder rung',(.69,.82+j*.25,-2.105),(1.11,.82+j*.25,-2.105),.020,'edge')
 # Large utility equipment replaces tiny roof clutter. The yellow casings,
 # dark grille and joined conduit remain legible at the battle camera scale.
 for side in [-1,1]:
  cube('Roof ochre cooling pod',(side*1.65,2.90,1.80),(.64,.43,.50),'edge',.055)
  cube('Roof cooling pod dark plinth',(side*1.65,2.72,1.80),(.71,.12,.56),'dark',.024)
  cube('Roof pod inspection lid',(side*1.65,3.13,1.80),(.48,.028,.34),'steel',.012)
  for j in range(3):cube('Roof pod grille',(side*1.65+(j-1)*.15,2.96,2.062),(.055,.22,.030),'dark',.004)
 # The roof carries a recognisable rail crane: columns, diagonal braces, hoist
 # drum and suspended hook. Its runway ends behind z=-.2; the independent
 # upgrade gantry and advanced fabricator occupy the forward roof instead.
 for side in [-1,1]:
  for z in [-1.70,-.43]:
   cube('Crane support shoe',(side*1.54,2.78,z),(.34,.14,.34),'dark',.025)
   cube('Crane orange stanchion',(side*1.54,3.38,z),(.21,1.14,.22),'red',.028)
   beam('Crane knee brace',(side*1.54,3.42,z),(side*1.18,3.99,z),.066,'steel')
  cube('Crane raised runway',(side*1.54,4.04,-1.065),(.26,.24,1.71),'red',.035)
  cube('Crane steel rail',(side*1.54,4.18,-1.065),(.095,.055,1.65),'steel',.008)
 cube('Crane transverse bridge',(0,4.28,-.38),(3.48,.35,.36),'red',.045)
 cube('Crane bridge dark web',(0,4.29,-.174),(3.05,.15,.04),'dark',.006)
 # Exposed bridge lattice makes the hoist a manufactured gantry at field scale.
 for j in range(6):
  x=-1.38+j*.46
  beam('Crane bridge diagonal web',(x,4.19,-.139),(x+.38,4.39,-.139),.022,'steel')
 for x in [-1.35,1.35]:cube('Crane bridge end bracket',(x,4.28,-.132),(.14,.24,.05),'edge',.012)
 for side in [-1,1]:
  cyl('Crane rail wheels',(side*1.54,4.20,-.38),.14,.25,'dark',axis='z',vertices=12)
 cube('Crane trolley',(.45,4.49,-.38),(.76,.18,.51),'dark',.045)
 cyl('Crane winding drum',(.45,4.60,-.38),.145,.49,'steel',axis='x',vertices=16)
 for x in [.205,.695]:cyl('Crane drum cheek',(x,4.60,-.38),.17,.04,'edge',axis='x',vertices=12)
 for x in [.34,.56]:beam('Crane suspended cable',(x,4.12,-.31),(x,3.47,-.31),.018,'steel')
 cube('Crane pulley block',(.45,3.46,-.31),(.30,.24,.18),'edge',.03)
 beam('Crane hook shank',(.45,3.33,-.31),(.45,3.21,-.31),.028,'steel')
 beam('Crane hook return',(.45,3.21,-.31),(.56,3.20,-.31),.028,'steel')
 beam('Crane hook tip',(.56,3.20,-.31),(.60,3.29,-.31),.026,'steel')
