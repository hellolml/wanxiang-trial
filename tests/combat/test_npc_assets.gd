extends SceneTree
## Imported v0.5 pickup/NPC geometry, packed colours, skin and playable motion.
const ASSETS := ["pickup_spirit_shard", "npc_courtyard_scout", "npc_courtyard_gunner"]
const MOTIONS := ["idle", "run", "attack", "hurt", "death"]
var checks := 0
var failures: Array[String] = []

func _initialize() -> void:
	_run.call_deferred()

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)

func _find_type(node: Node, wanted: String) -> Node:
	if node.is_class(wanted):
		return node
	for child in node.get_children():
		var found := _find_type(child, wanted)
		if found != null:
			return found
	return null

func _collect_meshes(node: Node, meshes: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D:
		meshes.append(node)
	for child in node.get_children():
		_collect_meshes(child, meshes)

func _gltf(path: String) -> Dictionary:
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.size() < 20 or bytes.decode_u32(0) != 0x46546c67:
		return {}
	var length := bytes.decode_u32(12)
	if length <= 0 or 20 + length > bytes.size():
		return {}
	var parsed: Variant = JSON.parse_string(bytes.slice(20, 20 + length).get_string_from_utf8())
	return parsed if parsed is Dictionary else {}

func _check_motion(scene: Node, id: String) -> void:
	var skeleton := _find_type(scene, "Skeleton3D") as Skeleton3D
	var animation := _find_type(scene, "AnimationPlayer") as AnimationPlayer
	_check(skeleton != null, id + " contains an actual Skeleton3D")
	_check(animation != null, id + " contains an actual AnimationPlayer")
	if skeleton == null or animation == null:
		return
	_check(skeleton.get_bone_count() == 14, id + " imports its complete fourteen-bone rig")
	for name: String in ["head", "torso", "upper_arm.L", "upper_arm.R", "thigh.L", "thigh.R"]:
		_check(skeleton.find_bone(name) >= 0, id + " preserves semantic bone " + name)
	var names: Dictionary = {}
	for key in animation.get_animation_list():
		var local: String = String(key).split("/")[-1].split("|")[-1]
		names[local] = key
	for motion: String in MOTIONS:
		_check(names.has(motion), id + " exposes playable " + motion)
		if not names.has(motion):
			continue
		var clip := animation.get_animation(names[motion])
		_check(clip.length > 0.0 and clip.get_track_count() > 0, id + " " + motion + " has real timed animation tracks")
	if names.has("run") and skeleton.find_bone("thigh.L") >= 0:
		var thigh := skeleton.find_bone("thigh.L")
		animation.play(names["run"])
		animation.seek(0.0, true)
		animation.advance(0.0)
		var rest := skeleton.get_bone_pose_rotation(thigh)
		animation.seek(0.2, true)
		animation.advance(0.0)
		_check(not rest.is_equal_approx(skeleton.get_bone_pose_rotation(thigh)), id + " run clip actually moves the skinned leg")
	for motion: String in MOTIONS:
		if not names.has(motion):
			continue
		var clip := animation.get_animation(names[motion])
		animation.play(names[motion])
		var finite := true
		for fraction: float in [0.0, 0.25, 0.5, 0.75, 1.0]:
			animation.seek(clip.length * fraction, true)
			animation.advance(0.0)
			for index in range(skeleton.get_bone_count()):
				var pose := skeleton.get_bone_global_pose(index)
				finite = finite and pose.origin.is_finite() and pose.basis.is_finite()
		_check(finite, id + " " + motion + " keeps finite bone transforms throughout playback")
	animation.stop()

func _run() -> void:
	var npc_shapes: Array[int] = []
	for id: String in ASSETS:
		var path := "res://assets/models/brawler/" + id + ".glb"
		_check(ResourceLoader.exists(path), id + " exists in the imported runtime assets")
		if not ResourceLoader.exists(path):
			continue
		var packed := load(path) as PackedScene
		_check(packed != null, id + " loads as a PackedScene")
		if packed == null:
			continue
		var scene := packed.instantiate()
		root.add_child(scene)
		_check(scene is Node3D, id + " instantiates its real 3D scene")
		var document := _gltf(path)
		var embedded: bool = not document.get("images", []).is_empty()
		for image: Dictionary in document.get("images", []):
			embedded = embedded and image.has("bufferView") and not image.has("uri")
		_check(embedded, id + " contains an embedded palette without external image dependencies")
		var is_npc := id.begins_with("npc_")
		var meshes: Array[MeshInstance3D] = []
		_collect_meshes(scene, meshes)
		_check(meshes.size() == 1, id + " uses one combined mesh for draw-call control")
		var triangles := 0
		var surfaces := 0
		var bounds := AABB()
		var geometry: Array = []
		for instance: MeshInstance3D in meshes:
			var mesh := instance.mesh
			_check(mesh != null, id + " has real mesh geometry")
			if mesh == null:
				continue
			bounds = instance.global_transform * mesh.get_aabb()
			if is_npc:
				_check(instance.skin != null, id + " binds the mesh to its authored skin")
			for index in range(mesh.get_surface_count()):
				surfaces += 1
				var mat := mesh.surface_get_material(index) as StandardMaterial3D
				_check(mat != null and mat.albedo_texture != null and mat.albedo_texture.get_width() > 0, id + " surface %d retains a real albedo texture" % index)
				_check(mat != null and mat.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED, id + " surface %d remains opaque" % index)
				var arrays := mesh.surface_get_arrays(index)
				var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
				var indices: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
				geometry.append(vertices)
				geometry.append(indices)
				if mesh.surface_get_primitive_type(index) == Mesh.PRIMITIVE_TRIANGLES:
					triangles += int((indices.size() if not indices.is_empty() else vertices.size()) / 3)
				if is_npc:
					_check(not (arrays[Mesh.ARRAY_BONES] as PackedInt32Array).is_empty() and not (arrays[Mesh.ARRAY_WEIGHTS] as PackedFloat32Array).is_empty(), id + " surface %d contains exported bone weights" % index)
		_check(triangles > 0 and triangles < (12000 if is_npc else 3000), id + " satisfies its geometry budget")
		_check(surfaces > 0 and surfaces <= 3, id + " needs at most three material surfaces")
		_check(bounds.position.is_finite() and bounds.size.is_finite() and bounds.size.x > 0.05 and bounds.size.y > 0.05 and bounds.size.z > 0.05, id + " has finite nondegenerate bounds")
		_check(absf(bounds.position.y) < 0.02, id + " preserves a ground-level origin")
		if is_npc:
			_check(bounds.size.y > 1.4 and bounds.size.y < 2.0, id + " keeps the intended short human scale")
			npc_shapes.append(hash(geometry))
			_check_motion(scene, id)
		else:
			_check(bounds.size.y > 0.4 and bounds.size.y < 0.65, "spirit crystal is a half-metre real pickup model")
		scene.free()
	if npc_shapes.size() == 2:
		_check(npc_shapes[0] != npc_shapes[1], "scout and gunner have independently authored silhouettes")
	await process_frame
	for failure: String in failures:
		printerr("FAIL: " + failure)
	print("NPC ASSETS: %d assertions, %d failures" % [checks, failures.size()])
	quit(0 if failures.is_empty() else 1)
