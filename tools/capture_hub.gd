extends SceneTree
func _initialize() -> void:call_deferred("run")
func shot(name: String) -> void:
	await create_timer(0.35).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("res://../work/qa/hub/"+name+".png")
func run() -> void:
	var arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.sfx.clear()
	await shot("01-lobby")
	arena.hub.settings();await shot("02-settings")
	arena.hub.heroes();await shot("03-heroes")
	arena.hub.items();await shot("04-items")
	arena.hub.saves();await shot("05-saves")
	arena.hub.rooms();await shot("06-rooms")
	arena.queue_free();await process_frame
	quit()
