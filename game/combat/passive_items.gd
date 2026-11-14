extends Node3D
## Autonomous item effects. Rules own equipment; arena remains the sole damage authority.
## All positions are world-space, while LOS queries use ground-space endpoints.

const ORBIT := "artifact_orbit_blades"
const SPRITE := "artifact_storm_sprite"
const PIN := "artifact_charge_pin"
const RING := "artifact_conduction_ring"
const MODEL_ROOT := "res://assets/models/refined/"
const ORBIT_RADII := [1.8, 2.1, 2.4]
const ORBIT_DAMAGE := [18.0, 26.0, 34.0]
const SPRITE_RANGES := [6.0, 6.5, 7.0]
const SPRITE_DAMAGE := [16.0, 24.0, 32.0]
const SPRITE_INTERVALS := [2.0, 1.6, 1.2]
const BLADE_HIT_COOLDOWN := 0.65
const BLADE_HIT_RADIUS := 0.62
const ORBIT_SPEED := 2.5
const BLADE_HEIGHT := 0.92
const MAX_SWEEP_STEPS := 96
const TELEPORT_DISTANCE := 2.8
const CYAN := Color("49e9ee")
const GOLD := Color("ffcf57")

var arena: Node3D
var _orbit_level := 0
var _sprite_level := 0
var _blades: Array[Node3D] = []
var _sprite: Node3D
var _model_cache: Dictionary = {}
var _blade_ready_at: Dictionary = {}
var _clock := 0.0
var _angle := 0.0
var _sprite_angle := 0.7
var _sprite_cd := 0.0
var _trail_clock := 0.0
var _last_position := Vector3.ZERO
var _has_position := false
var _was_alive := true
var _orbit_hits := 0
var _sprite_shots := 0
var _sprite_chain_hits := 0
var _charge_gained := 0.0
var _history_reset_events := 0


func _ready() -> void:
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	refresh()


func refresh() -> void:
	if not _host_ready():
		return
	_orbit_level = _level(ORBIT)
	_sprite_level = _level(SPRITE)
	if not bool(arena.player.rules.alive):
		clear()
		_was_alive = false
		return
	var count := _orbit_level + 2 if _orbit_level > 0 else 0
	while _blades.size() > count:
		_retire(_blades.pop_back())
	while _blades.size() < count:
		_blades.append(_visual(ORBIT, 0.67))
	for blade in _blades:
		_upgrade_placeholder(blade, ORBIT, 0.67)
	if _sprite_level == 0 and is_instance_valid(_sprite):
		_retire(_sprite)
		_sprite = null
	elif _sprite_level > 0 and not is_instance_valid(_sprite):
		_sprite = _visual(SPRITE, 0.82)
	if _sprite_level > 0:
		_upgrade_placeholder(_sprite, SPRITE, 0.82)
		# Upgrading cannot grant an extra immediate shot, but can shorten its wait.
		_sprite_cd = minf(_sprite_cd, SPRITE_INTERVALS[_sprite_level - 1])
	var center: Vector3 = arena.player.global_position
	_last_position = center
	_has_position = true
	_position_visuals(center, true)


func _physics_process(delta: float) -> void:
	if not _host_ready():
		return
	if not bool(arena.player.rules.alive):
		if _was_alive or not _blades.is_empty() or is_instance_valid(_sprite):
			clear()
		_was_alive = false
		return
	if not _was_alive:
		reset()
	if not arena.is_simulating() or not is_finite(delta) or delta <= 0.0:
		return
	var destination: Vector3 = arena.player.global_position
	var origin := _last_position if _has_position else destination
	var reset_history := not _has_position
	# Ordinary movement/dash is swept. Teleports and respawns start a new orbit at
	# the destination rather than drawing damaging blade paths across the arena.
	if origin.distance_to(destination) > TELEPORT_DISTANCE:
		origin = destination
		reset_history = true
	var sweep_length := origin.distance_to(destination) + ORBIT_SPEED * _radius() * delta
	var steps := clampi(int(ceil(maxf(delta / 0.05, sweep_length / 0.24))), 1, MAX_SWEEP_STEPS)
	var step_delta := delta / steps
	var center := origin
	for step in range(steps):
		var next_center := origin.lerp(destination, float(step + 1) / steps)
		var next_angle := _angle + ORBIT_SPEED * step_delta
		_clock += step_delta
		_sweep_blades(center, next_center, _angle, next_angle)
		_angle = fposmod(next_angle, TAU)
		_sprite_angle = fposmod(_sprite_angle - step_delta * 0.85, TAU)
		_sprite_cd = maxf(0.0, _sprite_cd - step_delta)
		if _sprite_level > 0 and _sprite_cd <= 0.000001:
			_fire_sprite(next_center)
		center = next_center
	_last_position = destination
	_has_position = true
	_position_visuals(destination, reset_history)
	_trail_clock += delta
	if _trail_clock >= 0.15 and _orbit_level > 0:
		_trail_clock = fmod(_trail_clock, 0.15)
		# One orbiting glint per update keeps the five-blade version readable.
		var blade := _blades[int(_clock * 7.0) % _blades.size()]
		var point := blade.global_position + Vector3.UP * 0.12
		var tangent := Vector3(-sin(_angle), 0, cos(_angle))
		_fx("shield_trail", [point - tangent * 0.24, point, false])
	for key: Variant in _blade_ready_at.keys():
		if float(_blade_ready_at[key]) < _clock - 0.1:
			_blade_ready_at.erase(key)


func snapshot() -> Dictionary:
	var blades_ready := not _blades.is_empty()
	for blade in _blades:
		blades_ready = blades_ready and bool(blade.get_meta("real_model", false))
	return {
		"orbit_level": _orbit_level, "blade_count": _blades.size(),
		"orbit_radius": _radius(), "orbit_damage": ORBIT_DAMAGE[_orbit_level - 1] if _orbit_level > 0 else 0.0,
		"sprite_level": _sprite_level, "sprite_count": 1 if is_instance_valid(_sprite) else 0,
		"sprite_cooldown": _sprite_cd,
		"sprite_interval": SPRITE_INTERVALS[_sprite_level - 1] if _sprite_level > 0 else 0.0,
		"sprite_range": SPRITE_RANGES[_sprite_level - 1] if _sprite_level > 0 else 0.0,
		"sprite_damage": SPRITE_DAMAGE[_sprite_level - 1] if _sprite_level > 0 else 0.0,
		"clock": _clock, "orbit_angle": _angle, "orbit_hits": _orbit_hits,
		"sprite_shots": _sprite_shots, "sprite_chain_hits": _sprite_chain_hits,
		"charge_gained": _charge_gained, "hit_ledger_size": _blade_ready_at.size(),
		"history_reset_events": _history_reset_events,
		"orbit_models_ready": blades_ready,
		"sprite_model_ready": is_instance_valid(_sprite) and bool(_sprite.get_meta("real_model", false)),
	}


func clear() -> void:
	_orbit_level = 0
	_sprite_level = 0
	for blade in _blades:
		_retire(blade)
	_blades.clear()
	if is_instance_valid(_sprite):
		_retire(_sprite)
	_sprite = null
	_blade_ready_at.clear()
	_has_position = false
	_trail_clock = 0.0


func reset() -> void:
	clear()
	_clock = 0.0
	_angle = 0.0
	_sprite_angle = 0.7
	_sprite_cd = 0.0
	_orbit_hits = 0
	_sprite_shots = 0
	_sprite_chain_hits = 0
	_charge_gained = 0.0
	_was_alive = true
	refresh()


func _sweep_blades(from: Vector3, to: Vector3, from_angle: float, to_angle: float) -> void:
	if _orbit_level == 0 or _blades.is_empty():
		return
	var radius := _radius()
	for index in range(_blades.size()):
		var phase := TAU * index / _blades.size()
		var start := from + Vector3(cos(from_angle + phase), 0, sin(from_angle + phase)) * radius
		var end := to + Vector3(cos(to_angle + phase), 0, sin(to_angle + phase)) * radius
		for enemy: Dictionary in arena.enemy_records:
			if not _enemy_alive(enemy):
				continue
			var id := _enemy_id(enemy)
			if _clock + 0.000001 < float(_blade_ready_at.get(id, 0.0)):
				continue
			var target := _enemy_position(enemy)
			var closest := Geometry2D.get_closest_point_to_segment(Vector2(target.x, target.z), Vector2(start.x, start.z), Vector2(end.x, end.z))
			if closest.distance_squared_to(Vector2(target.x, target.z)) > BLADE_HIT_RADIUS * BLADE_HIT_RADIUS:
				continue
			var blade_point := Vector3(closest.x, to.y, closest.y)
			if not _line_clear(to, target) or not _line_clear(blade_point, target):
				continue
			# Claim before damage: kill/XP callbacks cannot re-enter and duplicate it.
			_blade_ready_at[id] = _clock + BLADE_HIT_COOLDOWN
			_orbit_hits += 1
			arena._damage_enemy(enemy, ORBIT_DAMAGE[_orbit_level - 1], arena.wanxiang.context("artifact_orbit_blades",["physical"])) if arena.get("wanxiang") != null else arena._damage_enemy(enemy, ORBIT_DAMAGE[_orbit_level - 1])
			_fx("burst", [target + Vector3.UP * 0.86, GOLD, 0.45])


func _fire_sprite(center: Vector3) -> void:
	var sprite_position := _sprite_position(center)
	var target := _nearest_enemy(center, SPRITE_RANGES[_sprite_level - 1], "", sprite_position)
	if target.is_empty():
		return
	var target_position := _enemy_position(target)
	var target_id := _enemy_id(target)
	var damage: float = SPRITE_DAMAGE[_sprite_level - 1]
	_sprite_cd = SPRITE_INTERVALS[_sprite_level - 1]
	_sprite_shots += 1
	arena._damage_enemy(target, damage, arena.wanxiang.context("artifact_storm_sprite",["shock"])) if arena.get("wanxiang") != null else arena._damage_enemy(target, damage)
	_fx("arc", [sprite_position + Vector3.UP * 0.35, target_position + Vector3.UP * 0.86, true])
	if arena.player.rules.has_artifact(PIN):
		_charge_gained += float(arena.player.rules.gain_charge(float(_sprite_level + 1)))
	# A single bounded enemy-to-enemy jump. It cannot trigger this method, release
	# a new root, award charge twice, visit totems, or re-enter the same target.
	if arena.player.rules.has_artifact(RING):
		var next := _nearest_enemy(target_position, 3.0, target_id)
		if not next.is_empty():
			var next_position := _enemy_position(next)
			_sprite_chain_hits += 1
			arena._damage_enemy(next, damage * 0.6, arena.wanxiang.context("artifact_storm_sprite",["shock"])) if arena.get("wanxiang") != null else arena._damage_enemy(next, damage * 0.6)
			_fx("arc", [target_position + Vector3.UP * 0.86, next_position + Vector3.UP * 0.86, false])


func _nearest_enemy(origin: Vector3, radius: float, excluded: String = "", extra_origin: Variant = null) -> Dictionary:
	var result: Dictionary = {}
	var best_squared := radius * radius
	for enemy: Dictionary in arena.enemy_records:
		if not _enemy_alive(enemy) or _enemy_id(enemy) == excluded:
			continue
		var target := _enemy_position(enemy)
		var flat := Vector2(target.x - origin.x, target.z - origin.z)
		var distance_squared := flat.length_squared()
		if distance_squared > best_squared or not _line_clear(origin, target):
			continue
		if extra_origin is Vector3 and not _line_clear(extra_origin, target):
			continue
		if not result.is_empty() and is_equal_approx(distance_squared, best_squared) and _enemy_id(enemy) > _enemy_id(result):
			continue
		best_squared = distance_squared
		result = enemy
	return result


func _position_visuals(center: Vector3, reset_history: bool = false) -> void:
	for index in range(_blades.size()):
		var phase := _angle + TAU * index / _blades.size()
		var blade := _blades[index]
		blade.global_position = center + Vector3(cos(phase), 0, sin(phase)) * _radius() + Vector3.UP * BLADE_HEIGHT
		blade.global_rotation = Vector3(deg_to_rad(72.0), -phase + PI * 0.5, deg_to_rad(-10.0))
		if reset_history:
			blade.reset_physics_interpolation()
	if is_instance_valid(_sprite):
		_sprite.global_position = _sprite_position(center)
		_sprite.global_rotation = Vector3(0, -_sprite_angle, 0)
		if reset_history:
			_sprite.reset_physics_interpolation()
	if reset_history:
		_history_reset_events += 1


func _sprite_position(center: Vector3) -> Vector3:
	return center + Vector3(cos(_sprite_angle) * 1.04, 1.55 + sin(_clock * 2.8) * 0.12, sin(_sprite_angle) * 1.04)


func _radius() -> float:
	return ORBIT_RADII[_orbit_level - 1] if _orbit_level > 0 else 0.0


func _host_ready() -> bool:
	return is_instance_valid(arena) and is_instance_valid(arena.player) and arena.player.rules != null


func _level(id: String) -> int:
	if arena.player.rules.has_method("artifact_level"):
		return clampi(int(arena.player.rules.artifact_level(id)), 0, 3)
	return 1 if arena.player.rules.has_artifact(id) else 0


func _line_clear(from: Vector3, to: Vector3) -> bool:
	return bool(arena._clear_path(Vector3(from.x, 0, from.z), Vector3(to.x, 0, to.z)))


func _enemy_alive(enemy: Dictionary) -> bool:
	return bool(enemy.get("alive", false)) and is_instance_valid(enemy.get("node"))


func _enemy_position(enemy: Dictionary) -> Vector3:
	return (enemy["node"] as Node3D).global_position


func _enemy_id(enemy: Dictionary) -> String:
	return str(enemy.get("id", (enemy["node"] as Node3D).get_instance_id()))


func _fx(method: String, arguments: Array) -> void:
	var effect: Variant = arena.get("combat_vfx")
	if is_instance_valid(effect) and effect.has_method(method):
		effect.callv(method, arguments)


func _visual(id: String, size: float) -> Node3D:
	var wrapper := Node3D.new()
	wrapper.name = "OrbitBlade" if id == ORBIT else "StormSprite"
	wrapper.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_ON
	add_child(wrapper)
	_install_visual(wrapper, id, size)
	return wrapper


func _install_visual(wrapper: Node3D, id: String, size: float) -> void:
	var path := preload("res://combat/wanxiang_catalog.gd").model_path(id)
	if not _model_cache.has(id) and ResourceLoader.exists(path):
		var resource: Resource = load(path)
		if resource is PackedScene:
			_model_cache[id] = resource
	if _model_cache.has(id):
		var model: Node3D = (_model_cache[id] as PackedScene).instantiate()
		model.scale = Vector3.ONE * size
		wrapper.add_child(model)
		wrapper.set_meta("real_model", true)
	else:
		# Development-only stand-in; refresh replaces it after the GLB is imported.
		var visual := MeshInstance3D.new()
		var mesh := PrismMesh.new()
		mesh.size = Vector3(0.72, 0.22, 0.28) if id == ORBIT else Vector3(0.48, 0.65, 0.40)
		visual.mesh = mesh
		var material := StandardMaterial3D.new()
		material.albedo_color = GOLD if id == ORBIT else CYAN
		material.roughness = 0.8
		visual.material_override = material
		wrapper.add_child(visual)
		wrapper.set_meta("real_model", false)


func _upgrade_placeholder(wrapper: Node3D, id: String, size: float) -> void:
	if bool(wrapper.get_meta("real_model", false)) or not ResourceLoader.exists(preload("res://combat/wanxiang_catalog.gd").model_path(id)):
		return
	for child in wrapper.get_children():
		wrapper.remove_child(child)
		child.queue_free()
	_install_visual(wrapper, id, size)


func _retire(node: Node3D) -> void:
	if is_instance_valid(node):
		node.visible = false
		remove_child(node)
		node.queue_free()
