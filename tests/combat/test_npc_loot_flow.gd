extends SceneTree
## Real scene integration. AI, player, passives and loot advance only when a test requests it.
const Catalog := preload("res://combat/wanxiang_catalog.gd")
const MainScene := preload("res://scenes/main.tscn")
const SHARD_PATH := "res://assets/models/brawler/pickup_spirit_shard.glb"
const ORBIT := "artifact_orbit_blades"
const SPRITE := "artifact_storm_sprite"
const ECHO := "artifact_echo_coil"
const PICKUP_POINT := Vector3(0, 0, 18)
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

func _ground_xp(arena: Node3D) -> int:
	var total := 0
	for orb: Dictionary in arena.orbs:
		total += int(orb["value"])
	return total

func _has_mesh(node: Node) -> bool:
	if node is MeshInstance3D and node.mesh != null:
		return true
	for child in node.get_children():
		if _has_mesh(child):
			return true
	return false

func _integrated_item(arena: Node3D, id: String) -> bool:
	if id in Catalog.NEW_ITEMS:
		return arena.player.rules.artifact_level(id) == arena.growth.rank(id) and arena.player.rules.has_artifact(id)
	var state: Dictionary = arena.passive_items.snapshot()
	if id == ORBIT:
		return state["orbit_models_ready"] and int(state["blade_count"]) == arena.growth.rank(id) + 2
	if id == SPRITE:
		return state["sprite_model_ready"] and int(state["sprite_count"]) == 1
	if not arena.artifact_display.equipment.has(id):
		return false
	var model: Node3D = arena.artifact_display.equipment[id]
	return model.get_parent() == arena.player.visual and model.scene_file_path == Catalog.model_path(id) and _has_mesh(model)

func _pickup_copy(arena: Node3D, id: String) -> void:
	arena.player.position = PICKUP_POINT
	var pending_before: int = arena.pending_rewards.size()
	var choices_before: int = arena.growth.choices_taken
	var rank_before: int = arena.growth.rank(id)
	var xp_before: int = arena.xp
	_check(arena.loot_pickups.spawn_item(PICKUP_POINT, id), "real loot model spawns for " + id)
	arena.loot_pickups._physics_process(0.51)
	_check(arena.growth.rank(id) == mini(3, rank_before + 1), "ground pickup applies the real growth rank for " + id)
	_check(arena.loot_pickups.drops.is_empty(), "successful pickup retires its ground model for " + id)
	_check(arena.growth.choices_taken == choices_before and arena.pending_rewards.size() >= pending_before, "ground pickup spends no pending level reward or selected-choice count for " + id)
	_check(arena.xp == xp_before + (30 if rank_before == 3 else 0), "only a full-rank copy converts to thirty XP for " + id)
	_check(_integrated_item(arena, id), "picked item integrates its worn model, autonomous model or modifier rank for " + id)

func _drain_choices(arena: Node3D) -> void:
	var safety := 20
	while not arena.pending_rewards.is_empty() and safety > 0:
		safety -= 1
		if not arena.choosing:
			arena._show_next_upgrade()
		if arena.growth.offered.is_empty():
			_check(false, "a pending level has a real selectable upgrade")
			break
		var chosen: String = arena.growth.offered[0]
		for id: String in arena.growth.offered:
			if id in arena.growth.SKILL_IDS:
				chosen = id
				break
		arena.hud._select_upgrade(chosen)
	_check(arena.pending_rewards.is_empty() and not arena.choosing, "genuine HUD choices finish the queue before the next scenario")

func _run() -> void:
	var arena: Variant = MainScene.instantiate()
	root.add_child(arena)
	arena.set_physics_process(false)
	arena.set_process(false)
	for component: Node in [arena.player, arena.pan_skills, arena.passive_items, arena.loot_pickups, arena.artifact_display, arena.combat_vfx, arena.wanxiang]:
		component.set_physics_process(false)
	var npcs: Array[Dictionary] = []
	for enemy: Dictionary in arena.enemy_records:
		if enemy.get("kind", "") == "npc":
			enemy["node"].set_physics_process(false)
			npcs.append(enemy)
	await physics_frame
	await physics_frame
	_check(npcs.size() == 4 and arena.loot_pickups != null, "main scene initializes four NPCs and its connected loot component")
	var kinds: Dictionary = {}
	for record in npcs:
		var npc: Node3D = record["node"]
		var kind: String = record["npc_kind"]
		kinds[kind] = int(kinds.get(kind, 0)) + 1
		_check(npc.visual.get_child_count() > 0 and npc.visual.get_child(0).scene_file_path == "res://assets/models/refined/npc_courtyard_%s.glb" % kind and _has_mesh(npc.visual.get_child(0)), "spawned %s has its real authored GLB" % record["id"])
		var animations: Array[String] = []
		if npc.animation != null:
			for key: String in npc.animation.get_animation_list():
				animations.append(key.replace("|", "/").get_file().to_lower())
		_check(["idle", "run", "attack", "death"].all(func(motion: String) -> bool: return motion in animations), "spawned %s includes playable idle/run/attack/death animations" % record["id"])
	_check(kinds.get("scout", 0) == 2 and kinds.get("gunner", 0) == 2, "the real roster contains two scouts and two gunners")
	_check(arena.orbs.size() == 10 and _ground_xp(arena) == 200, "the original ten twenty-XP ground rewards are retained")
	for orb: Dictionary in arena.orbs:
		_check(orb["visual"].scene_file_path == SHARD_PATH and _has_mesh(orb["visual"]), "initial XP uses an authored spirit-shard GLB, not a placeholder prism")
	_check(not arena.is_simulating(), "intro still gates the real scene")
	arena.hud._start()
	_check(is_instance_valid(arena.hero_selector), "start enters the current character selection screen")
	arena.hero_selector.choose("pan")
	await process_frame
	_check(arena.is_simulating(), "real HUD start signal activates the scene")
	arena.bots_active = false

	var victim: Dictionary = npcs[0]
	var before_kills: int = arena.kills
	var before_xp: int = arena.xp
	var before_ground := _ground_xp(arena)
	arena._damage_enemy(victim, 10000.0)
	_check(not victim["alive"] and victim["node"].snapshot()["state"] == "dead", "real NPC damage enters its death lifecycle")
	_check(arena.kills == before_kills + 1 and arena.xp == before_xp + 35, "one NPC kill grants one kill and thirty-five immediate XP")
	_check(_ground_xp(arena) == before_ground + 10 and arena.orbs.back()["visual"].scene_file_path == SHARD_PATH, "NPC death also leaves ten XP in a genuine ground crystal")
	_check(arena.loot_pickups.snapshot()["items"] == 1, "every NPC kill guarantees one unclaimed item reward")
	var drop: Dictionary = arena.loot_pickups.drops[0]
	var first_id: String = drop["id"]
	_check(first_id in arena.loot_pickups.pool(victim["npc_kind"]) and drop["model"].scene_file_path == Catalog.model_path(first_id), "NPC pool result selects that item's distinct floating model")
	var earned_pending: int = arena.pending_rewards.size()
	_check(earned_pending == 1 and arena.growth.choices_taken == 0, "kill XP has queued its separate level reward")
	arena._damage_enemy(victim, 10000.0)
	_check(arena.kills == before_kills + 1 and arena.xp == before_xp + 35 and _ground_xp(arena) == before_ground + 10 and arena.loot_pickups.snapshot()["items"] == 1, "repeated fatal damage in the same life cannot duplicate any reward")
	arena.player.position = drop["position"]
	arena.loot_pickups._physics_process(0.49)
	_check(arena.growth.rank(first_id) == 0 and arena.loot_pickups.drops.size() == 1, "a melee kill still displays its model throughout birth protection")
	arena.loot_pickups._physics_process(0.02)
	_check(arena.growth.rank(first_id) == 1 and arena.loot_pickups.drops.is_empty(), "the real ground pickup unlocks an unowned item at level one")
	_check(_integrated_item(arena, first_id), "the NPC reward immediately integrates the matching model or modifier rank")
	_check(arena.pending_rewards.size() == earned_pending and arena.growth.choices_taken == 0, "NPC item pickup preserves the queued level selection")

	# Exercise the five visible attachments and nineteen modifier modules through real pickups.
	for id: String in arena.growth.ITEM_IDS:
		if arena.growth.rank(id) == 0:
			_pickup_copy(arena, id)
	_check(arena.passive_items.snapshot()["orbit_models_ready"] and arena.passive_items.snapshot()["sprite_model_ready"] and arena.artifact_display.equipment.size() == 3, "all five real items coexist as two autonomous models and three worn attachments")
	_pickup_copy(arena, first_id)
	_check(arena.growth.rank(first_id) == 2, "second ground copy strengthens the selected artifact to level two")
	_pickup_copy(arena, first_id)
	_check(arena.growth.rank(first_id) == 3, "third ground copy strengthens the selected artifact to level three")
	_pickup_copy(arena, first_id)
	_check(arena.xp == 65 and arena.pending_rewards.size() == earned_pending and arena.growth.choices_taken == 0, "full-rank conversion yields thirty XP while leaving the original level choice unspent")

	# Host pause/death gates are tested through real HUD and damage signals.
	arena._show_next_upgrade()
	var offered: Array = arena.growth.offered.duplicate()
	var echo_rank: int = arena.growth.rank(ECHO)
	before_xp = arena.xp
	arena.loot_pickups.spawn_item(PICKUP_POINT, ECHO)
	arena.loot_pickups._physics_process(10.0)
	_check(arena.choosing and arena.hud.is_modal_open() and arena.loot_pickups.drops.size() == 1 and arena.growth.rank(ECHO) == echo_rank and arena.xp == before_xp, "growth selection keeps nearby ground loot unclaimed")
	_check(arena.growth.offered == offered and arena.pending_rewards.size() == earned_pending and arena.growth.choices_taken == 0, "waiting beside loot cannot consume or reroll the visible level offers")
	_check(not arena.acquire_drop(ECHO).get("success", false), "the real host also rejects a direct acquisition while choosing")
	_drain_choices(arena)
	var choices_after_ui: int = arena.growth.choices_taken
	arena.hud.help_toggled.emit()
	arena.loot_pickups._physics_process(10.0)
	_check(arena.menu_open and arena.hub.page == "pause" and not arena.is_simulating() and arena.loot_pickups.drops.size() == 1 and arena.growth.rank(ECHO) == echo_rank, "real pause menu blocks nearby item collection")
	_check(not arena.acquire_drop(ECHO).get("success", false), "the host rejects direct acquisition during the pause menu")
	arena.hud.help_toggled.emit()
	var fatal: Dictionary = arena.player.receive_hit(20000.0, Vector3(0, 0, 17))
	arena._handle_player_hit(fatal)
	arena.loot_pickups._physics_process(100.0)
	_check(not arena.player.rules.alive and arena.loot_pickups.drops.size() == 1 and arena.growth.rank(ECHO) == echo_rank, "death leaves the floating ground item available without a lifetime timeout")
	_check(not arena.acquire_drop(ECHO).get("success", false), "the host rejects direct acquisition while dead")
	arena._physics_process(3.1)
	_check(arena.player.rules.alive and arena.death_timer < 0 and arena.loot_pickups.drops.size() == 1, "real respawn preserves the unclaimed ground item")
	arena.player.position = arena.loot_pickups.drops[0]["position"]
	before_xp = arena.xp
	arena.loot_pickups._physics_process(0.02)
	_check(arena.loot_pickups.drops.is_empty() and arena.growth.rank(ECHO) == mini(3, echo_rank + 1) and arena.xp == before_xp + (30 if echo_rank == 3 else 0), "returning after respawn successfully collects that same item")
	_check(arena.growth.choices_taken == choices_after_ui, "post-respawn pickup still cannot spend a level choice")
	_drain_choices(arena)

	# Advance only the defeated NPC's timer; the other controllers stay frozen.
	arena.bots_active = true
	victim["node"]._physics_process(7.99)
	_check(not victim["alive"], "defeated NPC remains dead until its eight-second respawn interval")
	victim["node"]._physics_process(0.02)
	_check(victim["alive"] and victim["hp"] == victim["max_hp"] and victim["node"].snapshot()["respawns"] == 1, "the real NPC returns with full health after eight simulation seconds")
	before_xp = arena.xp
	before_kills = arena.kills
	before_ground = _ground_xp(arena)
	arena._damage_enemy(victim, 10000.0)
	_check(arena.kills == before_kills + 1 and arena.xp == before_xp + 35 and _ground_xp(arena) == before_ground + 10 and arena.loot_pickups.snapshot()["items"] == 1, "a new NPC life can legitimately produce its own next kill rewards")

	# Exercise the gunner's actual windup -> arena bullet -> hero damage route.
	var gunner: Node3D
	for record in npcs:
		if record["npc_kind"] == "gunner":
			gunner = record["node"]
			break
	arena.player.position = PICKUP_POINT
	arena.player.blocking = false
	# Isolate authored projectile HP damage from shields generated by acquired modifiers.
	arena.player.rules.shield = 0.0
	gunner.position = Vector3(0, 0, 12)
	await physics_frame
	await physics_frame
	_check(arena._clear_path(gunner.position, arena.player.position) and arena.bullets.is_empty(), "projectile scenario has a clear arena lane and no unrelated bullets")
	gunner._physics_process(0.01)
	_check(gunner.snapshot()["windup"] > 0.0, "real gunner starts its warned ranged attack at six meters")
	gunner._physics_process(0.51)
	_check(arena.bullets.size() == 1, "completing the actual NPC windup creates one arena projectile")
	if not arena.bullets.is_empty():
		var bullet: Dictionary = arena.bullets[0]
		_near(float(bullet["damage"]), 18.0, "NPC projectile carries its distinct eighteen damage")
		_near(float(bullet["speed"]), 5.0, "NPC projectile carries its distinct five-meter-per-second speed")
		var origin: Vector3 = bullet["node"].position
		var hp_before: float = arena.player.rules.hp
		arena._update_projectiles(0.2)
		_check(arena.bullets.size() == 1, "projectile remains in flight before reaching the hero")
		_near(bullet["node"].position.distance_to(origin), 1.0, "real projectile travels one meter in 0.2 seconds")
		arena._update_projectiles(1.0)
		_near(hp_before - arena.player.rules.hp, 18.0, "real NPC projectile applies exactly eighteen damage to the hero")
		_check(arena.bullets.is_empty(), "hero impact consumes the projectile once")

	for audio_player: AudioStreamPlayer in arena.sfx.values():
		audio_player.stop()
	await create_timer(0.2).timeout
	arena.free()
	await create_timer(0.2).timeout
	if failures.is_empty():
		print("NPC LOOT FLOW TESTS PASS: %d assertions" % checks)
		quit(0)
	else:
		for failure: String in failures:
			printerr("FAIL: " + failure)
		printerr("NPC LOOT FLOW TESTS FAIL: %d failures / %d assertions" % [failures.size(), checks])
		quit(1)
