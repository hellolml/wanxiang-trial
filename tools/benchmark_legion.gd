extends SceneTree
var baseline:=false
func _initialize() -> void:call_deferred("run")
func run() -> void:
	baseline="--baseline" in OS.get_cmdline_user_args()
	root.mode=Window.MODE_WINDOWED;root.size=Vector2i(1440,900)
	var host=load("res://rts/match.tscn").instantiate();root.add_child(host)
	host.paused=true;host.sim.ai_enabled=false;host.focus=Vector2(64,48);host.zoom=48;host.update_camera()
	if baseline:
		for view in host.views.values():view.queue_free()
		host.views.clear();host.models=load("/Users/mingliaoli/code/wanxiang-trial/work/rts-v025/baseline/models_perf.gd").new()
	for team in range(2):
		host.sim.modules[team]=["water","shock","echo"]
		for i in range(40):
			var unit=host.sim.spawn(["ranger","guard","tank","siege"][i%4],team,Vector2(52+team*22+(i%5)*1.2,32+int(i/5)*3))
			unit.hp*=30;unit.max_hp*=30
			host.sim.issue(team,[unit.id],"attack_move",Vector2(75 if team==0 else 52,48))
	host.sim.update_fog();host.sync_views(1);host.update_fog_texture()
	if "--no-unit-shadows" in OS.get_cmdline_user_args():
		for e in host.sim.entities.values():
			if e.building:continue
			for mesh in host.views[e.id].find_children("*","MeshInstance3D",true,false):mesh.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	if "--no-animation" in OS.get_cmdline_user_args():
		for view in host.views.values():
			for player in view.find_children("*","AnimationPlayer",true,false):player.active=false
	Engine.max_fps=0;DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	DisplayServer.window_move_to_foreground()
	# Let deferred GL pipeline compilation and initial simulation settle before sampling.
	var warmup_until:=Time.get_ticks_msec()+4000
	while Time.get_ticks_msec()<warmup_until:await process_frame
	var samples: Array=[];var simulation: Array=[];var process_samples: Array=[];var last:=Time.get_ticks_usec()
	for i in range(300):
		# Equal game time for both renderers: faster drawing must not benchmark an earlier battle.
		var sim_started:=Time.get_ticks_usec();host.sim.tick(.035);simulation.append((Time.get_ticks_usec()-sim_started)/1000.0);host.consume_events()
		await process_frame
		process_samples.append(Performance.get_monitor(Performance.TIME_PROCESS)*1000)
		var now:=Time.get_ticks_usec();samples.append((now-last)/1000.0);last=now
	samples.sort();simulation.sort();process_samples.sort()
	var result: Dictionary={"fixture":"80 extra mixed troops, high HP, water/shock/echo; exactly 10.5 simulated seconds over 300 frames; graphics stress fixture, not a normal opening","baseline":baseline,"frames":samples.size(),"frame_ms_median":samples[150],"frame_ms_p95":samples[285],"frame_ms_max":samples[-1],"sim_ms_median":simulation[150],"sim_ms_p95":simulation[285],"draw_calls":Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME),"primitives":Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME),"viewport":str(root.get_texture().get_size()),"resolution_scale":root.scaling_3d_scale,"rendered_models":host.views.size(),"entities":host.sim.entities.size(),"v_sync":false,"fps_cap":0}
	var filename: String="baseline" if baseline else "refined"
	if "--no-unit-shadows" in OS.get_cmdline_user_args():filename="unshadowed"
	if "--no-animation" in OS.get_cmdline_user_args():filename="unanimated"
	result.process_ms_median=process_samples[150]
	var f:=FileAccess.open("/Users/mingliaoli/code/wanxiang-trial/work/rts-v025/benchmark-"+filename+".json",FileAccess.WRITE);f.store_string(JSON.stringify(result,"  "));f.close()
	DisplayServer.window_move_to_foreground();RenderingServer.force_draw();root.get_texture().get_image().save_png("/Users/mingliaoli/code/wanxiang-trial/work/rts-v025/battle-"+filename+".png")
	print("LEGION_BENCHMARK ",JSON.stringify(result));host.queue_free();await process_frame;quit()
