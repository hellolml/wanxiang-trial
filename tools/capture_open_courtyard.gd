extends SceneTree
const Layout=preload("res://adventure/chapter_layout.gd")
var out:="/Users/mingliaoli/code/wanxiang-trial/work/open-courtyard-v019"
var prefix:=OS.get_environment("OPEN_CAPTURE_TAG")
var a
var report:Dictionary={}
func _initialize() -> void:call_deferred("run")
func shot(name:String) -> void:
	await create_timer(1.3).timeout
	# Measure before PNG readback/compression, which can otherwise appear as a
	# large "frame drop" in the screenshot's FPS counter.
	var times:Array[float]=[];var previous:=Time.get_ticks_usec();var until:=previous+1200000
	while Time.get_ticks_usec()<until:
		await process_frame
		var now:=Time.get_ticks_usec();times.append(float(now-previous)/1000.);previous=now
	times.sort()
	await RenderingServer.frame_post_draw
	var frame:=root.get_texture().get_image();frame.save_png(out.path_join(prefix+name+".png"))
	report[name]={"player":str(a.player.position),"camera":str(a.camera.position),"image_size":str(frame.get_size()),"median_ms":times[times.size()/2],"p95_ms":times[mini(times.size()-1,int(times.size()*.95))],"draw_calls":Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)}
func move_world(direction:Vector3,duration:float) -> void:
	# The actor currently reads movement action strengths on the world X/Z axes.
	var input:=Vector2(direction.x,direction.z)
	Input.action_press("right" if input.x>=0 else "left",absf(input.x))
	Input.action_press("back" if input.y>=0 else "forward",absf(input.y))
	await create_timer(duration).timeout
	for key in ["left","right","forward","back"]:Input.action_release(key)
func locate(at:Vector3) -> void:
	a.player.position=at;a.player.reset_physics_interpolation();a.player.velocity=Vector3.ZERO
	a.camera.position=at+a.CAMERA_OFFSET
func run() -> void:
	a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear();a.hub.store.path=out.path_join("capture-profile.json")
	a.start_adventure();await physics_frame;await physics_frame;await physics_frame
	a.set_physics_process(false);a.adventure.set_physics_process(false)
	for e in a.enemy_records:e.node.set_physics_process(false)
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED);await create_timer(.7).timeout
	DisplayServer.window_set_size(Vector2i(1280,800));await create_timer(.5).timeout
	a.hud._toast.hide();a.camera_zoom=21
	locate(Vector3(24,0,0));await shot("01-east-before")
	await move_world(Vector3.RIGHT,2.0);await shot("02-east-crossed")
	locate(Layout.site_position(2,0)+Vector3(0,0,3));await shot("03-outer-workshop")
	locate(Vector3(0,0,20));await move_world(Vector3.BACK,2.0);await shot("04-south-crossed")
	locate(Vector3(0,0,-20));await move_world(Vector3.FORWARD,2.0);await shot("05-north-crossed")
	# Capture the actual post-reward state, then open and cancel the portal menu.
	for enemy in a.enemy_records.duplicate():a._damage_enemy(enemy,99999)
	a.adventure._physics_process(1.0)
	while a.adventure.phase=="reward":
		if a.choosing and not a.growth.offered.is_empty():a.hud._select_upgrade(a.growth.offered[0],a.hud._offer_generation)
		else:a.adventure._physics_process(.1)
		await process_frame
	a.adventure.choose(a.adventure.allowed[0],a.adventure.generation)
	locate(Layout.EXIT+Vector3(0,0,1.4));a.player.aim=Vector3.FORWARD;a.hud._toast.hide();await shot("06-north-portal")
	a.adventure.exploration.interact();await shot("07-portal-routes")
	a.adventure.choose("explore",a.adventure.generation)
	a.hud._toast.hide();Input.action_press("overview");await create_timer(1.0).timeout;await shot("08-overview");Input.action_release("overview")
	var file:=FileAccess.open(out.path_join(prefix+"capture-report.json"),FileAccess.WRITE);file.store_string(JSON.stringify(report,"  "));file.close()
	a.queue_free();await process_frame;quit()
