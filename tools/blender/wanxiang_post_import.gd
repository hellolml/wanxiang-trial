@tool
extends EditorScenePostImport
## Keep the Blender palette visible in Godot's Compatibility renderer.
## GLB has linear COLOR_0 data; enabling vertex color on every surface must not
## depend on which primitive the glTF importer happens to process last.

func _post_import(scene: Node) -> Object:
	_fix_palette(scene)
	return scene

func _fix_palette(node: Node) -> void:
	if node is MeshInstance3D:
		var mesh := (node as MeshInstance3D).mesh
		var corrected := ArrayMesh.new()
		corrected.resource_name = mesh.resource_name
		for shape in range(mesh.get_blend_shape_count()):
			corrected.add_blend_shape(mesh.get_blend_shape_name(shape))
		for surface in range(mesh.get_surface_count()):
			var arrays := mesh.surface_get_arrays(surface)
			var colors = arrays[Mesh.ARRAY_COLOR]
			var original := mesh.surface_get_material(surface) as StandardMaterial3D
			var material := original.duplicate() as StandardMaterial3D if original else null
			if colors != null and not colors.is_empty() and material:
				material.vertex_color_use_as_albedo = true
				# Compatibility shaders operate in sRGB; Forward+ is linear. Store
				# vertex colors as sRGB and enable the flag: Forward+ then converts
				# them back, while Compatibility uses their intended display values.
				# Merely setting the flag on linear COLOR_0 leaves Compatibility dark.
				material.vertex_color_is_srgb = true
				var tint := Color(0, 0, 0, 0)
				for index in range(colors.size()):
					tint += colors[index]
					colors[index] = colors[index].linear_to_srgb()
				arrays[Mesh.ARRAY_COLOR] = colors
				if material.emission_enabled:
				# glTF emissiveFactor cannot reference COLOR_0. Each model's emissive
				# surface has a single authored palette color, so recover that color.
					tint /= float(colors.size())
					tint.a = 1.0
					material.emission = tint.linear_to_srgb()
					material.emission_energy_multiplier = 1.15
			# Preserve vertices, indices, normals, UVs, bone IDs, weights and morphs.
			# These small prototype meshes use their authored full-detail geometry.
			corrected.add_surface_from_arrays(mesh.surface_get_primitive_type(surface), arrays,
				mesh.surface_get_blend_shape_arrays(surface))
			corrected.surface_set_material(surface, material)
		(node as MeshInstance3D).mesh = corrected
	for child in node.get_children():
		_fix_palette(child)
