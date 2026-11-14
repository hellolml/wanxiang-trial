extends SceneTree
var checks:=0
var failures: Array[String]=[]
var runtime
var helper_alive:=false
var launches:=0
var arguments_seen: PackedStringArray=[]
var control_at_launch: Dictionary={}
var test_directory:=""

func check(ok: bool, detail: String) -> void:
	checks+=1
	if not ok:failures.append(detail);push_error(detail)

func frames(count:=3) -> void:
	for i in range(count):await process_frame

func control() -> Dictionary:
	var parsed=JSON.parse_string(FileAccess.get_file_as_string(runtime.control_file))
	return parsed if parsed is Dictionary else {}

func status(value: String, at_sequence: int=-1, detail:="") -> void:
	var file:=FileAccess.open(runtime.status_file,FileAccess.WRITE)
	file.store_string(JSON.stringify({"sequence":runtime.sequence if at_sequence<0 else at_sequence,"state":value,"message":detail}));file.close()
	runtime.poll_runtime()

func fake_launch(_executable: String, args: PackedStringArray) -> int:
	launches+=1;helper_alive=true;arguments_seen=args;control_at_launch=control()
	return 900000+launches

func _initialize() -> void:call_deferred("run")

func run() -> void:
	runtime=root.get_node("ThreeRuntime");runtime.set_process(false)
	test_directory="/tmp/wanxiang-three-runtime-%d"%OS.get_process_id()
	DirAccess.make_dir_recursive_absolute(test_directory)
	runtime.control_file=test_directory.path_join("control.json");runtime.status_file=test_directory.path_join("status.json")
	runtime.executable_override="/fixture/WanxiangRTS";runtime.launch_process=fake_launch;runtime.process_running=func(_pid):return helper_alive
	var arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena;await frames()
	if preload("res://mobile/platform.gd").enabled():
		check(not runtime.supported(),"mobile fallback never enables desktop runtime")
		arena.hub.strategy();arena.hub.overlay.find_child("PracticeRTS",true,false).pressed.emit();await frames(5)
		check(current_scene.scene_file_path=="res://rts/match.tscn","mobile practice retains legacy RTS scene")
		check(current_scene.sim.practice,"mobile practice configuration reaches legacy simulation")
		check(launches==0,"mobile fallback never launches desktop helper")
		finish();return
	check(runtime.supported(),"macOS enables native desktop integration")
	check(runtime.open_entry("invalid")==ERR_UNAVAILABLE,"unknown entry is rejected without scene change")
	check(launches==0,"invalid entry cannot launch a process")
	check(runtime.ENTRIES==["lobby","rts","practice","gallery","rooms","arsenal","saves","settings"],"v0.29 runtime exposes all eight native routes")
	for route in ["lobby","rts","practice","gallery","rooms","arsenal","saves","settings"]:
		arena=current_scene;arena.hub.strategy()
		var old_arena=weakref(arena)
		var button_name: String={"rts":"StartRTS","practice":"PracticeRTS","gallery":"LegionGallery","rooms":"OnlineRTS"}.get(route,"")
		var previous_sequence: int=runtime.sequence
		if button_name.is_empty():
			check(runtime.open_entry(route)==OK,route+" accepts a direct main-menu route")
		else:arena.hub.overlay.find_child(button_name,true,false).pressed.emit()
		await frames(4)
		check(current_scene.scene_file_path==runtime.BRIDGE_SCENE,route+" opens the lightweight bridge scene")
		check(old_arena.get_ref()==null,route+" frees the previous 3D arena")
		check(control().get("entry")==route and control().get("action")=="open",route+" reaches native control payload")
		check(runtime.sequence>previous_sequence,route+" receives a fresh monotonic sequence")
		check(root.get_node("RTSNetwork").phase=="offline","old ENet session is left before native entry")
		check(launches==1,"normal lobby returns reuse the same helper process")
		check(Engine.max_fps==15,"waiting bridge is capped to 15 FPS")
		status("ready",runtime.sequence-1);check(not runtime.host_hidden,"stale ready cannot hide the Godot window")
		status("ready");check(runtime.host_hidden and not RenderingServer.is_render_loop_enabled(),"ready disables Godot rendering while native window is active")
		status("lobby");await frames(4)
		check(current_scene.scene_file_path==runtime.LOBBY_SCENE and current_scene.hub.page=="lobby","native return restores the main lobby")
		check(not runtime.host_hidden and RenderingServer.is_render_loop_enabled(),"native return restores rendering and window visibility")
		check(Engine.max_fps==int(current_scene.hub.store.data.settings.fps),"native return restores the user's FPS setting")
		check(control().action=="open" and helper_alive,"normal return never shuts down helper/server")
	check(control_at_launch.action=="open","initial control exists before process launch")
	check(arguments_seen.has("--parent-pid") and arguments_seen.has(str(OS.get_process_id())),"native helper receives parent process ownership")
	check(arguments_seen.has(runtime.control_file) and arguments_seen.has(runtime.status_file),"native helper receives absolute control/status paths")
	current_scene.hub.modes();check(current_scene.hub.page=="modes","hero adventure remains available after native return")
	current_scene.hub.rooms();await frames(4);check(control().entry=="rooms","direct lobby room route also opens the new runtime")
	status("error",-1,"测试启动错误");check(runtime.state=="error" and not runtime.host_hidden,"native error keeps Godot visible")
	check(current_scene.retry_button.visible and current_scene.back_button.visible,"error scene exposes retry and return")
	status("ready");check(runtime.state=="error" and not runtime.host_hidden,"error state rejects late readiness")
	var error_sequence: int=runtime.sequence
	current_scene.retry_button.pressed.emit();check(runtime.sequence>error_sequence and launches==1,"retry issues a new open to the live helper")
	status("ready");helper_alive=false;runtime.poll_runtime();await frames(4)
	check(current_scene.scene_file_path==runtime.LOBBY_SCENE and not runtime.host_hidden,"helper crash restores the visible lobby")
	check(RenderingServer.is_render_loop_enabled(),"helper crash restores Godot rendering")
	current_scene.hub.start_strategy(false);await frames(4);check(launches==2,"next entry restarts a crashed helper")
	runtime._deadline=0;status("starting")
	check(runtime.state=="error" and control().action=="shutdown","startup timeout sends a bounded exceptional shutdown")
	current_scene.retry_button.pressed.emit();check(runtime._restart_pending and launches==2,"retry waits for a shutting-down helper")
	helper_alive=false;runtime.poll_runtime();check(launches==3 and control().action=="open","retry starts only after the old helper exits")
	status("error",-1,"无法启动");current_scene.back_button.pressed.emit();await frames(4)
	check(control().action=="shutdown" and current_scene.scene_file_path==runtime.LOBBY_SCENE,"abandoned error returns to lobby and cancels late startup")
	helper_alive=false;runtime.poll_runtime();runtime.launch_process=Callable();runtime.executable_override=test_directory.path_join("missing-runtime")
	current_scene.hub.start_strategy(false);await frames(4)
	check(runtime.state=="error" and current_scene.back_button.visible,"missing packaged runtime provides a recoverable error")
	check(runtime.message.contains("v0.29"),"missing runtime points to the matching v0.29 package")
	check(launches==3,"missing runtime never attempts a real process launch")
	current_scene.back_button.pressed.emit();await frames(4)
	check(current_scene.scene_file_path==runtime.LOBBY_SCENE,"missing runtime can return to the main lobby")
	finish()

func finish() -> void:
	runtime.helper_pid=0;runtime.active=false;runtime._restore_host()
	if current_scene:current_scene.queue_free()
	await frames(2)
	for filename in ["control.json","control.json.tmp","status.json"]:
		var path:=test_directory.path_join(filename)
		if FileAccess.file_exists(path):DirAccess.remove_absolute(path)
	DirAccess.remove_absolute(test_directory)
	print("THREE_RUNTIME checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
