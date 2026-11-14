extends SceneTree
## Assert actual controls and callback destinations at the shipped logical size.
var checks:=0
var failures: Array[String]=[]
var arena

class CaptureHub:
	extends "res://ui/game_hub.gd"
	var captured:=""
	func open_three(entry: String) -> void:captured=entry

func check(ok: bool, detail: String) -> void:
	checks+=1
	if not ok:failures.append(detail);push_error(detail)
func frames(count:=4) -> void:
	for i in range(count):await process_frame
func _initialize() -> void:call_deferred("run")
func check_buttons(overlay: Control, detail: String) -> void:
	var bounds:=overlay.get_global_rect().grow(.5)
	for button in overlay.find_children("*","Button",true,false):
		check(button.is_visible_in_tree(),detail+" / "+button.name+" is visible")
		check(bounds.encloses(button.get_global_rect()),detail+" / "+button.name+" fits screen "+str(button.get_global_rect()))
func run() -> void:
	root.size=Vector2i(1440,900)
	root.content_scale_size=Vector2i(1440,900)
	arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena
	await frames()
	arena.hub.close();arena.hub.queue_free();await frames()
	arena.hub=CaptureHub.new();arena.add_child(arena.hub);arena.hub.setup(arena)
	var hub=arena.hub
	for size in [Vector2i(1440,900),Vector2i(960,600)]:
		root.size=size;hub.lobby();await frames()
		var detail:="command center "+str(size)
		check(hub.overlay.get_parent()==arena.hud._root and hub.overlay.is_visible_in_tree(),detail+" mounts an active lobby in the HUD")
		for name in ["NavLobby","NavGallery","NavArsenal","NavRooms","NavSaves","NavSettings","HeroArchive","PlayRTS","PlayPractice","PlayOnline","PlayArsenal","PlaySaves"]:
			check(hub.overlay.find_child(name,true,false)!=null,detail+" exposes "+name)
		check_buttons(hub.overlay,detail)
		check(hub.overlay.find_child("HeroRecords",true,false)==null and hub.overlay.find_child("ArtifactRecords",true,false)==null,detail+" keeps hero records outside the primary navigation")
		hub.hero_archive();await frames()
		check_buttons(hub.overlay,"hero archive "+str(size))
		var back=hub.overlay.find_child("MenuBack",true,false)
		check(back!=null,"hero archive always exposes its return button")
		if back:back.pressed.emit()
		check(hub.page=="lobby","hero archive returns to the command center")
	root.size=Vector2i(1440,900)
	for entry in [["PlayPractice","practice"],["NavGallery","gallery"],["NavArsenal","arsenal"],["NavRooms","rooms"],["NavSaves","saves"],["NavSettings","settings"],["PlayOnline","rooms"],["PlayArsenal","arsenal"],["PlaySaves","saves"]]:
		hub.lobby();await frames();hub.captured=""
		var button=hub.overlay.find_child(entry[0],true,false)
		check(button!=null,"callback exists: "+entry[0])
		if button:button.pressed.emit()
		check(hub.captured==entry[1],entry[0]+" routes to "+entry[1])
	hub.lobby();await frames()
	var play=hub.overlay.find_child("PlayRTS",true,false)
	if play:play.pressed.emit()
	check(hub.page=="strategy","main action opens deployment choices")
	var standard=hub.overlay.find_child("StartRTS",true,false)
	if standard:standard.pressed.emit()
	check(hub.captured=="rts","standard deployment opens the seventh native entry")
	hub.lobby();hub.overlay.find_child("NavLobby",true,false).pressed.emit()
	check(hub.page=="lobby","command-center navigation stays in the lobby")
	hub.overlay.find_child("HeroArchive",true,false).pressed.emit()
	check(hub.page=="modes","secondary hero entry opens the consolidated archive")
	arena.queue_free();await frames()
	print("LEGION_LOBBY checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
