extends RefCounted
const INK=Color("081b29")
const PANEL=Color("132e3ee8")
const EDGE=Color("386172")
const GOLD=Color("e8c68a")
const PAPER=Color("edf4ee")
class Atmosphere:
	extends Control
	func _ready() -> void:mouse_filter=Control.MOUSE_FILTER_IGNORE
	func _draw() -> void:
		draw_set_transform(Vector2.ZERO,0,size/Vector2(1440,900))
		draw_rect(Rect2(0,0,1440,900),Color("071522"))
		for i in range(45):
			var shade:=Color("0d2332").lerp(Color("071522"),float(i)/45)
			draw_rect(Rect2(0,i*20,1440,21),shade)
		# Static drafting grid and subdued terrain contours keep text dominant.
		for x in range(0,1441,48):draw_line(Vector2(x,0),Vector2(x,900),Color("102838"),1)
		for y in range(0,901,48):draw_line(Vector2(0,y),Vector2(1440,y),Color("102838"),1)
		for contour in range(7):
			var points:=PackedVector2Array()
			for i in range(49):
				var x:=i*32.0
				var y:=530+sin(i*.21+contour*.16)*100+cos(i*.43)*26+contour*31
				points.append(Vector2(x,y))
			draw_polyline(points,Color("1a3542"),1,true)
		for p in [Vector2(1140,200),Vector2(1260,650),Vector2(120,710)]:
			draw_arc(p,74,0,TAU,64,Color("21404b"),1,true)
			draw_line(p-Vector2(85,0),p+Vector2(85,0),Color("21404b"),1)
			draw_line(p-Vector2(0,85),p+Vector2(0,85),Color("21404b"),1)
		draw_line(Vector2(48,14),Vector2(214,14),Color("a48c62"),2)
		draw_line(Vector2(1226,886),Vector2(1392,886),Color("a48c62"),2)
	func _notification(what: int) -> void:
		if what==NOTIFICATION_RESIZED:queue_redraw()
static func style(color: Color, border: Color=EDGE, padding:=16) -> StyleBoxFlat:
	var s:=StyleBoxFlat.new()
	s.bg_color=color;s.border_color=border;s.set_border_width_all(1);s.set_corner_radius_all(3)
	s.content_margin_left=padding;s.content_margin_right=padding;s.content_margin_top=12;s.content_margin_bottom=12
	return s
static func build(hud, title: String, subtitle: String) -> Dictionary:
	var overlay:=Control.new()
	overlay.name="MenuShell"
	overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hud._root.add_child(overlay)
	overlay.mouse_filter=Control.MOUSE_FILTER_STOP
	var theme: Theme=hud._theme.duplicate()
	for type in ["Button","OptionButton","CheckButton"]:
		theme.set_stylebox("normal",type,style(PANEL))
		theme.set_stylebox("hover",type,style(Color("244956"),GOLD))
		theme.set_stylebox("pressed",type,style(Color("376271"),GOLD))
		theme.set_stylebox("focus",type,style(Color("24495666"),GOLD))
		theme.set_stylebox("disabled",type,style(Color("102735"),Color("29414b")))
		theme.set_color("font_color",type,PAPER)
		theme.set_font_size("font_size",type,17)
		if preload("res://mobile/platform.gd").enabled():theme.set_font_size("font_size",type,24)
	theme.set_font("font","Button",hud._theme.default_font)
	overlay.theme=theme
	var opaque:=ColorRect.new()
	opaque.name="OpaqueBackdrop";opaque.color=Color("071522")
	opaque.mouse_filter=Control.MOUSE_FILTER_IGNORE
	opaque.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	overlay.add_child(opaque)
	preload("res://mobile/platform.gd").bleed_background(opaque)
	var background:=Atmosphere.new()
	background.name="TacticalBackdrop"
	background.mouse_filter=Control.MOUSE_FILTER_IGNORE
	background.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	overlay.add_child(background)
	preload("res://mobile/platform.gd").bleed_background(background)
	var margin:=MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for side in ["left","right"]:margin.add_theme_constant_override("margin_"+side,48)
	margin.add_theme_constant_override("margin_top",28);margin.add_theme_constant_override("margin_bottom",24)
	overlay.add_child(margin)
	var body: VBoxContainer=hud._vbox(margin,12)
	var header: HBoxContainer=hud._hbox(body,20)
	hud._label(header,"万象试炼" if OS.get_cmdline_user_args().has("--hero-adventure") else "万象军团",28,GOLD)
	hud._label(header,"W A N X I A N G   /   COMMAND",12,Color("8fafb3")).size_flags_horizontal=Control.SIZE_EXPAND_FILL
	var notice: Label=hud._label(header,"Android 测试版    /    v0.20" if preload("res://mobile/platform.gd").enabled() else "指挥终端    /    v0.29" if OS.has_feature("macos") else "万象军团    /    v0.25",14,PAPER)
	hud._line(body,Color("4b6e75"))
	var heading: HBoxContainer=hud._hbox(body,24)
	hud._label(heading,title,34,PAPER)
	var sub: Label=hud._paragraph(heading,subtitle,15,Color("9db9ba"))
	sub.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	sub.size_flags_vertical=Control.SIZE_SHRINK_CENTER
	var content_parent: Node=body
	if preload("res://mobile/platform.gd").enabled():
		var scroll:=ScrollContainer.new()
		scroll.size_flags_vertical=Control.SIZE_EXPAND_FILL
		scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
		body.add_child(scroll)
		content_parent=scroll
	var col: VBoxContainer=hud._vbox(content_parent,14)
	col.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	col.size_flags_vertical=Control.SIZE_EXPAND_FILL
	# Keep the opaque background present from the first frame of every page.
	return {"overlay":overlay,"column":col,"notice":notice}
static func decorate_button(button: Button, primary:=false) -> void:
	button.add_theme_stylebox_override("normal",style(GOLD if primary else PANEL,GOLD if primary else EDGE))
	button.add_theme_stylebox_override("hover",style(Color("f8dfa9") if primary else Color("244956"),GOLD))
	button.add_theme_stylebox_override("pressed",style(Color("c5a76d") if primary else Color("376271"),GOLD))
	button.add_theme_stylebox_override("focus",style(Color("bcd6d622"),GOLD))
	button.add_theme_color_override("font_color",INK if primary else PAPER)
	button.add_theme_color_override("font_hover_color",INK if primary else PAPER)
	button.add_theme_color_override("font_pressed_color",INK if primary else PAPER)
	button.custom_minimum_size.y=72 if preload("res://mobile/platform.gd").enabled() else 48

