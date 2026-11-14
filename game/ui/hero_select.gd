extends Node
const Shell=preload("res://ui/menu_shell.gd")
const Catalog=preload("res://combat/hero_catalog.gd")
const Preview=preload("res://ui/artifact_preview.gd")
var arena: Node3D
var mode:="adventure"
var overlay: Control
var committed:=false
func open(host: Node3D, play_mode: String) -> void:
	arena=host
	mode=play_mode
	arena.hud.hide_intro()
	var modal: Dictionary=Shell.build(arena.hud,"选择出战行者",("首章冒险" if mode=="adventure" else "自由训练")+"  /  全部角色开放 · 等级与奇物每局重置")
	overlay=modal.overlay
	var col: VBoxContainer=modal.column
	var row: HBoxContainer=arena.hud._hbox(col,14)
	row.size_flags_vertical=Control.SIZE_EXPAND_FILL
	for id: String in ["pan","xian","deng"]:
		var hero: Dictionary=Catalog.HEROES[id]
		var card: PanelContainer=arena.hud._panel(row,Shell.PANEL,Shell.EDGE,20)
		card.custom_minimum_size.x=305
		card.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		var content: VBoxContainer=arena.hud._vbox(card,8)
		arena.hud._label(content,hero["role"],13,Color(hero["color"]))
		arena.hud._label(content,hero["name"],26,arena.hud.PAPER)
		var preview=preload("res://ui/hero_art.gd").portrait(id)
		preview.custom_minimum_size=Vector2(270,280)
		if arena.mobile_enabled:preview.custom_minimum_size.y=200
		content.add_child(preview)
		arena.hud._paragraph(content,hero["summary"],15,arena.hud.PAPER)
		var signature: String=hero["signature"]
		if arena.mobile_enabled:
			for key in ["Q ","E ","1 ","2 "]:signature=signature.replace(key,"")
		arena.hud._paragraph(content,signature,14,Color(hero["color"]))
		arena.hud._spacer(content,0,true)
		var button: Button=arena.hud._button(content,"选择"+str(hero["name"]).split(" · ")[0]+"  →",choose.bind(id),true)
		Shell.decorate_button(button,true)
		button.name="Choose_"+id
	Shell.decorate_button(arena.hud._button(col,"← 返回大厅",back,false))
func choose(id: String) -> void:
	if committed or not Catalog.HEROES.has(id) or arena.running:return
	committed=true
	if not arena.select_hero(id):
		committed=false
		return
	overlay.hide()
	overlay.queue_free()
	if mode=="adventure":arena.start_adventure()
	else:arena.start_game()
	queue_free()
func back() -> void:
	if committed:return
	committed=true
	overlay.hide()
	overlay.queue_free()
	if arena.hub!=null:arena.hub.lobby()
	else:arena.hud._intro.show()
	queue_free()
