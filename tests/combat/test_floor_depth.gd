extends SceneTree
func _initialize() -> void:call_deferred("run")
func run() -> void:
	var arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena);arena.sfx.clear();arena.start_adventure()
	var failures: Array[String]=[]
	for stage in range(8):
		arena.adventure.enter_room(stage,"")
		await physics_frame
		await physics_frame
		var foundation: MeshInstance3D=arena.academy.get_node("Foundation")
		var courtyard: MeshInstance3D=arena.academy.get_node("Courtyard")
		var top: float=foundation.position.y+foundation.mesh.size.y/2
		var bottom: float=courtyard.position.y-courtyard.mesh.size.y/2
		if top>=bottom:failures.append("overlapping floor layers in room %d" % stage)
		for child in arena.academy.get_children():
			if str(child.name).begins_with("Tile") and child is MeshInstance3D and child.cast_shadow!=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF:failures.append("decorative tile casts unstable tiny shadow")
	print("FLOOR_DEPTH_TEST rooms=8 failures=",failures)
	arena.queue_free();await process_frame
	quit(0 if failures.is_empty() else 1)
