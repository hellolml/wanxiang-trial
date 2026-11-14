extends Node3D
## Persistent ground rewards. Each claimed stack reserves its slot while the host
## applies the reward, preventing reentrant pickups or cap overflow on callbacks.

const C=preload("res://combat/wanxiang_catalog.gd")
const ITEM_IDS = C.ITEM_IDS
const NAMES = C.NAMES
const COLORS := {"artifact_orbit_blades":Color("96c5ff"), "artifact_storm_sprite":Color("83f0df"), "artifact_charge_pin":Color("ffc45d"), "artifact_conduction_ring":Color("67ecac"), "artifact_echo_coil":Color("d2a5ff")}
const POOLS := {
	"scout": ["artifact_orbit_blades", "artifact_orbit_blades", "artifact_charge_pin", "artifact_charge_pin", "artifact_echo_coil"],
	"gunner": ["artifact_storm_sprite", "artifact_storm_sprite", "artifact_conduction_ring", "artifact_conduction_ring", "artifact_echo_coil"],
}
const MAX_DROPS := 32
const PICKUP_RADIUS := 1.0
const BIRTH_PROTECTION := 0.5
const STACK_RADIUS := 2.0
const OVERFLOW_XP := 30

var arena: Node3D
var drops: Array[Dictionary] = []
var _loot_rng := RandomNumberGenerator.new()
var _bags: Dictionary = {}
var _last_items: Dictionary = {}
var _models: Dictionary = {}
var _next_uid := 0
var _converted_to_orbs := 0
var _claiming := false
var _reserved_claims := 0
var _epoch := 0


func _init() -> void:
	_loot_rng.randomize()


func _ready() -> void:
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_ON


func spawn_for_enemy(record: Dictionary) -> String:
	var kind := str(record.get("npc_kind", record.get("kind", "scout")))
	if not POOLS.has(kind):
		kind = "scout"
	var id := _next_item(kind)
	var point: Vector3 = record.get("position", Vector3.ZERO)
	var enemy: Variant = record.get("node")
	if is_instance_valid(enemy) and enemy is Node3D:
		point = enemy.global_position
	spawn_item(point, id)
	return id


func _next_item(kind: String) -> String:
	var bag: Array = _bags.get(kind, [])
	if bag.is_empty():
		bag = pool(kind)
		for i in range(bag.size() - 1, 0, -1):
			var j := _loot_rng.randi_range(0, i)
			var previous: Variant = bag[i]
			bag[i] = bag[j]
			bag[j] = previous
	var last := str(_last_items.get(kind, ""))
	if str(bag.back()) == last:
		for i in range(bag.size() - 1):
			if str(bag[i]) != last:
				var previous: Variant = bag[i]
				bag[i] = bag.back()
				bag[bag.size() - 1] = previous
				break
	var id := str(bag.pop_back())
	_bags[kind] = bag
	_last_items[kind] = id
	return id


func spawn_item(position: Vector3, id: String) -> bool:
	if arena == null or id not in ITEM_IDS or not is_inside_tree():
		return false
	var safe: Variant = _safe_position(position)
	if safe == null:
		return false
	var point: Vector3 = safe
	for drop in drops:
		if drop["id"] == id and drop["position"].distance_to(point) <= STACK_RADIUS and _clear_path(drop["position"], point):
			drop["count"] = int(drop["count"]) + 1
			# Newly added rewards receive their own visible arrival interval.
			drop["age"] = 0.0
			_update_label(drop)
			return true
	if drops.size() + _reserved_claims >= MAX_DROPS:
		if arena.has_method("_spawn_orb"):
			arena._spawn_orb(point, OVERFLOW_XP)
			_converted_to_orbs += 1
			return true
		return false
	if not _models.has(id):
		var path := C.model_path(id)
		if not ResourceLoader.exists(path, "PackedScene"):
			return false
		_models[id] = load(path) as PackedScene
	var packed: PackedScene = _models[id]
	if packed == null:
		return false
	var model := packed.instantiate() as Node3D
	if model == null:
		return false
	var node := Node3D.new()
	_next_uid += 1
	node.name = "Loot_%d_%s" % [_next_uid, id]
	node.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_ON
	add_child(node)
	node.global_position = point
	var ring := MeshInstance3D.new()
	var mesh := TorusMesh.new()
	mesh.inner_radius = 0.37
	mesh.outer_radius = 0.42
	mesh.rings = 32
	mesh.ring_segments = 6
	ring.mesh = mesh
	ring.position.y = 0.045
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = COLORS.get(id,C.color(id))
	ring.material_override = material
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.add_child(ring)
	var body := Node3D.new()
	body.position.y = 0.08
	body.rotation.y = PI
	node.add_child(body)
	body.add_child(model)
	model.scale = Vector3.ONE * 0.65
	var label := Label3D.new()
	var font: Variant = arena.get("world_font")
	if font is Font:
		label.font = font
	label.position.y = 1.32
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.font_size = 28
	label.pixel_size = 0.0085
	label.outline_size = 5
	label.modulate = Color("fff6df")
	label.outline_modulate = Color("18294f")
	node.add_child(label)
	var drop := {"uid":_next_uid, "id":id, "position":point, "count":1, "node":node, "body":body, "model":model, "label":label, "ring":ring, "age":0.0, "retry_at":0.0, "claimed":false, "label_key":""}
	drops.append(drop)
	_update_label(drop)
	node.reset_physics_interpolation()
	return true


func _physics_process(delta: float) -> void:
	if arena == null or not arena.is_simulating() or bool(arena.get("choosing")) or _claiming:
		return
	delta = maxf(0.0, delta)
	for drop: Dictionary in drops.duplicate():
		if not drops.has(drop):
			continue
		drop["age"] = float(drop["age"]) + delta
		var age: float = drop["age"]
		var body: Node3D = drop["body"]
		body.position.y = 0.08 + 0.49 * (1.0 - exp(-age * 8.0)) + sin(age * 2.2 + int(drop["uid"]) * 0.6) * 0.075
		body.rotation.y = fmod(body.rotation.y + delta * 0.95, TAU)
		_update_label(drop)
		if not _player_alive() or age < BIRTH_PROTECTION or age < float(drop["retry_at"]):
			continue
		var player: Node3D = arena.get("player")
		var difference: Vector3 = player.global_position - drop["position"]
		difference.y = 0.0
		if difference.length() <= PICKUP_RADIUS and _clear_path(player.global_position, drop["position"]):
			_claim(drop)
			# A reward may have opened a choice or ended simulation in its callback.
			if not arena.is_simulating() or bool(arena.get("choosing")):
				break


func _claim(drop: Dictionary) -> void:
	if _claiming or not drops.has(drop) or not arena.has_method("acquire_drop"):
		return
	_claiming = true
	_reserved_claims += 1
	var epoch := _epoch
	drop["claimed"] = true
	drops.erase(drop)
	var node: Node3D = drop["node"]
	node.hide()
	var result: Dictionary = arena.acquire_drop(str(drop["id"]))
	_reserved_claims -= 1
	if epoch != _epoch:
		if is_instance_valid(node) and not node.is_queued_for_deletion():
			node.queue_free()
	elif bool(result.get("success", false)) and int(drop["count"]) <= 1:
		node.queue_free()
	else:
		if bool(result.get("success", false)):
			drop["count"] = int(drop["count"]) - 1
		else:
			drop["retry_at"] = float(drop["age"]) + 0.25
		drop["claimed"] = false
		drops.append(drop)
		node.show()
		_update_label(drop)
	_claiming = false


func _player_alive() -> bool:
	var player: Variant = arena.get("player")
	return is_instance_valid(player) and player.get("rules") != null and bool(player.rules.alive)


func _rank(id: String) -> int:
	var player: Variant = arena.get("player") if arena != null else null
	if is_instance_valid(player) and player.get("rules") != null and player.rules.has_method("artifact_level"):
		return clampi(int(player.rules.artifact_level(id)), 0, 3)
	return 0


func _update_label(drop: Dictionary) -> void:
	var rank := _rank(str(drop["id"]))
	var status := "拾取获得" if rank == 0 else ("已满级 · 转化灵尘" if rank >= 3 else "Lv.%d→%d" % [rank, rank + 1])
	var count_text := " ×%d" % int(drop["count"]) if int(drop["count"]) > 1 else ""
	var text := str(NAMES[drop["id"]]) + count_text + "\n" + status
	if text != str(drop["label_key"]):
		drop["label_key"] = text
		drop["label"].text = text


func _clear_path(from: Vector3, to: Vector3) -> bool:
	return arena._clear_path(from, to) if arena.has_method("_clear_path") else true


func _point_clear(point: Vector3) -> bool:
	# Match the guard's full vertical footprint, including its rounded feet.
	# A mid-height sphere misses low barriers that still block walking.
	var shape := CapsuleShape3D.new()
	shape.radius = 0.42
	shape.height = 1.75
	var query := PhysicsShapeQueryParameters3D.new()
	query.shape = shape
	query.transform.origin = point + Vector3.UP * 0.88
	query.collision_mask = 1
	return get_world_3d().direct_space_state.intersect_shape(query, 1).is_empty()


func _safe_position(position: Vector3) -> Variant:
	var bounds: Rect2 = arena.get_play_bounds() if arena.has_method("get_play_bounds") else Rect2(-30, -25, 60, 50)
	if bounds.size.x <= 1.2 or bounds.size.y <= 1.2:
		return null
	bounds = bounds.grow(-0.55)
	var spawn: Vector3 = arena.get_spawn_position() if arena.has_method("get_spawn_position") else Vector3.ZERO
	var requested := position if position.is_finite() else spawn
	for origin: Vector3 in [requested, spawn]:
		var center := Vector3(clampf(origin.x, bounds.position.x, bounds.end.x), 0, clampf(origin.z, bounds.position.y, bounds.end.y))
		if _point_clear(center):
			return center
		for radius: float in [0.8, 1.6, 2.4, 3.2, 4.0]:
			for i in range(12):
				var candidate := center + Vector3(cos(i * TAU / 12.0), 0, sin(i * TAU / 12.0)) * radius
				if bounds.has_point(Vector2(candidate.x, candidate.z)) and _point_clear(candidate):
					return candidate
	return null


func snapshot() -> Dictionary:
	var records: Array[Dictionary] = []
	var count := 0
	for drop in drops:
		count += int(drop["count"])
		records.append({"uid":drop["uid"], "id":drop["id"], "position":drop["position"], "count":drop["count"], "rank":_rank(str(drop["id"])), "label":drop["label_key"]})
	return {"count":drops.size(), "items":count, "converted_to_orbs":_converted_to_orbs, "drops":records}


func clear() -> void:
	_epoch += 1
	for child in get_children():
		child.queue_free()
	drops.clear()


func reset() -> void:
	clear()
	_bags.clear()
	_last_items.clear()
	_converted_to_orbs = 0

static func pool(kind: String) -> Array:
	return POOLS.get(kind,POOLS.scout).duplicate() + C.NEW_ITEMS.keys()
