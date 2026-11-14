extends SceneTree
func _initialize() -> void:call_deferred("run")
func run() -> void:
	var arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena);arena.sfx.clear()
	arena.select_hero("pan");arena.start_adventure()
	await create_timer(0.4).timeout
	for enemy in arena.enemy_records:enemy.node.set_physics_process(false)
	var prefix: String="after" if "--after" in OS.get_cmdline_user_args() else "before"
	for action in ["left","right","forward","back"]:
		Input.action_press(action)
		for i in range(3):
			await create_timer(0.14).timeout
			await RenderingServer.frame_post_draw
			root.get_texture().get_image().save_png("res://../work/qa/flicker/%s-%s-%d.png" % [prefix,action,i])
		Input.action_release(action)
	arena.queue_free();await process_frame;quit()
