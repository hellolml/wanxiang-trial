extends SceneTree
func _initialize() -> void:call_deferred("run")
func shot(name: String) -> void:
	await create_timer(0.5).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("res://../work/qa/heroes/"+name+".png")
func run() -> void:
	var arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	await process_frame
	arena.request_hero_selection("adventure")
	await shot("01-selection")
	arena.hero_selector.choose("xian")
	await create_timer(0.7).timeout
	arena.player.aim=Vector3.FORWARD
	arena.pan_skills.cast_shield()
	await shot("02-xian")
	arena.adventure.awakening=""
	arena.adventure.stage=3
	arena.adventure.show_room_reward()
	await shot("03-xian-awakening")
	for audio in arena.sfx.values():audio.stop()
	arena.queue_free()
	await process_frame
	arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	await process_frame
	arena.request_hero_selection("adventure")
	arena.hero_selector.choose("deng")
	await create_timer(0.6).timeout
	arena.place_totem(Vector3(-2,0,4))
	arena.place_totem(Vector3(2,0,4))
	arena.pan_skills.cast_storm()
	await shot("04-deng")
	arena._toggle_help()
	await shot("05-deng-help")
	for audio in arena.sfx.values():audio.stop()
	arena.queue_free()
	await create_timer(0.2).timeout
	quit()
