extends SceneTree
var out:="/Users/mingliaoli/code/wanxiang-trial/work/tailored-v016"
const Preview=preload("res://ui/artifact_preview.gd")
const Names={"pan":"磐 · 盾卫","xian":"弦 · 游侠","deng":"灯 · 机巧师"}
func _initialize() -> void:call_deferred("run")
func shot(name:String) -> void:
	await create_timer(.4).timeout;await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out.path_join(name+".png"))
func card(parent:Control,hero:String,path:String,title:String,width:float=680) -> Control:
	var column=VBoxContainer.new();column.size_flags_horizontal=Control.SIZE_EXPAND_FILL;parent.add_child(column)
	var label=Label.new();label.text=title;label.add_theme_font_size_override("font_size",24);label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;column.add_child(label)
	var preview=Preview.new();preview.custom_minimum_size=Vector2(width,810);preview.size_flags_vertical=Control.SIZE_EXPAND_FILL;column.add_child(preview);preview.configure("hero_"+hero);preview.set_active(true)
	await process_frame;preview.set_process(false);preview._model.free()
	var model=load(path).instantiate();preview._turntable.add_child(model);model.scale=Vector3.ONE*.53;preview._model=model;preview._turntable.rotation.y=-.30
	for ap:AnimationPlayer in model.find_children("*","AnimationPlayer",true,false):
		for clip in ap.get_animation_list():
			if String(clip).replace("|","/").get_file().to_lower()=="idle":ap.play(clip);ap.seek(.12,true);ap.pause()
	return preview
func run() -> void:
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED);DisplayServer.window_set_size(Vector2i(1440,900));await create_timer(.5).timeout
	for hero in Names:
		var layout=HBoxContainer.new();layout.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.add_child(layout)
		var old_path="res://assets/models/"+("portrait-v015" if hero=="pan" else "heroes-v015")+"/char_"+hero+".glb"
		await card(layout,hero,old_path,Names[hero]+" / v0.15")
		await card(layout,hero,"res://assets/models/tailored-v016/char_"+hero+".glb",Names[hero]+" / v0.16")
		await shot(hero+"-01-comparison")
		for col in layout.get_children():
			var preview=col.get_child(1);var camera:Camera3D=preview._viewport.get_camera_3d()
			camera.size=.88;camera.position=Vector3(.25,.80,-3);camera.look_at(Vector3(0,.57,0))
		await shot(hero+"-02-clothing-closeup")
		layout.queue_free();await process_frame
	var lineup=HBoxContainer.new();lineup.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.add_child(lineup)
	for hero in Names:
		var preview=await card(lineup,hero,"res://assets/models/tailored-v016/char_"+hero+".glb",Names[hero]+" / v0.16",460)
		preview._viewport.get_camera_3d().size=1.70
	await shot("03-three-heroes")
	for motion in ["run","attack","block_loop"]:
		for col in lineup.get_children():
			var preview=col.get_child(1)
			for ap:AnimationPlayer in preview._model.find_children("*","AnimationPlayer",true,false):
				for clip in ap.get_animation_list():
					if String(clip).replace("|","/").get_file().to_lower()==motion:ap.play(clip);ap.seek(.20 if motion=="run" else .30,true);ap.pause()
		await shot("04-"+motion)
		if motion=="run":
			for phase in [.0,.4,.6]:
				for col in lineup.get_children():
					for ap:AnimationPlayer in col.get_child(1)._model.find_children("*","AnimationPlayer",true,false):
						ap.seek(phase,true);ap.pause()
				await shot("04-run-phase-%02d"%int(phase*100))
	lineup.queue_free();await process_frame
	for hero in Names:
		var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear();await create_timer(.6).timeout
		a.hub.gallery_hero=hero;a.hub.gallery_art=false;a.hub.heroes();await shot(hero+"-05-character-page")
		a.select_hero(hero);a.start_adventure();a.camera_zoom=14.5
		for enemy in a.enemy_records:enemy.node.set_physics_process(false)
		a.player.position=Vector3(0,0,-19.5);a.player.aim=Vector3.BACK;a.player.reset_physics_interpolation();a.hud._toast.hide();await create_timer(1).timeout;await shot(hero+"-06-combat")
		a.queue_free();await process_frame
	quit()
