extends SceneTree
## Pure progression contracts against the real default configuration.
## Forced one-option fixtures isolate ranks; live reward tokens belong to the arena.

const RulesScript = preload("res://combat/combat_rules.gd")
const GrowthScript = preload("res://combat/growth_rules.gd")
const PIN := "artifact_charge_pin"
const ORBIT := "artifact_orbit_blades"
const SPRITE := "artifact_storm_sprite"
const RING := "artifact_conduction_ring"
const ECHO := "artifact_echo_coil"

# Public balance contracts. Assertions exercise choose -> apply_stats -> CombatRules,
# rather than reproducing the calculation used to generate these values.
const CONFIG_CASES := [
	{"id":"skill_attack", "group":"player", "keys":["attack_damage", "attack_cooldown", "attack_range"], "ranks":[[45,0.62,2.3], [60,0.54,2.5], [78,0.46,2.7]]},
	{"id":"skill_block", "group":"player", "keys":["block_angle_degrees", "perfect_block_window"], "ranks":[[120,0.35], [145,0.45], [170,0.55]]},
	{"id":"skill_dash", "group":"player", "keys":["dash_damage", "dash_cooldown"], "ranks":[[55,3.4], [75,2.9], [100,2.4]]},
	{"id":"skill_totem", "group":"totem", "keys":["max_count", "max_hp", "duration", "cooldown"], "ranks":[[2,60,12,3.0], [3,90,16,2.6], [4,120,20,2.2]]},
	{"id":"skill_shield_throw", "group":"skills", "keys":["shield_throw_damage", "shield_throw_cooldown", "shield_throw_range"], "ranks":[[36,6.0,8], [48,5.2,9], [62,4.4,10]]},
	{"id":"skill_storm", "group":"skills", "keys":["storm_damage", "storm_cooldown", "storm_radius", "storm_pulses", "storm_duration"], "ranks":[[24,14,3.0,3,3.0], [32,12,3.5,4,3.6], [40,10,4.0,5,4.2]]},
	{"id":PIN, "group":"rules", "keys":["charge_cap", "arc_charge_factor"], "ranks":[[60,0.5], [85,0.65], [110,0.8]]},
	{"id":RING, "group":"rules", "keys":["chain_range", "chain_max_hops", "chain_damage_multiplier"], "ranks":[[3.0,3,0.8], [3.6,4,0.85], [4.2,5,0.9]]},
	{"id":ECHO, "group":"rules", "keys":["echo_shield_per_conductor", "echo_shield_per_root", "echo_shield_per_second", "shield_duration"], "ranks":[[6,12,24,4], [9,18,36,5], [12,24,48,6]]},
]

var checks := 0
var failures: Array[String] = []

func _initialize() -> void:
	_test_xp_and_hero_stats()
	_test_offers_and_selection()
	_test_rank_configuration()
	_test_refresh_and_actual_resources()
	_test_artifact_ranks_and_charge()
	for failure: String in failures:
		printerr("FAIL: " + failure)
	print("GROWTH RULES: %d assertions, %d failures" % [checks, failures.size()])
	quit(0 if failures.is_empty() else 1)

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)

func _near(actual: float, expected: float, message: String) -> void:
	_check(absf(actual - expected) < 0.0001, "%s (actual=%s expected=%s)" % [message, actual, expected])

func _fixture_choose(growth: RefCounted, id: String) -> bool:
	# A test fixture only: the running arena owns and consumes pending rewards.
	growth.offered.assign([id])
	return growth.choose(id)

func _ids(offer: Array) -> Array[String]:
	var ids: Array[String] = []
	for option: Dictionary in offer:
		ids.append(option["id"])
	return ids

func _test_xp_and_hero_stats() -> void:
	var combat: Variant = RulesScript.new()
	var growth: Variant = GrowthScript.new(combat)
	_check(growth.level == 1 and growth.xp == 0, "match begins at hero level one with zero XP")
	_check(GrowthScript.threshold(2) == 30 and GrowthScript.threshold(3) == 70 and GrowthScript.threshold(4) == 120, "first three cumulative XP thresholds are 30, 70 and 120")
	_check(GrowthScript.threshold(0) == 0 and GrowthScript.threshold(-10) == 0, "threshold below level one is safely clamped")
	_check(growth.grant_xp(-100).is_empty() and growth.grant_xp(0).is_empty() and growth.xp == 0, "zero or negative rewards cannot reduce XP or trigger upgrades")
	combat.hp = 775.0
	_check(growth.grant_xp(29).is_empty() and growth.level == 1, "29 XP stays below first level boundary")
	_check(growth.grant_xp(1) == [2], "exactly 30 XP grants level two once")
	_near(combat.max_hp, 1060.0, "each hero level adds sixty maximum health")
	_near(combat.hp, 835.0, "level gain adds only the new sixty health capacity to an injured hero")
	_near(growth.damage_multiplier(), 1.04, "level two adds four percent hero damage")
	_near(combat.config.player.attack_damage, 45.0, "hero multiplier remains separate from the skill's base damage")
	_check(growth.grant_xp(39).is_empty() and growth.level == 2, "69 XP stays below the second boundary")
	_check(growth.grant_xp(1) == [3], "exactly 70 XP grants level three")
	_check(growth.grant_xp(50) == [4], "exactly 120 XP grants level four")
	_near(combat.max_hp, 1180.0, "level four adds three health increments")
	_near(combat.hp, 955.0, "consecutive level gains preserve the original missing health")
	_near(growth.damage_multiplier(), 1.12, "hero damage grows linearly by four percent per level")
	var state: Dictionary = growth.snapshot()
	_check(state["hero_damage_bonus"] == 12 and state["xp_in_level"] == 0 and state["xp_to_next"] > 0, "snapshot reports the new level boundary and bonus correctly")
	var batch_combat: Variant = RulesScript.new()
	var batch: Variant = GrowthScript.new(batch_combat)
	_check(batch.grant_xp(120) == [2,3,4], "a large pickup reports every crossed level in order")
	_check(batch.xp == 120 and batch.level == 4, "multi-level award retains cumulative XP")
	_near(batch_combat.max_hp, combat.max_hp, "batched and incremental XP produce the same maximum health")
	var gained: Array = batch.grant_xp(0x7FFFFFFFFFFFFFFF)
	_check(gained.size() == 16 and gained[0] == 5 and gained[-1] == 20, "huge XP reward safely reaches level twenty without overflow")
	_check(batch.xp == 2280 and batch.level == 20, "XP and hero level stop at the configured twenty-level cap")
	_check(GrowthScript.threshold(100) == 2280, "threshold queries above the cap remain bounded")
	_near(batch_combat.max_hp, 2140.0, "level cap has nineteen sixty-point health increments")
	_near(batch.damage_multiplier(), 1.76, "level cap has seventy-six percent hero damage bonus")
	var capped: Dictionary = batch.snapshot()
	_check(batch.grant_xp(100).is_empty() and batch.snapshot() == capped, "XP after cap cannot mutate progression or create extra rewards")
	_check(capped["xp_in_level"] == 1 and capped["xp_to_next"] == 1, "level-cap progress remains finite and full for HUD consumers")

func _test_offers_and_selection() -> void:
	var combat: Variant = RulesScript.new()
	var growth: Variant = GrowthScript.new(combat)
	var rng := RandomNumberGenerator.new()
	rng.seed = 407
	var first: Array = growth.make_offer(rng)
	_check(_ids(first) == [ORBIT, SPRITE, PIN], "first reward offers both passive items and the charge pin")
	_check(growth.choices_taken == 0 and growth.xp == 0, "generating a card set does not consume a world-owned reward token")
	rng.seed = 9021
	_check(growth.make_offer(rng) == first, "reopening a pending offer does not reroll it")
	first[0]["id"] = "forged"
	first.clear()
	_check(_ids(growth.make_offer(rng)) == [ORBIT, SPRITE, PIN], "mutating returned card data cannot alter the pending offer")
	var before: Dictionary = growth.snapshot()
	_check(not growth.choose("unknown_item") and not growth.choose("skill_attack"), "unknown or non-offered rewards are rejected")
	_check(growth.snapshot() == before and growth.choices_taken == 0, "invalid choice cannot change ranks, XP or consumed-choice count")
	_check(growth.offered == [ORBIT, SPRITE, PIN], "invalid selection leaves the valid offer available")
	_check(growth.choose(ORBIT) and growth.rank(ORBIT) == 1 and combat.has_artifact(ORBIT), "choosing a new item equips its first rank")
	_check(growth.offered.is_empty() and growth.choices_taken == 1, "accepted choice closes exactly one pending offer")
	_check(not growth.choose(ORBIT) and growth.rank(ORBIT) == 1 and growth.choices_taken == 1, "duplicate selection event cannot upgrade the same item twice")
	var mixed: Array = growth.make_offer(rng)
	var ids := _ids(mixed)
	var unique := {}
	var new_count := 0
	var owned_count := 0
	var skill_count := 0
	for id: String in ids:
		unique[id] = true
		if id in GrowthScript.ITEM_IDS:
			if growth.rank(id) == 0:
				new_count += 1
			else:
				owned_count += 1
		else:
			skill_count += 1
	_check(ids.size() == 3 and unique.size() == 3, "later offers have three distinct options")
	_check(new_count == 1 and owned_count == 1 and skill_count == 1, "available pools contribute a discovery, an owned upgrade and a skill")
	_check(growth.make_offer(rng) == mixed, "later mixed pending offer also remains stable")
	growth.offered.assign(["forged"])
	_check(not growth.choose("forged"), "even a forged fixture offer cannot bypass the valid-ID check")
	# Isolate exhaustion without pretending the player receives unlimited live tokens.
	for id: String in GrowthScript.ITEM_IDS:
		combat.set_artifact_level(id, 3)
	for id: String in GrowthScript.SKILL_IDS:
		growth.skill_levels[id] = 3
	growth.skill_levels["skill_attack"] = 2
	growth.offered.clear()
	var last: Array = growth.make_offer(rng)
	_check(_ids(last) == ["skill_attack"], "when pools are exhausted only the remaining uncapped upgrade is offered")
	_check(growth.choose("skill_attack") and growth.rank("skill_attack") == 3, "last valid skill upgrade reaches rank three")
	_check(growth.make_offer(rng).is_empty(), "all-maxed inventory produces an empty offer rather than a capped card")
	var total: int = growth.choices_taken
	growth.offered.assign([ORBIT, "skill_attack"])
	_check(not growth.choose(ORBIT) and not growth.choose("skill_attack") and growth.choices_taken == total, "max-rank item and skill cannot be selected even from stale cards")
	var snapshot: Dictionary = growth.snapshot()
	snapshot["skill_levels"]["skill_attack"] = 0
	snapshot["artifact_levels"][ORBIT] = 0
	_check(growth.rank("skill_attack") == 3 and growth.rank(ORBIT) == 3, "snapshot dictionaries cannot mutate owned ranks")

func _test_rank_configuration() -> void:
	for contract: Dictionary in CONFIG_CASES:
		var combat: Variant = RulesScript.new()
		var growth: Variant = GrowthScript.new(combat)
		var id: String = contract["id"]
		for target_rank in range(1, 4):
			if growth.rank(id) < target_rank:
				_check(_fixture_choose(growth, id), "%s rank %d is reachable through a valid selection" % [id, target_rank])
			else:
				growth.apply_stats()
			_check(growth.rank(id) == target_rank, "%s records rank %d" % [id, target_rank])
			for column in range(contract["keys"].size()):
				var key: String = contract["keys"][column]
				_near(combat.config[contract["group"]][key], contract["ranks"][target_rank - 1][column], "%s rank %d sets live %s" % [id, target_rank, key])
			if id == "skill_block":
				_near(combat.max_guard, [100.0,120.0,140.0][target_rank - 1], "block rank updates real guard capacity")
			if id == "skill_storm":
				var settings: Dictionary = combat.config["skills"]
				var final_strike: float = settings["storm_first_pulse"] + (int(settings["storm_pulses"]) - 1) * settings["storm_pulse_interval"]
				_check(float(settings["storm_duration"]) >= final_strike, "upgraded storm lifetime contains every scheduled strike")
			var option: Dictionary = growth.option(id)
			_check(option["level"] == target_rank and not str(option["description"]).is_empty(), "%s card reflects its actual owned rank" % id)
		_check(not _fixture_choose(growth, id), id + " cannot choose a fourth rank")
	# The passives consume ranks in their own runtime module; growth must preserve
	# those ranks and present an updated contract without inventing a config path.
	for id: String in [ORBIT, SPRITE]:
		var combat: Variant = RulesScript.new()
		var growth: Variant = GrowthScript.new(combat)
		var descriptions: Array[String] = []
		for target_rank in range(1, 4):
			_check(_fixture_choose(growth, id) and growth.rank(id) == target_rank, "%s can acquire rank %d" % [id, target_rank])
			var description: String = growth.snapshot()["upgrade_catalog"][id]
			_check(not description.is_empty() and description not in descriptions, "%s presents distinct effects for rank %d" % [id, target_rank])
			descriptions.append(description)
			_check(growth.option(id)["asset_id"] == id and growth.option(id)["kind"] == "item", id + " cards keep their matching 3D artifact identity")
		_check(not _fixture_choose(growth, id), id + " stops at rank three")

func _test_refresh_and_actual_resources() -> void:
	var combat: Variant = RulesScript.new()
	var growth: Variant = GrowthScript.new(combat)
	combat.hp = 620.0
	combat.guard = 30.0
	growth.grant_xp(70)
	_near(combat.hp, 740.0, "two levels add only 120 health to an injured player")
	_near(combat.guard, 30.0, "hero health growth does not replenish guard")
	var config_before: Dictionary = combat.config.duplicate(true)
	for i in range(5):
		growth.apply_stats()
	_near(combat.hp, 740.0, "repeated stat refresh never heals to full or reapplies health gain")
	_near(combat.guard, 30.0, "repeated stat refresh never refills guard")
	_check(combat.config == config_before, "repeated stat refresh is idempotent")
	_check(_fixture_choose(growth, "skill_attack"), "skill upgrade succeeds for an injured hero")
	_near(combat.hp, 740.0, "choosing an unrelated upgrade cannot heal the hero")
	_check(_fixture_choose(growth, "skill_block"), "guard upgrade succeeds")
	_near(combat.max_guard, 120.0, "guard upgrade adds twenty maximum guard")
	_near(combat.guard, 50.0, "guard upgrade adds only the capacity difference")
	growth.apply_stats()
	_near(combat.guard, 50.0, "refresh does not repeat the guard capacity award")
	combat.config.player.move_speed = 999.0
	combat.config.player.attack_damage = 999.0
	growth.apply_stats()
	_near(combat.config.player.move_speed, 5.0, "refresh restores untouched settings from an independent default baseline")
	_near(combat.config.player.attack_damage, 60.0, "refresh restores the selected rank rather than compounding mutated combat config")
	_near(growth.base_config.player.attack_damage, 45.0, "rank updates do not mutate the captured base configuration")
	combat.apply_incoming_damage(100000.0, false, false)
	_check(not combat.alive and combat.hp == 0.0, "actual lethal damage establishes dead-state fixture")
	growth.grant_xp(50)
	growth.apply_stats()
	_check(not combat.alive and combat.hp == 0.0 and combat.guard == 0.0, "posthumous stat refresh cannot heal or resurrect the player")
	_near(combat.max_hp, 1180.0, "posthumous growth still records the earned maximum capacity")
	combat.reset(true)
	_near(combat.hp, 1180.0, "explicit respawn refills the earned maximum health")
	_near(combat.guard, 120.0, "explicit respawn uses the upgraded guard capacity")
	# Verify upgraded echo settings affect actual rewards, including per-root caps.
	for rank in range(1, 4):
		var state: Variant = RulesScript.new()
		var ranked: Variant = GrowthScript.new(state)
		state.set_artifact_level(PIN, 1)
		state.set_artifact_level(ECHO, rank)
		ranked.apply_stats()
		state.gain_charge(10.0)
		var packet: Dictionary = state.release_charge(true)
		var first: Dictionary = state.on_conductor_visited(packet["root_id"])
		var second: Dictionary = state.on_conductor_visited(packet["root_id"])
		var third: Dictionary = state.on_conductor_visited(packet["root_id"])
		_near(first["shield_gained"], [6.0,9.0,12.0][rank - 1], "echo rank %d controls actual first-conductor reward" % rank)
		_near(second["shield_gained"], first["shield_gained"], "echo rank %d permits its second conductor" % rank)
		_near(third["shield_gained"], 0.0, "echo rank %d still enforces its per-root limit" % rank)

func _test_artifact_ranks_and_charge() -> void:
	var combat: Variant = RulesScript.new()
	var growth: Variant = GrowthScript.new(combat)
	_near(combat.gain_charge(10.0), 0.0, "automatic charge cannot be generated without a charge pin")
	_check(not combat.set_artifact_level("unknown_item", 1), "unknown artifact ID cannot be ranked")
	_check(not combat.set_artifact_level(PIN, -1) and not combat.set_artifact_level(PIN, 4), "artifact ranks outside zero through three are rejected")
	_check(combat.artifact_level(PIN) == 0 and combat.artifact_level("unknown_item") == 0, "invalid rank requests leave artifacts unowned")
	for rank in range(1, 4):
		_check(combat.set_artifact_level(PIN, rank), "charge pin accepts valid rank %d" % rank)
		growth.apply_stats()
		_near(combat.max_charge, [60.0,85.0,110.0][rank - 1], "pin rank %d updates live charge capacity" % rank)
		_near(combat.gain_charge(10000.0), combat.max_charge, "rank %d charge gain reports only room up to cap" % rank)
		_near(combat.gain_charge(5.0), 0.0, "full rank %d capacitor does not report extra charge" % rank)
		var packet: Dictionary = combat.release_charge(true)
		_near(packet["damage"], [40.0,65.25,98.0][rank - 1], "rank %d capacitor changes actual released arc damage" % rank)
		_near(combat.charge, 0.0, "successful ranked discharge consumes its stored charge")
	combat.gain_charge(4.5)
	var before := float(combat.charge)
	for invalid: float in [0.0, -20.0, INF, -INF, NAN]:
		_near(combat.gain_charge(invalid), 0.0, "invalid automatic charge request is rejected")
	_near(combat.charge, before, "invalid charge requests preserve existing finite charge")
	_near(combat.gain_charge(1000.0), 105.5, "partial capacitor reports only the remaining capacity gained")
	combat.set_artifact_level(PIN, 1)
	growth.apply_stats()
	_near(combat.charge, 60.0, "lowering charge capacity clamps stored energy to the new cap")
	combat.set_artifact_level(PIN, 3)
	growth.apply_stats()
	combat.equip_artifact(PIN)
	_check(combat.artifact_level(PIN) == 3, "legacy equip call cannot downgrade an existing artifact rank")
	combat.set_artifact_level(ORBIT, 2)
	combat.set_artifact_level(SPRITE, 3)
	combat.set_artifact_level(RING, 2)
	combat.set_artifact_level(ECHO, 1)
	growth.apply_stats()
	var ranks: Dictionary = combat.artifact_levels()
	var copy: Dictionary = combat.artifact_levels()
	copy[PIN] = 0
	_check(combat.artifact_level(PIN) == 3, "artifact rank snapshots are defensive copies")
	combat.apply_incoming_damage(100000.0, false, false)
	_near(combat.gain_charge(50.0), 0.0, "dead players cannot gain automatic charge")
	_near(combat.charge, 0.0, "death leaves charge empty")
	combat.reset(true)
	_check(combat.alive and combat.artifact_levels() == ranks, "respawn preserves exact ranks of all five artifacts")
	_near(combat.charge, 0.0, "respawn preserves ranks but does not restore spent charge")
	_near(combat.gain_charge(2.0), 2.0, "automatic charge works again after explicit respawn")
	_check(combat.set_artifact_level(PIN, 0), "rank zero removes an artifact")
	_check(not combat.has_artifact(PIN) and combat.artifact_level(PIN) == 0, "rank-zero removal updates presence and rank together")
	_near(combat.charge, 0.0, "removing charge pin clears stored charge")
	_near(combat.gain_charge(4.0), 0.0, "remaining passive artifacts cannot bypass the pin requirement")
	combat.reset(false)
	_check(combat.artifact_levels().is_empty(), "full match reset clears owned artifact ranks")
