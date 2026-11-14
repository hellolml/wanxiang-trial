extends SceneTree
var errors: Array[String]=[]
func _initialize() -> void:call_deferred("run")
func run() -> void:
	if not OS.get_cmdline_user_args().has("--hero-adventure"):
		push_error("This test requires --hero-adventure");quit(1);return
	var arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena
	for i in range(4):await process_frame
	if arena.hub.page!="modes":errors.append("Explicit classic entry must open the hero archive")
	for id in ["HeroAdventure","HeroRecords","ArtifactRecords","HeroSaves"]:
		if arena.hub.overlay.find_child(id,true,false)==null:errors.append("Missing preserved classic control: "+id)
	if arena.hub.overlay.find_child("PlayRTS",true,false)!=null:errors.append("Classic child must not open a second army shell")
	var back: Button=arena.hub.overlay.find_child("MenuBack",true,false)
	if back==null or not back.text.contains("军团指挥中心"):errors.append("Classic child requires an explicit return to main shell")
	arena.hub.lobby()
	if arena.hub.page!="modes":errors.append("Classic restart stays in the hero archive")
	print("CLASSIC_HERO_ENTRY checks=8 failures=",errors)
	arena.queue_free();await process_frame;quit(0 if errors.is_empty() else 1)
