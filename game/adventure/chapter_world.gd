extends "res://world/academy_world.gd"
## Reusable authored courtyard rooms; navigation includes inflated prop footprints.
const Layout = preload("res://adventure/chapter_layout.gd")
const BOUNDS := Layout.BOUNDS
var navigation := AStarGrid2D.new()
var exit_label: Label3D
var exit_light: MeshInstance3D
var exit_ready := false

func build_room(arena: Node3D, stage: int) -> void:
	host = arena
	_lighting()
	# Keep the foundation top below the courtyard bottom (-0.08). Coplanar
	# tops at y=0 caused depth fighting as the following camera moved.
	_box("Foundation", Vector3(0,-0.42,0), Vector3(92,0.6,84), _mat("716651"))
	var floor_material:=preload("res://world/refined_ground.gd").material(stage)
	get_node("Foundation").material_override=floor_material
	_box("Courtyard",Vector3(0,-0.04,0),Vector3(BOUNDS.size.x,0.08,BOUNDS.size.y),floor_material)
	# Water beyond the masonry makes the final edge legible instead of suggesting
	# another walkable paved apron behind it. It never overlaps the y=0 floor.
	var water_shader:=Shader.new()
	water_shader.code="""
shader_type spatial;
varying vec2 p;
void vertex(){p=(MODEL_MATRIX*vec4(VERTEX,1.)).xz;}
void fragment(){
 float wave=sin(p.x*.81+sin(p.y*.56))*sin(p.y*.73);
 ALBEDO=mix(vec3(.18,.38,.40),vec3(.27,.49,.50),smoothstep(.78,.98,wave)*.32);
 ROUGHNESS=.91;
}
"""
	var water:=ShaderMaterial.new();water.shader=water_shader
	_box("OutsideMoat",Vector3(0,-.70,0),Vector3(256,.10,256),water)
	for sign_value in [-1,1]:
		for x in range(-24,25,6):
			if abs(x)<6:continue
			_prop("env_cover_block",Vector3(x,0,sign_value*24),0,1.2)
			_collision(Vector3(x,.6,sign_value*24),Vector3(2.4,1.2,1.3),"InnerTerraceCover")
		for z in range(-20,21,8):
			_prop("env_bush",Vector3(sign_value*27,0,z),0,1.3)
			_prop("env_lamp",Vector3(sign_value*26,0,z))
	# Split the enlarged arena into connected wings with broad routes around cover.
	if stage!=7:
		for point in [Vector3(-13,0,8),Vector3(13,0,8),Vector3(-13,0,-8),Vector3(13,0,-8),Vector3(-21,0,0),Vector3(21,0,0)]:
			_prop("env_cover_block",point,0,1.5)
			_collision(point+Vector3.UP*0.7,Vector3(3,1.4,1.8),"WingCover")
			_prop("env_bush",point+Vector3(0,0,2.4),0,1.5)
	var layouts := [[Vector3(-5,0,0),Vector3(5,0,0)], [Vector3(-6,0,-3),Vector3(6,0,3)], [Vector3(-5,0,3),Vector3(5,0,-3),Vector3(0,0,-5)]]
	if stage != 7:
		for point: Vector3 in layouts[stage%3]:
			_prop("env_cover_block",point,0,1.25)
			_collision(point+Vector3.UP*0.6,Vector3(2.5,1.2,1.3),"Cover")
	var entrance: Node3D = host._model("courtyard-v018/env_gate")
	entrance.name = "CourtyardGateArchitecture"
	add_child(entrance)
	entrance.position = Layout.GATE
	entrance.rotation.y=PI
	_collision(Layout.GATE+Vector3(0,1.5,.2),Vector3(9,3,1.2),"NorthGateMasonry")
	var gate := _prop("env_totem",Layout.EXIT+Vector3(3.2,0,0),0,1.3)
	gate.name = "ExitBeacon"
	exit_label = host._label3d("北门 · 完成本区目标后激活",Color("e9b65b"),28)
	exit_label.name="ExitStatus";add_child(exit_label);exit_label.position=Layout.EXIT+Vector3(0,2.7,-1)
	var torus:=TorusMesh.new();torus.inner_radius=1.80;torus.outer_radius=1.89;torus.rings=48;torus.ring_segments=8
	exit_light=MeshInstance3D.new();exit_light.name="ExitWaygateRing";exit_light.mesh=torus;add_child(exit_light);exit_light.position=Layout.EXIT+Vector3.UP*.09
	exit_light.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	set_exit_ready(false)
	if stage==7:exit_label.text="澄庭封门 · 击败镇守机完成试炼";exit_light.hide()
	_authored_scenery(stage)
	_outer_courtyard(stage)
	var details:=preload("res://world/courtyard_details.gd").new()
	add_child(details);details.build(stage)
	navigation.region = Rect2i(Vector2i(BOUNDS.position),Vector2i(BOUNDS.size)+Vector2i.ONE)
	navigation.cell_size = Vector2.ONE
	navigation.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	navigation.update()
	for x in range(int(BOUNDS.position.x),int(BOUNDS.end.x)+1):
		for z in range(int(BOUNDS.position.y),int(BOUNDS.end.y)+1):
			var point := Vector2(x,z)
			var blocked := not BOUNDS.grow(-0.8).has_point(point)
			for rect: Rect2 in collision_boxes:
				blocked = blocked or rect.grow(0.55).has_point(point)
			navigation.set_point_solid(Vector2i(x,z),blocked)
	_batch_props()

func walk_direction(from: Vector3, target: Vector3) -> Vector3:
	var start := _free_cell(from)
	var end := _free_cell(target)
	if start == end:
		return Vector3(target.x-from.x,0,target.z-from.z).normalized()
	var route := navigation.get_id_path(start,end)
	if route.size()<2:
		return Vector3.ZERO
	var next: Vector2i = route[1]
	return (Vector3(next.x,0,next.y)-from).normalized()

func _free_cell(point: Vector3) -> Vector2i:
	var cell := Vector2i(clampi(roundi(point.x),int(BOUNDS.position.x)+1,int(BOUNDS.end.x)-1),clampi(roundi(point.z),int(BOUNDS.position.y)+1,int(BOUNDS.end.y)-1))
	if not navigation.is_point_solid(cell):
		return cell
	for radius in range(1,5):
		for dx in range(-radius,radius+1):
			for dz in range(-radius,radius+1):
				var candidate := cell+Vector2i(dx,dz)
				if navigation.is_in_boundsv(candidate) and not navigation.is_point_solid(candidate):
					return candidate
	return Vector2i.ZERO

func map_geometry() -> Dictionary:
	return {"bounds":BOUNDS,"pools":[],"covers":collision_boxes,"chests":[],"bushes":[],"avenues":Layout.AVENUES,"zones":Layout.ZONES,"exit":Layout.EXIT}

func _scenery(asset: String, at: Vector3, yaw:=0.0, factor:=1.0) -> Node3D:
	var prop: Node3D=host._model("courtyard-v018/"+asset)
	add_child(prop);prop.position=at;prop.rotation.y=yaw;prop.scale=Vector3.ONE*factor
	prop.set_meta("batch_static_prop",true)
	return prop

func _authored_scenery(stage: int) -> void:
	# Architecture creates readable courtyards; colliders are baked into the A* grid.
	for side in [-1.0,1.0]:
		for z in [-15.0,15.0]:
			var center:=Vector3(side*11,0,z)
			_scenery("env_pavilion",center,side*PI/2,.90)
			_collision(center+Vector3.UP*1.7,Vector3(4.5,3.4,6.2),"GalleryArchitecture")
			_scenery("env_tree",center+Vector3(side*4.1,0,-1.5),0,1.25)
		for z in [-19.0,-11.0,0.0,11.0,19.0]:
			_scenery("env_foliage",Vector3(side*26.5,0,z),z,.95)
		for z in [-18.0,-9.0,9.0,18.0]:
			_scenery("env_wall",Vector3(side*28.3,0,z),PI/2,1.45)
			_collision(Vector3(side*28.3,1,z),Vector3(1.35,2,6.2),"InnerGardenWall")
		for x in [7.0,13.0,19.0,25.0]:
			_scenery("env_wall",Vector3(side*x,0,-24.6),0,1.45)
			_collision(Vector3(side*x,1,-24.6),Vector3(6.2,2,1.35),"InnerGardenWall")
		if stage!=7:
			for z in [-8.0,8.0]:
				_scenery("env_foliage",Vector3(side*13.8,0,z+.2),z,.85)
				_scenery("env_foliage",Vector3(side*11.8,0,z+.2),z,.6)
	# A separate side-yard workshop; its awning no longer intersects the gallery
	# roof. The matching blocker participates in the same inflated A* grid.
	var market:=Layout.site_position(2,stage)+Vector3(0,0,-4.5)
	_scenery("env_workshop",market,PI,1.1)
	_collision(market+Vector3.UP*1.2,Vector3(5.1,2.4,3.0),"WorkshopStructure")
	for i in range(12):
		var x:=float(i%6-3)*2.4
		_scenery("env_foliage",Vector3(x+signf(x)*6.0,0,-23.8+float(i/6)*.7),float(i),.5)

	# Low garden walls frame the approach without hiding enemies or loot.
	for side in [-1.0,1.0]:
		for z in [-13.5,16.5]:
			var position:=Vector3(side*6.7,0,z)
			_scenery("env_wall",position,PI/2,.85)
			_collision(position+Vector3.UP*.6,Vector3(.85,1.2,3.7),"ApproachGardenWall")
			_scenery("env_foliage",position+Vector3(side*.5,0,.8),z,.8)
			_scenery("env_foliage",position+Vector3(side*.5,0,-.8),z,.7)

	# These former background galleries now have matching collision on walkable ground.
	for side in [-1.0,1.0]:
		for z in [-20.0,20.0]:
			var tree_at:=Vector3(side*30.5,0,z)
			_scenery("env_tree",tree_at,z,1.5)
			_collision(tree_at+Vector3.UP*.9,Vector3(1.,1.8,1.),"OuterTreeTrunk")
		for z in [-33.0,33.0]:
			var at:=Vector3(side*15,0,z)
			_scenery("env_pavilion",at,PI if z<0 else 0.,1.1)
			_collision(at+Vector3.UP*1.7,Vector3(7.3,3.4,4.9),"OuterGallery")
			for x in [8.,25.]:
				var tree_at:=Vector3(side*x,0,z+1)
				_scenery("env_tree",tree_at,z,1.35)
				_collision(tree_at+Vector3.UP*.8,Vector3(.85,1.6,.85),"OuterTreeTrunk")

func set_exit_ready(ready:bool) -> void:
	exit_ready=ready
	if not is_instance_valid(exit_light):return
	var mat:=StandardMaterial3D.new();mat.albedo_color=Color("62d5c5" if ready else "8c8170")
	mat.emission_enabled=ready;mat.emission=Color("46a69e");mat.emission_energy_multiplier=.8
	exit_light.material_override=mat
	exit_label.text="北门传送阵 · 可前往下一区" if ready else "北门 · 完成本区目标后激活"
	exit_label.modulate=Color("8de6d5" if ready else "c8af88")

func _outer_courtyard(_stage:int) -> void:
	# Every solid final edge has visible stone immediately above its collider.
	for side in [-1.,1.]:
		for axis in [0,1]:
			var length:float=BOUNDS.size.y if axis==0 else BOUNDS.size.x
			var count:=int(ceil(length/7.6));var span:=length/count
			for i in range(count):
				var along:float=-length*.5+(i+.5)*span
				var at:=Vector3(side*44,0,along) if axis==0 else Vector3(along,0,side*40)
				var wall:=_scenery("env_wall",at,PI/2 if axis==0 else 0.)
				# The wall's masonry base is 4.18 m wide. Join bases, not just crowns.
				wall.scale=Vector3(span/4.18,1.25,1.25)
				_collision(at+Vector3.UP*.95,Vector3(1.10,1.9,span) if axis==0 else Vector3(span,1.9,1.10),"VisibleOuterWall")
		for z in [-28.,-6.,6.,28.]:
			_prop("env_lamp",Vector3(side*40,0,z))
			_scenery("env_foliage",Vector3(side*41.8,0,z+1.3),z,.8)
		for z in [-29.,29.]:_prop("env_lamp",Vector3(side*5.8,0,z))
	# Small gateposts leave a genuine ten-metre opening through the former edges.
	for side in [-1.,1.]:
		for z in [-5.5,5.5]:_prop("env_lamp",Vector3(side*29.8,0,z))
	for spec in [["西侧庭",Vector3(-32,0,0)],["东侧庭",Vector3(32,0,0)],["南侧外廊",Vector3(0,0,29)]]:
		var label:Label3D=host._label3d(spec[0],Color("cbb88b"),24);add_child(label);label.position=spec[1]+Vector3.UP*.35
