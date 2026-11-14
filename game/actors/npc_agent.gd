extends CharacterBody3D
## Local NPC controller. setup(host, shared_record) before add_child; arena owns damage/rewards.
## Moving and attacking use physics time. No timer callbacks can fire after defeat.

const MODEL_ROOT := "res://assets/models/refined/npc_courtyard_"
const RESPAWN_TIME := 8.0
const DEATH_DISPLAY_TIME := 0.65
const SCOUT_SPEED := 2.5
const GUNNER_SPEED := 2.0
const SCOUT_REACH := 1.5
const SCOUT_WINDUP := 0.45
const GUNNER_WINDUP := 0.5
const SCOUT_COOLDOWN := 1.6
const GUNNER_COOLDOWN := 2.2
const WARNING_COLOR := Color("ff8059")

var arena: Node3D
var record: Dictionary = {}
var kind := "scout"
var spawn_position := Vector3.ZERO
var visual: Node3D
var animation: AnimationPlayer
var facing := Vector3.FORWARD
var _warning: Node3D
var _warning_material: StandardMaterial3D
var _charge: MeshInstance3D
var _collider: CollisionShape3D
var _state := "patrol"
var _clock := 0.0
var _attack_cd := 0.0
var _windup := 0.0
var _windup_direction := Vector3.FORWARD
var _alert_remaining := 0.0
var _last_seen := Vector3.ZERO
var _patrol_index := 0
var _patrol_phase := 0.0
var _patrol_wait := 0.0
var _previous_steering := Vector3.ZERO
var _avoid_side := 1.0
var _avoid_remaining := 0.0
var _dead := false
var _death_elapsed := 0.0
var _respawn_left := 0.0
var _attacks_started := 0
var _attacks_released := 0
var _melee_hits := 0
var _respawns := 0
var _animation_key := ""
var _real_model := false


func setup(host: Node3D, data: Dictionary) -> void:
	arena = host
	record = data
	kind = str(record.get("npc_kind", "scout"))
	if kind not in ["scout", "gunner"]:
		kind = "scout"
	spawn_position = record.get("spawn", record.get("position", Vector3.ZERO))
	record["node"] = self
	record["kind"] = "npc"
	record["npc_kind"] = kind
	record["spawn"] = spawn_position
	if not record.has("max_hp"):
		record["max_hp"] = 140.0 if kind == "scout" else 120.0
	if not record.has("hp"):
		record["hp"] = record["max_hp"]
	if not record.has("alive"):
		record["alive"] = true


func _ready() -> void:
	if record.is_empty():
		setup(arena, {"npc_kind":kind, "spawn":spawn_position})
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	collision_layer = 4
	collision_mask = 1
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_ON
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.34 if kind == "scout" else 0.38
	capsule.height = 1.5 if kind == "scout" else 1.7
	_collider = CollisionShape3D.new()
	_collider.shape = capsule
	_collider.position.y = capsule.height * 0.5 + 0.015
	add_child(_collider)
	visual = Node3D.new()
	visual.name = "Visual"
	add_child(visual)
	_build_model()
	_build_warning()
	var seed_value := absi(str(record.get("id", kind)).hash())
	_patrol_phase = float(seed_value % 628) * 0.01
	_avoid_side = 1.0 if seed_value % 2 == 0 else -1.0
	global_position = spawn_position
	_last_seen = spawn_position
	_sync_record()
	reset_physics_interpolation()
	_play_motion("idle")
	if not bool(record["alive"]):
		on_defeated()


func _physics_process(delta: float) -> void:
	if not _host_ready() or not is_finite(delta) or delta <= 0.0:
		return
	if not bool(record.get("alive", true)) and not _dead:
		on_defeated()
	if _dead:
		var ticking := _death_clock_running()
		if animation != null:
			animation.active = ticking and _death_elapsed < DEATH_DISPLAY_TIME
		if not ticking:
			return
		_death_elapsed += delta
		_respawn_left = maxf(0.0, _respawn_left - delta)
		record["respawn"] = _respawn_left
		if _death_elapsed >= DEATH_DISPLAY_TIME:
			visible = false
		if _respawn_left <= 0.0:
			revive()
		return
	if arena.get("wanxiang") != null and arena.wanxiang.frozen(record):
		velocity = Vector3.ZERO
		return
	var active := _world_running() and bool(arena.player.rules.alive)
	if animation != null:
		animation.active = active
	if not active:
		velocity = Vector3.ZERO
		return
	_clock += delta
	_attack_cd = maxf(0.0, _attack_cd - delta)
	_avoid_remaining = maxf(0.0, _avoid_remaining - delta)
	if _windup > 0.0:
		_update_windup(delta)
		_sync_record()
		return
	var target: Vector3 = arena.player.global_position
	var target_delta := _flat(target - global_position)
	var distance := target_delta.length()
	var sight := _line_clear(global_position, target)
	var alert_range := 9.0 if kind == "scout" else 10.0
	if distance <= alert_range and sight:
		_alert_remaining = 4.0
		_last_seen = target
	else:
		_alert_remaining = maxf(0.0, _alert_remaining - delta)
	if distance > alert_range + 4.0:
		_alert_remaining = 0.0
	var direction := Vector3.ZERO
	if _alert_remaining > 0.0:
		_state = "chase"
		if kind == "scout":
			if sight and distance <= SCOUT_REACH:
				_face(target_delta)
				if _attack_cd <= 0.0:
					_begin_attack(target_delta)
			else:
				direction = _flat(_last_seen - global_position).normalized()
		else:
			if sight and distance >= 5.0 and distance <= 7.0 and _attack_cd <= 0.0:
				_begin_attack(target_delta)
			elif sight and distance < 5.0:
				_state = "retreat"
				direction = -target_delta.normalized()
			elif distance > 6.4 or not sight:
				direction = _flat(_last_seen - global_position).normalized()
			else:
				_face(target_delta)
	else:
		_state = "patrol"
		direction = _patrol_direction(delta)
	if _windup > 0.0:
		velocity = Vector3.ZERO
		_sync_record()
		return
	_move(direction, delta)
	_sync_record()


func on_defeated() -> void:
	# Called by the arena and also detected from the shared record; idempotent.
	if _dead:
		return
	_dead = true
	record["alive"] = false
	record["hp"] = 0.0
	_state = "dead"
	_death_elapsed = 0.0
	_respawn_left = RESPAWN_TIME
	record["respawn"] = _respawn_left
	_cancel_windup()
	_attack_cd = 0.0
	_alert_remaining = 0.0
	velocity = Vector3.ZERO
	collision_layer = 0
	collision_mask = 0
	if visual != null:
		visual.position = Vector3.ZERO
		visual.rotation.x = 0.0
		visual.rotation.z = 0.0
	_play_motion("death", true)
	# The arena may have hidden the record before notifying the NPC.
	visible = true
	if animation != null:
		animation.active = _death_clock_running()


func revive() -> void:
	_dead = false
	_state = "patrol"
	_clock = 0.0
	_death_elapsed = 0.0
	_respawn_left = 0.0
	_attack_cd = 0.5
	_alert_remaining = 0.0
	_patrol_wait = 0.35
	_previous_steering = Vector3.ZERO
	_avoid_remaining = 0.0
	_cancel_windup()
	velocity = Vector3.ZERO
	collision_layer = 4
	collision_mask = 1
	global_position = spawn_position
	_last_seen = spawn_position
	facing = Vector3.FORWARD
	if visual != null:
		visual.transform = Transform3D.IDENTITY
	record.erase("elements");record.erase("frozen_until");record.erase("reaction_ready")
	record["alive"] = true
	record["hp"] = float(record["max_hp"])
	record["respawn"] = 0.0
	record["flash"] = 0.0
	visible = true
	_respawns += 1
	_animation_key = ""
	_play_motion("idle", true)
	if animation != null:
		animation.active = _world_running() and bool(arena.player.rules.alive)
		animation.advance(0.0)
	_sync_record()
	reset_physics_interpolation()


func snapshot() -> Dictionary:
	return {"kind":kind, "state":_state, "alive":not _dead and bool(record.get("alive", true)),
		"clock":_clock, "windup":_windup, "attack_cd":_attack_cd, "alert_remaining":_alert_remaining,
		"position":global_position, "velocity":velocity, "facing":facing,
		"respawn_left":_respawn_left, "death_elapsed":_death_elapsed, "respawns":_respawns,
		"attacks_started":_attacks_started, "attacks_released":_attacks_released, "melee_hits":_melee_hits,
		"real_model":_real_model, "animation":_animation_key}


func _begin_attack(direction: Vector3) -> void:
	if _dead or _windup > 0.0 or direction.length_squared() < 0.001:
		return
	_state = "windup"
	_windup = SCOUT_WINDUP if kind == "scout" else GUNNER_WINDUP
	_windup_direction = _flat(direction).normalized()
	_attack_cd = SCOUT_COOLDOWN if kind == "scout" else GUNNER_COOLDOWN
	_attacks_started += 1
	velocity = Vector3.ZERO
	_face(_windup_direction)
	_warning.rotation.y = atan2(-_windup_direction.x, -_windup_direction.z)
	_warning.visible = true
	_charge.visible = kind == "gunner"
	_play_motion("attack", true)


func _update_windup(delta: float) -> void:
	velocity = Vector3.ZERO
	_windup = maxf(0.0, _windup - delta)
	var total := SCOUT_WINDUP if kind == "scout" else GUNNER_WINDUP
	var progress := 1.0 - _windup / total
	_warning_material.albedo_color = Color(WARNING_COLOR, 0.23 + progress * 0.55)
	_charge.scale = Vector3.ONE * (0.6 + progress * 1.1)
	if animation == null:
		visual.rotation.x = -0.16 * progress
	if _windup <= 0.000001:
		_cancel_windup()
		_release_attack()
		_state = "recover"


func _release_attack() -> void:
	if _dead or not bool(record["alive"]) or not _world_running() or not bool(arena.player.rules.alive):
		return
	var target: Vector3 = arena.player.global_position
	var difference := _flat(target - global_position)
	var distance := difference.length()
	if not _line_clear(global_position, target):
		return
	if kind == "scout":
		if distance > SCOUT_REACH + 0.12 or (distance > 0.001 and difference.normalized().dot(_windup_direction) < cos(deg_to_rad(52.0))):
			return
		_attacks_released += 1
		_melee_hits += 1
		var result: Dictionary = arena.player.receive_hit(22.0, global_position)
		arena._handle_player_hit(result)
	else:
		if distance > 7.2:
			return
		var origin := global_position + Vector3.UP * 1.06 + _windup_direction * 0.48
		if not _line_clear(global_position, origin):
			return
		_attacks_released += 1
		arena._spawn_projectile(origin, _windup_direction, 18.0, 5.0)


func _cancel_windup() -> void:
	_windup = 0.0
	if is_instance_valid(_warning):
		_warning.visible = false
	if is_instance_valid(_charge):
		_charge.visible = false
	if is_instance_valid(visual):
		visual.rotation.x = 0.0


func _patrol_direction(delta: float) -> Vector3:
	if _patrol_wait > 0.0:
		_patrol_wait = maxf(0.0, _patrol_wait - delta)
		return Vector3.ZERO
	var radius := 2.2 if kind == "scout" else 1.8
	var phase := _patrol_phase + _patrol_index * TAU / 4.0
	var destination := spawn_position + Vector3(cos(phase), 0, sin(phase)) * radius
	if arena.has_method("get_play_bounds"):
		var bounds: Rect2 = arena.get_play_bounds().grow(-0.6)
		destination.x = clampf(destination.x, bounds.position.x, bounds.end.x)
		destination.z = clampf(destination.z, bounds.position.y, bounds.end.y)
	var difference := _flat(destination - global_position)
	if difference.length() < 0.35:
		_patrol_index = (_patrol_index + 1) % 4
		_patrol_wait = 0.65
		return Vector3.ZERO
	return difference.normalized()


func _move(desired: Vector3, delta: float) -> void:
	var speed := SCOUT_SPEED if kind == "scout" else GUNNER_SPEED
	if _state == "patrol":
		speed *= 0.52
	var direction := _steer(desired)
	velocity = direction * speed
	move_and_slide()
	global_position.y = spawn_position.y
	if arena.has_method("get_play_bounds"):
		var bounds: Rect2 = arena.get_play_bounds().grow(-0.40)
		global_position.x = clampf(global_position.x, bounds.position.x, bounds.end.x)
		global_position.z = clampf(global_position.z, bounds.position.y, bounds.end.y)
	if get_real_velocity().length_squared() > 0.015:
		_face(direction, delta)
		_play_motion("run")
		if animation == null:
			visual.position.y = absf(sin(_clock * 11.0)) * 0.055
			visual.rotation.z = sin(_clock * 11.0) * 0.055
	else:
		_play_motion("idle")
		if animation == null:
			visual.position.y = sin(_clock * 2.2) * 0.018
			visual.rotation.z = 0.0


func _steer(desired: Vector3) -> Vector3:
	if desired.length_squared() < 0.001:
		return Vector3.ZERO
	desired = desired.normalized()
	var probe_distance := 0.8
	if not test_move(global_transform, desired * probe_distance):
		_previous_steering = desired
		return desired
	var best := Vector3.ZERO
	var best_score := -INF
	for degrees: float in [30.0,-30.0,60.0,-60.0,90.0,-90.0,125.0,-125.0,180.0]:
		var direction := desired.rotated(Vector3.UP, deg_to_rad(degrees))
		if test_move(global_transform, direction * probe_distance):
			continue
		var score := direction.dot(desired) + direction.dot(_previous_steering) * 0.35
		if signf(degrees) == _avoid_side:
			score += 0.16 if _avoid_remaining > 0.0 else 0.08
		if score > best_score:
			best_score = score
			best = direction
			_avoid_side = signf(degrees)
	_avoid_remaining = 0.7
	_previous_steering = best
	return best


func _face(direction: Vector3, delta: float = 0.0) -> void:
	if direction.length_squared() < 0.001:
		return
	facing = _flat(direction).normalized()
	var yaw := atan2(-facing.x, -facing.z)
	visual.rotation.y = lerp_angle(visual.rotation.y, yaw, minf(1.0, delta * 14.0)) if delta > 0.0 else yaw


func _host_ready() -> bool:
	return is_instance_valid(arena) and is_instance_valid(arena.player) and arena.player.rules != null


func _world_running() -> bool:
	return _death_clock_running() and bool(arena.bots_active)


func _death_clock_running() -> bool:
	# Pausing enemy AI does not leave defeated enemies standing indefinitely.
	# Death playback and respawn follow battle time; global modals still freeze it.
	return _host_ready() and arena.is_simulating()


func _line_clear(from: Vector3, to: Vector3) -> bool:
	return bool(arena._clear_path(Vector3(from.x, 0, from.z), Vector3(to.x, 0, to.z)))


func _flat(vector: Vector3) -> Vector3:
	return Vector3(vector.x, 0, vector.z)


func _sync_record() -> void:
	record["position"] = global_position
	var label: Variant = record.get("label")
	if is_instance_valid(label):
		var title := str(record.get("name", "斥候" if kind == "scout" else "投手"))
		label.text = "%s  %d" % [title, int(record.get("hp", 0.0))]


func _build_model() -> void:
	var path := MODEL_ROOT + kind + ".glb"
	if ResourceLoader.exists(path):
		var resource: Resource = load(path)
		if resource is PackedScene:
			var model: Node3D = resource.instantiate()
			visual.add_child(model)
			model.scale=Vector3.ONE*.86
			_real_model = true
			animation = _find_animation(model)
			if animation != null:
				animation.callback_mode_process = AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_PHYSICS
	if not _real_model:
		var mesh := CapsuleMesh.new()
		mesh.radius = 0.36
		mesh.height = 1.55 if kind == "scout" else 1.72
		var body := MeshInstance3D.new()
		body.mesh = mesh
		body.position.y = mesh.height * 0.5
		var material := StandardMaterial3D.new()
		material.albedo_color = Color("ef8a59") if kind == "scout" else Color("ae8acc")
		material.roughness = 0.85
		body.material_override = material
		visual.add_child(body)


func _find_animation(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for child in node.get_children():
		var found := _find_animation(child)
		if found != null:
			return found
	return null


func _play_motion(motion: String, force: bool = false) -> void:
	if animation == null:
		return
	var key := ""
	for candidate in animation.get_animation_list():
		var short_name := str(candidate).replace("|", "/").get_file().to_lower()
		if short_name == motion:
			key = candidate
			break
	if key.is_empty() or (key == _animation_key and not force):
		return
	_animation_key = key
	animation.get_animation(key).loop_mode = Animation.LOOP_LINEAR if motion in ["idle", "run"] else Animation.LOOP_NONE
	animation.play(key, 0.08)


func _build_warning() -> void:
	_warning = Node3D.new()
	_warning.name = "AttackWarning"
	add_child(_warning)
	_warning.position.y = 0.045
	_warning_material = StandardMaterial3D.new()
	_warning_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_warning_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_warning_material.cull_mode = BaseMaterial3D.CULL_DISABLED
	_warning_material.albedo_color = Color(WARNING_COLOR, 0.25)
	var vertices := PackedVector3Array()
	var indices := PackedInt32Array()
	if kind == "scout":
		vertices.append(Vector3.ZERO)
		for index in range(21):
			var angle := deg_to_rad(-52.0 + index * 104.0 / 20.0)
			vertices.append(Vector3(sin(angle), 0, -cos(angle)) * (SCOUT_REACH + 0.12))
			if index > 0:
				indices.append_array(PackedInt32Array([0,index,index+1]))
	else:
		vertices.append_array(PackedVector3Array([Vector3(-0.095,0,-0.45),Vector3(0.095,0,-0.45),Vector3(-0.095,0,-6.65),Vector3(0.095,0,-6.65),Vector3(-0.32,0,-6.65),Vector3(0.32,0,-6.65),Vector3(0,0,-7.0)]))
		indices.append_array(PackedInt32Array([0,1,2,1,3,2,4,5,6]))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	var indicator := MeshInstance3D.new()
	indicator.mesh = mesh
	indicator.material_override = _warning_material
	indicator.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_warning.add_child(indicator)
	_charge = MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = 0.13
	sphere.height = 0.26
	_charge.mesh = sphere
	_charge.material_override = _warning_material
	_charge.position = Vector3(0,1.05,-0.48)
	_warning.add_child(_charge)
	_warning.visible = false
	_charge.visible = false
