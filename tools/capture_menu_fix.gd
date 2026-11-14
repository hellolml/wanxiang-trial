extends SceneTree
func _initialize() -> void:call_deferred("run")
func run() -> void:
	var arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena);arena.sfx.clear()
	var failures: Array[String]=[]
	for page in ["lobby","heroes","items","settings","modes","lobby"]:
		arena.hub.call(page)
		if arena.hub.overlay.modulate.a!=1:failures.append(page+" transparent")
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png("res://../work/qa/menu-fix/"+page+"-first-frame.png")
		await create_timer(0.08).timeout
	print("PAGE_TRANSITIONS failures=",failures)
	arena.queue_free();await process_frame
	quit(0 if failures.is_empty() else 1)
