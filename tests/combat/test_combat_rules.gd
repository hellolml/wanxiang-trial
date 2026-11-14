extends SceneTree

const RulesScript = preload("res://combat/combat_rules.gd")
var checks: int = 0
var failures: Array[String] = []


func _initialize() -> void:
	_test_initial_state_and_equipment()
	_test_real_blocks_and_release()
	_test_absorption_order()
	_test_echo_caps_and_rolling_window()
	_test_shield_cap_and_expiry()
	_test_guard_regeneration()
	_test_death_reset_and_late_events()
	_test_chain_selection()
	if failures.is_empty():
		print("COMBAT TESTS PASS: %d assertions" % checks)
		quit(0)
	else:
		for failure: String in failures:
			printerr("FAIL: " + failure)
		printerr("COMBAT TESTS FAIL: %d failures / %d assertions" % [failures.size(), checks])
		quit(1)


func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)


func _near(actual: float, expected: float, message: String) -> void:
	_check(absf(actual - expected) < 0.0001, "%s (actual=%s expected=%s)" % [message, actual, expected])


func _equipped() -> RefCounted:
	var state: RefCounted = RulesScript.new()
	state.equip_artifact("artifact_charge_pin")
	state.equip_artifact("artifact_echo_coil")
	return state


func _charged_root(state: Variant) -> String:
	state.apply_incoming_damage(10.0, true, true)
	var released: Dictionary = state.release_charge()
	return str(released["root_id"])


func _test_initial_state_and_equipment() -> void:
	var state: Variant = RulesScript.new()
	_near(state.hp, 1000.0, "default max HP")
	_near(state.guard, 100.0, "default max guard")
	_near(state.max_shield, 300.0, "shared shield capped at 30% max HP")
	_check(state.snapshot()["artifacts"].is_empty(), "no initial artifacts")
	_check(not state.equip_artifact("not_an_artifact"), "unknown artifact rejected")
	state.equip_artifact("artifact_conduction_ring")
	state.equip_artifact("artifact_echo_coil")
	var hit: Dictionary = state.apply_incoming_damage(30.0, true, true)
	_near(hit["blocked"], 30.0, "base shield still blocks without charge pin")
	_near(state.charge, 0.0, "ring and coil cannot generate charge")
	_check(not state.release_charge()["success"], "base shield never releases electricity")
	_near(state.on_conductor_visited("invented")["shield_gained"], 0.0, "coil cannot create shield without actual own arc")
	state.equip_artifact("artifact_charge_pin")
	state.apply_incoming_damage(20.0, true, true)
	state.equip_artifact("artifact_charge_pin", false)
	_near(state.charge, 0.0, "removing charge pin clears stored electricity")
	_check(not state.has_artifact("artifact_charge_pin"), "unequip updates presence")


func _test_real_blocks_and_release() -> void:
	var state: Variant = _equipped()
	_check(state.release_charge()["reason"] == "no_charge", "zero charge cannot release")
	state.apply_incoming_damage(10.0, true, false)
	_near(state.hp, 990.0, "rear hit bypasses guard")
	_near(state.charge, 0.0, "rear hit grants no electricity")
	state.apply_incoming_damage(10.0, false, true)
	_near(state.guard, 100.0, "unblockable attack never consumes guard")
	_near(state.charge, 0.0, "unblockable attack grants no electricity")
	var hit: Dictionary = state.apply_incoming_damage(70.0, true, true, true)
	_near(hit["blocked"], 70.0, "actual block amount returned")
	_check(hit["perfect_block"], "perfect feedback only follows actual block")
	_near(state.charge, 60.0, "stored electricity capped at 60")
	var failed: Dictionary = state.release_charge(false)
	_check(failed["reason"] == "no_target", "missing target has specific failure feedback")
	_near(state.charge, 60.0, "missing target retains full charge")
	_near(failed["damage"], 0.0, "failed release cannot deal damage")
	var arc: Dictionary = state.release_charge(true)
	_check(arc["success"], "valid charged release succeeds")
	_near(arc["damage"], 40.0, "electric damage is 10 + charge * 0.5")
	_near(arc["charge_used"], 60.0, "successful release reports expenditure")
	_near(state.charge, 0.0, "successful release consumes electricity")
	_check(not str(arc["root_id"]).is_empty(), "successful release owns a root ID")
	var snapshot_before: Dictionary = state.snapshot()
	state.apply_incoming_damage(-100.0, true, true)
	state.apply_incoming_damage(NAN, true, true)
	state.apply_incoming_damage(INF, true, true)
	_check(state.snapshot() == snapshot_before, "invalid damage does not alter state")


func _test_absorption_order() -> void:
	var state: Variant = _equipped()
	state.apply_incoming_damage(60.0, true, true)
	var root: String = state.release_charge()["root_id"]
	state.on_conductor_visited(root)
	state.on_conductor_visited(root)
	_near(state.guard, 40.0, "echo does not restore guard")
	_near(state.charge, 0.0, "echo does not generate charge")
	_near(state.shield, 12.0, "two conductors grant temporary shield")
	var hit: Dictionary = state.apply_incoming_damage(70.0, true, true)
	_near(hit["blocked"], 40.0, "guard absorbs first until exhausted")
	_near(hit["shield_absorbed"], 12.0, "temporary shield absorbs overflow second")
	_near(hit["hp_damage"], 18.0, "HP absorbs final overflow")
	_near(state.hp, 982.0, "overflow leaves correct HP")
	_check(hit["guard_broken"], "exhaustion reports guard break")
	_near(state.charge, 40.0, "only guard's actual absorption generates charge")
	_near(state.shield, 0.0, "shield depletion clears shield")
	_near(state.snapshot()["shield_remaining"], 0.0, "depleted shield has no timer")


func _test_echo_caps_and_rolling_window() -> void:
	var state: Variant = _equipped()
	var first: String = _charged_root(state)
	_near(state.on_conductor_visited(first)["shield_gained"], 6.0, "first conductor grants 6")
	_near(state.on_conductor_visited(first)["shield_gained"], 6.0, "second conductor grants 6")
	_near(state.on_conductor_visited(first)["shield_gained"], 0.0, "same root stops at 12")
	var second: String = _charged_root(state)
	state.on_conductor_visited(second)
	state.on_conductor_visited(second)
	_near(state.shield, 24.0, "two roots share 24 shield budget")
	var third: String = _charged_root(state)
	_near(state.on_conductor_visited(third)["shield_gained"], 0.0, "third root blocked by per-second cap")
	state.advance(0.99, true)
	_near(state.on_conductor_visited(third)["shield_gained"], 0.0, "rolling cap survives fixed-window boundary")
	state.advance(0.01, true)
	_near(state.on_conductor_visited(third)["shield_gained"], 6.0, "budget frees exactly one second after awards")
	_near(state.on_conductor_visited(first)["shield_gained"], 0.0, "old root cap survives later seconds")
	_near(state.on_conductor_visited("foreign_root")["shield_gained"], 0.0, "foreign root cannot return resources")
	var other: Variant = _equipped()
	var foreign: String = _charged_root(other)
	_check(foreign != first, "different actors cannot generate colliding root IDs")
	_near(state.on_conductor_visited(foreign)["shield_gained"], 0.0, "another actor's real arc cannot return shield")
	state.equip_artifact("artifact_echo_coil", false)
	_near(state.on_conductor_visited(third)["shield_gained"], 0.0, "unequipped coil no longer grants shield")


func _test_shield_cap_and_expiry() -> void:
	var state: Variant = _equipped()
	# Make the shared pool smaller to reach its boundary without violating rate limits.
	var tiny_config: Dictionary = state.config.duplicate(true)
	tiny_config["rules"]["shield_max_hp_ratio"] = 0.01
	state.initialize(tiny_config)
	state.equip_artifact("artifact_charge_pin")
	state.equip_artifact("artifact_echo_coil")
	var root: String = _charged_root(state)
	_near(state.on_conductor_visited(root)["shield_gained"], 6.0, "initial small-pool gain")
	_near(state.on_conductor_visited(root)["shield_gained"], 4.0, "partial gain reaches shared cap exactly")
	_near(state.shield, 10.0, "shield never exceeds configured shared cap")
	state.advance(3.0, false)
	_near(state.on_conductor_visited(root)["shield_gained"], 0.0, "full pool discards overflow")
	state.advance(0.99, false)
	_near(state.shield, 10.0, "shield lasts just under four seconds")
	state.advance(0.01, false)
	_near(state.shield, 0.0, "shield expires at four seconds and full-pool overflow does not refresh")
	var later: String = _charged_root(state)
	state.on_conductor_visited(later)
	state.advance(3.0, false)
	state.apply_incoming_damage(3.0, false, false)
	state.on_conductor_visited(later)
	state.advance(1.5, false)
	_check(state.shield > 0.0, "effective new gain refreshes expiry")
	state.advance(2.5, false)
	_near(state.shield, 0.0, "refreshed shield also expires after four seconds")


func _test_guard_regeneration() -> void:
	var state: Variant = RulesScript.new()
	state.apply_incoming_damage(50.0, true, true)
	state.advance(0.5, false)
	_near(state.guard, 50.0, "guard recovery waits after damage")
	state.advance(0.7, false)
	_near(state.guard, 66.0, "large delta only restores time after recovery delay")
	state.advance(1.0, true)
	_near(state.guard, 66.0, "holding guard prevents recovery")
	state.advance(100.0, false)
	_near(state.guard, 100.0, "guard recovery capped at maximum")
	state.advance(-5.0, false)
	_near(state.guard, 100.0, "negative delta cannot reverse simulation")


func _test_death_reset_and_late_events() -> void:
	var state: Variant = _equipped()
	var old_root: String = _charged_root(state)
	state.on_conductor_visited(old_root)
	var fatal: Dictionary = state.apply_incoming_damage(2000.0, false, false)
	_check(fatal["killed"] and not state.alive, "lethal damage marks death immediately")
	_near(state.hp, 0.0, "HP cannot become negative")
	_near(state.shield, 0.0, "death clears temporary shield")
	_near(state.charge, 0.0, "death clears electricity")
	_near(state.on_conductor_visited(old_root)["shield_gained"], 0.0, "dead character cannot receive delayed resources")
	state.advance(100.0, false)
	_near(state.guard, 0.0, "dead character cannot regenerate guard")
	_check(state.release_charge()["reason"] == "dead", "dead character cannot release")
	state.reset(true)
	_check(state.alive and state.has_artifact("artifact_charge_pin"), "respawn can retain equipment")
	_near(state.hp, 1000.0, "respawn restores HP")
	_near(state.on_conductor_visited(old_root)["shield_gained"], 0.0, "previous-life events cannot return resources")
	var new_root: String = _charged_root(state)
	_check(new_root != old_root, "root IDs do not alias across respawn")
	state.advance(10.0, false)
	_near(state.on_conductor_visited(new_root)["shield_gained"], 0.0, "stale root events are rejected")
	state.reset()
	_check(state.snapshot()["artifacts"].is_empty(), "full reset clears equipment")


func _entity(id: Variant, position: Vector3, kind: String = "conductor", living: bool = true) -> Dictionary:
	return {"id": id, "position": position, "kind": kind, "alive": living}


func _test_chain_selection() -> void:
	var line: Array = [
		_entity("origin", Vector3.ZERO),
		_entity("a", Vector3(2, 0, 0)),
		_entity("b", Vector3(4, 0, 0)),
		_entity("enemy", Vector3(6, 0, 0), "enemy"),
		_entity("after", Vector3(7, 0, 0)),
	]
	var chosen: Array = RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, line, 3.0, 10)
	_check(chosen == ["a", "b", "enemy"], "chain follows conductors and stops at first enemy")
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, line, 3.0, 1) == ["a"], "additional hop limit is respected")
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, line, 3.0, 0).is_empty(), "zero hops returns no targets")
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, line, 0.0, 3).is_empty(), "zero range returns no targets")
	var pair: Array = [_entity("a", Vector3.ZERO), _entity("b", Vector3(2, 0, 0))]
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, pair, 3.0, 10) == ["b"], "two conductors cannot bounce back into the origin")
	var backwards: Array = [_entity("visited", Vector3(1, 0, 0)), _entity("new", Vector3(2, 0, 0))]
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, backwards, 3.0, 3, ["visited"]) == ["new"], "explicit visited set is honored")
	var ranked: Array = [
		_entity("side", Vector3(1, 0, 1), "enemy"),
		_entity("straight", Vector3(2.9, 0, 0), "enemy"),
		_entity("dead", Vector3(0.1, 0, 0), "enemy", false),
		_entity("too_far", Vector3(4, 0, 0), "enemy"),
		_entity("wrong_kind", Vector3(0.2, 0, 0), "wall"),
	]
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, ranked) == ["straight"], "angle takes precedence over distance; dead and invalid targets excluded")
	var distances: Array = [_entity("far", Vector3(3, 0, 0), "enemy"), _entity("near", Vector3(1, 0, 0), "enemy")]
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, distances) == ["near"], "distance breaks equal-angle ties")
	var ties: Array = [_entity(10, Vector3(2, 9, 0), "enemy"), _entity(2, Vector3(2, 1, 0), "enemy")]
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, ties) == [2], "numeric ID breaks true ties; model Y height ignored")
	ties.reverse()
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, ties) == [2], "input iteration order does not affect selection")
	var malformed: Array = [null, 1, {}, {"id": 1, "position": "bad"}, _entity("good", Vector3(1, 0, 0), "enemy")]
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, malformed) == ["good"], "malformed candidates are ignored")
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.ZERO, distances) == ["near"], "zero aim falls back to distance then ID")
	var close_angles: Array = []
	for index: int in range(3):
		var cosine: float = 0.5 + float(index) * 0.000004
		var distance: float = float(index + 1)
		close_angles.append(_entity(index, Vector3(cosine, 0.0, sqrt(1.0 - cosine * cosine)) * distance, "enemy"))
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, close_angles, 4.0) == [2], "near-angle ordering remains transitive")
	close_angles.reverse()
	_check(RulesScript.select_chain(Vector3.ZERO, Vector3.RIGHT, close_angles, 4.0) == [2], "near-angle ordering is independent of candidate order")
