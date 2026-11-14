extends SceneTree
## Real arena, imported shield, enemies, collision, CombatRules and arc routing.
## Only cursor input and simulation scheduling are controlled by this fixture.

const SkillsScript = preload("res://combat/pan_skills.gd")
const PIN := "artifact_charge_pin"
const RING := "artifact_conduction_ring"
const ECHO := "artifact_echo_coil"

class ControlledArena:
	extends "res://arena.gd"
	var cursor := Vector3(0, 0, 2)
	func mouse_ground_point() -> Vector3:
		return cursor

var checks := 0
var failures: Array[String] = []
var arena: Variant
var skills: Variant
var enemy: Dictionary


func _initialize() -> void:
	_run.call_deferred()


func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)


func _near(actual: float, expected: float, message: String) -> void:
	_check(absf(actual - expected) < 0.001, "%s (actual=%s expected=%s)" % [message, actual, expected])


func _ticks(seconds: float, step := 1.0 / 60.0) -> void:
	var remaining := seconds
	while remaining > 0.00001:
		var delta := minf(step, remaining)
		skills._physics_process(delta)
		remaining -= delta


func _prepare(target := Vector3(0, 0, 2)) -> void:
	arena.player.rules.reset()
	arena.player.position = Vector3(0, 0, 6)
	arena.player.aim = Vector3.FORWARD
	arena.player.blocking = false
	arena.player.dash_time = 0.0
	arena.player.attack_time = 0.0
	arena.help_open = false
	arena.choosing = false
	arena.completed = false
	arena.cursor = target
	for totem: Dictionary in arena.totems:
		if is_instance_valid(totem["node"]):
			totem["node"].queue_free()
	arena.totems.clear()
	for record: Dictionary in arena.enemy_records:
		record["alive"] = false
		record["node"].visible = false
	enemy = arena.enemy_records[0]
	enemy["alive"] = true
	enemy["node"].visible = true
	enemy["node"].position = target
	enemy["position"] = target
	enemy["hp"] = 1000.0
	arena.conductor_visits = 0
	arena.arc_hits = 0
	arena.shield_earned = 0.0
	skills.reset()


func _charge(amount: float, ring := false, echo := false) -> void:
	arena.player.rules.equip_artifact(PIN)
	if ring:
		arena.player.rules.equip_artifact(RING)
	if echo:
		arena.player.rules.equip_artifact(ECHO)
	arena.player.rules.charge = amount


func _run() -> void:
	arena = ControlledArena.new()
	root.add_child(arena)
	arena.set_process(false)
	arena.set_physics_process(false)
	arena.player.set_physics_process(false)
	skills = arena.get("pan_skills")
	if skills == null:
		skills = SkillsScript.new()
		skills.arena = arena
		arena.add_child(skills)
	skills.set_physics_process(false)
	await physics_frame
	await physics_frame
	_check(not skills.cast_shield() and not skills.cast_storm(), "intro refuses both new skills")
	_near(skills.snapshot()["shield_throw_cd"], 0.0, "intro refusal does not start cooldown")
	arena.start_game()
	arena.bots_active = false

	_prepare()
	_check(skills.cast_shield(), "unequipped player can cast shield immediately")
	_check(skills.snapshot()["shield_in_flight"], "successful cast creates the imported spinning shield")
	_check(skills._shield["node"].get_child_count() >= 2, "shield visual contains the GLB and luminous rim")
	_check(skills._shield["node"].physics_interpolation_mode == Node.PHYSICS_INTERPOLATION_MODE_ON, "travelling shield opts into smooth engine interpolation")
	_check(arena.player.attack_time >= 0.3 and arena.player.attack_cd >= 0.3, "skill holds attack motion instead of being overwritten by next-frame idle")
	_near(skills.snapshot()["shield_throw_cd"], 6.0, "shield starts six second cooldown")
	_check(not skills.cast_shield(), "duplicate shield cast during cooldown is rejected")
	_ticks(1.4)
	_near(enemy["hp"], 928.0, "shield causes exactly one 36 damage hit on each leg")
	_check(not skills.snapshot()["shield_in_flight"], "returning shield is caught and removed")
	_ticks(2.0)
	_near(enemy["hp"], 928.0, "recovered shield cannot produce delayed duplicate damage")

	_prepare()
	_check(not arena._valid_deploy(arena.cursor), "fixture targets a unit-occupied totem deployment point")
	_check(skills.cast_storm(), "storm may be centered directly on an enemy")
	_near(skills.snapshot()["storm_cd"], 14.0, "storm starts fourteen second cooldown")
	skills._physics_process(0.39)
	_near(enemy["hp"], 1000.0, "storm telegraphs before the first strike")
	skills._physics_process(0.01)
	_near(enemy["hp"], 976.0, "first strike hits at 0.4 seconds")
	skills._physics_process(0.8)
	_near(enemy["hp"], 952.0, "second strike follows 0.8 seconds later")
	skills._physics_process(0.8)
	_near(enemy["hp"], 928.0, "third strike follows 0.8 seconds later")
	skills._physics_process(1.5)
	_near(enemy["hp"], 928.0, "storm produces no fourth strike at expiry")
	_check(skills.snapshot()["storm_count"] == 0, "expired field visual and state are removed")
	_prepare()
	_check(skills.cast_storm(), "second storm test casts successfully")
	skills._physics_process(3.5)
	_near(enemy["hp"], 928.0, "one slow simulation frame still processes exactly all three scheduled strikes")

	_prepare()
	_check(skills.cast_shield() and skills.cast_storm(), "both independent skills can coexist")
	_charge(55.0)
	arena.help_open = true
	var paused_position: Vector3 = skills._shield["node"].position
	skills._physics_process(10.0)
	_near(skills.shield_throw_cd, 6.0, "pause freezes shield cooldown")
	_near(skills.storm_cd, 14.0, "pause freezes storm cooldown")
	_check(skills._shield["node"].position == paused_position, "pause freezes in-flight shield motion")
	_near(enemy["hp"], 1000.0, "pause freezes pending storm strikes")
	_check(not skills.cast_shield() and not skills.cast_storm(), "paused input cannot cast")
	_near(arena.player.rules.charge, 55.0, "paused casts do not consume stored charge")
	arena.help_open = false
	skills._physics_process(0.4)
	_check(float(enemy["hp"]) < 1000.0, "resuming simulation advances skills again")

	_prepare()
	_charge(55.0)
	arena.player.blocking = true
	arena.player.dash_time = 0.2
	_check(not skills.cast_shield() and not skills.cast_storm(), "dashing refuses both skills")
	_near(arena.player.rules.charge, 55.0, "stance refusals preserve charge")
	_check(arena.player.blocking, "failed dash-time cast preserves an existing block")
	_near(skills.shield_throw_cd + skills.storm_cd, 0.0, "stance refusals preserve both ready cooldowns")
	arena.player.dash_time = 0.0
	_check(skills.cast_shield() and skills.cast_storm(), "ready player starts active effects before death")
	arena.player.rules.alive = false
	skills._physics_process(0.1)
	_check(not skills.snapshot()["shield_in_flight"] and skills.snapshot()["storm_count"] == 0, "direct death cancels all projectile and field state")
	_check(not skills.cast_shield() and not skills.cast_storm(), "dead players cannot cast")
	skills._physics_process(3.0)
	_near(enemy["hp"], 1000.0, "canceled death effects never land delayed damage")
	arena.player.respawn()
	skills._physics_process(0.0)
	_near(skills.shield_throw_cd + skills.storm_cd, 0.0, "respawn automatically resets both cooldowns")

	_prepare()
	_charge(55.0)
	arena.player.blocking = true
	arena.player.block_time = 0.5
	arena.player.position = Vector3(-3.5, 0, 1)
	for point in [Vector3(-5, 0, 1), Vector3(-6.5, 0, 1)]:
		arena.cursor = point
		_check(not skills.cast_storm(), "storm rejects solid or occluded center %s" % point)
	_near(arena.player.rules.charge, 55.0, "invalid ground and LOS keep all charge")
	_check(arena.player.blocking and arena.player.block_time == 0.5, "invalid storm preserves held block and its timing")
	_near(skills.storm_cd, 0.0, "invalid ground and LOS keep storm ready")
	arena.player.position = Vector3(28, 0, 0)
	arena.cursor = Vector3(31, 0, 0)
	_check(not skills.cast_storm(), "storm cannot be deployed beyond arena bounds")

	_prepare(Vector3(0, 0, -1))
	arena.cursor = Vector3(0, 0, -20)
	_check(skills.cast_storm(), "distant cursor clamps to seven metre reach on an open lane")
	_near(skills._storms[0]["center"].distance_to(arena.player.position), 7.0, "storm range is clamped to seven metres")

	_prepare(Vector3(-6.5, 0, 1))
	arena.player.position = Vector3(-3.5, 0, 1)
	arena.player.aim = Vector3.LEFT
	_check(not arena._clear_path(arena.player.position, enemy["node"].position), "wall fixture actually blocks line of sight")
	_check(skills.cast_shield(), "throw toward a real wall is a valid cast")
	_ticks(1.5)
	_near(enemy["hp"], 1000.0, "outward and return shield cannot damage through a real wall")
	_check(not skills.snapshot()["shield_in_flight"], "wall causes early return and collection")

	_prepare(Vector3(-6.5, 0, 1))
	_check(skills.cast_shield(), "return obstruction fixture starts shield in the main lane")
	skills._physics_process(0.6)
	arena.player.position = Vector3(-8, 0, 1)
	_ticks(2.0)
	_near(enemy["hp"], 1000.0, "homing shield dissolves at cover when player crosses behind it")
	_check(not skills.snapshot()["shield_in_flight"], "blocked return terminates rather than persisting forever")

	_prepare(Vector3(-6.5, 0, 1))
	arena.player.position = Vector3(-3.5, 0, 1)
	arena.cursor = Vector3(-3.5, 0, 1)
	_check(skills.cast_storm(), "field can be placed on near side of wall")
	skills._physics_process(3.0)
	_near(enemy["hp"], 1000.0, "storm radius never damages a target across a wall")

	_prepare()
	_charge(40.0)
	arena.player.blocking = true
	arena.player.block_time = 1.0
	arena.player.block_indicator.visible = true
	_check(skills.cast_shield(), "charge-pin shield cast succeeds")
	_check(not arena.player.blocking and arena.player.block_time == 0.0 and not arena.player.block_indicator.visible, "successful held-block shield cast cleanly redirects guard into attack")
	_near(enemy["hp"], 1000.0, "held-block cast does not also release an instant ordinary lightning hit")
	_near(arena.player.rules.charge, 0.0, "successful shield consumes stored charge exactly once")
	var shield_root: String = skills._shield["packet"]["root_id"]
	_check(arena.player.rules._released_roots.has(shield_root), "charged shield root was minted by CombatRules.release_charge")
	_ticks(1.4)
	_near(enemy["hp"], 908.0, "forty charge adds ten damage to both shield legs")
	_prepare()
	_charge(40.0)
	arena.player.blocking = true
	_check(skills.cast_storm(), "charge-pin storm cast succeeds")
	_check(not arena.player.blocking, "successful held-block storm transitions out of guard")
	_near(enemy["hp"], 1000.0, "storm redirect does not double-release charge as an ordinary arc")
	_near(arena.player.rules.charge, 0.0, "successful storm consumes charge once at cast")
	skills._physics_process(3.0)
	_near(enemy["hp"], 910.0, "forty charge adds six damage to every storm strike")

	_prepare(Vector3(2, 0, 1))
	_charge(40.0, false, true)
	_check(arena.place_totem(Vector3(0, 0, 3)), "first conductor is deployed through actual arena logic")
	_check(arena.place_totem(Vector3(0, 0, 1)), "second conductor is deployed through actual arena logic")
	_check(skills.cast_shield(), "charged shield without a ring still launches")
	_ticks(1.4)
	_near(enemy["hp"], 1000.0, "without conduction ring shield cannot create an off-path arc")
	_near(arena.player.rules.shield, 0.0, "echo coil alone cannot reward phantom conductor visits")

	_prepare(Vector3(2, 0, 1))
	_charge(40.0, true, true)
	arena.place_totem(Vector3(0, 0, 3))
	arena.place_totem(Vector3(0, 0, 1))
	_check(arena.has_method("emit_skill_arc"), "actual arena exposes shared finite skill arc routing")
	_check(skills.cast_shield(), "three-artifact shield synergy casts")
	_ticks(1.4)
	_near(enemy["hp"], 980.8, "shield conducts a thirty damage packet through two 0.8 hops to off-path enemy")
	_check(arena.conductor_visits == 2, "outward and return passes visit each conductor at most once per skill")
	_near(arena.player.rules.shield, 12.0, "shield conductor route awards exactly the root echo cap")

	_prepare(Vector3(2, 0, 1))
	arena.cursor = Vector3(0, 0, 2)
	_charge(40.0, true, true)
	arena.place_totem(Vector3(0, 0, 3))
	arena.place_totem(Vector3(0, 0, 1))
	_check(skills.cast_storm(), "three-artifact storm synergy casts")
	var storm_root: String = skills._storms[0]["packet"]["root_id"]
	skills._physics_process(3.0)
	_near(enemy["hp"], 890.8, "storm applies three enhanced strikes plus a single finite conductor route")
	_check(arena.conductor_visits == 2, "three field pulses never revisit the same conductor or duplicate a traversed route")
	_near(arena.player.rules.shield, 12.0, "storm shares one release root and respects its echo cap")
	_check(arena.player.rules._released_roots.has(storm_root) and arena.player.rules._released_roots.size() == 1, "all storm pulses keep exactly one valid CombatRules root")

	_prepare()
	arena.player.rules.config["skills"] = {"shield_throw_damage": 50.0, "shield_throw_cooldown": 9.0}
	_check(skills.cast_shield(), "skills configuration override casts")
	_near(skills.shield_throw_cd, 9.0, "balance override replaces cooldown without editing module")
	_ticks(1.4)
	_near(enemy["hp"], 900.0, "balance override replaces each shield leg damage")
	arena.player.rules.config.erase("skills")
	skills.reset()
	for sound: AudioStreamPlayer in arena.sfx.values():
		sound.stop()
	await create_timer(0.2).timeout
	arena.free()
	await create_timer(0.2).timeout
	for failure: String in failures:
		printerr("FAIL: " + failure)
	print("PAN SKILL TESTS: %d assertions, %d failures" % [checks, failures.size()])
	quit(0 if failures.is_empty() else 1)
