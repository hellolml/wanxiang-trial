extends SceneTree
## Real scene, real growth offers, real HUD signals; recurring simulation is controlled here.
const MainScene = preload("res://scenes/main.tscn")
const ITEMS: Array[String] = ["artifact_charge_pin", "artifact_conduction_ring", "artifact_echo_coil"]
var checks := 0
var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)

func _near(actual: float, expected: float, message: String) -> void:
	_check(absf(actual - expected) < 0.0001, "%s (actual=%s expected=%s)" % [message, actual, expected])

func _button_in(node: Node) -> Button:
	if node is Button:
		return node as Button
	for child in node.get_children():
		var found := _button_in(child)
		if found != null:
			return found
	return null

func _offered_button(arena: Node3D, id: String) -> Button:
	for card in arena.hud._choice_cards.get_children():
		if str(card.get_meta("upgrade_id", "")) == id:
			return _button_in(card)
	return null

func _has_upgrade(arena: Node3D, ids: Array) -> bool:
	for id in ids:
		if arena.growth.rank(id) >= 2:
			return true
	return false

func _choose_offered(arena: Node3D, id: String) -> bool:
	var button := _offered_button(arena, id)
	_check(id in arena.growth.offered and button != null, "selection uses one of the actual displayed offers")
	if button == null or id not in arena.growth.offered:
		return false
	var pending_before: int = arena.pending_rewards.size()
	var rank_before: int = arena.growth.rank(id)
	button.pressed.emit()
	_check(arena.pending_rewards.size() == pending_before - 1 and arena.growth.rank(id) == rank_before + 1, "real upgrade button spends exactly one queued level and raises its own rank")
	if not arena.pending_rewards.is_empty():
		_check(arena.choosing and not arena.is_simulating() and arena.hud.is_modal_open(), "next queued offer opens synchronously without a live simulation gap")
		var elapsed_before: float = arena.elapsed
		arena._physics_process(0.5)
		_near(arena.elapsed, elapsed_before, "simulation stays paused between queued choices")
	return true

func _drain_choices(arena: Node3D) -> void:
	var remaining_safety := 20
	while not arena.pending_rewards.is_empty() and remaining_safety > 0:
		remaining_safety -= 1
		if not arena.choosing:
			arena._physics_process(0.0)
		if arena.growth.offered.is_empty():
			_check(false, "pending level has an actionable offer")
			break
		var chosen: String = arena.growth.offered[0]
		for id: String in arena.growth.offered:
			if id in arena.growth.ITEM_IDS and arena.growth.rank(id) == 1 and not _has_upgrade(arena, arena.growth.ITEM_IDS):
				chosen = id
				break
			if id in arena.growth.SKILL_IDS and arena.growth.rank(id) == 1 and not _has_upgrade(arena, arena.growth.SKILL_IDS):
				chosen = id
				break
		if not _choose_offered(arena, chosen):
			break
	_check(arena.pending_rewards.is_empty() and arena.growth.offered.is_empty() and not arena.choosing, "growth queue finishes without stuck or duplicated offers")

func _run() -> void:
	var arena: Variant = MainScene.instantiate()
	root.add_child(arena)
	arena.set_physics_process(false)
	arena.set_process(false)
	arena.player.set_physics_process(false)
	arena.pan_skills.set_physics_process(false)
	arena.passive_items.set_physics_process(false)
	arena.rng.seed = 80421
	await physics_frame
	await physics_frame
	_check(arena.player != null and arena.hud != null and arena.growth != null, "real scene initializes player, growth and HUD")
	_check(not arena.is_simulating(), "intro blocks simulation")
	_check(arena.player.rules.snapshot()["artifacts"].is_empty(), "automatic passives start unequipped")
	arena.hud._start()
	_check(not arena.running and is_instance_valid(arena.hero_selector), "mode selection opens character page")
	arena.hero_selector.overlay.find_child("Choose_pan",true,false).pressed.emit()
	_check(arena.is_simulating() and not arena.hud.is_modal_open(), "intro starts simulation through its real signal")
	# Let the committed selector's queue_free complete before testing another modal.
	await process_frame
	arena.bots_active = false

	# Death before any offer preserves all three earned level rewards.
	var initial_max_hp: float = arena.player.rules.max_hp
	arena.grant_xp(120)
	_check(arena.level == 4 and arena.pending_rewards.size() == 3, "120 XP queues three level rewards without spending them on display")
	_near(arena.player.rules.max_hp, initial_max_hp + 180.0, "three hero levels immediately grant 180 maximum health")
	_near(arena.growth.damage_multiplier(), 1.12, "hero level four grants twelve percent outgoing damage")
	var fatal: Dictionary = arena.player.receive_hit(20000.0, Vector3(0, 0, -5))
	arena._handle_player_hit(fatal)
	arena._physics_process(0.5)
	_check(not arena.player.rules.alive and not arena.choosing, "reward selection waits while player is dead")
	_check(arena.pending_rewards.size() == 3 and arena.growth.offered.is_empty(), "death neither spends rewards nor generates a hidden offer")
	arena._physics_process(2.6)
	_check(arena.player.rules.alive and arena.choosing, "respawn restores life and opens queued choice")
	_check(arena.level == 4 and arena.xp == 120 and arena.pending_rewards.size() == 3, "respawn and showing a card preserve XP and all unspent choices")
	_near(arena.player.rules.max_hp, initial_max_hp + 180.0, "respawn retains automatic hero health growth")
	_check(arena.growth.offered.size() == 3 and arena.hud._choice_cards.get_child_count() == 3, "level reward presents three actual choices")
	var offered_before: Array = arena.growth.offered.duplicate()
	arena.hud.upgrade_selected.emit("not_an_offered_upgrade")
	_check(arena.choosing and arena.pending_rewards.size() == 3 and arena.growth.offered == offered_before, "invalid signal cannot spend or reroll an offer")
	arena.hud.help_toggled.emit()
	_check(not arena.help_open and arena.choosing, "help cannot replace an active growth decision")
	var paused_elapsed: float = arena.elapsed
	arena._physics_process(1.0)
	_near(arena.elapsed, paused_elapsed, "growth modal freezes simulation time")

	# The only owned item must also appear in the next genuine offer. A queued
	# event from its old button must not consume that new same-id offer.
	var starter := "artifact_orbit_blades"
	var old_button := _offered_button(arena, starter)
	_check(starter in arena.growth.offered and old_button != null, "starter orbit item is available through a real card")
	if old_button != null:
		_choose_offered(arena, starter)
		_check(starter in arena.growth.offered, "next real offer includes the same item's first strengthening")
		var pending_after_first: int = arena.pending_rewards.size()
		var chosen_after_first: int = arena.growth.choices_taken
		var rank_after_first: int = arena.growth.rank(starter)
		old_button.pressed.emit()
		_check(arena.pending_rewards.size() == pending_after_first and arena.growth.choices_taken == chosen_after_first and arena.growth.rank(starter) == rank_after_first, "late old-card pressed event cannot consume the next same-id offer")
		if starter in arena.growth.offered:
			_choose_offered(arena, starter)
	_drain_choices(arena)
	_check(arena.growth.choices_taken == 3 and arena.is_simulating() and not arena.hud.is_modal_open(), "three original choices complete through real HUD signals")
	_check(_has_upgrade(arena, arena.growth.ITEM_IDS) and _has_upgrade(arena, arena.growth.SKILL_IDS), "real offers can strengthen both an item and a skill")
	var completed_choice_count: int = arena.growth.choices_taken
	arena.hud.upgrade_selected.emit(starter)
	_check(arena.growth.choices_taken == completed_choice_count and arena.pending_rewards.is_empty(), "duplicate selection after queue ends cannot grant another rank")

	# Help and later respawn preserve every selected rank and derived capacity.
	var item_levels: Dictionary = arena.player.rules.artifact_levels().duplicate()
	var skill_levels: Dictionary = arena.growth.skill_levels.duplicate()
	var progressed_hp: float = arena.player.rules.max_hp
	var progressed_guard: float = arena.player.rules.max_guard
	arena.player.attack_held = true
	arena.player.blocking = true
	arena.hud.help_toggled.emit()
	paused_elapsed = arena.elapsed
	arena._physics_process(1.0)
	_check(not arena.is_simulating() and arena.menu_open and arena.hub.page=="pause", "menu signal opens pause page and pauses gameplay")
	_check(not arena.player.attack_held and not arena.player.blocking, "help clears held combat input")
	_near(arena.elapsed, paused_elapsed, "help cannot advance simulation time")
	_check(arena.player.rules.artifact_levels() == item_levels and arena.growth.skill_levels == skill_levels, "help preserves item and skill ranks")
	arena.hud.help_toggled.emit()
	_check(arena.is_simulating(), "closing help resumes gameplay")
	fatal = arena.player.receive_hit(20000.0, Vector3(0, 0, -5))
	arena._handle_player_hit(fatal)
	arena._physics_process(3.1)
	_check(arena.player.rules.alive and arena.player.rules.artifact_levels() == item_levels and arena.growth.skill_levels == skill_levels, "later respawn preserves selected item and skill ranks")
	_near(arena.player.rules.max_hp, progressed_hp, "later respawn retains derived maximum health")
	_near(arena.player.rules.max_guard, progressed_guard, "later respawn retains derived guard capacity")
	arena.growth.apply_stats()
	_near(arena.player.rules.max_hp, progressed_hp, "refreshing stats cannot stack hero health a second time")

	# Fix the original three artifacts at rank one for their geometric regression.
	# The actor still has its earned level-four 1.12 outgoing damage multiplier.
	for id: String in ITEMS:
		arena.player.rules.set_artifact_level(id, 1)
	arena.growth.apply_stats()
	arena.player.position = Vector3(0, 0, 4)
	arena.player.aim = Vector3.FORWARD
	arena.player.blocking = true
	var blocked: Dictionary = arena.player.receive_hit(55.0, Vector3(0, 0, -5))
	arena._handle_player_hit(blocked)
	_near(arena.player.rules.charge, 55.0, "real block produces 55 electricity")
	_check(arena.place_totem(Vector3(0, 0, 1)), "first conductor deploys on valid ground")
	_check(arena.place_totem(Vector3(0, 0, -1)), "second conductor deploys on valid ground")
	await physics_frame
	var enemy: Dictionary = arena.enemy_records[0]
	var enemy_hp: float = enemy["hp"]
	var stamina: float = arena.player.rules.guard
	arena.player.stop_block()
	_near(enemy_hp - float(enemy["hp"]), 26.88, "37.5 arc takes two 0.8 hops and exactly one hero-level 1.12 multiplier")
	_check(arena.conductor_visits == 2 and arena.arc_hits == 1, "route visits both conductors once and terminates at enemy")
	_near(arena.player.rules.shield, 12.0, "rank-one echo awards twelve temporary shield")
	_near(arena.player.rules.guard, stamina, "world echo never restores guard stamina")
	_near(arena.player.rules.charge, 0.0, "successful discharge consumes charge")
	arena.player.stop_block()
	_near(float(enemy["hp"]), enemy_hp - 26.88, "repeated stop-block cannot repeat world damage")

	arena.player.position = Vector3(-3.5, 0, 1)
	_check(not arena.place_totem(Vector3(-5, 0, 1)), "deployment inside wall is rejected")
	_check(not arena.place_totem(Vector3(-6.5, 0, 1)), "deployment behind wall is rejected by line of sight")
	arena.player.position = Vector3(0, 0, -0.5)
	_check(not arena.place_totem(Vector3(0, 0, -3.5)), "deployment on live enemy is rejected")
	_check(arena.totems.size() == 2, "invalid placements preserve existing conductors")
	var removed_id: String = arena.totems[1]["id"]
	arena._destroy_totem(arena.totems[1])
	var candidate_ids: Array = []
	for candidate: Dictionary in arena._candidates():
		candidate_ids.append(candidate["id"])
	_check(removed_id not in candidate_ids, "destroyed conductor immediately leaves targeting")
	arena._update_totems(0.0)
	_check(arena.totems.size() == 1, "destroyed conductor record is cleaned up")
	arena._damage_enemy(enemy, 10000.0)
	var kills_after: int = arena.kills
	var xp_after: int = arena.xp
	var orbs_after: int = arena.orbs.size()
	arena._damage_enemy(enemy, 10000.0)
	_check(arena.kills == kills_after and arena.xp == xp_after and arena.orbs.size() == orbs_after, "duplicate damage cannot repeat kill, experience or pickup rewards")

	# Earn remaining levels and spend actual offers. Only the kill counter is
	# placed at the finish-line boundary; no unoffered upgrade is manufactured.
	arena.kills = 5
	arena._physics_process(0.016)
	_check(not arena.completed and arena.level < 8, "five kills cannot finish below hero level eight")
	arena.kills = 4
	arena.grant_xp(arena.growth.threshold(8) - arena.xp)
	arena._physics_process(0.016)
	_check(arena.level == 8 and arena.choosing, "level eight queues genuine growth choices before completion")
	_drain_choices(arena)
	arena._physics_process(0.016)
	_check(not arena.completed and arena.is_simulating(), "level eight and upgrades cannot finish before the fifth kill")
	_check(_has_upgrade(arena, arena.growth.ITEM_IDS) and _has_upgrade(arena, arena.growth.SKILL_IDS), "completion fixture earned an item and skill of at least rank two")
	arena.kills = 5
	# Isolate the two rank requirements without ticking this temporary predicate
	# fixture or manufacturing a choice. Restore the legitimately earned ranks.
	var earned_items: Dictionary = arena.player.rules.artifact_levels().duplicate()
	for id: String in arena.growth.ITEM_IDS:
		arena.player.rules.set_artifact_level(id, mini(1, arena.growth.rank(id)))
	_check(not arena._growth_objective_complete(), "an upgraded item is required even when hero level, kills and skill rank qualify")
	for id: String in arena.growth.ITEM_IDS:
		arena.player.rules.set_artifact_level(id, int(earned_items.get(id, 0)))
	var earned_skills: Dictionary = arena.growth.skill_levels.duplicate()
	for id: String in arena.growth.SKILL_IDS:
		arena.growth.skill_levels[id] = 1
	_check(not arena._growth_objective_complete(), "an upgraded skill is required even when hero level, kills and item rank qualify")
	arena.growth.skill_levels = earned_skills
	_check(arena._growth_objective_complete(), "the fixture already meets every growth objective before the fatal hit")
	# A same-tick death must not open a modal that freezes its own respawn timer.
	fatal = arena.player.receive_hit(20000.0, Vector3(0, 0, -5))
	arena._handle_player_hit(fatal)
	var ending_elapsed: float = arena.elapsed
	arena._physics_process(0.5)
	_check(not arena.player.rules.alive and not arena.completed and not arena.trial_finished and not arena.hud.is_modal_open() and arena.is_simulating(), "meeting the goal while dead defers summary and leaves respawn simulation running")
	_near(arena.death_timer, 2.5, "pending completion cannot freeze the three-second respawn countdown")
	_near(arena.elapsed, ending_elapsed + 0.5, "simulation time continues while a qualified dead player waits to respawn")
	arena._physics_process(2.6)
	_check(arena.player.rules.alive and arena.death_timer < 0.0, "qualified player finishes respawning before the summary opens")
	_check(arena.completed and arena.trial_finished and not arena.is_simulating() and arena.hud.is_modal_open(), "level eight, five kills and both rank requirements open the summary after respawn")
	arena.hud._continue_training()
	_check(not arena.completed and arena.is_simulating(), "summary continue returns to live free training")
	_check(not arena.hud.is_modal_open(), "continuing closes the summary")
	arena._physics_process(0.016)
	_check(arena.is_simulating() and not arena.completed and not arena.hud.is_modal_open(), "completed growth objective cannot reopen next tick")
	arena.hud.training_toggled.emit()
	_check(arena.is_simulating(), "toggling guard shooting does not pause free-training movement")

	for audio_player: AudioStreamPlayer in arena.sfx.values():
		audio_player.stop()
	await create_timer(0.2).timeout
	arena.free()
	await create_timer(0.2).timeout
	if failures.is_empty():
		print("ARENA FLOW TESTS PASS: %d assertions" % checks)
		quit(0)
	else:
		for failure: String in failures:
			printerr("FAIL: " + failure)
		printerr("ARENA FLOW TESTS FAIL: %d failures / %d assertions" % [failures.size(), checks])
		quit(1)
