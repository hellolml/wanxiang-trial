@tool
extends EditorScenePostImport
## Godot's glTF importer does not consistently enable COLOR_0 on every joined
## surface. Restore all authored Blender colours, including sRGB handling in GL.
func _post_import(scene: Node) -> Object:
	_restore_palette(scene)
	return scene

func _restore_palette(node: Node) -> void:
	if node is MeshInstance3D:
		var instance := node as MeshInstance3D
		var source := instance.mesh
		var mesh := ArrayMesh.new()
		mesh.resource_name = source.resource_name
		for index in range(source.get_surface_count()):
			var arrays := source.surface_get_arrays(index)
			var colors: PackedColorArray = arrays[Mesh.ARRAY_COLOR]
			var original := source.surface_get_material(index) as StandardMaterial3D
			var material := original.duplicate() as StandardMaterial3D if original else StandardMaterial3D.new()
			if not colors.is_empty():
				for vertex in range(colors.size()):
					colors[vertex] = colors[vertex].linear_to_srgb()
				arrays[Mesh.ARRAY_COLOR] = colors
				material.vertex_color_use_as_albedo = true
				material.vertex_color_is_srgb = true
				material.albedo_color = Color.WHITE
			# A solid cyan crystal reads cleanly in the arcade palette without a
			# guessed emissiveFactor averaged across different vertex colours.
			material.emission_enabled = false
			material.roughness = 0.82
			material.metallic = 0.02
			mesh.add_surface_from_arrays(source.surface_get_primitive_type(index), arrays)
			mesh.surface_set_material(index, material)
		instance.mesh = mesh
		instance.set_meta("authored_palette_restored", true)
	for child in node.get_children():
		_restore_palette(child)
