extends SceneTree
## Reproducible screenshots of real Godot rendering, plus an unassisted movement trace.
var arena: Variant
var output_dir := ""
var environment_only := false
var samples: Array[Dictionary] = []
var sampling := false
var previous_time := 0

func _initialize() -> void:
	for argument in OS.get_cmdline_user_args():
		if argument == "--environment-only":
			environment_only = true
		if argument.begins_with("--out="):
			output_dir = argument.trim_prefix("--out=")
	if output_dir.is_empty():
		output_dir = ProjectSettings.globalize_path("res://").path_join("../work/qa/academy")
	DirAccess.make_dir_recursive_absolute(output_dir)
	process_frame.connect(_sample)
	_run.call_deferred()

func _capture(filename: String) -> void:
	await RenderingServer.frame_post_draw
	var frame := root.get_texture().get_image()
	var code := frame.save_png(output_dir.path_join(filename))
	print("ACADEMY_CAPTURE ", filename, " result=", code)

func _run() -> void:
	arena = load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.start_game()
	arena.bots_active = false
	arena.set_physics_process(false)
	arena.player.set_physics_process(false)
	arena.set_process(false)
	arena.hud.hide()
	arena.camera.size = 54.0
	arena.camera.position = Vector3(0, 38, 30)
	arena.camera.look_at(Vector3(0,0,-1))
	await create_timer(2.0).timeout
	await _capture("arena-overview.png")
	arena.camera.size = 22.0
	arena.camera.position = Vector3(-22, 23, 9)
	arena.camera.look_at(Vector3(-22, 0, -10))
	await create_timer(0.5).timeout
	await _capture("west-courtyard.png")
	if environment_only:
		quit(0)
		return
	arena.player.position = arena.get_spawn_position()
	arena.player.reset_physics_interpolation()
	arena.player.visual.rotation.y = PI
	arena.player.play_motion("idle", true)
	arena.player.animation.active = true
	arena.camera.size = 3.8
	arena.camera.position = arena.player.position + Vector3(3.2, 2.1, 5.5)
	arena.camera.look_at(arena.player.position + Vector3.UP * 1.05)
	await create_timer(0.5).timeout
	await _capture("pan-in-engine.png")
	arena.camera.size = arena.camera_zoom
	arena.camera.position = arena.player.position + arena.CAMERA_OFFSET
	arena.camera.look_at(arena.player.position)
	arena.hud.show()
	arena._update_hud()
	await create_timer(0.5).timeout
	await _capture("academy-gameplay.png")
	# Walk across the lower avenue at normal input speed; no teleport occurs in
	# this sampled interval. The mouse need not be moved on the user's desktop.
	arena.player.position = Vector3(-10, 0, 18)
	arena.player.reset_physics_interpolation()
	arena.camera.position = arena.player.position + arena.CAMERA_OFFSET
	arena.set_process(true)
	arena.player.set_physics_process(true)
	await create_timer(0.5).timeout
	Input.action_press("right")
	await create_timer(0.75).timeout
	sampling = true
	previous_time = Time.get_ticks_usec()
	await create_timer(2.0).timeout
	sampling = false
	Input.action_release("right")
	await create_timer(0.3).timeout
	await _capture("movement-end.png")
	var frame_times: Array[float] = []
	var screen_steps: Array[float] = []
	for index in range(samples.size()):
		frame_times.append(float(samples[index]["frame_ms"]))
		if index > 0:
			screen_steps.append(absf(float(samples[index]["screen_x"]) - float(samples[index-1]["screen_x"])))
	frame_times.sort()
	screen_steps.sort()
	var report := {"renderer":RenderingServer.get_current_rendering_method(),"resolution":[root.size.x, root.size.y],"samples":samples.size(),"physics_hz":Engine.physics_ticks_per_second,"interpolation_enabled":bool(ProjectSettings.get_setting("physics/common/physics_interpolation")),"trace":samples}
	if not frame_times.is_empty():
		report["median_frame_ms"] = frame_times[frame_times.size()/2]
		report["p95_frame_ms"] = frame_times[mini(frame_times.size()-1, int(frame_times.size()*0.95))]
	if not screen_steps.is_empty():
		report["p95_player_screen_step_px"] = screen_steps[mini(screen_steps.size()-1,int(screen_steps.size()*0.95))]
	var file := FileAccess.open(output_dir.path_join("motion-render-report.json"), FileAccess.WRITE)
	file.store_string(JSON.stringify(report,"\t"))
	print("ACADEMY_MOTION samples=",samples.size()," median_ms=",report.get("median_frame_ms")," p95_ms=",report.get("p95_frame_ms")," screen_step_p95=",report.get("p95_player_screen_step_px"))
	quit(0)

func _sample() -> void:
	if not sampling or arena == null:
		return
	var now := Time.get_ticks_usec()
	var position: Vector3 = arena.player.get_global_transform_interpolated().origin
	var screen: Vector2 = arena.camera.unproject_position(position + Vector3.UP)
	samples.append({"frame_ms":float(now-previous_time)/1000.0,"x":position.x,"z":position.z,"camera_x":arena.camera.position.x,"screen_x":screen.x,"screen_y":screen.y,"draw_calls":Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)})
	previous_time = now
