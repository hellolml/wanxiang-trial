extends SceneTree
var failures: Array[String]=[]
var checks:=0
func check(ok: bool, message: String) -> void:
	checks+=1
	if not ok:
		failures.append(message)
		push_error(message)
func _initialize() -> void: call_deferred("run")
func run() -> void:
	var scene=load("res://scenes/main.tscn").instantiate()
	root.add_child(scene)
	await physics_frame
	scene.sfx.clear()
	scene.start_adventure()
	await physics_frame
	await physics_frame
	var run=scene.adventure
	check(run.phase=="combat","starts chapter combat")
	check(scene.enemy_records.size()==2,"no static targets in chapter")
	check(scene.player.rules.max_hp==360,"adventure health budget")
	var actor=scene.enemy_records[0]["node"]
	var at: Vector3=actor.position
	for i in range(90): await physics_frame
	check(actor.position.distance_to(at)>0.5,"enemy approaches in normal physics")
	check(not scene.choosing,"combat does not pause for XP")
	for enemy: Dictionary in scene.enemy_records.duplicate(): scene._damage_enemy(enemy,99999)
	for i in range(75): await physics_frame
	check(run.phase in ["reward","form","item"],"cleared room becomes rewards")
	var guard:=0
	while run.phase=="reward" and guard<20:
		guard+=1
		if scene.choosing and not scene.growth.offered.is_empty(): scene.hud._select_upgrade(scene.growth.offered[0],scene.hud._offer_generation)
		await physics_frame
	check(run.phase=="form","first clear offers a meaningful skill form before loot")
	var form_token: int=run.generation
	run.choose("orbit",form_token)
	check(scene.growth.shield_form=="orbit" and run.phase=="item","form choice commits then preserves normal room loot")
	run.choose("lattice",form_token)
	check(scene.growth.shield_form=="orbit" and run.phase=="item","stale form callback cannot replace selection")
	check(run.phase=="item","reward queue drains to room loot")
	var token: int=run.generation
	run.choose(run.allowed[0],token)
	check(run.phase=="explore" and not scene.choosing and scene.academy.exit_ready,"loot activates the physical exit without teleporting")
	var coin_count: int=run.coins
	run.choose("artifact_orbit_blades",token)
	check(run.phase=="explore" and run.coins==coin_count,"stale selection cannot claim again")
	scene.player.position=run.Layout.EXIT
	run.exploration.interact()
	check(run.phase=="route","route choice opens at the activated north gate")
	# Navigate both movement roles around authored cover through actual physics.
	run.choose("skill",run.generation)
	await physics_frame
	await physics_frame
	check(run.stage==1 and run.room_reward=="skill","route selects skill reward")
	check(scene.enemy_records[0]["node"].role=="charger","charger is spawned")
	# Exercise each room's state transitions; damage injection avoids long manual combat.
	for stage in range(1,8):
		if run.stage!=stage:
			run.enter_room(stage,"device" if stage==2 else "safe")
			await physics_frame
			await physics_frame
		if stage==4:
			check(run.phase=="rest","camp is safe")
			var hp: float=scene.player.rules.hp
			run.coins=100
			scene.player.rules.hp=100
			run.choose("heal",run.generation)
			check(run.coins==55 and scene.player.rules.hp>100,"camp healing consumes currency")
			continue
		if stage==7:
			var boss=scene.enemy_records[0]
			scene._damage_enemy(boss,1200)
			for i in range(10): await physics_frame
			check(boss["node"].phase_two,"boss enters phase two")
			check(scene.enemy_records.size()==3,"phase spawns two destructible pylons")
			for enemy: Dictionary in scene.enemy_records.duplicate():
				if enemy.get("role","")=="pylon":scene._damage_enemy(enemy,99999)
			scene._damage_enemy(boss,99999)
			check(run.phase=="ended" and scene.completed,"boss victory ends chapter")
			break
		run.waves_left=0
		for enemy: Dictionary in scene.enemy_records.duplicate(): scene._damage_enemy(enemy,99999)
		for i in range(75): await physics_frame
		guard=0
		while run.phase=="reward" and guard<30:
			guard+=1
			if scene.choosing and not scene.growth.offered.is_empty(): scene.hud._select_upgrade(scene.growth.offered[0],scene.hud._offer_generation)
			await physics_frame
		if stage==3:
			check(run.phase=="awakening","elite unlocks awakening")
			run.choose("vortex",run.generation)
			check(run.awakening=="vortex","awakening persisted")
		else:
			check(run.phase=="item","room offers loot")
			if not run.allowed.is_empty():run.choose(run.allowed[0],run.generation)
	for audio in scene.sfx.values(): audio.stop()
	scene.queue_free()
	await process_frame
	var dead_scene=load("res://scenes/main.tscn").instantiate()
	root.add_child(dead_scene)
	await physics_frame
	dead_scene.sfx.clear()
	dead_scene.start_adventure()
	await physics_frame
	await physics_frame
	dead_scene._handle_player_hit(dead_scene.player.receive_hit(99999,Vector3.ZERO))
	check(dead_scene.adventure.phase=="ended" and dead_scene.death_timer<0,"death ends run without respawn")
	for audio in dead_scene.sfx.values(): audio.stop()
	dead_scene.queue_free()
	await process_frame
	await create_timer(0.1).timeout
	print("CHAPTER_TEST checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
