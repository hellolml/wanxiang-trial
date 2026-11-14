extends SceneTree
var output := "/Users/mingliaoli/code/wanxiang-trial/work/qa/polish"
func _initialize() -> void: call_deferred("run")
func shot(name: String) -> void:
	await create_timer(0.35).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(output.path_join(name+".png"))
func run() -> void:
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	DisplayServer.window_set_size(Vector2i(1280,800))
	var arena = load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.sfx.clear()
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	DisplayServer.window_set_size(Vector2i(1280,800))
	arena.hub.heroes()
	await shot("01-hero-gallery")
	arena.start_adventure()
	await create_timer(0.3).timeout
	for enemy in arena.enemy_records: enemy.node.set_physics_process(false)
	arena.hud._toast.hide()
	await shot("02-courtyard-entry")
	arena.player.position=Vector3(2,0,-20)
	arena.player.aim=Vector3.BACK
	arena.player.reset_physics_interpolation()
	await create_timer(1.0).timeout
	await shot("03-courtyard-gate")
	Input.action_press("block")
	await shot("04-blocking")
	Input.action_release("block")
	Input.action_press("right")
	await create_timer(0.4).timeout
	await shot("04-running")
	Input.action_release("right")
	arena.player.position=Vector3(0,0,3)
	arena.player.reset_physics_interpolation()
	arena.player.aim=Vector3.FORWARD
	arena.pan_skills.cast_shield()
	await shot("05-shield-throw")
	arena.queue_free()
	await process_frame
	quit()
