extends SceneTree
var count:=0
var failures: Array[String]=[]
func check(ok: bool, message: String) -> void:
	count+=1
	if not ok:failures.append(message);push_error(message)
func frames(n: int) -> void:
	for i in range(n):await process_frame
func _initialize() -> void:call_deferred("run")
func run() -> void:
	root.set_meta("legacy_rts_entry",true)
	var arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena
	await frames(3)
	var button=arena.hub.overlay.find_child("PlayRTS",true,false)
	check(button!=null,"main lobby has dedicated primary RTS entry")
	button.pressed.emit()
	check(arena.hub.page=="strategy","primary button opens RTS setup")
	check(arena.hub.overlay.find_child("StartRTS",true,false)!=null,"standard battle choice exists")
	arena.hub.overlay.find_child("PracticeRTS",true,false).pressed.emit()
	await frames(8)
	check(current_scene.scene_file_path=="res://rts/match.tscn","setup actually transitions into RTS scene")
	check(current_scene.sim.practice and current_scene.sim.raid_clock==150,"selected practice configuration reaches simulation")
	current_scene.leave();await frames(8)
	check(current_scene.scene_file_path=="res://scenes/main.tscn" and current_scene.hub.page=="lobby","return brings back main lobby")
	current_scene.hub.overlay.find_child("HeroArchive",true,false).pressed.emit()
	check(current_scene.hub.page=="modes","legacy adventure entry remains accessible after battle")
	current_scene.queue_free();await frames(2)
	print("RTS_ENTRY checks=",count," failures=",failures)
	quit(0 if failures.is_empty() else 1)
