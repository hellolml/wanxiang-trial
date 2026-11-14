extends SceneTree

func _initialize() -> void:
	call_deferred("run")

func run() -> void:
	var arena = load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.sfx.clear()
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	DisplayServer.window_set_size(Vector2i(1280, 800))
	await create_timer(0.4).timeout
	await RenderingServer.frame_post_draw
	var output: String = get_script().resource_path.get_base_dir().path_join("../work/qa/font-fix").simplify_path()
	root.get_texture().get_image().save_png(output.path_join("lobby.png"))
	# Use the same menu shell and actual button theme for the reported strings.
	var column = arena.hub.layout("中文显示验证", "v0.10 / 字体已随游戏打包")
	arena.hub.button(column, "角色图鉴", func(): pass)
	arena.hub.button(column, "奇物图鉴", func(): pass)
	arena.hud._label(column, "鉴 · 远程 · 角色 · 奇物 · 技能升级", 32)
	await create_timer(0.25).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(output.path_join("glyph-buttons.png"))
	arena.queue_free()
	await process_frame
	quit()
