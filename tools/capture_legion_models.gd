extends SceneTree
var output:="/Users/mingliaoli/code/wanxiang-trial/work/rts-v025/models-before.png"
func _initialize() -> void:call_deferred("run")
func run() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--output="):output=arg.trim_prefix("--output=")
	root.mode=Window.MODE_WINDOWED;root.size=Vector2i(1440,900)
	var ui:=Control.new();root.add_child(ui);ui.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var background:=ColorRect.new();background.color=Color("0e1b27");ui.add_child(background);background.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var grid:=GridContainer.new();grid.columns=3;grid.position=Vector2(16,16);grid.add_theme_constant_override("h_separation",12);grid.add_theme_constant_override("v_separation",12);ui.add_child(grid)
	var models=load("res://rts/models.gd").new()
	var catalog=load("res://rts/catalog.gd")
	for kind in ["guard","ranger","commander","miner","tank","siege"]:
		var col:=VBoxContainer.new();grid.add_child(col)
		var holder:=SubViewportContainer.new();holder.custom_minimum_size=Vector2(460,374);col.add_child(holder)
		var viewport:=SubViewport.new();viewport.size=Vector2i(920,808);viewport.own_world_3d=true;viewport.render_target_update_mode=SubViewport.UPDATE_ALWAYS;holder.add_child(viewport);holder.stretch=true
		var world:=Node3D.new();viewport.add_child(world)
		var model: Node3D=models.make(kind,0,true);world.add_child(model)
		var ground:=MeshInstance3D.new();var plane:=PlaneMesh.new();plane.size=Vector2(200,200);ground.mesh=plane
		var material:=StandardMaterial3D.new();material.albedo_color=Color("465564");material.roughness=.9;ground.material_override=material;world.add_child(ground)
		var env:=WorldEnvironment.new();var e:=Environment.new();e.background_mode=Environment.BG_COLOR;e.background_color=Color("283e50");e.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR;e.ambient_light_color=Color("b2c4df");e.ambient_light_energy=.48;e.tonemap_mode=Environment.TONE_MAPPER_FILMIC;env.environment=e;world.add_child(env)
		var light:=DirectionalLight3D.new();light.rotation_degrees=Vector3(-48,-32,0);light.light_color=Color("ffe5b9");light.light_energy=1.05;light.shadow_enabled=true;world.add_child(light)
		var fill:=DirectionalLight3D.new();fill.rotation_degrees=Vector3(-20,145,0);fill.light_color=Color("8db9ee");fill.light_energy=.45;world.add_child(fill)
		var camera:=Camera3D.new();camera.projection=Camera3D.PROJECTION_ORTHOGONAL;camera.size=4.35 if kind in ["guard","ranger","commander"] else 5.15;camera.position=Vector3(3.5,2.9,5);world.add_child(camera);camera.look_at(Vector3(0,1.18 if kind in ["guard","ranger","commander"] else .8,0));camera.current=true
		var label:=Label.new();label.text=catalog.UNITS[kind].name;label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;label.add_theme_font_override("font",load("res://assets/fonts/NotoSansCJKsc-Regular.otf"));label.add_theme_font_size_override("font_size",23);label.add_theme_color_override("font_color",Color("e9c88d"));col.add_child(label)
	for i in range(8):await process_frame
	await RenderingServer.frame_post_draw;root.get_texture().get_image().save_png(output)
	print("LEGION_CAPTURE ",output);quit()
