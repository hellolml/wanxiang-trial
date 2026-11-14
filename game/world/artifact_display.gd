extends Node3D
## Authored 3D artifacts appear both in the courtyard collection and on the guardian.
const ITEMS := ["artifact_charge_pin", "artifact_conduction_ring", "artifact_echo_coil", "artifact_orbit_blades", "artifact_storm_sprite"]
const NAMES := ["蓄雷钉", "导流环", "回响线圈", "星环刃", "巡雷灵"]
const COLORS := [Color("ffc64f"), Color("52dfd5"), Color("bf92ff"), Color("7de8cf"), Color("9ba6ff")]
const MOUNTS := [Vector3(-0.5, 0.75, 0.18), Vector3(0, 1.0, 0.48), Vector3(0.48, 1.18, 0.15)]
var arena: Node3D
var displays: Array[Dictionary] = []
var equipment: Dictionary = {}
var clock := 0.0

func build(host: Node3D) -> void:
	arena = host
	for index in range(ITEMS.size()):
		var path: String = preload("res://combat/wanxiang_catalog.gd").model_path(ITEMS[index])
		if not ResourceLoader.exists(path):
			continue
		var pedestal := Node3D.new()
		add_child(pedestal)
		pedestal.position = Vector3((index - 2) * 2.7, 0, 11)
		var base := MeshInstance3D.new()
		var mesh := CylinderMesh.new()
		mesh.top_radius = 0.62
		mesh.bottom_radius = 0.73
		mesh.height = 0.16
		mesh.radial_segments = 6
		base.mesh = mesh
		base.material_override = arena._material(Color("33477a"))
		base.position.y = 0.08
		pedestal.add_child(base)
		var rim: MeshInstance3D = arena._ring(0.56, 0.026, COLORS[index])
		rim.position.y = 0.18
		pedestal.add_child(rim)
		var model: Node3D = load(path).instantiate()
		pedestal.add_child(model)
		model.position.y = 0.42
		model.rotation.y = PI + 0.28
		model.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_ON
		model.reset_physics_interpolation()
		var label: Label3D = arena._label3d(NAMES[index] + "\n升级获得", COLORS[index], 20)
		pedestal.add_child(label)
		label.position.y = 1.8
		displays.append({"id":ITEMS[index], "model":model, "label":label, "index":index})
	refresh()

func refresh() -> void:
	if arena == null:
		return
	for record in displays:
		var id: String = record["id"]
		var index: int = record["index"]
		var equipped: bool = arena.player.rules.has_artifact(id)
		record["label"].text = NAMES[index] + ("\nLv.%d" % arena.player.rules.artifact_level(id) if equipped else "\n升级获得")
		if index >= MOUNTS.size():
			continue # The two autonomous items are worn as live orbiting models.
		if equipped and not equipment.has(id):
			var model: Node3D = load(preload("res://combat/wanxiang_catalog.gd").model_path(id)).instantiate()
			arena.player.visual.add_child(model)
			model.name = "Equipped_" + id
			model.position = MOUNTS[index]
			model.scale = Vector3.ONE * (0.47 if index == 1 else 0.38)
			model.reset_physics_interpolation()
			equipment[id] = model
		elif not equipped and equipment.has(id):
			equipment[id].queue_free()
			equipment.erase(id)

func _physics_process(delta: float) -> void:
	if arena == null or not arena.is_simulating():
		return
	clock += delta
	for record in displays:
		var model: Node3D = record["model"]
		model.position.y = 0.42 + sin(clock * 1.9 + float(record["index"])) * 0.09
		model.rotation.y += delta * 0.4
