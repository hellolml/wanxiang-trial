extends SceneTree
var out:="/Users/mingliaoli/code/wanxiang-trial/work/hair-v017"
const Preview=preload("res://ui/artifact_preview.gd")
const Names={"pan":"磐 · 盾卫","xian":"弦 · 游侠","deng":"灯 · 机巧师"}
func _initialize() -> void:call_deferred("run")
func shot(name:String) -> void:
	await create_timer(.4).timeout;await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out.path_join(name+".png"))
func card(parent:Control,hero:String,family:String,title:String,width:float) -> Control:
	var column=VBoxContainer.new();column.size_flags_horizontal=Control.SIZE_EXPAND_FILL;parent.add_child(column)
	var label=Label.new();label.text=title;label.add_theme_font_size_override("font_size",24);label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;column.add_child(label)
	var preview=Preview.new();preview.custom_minimum_size=Vector2(width,810);preview.size_flags_vertical=Control.SIZE_EXPAND_FILL;column.add_child(preview);preview.configure("hero_"+hero);preview.set_active(true)
	await process_frame;preview.set_process(false);preview._model.free()
	var model=load("res://assets/models/"+family+"/char_"+hero+".glb").instantiate();preview._turntable.add_child(model);model.scale=Vector3.ONE*.53;preview._model=model;preview._turntable.rotation.y=0
	for ap:AnimationPlayer in model.find_children("*","AnimationPlayer",true,false):
		for clip in ap.get_animation_list():
			if String(clip).replace("|","/").get_file().to_lower()=="idle":ap.play(clip);ap.seek(.12,true);ap.pause()
	var camera:Camera3D=preview._viewport.get_camera_3d();camera.size=.57;camera.position=Vector3(0,1.10,-3);camera.look_at(Vector3(0,1.06 if hero!="deng" else 1.00,0))
	return preview
func run() -> void:
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED);DisplayServer.window_set_size(Vector2i(1440,900));await create_timer(.5).timeout
	var heroes:Array=Names.keys() if OS.get_environment("HAIR_HERO").is_empty() else [OS.get_environment("HAIR_HERO")]
	for hero:String in heroes:
		var layout=HBoxContainer.new();layout.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.add_child(layout)
		await card(layout,hero,"tailored-v016",Names[hero]+" / v0.16",680)
		await card(layout,hero,"hair-v017",Names[hero]+" / v0.17",680)
		for view in {"01-front":0.0,"02-three-quarter":-.60,"03-side":-1.35,"04-back":PI}:
			for col in layout.get_children():col.get_child(1)._turntable.rotation.y={"01-front":0.0,"02-three-quarter":-.60,"03-side":-1.35,"04-back":PI}[view]
			await shot(hero+"-"+view)
		layout.queue_free();await process_frame
	if heroes.size()==3:
		var lineup=HBoxContainer.new();lineup.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.add_child(lineup)
		for hero:String in heroes:
			var preview=await card(lineup,hero,"hair-v017",Names[hero]+" / v0.17",460);preview._viewport.get_camera_3d().size=.80;preview._turntable.rotation.y=-.25
		await shot("05-three-portraits")
		for col in lineup.get_children():
			var camera:Camera3D=col.get_child(1)._viewport.get_camera_3d();camera.size=1.7;camera.position=Vector3(.25,.80,-3);camera.look_at(Vector3(0,.65,0))
		await shot("06-three-heroes")
		for motion in ["run","attack"]:
			for col in lineup.get_children():
				for ap:AnimationPlayer in col.get_child(1)._model.find_children("*","AnimationPlayer",true,false):
					for clip in ap.get_animation_list():
						if String(clip).replace("|","/").get_file().to_lower()==motion:ap.play(clip);ap.seek(.2 if motion=="run" else .3,true);ap.pause()
			await shot("07-"+motion)
		lineup.queue_free();await process_frame
		for hero:String in heroes:
			var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear();await create_timer(.6).timeout
			a.hub.gallery_hero=hero;a.hub.gallery_art=false;a.hub.heroes();await shot(hero+"-08-character-page")
			a.select_hero(hero);a.start_adventure();a.camera_zoom=14.5
			for enemy in a.enemy_records:enemy.node.set_physics_process(false)
			a.player.position=Vector3(0,0,-19.5);a.player.aim=Vector3.BACK;a.player.reset_physics_interpolation();a.hud._toast.hide();await create_timer(1).timeout;await shot(hero+"-09-combat")
			a.queue_free();await process_frame
	quit()
