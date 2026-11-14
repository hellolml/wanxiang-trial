extends SceneTree
## Exercise real emitters under pause, cleanup and stress without changing combat.
var checks := 0
var failures: Array[String] = []
var arena: Variant

func _initialize() -> void:
	_run.call_deferred()

func _check(value: bool, message: String) -> void:
	checks += 1
	if not value:
		failures.append(message)

func _meshes(node: Node, result: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D:
		result.append(node)
	for child in node.get_children():
		_meshes(child, result)

func _visible_nodes() -> Array[MeshInstance3D]:
	var all: Array[MeshInstance3D] = []
	_meshes(arena.combat_vfx, all)
	var visible: Array[MeshInstance3D] = []
	for mesh in all:
		if mesh.is_visible_in_tree():
			visible.append(mesh)
	return visible

func _run() -> void:
	arena = load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.set_process(false)
	arena.set_physics_process(false)
	arena.player.set_physics_process(false)
	arena.combat_vfx.set_physics_process(false)
	arena.pan_skills.set_physics_process(false)
	arena.start_game()
	# This fixture exits before the intro chime finishes; stop its audio playback
	# explicitly so the audio server is not holding the stream at engine shutdown.
	for sound: AudioStreamPlayer in arena.sfx.values():
		sound.stop()
	arena.bots_active = false
	await physics_frame
	var fx: Node3D = arena.combat_vfx
	var health: Array = arena.enemy_records.map(func(record: Dictionary): return record["hp"])
	var origin := Vector3(0, 0, 4)
	var emitters := [
		func(): fx.burst(origin, Color.GOLD, 1.0),
		func(): fx.shield_cast(origin, Vector3.FORWARD, true),
		func(): fx.shield_trail(origin+Vector3.UP, origin+Vector3.UP+Vector3.FORWARD, true),
		func(): fx.storm_cast(origin, 3.0, true),
		func(): fx.storm_strike(origin, 3.0, true),
		func(): fx.block_hit(origin, Vector3.FORWARD, true),
		func(): fx.dash_trail(origin, origin+Vector3.FORWARD*2.0),
		func(): fx.arc(origin+Vector3.UP, origin+Vector3.FORWARD*3.0+Vector3.UP, true),
		func(): fx.totem_cast(origin),
	]
	for index in range(emitters.size()):
		fx.reset()
		emitters[index].call()
		fx._physics_process(0.04)
		_check(not _visible_nodes().is_empty(), "emitter %d has visible geometry" % index)
		fx._physics_process(8.0)
		_check(_visible_nodes().is_empty(), "emitter %d expires fully" % index)
	fx.storm_cast(origin, 3.0, true)
	fx._physics_process(0.1)
	var before: Array = _visible_nodes().map(func(mesh: MeshInstance3D): return mesh.transform)
	arena.help_open = true
	fx._physics_process(20.0)
	var after: Array = _visible_nodes().map(func(mesh: MeshInstance3D): return mesh.transform)
	_check(not before.is_empty() and before == after, "help pauses effect lifetime and motion")
	arena.help_open = false
	fx._physics_process(8.0)
	_check(_visible_nodes().is_empty(), "effects finish after unpausing")
	for index in range(80):
		fx.burst(origin, Color.GOLD, 1.5)
		fx.arc(origin+Vector3.UP, origin+Vector3.FORWARD*3.0+Vector3.UP, true)
	var pooled: Array[MeshInstance3D] = []
	_meshes(fx, pooled)
	_check(pooled.size() <= 160, "repeated hits stay within the 160 mesh budget")
	_check(_visible_nodes().size() <= 160, "visible effects remain bounded under stress")
	_check(health == arena.enemy_records.map(func(record: Dictionary): return record["hp"]), "effects never duplicate gameplay damage")
	arena.player.rules.alive = false
	fx._physics_process(0.016)
	_check(_visible_nodes().is_empty(), "death clears active effects")
	fx.reset()
	_check(_visible_nodes().is_empty(), "explicit reset is safe after death cleanup")
	arena.free()
	await process_frame
	for failure in failures:
		printerr("FAIL: " + failure)
	print("VFX LIFECYCLE: %d assertions, %d failures" % [checks, failures.size()])
	quit(0 if failures.is_empty() else 1)
