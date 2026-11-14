extends SceneTree

const ACTIONS := ["left", "right", "forward", "back", "block", "mouse_aim"]
const STEP := 1.0 / 60.0

class ArenaStub:
	extends Node3D
	var simulating := true
	var cursor := Vector3(0, 0, -1000)
	var guard: Node3D
	var melee_calls := 0
	var dash_calls := 0
	var melee_aim := Vector3.ZERO
	var melee_visual_forward := Vector3.ZERO
	func is_simulating() -> bool:
		return simulating
	func mouse_ground_point() -> Vector3:
		return cursor
	func get_play_bounds() -> Rect2:
		return Rect2(-30, -25, 60, 50)
	func get_spawn_position() -> Vector3:
		return Vector3.ZERO
	func perform_melee() -> void:
		melee_calls += 1
		melee_aim = guard.aim
		melee_visual_forward = Vector3.FORWARD.rotated(Vector3.UP, guard.visual.rotation.y)
	func dash_started() -> void:
		dash_calls += 1
	func check_dash_hits(_guard: Node3D) -> void:
		pass
	func release_lightning() -> void:
		pass

class TestGuard:
	extends "res://actors/shield_guard.gd"
	# Exercise the production movement/actions without importing art or a full arena.
	func _ready() -> void:
		motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
		visual = Node3D.new()
		add_child(visual)
		block_indicator = Node3D.new()
		add_child(block_indicator)
		animation = AnimationPlayer.new()
		animation.callback_mode_process = AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_PHYSICS
		add_child(animation)
		var library := AnimationLibrary.new()
		for clip_name: String in ["idle", "run", "attack", "dash", "hurt", "death", "block_enter", "block_loop", "block_hit", "block_exit"]:
			var clip := Animation.new()
			clip.length = 0.3
			library.add_animation(clip_name, clip)
		animation.add_animation_library("", library)
		set_physics_process(false)

var checks := 0
var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)

func _same_direction(actual: Vector3, expected: Vector3) -> bool:
	return actual.length_squared() > 0.9 and actual.normalized().dot(expected.normalized()) > 0.99999

func _faces(actor: TestGuard, direction: Vector3) -> bool:
	var visual_forward := Vector3.FORWARD.rotated(Vector3.UP, actor.visual.rotation.y)
	return _same_direction(actor.aim, direction) and _same_direction(visual_forward, direction)

func _release_inputs() -> void:
	for action: String in ACTIONS:
		Input.action_release(action)

func _reset(actor: TestGuard, arena: ArenaStub) -> void:
	_release_inputs()
	arena.simulating = true
	arena.cursor = Vector3(0, 0, -1000)
	actor.respawn()
	actor.aim = Vector3.FORWARD
	actor.visual.rotation.y = 0.0

func _run() -> void:
	for action: String in ACTIONS:
		if not InputMap.has_action(action):
			InputMap.add_action(action)
	var arena := ArenaStub.new()
	root.add_child(arena)
	var actor := TestGuard.new()
	actor.arena = arena
	arena.guard = actor
	arena.add_child(actor)
	await physics_frame

	# The mouse remains in the north while each WASD input must face its own direction.
	for entry: Array in [["left", Vector3.LEFT], ["right", Vector3.RIGHT], ["forward", Vector3.FORWARD], ["back", Vector3.BACK]]:
		_reset(actor, arena)
		Input.action_press(entry[0])
		actor._physics_process(STEP)
		_check(_faces(actor, entry[1]), "%s turns both combat aim and the visible body toward movement" % entry[0])
		_check(_same_direction(actor.velocity, entry[1]), "%s actually moves in its facing direction" % entry[0])
		Input.action_release(entry[0])
		actor._physics_process(STEP)
		_check(_faces(actor, entry[1]) and actor.velocity.is_zero_approx(), "%s keeps its last facing after stopping despite a stationary mouse" % entry[0])

	_reset(actor, arena)
	Input.action_press("right")
	Input.action_press("back")
	actor._physics_process(STEP)
	var diagonal := Vector3(1, 0, 1).normalized()
	_check(_faces(actor, diagonal), "diagonal movement turns the visible body and aim diagonally")
	_check(is_equal_approx(actor.velocity.length(), actor._player_value("move_speed")), "diagonal movement keeps the configured speed")
	_release_inputs()
	arena.cursor = Vector3(-1000, 0, 0)
	actor._physics_process(STEP)
	_check(_faces(actor, diagonal), "moving the cursor without right mouse does not turn a stopped actor")

	_reset(actor, arena)
	Input.action_press("right")
	Input.action_press("mouse_aim")
	actor._physics_process(STEP)
	_check(_faces(actor, Vector3.FORWARD), "held right mouse overrides movement facing toward the cursor")
	_check(_same_direction(actor.velocity, Vector3.RIGHT), "right-mouse aiming still permits sideways movement")
	Input.action_release("mouse_aim")
	actor._physics_process(STEP)
	_check(_faces(actor, Vector3.RIGHT), "releasing right mouse restores movement facing on the next physics tick")
	Input.action_release("right")
	Input.action_press("mouse_aim")
	arena.cursor = actor.global_position
	actor._physics_process(STEP)
	_check(_faces(actor, Vector3.RIGHT), "a cursor exactly on the actor cannot replace facing with a zero vector")

	_reset(actor, arena)
	Input.action_press("right")
	actor._physics_process(STEP)
	Input.action_release("right")
	Input.action_press("block")
	actor._physics_process(STEP)
	_check(actor.blocking and _faces(actor, Vector3.RIGHT), "stationary Q guard retains the last movement direction")
	Input.action_press("back")
	actor._physics_process(STEP)
	_check(actor.blocking and _faces(actor, Vector3.BACK), "Q guard turns with movement without implicit mouse aiming")
	Input.action_press("mouse_aim")
	actor._physics_process(STEP)
	_check(actor.blocking and _faces(actor, Vector3.FORWARD), "right mouse independently aims a moving Q guard")
	_check(_same_direction(actor.velocity, Vector3.BACK), "aimed guarding preserves the requested movement direction")

	_reset(actor, arena)
	Input.action_press("right")
	actor._physics_process(STEP)
	Input.action_release("right")
	var melee_before := arena.melee_calls
	actor.try_attack()
	_check(arena.melee_calls == melee_before + 1, "a direct attack starts immediately after movement")
	_check(_same_direction(arena.melee_aim, Vector3.FORWARD), "direct attack sets cursor aim before resolving melee")
	_check(_same_direction(arena.melee_visual_forward, Vector3.FORWARD), "direct attack turns the visible body before resolving melee")
	_reset(actor, arena)
	Input.action_press("right")
	actor.attack_held = true
	melee_before = arena.melee_calls
	actor._physics_process(STEP)
	_check(arena.melee_calls == melee_before + 1 and _same_direction(arena.melee_aim, Vector3.FORWARD), "held left attack uses the cursor while movement input is active")
	_check(_faces(actor, Vector3.FORWARD) and _same_direction(actor.velocity, Vector3.RIGHT), "held attack visibly aims at its target while moving sideways")
	_check(actor.has_method("aim_at_cursor"), "actor exposes cursor aiming for arena skill integration")

	_reset(actor, arena)
	Input.action_press("right")
	Input.action_press("mouse_aim")
	actor.try_dash()
	_check(_same_direction(actor.dash_direction, Vector3.RIGHT), "dash selects active movement even before its first movement tick")
	actor._physics_process(STEP)
	_check(_faces(actor, Vector3.RIGHT) and _same_direction(actor.velocity, Vector3.RIGHT), "moving dash faces and travels along its dash direction despite right mouse")
	Input.action_release("right")
	Input.action_press("left")
	arena.cursor = Vector3(0, 0, 1000)
	actor._physics_process(STEP)
	_check(_faces(actor, Vector3.RIGHT) and _same_direction(actor.velocity, Vector3.RIGHT), "new movement and mouse input cannot rewrite an ongoing dash")
	_reset(actor, arena)
	Input.action_press("right")
	actor._physics_process(STEP)
	Input.action_release("right")
	actor.try_dash()
	actor._physics_process(STEP)
	_check(_same_direction(actor.dash_direction, Vector3.RIGHT) and _faces(actor, Vector3.RIGHT), "dash without movement follows the retained facing instead of the stationary cursor")
	_reset(actor, arena)
	Input.action_press("left")
	Input.action_press("forward")
	actor.try_dash()
	actor._physics_process(STEP)
	_check(_same_direction(actor.dash_direction, Vector3(-1, 0, -1)) and is_equal_approx(actor.velocity.length(), actor._player_value("dash_speed")), "diagonal dash uses normalized movement and configured dash speed")

	_reset(actor, arena)
	Input.action_press("right")
	actor._physics_process(STEP)
	_release_inputs()
	arena.simulating = false
	Input.action_press("back")
	Input.action_press("mouse_aim")
	actor.attack_held = true
	var frozen_position := actor.position
	melee_before = arena.melee_calls
	var dash_before := arena.dash_calls
	actor.try_attack()
	actor.try_dash()
	actor._physics_process(STEP)
	_check(_faces(actor, Vector3.RIGHT) and actor.position.is_equal_approx(frozen_position), "paused input cannot turn or move the actor")
	_check(arena.melee_calls == melee_before and arena.dash_calls == dash_before, "paused attacks and dashes cannot start or change aim")
	_check(not actor.animation.active, "pause still freezes the skeletal animation clock")
	arena.simulating = true
	_release_inputs()
	actor.attack_held = false
	Input.action_press("back")
	actor._physics_process(STEP)
	_check(_faces(actor, Vector3.BACK) and actor.animation.active, "resuming restores movement facing and the animation clock")
	actor.receive_hit(2000.0, actor.global_position + Vector3.FORWARD * 4.0)
	Input.action_press("mouse_aim")
	actor.attack_held = true
	frozen_position = actor.position
	melee_before = arena.melee_calls
	dash_before = arena.dash_calls
	actor.try_attack()
	actor.try_dash()
	actor._physics_process(STEP)
	_check(not actor.rules.alive and _faces(actor, Vector3.BACK) and actor.position.is_equal_approx(frozen_position), "dead actor cannot acquire a new mouse heading or move")
	_check(arena.melee_calls == melee_before and arena.dash_calls == dash_before, "dead actor cannot re-aim through an attack or dash")

	_reset(actor, arena)
	Input.action_press("right")
	Input.action_press("block")
	actor._physics_process(STEP)
	actor.block_time = 1.0
	actor.receive_hit(5.0, actor.global_position + actor.aim * 4.0)
	_check(actor.current_motion == "block_hit", "directional guarding receives a frontal hit as a block recoil")
	actor._physics_process(STEP)
	_check(actor.current_motion == "block_hit" and _faces(actor, Vector3.RIGHT), "movement facing does not erase block recoil on the next tick")
	actor.animation.advance(0.31)
	actor._physics_process(STEP)
	_check(actor.current_motion == "block_loop", "guard hold resumes after recoil finishes")
	Input.action_release("block")
	actor._physics_process(STEP)
	actor._physics_process(STEP)
	_check(actor.current_motion == "block_exit" and _faces(actor, Vector3.RIGHT), "movement facing preserves the shield exit transition")
	actor.animation.advance(0.31)
	actor._physics_process(STEP)
	_check(actor.current_motion == "run", "locomotion resumes once the shield exit transition completes")

	_release_inputs()
	arena.free()
	if failures.is_empty():
		print("DIRECTIONAL FACING TESTS PASS: %d assertions" % checks)
		quit(0)
	else:
		for failure: String in failures:
			printerr("FAIL: " + failure)
		printerr("DIRECTIONAL FACING TESTS FAIL: %d failures / %d assertions" % [failures.size(), checks])
		quit(1)
