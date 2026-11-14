extends RefCounted
const DEFAULT_KEYS={"left":KEY_A,"right":KEY_D,"forward":KEY_W,"back":KEY_S,"block":KEY_Q,"dash":KEY_SPACE,"totem":KEY_E,"shield_throw":KEY_1,"storm":KEY_2,"interact":KEY_F,"overview":KEY_TAB,"restart":KEY_R,"arcane_a":KEY_3,"arcane_b":KEY_4,"builds":KEY_B}
const KEY_NAMES={"left":"向左","right":"向右","forward":"向前","back":"向后","block":"防御","dash":"位移","totem":"部署","shield_throw":"主动技能一","storm":"主动技能二","interact":"交互","overview":"全景地图","restart":"重新开始","arcane_a":"秘术一","arcane_b":"秘术二","builds":"万象构筑"}
const FILE="user://profile_v1.json"
var path:=FILE
var data: Dictionary={"version":1,"settings":{"volume":80,"mute":false,"fullscreen":true,"vsync":true,"fps":120,"msaa":2,"zoom":19,"resolution_scale":1.0,"screen_relative_movement":true},"slots":{}}
func _init(file_path: String=FILE) -> void:
	preload("res://mobile/platform.gd").defaults(data.settings)
	path=file_path
	if file_path==FILE:
		for argument in OS.get_cmdline_user_args():
			if argument.begins_with("--profile="):path=argument.trim_prefix("--profile=")
	if FileAccess.file_exists(path):
		var parsed=JSON.parse_string(FileAccess.get_file_as_string(path))
		if parsed is Dictionary and parsed.get("version")==1:
			if parsed.get("settings") is Dictionary:
				for key in data.settings:
					var value=parsed.settings.get(key)
					if typeof(value)==typeof(data.settings[key]) or (value is float and data.settings[key] is int):data.settings[key]=value
				if parsed.settings.get("keys") is Dictionary:
					var bindings: Dictionary=DEFAULT_KEYS.duplicate()
					for action in bindings:
						var value=parsed.settings["keys"].get(action)
						if (value is float or value is int) and int(value)>0:bindings[action]=int(value)
					data.settings["keys"]=bindings
			if parsed.get("slots") is Dictionary:
				for id in ["1","2","3"]:
					if parsed.slots.get(id) is Dictionary:data.slots[id]=parsed.slots[id]
func save() -> bool:
	var file=FileAccess.open(path+".tmp",FileAccess.WRITE)
	if file==null:return false
	file.store_string(JSON.stringify(data))
	file.close()
	return DirAccess.rename_absolute(path+".tmp",path)==OK
func apply(host: Node3D) -> void:
	var s: Dictionary=data.settings
	host.screen_relative_movement=bool(s.screen_relative_movement)
	var keys: Dictionary=s.get("keys",DEFAULT_KEYS)
	for action in DEFAULT_KEYS:
		InputMap.action_erase_events(action)
		var event:=InputEventKey.new()
		event.physical_keycode=int(keys.get(action,DEFAULT_KEYS[action]))
		InputMap.action_add_event(action,event)
	for action in {"left":KEY_LEFT,"right":KEY_RIGHT,"forward":KEY_UP,"back":KEY_DOWN}:
		var event:=InputEventKey.new()
		event.physical_keycode={"left":KEY_LEFT,"right":KEY_RIGHT,"forward":KEY_UP,"back":KEY_DOWN}[action]
		InputMap.action_add_event(action,event)
	if host.hud!=null:
		for key in {"guard":"block","dash_cd":"dash","totem_cd":"totem","shield_throw_cd":"shield_throw","storm_cd":"storm","arcane_a_cd":"arcane_a","arcane_b_cd":"arcane_b"}:
			var action: String={"guard":"block","dash_cd":"dash","totem_cd":"totem","shield_throw_cd":"shield_throw","storm_cd":"storm","arcane_a_cd":"arcane_a","arcane_b_cd":"arcane_b"}[key]
			host.hud._skill_cooldowns[key]["key_label"].text=OS.get_keycode_string(int(keys.get(action,DEFAULT_KEYS[action])))
	AudioServer.set_bus_volume_db(0,linear_to_db(clampf(float(s.volume)/100,0.001,1)))
	AudioServer.set_bus_mute(0,bool(s.mute))
	Engine.max_fps=clampi(int(s.fps),0,240)
	host.get_viewport().msaa_3d=clampi(int(s.msaa),0,3)
	host.get_viewport().scaling_3d_scale=clampf(float(s.resolution_scale),0.5,1.0)
	if host.mobile_enabled:
		Engine.max_fps=30 if int(s.fps)<60 else 60
	host.camera_zoom=clampf(float(s.zoom),12,28)
	if DisplayServer.get_name()!="headless" and not OS.has_feature("android"):
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN if s.fullscreen else DisplayServer.WINDOW_MODE_WINDOWED)
		DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_ENABLED if s.vsync else DisplayServer.VSYNC_DISABLED)
func valid_slot(slot: Dictionary) -> bool:
	for key in ["xp","hp","kills","elapsed","coins"]:
		if not slot.get(key) is float and not slot.get(key) is int:return false
	if not slot.get("route") is String or not slot.get("awakening") is String:return false
	if not slot.get("hero","") in ["pan","xian","deng"]:return false
	if int(slot.get("stage",-1))<0 or int(slot.get("stage",8))>7:return false
	return slot.get("skills") is Dictionary and slot.get("items") is Dictionary and int(slot.get("level",0)) in range(1,9)
