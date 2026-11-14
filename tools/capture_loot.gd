extends SceneTree
## Render a controlled encounter using the real NPCs, damage authority and pickup path.
class CaptureArena:
	extends "res://arena.gd"
	var cursor := Vector3(0,0,1)
	func mouse_ground_point() -> Vector3:
		return cursor
var arena: Variant
var output_dir := ""
func _initialize() -> void:
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with("--out="):
			output_dir = argument.trim_prefix("--out=")
	if output_dir.is_empty():
		output_dir = ProjectSettings.globalize_path("res://../work/qa/loot/visual")
	DirAccess.make_dir_recursive_absolute(output_dir)
	_run.call_deferred()
func capture(name: String) -> void:
	await RenderingServer.frame_post_draw
	assert(root.get_texture().get_image().save_png(output_dir.path_join(name))==OK)
	print("LOOT_CAPTURE ",name)
func _run() -> void:
	arena = CaptureArena.new()
	root.add_child(arena)
	arena.start_game()
	arena.set_physics_process(false)
	arena.bots_active = false
	arena.player.position = Vector3(0,0,4)
	arena.player.aim = Vector3.BACK
	arena.player.reset_physics_interpolation()
	arena.camera_zoom = 13.0
	arena.camera.position = arena.player.position + arena.CAMERA_OFFSET
	arena.hud._toast.hide()
	var npcs: Array = []
	for record in arena.enemy_records:
		if record.get("kind","")=="npc":
			npcs.append(record)
	var scout: Dictionary = npcs[0]
	var gunner: Dictionary = npcs[1]
	assert(npcs.size()==4)
	assert(scout["node"].snapshot()["real_model"] and gunner["node"].snapshot()["real_model"])
	scout["node"].position = Vector3(-2.8,0,2.1)
	gunner["node"].position = Vector3(2.8,0,2.1)
	for record in [scout,gunner]:
		record["node"].visual.rotation.y = PI+0.2
		record["node"].reset_physics_interpolation()
	await create_timer(0.35).timeout
	await capture("01-new-npc-models.png")
	arena.bots_active = true
	var before: Vector3 = scout["node"].position
	await create_timer(0.4).timeout
	assert(scout["node"].position.distance_to(before)>0.1)
	await capture("02-npc-chase.png")
	arena.bots_active = false
	# Real damage kills them; each NPC must add exactly one ground artifact.
	arena._damage_enemy(scout,float(scout["max_hp"]))
	arena._damage_enemy(gunner,float(gunner["max_hp"]))
	assert(arena.loot_pickups.snapshot()["items"]==2)
	var before_duplicate: int = arena.loot_pickups.snapshot()["items"]
	arena._damage_enemy(scout,float(scout["max_hp"]))
	assert(arena.loot_pickups.snapshot()["items"]==before_duplicate)
	await create_timer(1.1).timeout
	assert(not scout["node"].visible and not gunner["node"].visible)
	await capture("03-npc-actual-drops.png")
	# All five pickup meshes are shown together for visual inspection.
	arena.loot_pickups.clear()
	for i in range(arena.growth.ITEM_IDS.size()):
		assert(arena.loot_pickups.spawn_item(Vector3((i-2)*2.0,0,1.3),arena.growth.ITEM_IDS[i]))
	arena.player.position = Vector3(0,0,5)
	arena.player.reset_physics_interpolation()
	arena.camera.position = arena.player.position + arena.CAMERA_OFFSET
	await create_timer(0.8).timeout
	assert(arena.loot_pickups.snapshot()["count"]==5)
	await capture("04-five-ground-items.png")
	# Move to the first actual item; normal pickup should grant it and generate orbiters.
	var first: Dictionary = arena.loot_pickups.drops[0]
	var first_id: String = first["id"]
	arena.player.position = first["position"]
	arena.player.reset_physics_interpolation()
	await create_timer(0.18).timeout
	assert(arena.player.rules.artifact_level(first_id)==1)
	assert(arena.passive_items.snapshot()["blade_count"]==3)
	assert(arena.loot_pickups.snapshot()["count"]==4)
	await capture("05-loot-equips-passive.png")
	# Repeat a physical drop to exercise automatic rank-up, without a level offer.
	assert(arena.loot_pickups.spawn_item(arena.player.position,first_id))
	await create_timer(0.65).timeout
	assert(arena.player.rules.artifact_level(first_id)==2)
	assert(arena.passive_items.snapshot()["blade_count"]==4)
	await capture("06-loot-upgrades-passive.png")
	arena._show_next_upgrade()
	await create_timer(0.25).timeout
	assert(arena.choosing)
	await capture("07-level-choice-after-loot.png")
	print("NPC_LOOT_VISUAL_SMOKE passed=true animated_npcs=true distinct_models=true real_kill_drops=true loot_equip=true loot_upgrade=true")
	for audio in arena.sfx.values():
		audio.stop()
	await create_timer(0.2).timeout
	arena.free()
	await create_timer(0.2).timeout
	quit(0)
