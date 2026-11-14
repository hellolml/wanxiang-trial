extends Node3D
## PAN's independent, simulation-clock-driven active skills. Positions use XZ ground space.

const SHIELD_MODEL := preload("res://assets/models/masterwork/shield_pan.glb")
const PIN := "artifact_charge_pin"
const RING := "artifact_conduction_ring"
const CYAN := Color("52ead8")
const GOLD := Color("ffcb68")
const DEFAULTS := {
	"shield_throw_cooldown": 6.0, "shield_throw_range": 8.0,
	"shield_throw_speed": 14.0, "shield_throw_damage": 36.0,
	"shield_throw_charge_factor": 0.25, "shield_throw_hit_radius": 0.72,
	"shield_throw_lifetime": 3.5, "shield_throw_catch_radius": 0.45,
	"storm_cooldown": 14.0, "storm_range": 7.0, "storm_radius": 3.0,
	"storm_duration": 3.0, "storm_damage": 24.0, "storm_charge_factor": 0.15,
	"storm_first_pulse": 0.4, "storm_pulse_interval": 0.8, "storm_pulses": 3,
	"skill_cast_lock": 0.3,
}
const HEIGHT := 0.8
const WALL_MARGIN := 0.035

var arena: Node3D
var shield_throw_cd := 0.0
var storm_cd := 0.0
var _shield: Dictionary = {}
var _storms: Array[Dictionary] = []
var _sparks: Array[Dictionary] = []
var _was_alive := true
var forms


func _ready() -> void:
	# Ground fields and transient sparks are static. The travelling shield opts in
	# separately and resets its interpolation history after setting its spawn point.
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	forms=preload("res://combat/shield_forms.gd").new()
	forms.host=self
	forms.arena=arena
	add_child(forms)


func _physics_process(delta: float) -> void:
	if arena == null or arena.player == null:
		return
	if not arena.player.rules.alive:
		clear()
		_was_alive = false
		return
	if not _was_alive:
		reset()
	if not arena.is_simulating():
		return
	delta = maxf(0.0, delta)
	shield_throw_cd = maxf(0.0, shield_throw_cd - delta)
	storm_cd = maxf(0.0, storm_cd - delta)
	_update_sparks(delta)
	_update_shield(delta)
	_update_storms(delta)
	forms.tick(delta)


func cast_shield() -> bool:
	if not arena.growth.shield_form.is_empty():
		return forms.cast(arena.growth.shield_form)
	if not _can_cast("回旋飞盾", shield_throw_cd):
		return false
	if not _shield.is_empty():
		_hint("飞盾尚未回收。")
		return false
	var direction: Vector3 = arena.player.aim
	direction.y = 0.0
	if direction.length_squared() < 0.0001:
		_hint("先选择飞盾方向。")
		return false
	direction = direction.normalized()
	var packet := _take_charge()
	var visual := Node3D.new()
	visual.name = "ReturningShield"
	visual.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_ON
	add_child(visual)
	visual.position = arena.player.position + Vector3.UP * HEIGHT
	visual.reset_physics_interpolation()
	var model: Node3D = SHIELD_MODEL.instantiate()
	visual.add_child(model)
	model.scale = Vector3.ONE * 0.8
	# Rest mesh faces -Z. Lean the spinning copy to expose its coloured face overhead.
	model.rotation.x = deg_to_rad(-28.0)
	var rim := _ring(0.5, 0.035, GOLD)
	visual.add_child(rim)
	_shield = {
		"node": visual, "direction": direction, "returning": false,
		"trail_position":visual.position,
		"distance": 0.0, "age": 0.0, "out_hits": [], "back_hits": [],
		"packet": packet, "visited": [], "settings": _settings(),
		"damage": _value("shield_throw_damage") + float(packet.get("charge_used", 0.0)) * _value("shield_throw_charge_factor"),
	}
	shield_throw_cd = _value("shield_throw_cooldown")
	if arena.wanxiang != null:arena.wanxiang.on_cast("skill_shield_throw",arena.player.position)
	_begin_cast_motion()
	arena.combat_vfx.shield_cast(arena.player.position, direction, float(packet.get("charge_used", 0.0)) > 0.0)
	arena._sound("attack")
	return true


func cast_storm() -> bool:
	if not _can_cast("雷暴领域", storm_cd):
		return false
	var center: Vector3 = arena.mouse_ground_point()
	center.y = 0.0
	var difference: Vector3 = center - arena.player.position
	difference.y = 0.0
	if difference.length() > _value("storm_range"):
		center = arena.player.position + difference.normalized() * _value("storm_range")
		center.y = 0.0
	if not arena._clear_path(arena.player.position, center) or not _valid_storm_center(center):
		_hint("这里无法唤雷，请选择视线内的空地。电荷已保留。")
		return false
	# Validate everything before releasing charge or starting either cooldown.
	var packet := _take_charge()
	var visual := Node3D.new()
	visual.name = "StormField"
	add_child(visual)
	visual.position = center + Vector3.UP * 0.07
	visual.add_child(_ring(_value("storm_radius"), 0.045, CYAN))
	visual.add_child(_ring(_value("storm_radius") - 0.15, 0.015, GOLD))
	for i in range(6):
		var mark := _ring(0.11, 0.03, GOLD)
		mark.position = Vector3(cos(i * TAU / 6.0), 0.0, sin(i * TAU / 6.0)) * (_value("storm_radius") - 0.4)
		visual.add_child(mark)
	_storms.append({
		"node": visual, "center": center, "age": 0.0, "pulses": 0,
		"packet": packet, "visited": [], "settings": _settings(),
		"damage": _value("storm_damage") + float(packet.get("charge_used", 0.0)) * _value("storm_charge_factor"),
	})
	storm_cd = _value("storm_cooldown")
	if arena.wanxiang != null:arena.wanxiang.on_cast("skill_storm",center)
	_begin_cast_motion()
	arena.combat_vfx.storm_cast(center, _value("storm_radius"), float(packet.get("charge_used", 0.0)) > 0.0, _value("storm_duration"))
	arena._sound("deploy")
	return true


func snapshot() -> Dictionary:
	return {
		"shield_throw_cd": shield_throw_cd, "storm_cd": storm_cd,
		"shield_in_flight": not _shield.is_empty() or (forms!=null and not forms.active.is_empty()), "storm_count": _storms.size(),
	}


func clear() -> void:
	# Cooldowns survive cancellation; reset() is explicitly for respawn/restart.
	for child in get_children():
		if child!=forms:child.queue_free()
	if forms!=null:forms.clear()
	_shield.clear()
	_storms.clear()
	_sparks.clear()


func reset() -> void:
	clear()
	shield_throw_cd = 0.0
	storm_cd = 0.0
	_was_alive = true


func _can_cast(label: String, cooldown: float) -> bool:
	if arena == null or arena.player == null:
		return false
	if not arena.player.rules.alive:
		_hint("倒下时无法施放技能。")
		return false
	if not arena.is_simulating():
		_hint("暂停时无法施放技能。")
		return false
	if arena.player.dash_time > 0.0:
		_hint("先结束冲刺，再施放技能。")
		return false
	if cooldown > 0.0:
		_hint("%s还需 %.1f 秒。" % [label, cooldown])
		return false
	return true


func _begin_cast_motion() -> void:
	# Directly redirect held block energy into this skill. stop_block() would
	# release a second ordinary arc, and must not run for this transition.
	arena.player.blocking = false
	arena.player.block_time = 0.0
	if arena.player.block_indicator != null:
		arena.player.block_indicator.visible = false
	arena.player.attack_time = maxf(arena.player.attack_time, _value("skill_cast_lock"))
	arena.player.attack_cd = maxf(arena.player.attack_cd, _value("skill_cast_lock"))
	arena.player.play_motion("attack", true)


func _value(key: String) -> float:
	var settings: Dictionary = arena.player.rules.config.get("skills", {})
	return float(settings.get(key, DEFAULTS[key]))


func _settings() -> Dictionary:
	var settings: Dictionary = {}
	for key in DEFAULTS:
		settings[key] = _value(key)
	return settings

func _shield_value(key: String) -> float:
	return float(_shield["settings"][key])

func _storm_value(storm: Dictionary, key: String) -> float:
	return float(storm["settings"][key])


func _hint(message: String) -> void:
	if arena != null and arena.hud != null:
		arena.hud.show_toast(message)


func _take_charge() -> Dictionary:
	if arena.player.rules.has_artifact(PIN) and arena.player.rules.charge > 0.0:
		return arena.player.rules.release_charge(true)
	return {"success": false, "charge_used": 0.0, "root_id": "", "damage": 0.0}


func _valid_storm_center(center: Vector3) -> bool:
	if arena._valid_deploy(center):
		return true
	# Totems need an unoccupied footprint; an area attack may overlap units.
	# Keep the same boundary and solid-body test when bypassing only that occupancy rule.
	if not arena.get_play_bounds().grow(-0.3).has_point(Vector2(center.x, center.z)):
		return false
	var shape := SphereShape3D.new()
	shape.radius = 0.4
	var query := PhysicsShapeQueryParameters3D.new()
	query.shape = shape
	query.transform.origin = center + Vector3.UP * 0.6
	query.collision_mask = 1
	return get_world_3d().direct_space_state.intersect_shape(query, 1).is_empty()


func _update_shield(delta: float) -> void:
	if _shield.is_empty():
		return
	_shield["age"] = float(_shield["age"]) + delta
	if float(_shield["age"]) >= _shield_value("shield_throw_lifetime"):
		_remove_shield()
		return
	# Split at the turnaround so even a slow frame preserves two distinct hit ledgers.
	var remaining := delta
	for iteration in range(4):
		if remaining <= 0.000001 or _shield.is_empty():
			break
		var node: Node3D = _shield["node"]
		var from := node.position
		var direction: Vector3 = _shield["direction"]
		var distance := _shield_value("shield_throw_speed") * remaining
		if bool(_shield["returning"]):
			var to_player: Vector3 = arena.player.position + Vector3.UP * HEIGHT - from
			to_player.y = 0.0
			if to_player.length() <= _shield_value("shield_throw_catch_radius"):
				_remove_shield()
				break
			direction = to_player.normalized()
			distance = minf(distance, to_player.length())
		else:
			distance = minf(distance, maxf(0.0, _shield_value("shield_throw_range") - float(_shield["distance"])))
		var to := from + direction * distance
		var ray := PhysicsRayQueryParameters3D.create(from, to, 1)
		var wall := get_world_3d().direct_space_state.intersect_ray(ray)
		if not wall.is_empty():
			distance = maxf(0.0, from.distance_to(wall["position"]) - WALL_MARGIN)
			to = from + direction * distance
		node.position = to
		node.rotation.y += distance * 2.0
		var trail_position: Vector3 = _shield["trail_position"]
		if trail_position.distance_to(to) >= 0.5:
			arena.combat_vfx.shield_trail(trail_position, to, float(_shield["packet"].get("charge_used", 0.0)) > 0.0)
			_shield["trail_position"] = to
		_shield_hits(from, to, direction)
		if distance > 0.005:
			_spark_line(from, to, CYAN, 0.027, 0.16)
			_spark_line(from + Vector3.UP * 0.08, to + Vector3.UP * 0.08, GOLD, 0.012, 0.1)
		remaining -= distance / maxf(0.01, _shield_value("shield_throw_speed"))
		if bool(_shield["returning"]):
			# A player may cross behind cover while the shield is out. Dissolve at
			# that cover instead of homing through it and damaging the far side.
			if not wall.is_empty() or to.distance_to(arena.player.position + Vector3.UP * HEIGHT) <= _shield_value("shield_throw_catch_radius"):
				_remove_shield()
			break
		_shield["distance"] = float(_shield["distance"]) + distance
		if not wall.is_empty() or float(_shield["distance"]) >= _shield_value("shield_throw_range") - 0.0001:
			_shield["returning"] = true
		else:
			break


func _shield_hits(from: Vector3, to: Vector3, direction: Vector3) -> void:
	var ledger: Array = _shield["back_hits"] if bool(_shield["returning"]) else _shield["out_hits"]
	for enemy: Dictionary in arena.enemy_records:
		if not bool(enemy["alive"]) or enemy["id"] in ledger:
			continue
		var target: Vector3 = enemy["node"].position
		if _segment_visible(from, to, target, _shield_value("shield_throw_hit_radius")):
			ledger.append(enemy["id"])
			arena._damage_enemy(enemy, float(_shield["damage"]),arena.wanxiang.context("skill_shield_throw",["physical"]))
			if arena.adventure != null and bool(_shield["returning"]):
				arena.adventure.shield_return_hit(enemy,float(_shield["damage"]))
	for candidate: Dictionary in arena._candidates():
		if candidate["kind"] == "conductor" and _segment_visible(from, to, candidate["position"], _shield_value("shield_throw_hit_radius")):
			_chain(_shield, candidate, to, direction)


func _segment_visible(from: Vector3, to: Vector3, target: Vector3, radius: float) -> bool:
	var nearest := Geometry2D.get_closest_point_to_segment(Vector2(target.x, target.z), Vector2(from.x, from.z), Vector2(to.x, to.z))
	if nearest.distance_to(Vector2(target.x, target.z)) > radius:
		return false
	return arena._clear_path(Vector3(nearest.x, 0.0, nearest.y), target)


func _remove_shield() -> void:
	if not _shield.is_empty() and is_instance_valid(_shield["node"]):
		_shield["node"].queue_free()
	_shield.clear()


func _update_storms(delta: float) -> void:
	for i in range(_storms.size() - 1, -1, -1):
		var storm: Dictionary = _storms[i]
		storm["age"] = float(storm["age"]) + delta
		var interval := maxf(0.01, _storm_value(storm, "storm_pulse_interval"))
		# Catch up every scheduled pulse, including frames that cross field expiry.
		while int(storm["pulses"]) < int(_storm_value(storm, "storm_pulses")) and float(storm["age"]) + 0.000001 >= _storm_value(storm, "storm_first_pulse") + int(storm["pulses"]) * interval:
			_storm_pulse(storm)
			storm["pulses"] = int(storm["pulses"]) + 1
		var last_pulse := _storm_value(storm, "storm_first_pulse") + (int(_storm_value(storm, "storm_pulses")) - 1) * interval
		if float(storm["age"]) >= maxf(_storm_value(storm, "storm_duration"), last_pulse):
			storm["node"].queue_free()
			_storms.remove_at(i)


func _storm_pulse(storm: Dictionary) -> void:
	var center: Vector3 = storm["center"]
	for enemy: Dictionary in arena.enemy_records:
		if not bool(enemy["alive"]):
			continue
		var target: Vector3 = enemy["node"].position
		if center.distance_to(target) <= _storm_value(storm, "storm_radius") and arena._clear_path(center, target):
			arena._damage_enemy(enemy, float(storm["damage"]), arena.wanxiang.context("skill_storm",["shock"]))
	for candidate: Dictionary in arena._candidates():
		if candidate["kind"] == "conductor" and center.distance_to(candidate["position"]) <= _storm_value(storm, "storm_radius") and arena._clear_path(center, candidate["position"]):
			_chain(storm, candidate, center, arena.player.aim)
	arena.combat_vfx.storm_strike(center, _storm_value(storm, "storm_radius"), float(storm["packet"].get("charge_used", 0.0)) > 0.0)
	arena._sound("lightning")


func _chain(instance: Dictionary, first: Dictionary, origin: Vector3, direction: Vector3) -> void:
	var packet: Dictionary = instance["packet"]
	var visited: Array = instance["visited"]
	if not bool(packet.get("success", false)) or not arena.player.rules.has_artifact(RING) or first["id"] in visited:
		return
	if not arena.has_method("emit_skill_arc"):
		return
	var emitted := packet.duplicate(true)
	emitted["visited"] = visited.duplicate()
	# One release owns the whole skill. Additional pulses never mint a new root.
	var result: Dictionary = arena.emit_skill_arc(first, emitted, origin, direction)
	if first["id"] not in visited:
		visited.append(first["id"])
	for id: Variant in result.get("visited", []):
		if id not in visited:
			visited.append(id)


func _ring(radius: float, thickness: float, color: Color) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	var mesh := TorusMesh.new()
	mesh.inner_radius = maxf(0.01, radius - thickness)
	mesh.outer_radius = radius + thickness
	mesh.rings = 48
	mesh.ring_segments = 6
	node.mesh = mesh
	node.material_override = _glow(color)
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return node


func _glow(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return material


func _spark_line(from: Vector3, to: Vector3, color: Color, thickness: float, lifetime: float) -> void:
	var line: MeshInstance3D = arena._beam(from, to, color, thickness)
	line.material_override = _glow(color)
	line.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(line)
	_sparks.append({"node": line, "ttl": lifetime})


func _bolt(point: Vector3) -> void:
	var previous := point + Vector3.UP * 3.0
	for i in range(1, 5):
		var next := point + Vector3.UP * (3.0 - i * 0.7)
		if i < 4:
			next.x += 0.17 if i % 2 == 0 else -0.17
		_spark_line(previous, next, CYAN if i % 2 == 0 else GOLD, 0.035, 0.2)
		previous = next


func _update_sparks(delta: float) -> void:
	for i in range(_sparks.size() - 1, -1, -1):
		_sparks[i]["ttl"] = float(_sparks[i]["ttl"]) - delta
		if float(_sparks[i]["ttl"]) <= 0.0:
			_sparks[i]["node"].queue_free()
			_sparks.remove_at(i)
