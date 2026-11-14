extends SceneTree
var failures: Array[String] = []
var checks := 0
func _initialize() -> void: call_deferred("run")
func check(ok: bool, message: String) -> void:
	checks += 1
	if not ok: failures.append(message); push_error(message)
func run() -> void:
	var arena = load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.sfx.clear()
	arena.start_adventure()
	await process_frame
	await process_frame
	check(arena.player.animation != null, "Pan imported animation controller exists")
	for clip in ["idle","run","attack","block_enter","block_loop","block_hit","block_exit","dash","hurt","death"]:
		arena.player.play_motion(clip, true)
		check(arena.player.current_motion == clip, "import resolves playable motion: "+clip)
	for hero in ["pan","xian","deng"]:
		arena.hud.configure_hero(hero, arena.growth.NAMES if hero == "pan" else arena.HeroCatalog.KITS[hero])
		for resolution in [Vector2i(1280,800), Vector2i(1920,1080)]:
			root.size = resolution
			await process_frame
			await process_frame
			var bounds: Rect2 = arena.hud._root.get_global_rect()
			for key in arena.hud._skill_panels:
				var panel: Control = arena.hud._skill_panels[key]
				check(bounds.encloses(panel.get_global_rect()), "%s %s skill fits %s" % [hero,key,resolution])
			for slot in arena.hud._artifact_slots:
				check(bounds.encloses(slot.panel.get_global_rect()), "%s artifact fits %s" % [hero,resolution])
	check(arena.pan_skills.cast_shield(), "polished thrown shield instantiates through actual cast")
	await physics_frame
	arena.queue_free()
	await process_frame
	print("POLISH_INTEGRATION checks=%d failures=%s" % [checks,failures])
	quit(0 if failures.is_empty() else 1)
