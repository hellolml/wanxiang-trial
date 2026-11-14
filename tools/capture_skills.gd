extends SceneTree
## Capture real game rendering with reproducible keyboard actions and ground aim.
class CaptureArena:
	extends "res://arena.gd"
	var cursor := Vector3(0, 0, -2)
	func mouse_ground_point() -> Vector3:
		return cursor

var arena: Variant
var output_dir := ""

func _initialize() -> void:
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with("--out="):
			output_dir = argument.trim_prefix("--out=")
	if output_dir.is_empty():
		output_dir = ProjectSettings.globalize_path("res://../work/qa/skills")
	DirAccess.make_dir_recursive_absolute(output_dir)
	_run.call_deferred()

func _capture(filename: String) -> void:
	await RenderingServer.frame_post_draw
	var result := root.get_texture().get_image().save_png(output_dir.path_join(filename))
	print("SKILL_CAPTURE ", filename, " result=", result)

func _press_key(key: Key) -> void:
	var event := InputEventKey.new()
	event.physical_keycode = key
	event.pressed = true
	arena._unhandled_input(event)

func _run() -> void:
	arena = CaptureArena.new()
	root.add_child(arena)
	arena.start_game()
	arena.bots_active = false
	# Keep the real actor and skill physics running; arena progression is held
	# so pickup dialogs do not interrupt the reproducible visual sequence.
	arena.set_physics_process(false)
	await create_timer(0.5).timeout
	Input.action_press("right")
	await create_timer(0.3).timeout
	Input.action_release("right")
	await create_timer(0.15).timeout
	assert(arena.player.aim.is_equal_approx(Vector3.RIGHT), "right movement must turn and retain facing")
	await _capture("01-move-right.png")
	Input.action_press("left")
	await create_timer(0.3).timeout
	Input.action_release("left")
	await create_timer(0.15).timeout
	assert(arena.player.aim.is_equal_approx(Vector3.LEFT), "left movement must turn independently of cursor")
	await _capture("02-move-left.png")
	for item in arena.ITEMS:
		arena.player.rules.equip_artifact(item)
	arena.level = 4
	arena.xp = 120
	arena.player.position = Vector3(0, 0, 2)
	arena.player.reset_physics_interpolation()
	arena.cursor = Vector3(5, 0, 2)
	arena.player.aim_at_cursor()
	arena.player.rules.charge = 55.0
	arena.camera.position = arena.player.position + arena.CAMERA_OFFSET
	await create_timer(0.25).timeout
	_press_key(KEY_1)
	assert(arena.pan_skills.snapshot()["shield_in_flight"], "key 1 dispatch must launch a shield")
	await create_timer(0.19).timeout
	await _capture("03-returning-shield.png")
	await create_timer(1.0).timeout
	arena.cursor = Vector3(0, 0, -1)
	arena.player.aim_at_cursor()
	arena.place_totem(Vector3(0, 0, -0.5))
	arena.place_totem(Vector3(0, 0, -2.0))
	arena.player.rules.charge = 55.0
	_press_key(KEY_2)
	assert(arena.pan_skills.snapshot()["storm_count"] == 1, "key 2 dispatch must create a storm")
	await create_timer(0.46).timeout
	await _capture("04-storm-field.png")
	arena._toggle_help()
	await _capture("05-controls.png")
	arena._toggle_help()
	arena.choosing = true
	for index in range(arena.ITEMS.size()):
		arena.hud.show_artifact_choice([arena.ITEMS[index]])
		await create_timer(0.25).timeout
		assert(arena.hud._choice_previews[0].has_model(), "upgrade must display the actual artifact model")
		await _capture("06-artifact-%d.png" % index)
	arena.hud.show_artifact_choice(arena.ITEMS)
	await create_timer(0.25).timeout
	await _capture("07-three-artifact-previews.png")
	arena.hud._choice.hide()
	for preview in arena.hud._choice_previews:
		assert(preview._viewport == null and not preview.is_processing(), "closed preview must release its renderer")
	arena.choosing = false
	arena.hud.hide()
	arena.set_process(false)
	arena.artifact_display.set_physics_process(false)
	for record in arena.artifact_display.displays:
		record["model"].rotation.y = PI + 0.2
	arena.camera.position = Vector3(0, 10, 20)
	arena.camera.look_at(Vector3(0, 0.6, 11))
	arena.camera.size = 9.2
	await create_timer(0.25).timeout
	await _capture("08-artifact-collection.png")
	print("SKILL_VISUAL_SMOKE passed=true directional_input=true keyboard_skills=true")
	quit(0)
