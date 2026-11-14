extends SceneTree
var arena
var output:="res://../work/android-v020"
func _initialize() -> void:call_deferred("run")
func wait_frames(n:=12) -> void:
	for i in range(n):await process_frame
func capture(label: String) -> void:
	await wait_frames()
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(ProjectSettings.globalize_path(output+"/"+label+".png"))
func run() -> void:
	arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena)
	root.mode=Window.MODE_WINDOWED;root.size=Vector2i(1440,648)
	arena.sfx.clear()
	await capture("desktop-mobile-lobby")
	arena.request_hero_selection("adventure")
	await capture("desktop-mobile-heroes")
	arena.hero_selector.choose("pan")
	await wait_frames(20)
	arena.app_suspended=false;arena.hub.close();arena.bots_active=false
	await capture("desktop-mobile-combat")
	arena.hub.settings()
	await capture("desktop-mobile-settings")
	arena.queue_free();await process_frame
	quit()
