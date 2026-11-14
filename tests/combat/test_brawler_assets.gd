extends SceneTree
## Verify the engine-imported assets, not only that a GLB file exists on disk.
const ENVIRONMENTS := ["env_pavilion","env_gate","env_balustrade","env_planter","env_tree","env_obelisk","env_chest","env_totem","env_lamp","env_cover_block","env_bush","env_target_dummy"]
const MOTIONS := ["idle","run","attack","block_enter","block_loop","block_hit","block_exit","dash","hurt","death"]
const ARTIFACTS := ["artifact_charge_pin", "artifact_conduction_ring", "artifact_echo_coil"]
var failures: Array[String] = []
var checks := 0
var inspected_surfaces := 0

func _initialize() -> void:
	_run.call_deferred()

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)

func _inspect(node: Node, asset: String) -> void:
	if node is MeshInstance3D:
		var instance := node as MeshInstance3D
		_check(instance.has_meta("authored_palette_restored"), asset+" ran the scene colour import hook")
		for index in range(instance.mesh.get_surface_count()):
			inspected_surfaces += 1
			var material := instance.mesh.surface_get_material(index) as StandardMaterial3D
			_check(material != null and material.vertex_color_use_as_albedo and material.vertex_color_is_srgb, asset+" applies vertex colour and sRGB on surface %d" % index)
			if material != null:
				_check(material.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED, asset+" has no transparent geometry sorting")
			var colors: PackedColorArray = instance.mesh.surface_get_arrays(index)[Mesh.ARRAY_COLOR]
			var varied := false
			for color in colors:
				if minf(color.r,minf(color.g,color.b)) < 0.9:
					varied = true
					break
			_check(varied, asset+" surface retains authored nonwhite colours")
	for child in node.get_children():
		_inspect(child, asset)

func _find_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for child in node.get_children():
		var found := _find_player(child)
		if found != null:
			return found
	return null

func _find_artifact_meshes(node: Node, found: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D:
		found.append(node)
	for child in node.get_children():
		_find_artifact_meshes(child, found)

func _has_embedded_images(path: String) -> bool:
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.size() < 20 or bytes.decode_u32(0) != 0x46546c67:
		return false
	var json_length := bytes.decode_u32(12)
	if json_length <= 0 or 20 + json_length > bytes.size():
		return false
	var document: Variant = JSON.parse_string(bytes.slice(20, 20 + json_length).get_string_from_utf8())
	if not document is Dictionary:
		return false
	var images: Array = document.get("images", [])
	if images.is_empty():
		return false
	for image: Dictionary in images:
		if not image.has("bufferView") or image.has("uri"):
			return false
	return true

func _inspect_artifacts() -> void:
	var before := checks
	var signatures: Dictionary = {}
	for asset: String in ARTIFACTS:
		var path := "res://assets/models/brawler/" + asset + ".glb"
		_check(ResourceLoader.exists(path), asset + " exists in the runtime asset set")
		if not ResourceLoader.exists(path):
			continue
		var packed := load(path) as PackedScene
		_check(packed != null, asset + " imports as a PackedScene")
		if packed == null:
			continue
		var scene := packed.instantiate()
		_check(scene != null, asset + " can instantiate its actual imported scene")
		if scene == null:
			continue
		root.add_child(scene)
		_check(_has_embedded_images(path), asset + " GLB carries its palette in binary buffer views without external images")
		var meshes: Array[MeshInstance3D] = []
		_find_artifact_meshes(scene, meshes)
		_check(not meshes.is_empty(), asset + " instantiates visible mesh geometry")
		var triangles := 0
		var combined_bounds := AABB()
		var has_bounds := false
		var geometry: Array = []
		var mesh_paths: Array[String] = []
		for instance: MeshInstance3D in meshes:
			var mesh := instance.mesh
			_check(mesh != null, asset + " mesh instance contains a Mesh resource")
			if mesh == null:
				continue
			mesh_paths.append(mesh.resource_path)
			var world_bounds: AABB = instance.global_transform * mesh.get_aabb()
			combined_bounds = combined_bounds.merge(world_bounds) if has_bounds else world_bounds
			has_bounds = true
			for index in range(mesh.get_surface_count()):
				var material := mesh.surface_get_material(index) as StandardMaterial3D
				_check(material != null, asset + " surface %d has a runtime StandardMaterial3D" % index)
				var texture: Texture2D = material.albedo_texture if material != null else null
				_check(texture != null, asset + " surface %d retains its authored albedo texture" % index)
				_check(texture != null and texture.get_width() > 0 and texture.get_height() > 0, asset + " surface %d palette texture has nonempty runtime dimensions" % index)
				_check(material != null and material.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED, asset + " surface %d remains opaque" % index)
				var arrays := mesh.surface_get_arrays(index)
				var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
				var indices: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
				geometry.append(vertices)
				geometry.append(indices)
				if mesh.surface_get_primitive_type(index) == Mesh.PRIMITIVE_TRIANGLES:
					triangles += int((indices.size() if not indices.is_empty() else vertices.size()) / 3)
		_check(triangles > 0 and triangles < 5000, asset + " imported geometry stays below the 5000 triangle budget")
		_check(has_bounds and combined_bounds.position.is_finite() and combined_bounds.size.is_finite() and combined_bounds.size.x > 0.05 and combined_bounds.size.y > 0.05 and combined_bounds.size.z > 0.05, asset + " has finite nondegenerate three-dimensional bounds")
		_check(has_bounds and absf(combined_bounds.position.y) < 0.02, asset + " keeps its bottom origin on the ground")
		signatures[asset] = {"paths": mesh_paths, "geometry": hash(geometry)}
		scene.free()
	for i in range(ARTIFACTS.size()):
		for j in range(i + 1, ARTIFACTS.size()):
			var first: String = ARTIFACTS[i]
			var second: String = ARTIFACTS[j]
			if not signatures.has(first) or not signatures.has(second):
				continue
			_check(signatures[first]["paths"] != signatures[second]["paths"], first + " and " + second + " reference distinct imported mesh resources")
			_check(signatures[first]["geometry"] != signatures[second]["geometry"], first + " and " + second + " have different geometry, not recoloured copies")
	print("ARTIFACT ASSET REGRESSION: %d additional assertions" % (checks - before))

func _run() -> void:
	for asset: String in ENVIRONMENTS:
		var path := "res://assets/models/brawler/"+asset+".glb"
		_check(ResourceLoader.exists(path), asset+" exists in the runtime asset set")
		if not ResourceLoader.exists(path):
			continue
		var scene: Node = load(path).instantiate()
		_inspect(scene, asset)
		scene.free()
	var hero: Node = load("res://assets/models/brawler/char_pan.glb").instantiate()
	root.add_child(hero)
	var animator := _find_player(hero)
	_check(animator != null, "actual new hero has an AnimationPlayer")
	if animator != null:
		var names: Array[String] = []
		for motion in animator.get_animation_list():
			var name: String = String(motion).split("/")[-1].split("|")[-1]
			# Godot recognizes the _loop import suffix and names that clip "block".
			names.append("block_loop" if name == "block" else name)
		for motion: String in MOTIONS:
			_check(motion in names, "actual hero contains motion "+motion)
	hero.free()
	_inspect_artifacts()
	await process_frame
	for failure in failures:
		printerr("FAIL: "+failure)
	print("BRAWLER ASSETS: %d assertions, %d surfaces, %d failures" % [checks, inspected_surfaces, failures.size()])
	quit(0 if failures.is_empty() else 1)
