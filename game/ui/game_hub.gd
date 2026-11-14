extends Node
const Shell=preload("res://ui/menu_shell.gd")
const LegionPages=preload("res://ui/legion_pages.gd")
const Store=preload("res://meta/profile_store.gd")
const Catalog=preload("res://combat/hero_catalog.gd")
const Growth=preload("res://combat/growth_rules.gd")
const Preview=preload("res://ui/artifact_preview.gd")
var arena
var wanxiang_view=preload("res://ui/wanxiang_panel.gd").new()
var store=Store.new()
var room
var overlay: Control
var feedback: Label
var gallery_hero:="pan"
var gallery_art:=false
var gallery_item:="artifact_orbit_blades"
var settings_tab:="画面"
var page:=""
var binding_action:=""
var active_slot:=""
var loading:=false
var room_detail: Label
var room_start: Button
var room_ready: Button
var room_roster: GridContainer
var room_cards: Array=[]
var room_controls: Array=[]
func setup(host) -> void:
	arena=host
	room=get_node("/root/RTSNetwork")
	room.changed.connect(_room_changed)
	store.apply(arena)
	lobby()
	if get_tree().root.has_meta("three_runtime_notice"):
		arena.hud.show_toast(str(get_tree().root.get_meta("three_runtime_notice")))
		get_tree().root.remove_meta("three_runtime_notice")
func close() -> void:
	binding_action=""
	if is_instance_valid(overlay):
		overlay.hide()
		overlay.queue_free()
	page=""
	arena.menu_open=false
func layout(title: String, subtitle: String) -> VBoxContainer:
	close()
	arena.menu_open=true
	arena._suspend_input()
	arena.hud.hide_intro()
	var modal: Dictionary=Shell.build(arena.hud,title,subtitle)
	overlay=modal.overlay
	feedback=modal.notice
	return modal.column
func button(parent: Node, text: String, action: Callable, primary:=false) -> Button:
	var result: Button=arena.hud._button(parent,text,action,primary)
	Shell.decorate_button(result,primary)
	if arena.mobile_enabled:result.custom_minimum_size.y=maxf(58,result.custom_minimum_size.y)
	return result
func footer(col: Node) -> void:
	if page=="modes" and not arena.running and OS.get_cmdline_user_args().has("--hero-adventure"):
		button(col,"← 返回军团指挥中心",func():get_tree().quit()).name="MenuBack"
		return
	arena.hud._spacer(col,4,false)
	var hero_page:=page in ["heroes","settings","saves","wanxiang"]
	var back: Callable=pause_menu if arena.running else hero_archive if hero_page else lobby
	button(col,"← 返回冒险菜单" if arena.running else "← 返回英雄档案" if hero_page else "← 返回指挥中心",back).name="MenuBack"
func scroll(col: Node) -> VBoxContainer:
	var sc:=ScrollContainer.new()
	sc.custom_minimum_size=Vector2(0,380)
	sc.size_flags_vertical=Control.SIZE_EXPAND_FILL
	col.add_child(sc)
	var box:=VBoxContainer.new()
	box.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	box.add_theme_constant_override("separation",12)
	sc.add_child(box)
	return box
func lobby() -> void:
	if OS.get_cmdline_user_args().has("--hero-adventure"):
		hero_archive();return
	close()
	arena.menu_open=true
	arena._suspend_input()
	arena.hud.hide_intro()
	page="lobby"
	overlay=preload("res://ui/refined_lobby.gd").build(self)
	feedback=Label.new()
	feedback.hide()
	overlay.add_child(feedback)
func strategy() -> void:
	LegionPages.strategy(self,get_node("/root/ThreeRuntime").supported())
func three_strategy() -> void:
	LegionPages.strategy(self,true)
func legion_arsenal() -> void:
	if get_node("/root/ThreeRuntime").supported():
		open_three("arsenal");return
	LegionPages.legacy_arsenal(self)
func legion_saves() -> void:
	if get_node("/root/ThreeRuntime").supported():
		open_three("saves");return
	var col:=layout("军团战役记录","当前平台运行经典军团，暂不支持战斗中途存档。")
	page="legion_saves"
	arena.hud._label(col,"从新战役开始",30,Shell.GOLD)
	arena.hud._paragraph(col,"当前版本可直接发起单人对抗、建设练习或联机作战。
英雄冒险的区域存档保留在「英雄冒险 · 经典档案」。",19)
	button(col,"部署一场新战役",strategy,true)
	button(col,"查看英雄冒险存档",func():saves(false))
	footer(col)
func legion_settings() -> void:
	if get_node("/root/ThreeRuntime").supported():
		open_three("settings");return
	settings("legion")
func open_three(entry: String) -> void:
	var result: Error=get_node("/root/ThreeRuntime").open_entry(entry)
	if result!=OK:notify_menu("新版战场入口未能打开，请重试。")
func start_strategy(practice: bool) -> void:
	if get_node("/root/ThreeRuntime").supported():
		open_three("practice" if practice else "rts");return
	room.leave()
	get_tree().root.set_meta("rts_practice",practice)
	get_tree().change_scene_to_file("res://rts/match.tscn")
func legion_gallery() -> void:
	if get_node("/root/ThreeRuntime").supported():
		open_three("gallery");return
	var col:=layout("万象军团 · 检阅部队","选择兵种，查看装备与战斗动作")
	page="legion_gallery"
	var gallery:=preload("res://rts/unit_gallery.gd").new();gallery.size_flags_vertical=Control.SIZE_EXPAND_FILL;col.add_child(gallery)
	button(col,"← 返回军团模式",strategy)
func modes() -> void:
	hero_archive()
func hero_archive() -> void:
	LegionPages.hero_archive(self)
func pause_menu() -> void:
	var col:=layout("暂停","冒险自动保存区域起点；返回大厅后可从该区域重新挑战。")
	page="pause"
	button(col,"继续游戏",close,true)
	button(col,"设置",settings)
	button(col,"角色",heroes)
	button(col,"奇物",items)
	button(col,"万象构筑" if arena.mobile_enabled else "万象构筑 · B",wanxiang_page)
	if arena.mobile_enabled and arena.adventure==null:button(col,"暂停 / 恢复敌人",func():arena._toggle_training();close())
	button(col,"操作说明",func(): close(); arena._toggle_help())
	button(col,"返回大厅",func(): confirm("返回大厅？","本区域未完成的战斗进度不会保存。",arena.restart_game))
func confirm(title: String, detail: String, accept: Callable) -> void:
	var col:=layout(title,detail)
	page="confirm"
	button(col,"确认",accept,true)
	footer(col)
func settings(scope: String="hero") -> void:
	var col:=layout("经典军团 · 客户端设置" if scope=="legion" else "英雄模式设置","画面与声音设置保存在本机；英雄按键与军团指令分别使用。")
	page="legacy_legion_settings" if scope=="legion" else "settings"
	var tabs: HBoxContainer=arena.hud._hbox(col,12)
	for tab in ["画面","声音","操作"]:button(tabs,tab,func(): settings_tab=tab; settings(scope),tab==settings_tab)
	var box:=scroll(col)
	var s: Dictionary=store.data.settings
	if settings_tab=="操作" and not arena.mobile_enabled and scope=="hero":
		var movement:=CheckButton.new()
		movement.text="按屏幕方向移动（关闭后使用场景坐标方向）"
		movement.button_pressed=bool(s.screen_relative_movement)
		box.add_child(movement)
		movement.toggled.connect(func(value):update_setting("screen_relative_movement",value))
		arena.hud._paragraph(box,"移动与闪避共用方向设置。技能即将就绪时，可提前 0.18 秒按键衔接；打开菜单会取消待施放动作。",15)
	for entry in [["主音量","volume",0,100],["镜头距离","zoom",12,28]]:
		if (entry[1]=="volume" and settings_tab!="声音") or (entry[1]=="zoom" and settings_tab!="画面"):continue
		var row: HBoxContainer=arena.hud._hbox(box,16)
		var label: Label=arena.hud._label(row,entry[0]+"  "+str(s[entry[1]]),18)
		label.custom_minimum_size.x=220
		var slider:=HSlider.new()
		slider.min_value=entry[2];slider.max_value=entry[3];slider.step=1
		slider.value=s[entry[1]];slider.custom_minimum_size=Vector2(580,32)
		row.add_child(slider)
		var key: String=entry[1]
		var caption: String=entry[0]
		slider.value_changed.connect(func(value): label.text=caption+"  "+str(int(value)); update_setting(key,value))
	for entry in [["静音","mute"],["全屏","fullscreen"],["垂直同步","vsync"]]:
		if arena.mobile_enabled and entry[1] in ["fullscreen","vsync"]:continue
		if (entry[1]=="mute" and settings_tab!="声音") or (entry[1]!="mute" and settings_tab!="画面"):continue
		var toggle:=CheckButton.new()
		toggle.text=entry[0];toggle.button_pressed=s[entry[1]]
		box.add_child(toggle)
		var key: String=entry[1]
		toggle.toggled.connect(func(value): update_setting(key,value))
	var choices: Array=[["帧率上限","fps",[60,120,144,240,0],["60","120","144","240","不限"]],["抗锯齿","msaa",[0,1,2,3],["关闭","2×","4×","8×"]],["场景清晰度","resolution_scale",[0.7,0.85,1.0],["性能 70%","均衡 85%","原生 100%"]]]
	if arena.mobile_enabled:choices=[["帧率上限","fps",[30,60],["30（省电）","60"]],["抗锯齿","msaa",[0,1,2],["关闭","2×","4×"]],["场景清晰度","resolution_scale",[0.5,0.7,1.0],["流畅 50%","均衡 70%","高清 100%"]]]
	for entry in choices:
		if settings_tab!="画面":continue
		var row: HBoxContainer=arena.hud._hbox(box,20)
		arena.hud._label(row,entry[0],18).custom_minimum_size.x=220
		var option:=OptionButton.new()
		if arena.mobile_enabled:option.custom_minimum_size=Vector2(280,58)
		var values: Array=entry[2]
		for title in entry[3]:option.add_item(title)
		option.select(maxi(0,values.find(s[entry[1]])))
		row.add_child(option)
		var key: String=entry[1]
		option.item_selected.connect(func(index): update_setting(key,values[index]))
	if settings_tab=="操作" and scope=="legion":arena.hud._paragraph(box,"左键框选，右键下达移动或攻击指令。方向键 / 中键平移镜头，滚轮缩放。\nA 进攻移动 · S 停驻 · Q 指挥官护阵 · Ctrl + 1–5 编队。\n经典军团使用固定指令按键。",19)
	if settings_tab=="操作" and scope=="hero":arena.hud._paragraph(box,"左侧摇杆移动，按住攻击连续出手。\n点击技能可辅助瞄准；按住拖动瞄准，松手施法，拉远取消。\n防御可按住并拖动转向；按住全景查看地图，靠近事件点击交互。" if arena.mobile_enabled else "键位：点击后按新键；Esc 取消。方向键始终可用，鼠标左右键和 Esc 保留。",22 if arena.mobile_enabled else 16,arena.hud.MUTED)
	for action in Store.DEFAULT_KEYS:
		if arena.mobile_enabled or scope=="legion":continue
		if settings_tab!="操作":continue
		var code: int=int(s.get("keys",Store.DEFAULT_KEYS).get(action,Store.DEFAULT_KEYS[action]))
		var label: String=Store.KEY_NAMES[action]+" · "+OS.get_keycode_string(code)
		button(box,label,func(): binding_action=action; notify_menu("请按新的按键，Esc 取消"))
	button(box,"恢复默认设置",func(): store.data.settings=Store.new("user://unused_defaults.json").data.settings; store.save(); store.apply(arena); settings(scope))
	footer(col)
func update_setting(key: String, value) -> void:
	store.data.settings[key]=value
	store.apply(arena)
	if not store.save():notify_menu("设置保存失败，请检查磁盘空间")
func heroes() -> void:
	var col:=layout("行者档案","角色 / 技能介绍与专属觉醒")
	page="heroes"
	var tabs: HBoxContainer=arena.hud._hbox(col,12)
	for id in Catalog.HEROES:button(tabs,Catalog.HEROES[id].name,func(): gallery_hero=id; heroes(),id==gallery_hero)
	arena.hud._spacer(tabs,0,true)
	button(tabs,"角色立绘",func():gallery_art=true;heroes(),gallery_art)
	button(tabs,"实时模型",func():gallery_art=false;heroes(),not gallery_art)
	var row: HBoxContainer=arena.hud._hbox(col,32)
	row.size_flags_vertical=Control.SIZE_EXPAND_FILL
	var portrait_panel:=PanelContainer.new()
	portrait_panel.add_theme_stylebox_override("panel",Shell.style(Color("d9cfbb"),Color("b6a47c"),0))
	row.add_child(portrait_panel)
	var display:VBoxContainer=arena.hud._vbox(portrait_panel,2)
	if gallery_art:
		var artwork=preload("res://ui/hero_art.gd").portrait(gallery_hero)
		artwork.custom_minimum_size=Vector2(390,400)
		display.add_child(artwork)
	else:
		var preview=Preview.new();preview.cinematic=true;preview.custom_minimum_size=Vector2(390,400)
		preview.size_flags_vertical=Control.SIZE_EXPAND_FILL
		display.add_child(preview);preview.configure("hero_"+gallery_hero);preview.set_active(true)
	var caption:Label=arena.hud._label(display,"角色立绘" if gallery_art else "游戏实时模型 · 自动旋转",13,Color("544e43"))
	caption.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	var detail: VBoxContainer=arena.hud._vbox(row,14)
	detail.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	var hero: Dictionary=Catalog.HEROES[gallery_hero]
	arena.hud._label(detail,hero.name,40,Shell.PAPER)
	arena.hud._label(detail,hero.role,16,Color(hero.color))
	arena.hud._paragraph(detail,hero.summary,18,Color("b1c7c8"))
	var grid:=GridContainer.new();grid.columns=2;grid.add_theme_constant_override("h_separation",14);grid.add_theme_constant_override("v_separation",12);detail.add_child(grid)
	for skill in Growth.SKILL_IDS.slice(0,6):
		var card:=PanelContainer.new();card.add_theme_stylebox_override("panel",Shell.style(Shell.PANEL));card.size_flags_horizontal=Control.SIZE_EXPAND_FILL;grid.add_child(card)
		var box: VBoxContainer=arena.hud._vbox(card,6)
		var title: String=Catalog.KITS.get(gallery_hero,{}).get(skill,Growth.BASE_NAMES[skill])
		arena.hud._label(box,title,18,Shell.GOLD)
		var desc: String=Growth.describe(skill,1) if gallery_hero=="pan" else Catalog.description(gallery_hero,skill,1)
		var label: Label=arena.hud._paragraph(box,desc,14,Shell.PAPER);label.custom_minimum_size.x=310
	for awakening in Catalog.awakenings(gallery_hero):arena.hud._paragraph(detail,"觉醒 · "+awakening[1]+"  /  "+awakening[2],14,Color("a5c7c4"))
	footer(col)
func items() -> void:
	wanxiang_view.show(self,"奇物")
func wanxiang_page() -> void:
	wanxiang_view.show(self,"构筑")

func saves(new_run: bool=false) -> void:
	var col:=layout("开启旅程" if new_run else "冒险记录","选择一个存档槽位 · 自动记录区域起点")
	page="saves"
	var cards: HBoxContainer=arena.hud._hbox(col,22);cards.size_flags_vertical=Control.SIZE_EXPAND_FILL
	for i in range(1,4):
		var id:=str(i)
		var value: Dictionary=store.data.slots.get(id,{})
		var valid: bool=store.valid_slot(value)
		var panel:=PanelContainer.new();panel.add_theme_stylebox_override("panel",Shell.style(Shell.PANEL,Shell.EDGE,24));cards.add_child(panel);panel.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		var card: VBoxContainer=arena.hud._vbox(panel,16)
		arena.hud._label(card,"JOURNEY   /   0"+id,14,Shell.GOLD)
		arena.hud._label(card,Catalog.HEROES[value.hero].name if valid else "尚未启程",26,Shell.PAPER)
		var preview=Preview.new();preview.cinematic=true;preview.custom_minimum_size=Vector2(240,210);preview.size_flags_vertical=Control.SIZE_EXPAND_FILL
		card.add_child(preview);preview.configure("hero_"+str(value.get("hero","pan")));preview.set_active(true)
		if not valid:preview.modulate=Color(0.6,0.7,0.75,0.25)
		arena.hud._paragraph(card,("第 %d / 8 区域    ·    Lv.%d" % [int(value.stage)+1,int(value.level)]) if valid else ("空存档 · 等待新的冒险" if value.is_empty() else "存档损坏或不兼容"),18,Shell.PAPER)
		arena.hud._paragraph(card,str(value.get("saved_at","每局从相同起点出发")),14,Color("8eacb2"))
		if valid and value.get("ended",false):arena.hud._label(card,"本次冒险已结束",14,Shell.GOLD)
		if new_run:
			button(card,"开始新冒险  →",func():
				if value.is_empty():new_slot(id)
				else:confirm("覆盖槽位 "+id+"？","旧冒险将被新冒险替换。",func(): new_slot(id)),true)
		else:
			var resume:=button(card,"继续旅程  →",func(): load_slot(id),true);resume.disabled=not valid or value.get("ended",false)
		if not value.is_empty():button(card,"删除记录",func(): confirm("删除槽位 "+id+"？","此操作无法撤销。",func(): store.data.slots.erase(id); store.save(); saves(new_run)))
	footer(col)
func new_slot(id: String) -> void:
	active_slot=id
	close()
	arena.request_hero_selection("adventure")
func checkpoint() -> void:
	if loading or active_slot.is_empty() or arena.adventure==null:return
	var a=arena.adventure
	store.data.slots[active_slot]={"hero":arena.hero_id,"stage":a.stage,"route":a.route,"coins":a.coins,"banked_xp":a.banked_xp,"awakening":a.awakening,"level":arena.growth.level,"xp":arena.growth.xp,"skills":arena.growth.skill_levels.duplicate(),"spell_slots":arena.growth.spell_slots.duplicate(),"items":arena.player.rules.artifact_levels(),"hp":arena.player.rules.hp,"choices":arena.growth.choices_taken,"kills":arena.kills,"elapsed":arena.elapsed,"saved_at":Time.get_datetime_string_from_system().replace("T"," "),"ended":false}
	store.data.slots[active_slot]["shield_form"]=arena.growth.shield_form
	store.data.slots[active_slot]["damage_report"]=arena.damage_report.snapshot()
	if not store.save():notify_menu("存档失败，请检查磁盘空间")
func end_run() -> void:
	if store.data.slots.has(active_slot):
		store.data.slots[active_slot].ended=true
		store.save()
func load_slot(id: String) -> void:
	var value: Dictionary=store.data.slots.get(id,{}).duplicate(true)
	if not store.valid_slot(value) or value.get("ended",false):return
	active_slot=id
	loading=true
	close()
	arena.select_hero(value.hero)
	arena.start_adventure()
	await get_tree().physics_frame
	await get_tree().physics_frame
	arena.growth.level=int(value.level);arena.growth.xp=int(value.xp)
	arena.level=int(value.level);arena.xp=int(value.xp)
	for skill in Growth.SKILL_IDS:arena.growth.skill_levels[skill]=clampi(int(value.skills.get(skill,1)),1,3)
	for item in Growth.ITEM_IDS:
		var rank:=clampi(int(value.items.get(item,0)),0,3)
		if rank>0:arena.player.rules.set_artifact_level(item,rank)
	arena.growth.choices_taken=int(value.get("choices",0))
	var saved_form: Variant=value.get("shield_form","")
	if saved_form is String and saved_form in Growth.Forms.IDS:arena.growth.select_shield_form(saved_form)
	arena.damage_report.restore(value.get("damage_report",{}))
	var saved_spells: Variant=value.get("spell_slots",[])
	if saved_spells is Array and saved_spells.size()==2 and saved_spells[0] in Growth.Catalog.SPELL_IDS and saved_spells[1] in Growth.Catalog.SPELL_IDS and saved_spells[0]!=saved_spells[1]:arena.growth.spell_slots.assign(saved_spells)
	arena.hud.configure_spells(arena.growth.spell_slots,arena.growth.skill_levels)
	arena.growth.apply_stats()
	arena.player.rules.hp=clampf(float(value.hp),1,arena.player.rules.max_hp)
	arena.kills=int(value.kills);arena.elapsed=float(value.elapsed)
	arena.adventure.coins=int(value.coins);arena.adventure.awakening=value.awakening
	arena.adventure.banked_xp=int(value.get("banked_xp",0))
	arena.adventure.enter_room(int(value.stage),value.route)
	arena.passive_items.refresh();arena.artifact_display.refresh()
	await get_tree().physics_frame
	loading=false
	arena._update_hud()
func rooms() -> void:
	if get_node("/root/ThreeRuntime").supported():
		open_three("rooms");return
	legacy_rooms()
func legacy_rooms() -> void:
	var col:=layout("万象军团 · 联机对战","2–32 人 · 队伍共享视野，每人独立指挥 · 兼容 v0.24 / v0.25")
	page="rooms";room_cards.clear();room_controls.clear()
	room_detail=arena.hud._paragraph(col,"",15,Color("b1c7c8"));room_detail.custom_minimum_size.y=46
	var config: HBoxContainer=arena.hud._hbox(col,12)
	arena.hud._label(config,"房间人数上限",16,Shell.GOLD)
	var seats:=SpinBox.new();seats.name="RoomCapacity";seats.min_value=2;seats.max_value=32;seats.value=room.capacity;config.add_child(seats)
	arena.hud._label(config,"分组方式",16,Shell.GOLD)
	var groups:=OptionButton.new();groups.name="RoomGroups";groups.custom_minimum_size=Vector2(330,42)
	groups.add_item("团队战 · 最多 8 支队伍",8);groups.add_item("大军团 · 2 支队伍",2);groups.add_item("自由混战 · 每人独立一队",32)
	groups.select(1 if room.squad_count==2 and room.capacity>2 else 2 if room.squad_count==32 else 0);config.add_child(groups)
	arena.hud._label(config,"至少两队有人、全员准备即可开始",14,Color("b1c7c8"))
	room_controls.append_array([seats,groups])
	var sc:=ScrollContainer.new();sc.custom_minimum_size.y=200;sc.size_flags_vertical=Control.SIZE_EXPAND_FILL;sc.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED;col.add_child(sc)
	room_roster=GridContainer.new();room_roster.columns=4;room_roster.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	room_roster.add_theme_constant_override("h_separation",10);room_roster.add_theme_constant_override("v_separation",8);sc.add_child(room_roster)
	var row: HBoxContainer=arena.hud._hbox(col,12)
	var address:=LineEdit.new();address.placeholder_text="输入房主局域网 / 直连 IP";address.custom_minimum_size=Vector2(340,44);address.name="RoomAddress";address.size_flags_horizontal=Control.SIZE_EXPAND_FILL;row.add_child(address)
	arena.hud._label(row,"UDP 端口",16,Shell.GOLD)
	var port:=SpinBox.new();port.min_value=1024;port.max_value=65535;port.value=room.port;port.name="RoomPort";row.add_child(port)
	var join_button:=button(row,"加入房间",func():
		if address.text.strip_edges().is_empty():notify_menu("请输入房主 IP 地址")
		else:room.join(address.text,int(port.value)));join_button.name="JoinRoom"
	var host_button:=button(row,"创建房间",func():room.host(int(port.value),int(seats.value),groups.get_selected_id()),true);host_button.name="HostRoom"
	room_controls.append_array([port,join_button,host_button])
	var actions: HBoxContainer=arena.hud._hbox(col,12)
	room_ready=button(actions,"准备对战",room.toggle_ready,true);room_ready.name="ReadyRoom";room_ready.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	button(actions,"离开房间",room.leave)
	room_start=button(actions,"开始对战 · 仅房主",room.start_match,true);room_start.name="StartOnline";room_start.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	arena.hud._paragraph(col,"房主可分配队伍；玩家可更换自己的队伍，更换后需重新准备。每人独立资源、人口与单位，盟友不互伤。\n同局域网填写上方 IP 和端口；异地需要可互通的虚拟局域网或公网 UDP 端口，本版暂无自动匹配和断线重连。",14,Color("b1c7c8"))
	button(col,"← 离开房间并返回大厅",func():room.leave();lobby())
	_room_changed()

func _room_changed() -> void:
	if page!="rooms" or not is_instance_valid(room_detail):return
	var lines: String=room.status+"   /   UDP "+str(room.port)
	if room.members.has(1) and room.is_host:
		var addresses: Array[String]=[]
		for address in IP.get_local_addresses():
			if address.count(".")==3 and not address.begins_with("127.") and not address.begins_with("169.254."):addresses.append(address)
		addresses.sort_custom(func(a: String,b: String):return (0 if a.begins_with("192.168.") else 1 if a.begins_with("10.") else 2)<(0 if b.begins_with("192.168.") else 1 if b.begins_with("10.") else 2))
		lines+="\n房主地址："+(", ".join(addresses) if not addresses.is_empty() else "未检测到局域网 IPv4；本机测试用 127.0.0.1")
	room_detail.text=lines
	for control in room_controls:
		if control is BaseButton:
			control.disabled=room.phase!="offline"
			if control.name=="RoomGroups" and room.phase!="offline":
				control.select(1 if room.squad_count==2 else 2 if room.squad_count==room.capacity else 0)
		elif control is SpinBox:
			control.editable=room.phase=="offline"
			if control.name=="RoomCapacity" and room.phase!="offline":control.value=room.capacity
			if control.name=="RoomPort" and room.phase!="offline":control.value=room.port
	if is_instance_valid(room_start):
		room_start.disabled=not room.can_start()
		room_start.text="开始对战 · %d 人"%room.members.size() if room.is_host and room.phase=="lobby" else "等待房主开始"
	if is_instance_valid(room_ready):
		room_ready.disabled=room.phase!="lobby"
		var member: Dictionary=room.members.get(room.multiplayer.get_unique_id(),{})
		room_ready.text="取消准备" if member.get("ready",false) else "准备对战"
	if not is_instance_valid(room_roster):return
	if room_cards.size()!=room.capacity:
		for child in room_roster.get_children():room_roster.remove_child(child);child.queue_free()
		room_cards.clear();room_roster.columns=mini(4,room.capacity)
		for slot in range(room.capacity):
			var card:=PanelContainer.new();card.custom_minimum_size=Vector2(0,94);card.size_flags_horizontal=Control.SIZE_EXPAND_FILL
			card.add_theme_stylebox_override("panel",Shell.style(Shell.PANEL));room_roster.add_child(card)
			var box: VBoxContainer=arena.hud._vbox(card,4)
			var title: Label=arena.hud._label(box,"席位 %02d"%(slot+1),13,Shell.GOLD)
			var name_label: Label=arena.hud._label(box,"等待加入",17,Shell.PAPER)
			var row: HBoxContainer=arena.hud._hbox(box,6)
			var team_choice:=OptionButton.new();team_choice.custom_minimum_size=Vector2(116,28);row.add_child(team_choice)
			team_choice.item_selected.connect(func(index):_room_choose_squad(slot,index))
			var state: Label=arena.hud._label(row,"空席",13,Color("8eaeae"))
			room_cards.append({"title":title,"name":name_label,"choice":team_choice,"state":state})
	var by_slot: Dictionary={}
	for id in room.members:by_slot[room.members[id].slot]=id
	for slot in range(room_cards.size()):
		var card: Dictionary=room_cards[slot];var id: int=by_slot.get(slot,0);var member: Dictionary=room.members.get(id,{})
		card.name.text=member.get("name","等待加入")+(" · 你" if id==room.multiplayer.get_unique_id() else "")
		card.state.text="已准备" if member.get("ready",false) else "未准备" if id!=0 else "空席"
		card.state.modulate=Color("83dfbd") if member.get("ready",false) else Color.WHITE
		var choice: OptionButton=card.choice
		if choice.item_count!=room.squad_count:
			choice.clear()
			for squad in range(room.squad_count):choice.add_item("第 %02d 队"%(squad+1))
		choice.select(int(member.get("squad",slot%room.squad_count)))
		choice.disabled=id==0 or room.phase!="lobby" or (not room.is_host and id!=room.multiplayer.get_unique_id())
		card.title.modulate=preload("res://rts/catalog.gd").squad_color(int(member.get("squad",slot%room.squad_count)))

func _room_choose_squad(slot: int, squad: int) -> void:
	for id in room.members:
		if room.members[id].slot==slot:room.choose_squad(squad,id);return

func _input(event: InputEvent) -> void:
	if binding_action.is_empty() or not event is InputEventKey or not event.pressed or event.echo:return
	get_viewport().set_input_as_handled()
	if event.physical_keycode==KEY_ESCAPE:
		binding_action=""
		return
	var key: int=event.physical_keycode
	var bindings: Dictionary=store.data.settings.get("keys",Store.DEFAULT_KEYS).duplicate()
	if key in [KEY_LEFT,KEY_RIGHT,KEY_UP,KEY_DOWN] or key in bindings.values():
		notify_menu("按键已被占用，请选择其他按键")
		return
	bindings[binding_action]=key
	update_setting("keys",bindings)
	binding_action=""
	settings()

func notify_menu(text: String) -> void:
	if is_instance_valid(feedback) and not page.is_empty():
		feedback.text=text
		feedback.add_theme_color_override("font_color",Shell.GOLD)
	else:arena.hud.show_toast(text)
