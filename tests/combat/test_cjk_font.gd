extends SceneTree
## Verify the bundled glyphs and the fonts actually resolved by menu controls.
var failures: Array[String] = []
var count := 0

func check(value: bool, label: String) -> void:
	count += 1
	if not value:
		failures.append(label)
		push_error(label)

func _initialize() -> void:
	call_deferred("run")

func collect_cjk(path: String, characters: Dictionary) -> void:
	for filename in DirAccess.get_files_at(path):
		if not filename.ends_with(".gd"):
			continue
		for character in FileAccess.get_file_as_string(path.path_join(filename)):
			var code := character.unicode_at(0)
			if code >= 0x4e00 and code <= 0x9fff:
				characters[character] = true
	for directory in DirAccess.get_directories_at(path):
		if not directory.begins_with("."):
			collect_cjk(path.path_join(directory), characters)

func run() -> void:
	var arena = load("res://scenes/main.tscn").instantiate()
	root.add_child(arena)
	arena.sfx.clear()
	var regular: FontFile = arena.hud._theme.default_font
	check(regular.resource_path == "res://assets/fonts/NotoSansCJKsc-Regular.otf", "UI uses packaged Chinese font")
	check(arena.world_font == regular, "World labels share packaged Chinese font")
	check(arena.hud._display_font.base_font == regular, "Headings share complete Chinese glyph set")
	# Disable OS fallback so an installed font cannot hide missing packaged glyphs.
	regular.allow_system_fallback = false
	var supported := regular.get_supported_chars()
	var characters := {"鉴": true}
	var source_game: String = get_script().resource_path.get_base_dir().path_join("../../game").simplify_path()
	collect_cjk(source_game, characters)
	check(characters.size() > 500, "Scanned Chinese text throughout game source")
	var missing := ""
	for character in characters:
		if not supported.contains(character):
			missing += character
	check(missing.is_empty(), "Bundled font covers all %d Chinese characters; missing: %s" % [characters.size(), missing])
	for page in ["lobby", "heroes", "items", "settings", "modes", "saves", "rooms"]:
		arena.hub.call(page)
		var button := Button.new()
		button.text = "角色图鉴 / 奇物图鉴"
		arena.hub.overlay.add_child(button)
		var resolved := button.get_theme_font("font")
		check(resolved == regular and resolved.has_char(0x9274), page + " button resolves 鉴 from bundled font")
		check(arena.hub.overlay.modulate.a == 1.0, page + " remains opaque during navigation")
		button.queue_free()
		await process_frame
	check(FileAccess.file_exists("res://assets/fonts/OFL-NotoSansCJK.txt"), "Font license included in game package")
	print("CJK_FONT checks=", count, " characters=", characters.size(), " failures=", failures)
	arena.queue_free()
	await process_frame
	quit(0 if failures.is_empty() else 1)
