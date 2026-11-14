extends Node3D
## A contiguous, playable courtyard. All combat ground remains at y=0.
const PLAY_BOUNDS := Rect2(-30.0, -25.0, 60.0, 50.0)
const SPAWN := Vector3(0, 0, 6)
const POOLS := [Rect2(-15, -16, 6, 7), Rect2(9, -16, 6, 7), Rect2(-15, 8, 6, 8), Rect2(9, 8, 6, 8)]
const CHESTS := [Vector3(-23, 0, 12), Vector3(23, 0, 12), Vector3(0, 0, -21)]
const BUSHES := [Vector3(-17,0,1), Vector3(17,0,1), Vector3(-23,0,17), Vector3(23,0,17), Vector3(0,0,-9), Vector3(-7,0,-21), Vector3(7,0,-21)]
const CRAFTED_PROPS := ["env_gate","env_pavilion","env_wall","env_workshop","env_tree","env_foliage","env_cover_block","env_bush","env_lamp","env_totem","env_planter","env_balustrade"]
var host: Node3D
var materials: Dictionary = {}
var collision_boxes: Array[Rect2] = []
var prop_count := 0

func build(arena: Node3D) -> void:
	host = arena
	name = "TideglassAcademy"
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	_lighting()
	_ground()
	_pools()
	_courtyard()
	_perimeter()
	_gardens()
	_brawler_cover()
	_batch_props()

func _batch_props() -> void:
	if "--no-static-batch" in OS.get_cmdline_user_args():return
	var batch=preload("res://world/static_prop_batch.gd").new()
	batch.name="StaticPropBatches"
	add_child(batch)
	batch.build(self)

func _mat(hex_color: String, roughness := 0.78, metallic := 0.0) -> StandardMaterial3D:
	var key := hex_color + str(roughness) + str(metallic)
	if materials.has(key):
		return materials[key]
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(hex_color)
	material.roughness = roughness
	material.metallic = metallic
	materials[key] = material
	return material

func _box(label: String, position: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	var instance := MeshInstance3D.new()
	instance.name = label
	instance.mesh = mesh
	instance.material_override = material
	add_child(instance)
	instance.position = position
	return instance

func _collision(position: Vector3, size: Vector3, label: String) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.name = label
	body.set_meta("world_obstacle",label)
	body.collision_layer = 1
	body.collision_mask = 0
	add_child(body)
	body.position = position
	var shape := BoxShape3D.new()
	shape.size = size
	var collider := CollisionShape3D.new()
	collider.shape = shape
	body.add_child(collider)
	collision_boxes.append(Rect2(position.x-size.x*0.5, position.z-size.z*0.5, size.x, size.z))
	return body

func _prop(asset: String, position: Vector3, yaw := 0.0, scale_factor := 1.0) -> Node3D:
	var family := "courtyard-v018/" if asset in CRAFTED_PROPS else "brawler/"
	var node: Node3D = host._model(family + asset)
	node.name = asset + "_%d" % prop_count
	prop_count += 1
	add_child(node)
	node.position = position
	node.rotation.y = yaw
	if asset=="env_gate":node.rotation.y+=PI
	if asset=="env_pavilion":node.rotation.y+=signf(position.x)*PI/2 if position.z>-25 else PI
	node.scale = Vector3.ONE * scale_factor
	node.set_meta("batch_static_prop",true)
	if asset == "env_lamp":
		_collision(position + Vector3.UP * 0.75, Vector3(0.38, 1.5, 0.38), "LampPost")
	return node

func _lighting() -> void:
	var world := WorldEnvironment.new()
	var environment := Environment.new()
	# The fixed top-down camera only needs a backdrop; a flat background avoids
	# allocating procedural-sky radiance cubemaps during scene/room rebuilds.
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color("9cc8d5")
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("b9cedc")
	environment.ambient_light_energy = 0.32
	environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	if RenderingServer.get_current_rendering_method()=="forward_plus":
		environment.ssao_enabled=true
		environment.ssao_radius=1.25
		environment.ssao_intensity=1.4
		environment.ssao_detail=1.0
		environment.glow_enabled=true
		environment.glow_intensity=.38
	world.environment = environment
	add_child(world)
	var sunlight := DirectionalLight3D.new()
	sunlight.name = "AcademySun"
	sunlight.rotation_degrees = Vector3(-58, -32, 0)
	sunlight.light_color = Color("fff2d8")
	sunlight.light_energy = 0.42
	sunlight.shadow_enabled = true
	sunlight.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sunlight.directional_shadow_max_distance = 95.0
	sunlight.shadow_bias = 0.06
	sunlight.shadow_normal_bias = 1.1
	add_child(sunlight)

func _ground() -> void:
	_box("IslandFoundation", Vector3(0, -1.1, 0), Vector3(65.5, 2.0, 57.5), _mat("b86e4f"))
	_box("FoundationCornice", Vector3(0, -0.28, 0), Vector3(65.8, 0.3, 57.8), _mat("edbc71"))
	# One surface owns the complete walkable floor. The pattern is shaded into it,
	# avoiding overlapping floor GLBs, marker planes and sub-pixel geometric seams.
	var material := preload("res://world/refined_ground.gd").material()
	_box("ContinuousWalkableFloor", Vector3(0, -0.065, 0), Vector3(64, 0.13, 56), material)
	for x in [-31.1, 31.1]:
		_box("OuterStoneBorder", Vector3(x, 0.06, 0), Vector3(0.45, 0.12, 55.0), _mat("d8d6be"))
	for z in [-27.1, 27.1]:
		_box("OuterStoneBorder", Vector3(0, 0.06, z), Vector3(62.6, 0.12, 0.45), _mat("d8d6be"))
	for center in [Vector3(0, 0, -3), Vector3(-22, 0, -3), Vector3(22, 0, -3)]:
		_medallion(center, 4.15 if center.x == 0 else 3.5)
	for x in [-5.7, 5.7]:
		_box("MainAvenueInlay", Vector3(x, 0.018, 0), Vector3(0.1, 0.035, 43), _mat("a5a78f", 0.65))

func _medallion(center: Vector3, radius: float) -> void:
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	for radii in [Vector2(radius - 0.13, radius), Vector2(radius - 0.40, radius - 0.36)]:
		for index in range(8):
			var a := float(index) * TAU / 8.0 + PI/8
			var b := float(index + 1) * TAU / 8.0 + PI/8
			var p0 := center + Vector3(sin(a) * radii.x, 0.025, cos(a) * radii.x)
			var p1 := center + Vector3(sin(a) * radii.y, 0.025, cos(a) * radii.y)
			var p2 := center + Vector3(sin(b) * radii.y, 0.025, cos(b) * radii.y)
			var p3 := center + Vector3(sin(b) * radii.x, 0.025, cos(b) * radii.x)
			for vertex in [p0, p2, p1, p0, p3, p2]:
				vertices.append(vertex)
				normals.append(Vector3.UP)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	var material := _mat("b8a877", 0.55, 0.20)
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	var instance := MeshInstance3D.new()
	instance.name = "CourtyardStoneInlay"
	instance.mesh = mesh
	instance.material_override = material
	instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(instance)

func _pools() -> void:
	for rect: Rect2 in POOLS:
		var center := Vector3(rect.get_center().x, 0, rect.get_center().y)
		_collision(center + Vector3.UP * 0.19, Vector3(rect.size.x+0.35, 0.38, rect.size.y+0.35), "PoolBarrier")
		_box("PoolBasin", center + Vector3.UP * 0.06, Vector3(rect.size.x, 0.12, rect.size.y), _mat("477a80", 0.38))
		var shader := Shader.new()
		shader.code = """
shader_type spatial;
varying vec3 world_position;
void vertex() { world_position = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
    vec2 p = world_position.xz;
    float wave = sin(p.x * 1.2 + sin(p.y * 1.5)) * sin(p.y * 1.7);
    ALBEDO = mix(vec3(0.06,0.42,0.57), vec3(0.16,0.68,0.78), smoothstep(0.75,0.94,wave) * 0.4);
    ROUGHNESS = 0.82;
    METALLIC = 0.0;
}
"""
		var water := ShaderMaterial.new()
		water.shader = shader
		_box("OpaquePoolWater", center + Vector3.UP * 0.145, Vector3(rect.size.x-0.32, 0.02, rect.size.y-0.32), water)
		for x in [rect.position.x, rect.end.x]:
			_box("PoolStoneLip", Vector3(x, 0.19, center.z), Vector3(0.3, 0.38, rect.size.y+0.3), _mat("dbd8c3"))
		for z in [rect.position.y, rect.end.y]:
			_box("PoolStoneLip", Vector3(center.x, 0.19, z), Vector3(rect.size.x-0.3, 0.38, 0.3), _mat("dbd8c3"))
		for offset in [-1.4, 1.4]:
			_prop("env_lamp", Vector3(center.x+offset, 0.37, rect.position.y))
		# Water stays opaque and still: the first pass prioritizes stable edges.

func _courtyard() -> void:
	# These two cover planters also preserve the central training sightline setup.
	for position in [Vector3(-5, 0, 1), Vector3(5, 0, -1)]:
		_prop("env_planter", position, PI/2)
		_collision(position + Vector3.UP*0.65, Vector3(1.2, 1.3, 3), "CentralPlanterCover")
	for position in [Vector3(-22, 0, -15), Vector3(22, 0, -15)]:
		_prop("env_pavilion", position)
		_collision(position + Vector3.UP*1.0, Vector3(4.8, 2.0, 6.4), "PavilionPlatform")
		for x in [-3.5, 3.5]:
			_prop("env_lamp", position + Vector3(x, 0, 2.8))
	_prop("env_gate", Vector3(0, 0, -24))
	for x in [-3.5, 3.5]:
		_collision(Vector3(x, 1.8, -24), Vector3(0.8, 3.6, 1.3), "GatewayPillar")
	_prop("env_obelisk", Vector3(0, 0, -14.5), 0, 1.25)
	_collision(Vector3(0, 1.1, -14.5), Vector3(1.35, 2.2, 1.35), "AcademyObelisk")
	for x in [-22.0, 22.0]:
		_prop("env_obelisk", Vector3(x, 0, -3), 0, 0.75)
		_collision(Vector3(x, 0.8, -3), Vector3(0.9, 1.6, 0.9), "SideCourtObelisk")
	for x in [-18.0, 18.0]:
		for z in [5.0, -8.0]:
			_prop("env_planter", Vector3(x, 0, z))
			_collision(Vector3(x, 0.55, z), Vector3(3.0, 1.1, 1.2), "SidePlanterCover")

func _perimeter() -> void:
	for x in [-31.0, 31.0]:
		_collision(Vector3(x, 1.5, 0), Vector3(0.8, 3, 56), "OuterWall")
		for z in range(-24, 25, 3):
			_prop("env_balustrade", Vector3(x, 0, z), PI/2)
	for z in [-26.0, 26.0]:
		_collision(Vector3(0, 1.5, z), Vector3(62, 3, 0.8), "OuterWall")
		for x in range(-27, 28, 3):
			if z < 0 and abs(x) < 4:
				continue
			_prop("env_balustrade", Vector3(x, 0, z))
	# Background galleries sit beyond the playable walls, never above combatants.
	for x in [-24.0, -12.0, 12.0, 24.0]:
		_prop("env_pavilion", Vector3(x, 1.2, -33.0), 0, 1.1)
		_box("GalleryTerrace", Vector3(x, 0.2, -33), Vector3(9, 2, 7), _mat("a6b3b0"))
	for x in [-38.0, 38.0]:
		for z in [-22.0, -5.0, 14.0]:
			_prop("env_tree", Vector3(x, -1.0, z), z * 0.08, 1.6)

func _gardens() -> void:
	for position in [Vector3(-27,0,-21), Vector3(27,0,-21), Vector3(-27,0,18), Vector3(27,0,18), Vector3(-20,0,21), Vector3(20,0,21), Vector3(-7,0,21), Vector3(7,0,21)]:
		_box("TreeBedRim", position + Vector3.UP*0.16, Vector3(3.3, 0.32, 3.3), _mat("c5ccb5"))
		_box("TreeBedSoil", position + Vector3.UP*0.34, Vector3(2.9, 0.04, 2.9), _mat("567b58"))
		_prop("env_tree", position + Vector3.UP*0.35, position.x*0.15, 0.85)
		_collision(position + Vector3.UP*0.7, Vector3(3.3, 1.4, 3.3), "TreePlanter")
	for x in [-8.0, 8.0]:
		for z in [-20.0, 19.0]:
			_prop("env_planter", Vector3(x, 0, z))
			_collision(Vector3(x, 0.6, z), Vector3(3, 1.2, 1.2), "GardenPlanter")
	for x in [-5.7, 5.7]:
		for z in [-20.0, -11.0, 7.0, 20.0]:
			_prop("env_lamp", Vector3(x, 0, z))

func map_geometry() -> Dictionary:
	return {"bounds": PLAY_BOUNDS, "pools": POOLS, "covers": collision_boxes, "chests": CHESTS, "bushes": BUSHES}

func _brawler_cover() -> void:
	for sign in [-1, 1]:
		for x in [20.0,22.0,24.0]:
			var position := Vector3(sign*x, 0, 3)
			_prop("env_cover_block", position)
			_collision(position+Vector3.UP*0.5,Vector3(2,1,1),"ArenaCover")
		var corner := Vector3(sign*20.0,0,1.5)
		_prop("env_cover_block", corner, PI/2)
		_collision(corner+Vector3.UP*0.5,Vector3(1,1,2),"ArenaCoverCorner")
		for z in [-18.0,15.5]:
			var position := Vector3(sign*6.5,0,z)
			_prop("env_cover_block",position)
			_collision(position+Vector3.UP*0.5,Vector3(2,1,1),"AvenueCover")
	for position: Vector3 in BUSHES:
		_prop("env_bush",position)
