extends SceneTree
var checks:=0
var failures:Array[String]=[]
const C=preload("res://combat/wanxiang_catalog.gd")
func _initialize() -> void:call_deferred("run")
func check(ok:bool,message:String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func mesh_checks(node:Node,id:String) -> void:
	if node is MeshInstance3D:
		for i in node.mesh.get_surface_count():
			var mat:BaseMaterial3D=node.mesh.surface_get_material(i)
			check(mat!=null and mat.albedo_texture!=null,id+" portable albedo")
			check(mat!=null and mat.normal_enabled and mat.normal_texture!=null,id+" portable normal map")
			check(not mat.vertex_color_use_as_albedo,id+" does not depend on unsupported vertex tint")
	for child in node.get_children():mesh_checks(child,id)
func contains_path(node:Node,path:String) -> bool:
	if node.scene_file_path==path:return true
	for child in node.get_children():
		if contains_path(child,path):return true
	return false
func run() -> void:
	for id in ["char_pan","shield_pan","artifact_orbit_blades","env_gate"]:
		var path:String=preload("res://actors/shield_guard.gd").MODEL_PATH if id=="char_pan" else "res://assets/models/masterwork/"+id+".glb"
		var model=load(path).instantiate();root.add_child(model);mesh_checks(model,id);model.free()
	var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	await process_frame;await process_frame
	check(not a.hub.gallery_art,"real mesh is the default character view")
	check(contains_path(a.player.visual,preload("res://actors/shield_guard.gd").MODEL_PATH),"Pan gameplay uses rebuilt mesh")
	for motion in ["idle","run","attack","block_enter","block_loop","block_hit","block_exit","dash","hurt","death"]:
		a.player.play_motion(motion,true);check(a.player.current_motion==motion,"retains motion "+motion)
	check(C.model_path("artifact_orbit_blades")=="res://assets/models/masterwork/artifact_orbit_blades.glb","inventory and ground loot resolve rebuilt orbit")
	a.start_adventure();await process_frame;await process_frame
	check(contains_path(a.academy,"res://assets/models/masterwork/env_gate.glb"),"adventure uses rebuilt gate")
	a.player.rules.set_artifact_level("artifact_orbit_blades",3);a.growth.apply_stats();a.passive_items.refresh()
	check(contains_path(a.passive_items,C.model_path("artifact_orbit_blades")),"equipped orbit uses rebuilt mesh")
	var from=a.academy._free_cell(Vector3(0,0,18));var to=a.academy._free_cell(Vector3(0,0,-21))
	check(a.academy.navigation.get_id_path(from,to).size()>1,"gate approach remains reachable")
	a.queue_free();await process_frame
	print("MASTERWORK_MODELS checks=%d failures=%s"%[checks,failures]);quit(0 if failures.is_empty() else 1)
