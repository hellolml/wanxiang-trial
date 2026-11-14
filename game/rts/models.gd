extends RefCounted
## Shared baked meshes: each color is one surface, instead of one draw node per part.
var cache: Dictionary = {}
var materials: Dictionary = {}
var parts: Dictionary = {}
var scenes: Dictionary = {}
var team_materials: Dictionary = {}
const JADE = "53bfc2"
const RED = "de7266"
const STONE = "d4c9a7"
const GOLD = "c8a267"
const DARK = "233e4c"

func mat(hex: String) -> StandardMaterial3D:
	if materials.has(hex): return materials[hex]
	var m:=StandardMaterial3D.new();m.albedo_color=Color(hex);m.roughness=.65
	if hex==GOLD: m.metallic=.55;m.roughness=.4
	if hex in [JADE,RED,"83eaf1"]: m.emission_enabled=true;m.emission=Color(hex);m.emission_energy_multiplier=.25
	materials[hex]=m;return m

func part(mesh: Mesh, color: String, pos: Vector3, rotation:=Vector3.ZERO) -> void:
	if not parts.has(color): parts[color]=[]
	parts[color].append([mesh,Transform3D(Basis.from_euler(rotation),pos)])

func box(pos: Vector3, size: Vector3, color: String, rotation:=Vector3.ZERO) -> void:
	var mesh:=BoxMesh.new();mesh.size=size;part(mesh,color,pos,rotation)

func cylinder(pos: Vector3, bottom: float, top: float, height: float, color: String, sides:=12, rotation:=Vector3.ZERO) -> void:
	var mesh:=CylinderMesh.new();mesh.bottom_radius=bottom;mesh.top_radius=top;mesh.height=height;mesh.radial_segments=sides;mesh.rings=1;part(mesh,color,pos,rotation)

func orb(pos: Vector3, size: float, color: String) -> void:
	var mesh:=SphereMesh.new();mesh.radius=size;mesh.height=size*2;mesh.radial_segments=12;mesh.rings=6;part(mesh,color,pos)

func bake() -> ArrayMesh:
	var result:=ArrayMesh.new()
	for color in parts:
		var surface:=SurfaceTool.new();surface.begin(Mesh.PRIMITIVE_TRIANGLES)
		for entry in parts[color]: surface.append_from(entry[0],0,entry[1])
		surface.set_material(mat(color));surface.commit(result)
	parts.clear();return result

func make(kind: String, team: int, detailed:=false) -> Node3D:
	if preload("res://rts/catalog.gd").UNITS.has(kind):return legion_unit(kind,team,detailed)
	var asset_paths: Dictionary={"hq":"courtyard-v018/env_gate", "barracks":"courtyard-v018/env_pavilion", "factory":"courtyard-v018/env_workshop", "commander":"hair-v017/char_pan"}
	if asset_paths.has(kind):
		var path: String="res://assets/models/"+asset_paths[kind]+".glb"
		if not scenes.has(path):scenes[path]=load(path)
		var root:=Node3D.new()
		var asset: Node3D=scenes[path].instantiate()
		root.add_child(asset)
		if kind=="commander":
			for animator in asset.find_children("*","AnimationPlayer",true,false):
				var clips: Dictionary={}
				for clip in animator.get_animation_list():
					var short_name: String=String(clip).replace("|","/").get_file().to_lower()
					if short_name in ["idle","run"]:clips[short_name]=clip
				root.set_meta("animator",animator);root.set_meta("clips",clips)
				break
		var bounds:=asset_bounds(asset,Transform3D.IDENTITY)
		var radius: float={"hq":3.7,"barracks":2.6,"factory":3.1,"commander":.8}[kind]
		var factor:=radius*1.9/maxf(bounds.size.x,bounds.size.z)
		if kind=="commander":factor=2.7/maxf(bounds.size.y,.01)
		asset.scale=Vector3.ONE*factor
		asset.position=Vector3(-(bounds.position.x+bounds.size.x*.5),-bounds.position.y,-(bounds.position.z+bounds.size.z*.5))*factor
		# A persistent team-colored foundation distinguishes reused architecture at RTS zoom.
		var torus:=TorusMesh.new();torus.inner_radius=radius+.02;torus.outer_radius=radius+.13;torus.rings=32;torus.ring_segments=6
		part(torus,preload("res://rts/catalog.gd").squad_color(team).to_html(false),Vector3(0,.09,0))
		var rim:=MeshInstance3D.new();rim.mesh=bake();root.add_child(rim)
		if kind in ["hq","factory"]:root.rotation.y=PI
		return root

	var key:=kind+str(team)
	var root:=Node3D.new()
	if not cache.has(key):
		var color:=preload("res://rts/catalog.gd").squad_color(team).to_html(false)
		if kind in ["hq","relay","refinery","barracks","factory","turret","lab"]: building(kind,color)
		else: unit(kind,color)
		cache[key]=bake()
	var model:=MeshInstance3D.new();model.mesh=cache[key];root.add_child(model)
	return root

func legion_unit(kind: String, team: int, detailed: bool) -> Node3D:
	var suffix: String="_lod" if not detailed and kind in ["guard","ranger","commander"] else ""
	var path: String="res://assets/models/legion-v025/"+kind+suffix+".glb"
	if not scenes.has(path):scenes[path]=load(path)
	var root:=preload("res://rts/unit_visual.gd").new()
	var asset: Node3D=scenes[path].instantiate();root.add_child(asset)
	# Authored +Y in Blender imports facing -Z. All RTS headings face +Z.
	asset.rotation.y=PI
	if kind in ["guard","ranger","commander"]:asset.scale=Vector3.ONE*(1.14 if kind=="commander" else 1.03)
	for mesh in asset.find_children("*","MeshInstance3D",true,false):
		mesh.lod_bias=.5
		for index in range(mesh.mesh.get_surface_count()):
			var source: Material=mesh.get_active_material(index)
			if source==null:continue
			var is_team: bool=source.resource_name.begins_with("Team_")
			if detailed and not is_team:continue
			var key: String=kind+":"+str(team if is_team else -1)+":"+str(detailed)+":"+str(source.get_instance_id())
			if not team_materials.has(key):
				var material: StandardMaterial3D=source.duplicate()
				if is_team:material.albedo_color=preload("res://rts/catalog.gd").squad_color(team).lightened(.12)
				if not detailed:
					material.normal_enabled=false;material.roughness_texture=null;material.metallic_texture=null
					material.roughness=.65;material.metallic=.3
				team_materials[key]=material
			mesh.set_surface_override_material(index,team_materials[key])
	root.configure(asset,kind)
	root.set_meta("detailed",detailed)
	return root

func asset_bounds(node: Node, transform: Transform3D) -> AABB:
	var result:=AABB()
	if node is Node3D:transform=transform*node.transform
	if node is MeshInstance3D and node.mesh!=null:result=transform*node.mesh.get_aabb()
	for child in node.get_children():
		var bounds:=asset_bounds(child,transform)
		if bounds.size.length_squared()>.0001:result=bounds if result.size.length_squared()<.0001 else result.merge(bounds)
	return result

func roof(y: float, radius: float, color: String) -> void:
	# Stacked bevelled eaves, a ceramic roof and brass ridge.
	cylinder(Vector3(0,y,0),radius,radius*.67,.5,GOLD,4,Vector3(0,PI/4,0))
	cylinder(Vector3(0,y+.48,0),radius*.97,radius*.21,.78,color,4,Vector3(0,PI/4,0))
	box(Vector3(0,y+.95,0),Vector3(radius*.95,.16,.16),GOLD)

func building(kind: String, color: String) -> void:
	var radius: float={"hq":3.7,"relay":2.0,"refinery":2.8,"barracks":2.6,"factory":3.1,"turret":1.6,"lab":2.7}[kind]
	box(Vector3(0,.13,0),Vector3(radius*1.7,.26,radius*1.7),DARK)
	box(Vector3(0,.34,0),Vector3(radius*1.62,.18,radius*1.62),STONE)
	for x in [-1,1]:
		for z in [-1,1]: cylinder(Vector3(x*radius*.78,.52,z*radius*.78),.2,.16,.4,GOLD)
	if kind in ["hq","barracks"]:
		var tall:=3.0 if kind=="hq" else 1.9
		box(Vector3(0,tall*.5+.5,0),Vector3(radius*1.3,tall,radius*1.1),STONE)
		for x in [-1,1]:
			for z in [-1,1]:
				box(Vector3(x*radius*.7,tall*.5+.5,z*radius*.65),Vector3(.24,tall,.24),GOLD)
		for x in [-.75,0,.75]:
			box(Vector3(x*radius*.8,1.65,radius*.57),Vector3(.6,1.3,.09),DARK)
			box(Vector3(x*radius*.8,1.65,radius*.62),Vector3(.07,1.2,.1),color)
		roof(tall+.6,radius*1.1,DARK)
		if kind=="hq":
			cylinder(Vector3(0,4.4,0),1.25,1.15,1.1,STONE,8)
			roof(5.2,2.0,DARK)
			orb(Vector3(0,6.6,0),.48,color)
		else:
			box(Vector3(0,3.5,.5),Vector3(.1,1.6,.1),GOLD)
			box(Vector3(.48,3.9,.5),Vector3(.9,.7,.05),color)
	elif kind=="relay":
		cylinder(Vector3(0,1.3,0),1.05,.65,1.8,DARK,8)
		cylinder(Vector3(0,2.4,0),.7,.4,1.5,color,6)
		for y in [1.6,2.5,3.2]: cylinder(Vector3(0,y,0),1.05,1.05,.14,GOLD)
		orb(Vector3(0,3.6,0),.32,color)
	elif kind=="refinery":
		box(Vector3(-.6,1.2,0),Vector3(2.1,1.65,3.3),DARK)
		for z in [-.9,.9]:
			cylinder(Vector3(.95,1.5,z),.6,.6,2.2,GOLD)
			cylinder(Vector3(.95,1.6,z),.62,.62,1.25,color)
		roof(2.3,1.9,DARK)
		box(Vector3(0,.5,2.2),Vector3(3,.14,1.5),GOLD)
	elif kind=="factory":
		box(Vector3(0,1.7,0),Vector3(4.5,2.5,4.0),STONE)
		box(Vector3(0,1.25,2.05),Vector3(3.4,1.8,.16),DARK)
		for x in [-1.8,1.8]:
			box(Vector3(x,2.0,2.2),Vector3(.24,3,.24),GOLD)
			box(Vector3(x,3.1,.8),Vector3(.24,.24,3.0),GOLD)
		roof(3.2,3.5,DARK)
		for x in [-1.4,1.4]: cylinder(Vector3(x,4.4,-1.4),.35,.25,1.4,GOLD)
		box(Vector3(0,2.9,2.28),Vector3(2.8,.15,.12),color)
	elif kind=="lab":
		cylinder(Vector3(0,1.3,0),1.9,1.6,1.8,STONE,8)
		orb(Vector3(0,2.6,0),1.2,color)
		for y in [1.8,3.3]: cylinder(Vector3(0,y,0),1.7,1.7,.15,GOLD)
		for i in range(4):
			var a:=i*PI/2
			box(Vector3(cos(a)*1.6,2.2,sin(a)*1.6),Vector3(.17,2.3,.17),DARK)
		roof(3.6,2.1,DARK)
	else:
		cylinder(Vector3(0,1.25,0),1.0,.65,1.9,STONE,8)
		cylinder(Vector3(0,2.3,0),1.0,1.0,.2,GOLD)
		cylinder(Vector3(0,2.8,0),.6,.15,1.0,color,5)
		for x in [-.75,.75]: box(Vector3(x,2.7,0),Vector3(.18,1.3,.2),GOLD,Vector3(0,0,-x*.3))

func unit(kind: String, color: String) -> void:
	if kind in ["guard","ranger","commander"]:
		var scale_factor:=1.25 if kind=="commander" else 1.0
		for x in [-.23,.23]:
			box(Vector3(x,.32,0),Vector3(.3,.6,.38),DARK)
			box(Vector3(x,.1,.1),Vector3(.36,.2,.58),GOLD)
		cylinder(Vector3(0,1.0,0),.48,.35,.85,color,6)
		box(Vector3(0,1.02,.37),Vector3(.4,.45,.1),STONE)
		orb(Vector3(0,1.75,0),.37,"dfb691")
		cylinder(Vector3(0,1.97,-.02),.41,.28,.3,DARK,8)
		box(Vector3(0,2.16,0),Vector3(.09,.35,.38),color)
		for x in [-.5,.5]: orb(Vector3(x,1.28,0),.24,GOLD)
		if kind in ["guard","commander"]:
			box(Vector3(-.55,.98,.38),Vector3(.6,1.2,.2),GOLD)
			box(Vector3(-.55,.98,.51),Vector3(.45,.93,.12),color)
			box(Vector3(.56,1.1,.4),Vector3(.11,.12,1.4),"dce3cf")
		else:
			box(Vector3(.4,1.05,.55),Vector3(.13,.16,1.0),GOLD)
			box(Vector3(.4,1.05,.7),Vector3(.9,.09,.12),color)
		if kind=="commander":
			for arr in parts.values():
				for entry in arr: entry[1]=Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*scale_factor),Vector3.ZERO)*entry[1]
		return
	# Machinery uses broad tracked hulls and clearly different weapon silhouettes.
	for x in [-.8,.8]:
		box(Vector3(x,.4,0),Vector3(.45,.65,2.25),DARK)
		for z in [-.7,0,.7]: cylinder(Vector3(x,.4,z),.25,.25,.5,GOLD,10,Vector3(0,0,PI/2))
	box(Vector3(0,.7,0),Vector3(1.45,.65,1.95),color)
	box(Vector3(0,.98,0),Vector3(1.3,.15,1.6),GOLD)
	if kind=="miner":
		box(Vector3(0,1.28,.5),Vector3(1.05,.6,.8),DARK)
		box(Vector3(0,1.35,.93),Vector3(.78,.3,.05),"83eaf1")
		box(Vector3(0,1.15,-.55),Vector3(1.1,.32,.9),STONE)
		for x in [-.28,.28]: cylinder(Vector3(x,1.45,-.55),.25,0,.65,"83eaf1",5)
	elif kind=="tank":
		cylinder(Vector3(0,1.28,0),.65,.55,.55,DARK,8)
		box(Vector3(0,1.45,.95),Vector3(.28,.28,1.8),GOLD)
		box(Vector3(0,1.45,1.85),Vector3(.4,.4,.35),color)
	else:
		box(Vector3(0,1.3,.25),Vector3(.65,.55,2.9),DARK,Vector3(-.38,0,0))
		for z in [.0,.7,1.4]: cylinder(Vector3(0,1.5+z*.36,z),.46,.46,.15,GOLD,10,Vector3(PI/2-.38,0,0))

func terrain(sim=null) -> Node3D:
	if sim!=null and sim.player_count>2:return large_terrain(sim)
	var root:=Node3D.new();root.name="JadeRiverFrontier"
	var floor_mesh:=PlaneMesh.new();floor_mesh.size=Vector2(128,96)
	var floor_node:=MeshInstance3D.new();floor_node.mesh=floor_mesh;floor_node.position=Vector3(64,0,48)
	var material:=ShaderMaterial.new();var shader:=Shader.new()
	shader.code="""shader_type spatial;
render_mode cull_disabled;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
void fragment(){
 vec2 p=UV*vec2(128.,96.);
 float n=hash(floor(p*2.));
 vec3 grass=mix(vec3(.18,.26,.20),vec3(.26,.34,.24),n*.32);
 float lane=min(min(abs(p.y-20.),abs(p.y-48.)),abs(p.y-76.));
 float road=1.-smoothstep(4.,6.,lane);
 vec3 stone=mix(vec3(.47,.49,.42),vec3(.55,.56,.48),n*.35);
 vec2 seam=abs(fract(p/2.5)-.5);stone*=1.-.15*smoothstep(.46,.49,max(seam.x,seam.y));
 vec3 color=mix(grass,stone,road);
 float bases=max(1.-smoothstep(15.,23.,distance(p,vec2(20.,70.))),1.-smoothstep(15.,23.,distance(p,vec2(108.,26.))));
 color=mix(color,stone,bases);
 if(p.x>60. && p.x<68. && lane>8.){float wave=sin(p.y*2.+TIME)*.5+.5;color=mix(vec3(.10,.32,.36),vec3(.16,.45,.46),wave*.35);}
 ALBEDO=color;ROUGHNESS=.94;
}
"""
	material.shader=shader;floor_node.material_override=material;root.add_child(floor_node)
	# River banks and bridge rails never overlap the walkable floor.
	for x in [59.7,68.3]:
		for segment in [[2,12],[28,40],[56,68],[84,94]]:
			box(Vector3(x,.32,(segment[0]+segment[1])*.5),Vector3(.65,.65,segment[1]-segment[0]),STONE)
	for z in [20,48,76]:
		for side in [-1,1]:
			box(Vector3(64,.35,z+side*7.7),Vector3(8,.7,.45),STONE)
			for x in [60.5,67.5]: cylinder(Vector3(x,.8,z+side*7.7),.3,.24,1.0,GOLD,6)
	for z in [1.0,95.0]: box(Vector3(64,.2,z),Vector3(128,.4,.6),STONE)
	for x in [1.0,127.0]: box(Vector3(x,.2,48),Vector3(.6,.4,96),STONE)
	# Scenery stays in blocked river banks and perimeter; paths remain honest.
	for i in range(36):
		var x:=4.0+fmod(i*19.73,120.0)
		var z:=3.3 if i%2==0 else 92.7
		cylinder(Vector3(x,1.0,z),.25,.18,2.0,"695741",7)
		cylinder(Vector3(x,2.7,z),1.2,.08,2.4,"577252",7)
		cylinder(Vector3(x,3.6,z),.85,.02,1.7,"6b8158",7)
	var mesh:=MeshInstance3D.new();mesh.mesh=bake();root.add_child(mesh)
	return root

func ore_model() -> Node3D:
	if not cache.has("ore"):
		cylinder(Vector3(0,.15,0),1.8,1.5,.3,DARK,9)
		for i in range(7):
			var a:=i*2.4
			cylinder(Vector3(cos(a),.9+(i%3)*.2,sin(a)),.4,0,1.7+(i%3)*.3,"83eaf1",5,Vector3(.1*sin(a),a,.1*cos(a)))
		cache.ore=bake()
	var root:=Node3D.new();var mesh:=MeshInstance3D.new();mesh.mesh=cache.ore;root.add_child(mesh);return root

func large_terrain(sim) -> Node3D:
	var root:=Node3D.new();root.name="LegionFrontier"
	var plane:=PlaneMesh.new();plane.size=sim.world
	var floor_node:=MeshInstance3D.new();floor_node.mesh=plane;floor_node.position=Vector3(sim.world.x*.5,0,sim.world.y*.5)
	var shader:=Shader.new();shader.code="""shader_type spatial;
uniform vec2 map_size;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void fragment(){
 vec2 p=UV*map_size;
 float noise=hash(floor(p*2.));
 vec3 grass=mix(vec3(.18,.26,.20),vec3(.29,.37,.26),noise*.4);
 vec2 local=mod(p,64.);
 float lane=min(abs(local.x-1.),abs(local.y-1.));
 float road=1.-smoothstep(4.,7.,lane);
 float base=1.-smoothstep(19.,26.,distance(local,vec2(32.,30.)));
 vec3 stone=mix(vec3(.47,.49,.42),vec3(.56,.57,.49),noise*.4);
 vec2 seam=abs(fract(p/2.5)-.5);stone*=1.-.16*smoothstep(.46,.49,max(seam.x,seam.y));
 ALBEDO=mix(grass,stone,max(road,base));ROUGHNESS=.94;
}
"""
	var material:=ShaderMaterial.new();material.shader=shader;material.set_shader_parameter("map_size",sim.world)
	floor_node.material_override=material;root.add_child(floor_node)
	for z in [1.0,sim.world.y-1]:box(Vector3(sim.world.x*.5,.2,z),Vector3(sim.world.x,.4,.6),STONE)
	for x in [1.0,sim.world.x-1]:box(Vector3(x,.2,sim.world.y*.5),Vector3(.6,.4,sim.world.y),STONE)
	# All scenery is inside the blocked perimeter; no invisible collision obstacles.
	for i in range(int(sim.world.x/10)):
		for z in [1.0,sim.world.y-1]:
			var x: float=5+i*10
			cylinder(Vector3(x,.9,z),.2,.16,1.8,"695741",6)
			cylinder(Vector3(x,2.7,z),1.1,.05,2.7,"577252",7)
	var mesh:=MeshInstance3D.new();mesh.mesh=bake();root.add_child(mesh)
	return root
