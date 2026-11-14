extends SceneTree
var host
func _initialize() -> void:call_deferred("run")
func frames(n: int) -> void:
	for i in range(n):await process_frame
func capture(path: String) -> void:
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(path)
func run() -> void:
	root.mode=Window.MODE_WINDOWED;root.size=Vector2i(1440,900)
	host=load("res://rts/match.tscn").instantiate();root.add_child(host)
	await frames(30)
	host.paused=true
	await capture("/Users/mingliaoli/code/wanxiang-trial/work/rts-v022/01-base.png")
	host.hud.tab="生产";host.hud.rebuild_catalog()
	for e in host.sim.entities.values():
		if e.team==0 and not e.building and e.kind!="miner":host.selected.append(e.id)
	host.hud.refresh()
	await frames(3)
	await capture("/Users/mingliaoli/code/wanxiang-trial/work/rts-v022/02-army.png")
	host.focus=Vector2(64,48);host.zoom=48;host.update_camera()
	host.sim.ai_enabled=false
	host.sim.modules[0]=["water","shock","echo"]
	host.sim.modules[1]=["frost","ember","split"]
	host.selected.clear()
	for i in range(12):
		var a=host.sim.spawn("tank" if i%4==0 else "ranger",0,Vector2(53+i%3*1.9,43+int(i/3)*2.4))
		var b=host.sim.spawn("guard" if i%3==0 else "ranger",1,Vector2(71+i%3*1.9,43+int(i/3)*2.4))
		host.sim.issue(0,[a.id],"attack_move",Vector2(72,48));host.sim.issue(1,[b.id],"attack_move",Vector2(54,48))
		host.selected.append(a.id)
	host.sim.update_fog();host.sync_views(1);host.update_fog_texture();host.hud.tab="万象";host.hud.rebuild_catalog()
	# This third image is an explicitly staged battle/technology QA fixture.
	for i in range(24):
		host.sim.tick(.1);host.consume_events();host.sync_views(.1);await frames(2)
	host.hud.refresh()
	await capture("/Users/mingliaoli/code/wanxiang-trial/work/rts-v022/03-reaction-fixture.png")
	print("RTS_CAPTURE completed")
	quit()
