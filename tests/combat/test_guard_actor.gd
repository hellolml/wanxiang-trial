extends SceneTree

class ArenaStub:
	extends Node3D
	var melee_calls: int = 0
	var dash_calls: int = 0
	var totem_calls: int = 0
	var release_calls: int = 0
	func is_simulating() -> bool:
		return true
	func perform_melee() -> void:
		melee_calls += 1
	func dash_started() -> void:
		dash_calls += 1
	func place_totem() -> bool:
		totem_calls += 1
		return true
	func release_lightning() -> void:
		release_calls += 1


class TestGuard:
	extends "res://actors/shield_guard.gd"
	# Keep the real behavior methods; scene/model import has separate visual checks.
	func _ready() -> void:
		visual = Node3D.new()
		add_child(visual)
		block_indicator = Node3D.new()
		add_child(block_indicator)
		set_physics_process(false)


var checks: int = 0
var failures: Array[String] = []


func _initialize() -> void:
	call_deferred("_run")


func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)


func _run() -> void:
	for action: String in ["left", "right", "forward", "back"]:
		if not InputMap.has_action(action):
			InputMap.add_action(action)
	var arena := ArenaStub.new()
	root.add_child(arena)
	var actor := TestGuard.new()
	actor.arena = arena
	arena.add_child(actor)
	actor.rules.config["player"]["attack_cooldown"] = 1.2
	actor.rules.config["player"]["attack_duration"] = 0.8
	actor.rules.config["player"]["dash_cooldown"] = 2.0
	actor.rules.config["player"]["dash_duration"] = 0.5
	actor.rules.config["totem"]["cooldown"] = 4.0
	actor.try_attack()
	_check(is_equal_approx(actor.attack_cd, 1.2) and is_equal_approx(actor.attack_time, 0.8), "attack reads timing from config")
	actor.try_dash()
	_check(is_equal_approx(actor.dash_cd, 2.0) and is_equal_approx(actor.dash_time, 0.5), "dash reads timing from config")
	actor.try_totem()
	_check(is_equal_approx(actor.totem_cd, 4.0), "totem reads timing from config")
	actor.blocking = true
	actor.stop_block()
	actor.stop_block()
	_check(arena.release_calls == 1, "one block release cannot discharge twice")
	_check(not actor.block_indicator.visible, "release hides block indicator immediately")

	actor.respawn()
	actor.position = Vector3.ZERO
	actor.rules.equip_artifact("artifact_charge_pin")
	actor.blocking = true
	actor.block_indicator.visible = true
	var broken: Dictionary = actor.receive_hit(110.0, Vector3(0, 0, -10))
	_check(broken["guard_broken"] and not actor.blocking, "break ends current block")
	_check(not actor.block_indicator.visible, "break immediately hides defensive indicator")
	_check(is_equal_approx(actor.guard_broken_time, 1.1), "guard break uses configured lockout")
	_check(arena.release_calls == 1, "forced guard break does not pretend to be a voluntary discharge")
	_check(is_equal_approx(actor.rules.charge, 60.0), "break preserves electricity for a later valid release")

	actor.dash_time = 0.2
	actor.attack_time = 0.3
	actor.attack_held = true
	actor.velocity = Vector3.ONE
	actor.receive_hit(2000.0, Vector3(0, 0, -10))
	_check(not actor.rules.alive and not actor.blocking and not actor.attack_held, "death disables active inputs")
	_check(actor.dash_time == 0.0 and actor.attack_time == 0.0 and actor.velocity == Vector3.ZERO, "death cancels motion and attack state")
	actor.attack_cd = 0.0
	actor.dash_cd = 0.0
	actor.totem_cd = 0.0
	var before: Array = [arena.melee_calls, arena.dash_calls, arena.totem_calls]
	actor.try_attack()
	actor.try_dash()
	actor.try_totem()
	_check([arena.melee_calls, arena.dash_calls, arena.totem_calls] == before, "dead actor cannot invoke combat actions even with zero cooldowns")
	actor.attack_time = 0.8
	actor.hurt_time = 0.1
	actor.block_time = 0.2
	actor.dash_hit_ids.append("old_target")
	actor.respawn()
	_check(actor.attack_time == 0.0 and actor.hurt_time == 0.0 and actor.block_time == 0.0 and actor.dash_hit_ids.is_empty(), "respawn clears stale animation and hit state")
	_check(actor.rules.alive and actor.rules.has_artifact("artifact_charge_pin"), "respawn retains equipment")

	# A narrower configured blocking arc must change actual damage classification.
	actor.position = Vector3.ZERO
	actor.rules.config["player"]["block_angle_degrees"] = 60.0
	actor.blocking = true
	var outside: Dictionary = actor.receive_hit(10.0, Vector3(1, 0, -1))
	_check(outside["blocked"] == 0.0 and outside["hp_damage"] == 10.0, "blocking geometry reads configured angle")
	arena.free()
	if failures.is_empty():
		print("GUARD ACTOR TESTS PASS: %d assertions" % checks)
		quit(0)
	else:
		for failure: String in failures:
			printerr("FAIL: " + failure)
		printerr("GUARD ACTOR TESTS FAIL: %d failures / %d assertions" % [failures.size(), checks])
		quit(1)
