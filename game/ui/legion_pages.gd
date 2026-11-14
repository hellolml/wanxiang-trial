extends RefCounted
## Static command-deck pages. Illustration redraws only when its bounds change.
const Shell=preload("res://ui/menu_shell.gd")
const Legacy=preload("res://rts/catalog.gd")
const TEAL=Color("83d9ce")
const MUTED=Color("8ca9b5")

class MissionArt:
	extends Control
	var kind:="battle"
	func _ready() -> void:
		mouse_filter=Control.MOUSE_FILTER_IGNORE
	func _notification(what: int) -> void:
		if what==NOTIFICATION_RESIZED:queue_redraw()
	func _draw() -> void:
		var offset:=(size-Vector2(132,132))*.5
		draw_set_transform(offset)
		var edge:=Color("315362")
		var light:=Color("83d9ce")
		var gold:=Color("d9bc84")
		for i in range(5):
			draw_line(Vector2(14,18+i*24),Vector2(118,18+i*24),Color("173544"),1)
			draw_line(Vector2(18+i*24,14),Vector2(18+i*24,118),Color("173544"),1)
		draw_arc(Vector2(66,66),52,0,TAU,64,edge,1.0,true)
		draw_arc(Vector2(66,66),57,-.65,.5,16,gold,2.0,true)
		if kind=="battle":
			draw_style_box(Shell.style(Color("284753"),edge,0),Rect2(25,57,73,34))
			for y in [52,90]:draw_line(Vector2(26,y),Vector2(99,y),edge,9.0,true)
			draw_colored_polygon(PackedVector2Array([Vector2(48,49),Vector2(83,49),Vector2(90,64),Vector2(78,77),Vector2(46,77)]),light)
			draw_line(Vector2(73,57),Vector2(115,35),gold,7,true)
			for x in range(34,99,14):draw_line(Vector2(x,48),Vector2(x,56),gold,2)
		elif kind=="base":
			for x in [30,83]:
				draw_rect(Rect2(x,61,22,33),Color("355562"))
				draw_rect(Rect2(x+6,68,10,11),light)
			draw_rect(Rect2(52,45,30,51),Color("71958f"))
			draw_colored_polygon(PackedVector2Array([Vector2(45,46),Vector2(67,29),Vector2(90,46)]),gold)
			draw_line(Vector2(67,29),Vector2(67,14),light,2)
			draw_circle(Vector2(67,14),3,light)
			draw_line(Vector2(20,97),Vector2(114,97),gold,2)
		elif kind=="online":
			for p in [Vector2(66,30),Vector2(29,88),Vector2(104,88)]:
				draw_line(Vector2(66,66),p,edge,2,true)
				draw_circle(p,14,Color("284b58"))
				draw_arc(p,14,0,TAU,32,light,1,true)
				draw_circle(p,4,gold)
			draw_colored_polygon(PackedVector2Array([Vector2(66,50),Vector2(80,66),Vector2(66,82),Vector2(52,66)]),light)
		elif kind=="archive":
			for i in range(3):
				var x:=27+i*29
				draw_rect(Rect2(x,37,21,60),Color("284b58"))
				draw_rect(Rect2(x+4,43,13,28),light if i==1 else Color("648787"))
				draw_line(Vector2(x+5,81),Vector2(x+16,81),gold,2)
		elif kind=="adventure":
			draw_polyline(PackedVector2Array([Vector2(30,98),Vector2(49,75),Vector2(76,75),Vector2(59,50),Vector2(93,29)]),light,3,true)
			for p in [Vector2(30,98),Vector2(76,75),Vector2(93,29)]:draw_circle(p,5,gold)
		else:
			draw_colored_polygon(PackedVector2Array([Vector2(66,27),Vector2(96,45),Vector2(90,79),Vector2(66,103),Vector2(42,79),Vector2(36,45)]),Color("365968"))
			draw_polyline(PackedVector2Array([Vector2(66,27),Vector2(96,45),Vector2(90,79),Vector2(66,103),Vector2(42,79),Vector2(36,45),Vector2(66,27)]),gold,2,true)
			draw_line(Vector2(66,44),Vector2(66,82),light,3)
			draw_line(Vector2(52,57),Vector2(80,57),light,3)

static func grid(host, col: Node) -> GridContainer:
	var result:=GridContainer.new()
	result.columns=1 if host.arena.mobile_enabled else 2
	result.add_theme_constant_override("h_separation",18)
	result.add_theme_constant_override("v_separation",18)
	result.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	result.size_flags_vertical=Control.SIZE_EXPAND_FILL
	col.add_child(result)
	return result

static func card(host, parent: Node, index: String, title: String, detail: String, action_label: String, callback: Callable, node_name: String, art_kind: String, primary:=false) -> void:
	var panel:=PanelContainer.new()
	panel.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	panel.size_flags_vertical=Control.SIZE_EXPAND_FILL
	panel.add_theme_stylebox_override("panel",Shell.style(Color("112b39"),Color("547b7d") if primary else Color("2b4857"),20))
	parent.add_child(panel)
	var row: HBoxContainer=host.arena.hud._hbox(panel,18)
	var art:=MissionArt.new();art.kind=art_kind;art.custom_minimum_size=Vector2(132,142)
	art.size_flags_vertical=Control.SIZE_SHRINK_CENTER
	row.add_child(art)
	var box: VBoxContainer=host.arena.hud._vbox(row,10)
	box.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	host.arena.hud._label(box,index,12,TEAL if primary else MUTED)
	host.arena.hud._label(box,title,26,Shell.PAPER)
	var description: Label=host.arena.hud._paragraph(box,detail,15,MUTED)
	description.size_flags_vertical=Control.SIZE_EXPAND_FILL
	var entry: Button=host.button(box,action_label,callback,primary)
	entry.name=node_name

static func strategy(host, modern: bool) -> void:
	var col: VBoxContainer=host.layout("作战部署","选择任务，建立基地，调集你的军团。")
	host.page="strategy"
	var ribbon: HBoxContainer=host.arena.hud._hbox(col,16)
	host.arena.hud._label(ribbon,"澄江油田" if modern else "澄江争夺战",19,Shell.GOLD)
	host.arena.hud._label(ribbon,"50 种兵种   /   21 类建筑   /   三级升级" if modern else "经典军团   /   6 种部队   /   7 类建筑",14,MUTED).size_flags_horizontal=Control.SIZE_EXPAND_FILL
	host.arena.hud._label(ribbon,"单人 & 联机",13,TEAL)
	var entries:=grid(host,col)
	card(host,entries,"01  /  SOLO OPERATION","标准对抗","占领资源点，扩建生产线，以陆海空协同击破敌军基地。" if modern else "采集晶矿、扩建基地，经由三座桥梁争夺中央矿区。","部署军团   →",func():host.start_strategy(false),"StartRTS","battle",true)
	card(host,entries,"02  /  BUILD & EXPERIMENT","建设练习","无电脑进攻，自由研究建设、兵种与装备组合。" if modern else "敌军更晚进攻，练习基地建设、框选与编队。","进入练习   →",func():host.start_strategy(true),"PracticeRTS","base")
	card(host,entries,"03  /  MULTIPLAYER","联机作战","创建或加入自由对抗房间，争夺资源与基地。最多 32 个玩家席位。","进入联机大厅   →",host.rooms,"OnlineRTS","online")
	card(host,entries,"04  /  UNIT INTELLIGENCE","兵种检阅","检阅 50 种兵种与三级装备，选择下一场战役的编制。" if modern else "检阅经典版 6 种部队的装备、动作与战术职责。","打开兵种档案   →",host.legion_gallery,"LegionGallery","archive")
	var hint:="中键平移  /  滚轮缩放  /  左键框选  /  右键下令  /  空格暂停单机" if modern else "方向键或中键移动镜头  /  左键框选  /  右键下令  /  Ctrl + 1–5 编队"
	host.arena.hud._paragraph(col,hint,13,MUTED)
	host.footer(col)

static func hero_archive(host) -> void:
	var col: VBoxContainer=host.layout("英雄冒险 · 经典档案","经典闯关与奇物构筑保留于此；军团作战请返回指挥中心。")
	host.page="modes" # Keep the saved menu route and existing automation compatible.
	var entries:=grid(host,col)
	card(host,entries,"01  /  HERO ADVENTURE","失控澄庭","探索侧庭、收集奇物，选择成长路线并挑战镇守机。","开始冒险   →",func():host.saves(true),"HeroAdventure","adventure",true)
	card(host,entries,"02  /  TRAINING","自由训练","熟悉角色技能，试验奇物联动；可暂停敌人练习。","进入训练   →",func():host.close();host.arena.request_hero_selection("training"),"HeroTraining","base")
	card(host,entries,"03  /  HERO RECORDS","角色档案","查看行者模型、技能与专属觉醒。","查看角色   →",host.heroes,"HeroRecords","hero")
	card(host,entries,"04  /  ARTIFACT RECORDS","奇物与构筑","整理奇物、秘术和元素反应，寻找新的组合。","探索奇物   →",host.items,"ArtifactRecords","archive")
	var links: HBoxContainer=host.arena.hud._hbox(col,12)
	for entry in [["冒险存档",host.saves,"HeroSaves"],["万象构筑",host.wanxiang_page,"HeroBuilds"],["英雄模式设置",host.settings,"HeroSettings"]]:
		var link: Button=host.button(links,entry[0],entry[1]);link.name=entry[2];link.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	host.footer(col)

static func legacy_arsenal(host) -> void:
	var col: VBoxContainer=host.layout("基地与科技 · 经典军团","当前平台运行经典军团内容：7 类建筑、6 枚全军符印。")
	host.page="legion_arsenal"
	var box: VBoxContainer=host.scroll(col)
	for section in [["基地设施",Legacy.BUILDINGS],["全军科技",Legacy.MODULES]]:
		host.arena.hud._label(box,section[0],23,Shell.GOLD)
		var entries:=grid(host,box)
		for id in section[1]:
			var data: Dictionary=section[1][id]
			var panel:=PanelContainer.new();panel.size_flags_horizontal=Control.SIZE_EXPAND_FILL
			panel.add_theme_stylebox_override("panel",Shell.style(Color("112b39"),Shell.EDGE,18));entries.add_child(panel)
			var body: VBoxContainer=host.arena.hud._vbox(panel,8)
			host.arena.hud._label(body,data.name,20,Shell.PAPER)
			host.arena.hud._paragraph(body,data.desc,15,MUTED)
	host.footer(col)
