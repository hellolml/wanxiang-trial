extends Node3D
## Chunky, layered combat effects without bloom or renderer-specific shaders.
## Positions are world coordinates. Cast/block positions are actor feet; arc,
## burst and shield_trail endpoints are already at their desired visual height.
## The host calls reset() on death, completed combat cleanup and restart.

const MAX_PRIMITIVES := 160
const CYAN := Color("49e9ee")
const WHITE := Color("fff9df")
const GOLD := Color("ffcf57")
const VIOLET := Color("b88aff")
const BLUE := Color("388bf5")

var arena: Node3D
var _active: Array[Dictionary] = []
var _free: Array[Dictionary] = []
var _mesh_cache: Dictionary = {}
var _allocated := 0
var _peak_active := 0
var _dropped := 0
var _trail_sequence := 0
var _random := RandomNumberGenerator.new()


func _ready() -> void:
	_random.seed = 93047
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF


func _physics_process(delta: float) -> void:
	# Death is terminal even if the host has already stopped its simulation clock.
	if is_instance_valid(arena) and not _active.is_empty():
		var actor: Variant = arena.get("player")
		if is_instance_valid(actor):
			var rules: Variant = actor.get("rules")
			if rules != null and not bool(rules.get("alive")):
				reset()
				return
	if is_instance_valid(arena) and arena.has_method("is_simulating") and not arena.is_simulating():
		return
	for i in range(_active.size() - 1, -1, -1):
		var fx: Dictionary = _active[i]
		fx["age"] = float(fx["age"]) + maxf(0.0, delta)
		var age := float(fx["age"])
		var node: MeshInstance3D = fx["node"]
		if age < 0.0:
			node.visible = false
			continue
		var life := float(fx["life"])
		if age >= life:
			_recycle(i)
			continue
		node.visible = true
		var fraction := clampf(age / life, 0.0, 1.0)
		var eased := 1.0 - pow(1.0 - fraction, 2.0)
		var scale_from: Vector3 = fx["scale_from"]
		var scale_to: Vector3 = fx["scale_to"]
		var size_now := scale_from.lerp(scale_to, eased)
		var position_now: Vector3 = fx["position"]
		position_now += (fx["velocity"] as Vector3) * age + (fx["acceleration"] as Vector3) * age * age * 0.5
		var rotation_now: Vector3 = fx["rotation"]
		rotation_now += (fx["spin"] as Vector3) * age
		if float(fx["orbit_radius"]) > 0.0:
			var angle := float(fx["orbit_angle"]) + float(fx["orbit_speed"]) * age
			position_now += Vector3(cos(angle), 0.0, sin(angle)) * float(fx["orbit_radius"])
			rotation_now.y += angle
		node.global_transform = Transform3D(Basis.from_euler(rotation_now).scaled(size_now), position_now)
		var fade := minf(clampf(age / float(fx["fade_in"]), 0.0, 1.0), clampf((life - age) / float(fx["fade_out"]), 0.0, 1.0))
		if bool(fx["flicker"]):
			fade *= 0.68 + 0.32 * absf(sin(age * 71.0 + float(fx["phase"])))
		var color: Color = fx["color"]
		color.a *= fade
		var material: StandardMaterial3D = fx["material"]
		material.albedo_color = color


func reset() -> void:
	for i in range(_active.size() - 1, -1, -1):
		_recycle(i)
	for slot in _free:
		(slot["node"] as MeshInstance3D).mesh = null
	_trail_sequence = 0
	_random.seed = 93047


func active_primitive_count() -> int:
	return _active.size()


func get_stats() -> Dictionary:
	return {"active": _active.size(), "allocated": _allocated, "peak": _peak_active, "dropped": _dropped, "limit": MAX_PRIMITIVES}


func burst(position: Vector3, color: Color, strength: float = 1.0) -> void:
	var power := clampf(strength, 0.35, 2.0)
	_node_flash(position, color, 0.52 * power)
	_emit("ring_wide", position, _alpha(color, 0.82), 0.32, Vector3.ONE * 0.16 * power, Vector3.ONE * 0.78 * power, {"priority": 2})
	_fragments(position, color, 5 if power < 1.4 else 7, power, 0.42)

func lattice_pulse(center: Vector3, ends: Array[Vector3]) -> void:
	_emit("ring_wide",center+Vector3.UP*.09,_alpha(BLUE,.48),.6,Vector3(1.3,1,1.3),Vector3(1.32,1,1.32),{"priority":2})
	for point in ends:
		# Two persistent rails describe the damage corridor; a short inner streak
		# marks each pulse. Pool limits still reserve room for hostile telegraphs.
		var direction: Vector3=(point-center).normalized()
		var side:=Vector3(-direction.z,0,direction.x)*.28
		for sign_value in [-1,1]:
			_ribbon([center+side*sign_value+Vector3.UP*.16,point+side*sign_value+Vector3.UP*.16],_alpha(CYAN,.55),.045,.64,{"priority":2})
		_ribbon([center+Vector3.UP*.6,point+Vector3.UP*.6],_alpha(WHITE,.8),.07,.22,{"priority":2})
		_emit("ring_wide",point+Vector3.UP*.1,_alpha(GOLD,.5),.55,Vector3.ONE*.25,Vector3.ONE*.7,{"priority":1})


func shield_cast(position: Vector3, direction: Vector3, charged: bool) -> void:
	var forward := _flat_direction(direction)
	var yaw := _yaw(forward)
	var accent := GOLD if charged else CYAN
	for i in range(2):
		_emit("fan", position + forward * 0.38 + Vector3.UP * (0.08 + i * 0.04), _alpha(accent if i == 0 else WHITE, 0.66 if i == 0 else 0.65), 0.36,
			Vector3(0.9, 1, 0.9), Vector3(2.3, 1, 2.3), {"rotation": Vector3(0, yaw, 0), "velocity": forward * 2.2, "delay": i * 0.07, "priority": 3})
	_emit("shield_arc", position + forward * 0.12 + Vector3.UP * 0.18, _alpha(accent, 0.5), 0.27,
		Vector3(0.70, 0.70, 0.70), Vector3(1.16, 0.30, 1.50), {"rotation": Vector3(0, yaw, 0), "velocity": forward * 3.3, "additive": true, "priority": 2})
	_node_flash(position + forward * 0.82 + Vector3.UP * 0.95, accent, 0.62 if charged else 0.42)
	_fragments(position + forward * 0.6 + Vector3.UP * 0.72, accent, 5, 0.9 if charged else 0.65, 0.38, forward * 1.4)


func shield_trail(from: Vector3, to: Vector3, charged: bool = false) -> void:
	if from.distance_squared_to(to) < 0.004:
		return
	_trail_sequence += 1
	var direction := _flat_direction(to - from)
	var side := Vector3(-direction.z, 0, direction.x)
	var accent := GOLD if charged else CYAN
	_emit("shield", from, _alpha(accent, 0.52), 0.26, Vector3(0.82, 1, 0.82), Vector3(0.30, 1, 0.30),
		{"rotation": Vector3(0, _yaw(direction) + _trail_sequence * 0.75, 0), "spin": Vector3(0, 5.4, 0), "priority": 1, "additive": true})
	for index in range(-1, 2):
		var offset := side * index * 0.20
		var start := from - direction * (0.28 if index == 0 else 0.05) + offset
		_ribbon([start, to + offset], WHITE if index == 0 else _alpha(accent, 0.64), 0.052 if index == 0 else 0.084, 0.22, {"priority": 1})
	if _trail_sequence % 2 == 0:
		_emit("shard", from + side * 0.30, accent, 0.27, Vector3(0.12, 0.22, 0.10), Vector3(0.02, 0.04, 0.02),
			{"velocity": -direction * 0.8 + Vector3.UP * 0.8, "spin": Vector3(4, 3, 2), "priority": 0})


func storm_cast(center: Vector3, radius: float, charged: bool, duration: float = 3.0) -> void:
	var r := clampf(radius, 0.65, 5.0)
	var floor_point := center + Vector3.UP * 0.052
	var accent := GOLD if charged else CYAN
	# Boundary persists for the cast-time duration, including upgraded storms.
	_emit("ring_thin", floor_point, _alpha(accent, 0.7), duration + 0.05, Vector3(r, 1, r), Vector3(r, 1, r), {"fade_out": 0.25, "priority": 3})
	_emit("disc", floor_point + Vector3.UP * 0.005, _alpha(VIOLET, 0.15), 0.58, Vector3(r * 0.65, 1, r * 0.65), Vector3(r * 0.94, 1, r * 0.94), {"additive": true, "priority": 1})
	_emit("ring_wide", floor_point + Vector3.UP * 0.022, _alpha(VIOLET, 0.67), 0.44, Vector3(r * 1.08, 1, r * 1.08), Vector3(r * 0.62, 1, r * 0.62), {"priority": 2})
	_emit("ring_thin", floor_point + Vector3.UP * 0.038, WHITE, 0.43, Vector3(r * 1.12, 1, r * 1.12), Vector3(r * 0.25, 1, r * 0.25), {"delay": 0.06, "priority": 3})
	_emit("ticks", floor_point + Vector3.UP * 0.06, _alpha(accent, 0.9), duration, Vector3(r * 0.92, 1, r * 0.92), Vector3(r * 0.92, 1, r * 0.92), {"spin": Vector3(0, 0.42, 0), "fade_out": 0.3, "priority": 2})
	for i in range(6):
		_emit("rune", floor_point + Vector3.UP * 0.075, _alpha(accent if i % 2 == 0 else VIOLET, 0.9), maxf(0.4, duration - 0.15),
			Vector3(0.31, 1, 0.31), Vector3(0.25, 1, 0.25), {"orbit_radius": r * 0.73, "orbit_angle": TAU * i / 6.0, "orbit_speed": -0.22, "fade_out": 0.35, "priority": 2})
	_emit("star", center + Vector3.UP * 0.18, WHITE, 0.34, Vector3.ONE * 0.30, Vector3.ONE * 0.82, {"billboard": true, "priority": 3})


func storm_strike(center: Vector3, radius: float, charged: bool) -> void:
	var r := clampf(radius, 0.65, 5.0)
	var accent := GOLD if charged else CYAN
	var impact := center + Vector3.UP * 0.14
	var top := impact + Vector3.UP * (4.3 if charged else 3.6)
	var main_path := _jagged_path(top, impact, 0.34, 7)
	_ribbon(main_path, _alpha(VIOLET, 0.25), 0.70, 0.34, {"additive": true, "priority": 3, "flicker": true})
	_ribbon(main_path, accent, 0.33 if charged else 0.27, 0.29, {"priority": 4, "flicker": true})
	_ribbon(main_path, WHITE, 0.105 if charged else 0.085, 0.26, {"priority": 4, "flicker": true})
	for i in range(3):
		var angle := i * TAU / 3.0 + 0.42
		var tip := impact + Vector3(cos(angle), 0, sin(angle)) * r * 0.48
		var branch := _jagged_path(impact + Vector3.UP * 2.15, tip, 0.17, 4)
		_ribbon(branch, _alpha(accent, 0.9), 0.092, 0.31, {"delay": 0.035 * i, "priority": 3})
		_ribbon(branch, WHITE, 0.030, 0.25, {"delay": 0.035 * i, "priority": 3})
	_emit("ring_wide", center + Vector3.UP * 0.10, _alpha(accent, 0.87), 0.47, Vector3(0.30, 1, 0.30), Vector3(r * 1.08, 1, r * 1.08), {"priority": 3})
	_emit("ring_thin", center + Vector3.UP * 0.17, WHITE, 0.36, Vector3(0.28, 1, 0.28), Vector3(r * 0.85, 1, r * 0.85), {"delay": 0.055, "priority": 3})
	_emit("disc", center + Vector3.UP * 0.067, _alpha(VIOLET, 0.20), 0.26, Vector3(r * 0.8, 1, r * 0.8), Vector3(r, 1, r), {"additive": true, "priority": 1})
	_emit_mesh(_cracks_mesh(r * 0.85), center + Vector3.UP * 0.072, _alpha(accent, 0.95), 0.60, Vector3.ONE, Vector3.ONE, {"priority": 2, "fade_out": 0.4})
	_node_flash(impact + Vector3.UP * 0.25, accent, 0.95 if charged else 0.76)
	_fragments(impact, accent, 8, 1.3 if charged else 1.0, 0.56)
	# Visual accents only: the gameplay system remains the sole damage authority.
	for target_position: Vector3 in _storm_targets(center, r, 3):
		var hit := target_position + Vector3.UP * 0.74
		var path := _jagged_path(hit + Vector3.UP * 1.75, hit, 0.16, 4)
		_ribbon(path, accent, 0.15, 0.27, {"priority": 3, "delay": 0.04})
		_ribbon(path, WHITE, 0.045, 0.22, {"priority": 3, "delay": 0.04})
		_node_flash(hit, accent, 0.52)


func block_hit(position: Vector3, direction: Vector3, perfect: bool) -> void:
	var forward := _flat_direction(direction)
	var accent := GOLD if perfect else CYAN
	_emit("shield_arc", position + Vector3.UP * 0.14, _alpha(accent, 0.75), 0.30,
		Vector3(0.9, 0.9, 0.9), Vector3(1.10, 0.82, 1.10), {"rotation": Vector3(0, _yaw(forward), 0), "priority": 3})
	var hit := position + forward * 0.94 + Vector3.UP * 0.96
	_node_flash(hit, accent, 0.70 if perfect else 0.38)
	if perfect:
		_emit("star", hit, GOLD, 0.33, Vector3.ONE * 0.6, Vector3.ONE * 1.06, {"billboard": true, "spin": Vector3(0, 0, 1.8), "priority": 4})
		_emit("star", hit + Vector3.UP * 0.01, WHITE, 0.19, Vector3.ONE * 0.42, Vector3.ONE * 0.78, {"billboard": true, "rotation": Vector3(0, 0, PI / 4.0), "priority": 4})
	_fragments(hit, accent, 4 if perfect else 3, 0.65, 0.32, -forward)


func dash_trail(from: Vector3, to: Vector3) -> void:
	var direction := _flat_direction(to - from)
	var side := Vector3(-direction.z, 0, direction.x)
	var back := from - direction * 0.18 + Vector3.UP * 0.30
	var front := to + Vector3.UP * 0.30
	_emit_mesh(_wedge_mesh(back, front, 0.63), back, _alpha(CYAN, 0.46), 0.28, Vector3.ONE, Vector3.ONE, {"priority": 1, "additive": true})
	for index in range(-1, 2):
		var start := back + side * index * 0.24 + Vector3.UP * (0.16 if index == 0 else 0.0)
		var end := front + side * index * 0.06
		_ribbon([start, end], WHITE if index == 0 else GOLD, 0.064 if index == 0 else 0.04, 0.22, {"priority": 2})
	_emit("fan", from + Vector3.UP * 0.06, _alpha(CYAN, 0.80), 0.30, Vector3(0.65, 1, 0.65), Vector3(1.25, 1, 1.25), {"rotation": Vector3(0, _yaw(-direction), 0), "priority": 1})


func arc(from: Vector3, to: Vector3, powered: bool = true) -> void:
	if from.distance_squared_to(to) < 0.003:
		return
	var accent := CYAN if powered else GOLD
	var width := 0.145 if powered else 0.11
	var path := _jagged_path(from, to, clampf(from.distance_to(to) * 0.048, 0.08, 0.35), 7)
	_ribbon(path, _alpha(BLUE, 0.25), width * 2.4, 0.30, {"additive": true, "priority": 2, "flicker": true})
	_ribbon(path, accent, width, 0.255, {"priority": 4, "flicker": true})
	_ribbon(path, WHITE, width * 0.31, 0.235, {"priority": 4, "flicker": true})
	var direction := (to - from).normalized()
	var side := direction.cross(Vector3.UP).normalized()
	if side.length_squared() < 0.01:
		side = Vector3.RIGHT
	for index in [2, 4]:
		var sign_value := -1.0 if index == 2 else 1.0
		var root: Vector3 = path[index]
		var tip := root + direction * 0.5 + side * sign_value * 0.45 + Vector3.UP * 0.14
		var fork := _jagged_path(root, tip, 0.07, 3)
		_ribbon(fork, _alpha(accent, 0.85), 0.052, 0.23, {"priority": 2, "delay": 0.03})
		_ribbon(fork, WHITE, 0.018, 0.19, {"priority": 2, "delay": 0.03})
	_node_flash(to, GOLD if powered else CYAN, 0.40)


func totem_cast(position: Vector3) -> void:
	_emit("ring_wide", position + Vector3.UP * 0.07, _alpha(CYAN, 0.84), 0.46, Vector3(0.18, 1, 0.18), Vector3(1.18, 1, 1.18), {"priority": 2})
	_emit("ticks", position + Vector3.UP * 0.09, GOLD, 0.60, Vector3(0.68, 1, 0.68), Vector3(0.90, 1, 0.90), {"spin": Vector3(0, 1.6, 0), "priority": 2})
	for i in range(3):
		_emit("ring_thin", position + Vector3.UP * (0.20 + i * 0.18), _alpha(CYAN if i % 2 == 0 else GOLD, 0.9), 0.46,
			Vector3(0.49, 1, 0.49), Vector3(0.20, 1, 0.20), {"velocity": Vector3.UP * 1.6, "delay": i * 0.055, "priority": 2})
	_node_flash(position + Vector3.UP * 1.28, GOLD, 0.47)
	_fragments(position + Vector3.UP * 0.40, CYAN, 4, 0.6, 0.40)


func _emit(kind: String, position: Vector3, color: Color, life: float, scale_from: Vector3, scale_to: Vector3, options: Dictionary = {}) -> void:
	_emit_mesh(_mesh(kind), position, color, life, scale_from, scale_to, options)


func _emit_mesh(mesh: Mesh, position: Vector3, color: Color, life: float, scale_from: Vector3, scale_to: Vector3, options: Dictionary = {}) -> void:
	var slot := _acquire(int(options.get("priority", 1)))
	if slot.is_empty():
		return
	var node: MeshInstance3D = slot["node"]
	var material: StandardMaterial3D = slot["material"]
	slot.clear()
	slot.merge({"node": node, "material": material, "position": position, "color": color, "life": maxf(life, 0.03),
		"scale_from": scale_from, "scale_to": scale_to, "velocity": Vector3.ZERO, "acceleration": Vector3.ZERO,
		"rotation": Vector3.ZERO, "spin": Vector3.ZERO, "age": -float(options.get("delay", 0.0)), "priority": 1,
		"fade_in": 0.018, "fade_out": maxf(life * 0.65, 0.02), "flicker": false, "phase": _random.randf() * TAU,
		"orbit_radius": 0.0, "orbit_angle": 0.0, "orbit_speed": 0.0})
	slot.merge(options, true)
	material.albedo_color = color
	material.blend_mode = BaseMaterial3D.BLEND_MODE_ADD if bool(options.get("additive", false)) else BaseMaterial3D.BLEND_MODE_MIX
	material.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED if bool(options.get("billboard", false)) else BaseMaterial3D.BILLBOARD_DISABLED
	node.mesh = mesh
	node.visible = float(slot["age"]) >= 0.0
	node.global_transform = Transform3D(Basis.from_euler(slot["rotation"]).scaled(scale_from), position)
	_active.append(slot)
	_peak_active = maxi(_peak_active, _active.size())


func _acquire(priority: int) -> Dictionary:
	if not _free.is_empty():
		return _free.pop_back()
	if _allocated < MAX_PRIMITIVES:
		var node := MeshInstance3D.new()
		node.name = "CombatPrimitive_%03d" % _allocated
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		node.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
		var material := StandardMaterial3D.new()
		material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		material.cull_mode = BaseMaterial3D.CULL_DISABLED
		material.no_depth_test = false
		material.disable_receive_shadows = true
		node.material_override = material
		add_child(node)
		_allocated += 1
		return {"node": node, "material": material}
	# Decorative debris cannot evict gameplay silhouettes. Reject it before the
	# linear victim scan when dense reactions fill the pool.
	if priority<=0:
		_dropped+=1
		return {}
	var victim := -1
	var lowest := 999
	var oldest := -1.0
	for i in range(_active.size()):
		var candidate: Dictionary = _active[i]
		var candidate_priority := int(candidate["priority"])
		var fraction := float(candidate["age"]) / float(candidate["life"])
		if candidate_priority < lowest or (candidate_priority == lowest and fraction > oldest):
			lowest = candidate_priority
			oldest = fraction
			victim = i
	if victim < 0 or lowest > priority:
		_dropped += 1
		return {}
	_recycle(victim)
	return _free.pop_back()


func _recycle(index: int) -> void:
	var slot: Dictionary = _active[index]
	(slot["node"] as MeshInstance3D).visible = false
	_active.remove_at(index)
	_free.append(slot)


func _node_flash(position: Vector3, color: Color, size: float) -> void:
	_emit("star", position, _alpha(color, 0.95), 0.24, Vector3.ONE * size * 0.65, Vector3.ONE * size, {"billboard": true, "priority": 3})
	_emit("star", position, WHITE, 0.135, Vector3.ONE * size * 0.45, Vector3.ONE * size * 0.65, {"billboard": true, "rotation": Vector3(0, 0, PI / 4), "priority": 4})
	_emit("ring_thin", position, _alpha(color, 0.9), 0.29, Vector3.ONE * 0.12, Vector3.ONE * size * 1.5, {"priority": 2})


func _fragments(position: Vector3, color: Color, count: int, strength: float, life: float, drift: Vector3 = Vector3.ZERO) -> void:
	for i in range(mini(count, 8)):
		var angle := TAU * i / maxf(count, 1) + _random.randf_range(-0.25, 0.25)
		var velocity := Vector3(cos(angle), _random.randf_range(0.65, 1.3), sin(angle)) * strength * 2.0 + drift
		var size := _random.randf_range(0.09, 0.16) * strength
		_emit("shard", position, color if i % 3 != 0 else GOLD, life, Vector3(size, size * 1.8, size), Vector3(size * 0.20, size * 0.5, size * 0.20),
			{"velocity": velocity, "acceleration": Vector3(0, -7.0, 0), "spin": Vector3(4.1, i + 1.0, 2.2), "rotation": Vector3(angle, angle * 0.7, 0), "priority": 0})


func _storm_targets(center: Vector3, radius: float, limit: int) -> Array[Vector3]:
	var targets: Array[Vector3] = []
	if not is_instance_valid(arena):
		return targets
	var records: Variant = arena.get("enemy_records")
	if not records is Array:
		return targets
	for record: Variant in records:
		if not record is Dictionary or not bool(record.get("alive", false)):
			continue
		var node: Variant = record.get("node")
		if not is_instance_valid(node) or not node is Node3D:
			continue
		var position: Vector3 = node.global_position
		var offset := position - center
		offset.y = 0.0
		if offset.length() > radius:
			continue
		if arena.has_method("_clear_path") and not bool(arena.call("_clear_path", center, position)):
			continue
		targets.append(position)
		if targets.size() >= limit:
			break
	return targets


func _ribbon(points: Array, color: Color, width: float, life: float, options: Dictionary = {}) -> void:
	if points.size() < 2:
		return
	var origin: Vector3 = points[0]
	var view_direction := Vector3(0, 0.8, 0.6)
	var camera := get_viewport().get_camera_3d()
	if camera != null:
		view_direction = camera.global_basis.z.normalized()
	var vertices := PackedVector3Array()
	var indices := PackedInt32Array()
	for i in range(points.size()):
		var before: Vector3 = points[maxi(0, i - 1)]
		var after: Vector3 = points[mini(points.size() - 1, i + 1)]
		var tangent := (after - before).normalized()
		var side := tangent.cross(view_direction).normalized()
		if side.length_squared() < 0.01:
			side = Vector3.RIGHT
		var local: Vector3 = points[i] - origin
		vertices.append(local - side * width * 0.5)
		vertices.append(local + side * width * 0.5)
		if i > 0:
			var k := i * 2
			indices.append_array(PackedInt32Array([k - 2, k - 1, k, k - 1, k + 1, k]))
	_emit_mesh(_array_mesh(vertices, indices), origin, color, life, Vector3.ONE, Vector3.ONE, options)


func _jagged_path(from: Vector3, to: Vector3, jitter: float, segments: int) -> Array:
	var path: Array = []
	var direction := (to - from).normalized()
	var side := direction.cross(Vector3.UP).normalized()
	if side.length_squared() < 0.01:
		side = Vector3.RIGHT
	var depth := direction.cross(side).normalized()
	for i in range(segments + 1):
		var point := from.lerp(to, float(i) / segments)
		if i > 0 and i < segments:
			point += side * jitter * (1.0 if i % 2 else -1.0) * _random.randf_range(0.7, 1.2)
			point += depth * _random.randf_range(-jitter * 0.35, jitter * 0.35)
		path.append(point)
	return path


func _mesh(kind: String) -> Mesh:
	if _mesh_cache.has(kind):
		return _mesh_cache[kind]
	var vertices := PackedVector3Array()
	var indices := PackedInt32Array()
	match kind:
		"ring_thin", "ring_wide", "disc", "fan":
			var count := 48 if kind != "fan" else 20
			var inner := 0.90 if kind == "ring_thin" else (0.70 if kind == "ring_wide" else (0.67 if kind == "fan" else 0.0))
			var span := TAU if kind != "fan" else PI * 0.72
			for i in range(count + 1):
				var angle := -span * 0.5 + float(i) / count * span
				var vector := Vector3(sin(angle), 0, -cos(angle))
				vertices.append(vector)
				vertices.append(vector * inner)
				if i > 0:
					var k := i * 2
					indices.append_array(PackedInt32Array([k - 2, k - 1, k, k - 1, k + 1, k]))
		"shield_arc":
			for i in range(19):
				var angle := deg_to_rad(-62.0 + i * 124.0 / 18.0)
				var rim := Vector3(sin(angle), 0, -cos(angle))
				vertices.append(rim + Vector3.UP * 0.16)
				vertices.append(rim + Vector3.UP * 1.42)
				if i > 0:
					var k := i * 2
					indices.append_array(PackedInt32Array([k - 2, k, k - 1, k - 1, k, k + 1]))
		"shield":
			vertices = PackedVector3Array([Vector3(0, 0, 0), Vector3(-0.40, 0, 0.27), Vector3(0.40, 0, 0.27), Vector3(0.46, 0, -0.25), Vector3(0, 0, -0.68), Vector3(-0.46, 0, -0.25)])
			for i in range(1, 6):
				indices.append_array(PackedInt32Array([0, i, 1 if i == 5 else i + 1]))
		"shard":
			vertices = PackedVector3Array([Vector3(0, 1, 0), Vector3(0, -1, 0), Vector3(1, 0, 0), Vector3(0, 0, 1), Vector3(-1, 0, 0), Vector3(0, 0, -1)])
			indices = PackedInt32Array([0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 2, 1, 3, 2, 1, 4, 3, 1, 5, 4, 1, 2, 5])
		"star":
			vertices.append(Vector3.ZERO)
			for i in range(16):
				var angle := i * TAU / 16
				var radius := 1.0 if i % 4 == 0 else (0.65 if i % 2 == 0 else 0.20)
				vertices.append(Vector3(cos(angle) * radius, sin(angle) * radius, 0))
			for i in range(1, 17):
				indices.append_array(PackedInt32Array([0, i, 1 if i == 16 else i + 1]))
		"ticks":
			for i in range(16):
				var angle := i * TAU / 16
				var outward := Vector3(cos(angle), 0, sin(angle))
				var tangent := Vector3(-sin(angle), 0, cos(angle))
				var k := vertices.size()
				vertices.append(outward * 0.88 - tangent * 0.025)
				vertices.append(outward - tangent * 0.025)
				vertices.append(outward + tangent * 0.025)
				vertices.append(outward * 0.88 + tangent * 0.025)
				indices.append_array(PackedInt32Array([k, k + 1, k + 2, k, k + 2, k + 3]))
		"rune":
			vertices = PackedVector3Array([Vector3(-0.65, 0, 0.35), Vector3(-0.25, 0, -0.50), Vector3(0.05, 0, -0.15), Vector3(0.4, 0, -0.75), Vector3(0.67, 0, -0.52), Vector3(0.14, 0, 0.54), Vector3(-0.15, 0, 0.17), Vector3(-0.4, 0, 0.58)])
			indices = PackedInt32Array([0, 1, 2, 0, 2, 7, 2, 3, 4, 2, 4, 5, 2, 5, 6, 2, 6, 7])
	var result := _array_mesh(vertices, indices)
	_mesh_cache[kind] = result
	return result


func _cracks_mesh(radius: float) -> ArrayMesh:
	var vertices := PackedVector3Array()
	var indices := PackedInt32Array()
	for i in range(7):
		var angle := i * TAU / 7.0 + 0.12
		var radial := Vector3(cos(angle), 0, sin(angle))
		var side := Vector3(-sin(angle), 0, cos(angle))
		var points := [radial * 0.3, radial * radius * 0.42 + side * 0.15, radial * radius * 0.62 - side * 0.12, radial * radius]
		for j in range(3):
			var k := vertices.size()
			var a: Vector3 = points[j]
			var b: Vector3 = points[j + 1]
			var half := (b - a).normalized().cross(Vector3.UP) * 0.024
			vertices.append_array(PackedVector3Array([a - half, a + half, b + half, b - half]))
			indices.append_array(PackedInt32Array([k, k + 1, k + 2, k, k + 2, k + 3]))
	return _array_mesh(vertices, indices)


func _wedge_mesh(from: Vector3, to: Vector3, width: float) -> ArrayMesh:
	var direction := _flat_direction(to - from)
	var side := Vector3(-direction.z, 0, direction.x)
	return _array_mesh(PackedVector3Array([Vector3.ZERO, to - from - side * width, to - from + side * width]), PackedInt32Array([0, 1, 2]))


func _array_mesh(vertices: PackedVector3Array, indices: PackedInt32Array) -> ArrayMesh:
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_INDEX] = indices
	var result := ArrayMesh.new()
	result.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return result


func _flat_direction(value: Vector3) -> Vector3:
	var flat := Vector3(value.x, 0, value.z)
	return flat.normalized() if flat.length_squared() > 0.0001 else Vector3.FORWARD


func _yaw(direction: Vector3) -> float:
	return atan2(-direction.x, -direction.z)


func _alpha(color: Color, opacity: float) -> Color:
	return Color(color.r, color.g, color.b, opacity)
