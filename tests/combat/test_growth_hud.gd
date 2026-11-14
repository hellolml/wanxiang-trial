extends SceneTree

const HudScript = preload("res://ui/slice_hud.gd")
const SKILLS := ["skill_attack", "skill_block", "skill_dash", "skill_totem", "skill_shield_throw", "skill_storm"]
const ITEMS := ["artifact_charge_pin", "artifact_conduction_ring", "artifact_echo_coil", "artifact_orbit_blades", "artifact_storm_sprite"]

var checks := 0
var failures: Array[String] = []
var selected: Array[String] = []
var legacy_selected: Array[String] = []


func _initialize() -> void:
	call_deferred("_run")


func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)


func _settle() -> void:
	for i in range(5):
		await process_frame


func _button_in(node: Node) -> Button:
	if node is Button:
		return node as Button
	for child in node.get_children():
		var button := _button_in(child)
		if button != null:
			return button
	return null


func _inside_screen(control: Control) -> bool:
	var rect := control.get_global_rect()
	var screen := Rect2(Vector2.ZERO, Vector2(1152, 720)).grow(1.0)
	return screen.encloses(rect)


func _slot(hud: CanvasLayer, id: String) -> Dictionary:
	for slot: Dictionary in hud._artifact_slots:
		if slot["id"] == id:
			return slot
	return {}


func _run() -> void:
	root.size = Vector2i(1152, 720)
	root.content_scale_size = Vector2i(1152, 720)
	var hud := HudScript.new()
	root.add_child(hud)
	hud.upgrade_selected.connect(func(id: String): selected.append(id))
	hud.artifact_selected.connect(func(id: String): legacy_selected.append(id))
	hud.hide_intro()
	await _settle()
	_check(hud._artifact_slots.is_empty() and is_instance_valid(hud._build_status), "inventory moved to compact build entry")
	_check(hud._skill_level_labels.size() == 8, "six role skills and two secret spells have independent labels")
	_check(_inside_screen(hud._build_status), "build inventory summary fits small viewport")
	var all_slots_inside := true
	for panel in hud._skill_panels.values():all_slots_inside = all_slots_inside and _inside_screen(panel)
	_check(all_slots_inside, "all eight active skill slots fit 1152 by 720")
	var last_skill: Control = hud._skill_panels["arcane_b_cd"]
	_check(last_skill.get_global_rect().end.x <= hud._build_status.get_global_rect().position.x, "build entry does not overlap skill bar")

	# Deliberately use producer-supplied numerical prose; the UI must not derive
	# or substitute its own growth values for this fixture.
	var options := [
		{"id": "artifact_charge_pin", "name": "蓄雷钉", "kind": "item", "level": 1, "next_level": 2, "description": "测试配额：电荷上限 63 → 79；释放倍率 0.45 → 0.65。", "hint": "规则层提供的储能提示。", "asset_id": "artifact_charge_pin", "icon_id": "artifact_charge_pin"},
		{"id": "skill_dash", "name": "盾冲", "kind": "skill", "level": 1, "next_level": 2, "description": "测试配额：冲刺冷却 5.7 → 4.3 秒。", "hint": "沿移动方向突进。", "asset_id": "", "icon_id": "skill_dash"},
		{"id": "artifact_orbit_blades", "name": "星环刃", "kind": "item", "level": 0, "next_level": 1, "description": "测试配额：获得两枚环绕刃片，每次命中 21.75 伤害。", "hint": "自动攻击附近敌人。", "asset_id": "artifact_orbit_blades", "icon_id": "artifact_orbit_blades"},
	]
	var options_before := str(options)
	hud.show_upgrade_choice(options, 7)
	await _settle()
	_check(hud.is_modal_open() and hud._choice_cards.get_child_count() == 3, "growth opens exactly the three supplied choices")
	_check(hud._choice_eyebrow.text.contains("Lv.7") and hud._choice_title.text == "选择一项成长", "growth modal displays the supplied hero level and choice heading")
	_check(hud._choice_description.text.contains("生命 +60") and hud._choice_description.text.contains("全伤害 +4%"), "automatic hero growth is explained separately from the chosen upgrade")
	_check(str(options) == options_before, "presenting choices does not mutate producer data")
	_check(_inside_screen(hud._choice_panel), "three-choice modal fits inside a 1152 by 720 viewport")
	var all_descriptions_match := true
	var all_buttons_inside := true
	for i in range(3):
		var card: Control = hud._choice_cards.get_child(i)
		var description := card.find_child("UpgradeDescription", true, false) as Label
		all_descriptions_match = all_descriptions_match and description != null and description.text == options[i]["description"]
		all_buttons_inside = all_buttons_inside and _inside_screen(_button_in(card))
	_check(all_descriptions_match, "cards preserve the precise next-level description from the rules layer")
	_check(all_buttons_inside, "all three selection buttons remain visible and selectable")
	_check(_button_in(hud._choice_cards.get_child(0)).text.contains("Lv.2") and _button_in(hud._choice_cards.get_child(2)).text.contains("获取"), "cards distinguish strengthening from first acquisition")
	_check(hud._choice_previews.size() == 2, "item choices use 3D previews while skill choices use native vector icons")
	var preview: Control = hud._choice_previews[0]
	_check(preview.has_model() and preview._viewport.own_world_3d, "an existing artifact model loads into its own preview world")
	_check(preview.is_processing() and preview._viewport.render_target_update_mode == SubViewport.UPDATE_ALWAYS, "visible item preview rotates and renders")
	var button := _button_in(hud._choice_cards.get_child(1))
	button.pressed.emit()
	button.pressed.emit()
	_check(selected == ["skill_dash"], "clicking a choice emits its actual id once even if clicked again after hiding")
	_check(legacy_selected.is_empty(), "growth selection does not emit the legacy artifact signal")
	_check(not hud.is_modal_open(), "choosing growth closes the modal")
	_check(not preview.has_model() and preview._viewport == null and not preview.is_processing(), "closing growth releases 3D preview rendering and rotation immediately")

	var state := {
		"level": 4, "level_cap": 20, "hero_damage_bonus": 12.0,
		"xp_in_level": 17, "xp_to_next": 100, "xp": 999, "xp_next": 1000,
		"artifacts": ["artifact_conduction_ring"],
		"artifact_levels": {"artifact_charge_pin": 3, "artifact_conduction_ring": 0, "artifact_echo_coil": 1, "artifact_orbit_blades": 2, "artifact_storm_sprite": 0},
		"skill_levels": {"skill_attack": 3, "skill_block": 2, "skill_dash": 1, "skill_totem": 2, "skill_shield_throw": 3, "skill_storm": 1},
		"upgrade_catalog": {"artifact_charge_pin": {"description": "当前蓄雷钉真实数值来自规则层。", "hint": "当前等级提示。"}, "skill_attack": {"description": "当前挥盾真实数值来自规则层。"}},
	}
	hud.update_state(state)
	await _settle()
	_check(is_equal_approx(hud._xp_bar.value, 17.0), "experience bar uses xp_in_level rather than cumulative legacy experience")
	_check(hud._level_label.text == "LV.4 / 20" and hud._hero_bonus_label.text.contains("+12%"), "hero level cap and supplied damage percentage are displayed")
	_check(hud._build_status.tooltip_text.contains("蓄雷钉 Lv.3") and hud._build_status.tooltip_text.contains("星环刃 Lv.2"), "artifact levels display equipped ranks including new automatic items")
	_check(not hud._build_status.tooltip_text.contains("导流环 Lv."), "explicit zero level wins over stale legacy ownership")
	var all_skill_levels := true
	for id: String in SKILLS:
		all_skill_levels = all_skill_levels and hud._skill_level_labels[id].text == "Lv.%d" % state["skill_levels"][id]
	_check(all_skill_levels, "all six skill ranks follow their own supplied levels")
	_check(hud._build_status.tooltip_text.contains("当前蓄雷钉真实数值来自规则层。") and hud._skill_panels["attack_cd"].tooltip_text.contains("当前挥盾真实数值来自规则层。"), "item and skill tooltips use the live upgrade catalog")
	state["upgrade_catalog"] = [{"id": "artifact_charge_pin", "description": "等级未变，目录文字已经更新。"}]
	hud.update_state(state)
	_check(hud._build_status.tooltip_text.contains("等级未变，目录文字已经更新。"), "array-form catalog changes refresh tooltips without requiring a level change")
	state["level"] = 20
	state["xp_in_level"] = 0
	state["xp_to_next"] = 0
	hud.update_state(state)
	_check(is_equal_approx(hud._xp_bar.value, 100.0) and hud._hero_bonus_label.text.contains("已满级"), "level cap handles zero next-level experience without division errors")

	var long_options: Array = options.duplicate(true)
	long_options[0]["description"] = "较长的规则说明仍需能够完整阅读。".repeat(28)
	hud.show_upgrade_choice(long_options, 20)
	await _settle()
	var long_scroll: ScrollContainer = hud._choice_cards.get_child(0).find_child("UpgradeDescriptionScroll", true, false)
	_check(long_scroll.get_v_scroll_bar().max_value > long_scroll.get_v_scroll_bar().page, "long numerical descriptions remain accessible through scrolling")
	_check(_inside_screen(hud._choice_panel) and _inside_screen(_button_in(hud._choice_cards.get_child(0))), "long descriptions cannot push the modal or its select button off screen")
	hud.show_upgrade_choice([], 20)
	_check(not hud.is_modal_open() and hud._choice_cards.get_child_count() == 0, "empty growth offers close cleanly without manufacturing fake choices")
	hud.show_artifact_choice(["artifact_echo_coil"])
	await _settle()
	_check(hud._choice_cards.get_child_count() == 1 and hud._choice_title.text == "新奇物解锁！", "legacy artifact QA retains its original single-choice entry point")
	_button_in(hud._choice_cards.get_child(0)).pressed.emit()
	_check(legacy_selected == ["artifact_echo_coil"] and selected == ["skill_dash"], "legacy choice retains its original signal without cross-triggering growth")
	hud.show_help(true)
	await _settle()
	var help_panel: Control = hud._help.get_child(1).get_child(0)
	_check(_inside_screen(help_panel) and _inside_screen(_button_in(help_panel)), "expanded growth help and its return button fit the small viewport")
	hud.show_help(false)
	hud._intro.show()
	await _settle()
	var intro_panel: Control = hud._intro.get_child(1).get_child(0)
	_check(_inside_screen(intro_panel), "updated growth introduction stays inside the small viewport")
	hud.free()
	await process_frame
	if failures.is_empty():
		print("GROWTH HUD TESTS PASS: %d assertions" % checks)
		quit(0)
	else:
		for failure: String in failures:
			printerr("FAIL: " + failure)
		printerr("GROWTH HUD TESTS FAIL: %d failures / %d assertions" % [failures.size(), checks])
		quit(1)
