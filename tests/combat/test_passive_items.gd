extends SceneTree
## Isolated world contracts: autonomous damage, item levels, swept orbits and lifecycle.
const PassiveItems = preload("res://combat/passive_items.gd")
const ORBIT := "artifact_orbit_blades"
const SPRITE := "artifact_storm_sprite"
const PIN := "artifact_charge_pin"
const RING := "artifact_conduction_ring"
var checks := 0
var failures: Array[String] = []

class FakeRules extends RefCounted:
	var alive := true
	var levels: Dictionary = {}
	var charge := 0.0
	var gain_calls := 0
	func artifact_level(id: String) -> int: return int(levels.get(id, 0))
	func has_artifact(id: String) -> bool: return artifact_level(id) > 0
	func gain_charge(amount: float) -> float:
		gain_calls += 1
		if not alive or not has_artifact("artifact_charge_pin"): return 0.0
		var before := charge
		charge = minf(60.0, charge + maxf(0.0, amount))
		return charge - before

class FakePlayer extends Node3D:
	var rules := FakeRules.new()

class FakeVFX extends Node3D:
	var arcs := 0
	var bursts := 0
	var trails := 0
	func arc(_from: Vector3, _to: Vector3, _powered: bool = true) -> void: arcs += 1
	func burst(_at: Vector3, _color: Color, _strength: float = 1.0) -> void: bursts += 1
	func shield_trail(_from: Vector3, _to: Vector3, _charged: bool = false) -> void: trails += 1

class FakeArena extends Node3D:
	var player := FakePlayer.new()
	var combat_vfx := FakeVFX.new()
	var enemy_records: Array[Dictionary] = []
	var passive_items: Node3D
	var running := true
	var wall_mode := ""
	var blocked_targets: Array[String] = []
	var damage_log: Array[Dictionary] = []
	func _ready() -> void:
		add_child(player)
		add_child(combat_vfx)
	func is_simulating() -> bool: return running
	func _clear_path(from: Vector3, to: Vector3) -> bool:
		if wall_mode == "all": return false
		if wall_mode == "player" and from.distance_to(player.global_position) < 0.1: return false
		if wall_mode == "blade" and from.distance_to(player.global_position) > 0.1: return false
		if wall_mode == "split" and (from.x < 0.0) != (to.x < 0.0): return false
		if wall_mode == "chain" and from.distance_to(player.global_position) > 3.0: return false
		for record in enemy_records:
			if record["id"] in blocked_targets and to.distance_to(record["node"].global_position) < 0.1: return false
		return true
	func _damage_enemy(enemy: Dictionary, amount: float) -> void:
		if not enemy["alive"]: return
		damage_log.append({"id": enemy["id"], "amount": amount, "time": passive_items.snapshot()["clock"]})
		enemy["hp"] = maxf(0.0, float(enemy["hp"]) - amount)
		if enemy["hp"] <= 0.0: enemy["alive"] = false
	func enemy(id: String, point: Vector3, hp: float = 10000.0) -> Dictionary:
		var node := Node3D.new()
		add_child(node)
		node.global_position = point
		var record := {"id": id, "node": node, "hp": hp, "alive": true}
		enemy_records.append(record)
		return record

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition: failures.append(message)

func _near(actual: float, expected: float, message: String) -> void:
	_check(absf(actual - expected) < 0.0001, "%s (actual %.4f, expected %.4f)" % [message, actual, expected])

func _arena(levels: Dictionary = {}) -> FakeArena:
	var host := FakeArena.new()
	root.add_child(host)
	host.player.rules.levels = levels.duplicate()
	var component := PassiveItems.new()
	component.arena = host
	host.passive_items = component
	host.add_child(component)
	component.set_physics_process(false)
	return host

func _ticks(host: FakeArena, duration: float, tick: float = 1.0 / 60.0) -> void:
	var remaining := duration
	while remaining > 0.000001:
		var step := minf(remaining, tick)
		host.passive_items._physics_process(step)
		remaining -= step

func _dispose(host: FakeArena) -> void:
	root.remove_child(host)
	host.queue_free()

func _run() -> void:
	var host := _arena()
	host.enemy("empty", Vector3(1.8,0,0))
	_ticks(host, 3.0)
	_check(host.damage_log.is_empty(), "no equipped passive produces no autonomous damage")
	_check(host.passive_items.get_child_count() == 0, "unequipped component creates no visuals")
	_dispose(host)

	for level in range(1,4):
		host = _arena({ORBIT:level})
		var radius: float = [1.8,2.1,2.4][level-1]
		host.enemy("orbit", Vector3(radius,0,0))
		var info: Dictionary = host.passive_items.snapshot()
		_check(info["blade_count"] == level+2, "orbit level %d creates %d blades" % [level,level+2])
		_near(info["orbit_radius"], radius, "orbit radius follows level %d" % level)
		_ticks(host, 2.8)
		_check(not host.damage_log.is_empty(), "orbit level %d automatically deals damage" % level)
		for hit in host.damage_log:
			_near(hit["amount"], [18.0,26.0,34.0][level-1], "orbit damage is its own item damage")
		for i in range(1,host.damage_log.size()):
			_check(float(host.damage_log[i]["time"])-float(host.damage_log[i-1]["time"]) >= 0.65-0.00001, "all blades share one 0.65 second enemy cooldown")
		_check(host.combat_vfx.bursts > 0 and host.combat_vfx.trails > 0, "blade contacts and motion dispatch bounded VFX")
		_dispose(host)

	# Radius/count changes reposition visuals; no new contact is fabricated by refresh.
	host = _arena({ORBIT:1,SPRITE:1})
	_check(host.passive_items.snapshot()["orbit_models_ready"] and host.passive_items.snapshot()["sprite_model_ready"], "both passive visuals instantiate their real imported GLBs")
	var first_blade: Node3D = host.passive_items._blades[0]
	var sprite: Node3D = host.passive_items._sprite
	_check(first_blade.physics_interpolation_mode == Node.PHYSICS_INTERPOLATION_MODE_ON and sprite.physics_interpolation_mode == Node.PHYSICS_INTERPOLATION_MODE_ON,"moving passive models explicitly enable physics interpolation")
	host.passive_items.refresh()
	_check(host.passive_items._blades[0] == first_blade and host.passive_items._sprite == sprite, "no-op refresh preserves existing model nodes")
	host.player.rules.levels[ORBIT] = 3
	host.player.rules.levels[SPRITE] = 3
	host.passive_items.refresh()
	_check(host.passive_items._blades.size() == 5 and host.passive_items._blades[0] == first_blade, "upgrade adds only the two missing blades")
	_check(host.passive_items._sprite == sprite, "sprite upgrades retain the existing model")
	host.player.rules.levels[ORBIT] = 2
	host.passive_items.refresh()
	_check(host.passive_items._blades.size() == 4 and host.passive_items.get_child_count() == 5, "downgrade removes only the surplus blade")
	_dispose(host)

	# Refresh must not bypass a shared contact cooldown; clear must cancel attacks.
	host = _arena({ORBIT:3, SPRITE:1})
	host.enemy("cooldown", Vector3(2.4,0,0))
	host.passive_items._physics_process(0.01)
	var damage_count := host.damage_log.size()
	host.passive_items.refresh()
	host.passive_items._physics_process(0.1)
	_check(host.damage_log.size() == damage_count, "equipment refresh cannot bypass an active contact or sprite cooldown")
	host.passive_items.clear()
	_ticks(host, 2.5)
	_check(host.damage_log.size() == damage_count and host.passive_items.get_child_count() == 0, "clear cancels invisible automatic attacks until reset or refresh")
	host.passive_items.refresh()
	_check(host.passive_items.get_child_count() == 6, "refresh reconstructs equipment from unchanged rules after clear")
	_dispose(host)

	# Normal movement contributes to the sweep instead of teleporting the blades.
	host = _arena({ORBIT:1})
	host.player.position = Vector3(-1,0,0)
	host.passive_items.refresh()
	host.enemy("moving_sweep", Vector3(1.8,0,0))
	host.player.position = Vector3(1,0,0)
	host.passive_items._physics_process(0.1)
	_check(host.damage_log.size() == 1, "ordinary fast movement sweeps its intervening blade path")
	_dispose(host)

	# A half-second tick crosses the target between its endpoint blade positions.
	host = _arena({ORBIT:1})
	host.enemy("swept", Vector3(cos(0.64),0,sin(0.64))*1.8)
	host.passive_items._physics_process(0.5)
	_check(host.damage_log.size() == 1, "substep sweep detects an intermediate rotating-arc contact")
	_dispose(host)

	for wall in ["player","blade","all"]:
		host = _arena({ORBIT:3})
		host.wall_mode = wall
		host.enemy("blocked", Vector3(2.4,0,0))
		_ticks(host, 2.5)
		_check(host.damage_log.is_empty(), "orbit requires both player and blade LOS: " + wall)
		_dispose(host)

	host = _arena({ORBIT:3})
	host.enemy("between", Vector3(10,0,0))
	host.passive_items._physics_process(0.016)
	var history: int = host.passive_items.snapshot()["history_reset_events"]
	host.passive_items._physics_process(0.016)
	_check(host.passive_items.snapshot()["history_reset_events"]==history,"ordinary orbit updates retain their interpolation history")
	host.player.position = Vector3(20,0,0)
	host.passive_items._physics_process(0.016)
	_check(host.passive_items.snapshot()["history_reset_events"]==history+1,"teleport resets interpolation history exactly once")
	_check(host.damage_log.is_empty(), "teleport cannot sweep blade damage across the arena")
	_dispose(host)

	for level in range(1,4):
		host = _arena({SPRITE:level})
		var target := host.enemy("nearest",Vector3(4,0,0))
		host.enemy("farther",Vector3(5,0,0))
		host.passive_items._physics_process(0.01)
		_check(host.damage_log.size() == 1 and host.damage_log[0]["id"] == "nearest", "sprite chooses the nearest live visible target")
		_near(host.damage_log[0]["amount"], [16.0,24.0,32.0][level-1], "sprite level %d damage" % level)
		_near(host.passive_items.snapshot()["sprite_interval"], [2.0,1.6,1.2][level-1], "sprite level %d attack interval" % level)
		_near(host.passive_items.snapshot()["sprite_range"], [6.0,6.5,7.0][level-1], "sprite level %d selection range" % level)
		_ticks(host, [2.0,1.6,1.2][level-1] - 0.02)
		_check(host.damage_log.size() == 1, "sprite cannot fire again before its cooldown")
		_ticks(host, 0.04)
		_check(host.damage_log.size() == 2, "sprite automatically fires when cooldown expires")
		_near(host.player.rules.charge, 0.0, "sprite without the charge pin grants no charge")
		_check(host.player.rules.gain_calls == 0, "no unnecessary charge awards without charge pin")
		_check(float(target["hp"]) < 10000.0, "sprite damage uses arena's damage authority")
		_dispose(host)

	host = _arena({SPRITE:1})
	host.enemy("out_of_range",Vector3(6.1,0,0))
	_ticks(host,0.05)
	_check(host.damage_log.is_empty(), "sprite level one cannot attack beyond six metres")
	host.player.rules.levels[SPRITE] = 2
	host.passive_items.refresh()
	_ticks(host,0.05)
	_check(host.damage_log.size() == 1, "sprite range upgrade enables a newly reachable target")
	var saved_cooldown: float = host.passive_items.snapshot()["sprite_cooldown"]
	host.passive_items.refresh()
	_near(host.passive_items.snapshot()["sprite_cooldown"],saved_cooldown,"refresh does not reset an active sprite cooldown")
	_dispose(host)

	host = _arena({SPRITE:3})
	host.enemy("occluded", Vector3(3,0,0))
	host.enemy("visible", Vector3(5,0,0))
	host.blocked_targets = ["occluded"]
	_ticks(host,0.016)
	_check(host.damage_log.size()==1 and host.damage_log[0]["id"]=="visible", "sprite ignores nearer targets behind a wall")
	_dispose(host)

	host = _arena({ORBIT:2,SPRITE:2})
	host.enemy("pause",Vector3(4,0,0))
	_ticks(host,0.1)
	var saved: Dictionary = host.passive_items.snapshot()
	var saved_position: Vector3 = host.passive_items._blades[0].global_position
	var hits := host.damage_log.size()
	host.running = false
	_ticks(host,3.0)
	_near(host.passive_items.snapshot()["clock"],saved["clock"],"pause freezes component simulation clock")
	_near(host.passive_items.snapshot()["orbit_angle"],saved["orbit_angle"],"pause freezes orbit rotation")
	_near(host.passive_items.snapshot()["sprite_cooldown"],saved["sprite_cooldown"],"pause freezes sprite cooldown")
	_check(host.passive_items._blades[0].global_position.is_equal_approx(saved_position),"pause leaves visible models in place")
	_check(host.damage_log.size()==hits,"pause and upgrade modals cause no autonomous damage")
	host.player.rules.alive = false
	host.passive_items._physics_process(0.01)
	_check(host.passive_items.get_child_count()==0,"death removes all passive models even while simulation is paused")
	_check(host.passive_items.snapshot()["hit_ledger_size"]==0,"death clears swept-contact history")
	host.player.position = Vector3(20,0,0)
	host.player.rules.alive = true
	host.running = true
	host.passive_items._physics_process(0.016)
	_check(host.passive_items.snapshot()["blade_count"]==4 and host.passive_items.snapshot()["sprite_count"]==1,"respawn rebuilds the retained equipment levels")
	_check(host.damage_log.size()==hits,"respawn does not sweep between death and respawn positions")
	host.player.rules.levels.clear()
	host.passive_items.reset()
	_check(host.passive_items.get_child_count()==0 and host.passive_items.snapshot()["orbit_level"]==0,"new-run reset reflects cleared rules equipment")
	_dispose(host)

	# All synergies equipped cannot recurse or mint repeated charge awards.
	host = _arena({SPRITE:3,PIN:3,RING:3,"artifact_echo_coil":3})
	host.enemy("primary",Vector3(4,0,0),20.0)
	host.enemy("secondary",Vector3(5,0,0))
	host.enemy("third",Vector3(6,0,0))
	host.enemy("fourth",Vector3(5,0,1))
	host.passive_items._physics_process(0.01)
	_check(host.damage_log.size()==2,"conduction ring adds exactly one secondary hit even with every synergy equipped")
	_check(host.damage_log[0]["id"]=="primary" and host.damage_log[1]["id"]=="secondary","jump excludes its initial target and chooses nearest neighbour")
	_near(host.damage_log[1]["amount"],19.2,"secondary sprite damage retains exactly sixty percent")
	_near(host.player.rules.charge,4.0,"level three sprite grants four charge once per primary shot")
	_check(host.player.rules.gain_calls==1,"secondary jump cannot trigger another charge award")
	_check(host.passive_items.snapshot()["sprite_chain_hits"]==1 and host.combat_vfx.arcs==2,"bounded chain emits one arc per actual hit")
	_check(not host.enemy_records[0]["alive"],"a lethal primary hit can still originate the one legal secondary arc")
	_dispose(host)

	host = _arena({SPRITE:1,PIN:1,RING:1})
	host.enemy("primary",Vector3(4,0,0))
	host.enemy("secondary",Vector3(5,0,0))
	host.wall_mode = "chain"
	host.passive_items._physics_process(0.01)
	_check(host.damage_log.size()==1,"secondary conduction obeys its own line of sight")
	_near(host.player.rules.charge,2.0,"level one sprite grants two charge")
	_dispose(host)

	host = _arena({SPRITE:2,PIN:1,RING:1})
	host.enemy("primary",Vector3(4,0,0))
	host.enemy("too_far",Vector3(7.2,0,0))
	host.player.rules.charge = 59.0
	host.passive_items._physics_process(0.01)
	_check(host.damage_log.size()==1,"conduction cannot reach beyond its three metre jump range")
	_near(host.player.rules.charge,60.0,"sprite respects the shared charge cap")
	_near(host.passive_items.snapshot()["charge_gained"],1.0,"component counts the actual granted charge")
	_dispose(host)

	await process_frame
	if failures.is_empty():
		print("PASS: %d passive item checks" % checks)
		quit(0)
	else:
		for failure in failures: printerr("FAIL: ",failure)
		printerr("FAILED: %d of %d passive item checks" % [failures.size(),checks])
		quit(1)
