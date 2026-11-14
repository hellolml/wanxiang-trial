extends SceneTree
const OUT="/Users/mingliaoli/code/wanxiang-trial/work/integration-v027/screens"
func _initialize() -> void:call_deferred("run")
func shot(label: String) -> void:
	for i in range(8):await process_frame
	await RenderingServer.frame_post_draw
	var result:=root.get_texture().get_image().save_png(OUT+"/"+label+".png")
	assert(result==OK)
func run() -> void:
	DirAccess.make_dir_recursive_absolute(OUT)
	var arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena
	await create_timer(1.0).timeout
	await shot("01-command-center")
	arena.hub.three_strategy();await shot("02-deployment")
	arena.hub.hero_archive();await shot("03-hero-archive")
	arena.hub.lobby()
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	DisplayServer.window_set_size(Vector2i(960,600))
	await create_timer(.3).timeout
	await shot("04-command-center-small")
	arena.queue_free();await process_frame;quit()
