extends SceneTree
var out:="/Users/mingliaoli/code/wanxiang-trial/work/courtyard-v018"
var prefix:=OS.get_environment("SCENE_CAPTURE_TAG")
var benchmark:=OS.get_environment("SCENE_CAPTURE_BENCH")=="1"
func _initialize() -> void:call_deferred("run")
func shot(name:String) -> void:
	await create_timer(.7).timeout;await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out.path_join(prefix+name+".png"))
func run() -> void:
	var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	a.hub.store.path=out.path_join("capture-profile.json")
	await create_timer(.4).timeout;a.start_adventure();a.set_process(false);a.set_physics_process(false);a.adventure.set_process(false);a.adventure.set_physics_process(false)
	# Room construction resumes after a physics frame to spawn NPCs. Freeze them
	# after that continuation, so every inspection angle has the same actor state.
	await physics_frame;await physics_frame
	for e in a.enemy_records:e.node.set_physics_process(false)
	a.player.set_physics_process(false);a.player.position=Vector3(0,0,-19.5);a.player.aim=Vector3.BACK;a.player.reset_physics_interpolation();a.hud._toast.hide()
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED);DisplayServer.window_set_size(Vector2i(1440,900));await create_timer(.5).timeout
	var views={"01-gate":[Vector3(0,2,-25),Vector3(10,17,11),16.0],"02-workshop":[Vector3(8.5,1,-16.8),Vector3(-9,11,8),10.0],"03-gallery":[Vector3(-11,1.3,-15),Vector3(11,14,12),13.0],"04-garden-wall":[Vector3(-6.7,.5,-13.5),Vector3(8,10,10),8.5],"05-gameplay":[Vector3(0,.1,-18.5),Vector3(10,16,12),18.0],"06-overview":[Vector3(0,0,0),Vector3(24,40,30),53.0]}
	# Track the actual architecture footprint across packaged versions.
	views["02-workshop"]=[a.academy.get_node("WorkshopStructure").position+Vector3(0,-.2,0),Vector3(8,8,12),9.0]
	var metrics={}
	for name:String in views:
		var data:Array=views[name];a.camera.global_position=data[0]+data[1];a.camera.look_at(data[0]);a.camera.size=data[2]
		a.hud._root.visible=name=="05-gameplay"
		var timings:Array[float]=[]
		if benchmark:
			await create_timer(1.5).timeout
			var previous:=Time.get_ticks_usec();var until:=previous+2000000
			while Time.get_ticks_usec()<until:
				await process_frame
				var now:=Time.get_ticks_usec();timings.append(float(now-previous)/1000.);previous=now
			timings.sort()
		await shot(name)
		metrics[name]={"fps":Engine.get_frames_per_second(),"draw_calls":Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME),"rendered_primitives":Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME)}
		metrics[name]["viewport_pixels"]=str(root.get_texture().get_size())
		if not timings.is_empty():
			metrics[name]["median_frame_ms"]=timings[timings.size()/2]
			metrics[name]["p95_frame_ms"]=timings[mini(timings.size()-1,int(timings.size()*.95))]
	var f=FileAccess.open(out.path_join(prefix+"capture-metrics.json"),FileAccess.WRITE);f.store_string(JSON.stringify(metrics,"  "));f.close()
	a.queue_free();await process_frame;quit()
