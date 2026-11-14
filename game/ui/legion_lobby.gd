extends RefCounted
## A static command center. All labels, navigation and actions are real controls.
const INK=Color("091923")
const PAPER=Color("f0eee4")
const MUTED=Color("9eb7bd")
const GOLD=Color("e8be75")
const TEAL=Color("85cec3")
const ART="res://assets/ui/legion-v027/command-base.png"

class Backdrop extends Control:
	func _init() -> void:mouse_filter=Control.MOUSE_FILTER_IGNORE
	func _notification(what: int) -> void:
		if what==NOTIFICATION_RESIZED:queue_redraw()
	func _draw() -> void:
		# Interpolated vertices avoid translucent stripe overlaps at fractional scales.
		var stops:=[0.0,.28,.54,1.0]
		var opacity:=[.99,.88,.24,.02]
		for i in range(3):
			var a:=Vector2(stops[i]*size.x,0);var b:=Vector2(stops[i+1]*size.x,0)
			var c0:=Color(.025,.065,.09,opacity[i]);var c1:=Color(.025,.065,.09,opacity[i+1])
			draw_polygon(PackedVector2Array([a,b,b+Vector2(0,size.y),a+Vector2(0,size.y)]),PackedColorArray([c0,c1,c1,c0]))
		var clear:=Color(.025,.065,.09,0);var bottom:=Color(.025,.065,.09,.94)
		draw_polygon(PackedVector2Array([Vector2(0,size.y*.58),Vector2(size.x,size.y*.58),size,Vector2(0,size.y)]),PackedColorArray([clear,clear,bottom,bottom]))
		draw_line(Vector2(0,0),Vector2(size.x,0),Color("40515b"),1)

class Symbol extends Control:
	var kind:="command"
	var tint:=TEAL
	func _init() -> void:mouse_filter=Control.MOUSE_FILTER_IGNORE
	func _draw() -> void:
		draw_set_transform(Vector2.ZERO,0,size/Vector2(40,40))
		if kind=="command":
			draw_polyline(PackedVector2Array([Vector2(20,2),Vector2(35,10),Vector2(32,26),Vector2(20,38),Vector2(8,26),Vector2(5,10),Vector2(20,2)]),tint,2,true)
			draw_polyline(PackedVector2Array([Vector2(12,24),Vector2(20,13),Vector2(28,24)]),tint,3,true)
			draw_line(Vector2(20,13),Vector2(20,31),tint,2,true)
		elif kind=="units":
			draw_rect(Rect2(5,18,29,13),tint,false,2)
			draw_rect(Rect2(13,11,15,11),tint,false,2)
			draw_line(Vector2(24,12),Vector2(37,5),tint,3,true)
			for x in [10,20,30]:draw_circle(Vector2(x,31),3,tint)
		elif kind=="base":
			for box in [Rect2(3,21,10,13),Rect2(15,10,12,24),Rect2(29,21,8,13)]:draw_rect(box,tint,false,2)
			draw_line(Vector2(21,2),Vector2(21,10),tint,2)
			draw_line(Vector2(1,37),Vector2(39,37),tint,2)
		elif kind=="rooms":
			for p in [Vector2(20,7),Vector2(7,30),Vector2(33,30)]:
				draw_line(Vector2(20,21),p,tint,1.5,true)
				draw_circle(p,5,tint,false,2,true)
			draw_circle(Vector2(20,21),4,tint)
		elif kind=="saves":
			draw_rect(Rect2(7,4,26,32),tint,false,2)
			for y in [12,20,28]:draw_line(Vector2(13,y),Vector2(27,y),tint,2)
		elif kind=="hero":
			draw_line(Vector2(9,32),Vector2(30,8),tint,3,true)
			draw_polyline(PackedVector2Array([Vector2(22,8),Vector2(33,4),Vector2(32,15)]),tint,2,true)
			draw_line(Vector2(7,23),Vector2(18,33),tint,3,true)
		else:
			for i in range(6):
				var p:=Vector2.UP.rotated(i*TAU/6)
				draw_line(Vector2(20,20)+p*12,Vector2(20,20)+p*18,tint,4,true)
			draw_arc(Vector2(20,20),10,0,TAU,32,tint,3,true)
			draw_circle(Vector2(20,20),3,tint)

static func txt(parent: Node, value: String, size: int, color:=PAPER) -> Label:
	var l:=Label.new();l.text=value;l.add_theme_font_size_override("font_size",size);l.add_theme_color_override("font_color",color)
	l.mouse_filter=Control.MOUSE_FILTER_IGNORE;parent.add_child(l);return l
static func box(parent: Node, vertical:=true, gap:=10) -> BoxContainer:
	var b: BoxContainer=VBoxContainer.new() if vertical else HBoxContainer.new()
	b.add_theme_constant_override("separation",gap);parent.add_child(b);return b
static func spacer(parent: Node, expand:=true, height:=0) -> Control:
	var c:=Control.new();c.custom_minimum_size.y=height;c.mouse_filter=Control.MOUSE_FILTER_IGNORE
	if expand:c.size_flags_vertical=Control.SIZE_EXPAND_FILL
	parent.add_child(c);return c
static func style(color: Color, edge: Color, padding:=16) -> StyleBoxFlat:
	var s:=StyleBoxFlat.new();s.bg_color=color;s.border_color=edge;s.set_border_width_all(1)
	s.content_margin_left=padding;s.content_margin_right=padding;s.content_margin_top=12;s.content_margin_bottom=12
	return s
static func icon(parent: Node, kind: String, extent:=26, color:=TEAL) -> Control:
	var c:=Symbol.new();c.kind=kind;c.tint=color;c.custom_minimum_size=Vector2(extent,extent);c.size_flags_vertical=Control.SIZE_SHRINK_CENTER;parent.add_child(c);return c
static func margin(parent: Node, amount:=20) -> MarginContainer:
	var m:=MarginContainer.new();parent.add_child(m)
	for side in ["left","top","right","bottom"]:m.add_theme_constant_override("margin_"+side,amount)
	return m
static func button(parent: Node, title: String, callback: Callable, primary:=false) -> Button:
	var b:=Button.new();b.text=title;b.custom_minimum_size.y=58;b.add_theme_font_size_override("font_size",19)
	b.add_theme_stylebox_override("normal",style(GOLD if primary else Color("122c36e6"),GOLD if primary else Color("45606b")))
	b.add_theme_stylebox_override("hover",style(Color("f3d193") if primary else Color("284b54"),PAPER))
	b.add_theme_stylebox_override("pressed",style(Color("bd9759") if primary else Color("37606a"),TEAL))
	var focus:=style(Color.TRANSPARENT,PAPER);focus.set_border_width_all(2);b.add_theme_stylebox_override("focus",focus)
	for key in ["font_color","font_hover_color","font_pressed_color","font_focus_color"]:b.add_theme_color_override(key,INK if primary else PAPER)
	b.pressed.connect(callback);parent.add_child(b);return b
static func nav(parent: Node,title: String,kind: String,callback: Callable,node_name: String,active:=false) -> Button:
	var b:=button(parent,"",callback);b.name=node_name;b.custom_minimum_size.y=60;b.tooltip_text=title
	b.add_theme_stylebox_override("normal",style(Color("203e48") if active else Color.TRANSPARENT,Color("648c8d") if active else Color.TRANSPARENT))
	var m:=margin(b,16);m.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);m.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var row:=box(m,false,16);row.mouse_filter=Control.MOUSE_FILTER_IGNORE
	icon(row,kind,25,GOLD if active else MUTED);txt(row,title,18,GOLD if active else MUTED)
	return b
static func operation(parent: Node, index: String, title: String, detail: String, kind: String,callback: Callable,node_name: String) -> void:
	var b:=button(parent,"",callback);b.name=node_name;b.custom_minimum_size.y=146;b.size_flags_horizontal=Control.SIZE_EXPAND_FILL;b.tooltip_text=title+" · "+detail
	var m:=margin(b,20);m.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);m.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var col:=box(m,true,9);col.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var row:=box(col,false,12);row.mouse_filter=Control.MOUSE_FILTER_IGNORE
	txt(row,index,11,TEAL).size_flags_horizontal=Control.SIZE_EXPAND_FILL;icon(row,kind,24,GOLD)
	txt(col,title,23);var d:=txt(col,detail,13,MUTED);d.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART

static func build(hub) -> Control:
	var hud=hub.arena.hud
	var modern: bool=hub.get_node("/root/ThreeRuntime").supported()
	var root:=Control.new();root.name="RefinedLobby";root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.theme=hud._theme.duplicate();root.theme.set_font("font","Button",hud._theme.default_font);root.mouse_filter=Control.MOUSE_FILTER_STOP;hud._root.add_child(root)
	var opaque:=ColorRect.new();opaque.name="OpaqueBackdrop";opaque.color=INK;opaque.mouse_filter=Control.MOUSE_FILTER_IGNORE;root.add_child(opaque);opaque.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	preload("res://mobile/platform.gd").bleed_background(opaque)
	if ResourceLoader.exists(ART):
		var art:=TextureRect.new();art.name="CommandBaseArt";art.texture=load(ART);art.expand_mode=TextureRect.EXPAND_IGNORE_SIZE;art.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_COVERED;art.mouse_filter=Control.MOUSE_FILTER_IGNORE
		root.add_child(art);art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);art.offset_left=180
	var shade:=Backdrop.new();root.add_child(shade);shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var rail:=PanelContainer.new();root.add_child(rail);rail.set_anchors_and_offsets_preset(Control.PRESET_LEFT_WIDE);rail.offset_right=238
	rail.add_theme_stylebox_override("panel",style(Color("0a1d27f5"),Color("31434c"),18))
	var rail_col:=box(rail,true,9)
	spacer(rail_col,false,18)
	var logo:=box(rail_col,false,12);icon(logo,"command",42,GOLD)
	var brand:=box(logo,true,0);txt(brand,"万象军团",23);txt(brand,"WANXIANG LEGION",9,TEAL)
	txt(rail_col,"万象试炼  /  指挥中心",12,MUTED)
	spacer(rail_col,false,36)
	for item in [["作战大厅","command",hub.lobby,"NavLobby"],["兵种检阅","units",hub.legion_gallery,"NavGallery"],["基地科技","base",hub.legion_arsenal,"NavArsenal"],["联机大厅","rooms",hub.rooms,"NavRooms"],["战局存档","saves",hub.legion_saves,"NavSaves"],["军团设置","settings",hub.legion_settings,"NavSettings"]]:
		nav(rail_col,item[0],item[1],item[2],item[3],item[3]=="NavLobby")
	spacer(rail_col)
	txt(rail_col,"其他玩法",11,MUTED)
	nav(rail_col,"英雄冒险","hero",hub.hero_archive,"HeroArchive")
	txt(rail_col,"v0.29  /  本地指挥终端" if modern else "经典军团  /  本地终端",11,MUTED)
	spacer(rail_col,false,7)
	var frame:=MarginContainer.new();root.add_child(frame);frame.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);frame.offset_left=238
	for side in ["left","right"]:frame.add_theme_constant_override("margin_"+side,48)
	frame.add_theme_constant_override("margin_top",32);frame.add_theme_constant_override("margin_bottom",24)
	frame.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var body:=box(frame,true,16);body.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var header:=box(body,false,14);txt(header,"作战大厅",20).size_flags_horizontal=Control.SIZE_EXPAND_FILL
	icon(header,"command",19,TEAL);txt(header,"本地指挥官",13,PAPER)
	var separator:=ColorRect.new();separator.custom_minimum_size.y=1;separator.color=Color("52656b66");separator.mouse_filter=Control.MOUSE_FILTER_IGNORE;body.add_child(separator)
	var hero:=HBoxContainer.new();hero.size_flags_vertical=Control.SIZE_EXPAND_FILL;body.add_child(hero)
	var copy:=box(hero,true,13);copy.custom_minimum_size.x=530
	spacer(copy)
	txt(copy,"主模式   /   REAL-TIME STRATEGY",13,TEAL)
	var heading:=txt(copy,"统御万象",65);heading.add_theme_constant_override("outline_size",3);heading.add_theme_color_override("font_outline_color",Color("09192388"))
	txt(copy,"从一座基地，到一支无可阻挡的军团。",20,PAPER)
	txt(copy,"开采资源   ·   扩建基地   ·   陆海空协同",14,MUTED)
	spacer(copy,false,12)
	var badges:=box(copy,false,24)
	for value in ["50 种兵种" if modern else "6 种部队","21 类设施" if modern else "7 类建筑","T1 — T3 升级" if modern else "全军科技"]:txt(badges,value,14,TEAL)
	spacer(copy,false,8)
	var actions:=box(copy,false,12)
	var play:=button(actions,"开始作战     →",hub.strategy,true);play.name="PlayRTS";play.custom_minimum_size=Vector2(275,66)
	var practice:=button(actions,"建设练习",func():hub.start_strategy(true));practice.name="PlayPractice";practice.custom_minimum_size=Vector2(165,66)
	txt(copy,"自由建设与实时指挥，摧毁敌方指挥部取得胜利。",12,MUTED)
	spacer(copy)
	var caption:=box(body,false,12);txt(caption,"军团行动",13,TEAL).size_flags_horizontal=Control.SIZE_EXPAND_FILL;txt(caption,"建设  /  生产  /  升级  /  征服",11,MUTED)
	var cards:=box(body,false,16)
	operation(cards,"01 / MULTIPLAYER","联机作战","创建或加入房间 · 最多 32 人","rooms",hub.rooms,"PlayOnline")
	operation(cards,"02 / INTELLIGENCE","兵工档案","检阅部队装备 · 研究基地科技","base",hub.legion_arsenal,"PlayArsenal")
	operation(cards,"03 / CONTINUE","继续战局","管理单机存档 · 继续你的部署","saves",hub.legion_saves,"PlaySaves")
	var footer:=box(body,false,12);txt(footer,"万象军团  /  基地战争",11,MUTED).size_flags_horizontal=Control.SIZE_EXPAND_FILL;txt(footer,"大厅背景为主题插画，战场采用实时 3D",11,MUTED)
	return root
