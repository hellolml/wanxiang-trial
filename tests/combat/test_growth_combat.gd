extends SceneTree
## Upgraded numbers must reach the real actor, collision queries, skills and damage path.
const Growth = preload("res://combat/growth_rules.gd")
class ControlledArena:
	extends "res://arena.gd"
	var cursor := Vector3(0, 0, 2)
	func mouse_ground_point() -> Vector3:
		return cursor
var arena: Variant
var target: Dictionary
var checks := 0
var failures: Array[String] = []
func _initialize() -> void:
	_run.call_deferred()
func check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)
func near(actual: float, expected: float, message: String) -> void:
	check(absf(actual-expected)<0.002, "%s: %.3f vs %.3f" % [message,actual,expected])
func prepare(position := Vector3(0,0,2)) -> void:
	arena.player.rules.initialize()
	arena.growth = Growth.new(arena.player.rules)
	arena.level = 1
	arena.xp = 0
	arena.pending_rewards.clear()
	arena.choosing = false
	arena.help_open = false
	arena.completed = false
	arena.player.respawn()
	arena.pan_skills.reset()
	arena.passive_items.reset()
	arena.combat_vfx.reset()
	arena.player.position = Vector3(0,0,6)
	arena.player.aim = Vector3.FORWARD
	arena.cursor = position
	arena.player.attack_held = false
	arena.hud._choice.hide()
	for record in arena.totems:
		if is_instance_valid(record["node"]):
			record["node"].queue_free()
	arena.totems.clear()
	for enemy in arena.enemy_records:
		enemy["alive"] = false
		enemy["node"].visible = false
	target = arena.enemy_records[0]
	target["alive"] = true
	target["node"].visible = true
	target["node"].position = position
	target["position"] = position
	target["hp"] = 10000.0
func rank_up(id: String, rank: int) -> void:
	while arena.growth.rank(id) < rank:
		arena.growth.offered.assign([id])
		check(arena.growth.choose(id), "controlled earned reward upgrades " + id)
func ticks(seconds: float) -> void:
	var remain := seconds
	while remain > 0.00001:
		var step := minf(remain,1.0/60.0)
		arena.pan_skills._physics_process(step)
		remain -= step
func _run() -> void:
	arena = ControlledArena.new()
	root.add_child(arena)
	arena.set_process(false)
	arena.set_physics_process(false)
	arena.player.set_physics_process(false)
	arena.pan_skills.set_physics_process(false)
	arena.passive_items.set_physics_process(false)
	arena.combat_vfx.set_physics_process(false)
	arena.start_game()
	arena.bots_active = false
	await physics_frame
	await physics_frame
	prepare()
	arena.grant_xp(120)
	near(arena.player.rules.max_hp,1180,"level four increases real actor health ceiling")
	arena._damage_enemy(target,100)
	near(target["hp"],9888,"all world damage receives character bonus exactly once")
	prepare()
	rank_up("skill_shield_throw",3)
	check(arena.pan_skills.cast_shield(),"level three shield casts")
	near(arena.pan_skills.shield_throw_cd,4.4,"upgraded shield cooldown applied")
	near(arena.pan_skills._shield["settings"]["shield_throw_range"],10,"upgraded flight range applied")
	ticks(1.6)
	near(target["hp"],9876,"upgraded shield deals 62 on each leg")
	prepare()
	check(arena.pan_skills.cast_shield(),"baseline shield casts before upgrade")
	rank_up("skill_shield_throw",3)
	near(arena.pan_skills._shield["settings"]["shield_throw_range"],8,"in-flight shield retains cast-time range")
	ticks(1.6)
	near(target["hp"],9928,"in-flight shield retains cast-time damage")
	prepare(Vector3(3.8,0,2))
	arena.cursor = Vector3(0,0,2)
	rank_up("skill_storm",3)
	check(arena.pan_skills.cast_storm(),"level three storm casts")
	near(arena.pan_skills.storm_cd,10,"storm upgrade reduces cooldown")
	check(arena.pan_skills._storms[0]["settings"]["storm_pulses"]==5,"storm upgrade schedules five pulses")
	ticks(4.3)
	near(target["hp"],9800,"wider level three storm hits at 3.8m exactly five times")
	check(arena.pan_skills._storms.is_empty(),"upgraded storm finishes and clears")
	prepare()
	check(arena.pan_skills.cast_storm(),"baseline storm casts before upgrade")
	rank_up("skill_storm",3)
	ticks(4.3)
	near(target["hp"],9928,"existing storm retains three baseline pulses during an upgrade")
	prepare(Vector3(0,0,3.4))
	rank_up("skill_attack",3)
	arena.player.try_attack()
	near(target["hp"],9922,"upgraded melee reaches 2.6m and deals 78")
	near(arena.player.attack_cd,0.46,"upgraded melee interval applied")
	prepare()
	rank_up("skill_block",3)
	arena.player.blocking = true
	arena.player.block_time = 0.5
	var hit: Dictionary = arena.player.receive_hit(20,arena.player.position+Vector3(sin(deg_to_rad(75)),0,-cos(deg_to_rad(75)))*4)
	near(hit["blocked"],20,"upgraded block covers 75 degrees off centre")
	check(hit["perfect_block"],"upgraded perfect window covers half a second")
	near(arena.player.rules.guard,120,"upgraded guard starts with 140 stamina")
	prepare(Vector3(0,0,5.2))
	rank_up("skill_dash",3)
	arena.player.try_dash()
	arena.check_dash_hits(arena.player)
	arena.check_dash_hits(arena.player)
	near(target["hp"],9900,"upgraded dash deals 100 only once per enemy")
	near(arena.player.dash_cd,2.4,"upgraded dash cooldown applied")
	prepare(Vector3(0,0,-3.5))
	rank_up("skill_totem",3)
	arena.player.position = Vector3(0,0,4)
	for position in [Vector3(0,0,5),Vector3(0,0,3),Vector3(0,0,1),Vector3(0,0,-1)]:
		arena.cursor = position
		arena.player.totem_cd = 0
		arena.player.try_totem()
		near(arena.player.totem_cd,2.2,"upgraded totem cooldown applied")
	check(arena.totems.size()==4,"upgraded totem permits four simultaneous conductors")
	for record in arena.totems:
		check(record["alive"],"new upgraded totems do not replace one another")
		near(record["hp"],120,"new totems have upgraded health")
		near(record["ttl"],20,"new totems have upgraded duration")
	prepare(Vector3(2.4,0,6))
	rank_up("artifact_orbit_blades",3)
	rank_up("artifact_storm_sprite",3)
	rank_up("artifact_charge_pin",1)
	arena.grant_xp(30)
	arena.passive_items.refresh()
	check(arena.passive_items.snapshot()["blade_count"]==5,"actual arena equips five orbit blades at rank three")
	check(arena.passive_items.snapshot()["orbit_models_ready"] and arena.passive_items.snapshot()["sprite_model_ready"],"actual arena uses both authored passive models")
	arena.passive_items._physics_process(0.05)
	near(target["hp"],10000-(34+32)*1.04,"autonomous orbit and sprite both use character damage bonus once")
	near(arena.player.rules.charge,4,"sprite automatically charges equipped pin exactly once")
	arena._toggle_help()
	var before_hp: float = target["hp"]
	var before_clock: float = arena.passive_items.snapshot()["clock"]
	arena.passive_items._physics_process(5)
	near(target["hp"],before_hp,"actual help modal freezes passive damage")
	near(arena.passive_items.snapshot()["clock"],before_clock,"actual help modal freezes orbit motion")
	arena._toggle_help()
	arena.player.receive_hit(10000,Vector3.ZERO)
	arena.passive_items._physics_process(0.1)
	check(arena.passive_items.snapshot()["blade_count"]==0,"death removes orbiting models")
	arena.player.respawn()
	arena.passive_items._physics_process(0)
	check(arena.passive_items.snapshot()["blade_count"]==5,"respawn restores all five upgraded blades")
	check(arena.growth.rank("artifact_storm_sprite")==3 and arena.level==2,"respawn preserves item and hero levels")
	near(arena.player.rules.hp,1060,"respawn restores upgraded maximum health")
	for audio_player in arena.sfx.values():
		audio_player.stop()
	await create_timer(0.2).timeout
	arena.free()
	await create_timer(0.2).timeout
	for failure in failures:
		printerr("FAIL: "+failure)
	print("GROWTH COMBAT: %d assertions, %d failures" % [checks,failures.size()])
	quit(0 if failures.is_empty() else 1)
