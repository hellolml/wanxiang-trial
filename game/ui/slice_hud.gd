extends CanvasLayer
const MapScript = preload("res://ui/academy_map.gd")
const ArtifactPreviewScript = preload("res://ui/artifact_preview.gd")
## Native, resolution-independent interface for the first Wanxiang Trial slice.
## The host owns simulation pause and gameplay input. Modal backgrounds consume
## pointer events; the host can also query is_modal_open() before polling input.

signal adventure_requested
signal start_requested
signal restart_requested
signal artifact_selected(id: String)
signal upgrade_selected(id: String)
signal training_toggled
signal build_requested
signal help_toggled

const INK := Color("101e29")
const PAPER := Color("f3ead6")
const MUTED := Color("acbdc4")
const GOLD := Color("cdb17a")
const TEAL := Color("76c8b0")
const BLUE := Color("8dccd4")
const BORDER := Color("536065")
const PANEL := Color("152a35")
const PANEL_LIGHT := Color("203d48")

class CombatIcon:
	extends Control
	const MODEL_ICONS={"skill_attack":"shield_pan","skill_block":"shield_pan","skill_dash":"shield_pan","skill_totem":"skill_totem","skill_shield_throw":"shield_pan","skill_storm":"artifact_echo_coil","skill_ember_orb":"artifact_ember_seed","skill_frost_nova":"artifact_frost_heart","skill_tide_pool":"artifact_tide_pearl","skill_gale_vortex":"artifact_orbit_blades"}
	static var textures:Dictionary={}
	var icon_id := ""
	var ink := Color("101e29")
	var paper := Color("f3ead6")
	var gold := Color("cdb17a")
	var mint := Color("76c8b0")
	var blue := Color("8dccd4")
	func _init() -> void:
		mouse_filter = Control.MOUSE_FILTER_IGNORE
	func _notification(what: int) -> void:
		if what == NOTIFICATION_RESIZED:
			queue_redraw()
	func _polygon(points: Array, fill: Color) -> void:
		var outline := PackedVector2Array(points)
		draw_colored_polygon(outline, fill)
		outline.append(outline[0])
		draw_polyline(outline, ink, 2.8, true)
	func _draw() -> void:
		if size.x <= 0 or size.y <= 0:
			return
		draw_set_transform(Vector2.ZERO, 0, size / Vector2(48, 48))
		if icon_id.begins_with("form_"):
			draw_circle(Vector2(24,24),23,ink)
			if icon_id=="form_orbit":
				draw_arc(Vector2(24,24),18,-.6,TAU-1.2,48,mint,3,true)
				for angle in [0.0,TAU/3,TAU*2/3]:
					var p:=Vector2(24,24)+Vector2(cos(angle),sin(angle))*18
					_polygon([p+Vector2(-4,-4),p+Vector2(5,-2),p+Vector2(2,6),p+Vector2(-4,3)],gold)
				_polygon([Vector2(24,15),Vector2(31,23),Vector2(24,33),Vector2(17,23)],paper)
			elif icon_id=="form_ricochet":
				var points:=PackedVector2Array([Vector2(7,36),Vector2(19,11),Vector2(30,33),Vector2(41,9)])
				draw_polyline(points,gold,3,true)
				for point in points:draw_circle(point,4,blue)
				_polygon([Vector2(33,8),Vector2(44,5),Vector2(42,17)],paper)
			else:
				for point in [Vector2(7,36),Vector2(41,36),Vector2(24,7)]:
					draw_line(Vector2(24,24),point,blue,3,true)
					draw_circle(point,5,gold)
				_polygon([Vector2(24,15),Vector2(31,19),Vector2(29,29),Vector2(24,34),Vector2(19,29),Vector2(17,19)],mint)
			return
		var model_id:String=MODEL_ICONS.get(icon_id,icon_id)
		if not textures.has(model_id):
			var path:=preload("res://combat/wanxiang_catalog.gd").icon_path(model_id)
			textures[model_id]=load(path) if ResourceLoader.exists(path) else null
		var texture:Texture2D=textures[model_id]
		if texture!=null and icon_id not in ["skill_attack","skill_dash","skill_storm"]:
			draw_texture_rect(texture,Rect2(-7,-7,62,62),false)
			if icon_id in ["skill_shield_throw","skill_frost_nova","skill_gale_vortex"]:
				draw_arc(Vector2(24,24),21,-PI*.7,PI*.6,40,Color("96e8df"),2.2,true)
			if icon_id in ["skill_attack","skill_dash"]:
				for i in range(3):draw_line(Vector2(1,19+i*6),Vector2(13-i*2,15+i*6),Color("acf3e0"),2.0,true)
			if icon_id=="skill_storm":
				draw_polyline(PackedVector2Array([Vector2(38,3),Vector2(32,18),Vector2(39,17),Vector2(31,33)]),Color("dcfaff"),2,true)
			return
		if icon_id.begins_with("xian_"):
			draw_line(Vector2(9,39),Vector2(36,10),gold,5,true)
			_polygon([Vector2(24,11),Vector2(40,6),Vector2(36,23)],mint)
			if "storm" in icon_id or "shield_throw" in icon_id:
				draw_line(Vector2(4,27),Vector2(18,11),paper,3,true)
				draw_line(Vector2(22,43),Vector2(39,26),paper,3,true)
			if "block" in icon_id:draw_arc(Vector2(24,24),20,0,TAU,24,mint,3,true)
			return
		if icon_id.begins_with("deng_"):
			_polygon([Vector2(12,16),Vector2(35,16),Vector2(39,38),Vector2(8,38)],gold)
			draw_circle(Vector2(24,26),8,blue)
			draw_line(Vector2(24,24),Vector2(37,7),paper,6,true)
			if "storm" in icon_id:draw_arc(Vector2(24,24),21,0,TAU,24,gold,3,true)
			return
		match icon_id:
			"skill_attack", "skill_block":
				_polygon([Vector2(8, 9), Vector2(24, 4), Vector2(40, 9), Vector2(37, 29), Vector2(24, 43), Vector2(11, 29)], blue)
				_polygon([Vector2(24, 11), Vector2(31, 24), Vector2(24, 36), Vector2(17, 24)], paper)
				if icon_id == "skill_attack":
					draw_line(Vector2(6, 40), Vector2(42, 5), ink, 7, true)
					draw_line(Vector2(6, 40), Vector2(42, 5), gold, 4, true)
			"skill_dash":
				_polygon([Vector2(17, 9), Vector2(29, 9), Vector2(42, 24), Vector2(29, 39), Vector2(17, 39), Vector2(29, 24)], mint)
				draw_line(Vector2(5, 15), Vector2(15, 15), paper, 3.5, true)
				draw_line(Vector2(2, 24), Vector2(20, 24), paper, 3.5, true)
				draw_line(Vector2(5, 33), Vector2(15, 33), paper, 3.5, true)
			"skill_totem":
				_polygon([Vector2(18, 23), Vector2(30, 23), Vector2(33, 42), Vector2(15, 42)], gold)
				_polygon([Vector2(24, 4), Vector2(34, 15), Vector2(24, 27), Vector2(14, 15)], mint)
				draw_polyline(PackedVector2Array([Vector2(7, 16), Vector2(10, 30), Vector2(18, 34)]), paper, 3, true)
				draw_polyline(PackedVector2Array([Vector2(41, 16), Vector2(38, 30), Vector2(30, 34)]), paper, 3, true)
			"skill_shield_throw":
				draw_arc(Vector2(24, 24), 19, PI * 0.10, PI * 1.70, 24, ink, 7, true)
				draw_arc(Vector2(24, 24), 19, PI * 0.10, PI * 1.70, 24, gold, 3.6, true)
				_polygon([Vector2(34, 3), Vector2(43, 9), Vector2(33, 14)], gold)
				_polygon([Vector2(13, 15), Vector2(25, 10), Vector2(35, 15), Vector2(33, 29), Vector2(24, 37), Vector2(15, 29)], blue)
				_polygon([Vector2(24, 17), Vector2(29, 24), Vector2(24, 31), Vector2(19, 24)], paper)
			"skill_storm":
				_polygon([Vector2(5, 33), Vector2(13, 27), Vector2(35, 27), Vector2(43, 33), Vector2(35, 41), Vector2(13, 41)], blue)
				_polygon([Vector2(26, 3), Vector2(15, 21), Vector2(24, 21), Vector2(20, 35), Vector2(35, 15), Vector2(27, 15), Vector2(31, 3)], gold)
				draw_line(Vector2(7, 19), Vector2(10, 24), paper, 3, true)
				draw_line(Vector2(40, 19), Vector2(37, 24), paper, 3, true)
			"artifact_charge_pin":
				_polygon([Vector2(25, 4), Vector2(9, 27), Vector2(22, 27), Vector2(17, 44), Vector2(40, 18), Vector2(27, 18), Vector2(32, 4)], gold)
			"artifact_conduction_ring":
				draw_arc(Vector2(24, 24), 15, 0, TAU, 32, ink, 10, true)
				draw_arc(Vector2(24, 24), 15, 0, TAU, 32, mint, 5, true)
				for point: Vector2 in [Vector2(24, 9), Vector2(37, 32), Vector2(11, 32)]:
					draw_circle(point, 6, ink, true, -1, true)
					draw_circle(point, 3.5, gold, true, -1, true)
			"artifact_echo_coil":
				for radius: float in [9.0, 16.0, 23.0]:
					draw_arc(Vector2(9, 24), radius, -PI * 0.43, PI * 0.43, 20, ink, 7, true)
					draw_arc(Vector2(9, 24), radius, -PI * 0.43, PI * 0.43, 20, gold, 3.5, true)
				_polygon([Vector2(8, 15), Vector2(15, 24), Vector2(8, 33), Vector2(2, 24)], blue)
			"artifact_orbit_blades":
				draw_arc(Vector2(24, 24), 12, 0, TAU, 28, ink, 7, true)
				draw_arc(Vector2(24, 24), 12, 0, TAU, 28, blue, 3, true)
				for angle: float in [0.0, TAU / 3.0, TAU * 2.0 / 3.0]:
					var points: Array = []
					for point: Vector2 in [Vector2(-6, -15), Vector2(2, -23), Vector2(10, -9), Vector2(2, -13)]:
						points.append(Vector2(24, 24) + point.rotated(angle))
					_polygon(points, paper)
				draw_circle(Vector2(24, 24), 4, gold, true, -1, true)
			"artifact_storm_sprite":
				_polygon([Vector2(6, 11), Vector2(15, 17), Vector2(13, 30), Vector2(3, 25)], mint)
				_polygon([Vector2(42, 11), Vector2(33, 17), Vector2(35, 30), Vector2(45, 25)], mint)
				_polygon([Vector2(24, 5), Vector2(35, 19), Vector2(32, 33), Vector2(24, 43), Vector2(16, 33), Vector2(13, 19)], blue)
				draw_circle(Vector2(20, 21), 2, ink, true, -1, true)
				draw_circle(Vector2(28, 21), 2, ink, true, -1, true)
				_polygon([Vector2(24, 25), Vector2(19, 33), Vector2(24, 33), Vector2(22, 40), Vector2(30, 29), Vector2(25, 29)], gold)
const ARTIFACTS := {
	"artifact_charge_pin": {
		"name": "蓄雷钉", "glyph": "雷", "category": "储能 · 起点",
		"description": "成功格挡积攒电荷。松开盾牌，将电荷化为电弧，射向瞄准方向附近的敌人或己方图腾。",
		"hint": "按住 Q 迎击弹丸，再松开 Q 放电。", "short": "格挡储能 · 松盾放电"
	},
	"artifact_conduction_ring": {
		"name": "导流环", "glyph": "引", "category": "传导 · 延伸",
		"description": "电弧经过己方图腾，继续跳向附近未访问的图腾或敌人。最多追加三跳，命中敌人后结束。",
		"hint": "按 E 布下图腾，连起你的雷电路径。", "short": "沿图腾跳跃 · 延伸射程"
	},
	"artifact_echo_coil": {
		"name": "回响线圈", "glyph": "回", "category": "转化 · 回响",
		"description": "自己的电弧抵达己方图腾时，返还临时护盾。每条电弧最多获得 12 点护盾，不恢复格挡耐力。",
		"hint": "让电弧经过图腾，完成传导与返盾。", "short": "传导返盾 · 攻守联动"
	},
	"artifact_orbit_blades": {
		"name": "星环刃", "glyph": "刃", "category": "自动 · 环绕",
		"description": "刃片环绕自身，自动攻击接近的敌人。升级可强化环绕攻击。",
		"hint": "靠近敌人，让环绕刃片自动出击。", "short": "自动环绕攻击", "automatic": true
	},
	"artifact_storm_sprite": {
		"name": "巡雷灵", "glyph": "灵", "category": "自动 · 雷灵",
		"description": "雷灵在身边巡游，自动向附近敌人放电。升级可强化雷灵攻击。",
		"hint": "让雷灵伴随移动，自动寻找附近目标。", "short": "自动巡游放电", "automatic": true
	}
}

var _root: Control
var _theme: Theme
var _display_font: FontVariation
var _timer_label: Label
var _level_label: Label
var _hero_bonus_label: Label
var _objective_title: Label
var _objective_detail: Label
var _objective_count: Label
var _objective_bar: ProgressBar
var _status_label: Label
var _hero_badge: TextureRect
var _hero_label: Label
var selected_hero := "pan"
var _health_label: Label
var _health_bar: ProgressBar
var _guard_label: Label
var _guard_bar: ProgressBar
var _shield_label: Label
var _charge_label: Label
var _shield_bar: ProgressBar
var _charge_bar: ProgressBar
var _xp_bar: ProgressBar
var _skill_cooldowns: Dictionary = {}
var _skill_panels: Dictionary = {}
var _skill_level_labels: Dictionary = {}
var _artifact_slots: Array[Dictionary] = []
var _build_status: Label
var _artifact_key: String = "__initial__"
var _intro: Control
var _choice: Control
var _choice_panel: PanelContainer
var _choice_cards: HBoxContainer
var _choice_previews: Array[Control] = []
var _choice_eyebrow: Label
var _choice_title: Label
var _choice_description: Label
var _upgrade_option_ids: Array[String] = []
var _offer_generation := 0
var _choice_mode := "artifact"
var _summary: Control
var _summary_detail: Label
var _summary_metrics: Array[Label] = []
var _help: Control
var _toast: PanelContainer
var _toast_label: Label
var _toast_remaining: float = 0.0
var _training_button: Button
var _academy_map: Control


func _ready() -> void:
	layer = 20
	process_mode = Node.PROCESS_MODE_ALWAYS
	_make_theme()
	_root = Control.new()
	_root.name = "TrialInterface"
	_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.theme = _theme
	add_child(_root)
	_build_top()
	_build_objective()
	_build_map()
	_build_bottom()
	_build_toast()
	_build_intro()
	_build_choice()
	_build_summary()
	_build_help()
	update_state({})


func _make_theme() -> void:
	_theme = Theme.new()
	# Bundle the glyphs: system font lookup can render Chinese as codepoint boxes.
	var font := preload("res://assets/fonts/NotoSansCJKsc-Regular.otf")
	_display_font = FontVariation.new()
	_display_font.base_font = font
	_display_font.variation_embolden = 0.6
	_theme.default_font = font
	_theme.default_font_size = 16
	if preload("res://mobile/platform.gd").enabled():_theme.default_font_size=24
	_theme.set_color("font_color", "Label", PAPER)
	_theme.set_color("font_color", "Button", PAPER)
	_theme.set_color("font_hover_color", "Button", Color.WHITE)
	_theme.set_color("font_pressed_color", "Button", PAPER)
	_theme.set_font("font", "Button", _display_font)
	_theme.set_stylebox("normal", "Button", _style(PANEL_LIGHT, BORDER, 12))
	_theme.set_stylebox("hover", "Button", _style(Color("4965a8"), BORDER, 12))
	_theme.set_stylebox("pressed", "Button", _style(Color("1b2c55"), BORDER, 12))
	_theme.set_stylebox("focus", "Button", _style(Color(0, 0, 0, 0), GOLD, 12))
	_theme.set_constant("outline_size", "Label", 0)


func _style(background: Color, border: Color = BORDER, radius: int = 10, padding: int = 12) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = background
	style.border_color = border
	style.set_border_width_all(1)
	style.set_corner_radius_all(clampi(radius, 3, 6))
	style.shadow_color = Color(0.035, 0.055, 0.13, 0.28)
	style.shadow_size = 2
	style.shadow_offset = Vector2(0, 3)
	style.content_margin_left = padding
	style.content_margin_right = padding
	style.content_margin_top = padding
	style.content_margin_bottom = padding
	return style


func _panel(parent: Node, background: Color = PANEL, border: Color = BORDER, padding: int = 16) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", _style(background, border, 10, padding))
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(panel)
	return panel


func _label(parent: Node, text: String, size: int = 16, color: Color = PAPER) -> Label:
	var label := Label.new()
	label.text = text
	label.add_theme_font_size_override("font_size", maxi(size,20) if preload("res://mobile/platform.gd").enabled() else size)
	label.add_theme_color_override("font_color", color)
	if size >= 18:
		label.add_theme_font_override("font", _display_font)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(label)
	return label


func _paragraph(parent: Node, text: String, size: int = 16, color: Color = MUTED) -> Label:
	var label := _label(parent, text, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return label


func _vbox(parent: Node, separation: int = 10) -> VBoxContainer:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", separation)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(box)
	return box


func _hbox(parent: Node, separation: int = 12) -> HBoxContainer:
	var box := HBoxContainer.new()
	box.add_theme_constant_override("separation", separation)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(box)
	return box


func _spacer(parent: Node, height: float = 0.0, expand: bool = false) -> Control:
	var spacer := Control.new()
	spacer.custom_minimum_size.y = height
	spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if expand:
		spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		spacer.size_flags_vertical = Control.SIZE_EXPAND_FILL
	parent.add_child(spacer)
	return spacer


func _button(parent: Node, text: String, callback: Callable, primary: bool = false) -> Button:
	var button := Button.new()
	button.text = text
	button.custom_minimum_size.y = 72 if preload("res://mobile/platform.gd").enabled() else 40
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_filter = Control.MOUSE_FILTER_STOP
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	if primary:
		button.add_theme_stylebox_override("normal", _style(GOLD, BORDER, 12, 13))
		button.add_theme_stylebox_override("hover", _style(Color("ffd775"), BORDER, 12, 13))
		button.add_theme_stylebox_override("pressed", _style(Color("ec972a"), BORDER, 12, 13))
		button.add_theme_color_override("font_color", INK)
		button.add_theme_color_override("font_hover_color", INK)
		button.add_theme_color_override("font_pressed_color", INK)
	button.pressed.connect(callback)
	parent.add_child(button)
	return button


func _bar(parent: Node, color: Color, height: float = 7.0) -> ProgressBar:
	var bar := ProgressBar.new()
	bar.custom_minimum_size.y = height
	bar.show_percentage = false
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var background := _style(INK, Color.TRANSPARENT, 3, 0)
	var fill := _style(color, Color.TRANSPARENT, 3, 0)
	for style: StyleBoxFlat in [background, fill]:
		style.set_border_width_all(0)
		style.set_corner_radius_all(3)
		style.shadow_size = 0
	bar.add_theme_stylebox_override("background", background)
	bar.add_theme_stylebox_override("fill", fill)
	parent.add_child(bar)
	return bar


func _line(parent: Node, color: Color = Color("4b6297")) -> ColorRect:
	var line := ColorRect.new()
	line.color = color
	line.custom_minimum_size.y = 2
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(line)
	return line


func _icon(parent: Node, id: String, fallback: String, size: float, color: Color = GOLD) -> Control:
	var holder := CenterContainer.new()
	holder.custom_minimum_size = Vector2(size, size)
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(holder)
	if id.begins_with("skill_") or id.begins_with("artifact_"):
		var icon := CombatIcon.new()
		icon.icon_id = id
		icon.custom_minimum_size = Vector2(size, size)
		holder.add_child(icon)
	else:
		var glyph := _label(holder, fallback, int(size * 0.55), color)
		glyph.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	return holder


func _build_top() -> void:
	var right := _hbox(_root, 10)
	right.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	right.offset_left = -354
	right.offset_right = -24
	right.offset_top = 26
	right.offset_bottom = 70
	right.custom_minimum_size = Vector2(330, 44)
	var time_panel := _panel(right, PANEL, BORDER, 10)
	time_panel.custom_minimum_size.x = 88
	_timer_label = _label(time_panel, "00:00", 20)
	_timer_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_training_button = _button(right, "暂停敌人", func(): training_toggled.emit())
	_training_button.custom_minimum_size.x = 116
	_training_button.tooltip_text = "暂停 NPC 移动和攻击，便于观察道具与熟悉操作"
	var help_button := _button(right, "菜单  Esc", func(): help_toggled.emit())
	help_button.custom_minimum_size.x = 106


func _build_objective() -> void:
	var panel := _panel(_root, PANEL, BORDER, 14)
	panel.position = Vector2(20, 22)
	panel.custom_minimum_size = Vector2(268, 92)
	var col := _vbox(panel, 7)
	var row := _hbox(col, 8)
	_label(row, "试炼目标", 12, GOLD)
	_spacer(row, 0, true)
	_objective_count = _label(row, "0 / 1", 12, MUTED)
	_objective_title = _paragraph(col, "初入试炼", 20, PAPER)
	_objective_detail = _paragraph(col, "熟悉盾卫的动作，收集奇物，建立你的第一条雷电联动。", 14)
	_objective_detail.custom_minimum_size.x = 240
	_objective_detail.max_lines_visible = 2
	_objective_detail.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_objective_detail.mouse_filter = Control.MOUSE_FILTER_STOP
	_objective_bar = _bar(col, GOLD, 6)
	_status_label = _paragraph(_root, "面朝敌方弹丸，按住 Q 举盾。", 13, PAPER)
	_status_label.position = Vector2(27, 180)
	_status_label.size = Vector2(268, 48)
	_status_label.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.8))
	_status_label.add_theme_constant_override("shadow_offset_x", 1)
	_status_label.add_theme_constant_override("shadow_offset_y", 2)


func _build_bottom() -> void:
	# Split the HUD into three islands to keep the combat centre unobstructed.
	var left := _panel(_root, Color("0b1b2ddd"), Color("a8916677"), 12)
	left.name="PlayerVitals"
	left.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
	left.offset_left=115;left.offset_right=322;left.offset_top=-144;left.offset_bottom=-18
	left.grow_vertical=Control.GROW_DIRECTION_BEGIN
	_hero_badge=TextureRect.new()
	_hero_badge.texture=preload("res://ui/hero_art.gd").texture("pan",true)
	_hero_badge.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	_hero_badge.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_root.add_child(_hero_badge)
	_hero_badge.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
	_hero_badge.offset_left=13;_hero_badge.offset_right=128;_hero_badge.offset_top=-143;_hero_badge.offset_bottom=-28
	_hero_badge.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var badge_shader:=Shader.new();badge_shader.code="shader_type canvas_item; varying vec2 local_uv; void vertex(){local_uv=VERTEX/vec2(115.0);} void fragment(){vec4 t=texture(TEXTURE,UV);float d=abs(local_uv.x-.5)+abs(local_uv.y-.5);if(d>.50){discard;} COLOR=mix(t,vec4(.86,.73,.48,1.),smoothstep(.46,.475,d));}"
	var badge_mat:=ShaderMaterial.new();badge_mat.shader=badge_shader;_hero_badge.material=badge_mat
	var resources := _vbox(left, 3)
	var name_row := _hbox(resources, 8)
	_hero_label = _label(name_row, "磐 · 盾卫", 19, GOLD)
	_spacer(name_row, 0, true)
	_level_label = _label(name_row, "LV.1", 12, GOLD)
	_hero_bonus_label = _label(resources, "", 11, MUTED);_hero_bonus_label.hide()
	_health_label = _label(resources, "100 / 100", 20, PAPER)
	_health_bar = _bar(resources, Color("51d994"), 12)
	var minor := _hbox(resources, 8)
	_guard_label = _label(minor, "100 / 100", 11, GOLD)
	_guard_bar = _bar(minor, GOLD, 4);_guard_bar.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	_xp_bar = _bar(resources, Color("75bccc"), 3)
	var row := _hbox(resources, 10)
	var shield_col := _vbox(row, 1);shield_col.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	_shield_label = _label(shield_col, "临时护盾 0", 11, BLUE)
	_shield_bar = _bar(shield_col, BLUE, 3)
	var charge_col := _vbox(row, 1);charge_col.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	_charge_label = _label(charge_col, "电荷 0 / 60", 11, GOLD)
	_charge_bar = _bar(charge_col, GOLD, 3)
	var skill_row := _hbox(_root, 5)
	skill_row.name="CombatMedallions"
	skill_row.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	skill_row.offset_left=-248;skill_row.offset_right=347;skill_row.offset_top=-143;skill_row.offset_bottom=-12
	_build_skill(skill_row, "attack_cd", "左键", "挥盾", "近身扇击", "skill_attack", "击")
	_build_skill(skill_row, "guard", "Q", "架盾", "按住 / 松开", "skill_block", "盾")
	_build_skill(skill_row, "dash_cd", "Space", "盾冲", "快速突进", "skill_dash", "冲")
	_build_skill(skill_row, "totem_cd", "E", "导体图腾", "鼠标选点", "skill_totem", "阵")
	_build_skill(skill_row, "shield_throw_cd", "1", "回旋飞盾", "往返攻击", "skill_shield_throw", "旋")
	_build_skill(skill_row, "storm_cd", "2", "雷暴领域", "范围落雷", "skill_storm", "雷")
	_build_skill(skill_row, "arcane_a_cd", "3", "流火星", "元素秘术", "skill_ember_orb", "炎")
	_build_skill(skill_row, "arcane_b_cd", "4", "霜环", "元素秘术", "skill_frost_nova", "霜")
	var inventory := _panel(_root, Color("0b1b2ddd"), Color("a8916677"), 9)
	inventory.name="BuildEntry"
	inventory.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	inventory.offset_left=-182;inventory.offset_right=-20;inventory.offset_top=-116;inventory.offset_bottom=-18
	var inv_col:=_vbox(inventory,4)
	var entry:=_button(inv_col, "万象构筑  B", func(): build_requested.emit())
	entry.add_theme_stylebox_override("normal",_style(Color("234347"),Color("a78f63"),2,7))
	_build_status = _paragraph(inv_col, "奇物 0 / 24\n反应 0 次", 12, TEAL)
	_build_status.mouse_filter = Control.MOUSE_FILTER_STOP


func _build_map() -> void:
	_academy_map = MapScript.new()
	_academy_map.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	_academy_map.offset_left=-214;_academy_map.offset_right=-22;_academy_map.offset_top=89;_academy_map.offset_bottom=281
	_academy_map.custom_minimum_size=Vector2(192,192)
	_root.add_child(_academy_map)
	_academy_map.tooltip_text="按住 Tab 查看全景 · 滚轮缩放"


func set_map_geometry(geometry: Dictionary) -> void:
	_academy_map.configure(geometry)

func configure_mobile() -> void:
	_root.get_node("CombatMedallions").hide()
	_root.get_node("BuildEntry").hide()
	_training_button.get_parent().hide()
	var vitals: Control=_root.get_node("PlayerVitals")
	vitals.set_anchors_and_offsets_preset(Control.PRESET_TOP_LEFT)
	vitals.grow_vertical=Control.GROW_DIRECTION_END
	vitals.offset_left=117;vitals.offset_right=355;vitals.offset_top=245;vitals.offset_bottom=390
	_hero_badge.set_anchors_and_offsets_preset(Control.PRESET_TOP_LEFT)
	_hero_badge.offset_left=15;_hero_badge.offset_right=125;_hero_badge.offset_top=252;_hero_badge.offset_bottom=362
	_academy_map.offset_top=141;_academy_map.offset_bottom=333
	_academy_map.tooltip_text="按住全景按钮查看地图"
	_toast.offset_top=70;_toast.offset_bottom=124
	for button in _root.find_children("*","Button",true,false):
		button.custom_minimum_size.y=maxf(button.custom_minimum_size.y,58)


func update_map_markers(position: Vector3, aim: Vector3, enemies: Array, caches: Array) -> void:
	_academy_map.update_markers(position, aim, enemies, caches)


func _build_skill(parent: Node, key: String, shortcut: String, title: String, detail: String, id: String, glyph: String) -> void:
	var panel := PanelContainer.new()
	parent.add_child(panel)
	panel.add_theme_stylebox_override("panel",StyleBoxEmpty.new())
	panel.mouse_filter = Control.MOUSE_FILTER_STOP
	panel.custom_minimum_size = Vector2(66, 126)
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var col := _vbox(panel, 1)
	var level_label := _label(col, "Lv.1", 10, Color("dae4db"))
	level_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	var frame:=PanelContainer.new();frame.custom_minimum_size=Vector2(66,66);col.add_child(frame)
	var style:=_style(Color("102539eb"),Color("d7b777"),33,8)
	style.set_corner_radius_all(33);style.set_border_width_all(2);style.shadow_color=Color("081420ac");style.shadow_size=4
	frame.add_theme_stylebox_override("panel",style)
	var skill_icon = _icon(frame, id, glyph, 42, PAPER)
	var key_label := _label(col, shortcut, 12, GOLD)
	key_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	var name_label := _label(col, title, 11, PAPER)
	name_label.hide()
	name_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	var cooldown := _label(col, detail, 10, MUTED)
	cooldown.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	for l in [key_label,name_label,cooldown,level_label]:
		l.add_theme_color_override("font_shadow_color",Color("07141e"));l.add_theme_constant_override("shadow_offset_y",2);l.add_theme_constant_override("outline_size",2);l.add_theme_color_override("font_outline_color",Color("0b1724"))
	_skill_level_labels[id] = level_label
	_skill_cooldowns[key] = {"label": cooldown, "default": detail, "id": id, "title": title, "title_label":name_label, "key_label":key_label, "icon":skill_icon, "level_label":level_label}
	_skill_panels[key] = panel


func _build_toast() -> void:
	_toast = _panel(_root, PANEL_LIGHT, BORDER, 13)
	_toast.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	_toast.offset_left = -310
	_toast.offset_right = 310
	_toast.offset_top = 30
	_toast.offset_bottom = 76
	_toast_label = _paragraph(_toast, "", 18, PAPER)
	_toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast.hide()


func _modal(name_text: String, width: float, height: float) -> Dictionary:
	var overlay := Control.new()
	overlay.name = name_text
	overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.add_child(overlay)
	var shade := ColorRect.new()
	shade.color = Color(0.035, 0.052, 0.13, 0.78)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.add_child(shade)
	preload("res://mobile/platform.gd").bleed_background(shade)
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.add_child(center)
	var panel := _panel(center, PANEL, BORDER, 28)
	panel.custom_minimum_size = Vector2(width, height)
	panel.mouse_filter = Control.MOUSE_FILTER_STOP
	var col := _vbox(panel, 14)
	return {"overlay": overlay, "column": col, "panel": panel}


func _build_intro() -> void:
	var modal := _modal("Welcome", 816, 570)
	_intro = modal["overlay"]
	var col: VBoxContainer = modal["column"]
	var eyebrow := _label(col, "WANXIANG TRIAL  /  v0.21", 13, MUTED)
	eyebrow.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var title := _label(col, "万象试炼", 50, PAPER)
	title.add_theme_color_override("font_outline_color", INK)
	title.add_theme_constant_override("outline_size", 5)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var subtitle := _label(col, "失控澄庭  ·  单人闯关", 21, GOLD)
	subtitle.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var desc := _paragraph(col, "选择路线与奇物，闯过八个区域，击败澄庭镇守机。\n清房后选择成长，精英后觉醒；死亡结束本次冒险。", 18, PAPER)
	desc.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_spacer(col, 4)
	_line(col)
	var route := _hbox(col, 12)
	for step in [["01", "选择路线", "摧毁核心 · 护送灵灯"], ["02", "破境觉醒", "盾卫 · 游侠 · 机巧师"], ["03", "挑战镇守机", "识别预警 · 引导冲撞"]]:
		var step_panel := _panel(route, PANEL_LIGHT, BORDER, 14)
		step_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var step_col := _vbox(step_panel, 4)
		_label(step_col, step[0], 19, GOLD)
		_label(step_col, step[1], 21, PAPER)
		_label(step_col, step[2], 13, MUTED)
	var keys := _paragraph(col, "WASD 移动并转身  ·  按住右键精确瞄准  ·  左键普攻\nQ 架盾 / 松开放电  ·  Space 盾冲  ·  E 图腾\n1 回旋飞盾  ·  2 雷暴领域（鼠标选点）", 15, PAPER)
	keys.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_spacer(col, 1, true)
	var start := _button(col, "选择角色 · 首章冒险     →", func(): adventure_requested.emit(), true)
	_button(col, "自由训练 · 熟悉操作与道具", _start, false)
	start.custom_minimum_size.y = 51
	start.add_theme_font_size_override("font_size", 20)
	var foot := _label(col, "单人首章  ·  WASD / 方向键移动  ·  Esc 操作  ·  联机尚未开放", 12, MUTED)
	foot.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER


func _start() -> void:
	hide_intro()
	start_requested.emit()


func _build_choice() -> void:
	var modal := _modal("ArtifactChoice", 900, 510)
	_choice = modal["overlay"]
	_choice_panel = modal["panel"]
	var col: VBoxContainer = modal["column"]
	col.add_theme_constant_override("separation", 10)
	_choice_eyebrow = _label(col, "升级奖励", 13, GOLD)
	_choice_title = _label(col, "新奇物解锁！", 32, PAPER)
	_choice_description = _paragraph(col, "装备奇物，接着开打。", 16, MUTED)
	_line(col)
	_choice_cards = _hbox(col, 16)
	_choice_cards.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_choice.visibility_changed.connect(_sync_choice_previews)
	_choice.hide()


func show_artifact_choice(ids: Array) -> void:
	if not is_instance_valid(_choice):
		return
	_clear_choice_cards()
	_choice_mode = "artifact"
	_choice_eyebrow.text = "升级奖励"
	_choice_title.text = "新奇物解锁！"
	_choice_description.text = "装备奇物，接着开打。"
	_choice_panel.add_theme_stylebox_override("panel", _style(PANEL, BORDER, 10, 28))
	if ids.is_empty():
		_choice.hide()
		return
	var multiple := ids.size() > 1
	_choice_panel.custom_minimum_size = Vector2(960, 636) if multiple else Vector2(900, 510)
	for id_value in ids:
		var id := str(id_value)
		var data: Dictionary = ARTIFACTS.get(id, {"name": "未知奇物", "glyph": "象", "category": "奇物", "description": "一件来自试炼场的奇物。", "hint": "装备后继续试炼。"})
		var card := _panel(_choice_cards, PANEL_LIGHT, BORDER, 16)
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		card.custom_minimum_size.x = 232
		var content: BoxContainer = _vbox(card, 9) if multiple else _hbox(card, 22)
		var preview := ArtifactPreviewScript.new()
		preview.custom_minimum_size = Vector2(0, 172) if multiple else Vector2(288, 288)
		preview.size_flags_horizontal = Control.SIZE_EXPAND_FILL if multiple else Control.SIZE_FILL
		preview.size_flags_vertical = Control.SIZE_FILL if multiple else Control.SIZE_EXPAND_FILL
		content.add_child(preview)
		preview.configure(id, str(data["glyph"]))
		_choice_previews.append(preview)
		var details := _vbox(content, 7 if multiple else 12)
		details.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		details.size_flags_vertical = Control.SIZE_EXPAND_FILL
		_label(details, str(data["category"]), 12, GOLD)
		_label(details, str(data["name"]), 24 if multiple else 30)
		_paragraph(details, str(data["description"]), 16 if multiple else 18, PAPER)
		_spacer(details, 4, true)
		_paragraph(details, str(data["hint"]), 13 if multiple else 14, MUTED)
		var button := _button(details, "装备该奇物     →", _select_artifact.bind(id), true)
		button.custom_minimum_size.y = 43
	_choice.show()
	_sync_choice_previews()


func show_upgrade_choice(options: Array, hero_level: int) -> void:
	if not is_instance_valid(_choice):
		return
	_clear_choice_cards()
	_choice_mode = "upgrade"
	_choice_eyebrow.text = "角色 Lv.%d  ·  升级奖励" % hero_level
	_choice_title.text = "选择一项成长"
	_choice_description.text = "角色每级自动获得：生命 +60  ·  全伤害 +4%\n技能与道具均可强化至 Lv.3，本次选择一项。"
	_choice_panel.add_theme_stylebox_override("panel", _style(PANEL, BORDER, 12, 20))
	_choice_panel.custom_minimum_size = Vector2(1040, 650)
	for option_value in options.slice(0, 3):
		if not option_value is Dictionary:
			continue
		var option: Dictionary = option_value
		var id := str(option.get("id", ""))
		if id.is_empty() or id in _upgrade_option_ids:
			continue
		_upgrade_option_ids.append(id)
		var item := str(option.get("kind", "skill")) == "item"
		var current_level := int(option.get("level", 0))
		var next_level := int(option.get("next_level", current_level))
		var card := _panel(_choice_cards, PANEL_LIGHT, BORDER, 14)
		card.name = "Upgrade_" + id
		card.set_meta("upgrade_id", id)
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		card.custom_minimum_size.x = 280
		var col := _vbox(card, 7)
		var category := "道具" if item else "技能"
		if id in ["artifact_orbit_blades", "artifact_storm_sprite"]:
			category = "自动环绕 · 道具"
		_label(col, ("获取" if current_level == 0 else "强化") + " · " + category, 12, GOLD if item else BLUE)
		_label(col, str(option.get("name", id)), 24, PAPER)
		var asset_id := str(option.get("asset_id", ""))
		var icon_id := str(option.get("icon_id", id))
		if item and not asset_id.is_empty():
			var preview := ArtifactPreviewScript.new()
			preview.custom_minimum_size = Vector2(0, 156)
			preview.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			col.add_child(preview)
			preview.configure(asset_id, str(ARTIFACTS.get(asset_id, {}).get("glyph", "象")))
			_choice_previews.append(preview)
		else:
			var illustration := _panel(col, Color("18294f"), Color("416a9c"), 8)
			illustration.custom_minimum_size.y = 156
			var center := CenterContainer.new()
			center.mouse_filter = Control.MOUSE_FILTER_IGNORE
			illustration.add_child(center)
			_icon(center, icon_id, "技", 96, BLUE)
		_label(col, "Lv.%d  →  Lv.%d" % [current_level, next_level], 17, GOLD)
		var description_scroll := ScrollContainer.new()
		description_scroll.name = "UpgradeDescriptionScroll"
		description_scroll.custom_minimum_size.y = 96
		description_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
		description_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		description_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
		description_scroll.mouse_filter = Control.MOUSE_FILTER_STOP
		col.add_child(description_scroll)
		var description := _paragraph(description_scroll, str(option.get("description", "")), 15, PAPER)
		description.name = "UpgradeDescription"
		_paragraph(col, str(option.get("hint", "")), 12, MUTED)
		var button_text := "获取" + ("道具" if item else "技能") + "     →" if current_level == 0 else "强化至 Lv.%d     →" % next_level
		var button := _button(col, button_text, _select_upgrade.bind(id, _offer_generation), true)
		button.custom_minimum_size.y = 44
		card.tooltip_text = str(option.get("name", id)) + "\n" + str(option.get("description", ""))
	if _upgrade_option_ids.is_empty():
		_choice.hide()
		return
	_choice.show()
	_sync_choice_previews()


func _select_upgrade(id: String, generation: int = -1) -> void:
	# A queued click from a removed card must not spend a new same-id offer.
	if generation >= 0 and generation != _offer_generation:
		return
	if _choice_mode != "upgrade" or not _choice.visible or id not in _upgrade_option_ids:
		return
	_upgrade_option_ids.clear()
	_choice.hide()
	upgrade_selected.emit(id)


func _sync_choice_previews() -> void:
	var active := is_instance_valid(_choice) and _choice.is_visible_in_tree()
	for preview in _choice_previews:
		if is_instance_valid(preview):
			preview.set_active(active)


func _clear_choice_cards() -> void:
	_offer_generation += 1
	_upgrade_option_ids.clear()
	for preview in _choice_previews:
		if is_instance_valid(preview):
			preview.set_active(false)
	_choice_previews.clear()
	for child in _choice_cards.get_children():
		_choice_cards.remove_child(child)
		child.queue_free()


func _select_artifact(id: String) -> void:
	_choice.hide()
	artifact_selected.emit(id)


func _build_summary() -> void:
	var modal := _modal("TrialSummary", 760, 490)
	_summary = modal["overlay"]
	var col: VBoxContainer = modal["column"]
	_label(col, "构筑已成形", 14, GOLD)
	_label(col, "成长试炼完成！", 40, PAPER)
	_summary_detail = _paragraph(col, "角色达到 Lv.8，击败至少 5 名守卫，\n并将一件道具与一项技能强化至 Lv.2。继续探索你的组合！", 17, MUTED)
	_line(col)
	var metrics := _hbox(col, 14)
	for label_text in ["试炼用时", "击败目标", "成功格挡", "连锁命中"]:
		var metric := _panel(metrics, PANEL_LIGHT, BORDER, 16)
		metric.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var metric_col := _vbox(metric, 7)
		_label(metric_col, label_text, 13, MUTED)
		_summary_metrics.append(_label(metric_col, "0", 28, GOLD))
	_spacer(col, 4, true)
	var retry := _button(col, "再试一次     →", _restart, true)
	retry.custom_minimum_size.y = 50
	_button(col, "留在场中 · 自由训练", _continue_training)
	_summary.hide()


func show_summary(stats: Dictionary) -> void:
	if not is_instance_valid(_summary):
		return
	_summary_metrics[0].text = _format_time(float(stats.get("elapsed", 0)))
	_summary_metrics[1].text = str(int(stats.get("kills", 0)))
	_summary_metrics[2].text = str(int(stats.get("blocks", 0)))
	_summary_metrics[3].text = str(int(stats.get("chain_hits", 0)))
	_summary.show()
	_choice.hide()
	_help.hide()


func _restart() -> void:
	_summary.hide()
	_choice.hide()
	_help.hide()
	restart_requested.emit()


func _continue_training() -> void:
	_summary.hide()
	training_toggled.emit()


func _build_help() -> void:
	var modal := _modal("Controls", 928, 648)
	_help = modal["overlay"]
	var col: VBoxContainer = modal["column"]
	col.add_theme_constant_override("separation", 10)
	_label(col, "磐 · 盾卫  /  v0.21", 13, GOLD)
	_label(col, "操作与联动", 31, PAPER)
	_line(col)
	if preload("res://mobile/platform.gd").enabled():
		for entry in [
			["移动与攻击","左侧摇杆移动；按住右侧攻击连续出手。轻点攻击或技能时，优先瞄准附近可见的敌人。"],
			["精确施法","按住技能并拖动选择方向和距离，松手释放。拉出按钮约两倍半半径即可取消施法，不消耗冷却。"],
			["防御与闪避","按住防御可拖动转向，松开释放储存的电荷。移动时点击闪避，沿摇杆方向突进。"],
			["成长与探索","奇物自动生效。角色、技能和奇物可以升级，在构筑中切换两格秘术；靠近事件或已激活北门，点击交互。"],
			["地图与暂停","按住全景查看整张地图，松手恢复。暂停可调整画质、帧率和镜头；切到后台自动暂停，返回后手动继续。"],
		]:
			_label(col,entry[0],24,GOLD)
			_paragraph(col,entry[1],21,PAPER)
		_spacer(col,0,true)
		_button(col,"返回试炼",func():help_toggled.emit(),true)
		_help.hide()
		return
	var body := _hbox(col, 20)
	var controls := _vbox(body, 8)
	controls.custom_minimum_size.x = 408
	controls.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_label(controls, "移动、瞄准与防守", 17, PAPER)
	for key_help in [
		["W A S D", "移动并转身", "也可用方向箭头；松开后保持朝向。"],
		["按住右键", "精确瞄准", "朝向鼠标；可同时移动和瞄准。"],
		["左键", "近身挥盾", "攻击时立即朝向鼠标目标。"],
		["Q", "架盾 / 松盾", "默认沿当前朝向；右键 + Q 鼠标定向。"],
		["Space", "盾冲", "有移动输入沿移动方向，否则沿当前朝向。"],
		["E", "部署图腾", "用鼠标选择地面空地，为电弧搭路。"]
	]:
		var row := _hbox(controls, 12)
		var key := _label(row, key_help[0], 14, GOLD)
		key.custom_minimum_size.x = 80
		key.add_theme_font_override("font", _display_font)
		var detail := _vbox(row, 0)
		detail.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_label(detail, key_help[1], 14, PAPER)
		_paragraph(detail, key_help[2], 12, MUTED)
	var abilities := _vbox(body, 10)
	abilities.custom_minimum_size.x = 386
	abilities.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for ability in [
		["skill_shield_throw", "1  回旋飞盾", "开局可用 · 可强化至 Lv.3", "飞出、回收各可命中一次，可消耗电荷强化。带电飞盾遇图腾，配合导流环传电；回响线圈可返盾。"],
		["skill_storm", "2  雷暴领域", "开局可用 · 可强化至 Lv.3", "鼠标选择空地，唤出连续落雷的领域。升级可强化领域；导流环可借图腾把带电雷暴传到领域外。"]
	]:
		var card := _panel(abilities, PANEL_LIGHT, BORDER, 12)
		card.size_flags_vertical = Control.SIZE_EXPAND_FILL
		var card_col := _vbox(card, 6)
		var title_row := _hbox(card_col, 9)
		_icon(title_row, ability[0], "", 34)
		var titles := _vbox(title_row, 0)
		_label(titles, ability[1], 18, PAPER)
		_label(titles, ability[2], 12, GOLD)
		_paragraph(card_col, ability[3], 13, PAPER)
	_line(col)
	_paragraph(col, "升级三选一：选择获取道具或强化已有技能、道具，均可升至 Lv.3。冒险清房后选择成长，每级生命 +20、全伤害 +4%；训练每级生命 +60。", 13, PAPER)
	_paragraph(col, "自动环绕：星环刃会攻击近身敌人；巡雷灵在身边巡游并自动放电。获得后无需按键，升级可进一步强化。", 13, BLUE)
	_paragraph(col, "格挡消耗耐力；蓄雷钉把格挡量转为电荷。举盾时可直接按 1 / 2，把电荷转入技能；松盾则释放电弧。临时护盾不补充格挡耐力。", 13, MUTED)
	_paragraph(col, "探索：F 领取储备箱灵尘 · 按住 Tab 看全景 · 滚轮缩放。小地图金点是未领取储备箱，红点是守卫。", 13, MUTED)
	_spacer(col, 0, true)
	_button(col, "返回试炼     Esc", func(): help_toggled.emit(), true)
	_help.hide()


func configure_hero(id: String, names: Dictionary) -> void:
	selected_hero=id
	if is_instance_valid(_hero_badge):_hero_badge.texture=preload("res://ui/hero_art.gd").texture(id,true)
	_hero_label.text=preload("res://combat/hero_catalog.gd").HEROES[id]["name"]
	for key in _skill_cooldowns:
		if key in ["arcane_a_cd","arcane_b_cd"]:continue
		var skill: Dictionary=_skill_cooldowns[key]
		skill["title"]=names[skill["id"]]
		skill["title_label"].text=names[skill["id"]]
		skill["icon"].get_child(0).icon_id=(id+"_" if id!="pan" else "")+str(skill["id"])
		skill["icon"].get_child(0).queue_redraw()
		if id!="pan":
			skill["default"]={"attack_cd":"远程攻击","guard":"按住防御","dash_cd":"快速位移","totem_cd":"部署装置","shield_throw_cd":"鼠标瞄准","storm_cd":"准备就绪"}.get(key,"准备就绪")
	if id!="pan":
		_help.queue_free()
		var modal:=_modal("HeroControls",800,500)
		_help=modal["overlay"]
		var col: VBoxContainer=modal["column"]
		_label(col,_hero_label.text+" · 操作与基础技能",30,GOLD)
		_paragraph(col,"WASD / 方向键移动 · 右键瞄准 · 左键普攻\nQ 正面防御 · Space 位移 · E 部署 · 1 / 2 主动技能",17,PAPER)
		var catalog=preload("res://combat/hero_catalog.gd")
		for key in ["skill_attack","skill_totem","skill_shield_throw","skill_storm"]:
			_paragraph(col,names[key]+"："+catalog.description(id,key,1),16,PAPER)
		_button(col,"返回游戏 · Esc",func(): help_toggled.emit(),true)
		_help.hide()

func show_help(visible: bool) -> void:
	if is_instance_valid(_help):
		_help.visible = visible


func hide_intro() -> void:
	if is_instance_valid(_intro):
		_intro.hide()


func is_modal_open() -> bool:
	return (is_instance_valid(_intro) and _intro.visible) or (is_instance_valid(_choice) and _choice.visible) or (is_instance_valid(_summary) and _summary.visible) or (is_instance_valid(_help) and _help.visible)


func show_toast(text: String) -> void:
	if not is_instance_valid(_toast):
		return
	_toast_label.text = text
	_toast_remaining = 3.4
	_toast.modulate.a = 1.0
	_toast.show()


func _process(delta: float) -> void:
	if _toast_remaining > 0.0:
		_toast_remaining = maxf(0.0, _toast_remaining - delta)
		_toast.modulate.a = clampf(_toast_remaining / 0.6, 0.0, 1.0)
		if _toast_remaining <= 0.0:
			_toast.hide()


func update_state(state: Dictionary) -> void:
	if not is_instance_valid(_health_bar):
		return
	if selected_hero=="pan":
		var forms=preload("res://combat/shield_forms.gd")
		var form: String=str(state.get("shield_form",""))
		var title: String=forms.DATA[form].name if form in forms.IDS else "回旋飞盾"
		var skill: Dictionary=_skill_cooldowns["shield_throw_cd"]
		if skill.title!=title:
			skill.title=title;skill.title_label.text=title
			var glyph=skill.icon.get_child(0)
			glyph.icon_id=forms.DATA[form].icon if form in forms.IDS else "skill_shield_throw"
			glyph.queue_redraw()
	var max_hp := maxf(1.0, float(state.get("max_hp", 100)))
	var hp := clampf(float(state.get("hp", max_hp)), 0.0, max_hp)
	var max_guard := maxf(1.0, float(state.get("max_guard", 100)))
	var guard := clampf(float(state.get("guard", max_guard)), 0.0, max_guard)
	var shield := maxf(0.0, float(state.get("shield", 0)))
	var max_charge := maxf(1.0, float(state.get("max_charge", 60)))
	var charge := clampf(float(state.get("charge", 0)), 0.0, max_charge)
	_health_label.text = "%d / %d" % [ceili(hp), int(max_hp)]
	_health_bar.value = 100.0 * hp / max_hp
	_guard_label.text = "%d / %d" % [ceili(guard), int(max_guard)]
	_guard_bar.value = 100.0 * guard / max_guard
	_shield_label.text = "临时护盾  %d" % ceili(shield)
	_shield_bar.value = clampf(shield / (max_hp * 0.3) * 100.0, 0.0, 100.0)
	_charge_label.text = "电荷  %d / %d" % [int(charge), int(max_charge)]
	_charge_bar.value = 100.0 * charge / max_charge
	var hero_level := int(state.get("level", 1))
	var level_cap := int(state.get("level_cap", 20))
	var xp := maxf(0.0, float(state.get("xp_in_level", state.get("xp", 0))))
	var xp_next := maxf(0.0, float(state.get("xp_to_next", state.get("xp_next", 100))))
	var at_cap := hero_level >= level_cap
	_level_label.text = "LV.%d / %d" % [hero_level, level_cap]
	_xp_bar.value = 100.0 if at_cap else clampf(xp / maxf(1.0, xp_next) * 100.0, 0.0, 100.0)
	var xp_text := "已满级" if at_cap else "经验 %d / %d" % [int(xp), int(xp_next)]
	_hero_bonus_label.text = "全伤害 +%.0f%%  ·  %s" % [float(state.get("hero_damage_bonus", 0.0)), xp_text]
	_xp_bar.tooltip_text = "角色 Lv.%d / %d\n%s" % [hero_level, level_cap, xp_text]
	_timer_label.text = _format_time(float(state.get("elapsed", 0)))
	_objective_title.text = str(state.get("objective_title", "初入试炼"))
	_objective_detail.text = str(state.get("objective_detail", "熟悉盾卫的动作，收集奇物，建立你的第一条雷电联动。"))
	_objective_detail.tooltip_text = _objective_detail.text
	var progress := maxf(0.0, float(state.get("objective_progress", 0)))
	var total := maxf(1.0, float(state.get("objective_total", 1)))
	_objective_count.text = "%d / %d" % [mini(int(progress), int(total)), int(total)]
	_objective_bar.value = clampf(progress / total * 100.0, 0.0, 100.0)
	_status_label.text = str(state.get("status", "面朝敌方弹丸，按住 Q 举盾。"))
	for key in ["attack_cd", "dash_cd", "totem_cd", "shield_throw_cd", "storm_cd", "arcane_a_cd", "arcane_b_cd"]:
		var remaining := maxf(0.0, float(state.get(key, 0)))
		var cooldown: Label = _skill_cooldowns[key]["label"]
		cooldown.text = "%.1f 秒" % remaining if remaining > 0.05 else ""
		cooldown.add_theme_color_override("font_color", GOLD if remaining > 0.05 else MUTED)
	if bool(state.get("shield_in_flight", false)):
		var throw_hint: Label = _skill_cooldowns["shield_throw_cd"]["label"]
		throw_hint.text = "生效中" if not str(state.get("shield_form","")).is_empty() else "回收中"
		throw_hint.add_theme_color_override("font_color", BLUE)
	var guarding := bool(state.get("guarding", false))
	var guard_hint: Label = _skill_cooldowns["guard"]["label"]
	guard_hint.text = "架盾" if guarding else ""
	guard_hint.add_theme_color_override("font_color", GOLD if guarding else MUTED)
	if state.has("training"):
		var shooting_paused := bool(state["training"])
		_training_button.text = "恢复敌人" if shooting_paused else "暂停敌人"
		_training_button.tooltip_text = "让守卫恢复敌人，继续练习格挡储能" if shooting_paused else "暂停 NPC 移动和攻击，便于观察道具与熟悉操作"
	var equipped: Array = state.get("artifacts", [])

	var artifact_levels: Dictionary = state.get("artifact_levels", {})
	var skill_levels: Dictionary = state.get("skill_levels", {})
	var catalog: Variant = state.get("upgrade_catalog", {})
	var item_count := 0
	var inventory_hint := ""
	var vocabulary = preload("res://combat/wanxiang_catalog.gd")
	for id in vocabulary.ITEM_IDS:
		var rank := int(artifact_levels.get(id,1 if id in equipped else 0))
		if rank <= 0:continue
		item_count += 1
		inventory_hint += "%s Lv.%d\n%s\n" % [vocabulary.NAMES[id],rank,_catalog_description(catalog,id,"")]
	_build_status.text = "奇物 %d / 24\n反应 %d 次" % [item_count,int(state.get("reaction_count",0))]
	_build_status.tooltip_text = inventory_hint + str(state.get("reaction_recent",""))
	var key := str([equipped, artifact_levels, skill_levels, catalog])
	if key != _artifact_key:
		_artifact_key = key
		_update_artifacts(equipped, artifact_levels, catalog)
		for id in _skill_level_labels:
			var skill_level := clampi(int(skill_levels.get(id, 1)), 1, 3)
			var label: Label = _skill_level_labels[id]
			label.text = "Lv.%d" % skill_level
			label.add_theme_color_override("font_color", GOLD if skill_level == 3 else BLUE)
		for skill_key in _skill_cooldowns:
			var skill: Dictionary = _skill_cooldowns[skill_key]
			var skill_level := clampi(int(skill_levels.get(skill["id"], 1)), 1, 3)
			var panel: PanelContainer = _skill_panels[skill_key]
			panel.tooltip_text = "%s · Lv.%d\n%s" % [skill["title"], skill_level, _catalog_description(catalog, str(skill["id"]), str(skill["default"]))]


func _update_artifacts(equipped: Array, levels: Dictionary = {}, catalog: Variant = {}) -> void:
	for slot in _artifact_slots:
		var item_level := clampi(int(levels.get(slot["id"], 1 if equipped.has(slot["id"]) else 0)), 0, 3)
		var present := item_level > 0
		var panel: PanelContainer = slot["panel"]
		panel.add_theme_stylebox_override("panel", _style(GOLD if present else Color("172e38"), BORDER, 10, 5))
		var icon: Control = slot["icon"]
		icon.modulate = Color.WHITE if present else Color(0.66, 0.70, 0.82, 0.55)
		var title: Label = slot["title"]
		title.add_theme_color_override("font_color", INK if present else MUTED)
		var status: Label = slot["state"]
		status.text = "Lv.%d" % item_level if present else "未获得"
		status.add_theme_color_override("font_color", Color("674016") if present else MUTED)
		var mode: Label = slot["mode"]
		mode.add_theme_color_override("font_color", Color("285353") if present else MUTED)
		panel.tooltip_text = "%s · %s\n%s" % [ARTIFACTS[slot["id"]]["name"], status.text, _catalog_description(catalog, str(slot["id"]), str(ARTIFACTS[slot["id"]]["description"]))]


func _catalog_description(catalog: Variant, id: String, fallback: String) -> String:
	var entry: Variant = null
	if catalog is Dictionary:
		entry = catalog.get(id)
	elif catalog is Array:
		for candidate in catalog:
			if candidate is Dictionary and str(candidate.get("id", "")) == id:
				entry = candidate
				break
	if entry is Dictionary:
		var text := str(entry.get("description", fallback))
		var hint := str(entry.get("hint", ""))
		return text + ("\n" + hint if not hint.is_empty() else "")
	if entry is String:
		return entry
	return fallback


func _format_time(seconds: float) -> String:
	var whole := maxi(0, int(seconds))
	return "%02d:%02d" % [whole / 60, whole % 60]

func configure_spells(slots: Array, ranks: Dictionary) -> void:
	var C=preload("res://combat/wanxiang_catalog.gd")
	for id in C.SPELL_IDS:_skill_level_labels.erase(id)
	for i in range(2):
		var key: String=["arcane_a_cd","arcane_b_cd"][i]
		var id: String=slots[i]
		var entry: Dictionary=_skill_cooldowns[key]
		var level: Label=entry.level_label
		entry.id=id;entry.title=C.NAMES[id];entry.title_label.text=C.NAMES[id]
		_skill_level_labels[id]=level
		if level!=null:level.text="Lv.%d" % int(ranks.get(id,1))
		var icon: Control=entry.icon.get_child(0)
		if icon is Label:icon.text=C.SPELLS[id].glyph;icon.add_theme_color_override("font_color",C.color(id))
		elif icon is CombatIcon:icon.icon_id=id;icon.queue_redraw()
		_skill_panels[key].tooltip_text=C.describe(id,int(ranks.get(id,1)))
