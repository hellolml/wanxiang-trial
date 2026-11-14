extends SceneTree
func _initialize() -> void:call_deferred("run")
func shot(name: String) -> void:
	await create_timer(0.3).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("res://../work/qa/exploration/"+name+".png")
func run() -> void:
	var arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);arena.sfx.clear();arena.start_adventure()
	await create_timer(0.2).timeout
	for enemy in arena.enemy_records:enemy.node.set_physics_process(false)
	Input.action_press("overview");await create_timer(0.5).timeout;await shot("01-expanded-map");Input.action_release("overview")
	var events=arena.adventure.exploration
	arena.player.position=events.sites[0].at+Vector3(0,0,2);arena.player.reset_physics_interpolation();await shot("02-supply")
	events.interact();await shot("03-supply-choice");events.choose("cancel",events.generation)
	arena.adventure.show_room_reward();arena.adventure.choose(arena.adventure.allowed[0],arena.adventure.generation)
	arena.player.position=arena.adventure.Layout.EXIT;events.interact();await shot("04-route")
	arena.queue_free();await process_frame;await create_timer(0.3).timeout;quit()
