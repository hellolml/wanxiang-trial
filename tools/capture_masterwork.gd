extends SceneTree
var out:="/Users/mingliaoli/code/wanxiang-trial/work/masterwork-v014"
func _initialize() -> void:call_deferred("run")
func shot(name:String) -> void:
	await create_timer(.6).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out.path_join(name+".png"))
func run() -> void:
	var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	await create_timer(1.4).timeout
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	await create_timer(.4).timeout
	DisplayServer.window_set_size(Vector2i(1440,900))
	a.hub.gallery_hero="pan";a.hub.gallery_art=false;a.hub.heroes()
	await shot("01-pan-in-game")
	a.select_hero("pan");a.start_adventure();a.camera_zoom=15.5
	for e in a.enemy_records:e.node.set_physics_process(false)
	a.player.position=Vector3(0,0,-20.5);a.player.aim=Vector3.BACK;a.player.reset_physics_interpolation()
	a.hud._toast.hide();await create_timer(2).timeout
	await shot("02-gate-in-game")
	print("MASTERWORK_WORLD renderer=",RenderingServer.get_current_rendering_method()," fps=",Engine.get_frames_per_second()," draws=",Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
	# Static identical-light real-time comparison; no painting or compositing.
	a.queue_free();await process_frame
	var layout=HBoxContainer.new();layout.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.add_child(layout)
	for family in ["refined","masterwork"]:
		var column=VBoxContainer.new();column.size_flags_horizontal=Control.SIZE_EXPAND_FILL;layout.add_child(column)
		var label=Label.new();label.text="v0.13" if family=="refined" else "v0.14";label.add_theme_font_size_override("font_size",26);label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;column.add_child(label)
		var preview=load("res://ui/artifact_preview.gd").new();preview.custom_minimum_size=Vector2(700,820);preview.size_flags_vertical=Control.SIZE_EXPAND_FILL;column.add_child(preview);preview.configure("hero_pan");preview.set_active(true)
		await process_frame;preview.set_process(false);preview._model.free()
		var model=load("res://assets/models/"+family+"/char_pan.glb").instantiate();preview._turntable.add_child(model);model.scale=Vector3.ONE*.53;preview._model=model;preview._turntable.rotation.y=.22
	await shot("03-model-comparison")
	layout.queue_free();await process_frame;quit()
