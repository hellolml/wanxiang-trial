extends CharacterBody3D

const RulesScript = preload("res://combat/combat_rules.gd")
const MODEL_PATH := "res://assets/models/hair-v017/char_pan.glb"
var hero_id := "pan"
var rules = RulesScript.new()
var arena: Node3D
var visual: Node3D
var animation: AnimationPlayer
var aim := Vector3.FORWARD
var blocking := false
var block_time := 0.0
var attack_cd := 0.0
var dash_cd := 0.0
var totem_cd := 0.0
var attack_time := 0.0
var dash_time := 0.0
var dash_direction := Vector3.ZERO
var hurt_time := 0.0
var attack_held := false
var guard_broken_time := 0.0
var block_indicator: Node3D
var current_animation := ""
var current_motion := ""
var dash_hit_ids: Array = []

func _ready() -> void:
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	collision_layer = 2
	collision_mask = 1
	var shape := CapsuleShape3D.new()
	shape.radius = 0.4
	shape.height = 1.75
	var collider := CollisionShape3D.new()
	collider.shape = shape
	collider.position.y = 0.88
	add_child(collider)
	visual = Node3D.new()
	add_child(visual)
	set_hero("pan")
	position = _spawn_position()
	reset_physics_interpolation()

func set_hero(id: String) -> void:
	hero_id=id
	animation=null
	for child in visual.get_children():
		visual.remove_child(child)
		child.queue_free()
	var path: String = MODEL_PATH if id == "pan" else "res://assets/models/hair-v017/char_%s.glb" % id
	var model: Node3D=load(path).instantiate()
	visual.add_child(model)
	animation=_find_animation(model)
	if animation!=null:
		animation.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_PHYSICS
	current_animation=""
	current_motion=""
	play_motion("idle",true)

func _find_animation(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for child in node.get_children():
		var found := _find_animation(child)
		if found != null:
			return found
	return null

func play_motion(motion: String, force := false) -> void:
	if animation == null:
		return
	var requested:=motion
	if hero_id!="pan":
		requested={"block_enter":"idle","block_loop":"idle","block_exit":"idle","block_hit":"hurt","dash":"run"}.get(motion,motion)
	var key := ""
	for candidate in animation.get_animation_list():
		var name_lower := String(candidate).replace("|", "/").get_file().to_lower()
		if name_lower == requested or (motion == "block_loop" and name_lower == "block"):
			key = candidate
			break
	if key.is_empty():
		return
	# Hold the final death pose instead of restarting the clip when it finishes.
	if motion == "death" and current_animation == key and not force:
		return
	# Locomotion must not erase a one-shot transition on the next physics tick.
	# Deliberate attacks, dashes, new blocks and damage can still interrupt it.
	if not force and animation.is_playing():
		if motion == "block_loop" and current_motion == "block_hit":
			return
		if motion in ["idle", "run"] and current_motion == "block_exit":
			return
	if force or current_animation != key or not animation.is_playing():
		if motion in ["idle", "run", "block_loop"]:
			animation.get_animation(key).loop_mode = Animation.LOOP_LINEAR
		animation.play(key, 0.10)
		current_animation = key
		current_motion = motion

func _physics_process(delta: float) -> void:
	var simulating: bool = arena != null and arena.is_simulating()
	if animation != null:
		animation.active = simulating
	if not simulating:
		return
	if not rules.alive:
		velocity = Vector3.ZERO
		play_motion("death")
		return
	attack_cd = maxf(0.0, attack_cd - delta)
	dash_cd = maxf(0.0, dash_cd - delta)
	totem_cd = maxf(0.0, totem_cd - delta)
	attack_time = maxf(0.0, attack_time - delta)
	hurt_time = maxf(0.0, hurt_time - delta)
	guard_broken_time = maxf(0.0, guard_broken_time - delta)
	var direction := movement_direction()
	if dash_time > 0.0:
		aim = dash_direction
	elif Input.is_action_pressed("mouse_aim") or attack_held or (arena.get("mobile_controls")!=null and arena.mobile_controls.aiming()):
		aim_at_cursor()
	elif direction.length_squared() > 0.01:
		aim = direction.normalized()
	var wants_block: bool = Input.is_action_pressed("block") and dash_time <= 0.0 and attack_time <= 0.0 and guard_broken_time <= 0.0 and rules.guard > 0.0
	if wants_block and not blocking:
		blocking = true
		block_time = 0.0
		play_motion("block_enter", true)
	elif not wants_block and blocking:
		stop_block()
	if blocking:
		block_time += delta
	rules.advance(delta, blocking)
	visual.rotation.y = atan2(-aim.x, -aim.z)
	if block_indicator != null:
		block_indicator.visible = blocking
		block_indicator.rotation.y = visual.rotation.y
	if dash_time > 0.0:
		dash_time = maxf(0.0, dash_time - delta)
		velocity = dash_direction * _player_value("dash_speed")
		move_and_slide()
		arena.check_dash_hits(self)
		play_motion("dash")
	else:
		velocity = direction * _player_value("block_move_speed" if blocking else "move_speed")
		if attack_time > 0.0:
			velocity *= _player_value("attack_move_multiplier")
		move_and_slide()
		if hurt_time > 0.0:
			play_motion("hurt")
		elif attack_time > 0.0:
			play_motion("attack")
		elif blocking:
			if block_time > _player_value("block_enter_duration"):
				play_motion("block_loop")
		elif direction.length_squared() > 0.01:
			play_motion("run")
		else:
			play_motion("idle")
	position.y = 0.0
	var bounds := _play_bounds()
	position.x = clampf(position.x, bounds.position.x, bounds.end.x)
	position.z = clampf(position.z, bounds.position.y, bounds.end.y)
	if attack_held:
		try_attack()

func movement_direction() -> Vector3:
	if arena!=null and arena.get("mobile_controls")!=null:
		return arena.screen_movement(arena.mobile_controls.move_vector)
	var input := Input.get_vector("left", "right", "forward", "back")
	if arena!=null and arena.get("screen_relative_movement")==true:
		return arena.screen_movement(input)
	return Vector3(input.x, 0.0, input.y)

func aim_at_cursor() -> void:
	if arena == null or not arena.has_method("mouse_ground_point"):
		return
	var direction: Vector3 = arena.mouse_ground_point() - global_position
	direction.y = 0.0
	if direction.length_squared() > 0.05:
		aim = direction.normalized()
		if visual != null:
			visual.rotation.y = atan2(-aim.x, -aim.z)

func stop_block() -> void:
	if not blocking:
		return
	blocking = false
	if block_indicator != null:
		block_indicator.visible = false
	play_motion("block_exit", true)
	if arena != null and rules.alive:
		arena.release_lightning()

func try_attack() -> void:
	if not rules.alive or arena == null or attack_cd > 0.0 or blocking or dash_time > 0.0 or not arena.is_simulating():
		return
	aim_at_cursor()
	attack_cd = _player_value("attack_cooldown")
	attack_time = _player_value("attack_duration")
	play_motion("attack", true)
	arena.perform_melee()

func try_dash() -> void:
	if not rules.alive or arena == null or dash_cd > 0.0 or not arena.is_simulating():
		return
	if blocking:
		stop_block()
	dash_cd = _player_value("dash_cooldown")
	dash_time = _player_value("dash_duration")
	var movement := movement_direction()
	dash_direction = movement.normalized() if movement.length_squared() > 0.01 else aim
	aim = dash_direction
	visual.rotation.y = atan2(-aim.x, -aim.z)
	dash_hit_ids.clear()
	play_motion("dash", true)
	arena.dash_started()

func try_totem() -> void:
	if rules.alive and arena != null and totem_cd <= 0.0 and arena.is_simulating():
		if arena.place_totem():
			totem_cd = float((rules.config["totem"] as Dictionary)["cooldown"])

func receive_hit(amount: float, source_position: Vector3) -> Dictionary:
	var source_direction := source_position - global_position
	source_direction.y = 0.0
	var frontal := source_direction.normalized().dot(aim) >= cos(deg_to_rad(_player_value("block_angle_degrees") * 0.5))
	var result: Dictionary = rules.apply_incoming_damage(amount, blocking, frontal, blocking and block_time <= _player_value("perfect_block_window"))
	if float(result.get("blocked", 0.0)) > 0.0:
		play_motion("block_hit", true)
	elif float(result.get("hp_damage", 0.0)) > 0.0:
		hurt_time = _player_value("hurt_duration")
		play_motion("hurt", true)
	if bool(result.get("guard_broken", false)):
		guard_broken_time = _player_value("guard_break_duration")
		blocking = false
		if block_indicator != null:
			block_indicator.visible = false
	if bool(result.get("killed", false)):
		_clear_motion_state()
		play_motion("death", true)
	return result

func respawn() -> void:
	rules.reset(true)
	position = _spawn_position()
	_clear_motion_state()
	attack_cd = 0.0
	dash_cd = 0.0
	totem_cd = 0.0
	guard_broken_time = 0.0
	current_animation = ""
	current_motion = ""
	if animation != null:
		animation.stop()
	play_motion("idle", true)
	if animation != null:
		animation.advance(0.0)
	# Teleports must not interpolate from the old death location or pose.
	reset_physics_interpolation()

func _play_bounds() -> Rect2:
	if arena != null and arena.has_method("get_play_bounds"):
		return arena.get_play_bounds()
	return Rect2(-11, -11, 22, 22)

func _spawn_position() -> Vector3:
	if arena != null and arena.has_method("get_spawn_position"):
		return arena.get_spawn_position()
	return Vector3(0, 0, 6)

func _player_value(key: String) -> float:
	return float((rules.config["player"] as Dictionary)[key])

func _clear_motion_state() -> void:
	blocking = false
	block_time = 0.0
	attack_held = false
	attack_time = 0.0
	hurt_time = 0.0
	dash_time = 0.0
	dash_direction = Vector3.ZERO
	dash_hit_ids.clear()
	velocity = Vector3.ZERO
	if block_indicator != null:
		block_indicator.visible = false
