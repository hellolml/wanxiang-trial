extends SceneTree
var arena
var failures: Array[String]=[]
var checks:=0
func check(ok: bool, text: String) -> void:
	checks+=1
	if not ok:
		failures.append(text)
		push_error(text)
func frames(n: int) -> void:
	for i in range(n):await physics_frame
func make(hero: String) -> void:
	arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.sfx.clear()
	await physics_frame
	arena.request_hero_selection("adventure")
	check(is_instance_valid(arena.hero_selector.overlay) and not arena.running,"selection pauses world")
	arena.hero_selector.overlay.find_child("Choose_"+hero,true,false).pressed.emit()
	await frames(3)
	check(arena.hero_id==hero and arena.player.hero_id==hero,"selected hero applied")
	check(arena.player.rules.max_hp==360,"same starting health budget")
	check(not arena.select_hero("pan"),"cannot change character mid-run")
	check(arena.hud._hero_label.text==arena.HeroCatalog.HEROES[hero]["name"],"HUD matches selected hero")
	check(arena.growth.NAMES["skill_attack"]!= "近身挥盾","skill rewards use the new kit")
	check(arena.growth.option("skill_attack")["description"].contains("射程"),"upgrade text describes ranged behavior")
	check(arena.player.animation!=null,"new model has animation")
	arena.adventure.enter_room(7,"")
	await frames(3)
	# Quiet fixture targets still use real collision and projectile simulation.
	for enemy: Dictionary in arena.enemy_records:
		enemy["node"].set_physics_process(false)
		enemy["node"].position=Vector3(0,0,0)
		enemy["hp"]=5000.0
		enemy["max_hp"]=5000.0
	arena.player.position=Vector3(0,0,6)
	arena.player.aim=Vector3.FORWARD
func dispose() -> void:
	arena.queue_free()
	await process_frame
func run() -> void:
	await make("xian")
	var enemy: Dictionary=arena.enemy_records[0]
	var before: float=enemy["hp"]
	arena.perform_melee()
	await frames(30)
	check(enemy["hp"]<before,"archer primary hits at six metres")
	before=enemy["hp"]
	check(arena.pan_skills.cast_shield(),"archer multishot casts")
	var cd: float=arena.pan_skills.shield_throw_cd
	check(not arena.pan_skills.cast_shield(),"multishot respects cooldown")
	await frames(30)
	check(enemy["hp"]<before and arena.pan_skills.shield_throw_cd<cd,"multishot causes real damage")
	check(arena.place_totem(Vector3(0,0,2)),"archer can deploy mark beacon")
	await frames(2)
	check(float(enemy.get("mark_until",0))>arena.elapsed,"beacon marks targets")
	before=enemy["hp"]
	arena._damage_enemy(enemy,20)
	check(is_equal_approx(before-float(enemy["hp"]),25),"mark amplifies damage by twenty-five percent")
	arena.growth.skill_levels["skill_attack"]=3
	arena.growth.apply_stats()
	check(arena.player.rules.config.player.attack_damage==50,"archer upgrades preserve ranged kit")
	arena.adventure.awakening="vortex"
	arena.perform_melee()
	check(arena.pan_skills.shots.back()["pierce"]==4,"archer awakening extends pierce")
	arena.help_open=true
	var at: Vector3=arena.pan_skills.shots.back()["node"].position
	await frames(15)
	check(arena.pan_skills.shots.back()["node"].position.is_equal_approx(at),"pause freezes projectiles")
	arena.help_open=false
	await dispose()
	await make("deng")
	enemy=arena.enemy_records[0]
	before=enemy["hp"]
	arena.perform_melee()
	await frames(30)
	check(enemy["hp"]<before,"engineer primary hits at six metres")
	check(arena.place_totem(Vector3(0,0,3)),"engineer can place cannon")
	before=enemy["hp"]
	await frames(60)
	check(enemy["hp"]<=before-14,"cannon acquires and attacks a target")
	check(arena.pan_skills.cast_storm() and arena.pan_skills.overdrive>0,"overdrive activates")
	before=enemy["hp"]
	await frames(60)
	check(enemy["hp"]<=before-28,"overdrive accelerates cannon shots")
	before=enemy["hp"]
	check(arena.pan_skills.cast_shield(),"magnet projectile casts")
	await frames(50)
	check(enemy["hp"]<before,"magnet projectile explodes on contact")
	var secondary: Dictionary=arena.adventure.spawn_enemy("scout",Vector3(1,0,0),"scout",500)
	secondary["node"].set_physics_process(false)
	arena.adventure.awakening="vortex"
	before=secondary["hp"]
	await frames(30)
	check(secondary["hp"]<before,"parallel cannon awakening attacks second target")
	arena.pan_skills.basic_attack()
	arena.adventure.enter_room(0,"")
	await frames(3)
	check(arena.pan_skills.shots.is_empty() and arena.pan_skills.overdrive==0,"room transition removes hero transients")
	check(arena.totems.is_empty(),"room transition removes deployed turrets")
	check(arena.hero_id=="deng" and arena.player.hero_id=="deng","room transition preserves selected hero")
	await dispose()
	# Back navigation keeps the mode selection usable and does not start a run.
	arena=load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.sfx.clear()
	await frames(1)
	arena.request_hero_selection("training")
	arena.hero_selector.back()
	await frames(1)
	check(arena.hub.page=="lobby" and not arena.running,"back returns to modes without starting")
	arena.request_hero_selection("training")
	arena.hero_selector.choose("deng")
	await frames(1)
	check(arena.running and arena.adventure==null and arena.hero_id=="deng","new heroes also work in training")
	await dispose()
	print("HERO_TEST checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
func _initialize() -> void:call_deferred("run")
