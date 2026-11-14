extends CanvasLayer
const C=preload("res://rts/catalog.gd")
const GOLD=Color("e5c58b")
const PAPER=Color("edf2e7")
var match_node
var root: Control
var resources: Label
var status: Label
var selection_text: Label
var orders_text: Label
var tech_text: Label
var notice: Label
var catalog_box: VBoxContainer
var buttons: Dictionary={}
var tab:="建造"
var minimap: Control
var overlay: Control
var paused_panel: Control
var pause_text: Label
var resume_button: Button
var roster_panel: Control
var roster_labels: Array=[]
var roster_title: Label
var notice_until:=0.0
var selection_key:=""

class BattlefieldOverlay extends Control:
	var host
	func _draw() -> void:
		if host==null or host.camera==null: return
		for id in host.views:
			if not host.sim.entities.has(id): continue
			var e: Dictionary=host.sim.entities[id]
			if not host.views[id].visible: continue
			var pos:=Vector3(e.pos.x,1.0 if not e.building else 3.0,e.pos.y)
			if host.camera.is_position_behind(pos): continue
			var screen: Vector2=host.camera.unproject_position(pos)
			var selected: bool=id in host.selected
			if selected or e.hp<e.max_hp or (e.building and e.progress<1):
				var w:=48.0 if e.building else 29.0
				var top:=screen+Vector2(-w*.5,-21 if e.building else -18)
				draw_rect(Rect2(top,Vector2(w,5)),Color("0b1822"))
				draw_rect(Rect2(top+Vector2.ONE,Vector2((w-2)*maxf(0,e.hp/e.max_hp),3)),Color("67d9b1") if e.team==host.local_team else Color("85bbec") if host.sim.allied(e.team,host.local_team) else Color("ef8e7e"))
				if e.shield>0: draw_line(top+Vector2(0,-3),top+Vector2(w*minf(e.shield/100,1),-3),Color("a8edff"),2)
				if e.progress<1: draw_line(top+Vector2(0,8),top+Vector2(w*e.progress,8),Color("e5c58b"),3)
			if selected:
				var radius: float=e.radius+(.5 if e.building else .35)
				var points:=PackedVector2Array()
				for i in range(33):
					var p: Vector3=Vector3(e.pos.x+cos(i*TAU/32)*radius,.09,e.pos.y+sin(i*TAU/32)*radius)
					points.append(host.camera.unproject_position(p))
				draw_polyline(points,Color("8ff4d3"),2,true)
		if host.dragging and host.drag_start.distance_to(host.get_viewport().get_mouse_position())>6:
			var rect:=Rect2(host.drag_start,host.get_viewport().get_mouse_position()-host.drag_start).abs()
			draw_rect(rect,Color(.4,.9,.8,.09));draw_rect(rect,Color(.5,.94,.82,.85),false,1)
		for effect in host.effects:
			var age: float=host.visual_time-effect.at
			var color: Color=effect.color; color.a*=maxf(0,1-age/effect.duration)
			var pos: Vector2=host.camera.unproject_position(Vector3(effect.pos.x,.9,effect.pos.y))
			if effect.has("from"):
				var start: Vector2=host.camera.unproject_position(Vector3(effect.from.x,1.3,effect.from.y))
				if effect.type=="chain":
					var delta: Vector2=pos-start
					var normal:=delta.orthogonal().normalized()*5
					var points:=PackedVector2Array([start,start+delta*.3+normal,start+delta*.65-normal,pos])
					var glow:=color;glow.a*=.2
					draw_polyline(points,glow,6,true);draw_polyline(points,color,1.5,true)
				else:
					var fraction: float=clampf(age/effect.duration,0,1)
					var head:=start.lerp(pos,fraction)
					var tail:=start.lerp(pos,maxf(0,fraction-.16))
					if effect.get("kind","")=="siege":head.y-=sin(fraction*PI)*24;tail.y-=sin(maxf(0,fraction-.16)*PI)*24
					draw_line(tail,head,color,2,true);draw_circle(head,2.5,color,true,-1,true)
			else:
				var radius: float=effect.get("radius_world",1.5)*minf(1,.35+age*3)
				var ring:=PackedVector2Array()
				for i in range(33):ring.append(host.camera.unproject_position(Vector3(effect.pos.x+cos(i*TAU/32)*radius,.12,effect.pos.y+sin(i*TAU/32)*radius)))
				draw_polyline(ring,color,1.7,true)

		if host.place_kind!="":
			var pos: Vector2=host.ground_point(host.get_viewport().get_mouse_position())
			var radius: float=C.BUILDINGS[host.place_kind].radius
			var points:=PackedVector2Array()
			for i in range(33): points.append(host.camera.unproject_position(Vector3(pos.x+cos(i*TAU/32)*(radius+.7),.15,pos.y+sin(i*TAU/32)*(radius+.7))))
			var valid: bool=host.sim.can_build(host.local_team,host.place_kind,pos).is_empty()
			draw_polyline(points,Color("78f0c2") if valid else Color("f1786f"),3,true)

class MapControl extends Control:
	var host
	var panning:=false
	func _gui_input(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and not event.pressed:panning=false
		if host.paused or host.sim.winner!=-1:return
		if event is InputEventMouseButton and event.pressed:
			var pos: Vector2=event.position.clamp(Vector2.ZERO,size)/size*host.sim.world
			if event.button_index==MOUSE_BUTTON_RIGHT or (event.button_index==MOUSE_BUTTON_LEFT and event.ctrl_pressed):
				panning=false
				if host.place_kind!="" or host.attack_mode or host.move_mode:host.cancel_intent()
				else:host.context_order(pos)
				accept_event()
			elif event.button_index==MOUSE_BUTTON_LEFT:
				if host.attack_mode or host.move_mode:
					panning=false;host.commit_ground_order(pos,"attack_move" if host.attack_mode else "move")
				else:panning=true;host.focus=pos;host.update_camera()
				accept_event()
		elif event is InputEventMouseMotion and panning and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT):
			host.focus=event.position.clamp(Vector2.ZERO,size)/size*host.sim.world
			host.update_camera();accept_event()

	func _draw() -> void:
		if host==null: return
		draw_rect(Rect2(Vector2.ZERO,size),Color("253f39"))
		if host.fog_texture!=null:draw_texture_rect(host.fog_texture,Rect2(Vector2.ZERO,size),false)
		for rock in host.sim.ore:
			var cell: Vector2i=host.sim.cell(rock.pos)
			if rock.amount>0 and host.sim.explored[host.local_team][cell.y*host.sim.grid_size.x+cell.x]: draw_circle(rock.pos/host.sim.world*size,3,Color("8ff0f4"))
		for e in host.sim.entities.values():
			if e.team!=host.local_team and not host.sim.is_visible(host.local_team,e.pos): continue
			var color:=Color("6fe9cb") if e.team==host.local_team else Color("85bbec") if host.sim.allied(e.team,host.local_team) else Color("ef7d74")
			var p: Vector2=e.pos/host.sim.world*size
			if e.building: draw_rect(Rect2(p-Vector2.ONE*2.5,Vector2.ONE*5),color)
			else: draw_circle(p,1.8,color)
		var points:=PackedVector2Array()
		var viewport_size: Vector2=host.get_viewport().get_visible_rect().size
		for p in [Vector2(0,54),Vector2(viewport_size.x-278,54),Vector2(viewport_size.x-278,viewport_size.y-175),Vector2(0,viewport_size.y-175),Vector2(0,54)]: points.append(host.ground_point(p)/host.sim.world*size)
		draw_polyline(points,Color("fae5af"),1,true)
		draw_rect(Rect2(Vector2.ONE,size-Vector2.ONE*2),Color("c7a773"),false,1)

func style(color:=Color("102431f2"), border:=Color("49676d")) -> StyleBoxFlat:
	var s:=StyleBoxFlat.new();s.bg_color=color;s.border_color=border;s.set_border_width_all(1);s.set_content_margin_all(12)
	return s

func label(parent: Node, text: String, size:=16, color:=PAPER) -> Label:
	var l:=Label.new();l.text=text;l.add_theme_font_size_override("font_size",size);l.add_theme_color_override("font_color",color);l.mouse_filter=Control.MOUSE_FILTER_IGNORE;parent.add_child(l);return l

func button(parent: Node, text: String, action: Callable) -> Button:
	var b:=Button.new();b.text=text;b.custom_minimum_size.y=39;b.pressed.connect(action);b.focus_mode=Control.FOCUS_NONE
	b.add_theme_stylebox_override("normal",style(Color("1e3945")));b.add_theme_stylebox_override("hover",style(Color("315766"),GOLD));b.add_theme_stylebox_override("pressed",style(Color("436d75"),GOLD));b.add_theme_stylebox_override("disabled",style(Color("15232ccc"),Color("34434c")))
	b.add_theme_font_size_override("font_size",15);parent.add_child(b);return b

func panel(name: String, preset: int, offsets: Vector4) -> VBoxContainer:
	var p:=PanelContainer.new();p.name=name;root.add_child(p);p.set_anchors_and_offsets_preset(preset)
	p.offset_left=offsets.x;p.offset_top=offsets.y;p.offset_right=offsets.z;p.offset_bottom=offsets.w
	p.add_theme_stylebox_override("panel",style());p.mouse_filter=Control.MOUSE_FILTER_STOP
	var box:=VBoxContainer.new();box.add_theme_constant_override("separation",8);p.add_child(box);return box

func setup(host) -> void:
	match_node=host
	root=Control.new();root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.mouse_filter=Control.MOUSE_FILTER_IGNORE;add_child(root)
	root.theme=Theme.new();root.theme.default_font=preload("res://assets/fonts/NotoSansCJKsc-Regular.otf");root.theme.default_font_size=16
	overlay=BattlefieldOverlay.new();overlay.host=host;overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);overlay.mouse_filter=Control.MOUSE_FILTER_IGNORE;root.add_child(overlay)
	var top:=panel("Economy",Control.PRESET_TOP_WIDE,Vector4(0,0,0,58))
	var top_row:=HBoxContainer.new();top.add_child(top_row)
	label(top_row,"万象军团",22,GOLD).custom_minimum_size.x=150
	resources=label(top_row,"",17);resources.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	button(top_row,"战况 Tab",toggle_roster).name="ShowRoster"
	button(top_row,"操作 / 菜单  Esc" if host.online else "操作 / 暂停  Esc",host.toggle_pause)
	var side:=panel("CommandSidebar",Control.PRESET_RIGHT_WIDE,Vector4(-278,68,-10,-186))
	label(side,"万象列阵原野" if host.sim.player_count>2 else "澄江争夺战",24,GOLD)
	label(side,("%d 人联机 · 第 %d 队"%[host.sim.player_count,host.sim.alliances[host.local_team]+1]) if host.online else "人机对抗 · 摧毁敌方万象枢纽",13,Color("a9c7ca"))
	status=label(side,"",14);status.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	var tabs:=HBoxContainer.new();side.add_child(tabs)
	for title in ["建造","生产","万象"]:
		var b:=button(tabs,title,func():tab=title;rebuild_catalog());b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	var sc:=ScrollContainer.new();sc.size_flags_vertical=Control.SIZE_EXPAND_FILL;sc.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED;side.add_child(sc)
	catalog_box=VBoxContainer.new();catalog_box.size_flags_horizontal=Control.SIZE_EXPAND_FILL;catalog_box.add_theme_constant_override("separation",8);sc.add_child(catalog_box)
	tech_text=label(side,"",13,Color("adced1"));tech_text.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	var lower:=panel("SelectedOrders",Control.PRESET_BOTTOM_WIDE,Vector4(256,-172,-288,-12))
	selection_text=label(lower,"选择部队或建筑",19,GOLD)
	orders_text=label(lower,"",14);orders_text.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	var row:=HBoxContainer.new();lower.add_child(row)
	button(row,"全军 F2",host.select_army).name="SelectArmy"
	button(row,"移动 M",func():host.begin_order("move")).name="MoveArmy"
	button(row,"进攻 A",func():host.begin_order("attack_move"))
	button(row,"停止 S",host.stop_selected)
	button(row,"磐 · 护阵 Q",host.cast_ability)
	button(row,"取消末位生产",host.cancel_production)
	var mp:=panel("MinimapPanel",Control.PRESET_BOTTOM_LEFT,Vector4(12,-210,246,-12))
	minimap=MapControl.new();minimap.host=host;minimap.clip_contents=true;minimap.custom_minimum_size=Vector2(208,156);mp.add_child(minimap)
	label(mp,"左键定位 · 右键下令 · H 基地",12,Color("a9c7ca"))
	var help:=panel("QuickHelp",Control.PRESET_BOTTOM_RIGHT,Vector4(-278,-172,-10,-12))
	label(help,"指挥快捷键",16,GOLD)
	label(help,"F2 全军 · M 移动 · 右键指挥\n方向键移镜头 · 滚轮缩放\nCtrl+1–5 编队 · 数字键选队\nMac 可用 Ctrl+左键下令",13,Color("b8cecf"))
	notice=label(root,"",18,GOLD);notice.position=Vector2(24,76);notice.add_theme_color_override("font_shadow_color",Color.BLACK);notice.add_theme_constant_override("shadow_offset_x",1);notice.add_theme_constant_override("shadow_offset_y",2)
	rebuild_catalog();build_pause();build_roster();refresh()

func rebuild_catalog() -> void:
	for child in catalog_box.get_children(): child.free()
	buttons.clear()
	var entries: Array=C.BUILD_ORDER if tab=="建造" else C.UNIT_ORDER if tab=="生产" else C.MODULE_ORDER
	for key in entries:
		var d: Dictionary=C.BUILDINGS[key] if tab=="建造" else C.UNITS[key] if tab=="生产" else C.MODULES[key]
		var cost: int=d.get("cost",C.TECH_COST)
		var b:=button(catalog_box,d.name+"   "+str(cost),func():activate(key))
		b.name="RTS_"+key;b.tooltip_text=d.desc
		b.custom_minimum_size.y=43;buttons[key]=b
		var detail:=label(catalog_box,d.desc,12,Color("a4bdc0"));detail.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	refresh()

func activate(key: String) -> void:
	if match_node.paused or match_node.sim.winner!=-1:return
	if tab=="建造":
		match_node.place_kind=key;match_node.attack_mode=false;match_node.move_mode=false
		message("选择"+C.BUILDINGS[key].name+"的位置 · 左键建造 / 右键取消")
	elif tab=="生产":
		var id: int=match_node.producer_for(key)
		var reason: String=match_node.perform_command("produce",{"id":id,"kind":key})
		message(reason if reason!="" else C.UNITS[key].name+"已加入生产队列")
	else:
		var reason: String=match_node.perform_command("research",{"kind":key})
		message(reason if reason!="" else "开始研究"+C.MODULES[key].name)
	refresh()

func message(text: String) -> void:
	notice.text=text;notice_until=Time.get_ticks_msec()/1000.0+5.0

func refresh() -> void:
	if match_node==null or resources==null:return
	var sim=match_node.sim
	var team: int=match_node.local_team
	resources.text="晶矿  %d     电力  %d / %d     人口  %d / %d        %02d:%02d"%[sim.credits[team],sim.power[team].y,sim.power[team].x,sim.population[team],C.POP_CAP,int(sim.now)/60,int(sim.now)%60]
	status.text="电力充足 · 生产正常" if sim.powered(team) else "电力不足 · 生产降至 35%，防御塔停机"
	if match_node.online:
		status.text+="\n"+("等待全部玩家加载…" if match_node.network.phase=="loading" else "房主 · 权威结算" if match_node.network.is_host else "连接房主 · %d ms"%match_node.network.latency_ms)
	if match_node.online:status.text+="\n存活 %d / %d 人 · 队友 %d 人"%[sim.eliminated.count(false),sim.player_count,range(sim.player_count).filter(func(i):return i!=team and sim.allied(i,team) and not sim.eliminated[i]).size()]
	status.modulate=Color.WHITE if sim.powered(team) else Color("ffba80")
	var parts:=PackedStringArray()
	for key in sim.modules[team]:parts.append(C.MODULES[key].name.trim_suffix("符印"))
	tech_text.text="全军符印 %d / 3  %s"%[parts.size()," · ".join(parts)]
	var active: Array=sim.modules[team]
	if "water" in active and "shock" in active:tech_text.text+="\n联动：潮湿 → 闪电传导"
	if "frost" in active and "ember" in active:tech_text.text+="\n联动：冰火热冲击（优先）"
	elif "water" in active and "frost" in active:tech_text.text+="\n联动：潮湿 → 冻结 → 碎冰"
	if not sim.research[team].is_empty():tech_text.text+="\n研究：%s %d%%"%[C.MODULES[sim.research[team].kind].name,sim.research[team].progress*100]
	for key in buttons:
		var reason:=""
		if tab=="建造":
			var d: Dictionary=C.BUILDINGS[key]
			if sim.credits[team]<d.cost:reason="晶矿不足"
			elif d.has("requires") and not sim.has_building(team,d.requires):reason="需要"+C.BUILDINGS[d.requires].name
		elif tab=="生产":
			var id: int=match_node.producer_for(key)
			if id==0:reason="需要"+C.BUILDINGS[C.UNITS[key].producer].name
			elif sim.credits[team]<C.UNITS[key].cost:reason="晶矿不足"
			elif sim.population[team]+C.UNITS[key].pop>C.POP_CAP:reason="人口已满"
			elif sim.entities[id].queue.size()>=5:reason="队列已满"
		else:
			if key in sim.modules[team]:reason="已装备"
			elif sim.modules[team].size()>=3:reason="槽位已满"
			elif not sim.has_building(team,"lab"):reason="需要研究院"
			elif not sim.research[team].is_empty():reason="研究中"
			elif sim.credits[team]<C.TECH_COST:reason="晶矿不足"
		buttons[key].disabled=reason!="" or sim.eliminated[team] or (match_node.online and match_node.network.phase!="playing")
		buttons[key].modulate=Color("a9c2c5") if reason!="" else Color.WHITE
	var ids: Array=match_node.selected.filter(func(id):return sim.entities.has(id))
	if ids.is_empty():
		selection_text.text="军团待命";orders_text.text="先左键框选战斗单位，或按 F2 选择全军，再右键点地面指挥。\n也可点击“移动 M”后左键目标位置；采矿车已自动采集。"
	elif ids.size()==1:
		var e: Dictionary=sim.entities[ids[0]];var d: Dictionary=sim.definition(e)
		selection_text.text=d.name+"   %d / %d"%[e.hp,e.max_hp]
		if e.building:
			var q:=PackedStringArray()
			for key in e.queue:q.append(C.UNITS[key].name)
			orders_text.text="建造中 %d%%"%[e.progress*100] if e.progress<1 else "右键地面设置集结点。\n"+("暂无生产任务" if q.is_empty() else "生产 %d%% · "%[e.job*100]+" → ".join(q))
		elif e.kind=="miner": orders_text.text="载矿 %d / 60 · 右键晶矿持续采集，满载自动卸矿。"%e.carry
		elif e.kind=="commander": orders_text.text="护阵：附近友军获得 100 护盾，持续 8 秒。\n"+("Q 已就绪" if e.ability<=sim.now else "冷却 %d 秒"%ceili(e.ability-sim.now))
		else: orders_text.text=d.desc+"\n右键移动 / 集火 · A 进攻移动 · S 原地停驻"
	else:
		selection_text.text="已选择 %d 个单位"%ids.size()
		var counts: Dictionary={}
		for id in ids:
			var name_text: String=sim.definition(sim.entities[id]).name
			counts[name_text]=counts.get(name_text,0)+1
		var labels:=PackedStringArray()
		for key in counts:labels.append(key+" × "+str(counts[key]))
		orders_text.text="  ·  ".join(labels)+"\n右键移动 / 集火 · A 进攻移动 · Ctrl+数字 保存编队"
	if Time.get_ticks_msec()/1000.0>notice_until:notice.text=""
	if is_instance_valid(roster_panel) and roster_panel.visible:
		roster_title.text="军团战况 · 存活 %d / %d 人"%[sim.eliminated.count(false),sim.player_count]
		for i in range(roster_labels.size()):
			roster_labels[i].text=sim.names[i]+(" · 你" if i==team else "")+"\n第 %02d 队 · "%[sim.alliances[i]+1]+("已淘汰" if sim.eliminated[i] else "友军作战中" if sim.allied(i,team) else "敌军作战中")
			roster_labels[i].modulate=Color("687b87") if sim.eliminated[i] else C.squad_color(sim.alliances[i]).lightened(.25)
	minimap.queue_redraw()

func build_pause() -> void:
	paused_panel=ColorRect.new();paused_panel.color=Color("061018db");root.add_child(paused_panel);paused_panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var center:=CenterContainer.new();center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);paused_panel.add_child(center)
	var p:=PanelContainer.new();p.custom_minimum_size=Vector2(630,0);p.add_theme_stylebox_override("panel",style());center.add_child(p)
	var col:=VBoxContainer.new();col.add_theme_constant_override("separation",15);p.add_child(col)
	pause_text=label(col,"",20,GOLD);pause_text.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	label(col,"左键选择 / 框选，Shift 加选，F2 选择战斗部队\n右键或 Ctrl+左键指挥；M 后左键移动；小地图右键下令\n选中生产建筑后右键设集结点\nA + 左键：进攻移动  ·  S：停驻  ·  Q：指挥官护阵\n方向键：镜头  ·  中键拖动  ·  滚轮缩放\nCtrl + 1–5 保存编队  ·  1–5 选择编队  ·  H 回基地\n研究院最多研究三枚符印；副击不再递归触发。",16)
	resume_button=button(col,"继续战斗",match_node.toggle_pause)
	if match_node.online:button(col,"认输",match_node.surrender).name="Surrender"
	else:button(col,"重新开局",match_node.restart)
	button(col,"返回大厅",match_node.leave)
	label(col,"v0.25 · 最多 32 人 · 联机菜单不会暂停战斗" if match_node.online else "v0.25 · 单人人机遭遇战 · 本局暂不支持中途存档",13,Color("93b0b6"))
	paused_panel.hide()

func show_pause(result:="") -> void:
	if is_instance_valid(roster_panel):roster_panel.hide()
	pause_text.text=result if result!="" else "联机对战 · 菜单打开期间战斗继续" if match_node.online else "战场已暂停"
	resume_button.visible=match_node.sim.winner==-1
	resume_button.text="继续观看队友" if match_node.sim.eliminated[match_node.local_team] else "继续战斗"
	var surrender_button=paused_panel.find_child("Surrender",true,false)
	if surrender_button:surrender_button.visible=match_node.sim.winner==-1 and not match_node.sim.eliminated[match_node.local_team]
	paused_panel.visible=match_node.paused or match_node.sim.winner!=-1

func build_roster() -> void:
	roster_panel=ColorRect.new();roster_panel.color=Color("061018e8");root.add_child(roster_panel);roster_panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var center:=CenterContainer.new();roster_panel.add_child(center);center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var p:=PanelContainer.new();p.custom_minimum_size=Vector2(920,0);p.add_theme_stylebox_override("panel",style());center.add_child(p)
	var col:=VBoxContainer.new();col.add_theme_constant_override("separation",12);p.add_child(col)
	roster_title=label(col,"军团战况",25,GOLD)
	var grid:=GridContainer.new();grid.columns=4;grid.add_theme_constant_override("h_separation",12);grid.add_theme_constant_override("v_separation",12);col.add_child(grid)
	for i in range(match_node.sim.player_count):
		var cell:=PanelContainer.new();cell.custom_minimum_size=Vector2(216,62);cell.add_theme_stylebox_override("panel",style(Color("193541")));grid.add_child(cell)
		roster_labels.append(label(cell,"",15))
	button(col,"返回战场 · Tab / Esc",toggle_roster)
	label(col,"仅能指挥自己的部队。联机查看战况时，战斗仍在继续。",14,Color("adced1"))
	roster_panel.hide()

func toggle_roster() -> void:
	if roster_panel.visible:
		roster_panel.hide();match_node.paused=false
	elif not match_node.paused and match_node.sim.winner==-1:
		match_node.paused=true;match_node.cancel_intent();roster_panel.show();refresh()
