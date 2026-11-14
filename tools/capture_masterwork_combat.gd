extends SceneTree
func _initialize() -> void:call_deferred("run")
func run() -> void:
	var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear();a.start_adventure()
	await create_timer(1.5).timeout
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	await create_timer(.6).timeout
	DisplayServer.window_set_size(Vector2i(1440,810))
	a.camera_zoom=18.0
	a.player.position=Vector3(0,0,-18.5);a.player.reset_physics_interpolation();a.player.aim=Vector3.BACK
	var index:=0
	for e in a.enemy_records:
		e.node.set_physics_process(false)
		e.node.position=Vector3(-2.5 if index%2==0 else 2.8,0,-21.2+index*.5)
		e.position=e.node.position;e.node.reset_physics_interpolation();e.hp=2000.0;e.max_hp=2000.0
		e.node._face(a.player.position-e.position);index+=1
	for id in ["artifact_orbit_blades","artifact_storm_sprite","artifact_tide_pearl","artifact_storm_cell"]:a.player.rules.set_artifact_level(id,2)
	a.growth.apply_stats();a.passive_items.refresh();a.artifact_display.refresh()
	await create_timer(2.5).timeout
	a.wanxiang._spell("skill_tide_pool",a.player.position,Vector3(-1,0,-20),7,false)
	a.wanxiang._spell("skill_gale_vortex",a.player.position,Vector3(-1,0,-20),8,false)
	await create_timer(.35).timeout
	a.hud._toast.hide();a._update_hud()
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("/Users/mingliaoli/code/wanxiang-trial/work/masterwork-v014/04-combat-in-game.png")
	print("PASSIVE_MODELS ",a.passive_items.snapshot())
	print("MASTERWORK_COMBAT_CAPTURE renderer=",RenderingServer.get_current_rendering_method()," fps=",Engine.get_frames_per_second())
	a.queue_free();await process_frame;quit()
