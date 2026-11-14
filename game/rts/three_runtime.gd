extends Node
## Owns the native RTS companion, independent of the current Godot scene.
signal state_changed(state: String, message: String)

const BRIDGE_SCENE="res://rts/three_bridge.tscn"
const LOBBY_SCENE="res://scenes/main.tscn"
const ENTRIES=["lobby","rts","practice","gallery","rooms","arsenal","saves","settings"]
const START_TIMEOUT_MS=45000
var helper_pid:=0
var sequence:=0
var entry:="rts"
var state:="idle"
var message:=""
var active:=false
var host_hidden:=false
var control_file:=ProjectSettings.globalize_path("user://three_runtime/control.json")
var status_file:=ProjectSettings.globalize_path("user://three_runtime/status.json")
var executable_override:=""
var launch_process: Callable
var process_running: Callable
var _poll_elapsed:=0.0
var _deadline:=0
var _issued:=false
var _host_captured:=false
var _saved_fps:=60
var _saved_render_loop:=true
var _shutting_down:=false
var _restart_pending:=false

func _ready() -> void:
	process_mode=Node.PROCESS_MODE_ALWAYS

func supported() -> bool:
	# Legacy scene tests opt in explicitly; normal desktop entry always uses the packaged RTS.
	return OS.has_feature("macos") and not preload("res://mobile/platform.gd").enabled() and not bool(get_tree().root.get_meta("legacy_rts_entry",false))

func helper_path() -> String:
	if not executable_override.is_empty():return executable_override
	var packaged:=OS.get_executable_path().get_base_dir().path_join("../Resources/ThreeRuntime/WanxiangRTS.app/Contents/MacOS/WanxiangRTS").simplify_path()
	if not OS.has_feature("editor"):return packaged
	return ProjectSettings.globalize_path("res://../desktop/build/WanxiangRTS.app/Contents/MacOS/WanxiangRTS").simplify_path()

func open_entry(next_entry: String) -> Error:
	if not supported() or next_entry not in ENTRIES:return ERR_UNAVAILABLE
	get_node("/root/RTSNetwork").leave()
	entry=next_entry;active=true;_issued=false;_restart_pending=false
	_set_state("starting","正在启动万象军团…")
	var result:=get_tree().change_scene_to_file(BRIDGE_SCENE)
	if result!=OK:
		active=false;_set_state("error","无法打开战场入口，请重试。")
	return result

func enter_bridge() -> void:
	if not _host_captured:
		_saved_fps=Engine.max_fps;_saved_render_loop=RenderingServer.is_render_loop_enabled();_host_captured=true
	Engine.max_fps=15
	if not active:
		active=true;entry="rts";_issued=false
	if not _issued:retry()

func retry() -> void:
	_restore_host(false)
	active=true;_set_state("starting","正在启动万象军团…")
	if _shutting_down and _helper_running():
		_restart_pending=true;_deadline=Time.get_ticks_msec()+5000;return
	_shutting_down=false;_restart_pending=false
	_launch_current()

func _launch_current() -> void:
	_issued=true
	if not _write_control("open"):
		_fail("无法写入战场启动信息，请检查本机存档目录。",false);return
	if not _helper_running():
		helper_pid=0
		var executable:=helper_path()
		if not launch_process.is_valid() and not FileAccess.file_exists(executable):
			_fail("未找到新版战场组件。请使用完整的 v0.29 应用，或先构建桌面运行时。",false);return
		if DisplayServer.get_name()=="headless" and not launch_process.is_valid():
			_fail("无窗口模式不会启动战场窗口。",false);return
		var arguments:=PackedStringArray(["--parent-pid",str(OS.get_process_id()),"--control-file",control_file,"--status-file",status_file])
		helper_pid=int(launch_process.call(executable,arguments)) if launch_process.is_valid() else OS.create_process(executable,arguments,false)
		if helper_pid<=0:
			helper_pid=0;_fail("战场组件未能启动，请重试。",false);return
	_deadline=Time.get_ticks_msec()+START_TIMEOUT_MS

func _write_control(action: String) -> bool:
	sequence=maxi(sequence+1,int(Time.get_unix_time_from_system()*1000000.0))
	if DirAccess.make_dir_recursive_absolute(control_file.get_base_dir())!=OK:return false
	var temporary:=control_file+".tmp"
	var file:=FileAccess.open(temporary,FileAccess.WRITE)
	if file==null:return false
	file.store_string(JSON.stringify({"sequence":sequence,"action":action,"entry":entry}));file.flush();file.close()
	return DirAccess.rename_absolute(temporary,control_file)==OK

func _helper_running() -> bool:
	if helper_pid<=0:return false
	return bool(process_running.call(helper_pid)) if process_running.is_valid() else OS.is_process_running(helper_pid)

func _process(dt: float) -> void:
	_poll_elapsed+=dt
	if _poll_elapsed<0.1:return
	_poll_elapsed=0.0
	poll_runtime()

func poll_runtime() -> void:
	if helper_pid>0 and not _helper_running():
		helper_pid=0;_shutting_down=false
		if _restart_pending and active:
			_restart_pending=false;_launch_current();return
		if active and state!="error":
			_return_to_lobby("战场窗口已关闭，已返回大厅。");return
	if not active or not _issued:return
	if _restart_pending:
		if Time.get_ticks_msec()>=_deadline:
			_restart_pending=false;_fail("战场组件尚未退出，请稍后重试。",false)
		return
	if FileAccess.file_exists(status_file):
		var data=JSON.parse_string(FileAccess.get_file_as_string(status_file))
		if data is Dictionary:
			var received=data.get("sequence")
			if (received is float or received is int) and int(received)==sequence:_consume_status(data)
	if active and state=="starting" and Time.get_ticks_msec()>=_deadline:
		_fail("战场启动超时。可重试，或返回大厅。",true)

func _consume_status(data: Dictionary) -> void:
	var next: String=str(data.get("state",""))
	if next=="ready":
		if state=="error":return
		_set_state("ready","")
		if not host_hidden:
			host_hidden=true
			if DisplayServer.get_name()!="headless":get_window().hide()
			RenderingServer.set_render_loop_enabled(false)
	elif next=="lobby":_return_to_lobby()
	elif next=="error":_fail(str(data.get("message","战场组件报告错误，请重试。")),false)
	elif next=="starting" and state=="starting":_set_state("starting",str(data.get("message","正在准备战场资源…")))

func _set_state(next: String, detail: String) -> void:
	if state==next and message==detail:return
	state=next;message=detail;state_changed.emit(state,message)

func _fail(detail: String, cancel_launch: bool) -> void:
	if cancel_launch:shutdown()
	_restore_host(false);_set_state("error",detail)

func _restore_host(restore_fps:=true) -> void:
	if _host_captured:
		RenderingServer.set_render_loop_enabled(_saved_render_loop)
		Engine.max_fps=_saved_fps if restore_fps else 15
	if host_hidden:
		host_hidden=false
		if DisplayServer.get_name()!="headless":
			get_window().show();get_window().grab_focus()
	if restore_fps:_host_captured=false

func _return_to_lobby(notice:="") -> void:
	if not active:return
	active=false;_issued=false;_restart_pending=false;_restore_host()
	_set_state("lobby",notice)
	if not notice.is_empty():get_tree().root.set_meta("three_runtime_notice",notice)
	get_tree().change_scene_to_file.call_deferred(LOBBY_SCENE)

func return_from_error() -> void:
	# Normal in-game returns keep the helper and its server alive. Only an
	# abandoned startup/error is cancelled so it cannot open a late window.
	if state!="error":return
	shutdown();_return_to_lobby()

func shutdown() -> void:
	if helper_pid>0:
		_write_control("shutdown");_shutting_down=true

func _exit_tree() -> void:
	shutdown();_restore_host()
