extends SceneTree
var failures: Array[String]=[]
var count:=0
var arena
func check(value: bool, label: String) -> void:
	count+=1
	if not value:failures.append(label);push_error(label)
func frames(n: int) -> void:
	for i in range(n):await physics_frame
func _initialize() -> void:call_deferred("run")
func run() -> void:
	root.set_meta("legacy_rts_entry",true) # This suite verifies the preserved Godot RTS.
	arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena);arena.sfx.clear()
	var store=preload("res://meta/profile_store.gd").new("user://hub_test.json")
	store.data.slots.clear()
	arena.hub.store=store
	check(arena.hub.page=="lobby" and not arena.is_simulating(),"launch opens paused lobby")
	arena.hub.overlay.find_child("HeroArchive",true,false).pressed.emit()
	check(arena.hub.page=="modes","lobby button opens mode selection")
	for node in arena.hub.overlay.find_children("*","Button",true,false):
		if node.text.begins_with("进入训练"):
			node.pressed.emit()
			break
	check(is_instance_valid(arena.hero_selector) and arena.hero_selector.mode=="training","training card opens correct hero selection")
	arena.hero_selector.back()
	await frames(1)
	check(arena.hub.page=="lobby","character selection back returns to lobby")
	for method in ["settings","heroes","items","saves","rooms"]:
		arena.hub.call(method)
		check(is_instance_valid(arena.hub.overlay) and arena.menu_open,method+" opens")
	var room=root.get_node("RTSNetwork")
	room.phase="lobby";room.capacity=32;room.port=27991
	for squads in [2,8,32]:
		room.squad_count=squads;arena.hub._room_changed()
		check(arena.hub.overlay.find_child("RoomGroups",true,false).get_selected_id()==squads and arena.hub.overlay.find_child("RoomPort",true,false).value==27991,"joined room reflects host team rules and port %d"%squads)
	room.leave()
	arena.hub.update_setting("volume",37)
	var reread=preload("res://meta/profile_store.gd").new("user://hub_test.json")
	check(reread.data.settings.volume==37,"settings persist")
	arena.hub.settings()
	arena.hub.binding_action="block"
	var key:=InputEventKey.new();key.physical_keycode=KEY_Z;key.pressed=true
	arena.hub._input(key)
	check(InputMap.action_has_event("block",key),"rebinding updates input map")
	check(arena.hud._skill_cooldowns.guard.key_label.text=="Z","rebinding updates combat shortcut")
	arena.hub.update_setting("keys",preload("res://meta/profile_store.gd").DEFAULT_KEYS.duplicate())
	arena.hub.new_slot("1")
	arena.hero_selector.overlay.find_child("Choose_xian",true,false).pressed.emit()
	await frames(4)
	check(arena.hero_id=="xian" and arena.is_simulating(),"new slot goes through hero selection into adventure")
	check(store.valid_slot(store.data.slots.get("1",{})),"first room autosaves valid checkpoint")
	arena.growth.level=3;arena.growth.xp=70;arena.level=3;arena.xp=70
	arena.growth.skill_levels.skill_attack=2
	arena.growth.skill_levels.skill_gale_vortex=3
	arena.growth.spell_slots.assign(["skill_tide_pool","skill_gale_vortex"])
	arena.player.rules.set_artifact_level("artifact_echo_mirror",2)
	arena.player.rules.set_artifact_level("artifact_orbit_blades",2)
	arena.growth.apply_stats()
	arena.player.rules.hp=250
	arena.adventure.coins=123;arena.adventure.awakening="echo"
	arena.adventure.banked_xp=18
	arena.adventure.enter_room(5,"contract")
	await frames(4)
	check(int(store.data.slots["1"].stage)==5,"next room updates checkpoint")
	arena.hub.pause_menu()
	var time: float=arena.elapsed
	await frames(5)
	check(is_equal_approx(arena.elapsed,time),"menu freezes battle")
	arena.hub.close()
	check(arena.is_simulating(),"resume unpauses battle")
	arena.queue_free();await process_frame
	arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena);arena.sfx.clear();arena.hub.store=reread
	reread=preload("res://meta/profile_store.gd").new("user://hub_test.json")
	arena.hub.store=reread
	arena.hub.load_slot("1")
	await frames(8)
	check(arena.hero_id=="xian" and arena.adventure.stage==5 and arena.adventure.route=="contract","reload restores hero and route")
	check(arena.level==3 and arena.growth.rank("skill_attack")==2 and arena.growth.rank("artifact_orbit_blades")==2,"reload restores growth and items")
	check(arena.growth.spell_slots==["skill_tide_pool","skill_gale_vortex"] and arena.growth.rank("skill_gale_vortex")==3 and arena.growth.rank("artifact_echo_mirror")==2,"reload restores new item, secret spell ranks and equipped slots")
	check(arena.hud._skill_cooldowns.arcane_b_cd.title_label.text=="卷岚","restored spell slot appears in HUD")
	check(arena.adventure.banked_xp==18 and arena.adventure.coins==123 and arena.adventure.awakening=="echo" and arena.player.rules.hp==250,"reload restores health currency awakening")
	arena.adventure.finish(false,"test")
	check(reread.data.slots["1"].ended,"death ends saved run")
	check(not reread.valid_slot({"hero":"unknown"}),"invalid save rejected")
	arena.queue_free();await process_frame
	DirAccess.remove_absolute("user://hub_test.json")
	print("HUB_TEST checks=",count," failures=",failures)
	quit(0 if failures.is_empty() else 1)
