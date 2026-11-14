extends SceneTree

class ArenaStub:
	extends Node3D
	var simulating := true
	func is_simulating() -> bool:
		return simulating
	func mouse_ground_point() -> Vector3:
		return Vector3(0, 0, -50)
	func release_lightning() -> void:
		pass
	func check_dash_hits(_guard: Node3D) -> void:
		pass

class WideArenaStub:
	extends ArenaStub
	var bounds := Rect2(-25, -18, 50, 36)
	func get_play_bounds() -> Rect2:
		return bounds
	func get_spawn_position() -> Vector3:
		return Vector3(-15, 0, 11)

class TestGuard:
	extends "res://actors/shield_guard.gd"
	var library_name := ""
	func _ready() -> void:
		visual = Node3D.new()
		add_child(visual)
		animation = AnimationPlayer.new()
		add_child(animation)
		var library := AnimationLibrary.new()
		for clip_name: String in ["idle", "run", "block", "block_enter", "block_hit", "block_exit", "attack"]:
			var clip := Animation.new()
			clip.length = 0.3
			library.add_animation(clip_name, clip)
		animation.add_animation_library(library_name, library)
		set_physics_process(false)

var checks := 0
var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)

func _run() -> void:
	for action: String in ["left", "right", "forward", "back", "block", "mouse_aim"]:
		if not InputMap.has_action(action):
			InputMap.add_action(action)
	var arena := WideArenaStub.new()
	root.add_child(arena)
	var actor := TestGuard.new()
	actor.arena = arena
	arena.add_child(actor)
	await physics_frame

	actor.respawn()
	_check(actor.position == Vector3(-15, 0, 11), "respawn uses the arena spawn instead of the old training room")
	actor.position = Vector3(20, 0, 24)
	actor._physics_process(0.0)
	_check(actor.position.is_equal_approx(Vector3(20, 0, 18)), "wider arena permits movement beyond eleven and clamps to its own boundary")
	arena.bounds = Rect2(-30, -30, 60, 60)
	actor.position = Vector3(28, 0, -28)
	actor._physics_process(0.0)
	_check(actor.position.is_equal_approx(Vector3(28, 0, -28)), "actor reads updated arena bounds")

	var namespaced_actor := TestGuard.new()
	namespaced_actor.library_name = "Rig"
	namespaced_actor.arena = arena
	arena.add_child(namespaced_actor)
	namespaced_actor.play_motion("block_loop", true)
	_check(namespaced_actor.current_animation == "Rig/block", "namespaced glTF block alias resolves to a looping guard pose")
	_check(namespaced_actor.animation.get_animation("Rig/block").loop_mode == Animation.LOOP_LINEAR, "guard hold does not restart a one-shot clip")
	actor.position = Vector3.ZERO
	actor.aim = Vector3.FORWARD
	actor.blocking = true
	actor.block_time = 1.0
	Input.action_press("block")
	actor.receive_hit(5.0, Vector3(0, 0, -4))
	_check(actor.current_animation == "block_hit", "blocked projectile begins the recoil animation")
	actor._physics_process(1.0 / 60.0)
	_check(actor.current_animation == "block_hit", "guard update must not discard recoil on the very next physics tick")
	actor.animation.advance(0.31)
	actor._physics_process(1.0 / 60.0)
	_check(actor.current_animation == "block", "guard pose resumes after recoil completes")
	Input.action_release("block")
	actor._physics_process(1.0 / 60.0)
	_check(actor.current_animation == "block_exit", "releasing guard keeps its exit transition instead of jumping straight to idle")
	actor.play_motion("attack", true)
	_check(actor.current_animation == "attack", "a deliberate combat action can interrupt the exit transition")

	arena.simulating = false
	actor._physics_process(1.0 / 60.0)
	_check(not actor.animation.active, "modal pause freezes skeletal motion with the actor")
	arena.simulating = true
	actor._physics_process(1.0 / 60.0)
	_check(actor.animation.active, "skeletal motion resumes with simulation")

	var fallback_arena := ArenaStub.new()
	root.add_child(fallback_arena)
	var fallback_actor := TestGuard.new()
	fallback_actor.arena = fallback_arena
	fallback_arena.add_child(fallback_actor)
	fallback_actor.respawn()
	_check(fallback_actor.position == Vector3(0, 0, 6), "legacy arena stubs retain the original spawn")
	fallback_actor.position = Vector3(-15, 0, 20)
	fallback_actor._physics_process(0.0)
	_check(fallback_actor.position.is_equal_approx(Vector3(-11, 0, 11)), "legacy arena stubs retain the original bounds")
	arena.free()
	fallback_arena.free()
	if failures.is_empty():
		print("VISUAL MOTION TESTS PASS: %d assertions" % checks)
		quit(0)
	else:
		for failure: String in failures:
			printerr("FAIL: " + failure)
		printerr("VISUAL MOTION TESTS FAIL: %d failures / %d assertions" % [failures.size(), checks])
		quit(1)
