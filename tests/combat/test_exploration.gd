extends SceneTree
var arena
var failures: Array[String]=[]
var checks:=0
func check(ok: bool, message: String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func frames(n: int) -> void:
	for i in range(n):await physics_frame
func site(id: String) -> Dictionary:
	for s in arena.adventure.exploration.sites:
		if s.id==id:return s
	return {}
func _initialize() -> void:call_deferred("run")
func run() -> void:
	arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);arena.sfx.clear();arena.start_adventure()
	await frames(3)
	var events=arena.adventure.exploration
	check(arena.get_play_bounds().get_area()==7040,"outer courtyards belong to the playable map")
	check(events.sites.size()==4 and events.markers().size()==4,"four discoverable event sites")
	for s in events.sites:
		var start: Vector2i=arena.academy._free_cell(arena.player.position)
		var end: Vector2i=arena.academy._free_cell(s.at)
		check(arena.academy.navigation.get_id_path(start,end).size()>1,"event reachable "+s.id)
	var supply:=site("supply")
	arena.player.position=supply.at
	check(events.interact() and arena.choosing,"nearby interaction pauses simulation")
	var before: int=arena.adventure.coins
	var token: int=events.generation
	events.choose("coins",token)
	check(arena.adventure.coins==before+35 and supply.used,"supply commits currency once")
	events.choose("coins",token)
	check(arena.adventure.coins==before+35,"stale menu cannot repeat rewards")
	var altar:=site("altar")
	events.open_site(altar)
	var offer: String=events.allowed[0]
	var rank: int=arena.growth.rank(offer)
	arena.player.rules.hp=30
	events.choose(offer,events.generation)
	check(not altar.used and arena.player.rules.hp==30,"altar refuses lethal sacrifice")
	arena.player.rules.hp=360
	events.choose(offer,events.generation)
	check(altar.used and arena.player.rules.hp==288 and arena.growth.rank(offer)==rank+1,"altar exchanges health for real item")
	var shop:=site("shop")
	events.open_site(shop);offer=events.allowed[0];rank=arena.growth.rank(offer)
	arena.adventure.coins=44
	events.choose(offer,events.generation)
	check(not shop.used and arena.adventure.coins==44,"shop refuses insufficient funds")
	arena.adventure.coins=45;events.choose(offer,events.generation)
	check(shop.used and arena.adventure.coins==0 and arena.growth.rank(offer)==rank+1,"shop consumes exact price")
	var trial:=site("trial")
	arena.player.position=trial.at
	events.open_site(trial);events.choose("challenge",events.generation)
	check(events.challenge_active and events.challenge_enemies.size()==3,"trial spawns three real guards")
	for enemy in arena.enemy_records:enemy.node.set_physics_process(false)
	arena.help_open=true;events._physics_process(10)
	check(events.challenge_progress==0,"pause freezes capture")
	arena.help_open=false
	arena.player.position=Vector3.ZERO;events._physics_process(10)
	check(events.challenge_progress==0,"capture requires presence")
	arena.player.position=trial.at;events._physics_process(21)
	check(events.challenge_active,"capture also requires defeating guards")
	for enemy in events.challenge_enemies.duplicate():arena._damage_enemy(enemy,99999)
	events._physics_process(0.1)
	check(not events.challenge_active and trial.won,"capture completes after guards defeated")
	check(not trial.used,"trial reward awaits player choice")
	events.open_site(trial);events.choose(events.allowed[0],events.generation)
	check(trial.used,"trial item claim commits once")
	arena.adventure.prepare_exit()
	arena.player.position=arena.adventure.Layout.EXIT;events.interact()
	check("explore" in arena.adventure.allowed,"clear route offers optional exploration")
	arena.adventure.choose("explore",arena.adventure.generation)
	check(arena.is_simulating() and arena.adventure.phase=="explore","exploration keeps movement active")
	arena.player.position=arena.adventure.Layout.EXIT;events.interact()
	check(arena.adventure.phase=="route" and arena.choosing,"north gate reopens route")
	arena.adventure.enter_room(1,"skill");await frames(3)
	check(events.sites.size()==4 and not events.challenge_active and events.allowed.is_empty(),"new room resets event state")
	arena.queue_free();await process_frame
	print("EXPLORATION_TEST checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
