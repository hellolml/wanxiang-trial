extends SceneTree

const Loot := preload("res://world/loot_pickups.gd")
const PIN := "artifact_charge_pin"
const ECHO := "artifact_echo_coil"

class FakeRules:
	extends RefCounted
	var alive := true
	var levels: Dictionary = {}
	func artifact_level(id: String) -> int:
		return int(levels.get(id, 0))

class FakePlayer:
	extends Node3D
	var rules := FakeRules.new()

class ArenaStub:
	extends Node3D
	var player := FakePlayer.new()
	var loot: Node3D
	var simulating := true
	var choosing := false
	var allow_los := true
	var calls := 0
	var xp := 0
	var orbs: Array[Dictionary] = []
	var results: Array[Dictionary] = []
	var mode := ""
	var rng := RandomNumberGenerator.new()
	var world_font := SystemFont.new()
	var observed_claim_removed := false
	func _ready() -> void:
		add_child(player)
		player.position = Vector3(28, 0, 23)
		rng.seed = 999
	func is_simulating() -> bool:
		return simulating
	func get_play_bounds() -> Rect2:
		return Rect2(-30, -25, 60, 50)
	func get_spawn_position() -> Vector3:
		return Vector3(8, 0, 8)
	func _clear_path(from: Vector3, to: Vector3) -> bool:
		if not allow_los:
			return false
		var query := PhysicsRayQueryParameters3D.create(from + Vector3.UP * 0.8, to + Vector3.UP * 0.8, 1)
		return get_world_3d().direct_space_state.intersect_ray(query).is_empty()
	func _spawn_orb(point: Vector3, value: int) -> void:
		orbs.append({"position":point, "value":value})
	func acquire_drop(id: String) -> Dictionary:
		calls += 1
		observed_claim_removed = loot.drops.is_empty() or not loot.drops.any(func(drop: Dictionary) -> bool: return bool(drop["claimed"]))
		var current_mode := mode
		mode = ""
		if current_mode == "reenter":
			loot._physics_process(1.0)
		elif current_mode == "clear":
			loot.clear()
		elif current_mode == "spawn_at_cap":
			loot.spawn_item(Vector3(24, 0, 22), ECHO)
		if current_mode == "fail":
			return {"success":false}
		var rank := player.rules.artifact_level(id)
		var outcome := "maxed" if rank >= 3 else ("new" if rank == 0 else "upgrade")
		var reward := 30 if rank >= 3 else 0
		player.rules.levels[id] = mini(3, rank + 1)
		xp += reward
		var result := {"success":true, "rank":mini(3, rank + 1), "outcome":outcome, "xp":reward}
		results.append(result)
		return result

var checks := 0
var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)

func _fixture() -> ArenaStub:
	var arena := ArenaStub.new()
	root.add_child(arena)
	var loot := Loot.new()
	loot.arena = arena
	arena.add_child(loot)
	loot.set_physics_process(false)
	arena.loot = loot
	return arena

func _has_mesh(node: Node) -> bool:
	if node is MeshInstance3D and node.mesh != null:
		return true
	for child in node.get_children():
		if _has_mesh(child):
			return true
	return false

func _run() -> void:
	var arena := _fixture()
	var loot: Node3D = arena.loot
	await physics_frame
	_check(not loot.spawn_item(Vector3.ZERO, "unknown_item"), "invalid IDs cannot create fake rewards")
	for i in Loot.ITEM_IDS.size():
		var id: String = Loot.ITEM_IDS[i]
		_check(loot.spawn_item(Vector3(-18 + (i % 6) * 5, 0, -15 + (i / 6) * 5), id), "spawn real model: " + id)
		var drop: Dictionary = loot.drops.back()
		_check(drop["model"].scene_file_path == Loot.C.model_path(id) and _has_mesh(drop["model"]), "each reward instantiates its own renderable GLB: " + id)
		_check(drop["label"].text.contains(Loot.NAMES[id]) and drop["label"].text.contains("拾取获得"), "each model is named and describes acquisition: " + id)
		_check(drop["ring"].mesh is TorusMesh and drop["node"].physics_interpolation_mode == Node.PHYSICS_INTERPOLATION_MODE_ON, "ground ring and interpolated model exist: " + id)
	_check(loot.snapshot()["count"] == 24 and loot.snapshot()["items"] == 24, "24 distinct item models remain visible together")
	_check(loot.drops[0]["label"].font == arena.world_font, "floating Chinese labels share the arena's configured font")
	var body: Node3D = loot.drops[0]["body"]
	var initial_height := body.position.y
	loot._physics_process(0.25)
	_check(body.position.y > initial_height and body.rotation.y > 0.0, "simulation advances the rising and rotating floating model")
	var frozen_transform := body.transform
	var frozen_age: float = loot.drops[0]["age"]
	arena.simulating = false
	loot._physics_process(100.0)
	_check(body.transform == frozen_transform and loot.drops[0]["age"] == frozen_age, "pause freezes both float motion and birth-protection clock")
	arena.simulating = true
	arena.player.rules.levels[Loot.ITEM_IDS[0]] = 1
	loot._physics_process(0.0)
	_check(loot.drops[0]["label"].text.contains("Lv.1→2"), "label follows rank changes made by another reward source")
	arena.player.rules.levels[Loot.ITEM_IDS[0]] = 3
	loot._physics_process(0.0)
	_check(loot.drops[0]["label"].text.contains("已满级 · 转化灵尘"), "maxed reward explains conversion before pickup")
	loot.reset()
	arena.player.rules.levels.clear()
	await process_frame

	var arena_rng_state := arena.rng.state
	loot._loot_rng.seed = 8129
	for kind: String in ["scout", "gunner"]:
		var seen: Dictionary = {}
		for i in range(Loot.pool(kind).size()):
			var id: String = loot.spawn_for_enemy({"npc_kind":kind, "kind":"npc", "position":Vector3(-12, 0, -10)})
			_check(id in Loot.pool(kind), "npc_kind selects the correct %s pool despite generic npc metadata" % kind)
			seen[id] = int(seen.get(id, 0)) + 1
		_check(seen.size() == 22, "%s shuffle bag shows all 22 eligible models within one bag" % kind)
		_check(seen[ECHO] == 1, "%s weighted bag gives rare echo one entry per bag" % kind)
	_check(arena.rng.state == arena_rng_state, "loot randomness does not perturb growth-offer RNG")
	var enemy := Node3D.new()
	arena.add_child(enemy)
	enemy.position = Vector3(19, 0, -18)
	var enemy_id: String = loot.spawn_for_enemy({"kind":"gunner", "node":enemy, "position":Vector3.ZERO})
	_check(enemy_id in Loot.pool("gunner") and loot.drops.back()["position"] == enemy.global_position, "legacy kind fallback and live enemy position both work")
	enemy.free()
	loot.reset()
	await process_frame

	arena.player.position = Vector3.ZERO
	_check(loot.spawn_item(Vector3(0.9, 0, 0), PIN), "melee-range reward spawns")
	loot._physics_process(0.49)
	_check(arena.calls == 0 and loot.drops.size() == 1, "nearby reward remains visible during first 0.49 simulation seconds")
	arena.simulating = false
	loot._physics_process(4.0)
	_check(arena.calls == 0 and is_equal_approx(float(loot.drops[0]["age"]), 0.49), "pause cannot exhaust birth protection")
	arena.simulating = true
	arena.choosing = true
	loot._physics_process(4.0)
	_check(arena.calls == 0 and is_equal_approx(float(loot.drops[0]["age"]), 0.49), "upgrade modal independently prevents collection and motion")
	arena.choosing = false
	arena.player.rules.alive = false
	loot._physics_process(100.0)
	_check(arena.calls == 0 and loot.drops.size() == 1, "death preserves ground reward without expiration")
	arena.player.rules.alive = true
	arena.allow_los = false
	loot._physics_process(0.02)
	_check(arena.calls == 0 and loot.drops.size() == 1, "a nearby reward cannot be collected through a blocked line of sight")
	arena.allow_los = true
	arena.mode = "reenter"
	loot._physics_process(0.02)
	_check(arena.calls == 1 and loot.drops.is_empty(), "resumed nearby pickup claims exactly once even with reentrant physics")
	_check(arena.observed_claim_removed, "claim leaves the public drop list before the host callback")
	_check(arena.player.rules.artifact_level(PIN) == 1 and arena.results.back()["outcome"] == "new", "host receives acquisition and owns the actual item rank")
	loot._physics_process(10.0)
	_check(arena.calls == 1, "later updates cannot reclaim a removed reward")

	_check(loot.spawn_item(Vector3(1.01, 0, 0), PIN), "outside-radius reward spawns")
	loot._physics_process(1.0)
	_check(arena.calls == 1 and loot.drops.size() == 1, "automatic pickup respects the one-meter radius")
	arena.player.position = Vector3(0.05, 0, 0)
	loot._physics_process(0.02)
	_check(arena.calls == 2 and arena.player.rules.artifact_level(PIN) == 2 and arena.results.back()["outcome"] == "upgrade", "moving into range upgrades the same artifact")
	loot.spawn_item(Vector3.ZERO, PIN)
	loot._physics_process(0.51)
	_check(arena.player.rules.artifact_level(PIN) == 3, "third copy reaches artifact rank three")
	loot.spawn_item(Vector3.ZERO, PIN)
	loot._physics_process(0.51)
	_check(arena.player.rules.artifact_level(PIN) == 3 and arena.xp == 30 and arena.results.back()["outcome"] == "maxed", "fourth copy delegates one thirty-XP conversion without duplicate award")

	loot.spawn_item(Vector3.ZERO, ECHO)
	arena.mode = "fail"
	var before_calls := arena.calls
	loot._physics_process(0.51)
	_check(arena.calls == before_calls + 1 and loot.drops.size() == 1 and loot.drops[0]["node"].visible, "failed acquisition restores a visible reward")
	_check(loot.drops[0]["count"] == 1 and not loot.drops[0]["claimed"], "failed acquisition restores the full unclaimed count")
	loot._physics_process(0.10)
	_check(arena.calls == before_calls + 1, "failed callback is not hammered every physics tick")
	loot._physics_process(0.16)
	_check(arena.calls == before_calls + 2 and loot.drops.is_empty(), "a restored reward can be claimed successfully later")

	loot.spawn_item(Vector3.ZERO, ECHO)
	loot.spawn_item(Vector3(0.1, 0, 0), ECHO)
	_check(loot.drops.size() == 1 and loot.snapshot()["items"] == 2 and loot.drops[0]["label"].text.contains("×2"), "nearby identical drops share a visible counted stack")
	arena.mode = "reenter"
	before_calls = arena.calls
	loot._physics_process(0.51)
	_check(arena.calls == before_calls + 1 and loot.drops.size() == 1 and loot.drops[0]["count"] == 1, "one stacked unit is consumed per tick without reentrant duplicate")
	loot._physics_process(0.02)
	_check(arena.calls == before_calls + 2 and loot.drops.is_empty(), "remaining stack unit keeps its reward and is collectible")
	loot.spawn_item(Vector3.ZERO, ECHO)
	arena.mode = "clear"
	loot._physics_process(0.51)
	_check(loot.drops.is_empty(), "clearing drops inside a reward callback cannot resurrect its pending claim")
	loot.reset()
	await process_frame

	arena.player.position = Vector3(29, 0, 24)
	for i in range(32):
		loot.spawn_item(Vector3(-25 + (i % 8) * 5, 0, -20 + int(i / 8) * 5), PIN)
	_check(loot.drops.size() == 32 and loot.snapshot()["items"] == 32, "the world can retain thirty-two distinct physical loot nodes")
	_check(loot.spawn_item(Vector3(-24.9, 0, -20), PIN) and loot.drops.size() == 32 and loot.snapshot()["items"] == 33, "same-ID nearby stacking retains rewards at the physical cap")
	var before_xp := arena.xp
	_check(loot.spawn_item(Vector3(24, 0, 22), ECHO), "cap overflow remains a successful ground reward")
	_check(loot.drops.size() == 32 and arena.orbs.size() == 1 and arena.orbs[0]["value"] == 30 and arena.orbs[0]["position"] == Vector3(24, 0, 22), "overflow creates a thirty-XP ground orb at its reachable location")
	_check(arena.xp == before_xp and loot.snapshot()["converted_to_orbs"] == 1, "overflow never auto-awards experience at a distance")
	arena.player.position = Vector3(-25, 0, -20)
	arena.mode = "spawn_at_cap"
	loot._physics_process(0.51)
	_check(loot.drops.size() == 32 and arena.orbs.size() == 2, "in-flight stacked claim reserves its cap slot during host reentry")
	var cap_id: String = loot.spawn_for_enemy({"npc_kind":"gunner", "kind":"npc", "position":Vector3(23, 0, 21)})
	_check(cap_id in Loot.pool("gunner") and arena.orbs.size() == 3, "enemy drops return their drawn item ID even when full-cap fallback becomes ground XP")
	loot.reset()
	_check(loot.snapshot()["count"] == 0 and loot.snapshot()["items"] == 0 and loot.snapshot()["converted_to_orbs"] == 0 and loot._bags.is_empty(), "reset clears drops, accounting, and per-enemy shuffle bags")
	await process_frame

	var obstacle := StaticBody3D.new()
	var collision := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(2, 2, 2)
	collision.shape = box
	obstacle.add_child(collision)
	arena.add_child(obstacle)
	obstacle.position.y = 1.0
	await physics_frame
	await physics_frame
	_check(loot.spawn_item(Vector3.ZERO, PIN), "a death point inside scenery finds a clear nearby reward position")
	var safe: Vector3 = loot.drops.back()["position"]
	_check(safe.length() >= 1.3 and loot._point_clear(safe), "relocated reward has player-sized clearance from solid geometry")
	_check(loot.spawn_item(Vector3(999, 0, -999), ECHO), "out-of-bounds death point can still create a reachable reward")
	var clamped: Vector3 = loot.drops.back()["position"]
	_check(arena.get_play_bounds().grow(-0.54).has_point(Vector2(clamped.x, clamped.z)), "drop positions clamp inside the actual expanded arena with clearance")
	_check(loot.spawn_item(Vector3(NAN, 0, 0), "artifact_storm_sprite") and loot.drops.back()["position"] == arena.get_spawn_position(), "invalid death coordinates fall back to a clear spawn point")
	# Real low collision must be detected at the feet, while a level floor stays clear.
	var low_barrier := StaticBody3D.new()
	var low_collision := CollisionShape3D.new()
	var low_box := BoxShape3D.new()
	low_box.size = Vector3(3, 0.12, 3)
	low_collision.shape = low_box
	low_barrier.add_child(low_collision)
	arena.add_child(low_barrier)
	low_barrier.position = Vector3(-12, 0.06, 10)
	var floor_body := StaticBody3D.new()
	var floor_collision := CollisionShape3D.new()
	var floor_box := BoxShape3D.new()
	floor_box.size = Vector3(60, 0.1, 50)
	floor_collision.shape = floor_box
	floor_body.add_child(floor_collision)
	arena.add_child(floor_body)
	floor_body.position.y = -0.05
	await physics_frame
	await physics_frame
	_check(not loot._point_clear(Vector3(-12, 0, 10)), "footprint detects even a twelve-centimeter obstacle below the old mid-height sphere")
	_check(loot._point_clear(Vector3(-20, 0, 10)), "the walking floor itself does not falsely block all loot positions")
	loot.spawn_item(Vector3(-12, 0, 10), "artifact_conduction_ring")
	_check(loot.drops.back()["position"].distance_to(Vector3(-12, 0, 10)) > 1.5, "loot moves off low impassable ground before being displayed")
	loot.clear()
	await process_frame
	var wall := StaticBody3D.new()
	var wall_collision := CollisionShape3D.new()
	var wall_box := BoxShape3D.new()
	wall_box.size = Vector3(0.08, 2, 1)
	wall_collision.shape = wall_box
	wall.add_child(wall_collision)
	arena.add_child(wall)
	wall.position = Vector3(5, 1, 10)
	arena.player.position = Vector3(4.5, 0, 10)
	await physics_frame
	await physics_frame
	loot.spawn_item(Vector3(5.5, 0, 10), PIN)
	before_calls = arena.calls
	loot._physics_process(0.51)
	_check(arena.calls == before_calls and loot.drops.size() == 1, "real scenery raycast blocks a one-meter pickup through a thin wall")
	wall.free()
	await physics_frame
	await physics_frame
	loot._physics_process(0.02)
	_check(arena.calls == before_calls + 1 and loot.drops.is_empty(), "removing the real wall permits the same nearby pickup")
	loot.clear()
	await process_frame
	_check(loot.get_child_count() == 0, "clear releases floating models, labels, and rings")
	arena.free()
	if failures.is_empty():
		print("LOOT PICKUP TESTS PASS: %d assertions" % checks)
		quit(0)
	else:
		for failure: String in failures:
			printerr("FAIL: " + failure)
		printerr("LOOT PICKUP TESTS FAIL: %d failures / %d assertions" % [failures.size(), checks])
		quit(1)
