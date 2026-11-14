extends SceneTree
var out:="/Users/mingliaoli/code/wanxiang-trial/work/polish-v013"
func _initialize() -> void:call_deferred("run")
func shot(name: String) -> void:
	await create_timer(.55).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out.path_join(name+".png"))
func run() -> void:
	var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	await create_timer(1.5).timeout
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	await create_timer(.6).timeout
	DisplayServer.window_set_size(Vector2i(1440,810))
	await shot("01-lobby")
	for hero in ["pan","xian","deng"]:
		a.hub.gallery_hero=hero;a.hub.gallery_art=true;a.hub.heroes();await shot("02-hero-"+hero)
	for hero in ["pan","xian","deng"]:
		a.hub.gallery_hero=hero;a.hub.gallery_art=false;a.hub.heroes();await shot("02-model-"+hero)
	a.hub.items();await shot("03-items")
	a.select_hero("pan");a.start_adventure()
	a.camera_zoom=15.5
	for e in a.enemy_records:e.node.set_physics_process(false)
	a.hud._toast.hide()
	await create_timer(3).timeout
	await shot("04-entry")
	a.player.position=Vector3(0.0,0,-20.5);a.player.aim=Vector3.BACK;a.player.reset_physics_interpolation()
	await create_timer(1).timeout
	await shot("05-gate")
	print("QA_FPS=",Engine.get_frames_per_second()," draw_calls=",Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
	a.queue_free();await process_frame;quit()
