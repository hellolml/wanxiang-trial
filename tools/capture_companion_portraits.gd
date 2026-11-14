extends SceneTree
var out:="/Users/mingliaoli/code/wanxiang-trial/work/heroes-v015"
func _initialize() -> void:call_deferred("run")
func shot(name:String) -> void:
	await create_timer(.6).timeout;await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out.path_join(name+".png"))
func run() -> void:
	var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	await create_timer(1.2).timeout;DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	await create_timer(.3).timeout;DisplayServer.window_set_size(Vector2i(1440,900))
	for hero in ["xian","deng"]:
		a.hub.gallery_hero=hero;a.hub.gallery_art=false;a.hub.heroes();await shot(hero+"-01-character-page")
	a.queue_free();await process_frame
	for hero in ["xian","deng"]:
		a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear();await create_timer(.6).timeout
		a.select_hero(hero);a.start_adventure();a.camera_zoom=14.5
		for e in a.enemy_records:e.node.set_physics_process(false)
		a.player.position=Vector3(0,0,-19.5);a.player.aim=Vector3.BACK;a.player.reset_physics_interpolation()
		a.hud._toast.hide();await create_timer(1.3).timeout;await shot(hero+"-02-combat-distance")
		a.queue_free();await process_frame
	for hero in ["xian","deng"]:
		var layout=HBoxContainer.new();layout.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.add_child(layout)
		for family in ["refined","heroes-v015"]:
			var column=VBoxContainer.new();column.size_flags_horizontal=Control.SIZE_EXPAND_FILL;layout.add_child(column)
			var label=Label.new();label.text=("弦" if hero=="xian" else "灯")+"   /   "+("v0.14.1" if family=="refined" else "v0.15");label.add_theme_font_size_override("font_size",26);label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;column.add_child(label)
			var preview=load("res://ui/artifact_preview.gd").new();preview.custom_minimum_size=Vector2(700,820);preview.size_flags_vertical=Control.SIZE_EXPAND_FILL;column.add_child(preview);preview.configure("hero_"+hero);preview.set_active(true)
			await process_frame;preview.set_process(false);preview._model.free()
			var model=load("res://assets/models/"+family+"/char_"+hero+".glb").instantiate();preview._turntable.add_child(model);model.scale=Vector3.ONE*.53;preview._model=model;preview._turntable.rotation.y=0
			for ap:AnimationPlayer in model.find_children("*","AnimationPlayer",true,false):
				for clip in ap.get_animation_list():
					if String(clip).replace("|","/").get_file().to_lower()=="idle":ap.play(clip);ap.advance(.01)
		await shot(hero+"-03-live-comparison")
		for column in layout.get_children():
			var preview=column.get_child(1);var cam:Camera3D=preview._viewport.get_camera_3d()
			cam.size=.47;cam.position=Vector3(.4,1.15,-3);cam.look_at(Vector3(0,1.065 if hero=="xian" else 1.00,0))
		await shot(hero+"-04-live-face-comparison")
		layout.queue_free();await process_frame
	var poses=HBoxContainer.new();poses.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.add_child(poses)
	for hero in ["xian","deng"]:
		var column=VBoxContainer.new();column.size_flags_horizontal=Control.SIZE_EXPAND_FILL;poses.add_child(column)
		var label=Label.new();label.text=("弦 · 游侠" if hero=="xian" else "灯 · 机巧师")+" / v0.15 实时模型";label.add_theme_font_size_override("font_size",26);label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;column.add_child(label)
		var preview=load("res://ui/artifact_preview.gd").new();preview.custom_minimum_size=Vector2(700,820);preview.size_flags_vertical=Control.SIZE_EXPAND_FILL;column.add_child(preview);preview.configure("hero_"+hero);preview.set_active(true)
		await process_frame;preview.set_process(false);preview._turntable.rotation.y=-.45
		var cam:Camera3D=preview._viewport.get_camera_3d();cam.size=1.65;cam.position=Vector3(.6,1.2,-3);cam.look_at(Vector3(0,.65,0))
	await shot("06-live-companion-models")
	for column in poses.get_children():
		var preview=column.get_child(1)
		for ap:AnimationPlayer in preview._model.find_children("*","AnimationPlayer",true,false):
			for clip in ap.get_animation_list():
				if String(clip).replace("|","/").get_file().to_lower()=="attack":ap.play(clip);ap.seek(.30,true);ap.pause()
	await shot("05-live-attack-poses")
	poses.queue_free();await process_frame;quit()
