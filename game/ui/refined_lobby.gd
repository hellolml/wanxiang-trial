extends RefCounted
## Painted environment below real, keyboard-accessible Godot controls.
const BACKGROUND=preload("res://assets/ui/polish-v013/lobby-background.png")
const GOLD=Color("e5c58b")
const SERIF_PATH="res://assets/fonts/WanxiangTitles.ttf"

class Emblem extends Control:
	var kind:="gate"
	var tint:=Color("d6be89")
	func _init() -> void:mouse_filter=Control.MOUSE_FILTER_IGNORE
	func _draw() -> void:
		draw_set_transform(Vector2.ZERO,0,size/Vector2(48,48))
		if kind=="brand":
			for scale in [1.0,.75]:
				var poly:=PackedVector2Array()
				for point in [Vector2(0,-22),Vector2(19,-3),Vector2(19,5),Vector2(0,23),Vector2(-19,5),Vector2(-19,-3),Vector2(0,-22)]:poly.append(Vector2(24,24)+point*scale)
				draw_polyline(poly,tint,2,true)
			draw_polyline(PackedVector2Array([Vector2(24,0),Vector2(24,13),Vector2(19,20),Vector2(24,27),Vector2(29,20),Vector2(24,13)]),tint,3,true)
			for side in [-1.0,1.0]:draw_polyline(PackedVector2Array([Vector2(24+side*10,12),Vector2(24+side*10,22),Vector2(24+side*4,29),Vector2(24+side*4,39)]),tint,3,true)
			draw_line(Vector2(24,30),Vector2(24,48),tint,3,true)
		elif kind=="gate":
			for x in [10.0,35.0]:draw_rect(Rect2(x,19,4,22),tint)
			draw_polyline(PackedVector2Array([Vector2(4,17),Vector2(15,12),Vector2(24,5),Vector2(33,12),Vector2(44,17)]),tint,4,true)
			draw_line(Vector2(8,20),Vector2(40,20),tint,3,true)
			draw_arc(Vector2(24,31),6,PI,TAU,16,tint,3,true)
			draw_line(Vector2(18,31),Vector2(18,40),tint,3,true);draw_line(Vector2(30,31),Vector2(30,40),tint,3,true)
			draw_line(Vector2(4,42),Vector2(44,42),tint,3,true)
		elif kind=="hero":
			draw_colored_polygon(PackedVector2Array([Vector2(8,12),Vector2(24,4),Vector2(40,12),Vector2(36,31),Vector2(24,43),Vector2(12,31)]),tint)
			draw_colored_polygon(PackedVector2Array([Vector2(16,19),Vector2(32,19),Vector2(27,28),Vector2(24,22),Vector2(21,28)]),Color("122033"))
		elif kind=="items":
			for i in range(3):
				var a:=i*TAU/3;var poly:=PackedVector2Array()
				for p in [Vector2(-5,-9),Vector2(2,-23),Vector2(15,-15),Vector2(5,-14)]:poly.append(Vector2(24,24)+p.rotated(a))
				draw_colored_polygon(poly,tint)
			draw_circle(Vector2(24,24),4,tint,true,-1,true)
		elif kind=="record":
			draw_rect(Rect2(12,8,25,32),tint,false,3)
			for y in [17,25,33]:draw_line(Vector2(18,y),Vector2(31,y),tint,2,true)
			draw_line(Vector2(7,6),Vector2(40,6),tint,4,true)
		else:
			for i in range(8):
				var a:=i*TAU/8;draw_line(Vector2(24,24)+Vector2(0,14).rotated(a),Vector2(24,24)+Vector2(0,21).rotated(a),tint,7,true)
			draw_arc(Vector2(24,24),12,0,TAU,32,tint,7,true)

class AdventureButton extends Button:
	var primary:=false
	func _ready() -> void:
		for state in ["normal","hover","pressed","focus","disabled"]:add_theme_stylebox_override(state,StyleBoxEmpty.new())
		mouse_entered.connect(queue_redraw);mouse_exited.connect(queue_redraw);focus_entered.connect(queue_redraw);focus_exited.connect(queue_redraw)
	func _draw() -> void:
		var w:=size.x;var h:=size.y;var edge:=12.0
		var points:=PackedVector2Array([Vector2(edge,0),Vector2(w,0),Vector2(w,h-edge),Vector2(w-edge,h),Vector2(0,h),Vector2(0,edge)])
		var c:=Color("cf9342") if primary else Color("152438dd")
		if is_hovered() or has_focus():c=c.lightened(.13)
		draw_colored_polygon(points,c)
		if primary:
			for i in range(1,48):
				var y:=i/48.0*(h-4)+2
				draw_line(Vector2(13,y),Vector2(w-13,y),Color(1,.81,.39,.23*sin(i/48.0*PI)),1.8)
		points.append(points[0]);draw_polyline(points,Color("ffe2a0") if primary else Color("50647b"),1.5,true)
		var inner:=PackedVector2Array([Vector2(15,5),Vector2(w-5,5),Vector2(w-5,h-15),Vector2(w-15,h-5),Vector2(5,h-5),Vector2(5,15),Vector2(15,5)])
		draw_polyline(inner,Color(1,.83,.52,.6 if primary else .16),1,true)

static func label(parent:Node,text:String,font_size:int,color:Color=GOLD,serif:=false) -> Label:
	var node:=Label.new();node.text=text;node.add_theme_font_size_override("font_size",font_size);node.add_theme_color_override("font_color",color)
	if serif and serif_ready():node.add_theme_font_override("font",serif_font())
	parent.add_child(node);return node
static func emblem(parent:Node,kind:String,extent:float,color:=GOLD) -> Control:
	var e:=Emblem.new();e.kind=kind;e.tint=color;e.custom_minimum_size=Vector2.ONE*extent;parent.add_child(e);return e
static func action(parent:Node,text:String,callback:Callable,primary:=false) -> Button:
	var b:=AdventureButton.new();b.primary=primary;b.text=text;b.custom_minimum_size.y=74 if primary else 50
	b.add_theme_font_size_override("font_size",32 if primary else 21)
	b.add_theme_color_override("font_color",Color("301c0b") if primary else Color("e8edf1"))
	b.add_theme_color_override("font_hover_color",Color("301c0b") if primary else Color.WHITE)
	b.add_theme_color_override("font_focus_color",Color("301c0b") if primary else Color.WHITE)
	
	b.pressed.connect(callback);parent.add_child(b)
	for key in ["font_color","font_hover_color","font_pressed_color","font_focus_color"]:b.add_theme_color_override(key,Color.TRANSPARENT)
	var caption:=label(b,text,32 if primary else 21,Color("301c0b") if primary else Color("e8edf1"),true)
	caption.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);caption.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;caption.vertical_alignment=VERTICAL_ALIGNMENT_CENTER;caption.mouse_filter=Control.MOUSE_FILTER_IGNORE
	return b
static func card(parent:Node,title:String,subtitle:String,callback:Callable,tint:Color) -> void:
	var b:=Button.new();b.custom_minimum_size=Vector2(0,130);b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.pressed.connect(callback);b.tooltip_text=subtitle
	parent.add_child(b)
	var art:=TextureRect.new();art.texture=BACKGROUND;art.expand_mode=TextureRect.EXPAND_IGNORE_SIZE;art.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_COVERED;art.modulate=tint
	art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);art.mouse_filter=Control.MOUSE_FILTER_IGNORE;b.add_child(art)
	var shade:=ColorRect.new();shade.color=Color("101d32d9");shade.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE);shade.offset_top=-42;shade.mouse_filter=Control.MOUSE_FILTER_IGNORE;b.add_child(shade)
	var l:=label(b,title,23,Color("f3eadd"),true);l.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE);l.offset_left=12;l.offset_top=-40;l.offset_bottom=-7;l.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var rim:=Panel.new();rim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);rim.mouse_filter=Control.MOUSE_FILTER_IGNORE;b.add_child(rim)
	var style:=StyleBoxFlat.new();style.bg_color=Color.TRANSPARENT;style.border_color=Color("698995");style.set_border_width_all(1);rim.add_theme_stylebox_override("panel",style)
static func build(hub) -> Control:
	return preload("res://ui/legion_lobby.gd").build(hub)

static func serif_ready() -> bool:
	return ResourceLoader.exists(SERIF_PATH)
static func serif_font() -> Font:
	var font: Font=load(SERIF_PATH)
	font.set_fallbacks([preload("res://assets/fonts/NotoSansCJKsc-Regular.otf")])
	return font
