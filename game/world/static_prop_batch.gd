extends Node3D
## Batch only explicitly authored static props. Physics, portals, actors, labels
## and interactive objects retain their own nodes. Spatial cells keep culling local.
const CELL:=24.0
var source_count:=0
var batch_count:=0

func build(world: Node3D) -> void:
	var groups: Dictionary={}
	for prop in world.get_children():
		if prop.has_meta("batch_static_prop"):_collect(prop,groups)
	for key in groups:
		var sources: Array=groups[key]
		if sources.size()<3:continue
		var first: MeshInstance3D=sources[0]
		var mesh: Mesh=first.mesh
		var overrides:=false
		for surface in range(mesh.get_surface_count()):overrides=overrides or first.get_surface_override_material(surface)!=null
		if overrides:
			mesh=mesh.duplicate()
			for surface in range(mesh.get_surface_count()):mesh.surface_set_material(surface,first.get_active_material(surface))
		var multi:=MultiMesh.new()
		multi.transform_format=MultiMesh.TRANSFORM_3D
		multi.mesh=mesh;multi.instance_count=sources.size()
		var batch:=MultiMeshInstance3D.new()
		batch.multimesh=multi;batch.material_override=first.material_override
		batch.cast_shadow=first.cast_shadow;batch.layers=first.layers
		batch.lod_bias=first.lod_bias
		add_child(batch)
		for i in range(sources.size()):
			multi.set_instance_transform(i,global_transform.affine_inverse()*sources[i].global_transform)
			sources[i].set_meta("static_batch",batch)
			sources[i].set_meta("static_batch_index",i)
			sources[i].hide()
		batch_count+=1;source_count+=sources.size()

func _collect(node: Node, groups: Dictionary) -> void:
	if node is Skeleton3D:return
	if node is MeshInstance3D and node.mesh!=null and node.skin==null and node.is_visible_in_tree() and node.mesh.get_blend_shape_count()==0:
		var materials: Array=[]
		for surface in range(node.mesh.get_surface_count()):
			var mat: Material=node.get_active_material(surface)
			materials.append(mat.get_instance_id() if mat!=null else 0)
		var p: Vector3=node.global_position
		var key:=str([node.mesh.get_instance_id(),materials,node.cast_shadow,node.layers,node.lod_bias,floori(p.x/CELL),floori(p.z/CELL)])
		if not groups.has(key):groups[key]=[]
		groups[key].append(node)
	for child in node.get_children():_collect(child,groups)
