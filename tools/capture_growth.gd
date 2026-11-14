extends SceneTree
## Real rendered arena. The showcase build is a controlled test fixture, not a save.
class CaptureArena:
	extends "res://arena.gd"
	var cursor := Vector3(0,0,-1)
	func mouse_ground_point() -> Vector3:
		return cursor
var arena: Variant
var output_dir := ""
func _initialize() -> void:
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with("--out="):
			output_dir = argument.trim_prefix("--out=")
	if output_dir.is_empty():
		output_dir = ProjectSettings.globalize_path("res://../work/qa/growth/visual")
	DirAccess.make_dir_recursive_absolute(output_dir)
	_run.call_deferred()
func capture(filename: String) -> void:
	await RenderingServer.frame_post_draw
	var result := root.get_texture().get_image().save_png(output_dir.path_join(filename))
	print("GROWTH_CAPTURE ",filename," result=",result)
func button_in(node: Node) -> Button:
	if node is Button:
		return node
	for child in node.get_children():
		var result := button_in(child)
		if result != null:
			return result
	return null
func equip_to(id: String, rank: int) -> void:
	while arena.growth.rank(id)<rank:
		arena.growth.offered.assign([id])
		assert(arena.growth.choose(id))
func _run() -> void:
	arena = CaptureArena.new()
	root.add_child(arena)
	arena.start_game()
	arena.bots_active = false
	arena.set_physics_process(false)
	await create_timer(0.2).timeout
	Input.action_press("right")
	await create_timer(0.2).timeout
	Input.action_release("right")
	assert(arena.player.aim.is_equal_approx(Vector3.RIGHT))
	arena.grant_xp(30)
	arena._show_next_upgrade()
	await create_timer(0.2).timeout
	assert(arena.hud._choice_cards.get_child_count()==3)
	for preview in arena.hud._choice_previews:
		assert(preview.has_model())
	await capture("01-first-choice.png")
	button_in(arena.hud._choice_cards.get_child(0)).pressed.emit()
	assert(arena.player.rules.artifact_level("artifact_orbit_blades")==1)
	assert(arena.passive_items.snapshot()["blade_count"]==3)
	await create_timer(0.25).timeout
	await capture("02-three-orbit-blades.png")
	# Level 12 showcase: only ten choices invested, within eleven earned rewards.
	arena.grant_xp(arena.growth.threshold(12)-arena.xp)
	for id in ["artifact_orbit_blades","artifact_storm_sprite"]:
		equip_to(id,3)
	equip_to("artifact_charge_pin",1)
	equip_to("artifact_conduction_ring",1)
	equip_to("skill_storm",3)
	arena.pending_rewards.clear()
	arena.growth.offered.clear()
	arena.passive_items.refresh()
	arena.hud._toast.hide()
	arena.player.position = Vector3(0,0,1.5)
	arena.player.aim = Vector3(0.5,0,1).normalized()
	arena.player.reset_physics_interpolation()
	arena.camera_zoom = 12.0
	arena.camera.position = arena.player.position+arena.CAMERA_OFFSET
	for enemy in arena.enemy_records:
		enemy["hp"] = 1800.0
	var target = arena.enemy_records[0]
	target["node"].position = Vector3(2.3,0,1.6)
	target["position"] = target["node"].position
	target["hp"] = 1800.0
	await create_timer(0.65).timeout
	assert(arena.passive_items.snapshot()["blade_count"]==5)
	assert(arena.passive_items.snapshot()["sprite_model_ready"])
	assert(arena.passive_items.snapshot()["orbit_models_ready"])
	assert(arena.passive_items.snapshot()["orbit_hits"]>0)
	assert(arena.passive_items.snapshot()["sprite_shots"]>0)
	await capture("03-upgraded-passives.png")
	arena.cursor = Vector3(0,0,-1)
	var key := InputEventKey.new()
	key.physical_keycode = KEY_2
	key.pressed = true
	arena._unhandled_input(key)
	assert(arena.pan_skills._storms[0]["settings"]["storm_pulses"]==5)
	await create_timer(0.46).timeout
	await capture("04-storm-and-passives.png")
	arena.choosing = true
	arena.growth.offered.assign(["artifact_charge_pin","artifact_echo_coil","skill_shield_throw"])
	arena.hud.show_upgrade_choice(arena.growth.make_offer(arena.rng),arena.level)
	await create_timer(0.2).timeout
	await capture("05-item-and-skill-upgrades.png")
	var clock_before: float = arena.passive_items.snapshot()["clock"]
	await create_timer(0.2).timeout
	assert(is_equal_approx(clock_before,arena.passive_items.snapshot()["clock"]))
	arena.hud._choice.hide()
	for preview in arena.hud._choice_previews:
		assert(preview._viewport==null)
	arena.choosing = false
	arena._toggle_help()
	await capture("06-growth-help.png")
	print("GROWTH_VISUAL_SMOKE passed=true choices=true real_models=true upgraded_hits=true paused_orbits=true")
	for audio_player in arena.sfx.values():
		audio_player.stop()
	await create_timer(0.2).timeout
	arena.free()
	await create_timer(0.2).timeout
	quit(0)
