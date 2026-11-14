extends SceneTree
func _initialize() -> void: call_deferred("run")
func shot(name: String) -> void:
	await create_timer(0.4).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("res://../work/qa/adventure/"+name+".png")
func run() -> void:
	var arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	await shot("01-menu")
	arena.start_adventure()
	await create_timer(1.5).timeout
	await shot("02-first-fight")
	for enemy: Dictionary in arena.enemy_records.duplicate(): arena._damage_enemy(enemy,99999)
	await create_timer(1.2).timeout
	while arena.adventure.phase=="reward":
		if arena.choosing and not arena.growth.offered.is_empty(): arena.hud._select_upgrade(arena.growth.offered[0],arena.hud._offer_generation)
		await process_frame
	await shot("03-loot")
	arena.adventure.choose(arena.adventure.allowed[0],arena.adventure.generation)
	arena.player.position=arena.adventure.Layout.EXIT
	arena.adventure.exploration.interact()
	await shot("04-route")
	arena.adventure.modal.hide()
	arena.adventure.enter_room(7,"")
	await create_timer(0.6).timeout
	await shot("05-boss")
	for enemy: Dictionary in arena.enemy_records.duplicate(): arena._damage_enemy(enemy,99999)
	await shot("06-victory")
	for audio in arena.sfx.values(): audio.stop()
	arena.queue_free()
	await create_timer(0.15).timeout
	quit()
