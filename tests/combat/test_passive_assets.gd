extends SceneTree
## Runtime regression for the two original v0.4 passive item GLBs.
const IDS := ["artifact_orbit_blades", "artifact_storm_sprite"]
var checks := 0
var failures: Array[String] = []

func _initialize() -> void:
	_run.call_deferred()

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)

func _meshes(node: Node, found: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D:
		found.append(node)
	for child in node.get_children():
		_meshes(child, found)

func _embedded_palette(path: String) -> bool:
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.size() < 20 or bytes.decode_u32(0) != 0x46546c67:
		return false
	var size := bytes.decode_u32(12)
	if size <= 0 or size + 20 > bytes.size():
		return false
	var document: Variant = JSON.parse_string(bytes.slice(20, 20 + size).get_string_from_utf8())
	if not document is Dictionary or document.get("images", []).is_empty():
		return false
	for image: Dictionary in document["images"]:
		if not image.has("bufferView") or image.has("uri"):
			return false
	return true

func _run() -> void:
	var fingerprints: Array[int] = []
	var resource_paths: Array = []
	for id: String in IDS:
		var path := "res://assets/models/brawler/" + id + ".glb"
		_check(ResourceLoader.exists(path), id + " is present in the imported game assets")
		if not ResourceLoader.exists(path):
			continue
		var packed := load(path) as PackedScene
		_check(packed != null, id + " loads as a runtime PackedScene")
		if packed == null:
			continue
		var scene := packed.instantiate()
		_check(scene != null, id + " is instantiable")
		if scene == null:
			continue
		root.add_child(scene)
		_check(_embedded_palette(path), id + " contains its own binary palette image")
		var meshes: Array[MeshInstance3D] = []
		_meshes(scene, meshes)
		_check(not meshes.is_empty(), id + " contains visible mesh geometry")
		var geometry: Array = []
		var paths: Array[String] = []
		var triangles := 0
		var surfaces := 0
		var bounds := AABB()
		var initialized := false
		for instance: MeshInstance3D in meshes:
			var mesh := instance.mesh
			_check(mesh != null, id + " mesh instance owns a valid mesh resource")
			if mesh == null:
				continue
			paths.append(mesh.resource_path)
			var box: AABB = instance.global_transform * mesh.get_aabb()
			bounds = bounds.merge(box) if initialized else box
			initialized = true
			for index in range(mesh.get_surface_count()):
				surfaces += 1
				var material := mesh.surface_get_material(index) as StandardMaterial3D
				_check(material != null, id + " surface %d imports a standard material" % index)
				var texture: Texture2D = material.albedo_texture if material != null else null
				_check(texture != null and texture.get_width() > 0 and texture.get_height() > 0, id + " surface %d has a nonempty runtime albedo texture" % index)
				_check(material != null and material.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED, id + " surface %d stays opaque" % index)
				var arrays := mesh.surface_get_arrays(index)
				var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
				var indices: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
				geometry.append(vertices)
				geometry.append(indices)
				if mesh.surface_get_primitive_type(index) == Mesh.PRIMITIVE_TRIANGLES:
					triangles += int((indices.size() if not indices.is_empty() else vertices.size()) / 3)
		_check(triangles > 0 and triangles < 5000, id + " uses fewer than 5000 triangles")
		_check(surfaces > 0 and surfaces <= 3, id + " uses at most three material surfaces")
		_check(initialized and bounds.size.is_finite() and bounds.position.is_finite() and bounds.size.x > 0.05 and bounds.size.y > 0.05 and bounds.size.z > 0.05, id + " has finite three-dimensional bounds")
		_check(initialized and absf(bounds.position.y) < 0.02, id + " keeps a bottom-centred ground origin")
		if id == "artifact_orbit_blades":
			_check(bounds.size.x > bounds.size.y * 1.5, "orbit blade retains its wide cutting-wing silhouette")
		else:
			_check(bounds.size.y > bounds.size.z * 1.5, "storm sprite retains an upright body with distinct depth")
		fingerprints.append(hash(geometry))
		resource_paths.append(paths)
		scene.free()
	if fingerprints.size() == 2:
		_check(fingerprints[0] != fingerprints[1], "two passive artifacts have independently authored geometry")
		_check(resource_paths[0] != resource_paths[1], "two passive artifacts reference separate imported mesh resources")
	await process_frame
	for failure: String in failures:
		printerr("FAIL: " + failure)
	print("PASSIVE ASSETS: %d assertions, %d failures" % [checks, failures.size()])
	quit(0 if failures.is_empty() else 1)
