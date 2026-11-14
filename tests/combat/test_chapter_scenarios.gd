extends SceneTree
var arena
var failures: Array[String]=[]
var checks:=0
func check(ok: bool, title: String) -> void:
	checks+=1
	if not ok:
		failures.append(title)
		push_error(title)
func frames(count: int) -> void:
	for i in range(count):
		arena.player.rules.hp=arena.player.rules.max_hp
		await physics_frame
func _initialize() -> void: call_deferred("run")
func run() -> void:
	arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.sfx.clear()
	await physics_frame
	arena.start_adventure()
	await frames(3)
	var chapter=arena.adventure
	var enemy=arena.enemy_records[0]
	var actor=enemy["node"]
	arena.player.position=Vector3(-5,0,-4)
	actor.position=Vector3(-5,0,3)
	actor.reset_physics_interpolation()
	await frames(240)
	check(actor.position.z < -1.0,"pathfinding routes around blocking cover")
	arena._damage_enemy(enemy,9999)
	await frames(1250)
	check(not enemy["alive"],"chapter enemy does not respawn after twenty seconds")
	chapter.enter_room(1,"skill")
	await frames(3)
	actor=arena.enemy_records[0]["node"]
	actor.position=Vector3(0,0,-2)
	actor.reset_physics_interpolation()
	arena.player.position=Vector3(0,0,4)
	actor.special_cd=0
	await frames(2)
	check(actor.rush_warning>0,"charge announces its locked direction")
	var warning: float=actor.rush_warning
	var position: Vector3=actor.position
	arena.help_open=true
	await frames(90)
	check(is_equal_approx(actor.rush_warning,warning) and actor.position.is_equal_approx(position),"pause freezes rush warning and movement")
	arena.help_open=false
	arena.player.position+=Vector3(5,0,0)
	var health: float=arena.player.rules.hp
	await frames(105)
	check(actor.rush_warning==0 and (actor.recovery>0 or actor.stagger>0),"rush ends with a punishable recovery")
	chapter.enter_room(2,"device")
	await frames(3)
	for record: Dictionary in arena.enemy_records:
		if record.get("role","")=="device":arena._damage_enemy(record,9999)
	check(chapter.waves_left==0,"destroying generator cancels reinforcements")
	chapter.enter_room(2,"escort")
	await frames(3)
	chapter.waves_left=0
	for record: Dictionary in arena.enemy_records.duplicate():arena._damage_enemy(record,9999)
	arena.player.position=Vector3(10,0,7)
	var progress_before: float=chapter.escort_progress
	await frames(60)
	check(is_equal_approx(chapter.escort_progress,progress_before) and chapter.phase=="combat","escort waits for player even after enemies cleared")
	for i in range(1600):
		arena.player.position=chapter.target.position
		await physics_frame
		if chapter.phase!="combat": break
	check(chapter.escort_progress>=1 and chapter.phase=="reward","escort completion opens rewards")
	# Exercise genuine flying-shield damage on the final hit, not only direct damage calls.
	arena.hud._choice.hide()
	arena.pending_rewards.clear()
	arena.growth.offered.clear()
	chapter.enter_room(7,"")
	await frames(3)
	var boss=arena.enemy_records[0]
	boss["hp"]=1
	arena.player.position=boss["node"].position+Vector3(0,0,3)
	arena.player.aim=Vector3.FORWARD
	check(arena.pan_skills.cast_shield(),"can throw shield at boss")
	await frames(30)
	check(chapter.phase=="ended","real shield can finish boss without invalidating in-flight update")
	arena.queue_free()
	await process_frame
	await create_timer(0.1).timeout
	print("CHAPTER_SCENARIOS checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
