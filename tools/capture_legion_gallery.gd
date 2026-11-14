extends SceneTree
func _initialize() -> void:call_deferred("run")
func run() -> void:
	var arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena
	arena.hub.legion_gallery();await process_frame
	var gallery: Node=arena.hub.overlay.find_child("UnitStage",true,false).get_parent().get_parent()
	for kind in ["guard","tank","siege"]:
		gallery.show_unit(kind);gallery.heading=-.1
		DisplayServer.window_move_to_foreground()
		for i in range(20):await process_frame
		RenderingServer.force_draw();root.get_texture().get_image().save_png("/Users/mingliaoli/code/wanxiang-trial/work/rts-v025/gallery-"+kind+".png")
	print("LEGION_GALLERY_CAPTURE complete");arena.queue_free();await process_frame;quit()
