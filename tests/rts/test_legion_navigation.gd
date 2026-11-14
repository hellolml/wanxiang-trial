extends SceneTree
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
func frames(count:=3) -> void:
	for i in range(count):await process_frame
func _initialize() -> void:call_deferred("run")
func run() -> void:
	arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena
	await frames()
	arena.hub.close();arena.hub.queue_free();await frames()
	arena.hub=CaptureHub.new();arena.add_child(arena.hub);arena.hub.setup(arena)
	var hub=arena.hub
	hub.strategy();await frames()
	if not preload("res://mobile/platform.gd").enabled():
		hub.three_strategy();await frames()
		for entry in [["StartRTS","rts"],["PracticeRTS","practice"],["OnlineRTS","rooms"],["LegionGallery","gallery"]]:
			var button: Button=hub.overlay.find_child(entry[0],true,false)
			check(button!=null,entry[0]+" is reachable on the deployment page")
			button.pressed.emit()
			check(hub.captured==entry[1],entry[0]+" opens its correct native entry")
			check(hub.overlay.get_global_rect().encloses(button.get_global_rect()),entry[0]+" fits inside the deployment page")
		for entry in [["legion_arsenal","arsenal"],["legion_saves","saves"],["legion_settings","settings"]]:
			hub.call(entry[0]);check(hub.captured==entry[1],entry[0]+" opens the relevant native management panel")
	var opaque=hub.overlay.find_child("OpaqueBackdrop",true,false)
	check(opaque is ColorRect and opaque.color.a==1.0,"menu pages retain a fully opaque backdrop")
	check(hub.overlay.find_child("TacticalBackdrop",true,false)!=null,"menu pages use the static command-deck backdrop")
	hub.hero_archive();await frames()
	check(hub.page=="modes","legacy mode route opens the consolidated hero archive")
	for name in ["HeroAdventure","HeroTraining","HeroRecords","ArtifactRecords","HeroSaves","HeroBuilds","HeroSettings"]:
		check(hub.overlay.find_child(name,true,false)!=null,name+" is preserved inside the hero archive")
	check(hub.overlay.find_child("OnlineRTS",true,false)==null,"hero archive does not misrepresent legion multiplayer as a hero card")
	hub.overlay.find_child("HeroSettings",true,false).pressed.emit()
	check(hub.page=="settings","hero settings retain their own route")
	hub.overlay.find_child("MenuBack",true,false).pressed.emit()
	check(hub.page=="modes","hero settings return to hero archive")
	hub.saves(false);hub.overlay.find_child("MenuBack",true,false).pressed.emit()
	check(hub.page=="modes","hero saves return to hero archive")
	root.set_meta("legacy_rts_entry",true)
	hub.legion_arsenal();await frames()
	check(hub.page=="legion_arsenal","classic platform has an honest building and technology archive")
	var text:=""
	for label in hub.overlay.find_children("*","Label",true,false):text+=label.text
	check(text.contains("7 类建筑") and not text.contains("50 种"),"classic archive describes only its available content")
	hub.legion_saves()
	check(hub.page=="legion_saves","classic campaign saves explain the platform limitation")
	hub.legion_settings();check(hub.page=="legacy_legion_settings","classic settings have a dedicated legion route")
	hub.settings_tab="操作";hub.settings("legion")
	check(hub.page=="legacy_legion_settings","classic settings tab changes preserve their routing context")
	hub.overlay.find_child("MenuBack",true,false).pressed.emit()
	check(hub.page=="lobby","classic legion settings return to command center")
	root.remove_meta("legacy_rts_entry")
	arena.queue_free();await frames()
	print("LEGION_NAVIGATION checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
