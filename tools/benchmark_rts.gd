extends SceneTree
var samples: Array=[]
var counts: Array=[]
func _initialize() -> void:call_deferred("run")
func run() -> void:
	root.mode=Window.MODE_WINDOWED;root.size=Vector2i(1440,900)
	var host=load("res://rts/match.tscn").instantiate();root.add_child(host)
	host.sim.ai_enabled=false;host.focus=Vector2(64,48);host.zoom=58;host.update_camera()
	host.sim.modules=[["water","shock","echo"],["water","frost","split"]]
	for i in range(40):
		for team in range(2):
			var e=host.sim.spawn("ranger",team,Vector2(52+team*22+(i%5)*1.4,35+int(i/5)*2.5))
			host.sim.issue(team,[e.id],"attack_move",Vector2(75 if team==0 else 52,48))
	for i in range(60):await process_frame
	var last:=Time.get_ticks_usec()
	for i in range(300):
		await process_frame
		var now:=Time.get_ticks_usec();samples.append((now-last)/1000.0);last=now
		counts.append(host.sim.entities.size())
	samples.sort();counts.sort()
	var result: Dictionary={"fixture":"80 extra rangers with researched modules, in active combat; not a normal opening","window":"1440x900","renderer":"GL Compatibility","frames":samples.size(),"frame_ms_median":samples[150],"frame_ms_p95":samples[285],"entities_min":counts[0],"entities_max":counts[-1],"draw_calls":Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME),"primitives":Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME),"fps_cap":Engine.max_fps,"resolution_scale":root.scaling_3d_scale}
	var file:=FileAccess.open("/Users/mingliaoli/code/wanxiang-trial/work/rts-v022/benchmark.json",FileAccess.WRITE);file.store_string(JSON.stringify(result,"  "));file.close()
	print("RTS_BENCHMARK ",JSON.stringify(result));quit()
