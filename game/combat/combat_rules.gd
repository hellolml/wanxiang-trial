class_name CombatRules
extends RefCounted
## Pure combat state: no scene, input, animation, collision, or networking dependency.
## World validates team, current blocking intent, facing and live targets before calls.

const CONFIG_PATH: String = "res://data/slice_config.json"
const CHARGE_PIN: String = "artifact_charge_pin"
const CONDUCTION_RING: String = "artifact_conduction_ring"
const ECHO_COIL: String = "artifact_echo_coil"
const ORBIT_BLADES: String = "artifact_orbit_blades"
const STORM_SPRITE: String = "artifact_storm_sprite"
const ARTIFACT_IDS = preload("res://combat/wanxiang_catalog.gd").ITEM_IDS

var config: Dictionary = {}
var rules: Dictionary = {}
var hp: float = 1000.0
var max_hp: float = 1000.0
var guard: float = 100.0
var max_guard: float = 100.0
var shield: float = 0.0
var max_shield: float = 300.0
var charge: float = 0.0
var max_charge: float = 60.0
var alive: bool = true

var _artifacts: Dictionary = {}
var _clock: float = 0.0
var _shield_expires_at: float = 0.0
var _last_guard_damage_at: float = -100.0
var _root_sequence: int = 0
var _released_roots: Dictionary = {}
var _shield_awards: Array[Dictionary] = []


func _init(configuration: Dictionary = {}) -> void:
	initialize(configuration)


func initialize(configuration: Dictionary = {}) -> void:
	if configuration.is_empty():
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(CONFIG_PATH))
		assert(parsed is Dictionary, "CombatRules requires a valid slice_config.json")
		config = parsed as Dictionary
	else:
		config = configuration.duplicate(true)
	rules = config.get("rules", {}) as Dictionary
	assert(not rules.is_empty(), "CombatRules configuration must contain rules")
	max_hp = float(rules["max_hp"])
	max_guard = float(rules["max_guard"])
	max_charge = float(rules["charge_cap"])
	max_shield = max_hp * float(rules["shield_max_hp_ratio"])
	reset()


func reset(keep_artifacts: bool = false) -> void:
	hp = max_hp
	guard = max_guard
	shield = 0.0
	charge = 0.0
	alive = true
	_clock = 0.0
	_shield_expires_at = 0.0
	_last_guard_damage_at = -100.0
	# Keep the sequence monotonic so a late event from a previous life cannot alias.
	_released_roots.clear()
	_shield_awards.clear()
	if not keep_artifacts:
		_artifacts.clear()


func equip_artifact(id: String, enabled: bool = true) -> bool:
	if id not in ARTIFACT_IDS:
		return false
	if enabled:
		_artifacts[id] = maxi(1, artifact_level(id))
	else:
		_artifacts.erase(id)
		if id == CHARGE_PIN:
			charge = 0.0
	return true


func has_artifact(id: String) -> bool:
	return _artifacts.has(id)

func artifact_level(id: String) -> int:
	return int(_artifacts.get(id, 0))

func artifact_levels() -> Dictionary:
	return _artifacts.duplicate()

func set_artifact_level(id: String, rank: int) -> bool:
	if id not in ARTIFACT_IDS or rank < 0 or rank > 3:
		return false
	if rank == 0:
		return equip_artifact(id, false)
	_artifacts[id] = rank
	return true

func gain_charge(amount: float) -> float:
	if not alive or not has_artifact(CHARGE_PIN) or not is_finite(amount) or amount <= 0.0:
		return 0.0
	var before := charge
	charge = minf(max_charge, charge + amount)
	return charge - before


func apply_incoming_damage(amount: float, block_eligible: bool, is_frontal: bool, perfect: bool = false) -> Dictionary:
	var result: Dictionary = {
		"blocked": 0.0, "shield_absorbed": 0.0, "hp_damage": 0.0,
		"charge_gained": 0.0, "guard_broken": false, "perfect_block": false,
		"killed": false,
	}
	if not alive or not is_finite(amount) or amount <= 0.0:
		return result
	var remaining: float = amount
	# block_eligible includes the held-block intent; shield absorption is NOT a block.
	if block_eligible and is_frontal and guard > 0.0:
		var absorbed: float = minf(guard, remaining)
		guard -= absorbed
		remaining -= absorbed
		_last_guard_damage_at = _clock
		result["blocked"] = absorbed
		result["guard_broken"] = guard <= 0.0
		result["perfect_block"] = perfect and absorbed > 0.0
		if has_artifact(CHARGE_PIN):
			var new_charge: float = minf(max_charge, charge + absorbed * float(rules["charge_per_blocked_damage"]))
			result["charge_gained"] = new_charge - charge
			charge = new_charge
	if remaining > 0.0 and shield > 0.0:
		var absorbed: float = minf(shield, remaining)
		shield -= absorbed
		remaining -= absorbed
		result["shield_absorbed"] = absorbed
		if shield <= 0.0:
			_shield_expires_at = 0.0
	if remaining > 0.0:
		var actual_damage: float = minf(hp, remaining)
		hp -= actual_damage
		result["hp_damage"] = actual_damage
	if hp <= 0.0:
		alive = false
		guard = 0.0
		charge = 0.0
		shield = 0.0
		_shield_expires_at = 0.0
		_released_roots.clear()
		_shield_awards.clear()
		result["killed"] = true
	return result


func release_charge(has_target: bool = true) -> Dictionary:
	var result: Dictionary = {
		"success": false, "reason": "", "damage": 0.0,
		"charge_used": 0.0, "root_id": "",
	}
	if not alive:
		result["reason"] = "dead"
	elif not has_artifact(CHARGE_PIN):
		result["reason"] = "missing_charge_pin"
	elif charge <= 0.0:
		result["reason"] = "no_charge"
	elif not has_target:
		result["reason"] = "no_target"
	else:
		_root_sequence += 1
		var root_id: String = "arc_%d_%d" % [get_instance_id(), _root_sequence]
		_released_roots[root_id] = {"shield_awarded": 0.0, "created_at": _clock}
		result["success"] = true
		result["reason"] = "released"
		result["damage"] = float(rules["arc_base_damage"]) + charge * float(rules["arc_charge_factor"])
		result["charge_used"] = charge
		result["root_id"] = root_id
		charge = 0.0
	return result


func on_conductor_visited(root_id: String) -> Dictionary:
	var result: Dictionary = {"shield_gained": 0.0, "reason": ""}
	if not alive:
		result["reason"] = "dead"
		return result
	if not has_artifact(ECHO_COIL):
		result["reason"] = "missing_echo_coil"
		return result
	if not _released_roots.has(root_id):
		result["reason"] = "unknown_root"
		return result
	var record: Dictionary = _released_roots[root_id] as Dictionary
	var root_room: float = maxf(0.0, float(rules["echo_shield_per_root"]) - float(record["shield_awarded"]))
	var second_room: float = maxf(0.0, float(rules["echo_shield_per_second"]) - _awarded_this_second())
	var gained: float = minf(float(rules["echo_shield_per_conductor"]), minf(root_room, minf(second_room, max_shield - shield)))
	if gained <= 0.0:
		result["reason"] = "capped"
		return result
	shield += gained
	_shield_expires_at = _clock + float(rules["shield_duration"])
	record["shield_awarded"] = float(record["shield_awarded"]) + gained
	_shield_awards.append({"at": _clock, "amount": gained})
	result["shield_gained"] = gained
	result["reason"] = "awarded"
	return result


func advance(delta: float, blocking: bool = false) -> void:
	if not is_finite(delta) or delta <= 0.0:
		return
	var previous_clock: float = _clock
	_clock += delta
	if shield > 0.0 and _clock >= _shield_expires_at:
		shield = 0.0
		_shield_expires_at = 0.0
	if alive and not blocking:
		var recover_from: float = maxf(previous_clock, _last_guard_damage_at + float(rules["guard_regen_delay"]))
		var recover_seconds: float = maxf(0.0, _clock - recover_from)
		guard = minf(max_guard, guard + recover_seconds * float(rules["guard_regen_per_second"]))
	_prune_awards()
	for root_id: Variant in _released_roots.keys():
		var record: Dictionary = _released_roots[root_id] as Dictionary
		if _clock - float(record["created_at"]) >= float(rules["event_root_lifetime"]):
			_released_roots.erase(root_id)


func snapshot() -> Dictionary:
	var equipped: Array = _artifacts.keys()
	equipped.sort()
	return {
		"hp": hp, "max_hp": max_hp, "guard": guard, "max_guard": max_guard,
		"shield": shield, "max_shield": max_shield,
		"shield_remaining": maxf(0.0, _shield_expires_at - _clock) if shield > 0.0 else 0.0,
		"charge": charge, "max_charge": max_charge, "alive": alive,
		"artifacts": equipped, "artifact_levels":artifact_levels(), "echo_awarded_this_second": _awarded_this_second(),
	}


func _prune_awards() -> void:
	while not _shield_awards.is_empty() and _clock - float(_shield_awards[0]["at"]) >= 1.0 - 0.0000001:
		_shield_awards.pop_front()


func _awarded_this_second() -> float:
	_prune_awards()
	var total: float = 0.0
	for award: Dictionary in _shield_awards:
		total += float(award["amount"])
	return total


static func select_chain(origin: Vector3, aim: Vector3, candidates: Array, max_range: float = 3.0, max_hops: int = 3, initially_visited: Array = []) -> Array:
	# Aim is a direction, NOT a world-space cursor position. Only XZ distances count.
	# This pure selector assumes world already filtered team and line-of-sight.
	var selected: Array = []
	if max_range <= 0.0 or max_hops <= 0:
		return selected
	var visited: Dictionary = {}
	for id: Variant in initially_visited:
		visited[id] = true
	var current: Vector3 = Vector3(origin.x, 0.0, origin.z)
	var direction: Vector3 = Vector3(aim.x, 0.0, aim.z).normalized()
	var valid: Array[Dictionary] = []
	for candidate: Variant in candidates:
		if not candidate is Dictionary:
			continue
		var entity: Dictionary = candidate as Dictionary
		if not entity.has("id") or not entity.get("position") is Vector3:
			continue
		if not bool(entity.get("alive", false)) or str(entity.get("kind", "")) not in ["conductor", "enemy"]:
			continue
		var position: Vector3 = entity["position"] as Vector3
		position.y = 0.0
		if position.distance_squared_to(current) < 0.00000001:
			# Without an explicit initial ID, never bounce back to the origin node.
			visited[entity["id"]] = true
		valid.append({"id": entity["id"], "position": position, "kind": str(entity["kind"])})
	for _hop: int in range(max_hops):
		var ranked: Array[Dictionary] = []
		for entity: Dictionary in valid:
			if visited.has(entity["id"]):
				continue
			var offset: Vector3 = (entity["position"] as Vector3) - current
			var distance_squared: float = offset.length_squared()
			if distance_squared > max_range * max_range or distance_squared < 0.00000001:
				continue
			var cosine: float = direction.dot(offset.normalized()) if not direction.is_zero_approx() else 0.0
			ranked.append({"entity": entity, "cosine": cosine, "distance_squared": distance_squared})
		if ranked.is_empty():
			break
		ranked.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
			# Exact comparisons keep this ordering transitive for near-angle triples.
			if float(a["cosine"]) != float(b["cosine"]):
				return float(a["cosine"]) > float(b["cosine"])
			if float(a["distance_squared"]) != float(b["distance_squared"]):
				return float(a["distance_squared"]) < float(b["distance_squared"])
			var a_id: Variant = (a["entity"] as Dictionary)["id"]
			var b_id: Variant = (b["entity"] as Dictionary)["id"]
			if a_id is int and b_id is int:
				return int(a_id) < int(b_id)
			return str(a_id) < str(b_id)
		)
		var next: Dictionary = ranked[0]["entity"] as Dictionary
		selected.append(next["id"])
		visited[next["id"]] = true
		current = next["position"] as Vector3
		if next["kind"] == "enemy":
			break
	return selected

func gain_temporary_shield(amount: float, duration: float) -> float:
	if not alive or not is_finite(amount) or amount<=0:return 0.0
	var gained:=minf(max_shield-shield,amount)
	shield+=gained
	_shield_expires_at=maxf(_shield_expires_at,_clock+duration)
	return gained
