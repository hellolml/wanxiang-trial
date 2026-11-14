extends SceneTree
## Real collision and exploration checks for the expanded courtyard.
var failures: Array[String] = []
var checks := 0

func _initialize() -> void:
	_run.call_deferred()

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)

func _run() -> void:
	var arena: Variant = load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.set_physics_process(false)
	arena.player.set_physics_process(false)
	await physics_frame
	await physics_frame
	arena.start_game()
	arena.bots_active = false
	var bounds: Rect2 = arena.get_play_bounds()
	_check(bounds.size == Vector2(60, 50), "play bounds expose the expanded 60 by 50 metre courtyard")
	_check(arena.player.position == arena.get_spawn_position(), "spawn lies on the shared academy layout")
	_check(arena.camera.physics_interpolation_mode == Node.PHYSICS_INTERPOLATION_MODE_OFF, "manually tracked camera is not interpolated twice")
	_check(bool(ProjectSettings.get_setting("physics/common/physics_interpolation")), "physics interpolation is active in the playable project")
	# These positions are beyond the old 11m clamp. Deployment must be possible.
	for position in [Vector3(-23,0,8), Vector3(23,0,8), Vector3(0,0,-20)]:
		arena.player.position = position
		var target: Vector3 = position + Vector3(1.5,0,0)
		_check(arena.place_totem(target), "outer courtyard is a real deployable play area: %s" % target)
	_check(not arena._valid_deploy(Vector3(31,0,0)), "deployment outside the arena boundary is rejected")
	_check(not arena._valid_deploy(Vector3(-12,0,12)), "pool water is blocked for deployment")
	_check(not arena._valid_deploy(Vector3(-22,0,-15)), "pavilion platform is blocked for deployment")
	_check(arena._clear_path(Vector3(-7,0,12),Vector3(-17,0,12)), "projectiles can cross low pool water without an invisible air wall")
	_check(not arena._valid_deploy(Vector3(-23,0,12)), "reserve chest cannot overlap a deployed totem")
	_check(not arena._valid_deploy(Vector3(-5.7,0,7)), "lamp post cannot overlap a deployed totem")
	# Sweep the actual actor against a pool edge and a boundary wall.
	arena.player.position = Vector3(-7.5,0,12)
	await physics_frame
	var pool_hit: KinematicCollision3D = arena.player.move_and_collide(Vector3(-5,0,0))
	_check(pool_hit != null and arena.player.position.x > -9, "player cannot enter a pool through its visible stone lip")
	arena.player.position = Vector3(28,0,0)
	await physics_frame
	var wall_hit: KinematicCollision3D = arena.player.move_and_collide(Vector3(5,0,0))
	_check(wall_hit != null, "outer balustrade stops a physical actor sweep")
	# Main avenue and both lower side routes must remain connected and unobstructed.
	for route in [[Vector3(0,0,10),Vector3(0,0,-10)], [Vector3(0,0,18),Vector3(-23,0,18)], [Vector3(0,0,18),Vector3(23,0,18)]]:
		_check(arena._clear_path(route[0],route[1]), "wide ground route remains open: %s" % str(route))
	var first_cache: Dictionary = arena.caches[0]
	arena.player.position = first_cache["position"] + Vector3(1.5,0,0)
	var previous_xp: int = arena.xp
	_check(arena._open_nearby_cache(), "F interaction can claim a nearby reserve")
	_check(arena.xp == previous_xp + 40 and first_cache["opened"], "reserve awards exactly forty experience and records claimed state")
	_check(not arena._open_nearby_cache() and arena.xp == previous_xp + 40, "the same reserve cannot award experience twice")
	arena.player.position = Vector3.ZERO
	_check(not arena._open_nearby_cache(), "reserve cannot be claimed from across the map")
	arena.player.position = arena.caches[1]["position"]
	arena.help_open = true
	_check(not arena._open_nearby_cache(), "paused help does not allow a reserve claim")
	arena.help_open = false
	arena.player.rules.alive = false
	_check(not arena._open_nearby_cache(), "a dead player cannot claim a reserve")
	for sound: AudioStreamPlayer in arena.sfx.values():
		sound.stop()
	await create_timer(0.2).timeout
	arena.free()
	await create_timer(0.2).timeout
	for failure in failures:
		printerr("FAIL: "+failure)
	print("ACADEMY NAVIGATION: %d assertions, %d failures" % [checks, failures.size()])
	quit(0 if failures.is_empty() else 1)
