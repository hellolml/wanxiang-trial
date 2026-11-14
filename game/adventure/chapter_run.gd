extends Node
## Explicit chapter state machine. Rewards and routes commit once per modal generation.
const World = preload("res://adventure/chapter_world.gd")
const Layout = preload("res://adventure/chapter_layout.gd")
const TITLES := ["前庭初战","分岔回廊","灵灯工坊","镇守前哨","旅人营地","契约侧庭","封门之战","澄庭镇守机"]
var exploration
var arena: Node3D
var stage := -1
var phase := "transition"
var coins := 0
var banked_xp := 0
var flushing := false
var awakening := ""
var route := ""
var room_reward := "item"
var generation := 0
var allowed: Array[String] = []
var modal: Control
var room_clock := 0.0
var clear_delay := 0.0
var wave_timer := 0.0
var waves_left := 0
var target: Node3D
var escort_progress := 0.0
var escort_hp := 100.0
var escort_tick := 0.0
var bonus := false
var navigation_history: Array[String] = []
var total_room_enemies := 1
var boss_panel: PanelContainer
var boss_bar: ProgressBar
var boss_label: Label

func begin(host: Node3D) -> void:
	arena=host
	exploration=preload("res://adventure/exploration_events.gd").new()
	add_child(exploration)
	exploration.arena=arena
	exploration.chapter=self
	arena.rng.randomize()
	arena.hud.hide_intro()
	arena.hud._training_button.hide()
	arena.running=true
	arena.growth.level_cap=8
	arena.growth.base_config["rules"]["max_hp"]=360.0
	arena.growth.base_config["progression"]={"hp_per_level":20.0}
	arena.growth.apply_stats()
	arena.player.rules.hp=arena.player.rules.max_hp
	arena.camera_zoom=19
	boss_panel=arena.hud._panel(arena.hud._root,arena.hud.PANEL,arena.hud.BORDER,10)
	boss_panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	boss_panel.offset_left=-240
	boss_panel.offset_right=240
	boss_panel.offset_top=164
	boss_panel.offset_bottom=226
	boss_panel.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var boss_column: VBoxContainer=arena.hud._vbox(boss_panel,4)
	boss_label=arena.hud._label(boss_column,"",16,arena.hud.GOLD)
	boss_bar=ProgressBar.new()
	boss_bar.custom_minimum_size=Vector2(440,16)
	boss_bar.show_percentage=false
	boss_bar.add_theme_stylebox_override("fill",arena.hud._style(Color("f09256"),arena.hud.BORDER,4,0))
	boss_bar.add_theme_stylebox_override("background",arena.hud._style(Color("142440"),arena.hud.BORDER,4,0))
	boss_column.add_child(boss_bar)
	boss_panel.hide()
	enter_room(0,"")

func _physics_process(delta: float) -> void:
	if phase=="ended": return
	if stage==7:
		for enemy: Dictionary in arena.enemy_records:
			if enemy.get("role","")=="boss":
				boss_panel.show()
				boss_label.text="澄庭镇守机 · %s    %d / %d" % ["过载" if enemy["node"].phase_two else "镇守",enemy["hp"],enemy["max_hp"]]
				boss_bar.value=100.0*float(enemy["hp"])/float(enemy["max_hp"])
	if not arena.player.rules.alive:
		finish(false)
		return
	if phase=="reward" and not arena.choosing:
		if not arena.pending_rewards.is_empty():
			arena._show_next_upgrade()
		else:
			show_room_reward()
		return
	if phase!="combat" or not arena.is_simulating(): return
	room_clock+=delta
	wave_timer-=delta
	# Clearing a wave should not leave the player waiting out a fixed timer.
	if waves_left>0 and living()==0:wave_timer=minf(wave_timer,1.2)
	if waves_left>0 and wave_timer<=0:
		spawn_wave()
	var objective_done:=true
	if is_instance_valid(target) and route=="escort":
		escort_tick+=delta
		if arena.player.position.distance_to(target.position)<3:
			escort_progress=minf(1,escort_progress+delta/24)
			target.position.z=lerpf(Layout.SPAWN.z,Layout.EXIT.z+3.,escort_progress)
		if escort_tick>=1:
			escort_tick=0
			for enemy: Dictionary in arena.enemy_records:
				if enemy["alive"] and enemy["node"].position.distance_to(target.position)<2.3:
					escort_hp-=4
			if escort_hp<=0:
				finish(false,"灵灯被摧毁。靠近推进，并优先清理围攻它的敌人。")
				return
		objective_done=escort_progress>=1
	objective_done=objective_done and not exploration.challenge_active
	if living()==0 and waves_left==0 and objective_done:
		clear_delay+=delta
		if clear_delay>=0.9: clear_room()
	else:
		clear_delay=0.0

func living() -> int:
	var count:=0
	for enemy: Dictionary in arena.enemy_records:
		if enemy["alive"]: count+=1
	return count

func enter_room(index: int, selected_route: String) -> void:
	phase="transition"
	stage=index
	route=selected_route
	navigation_history.append(TITLES[stage]+(" · "+route if not route.is_empty() else ""))
	arena.choosing=true
	arena._suspend_input()
	_cleanup()
	var old: Node=arena.academy
	arena.remove_child(old)
	old.queue_free()
	arena.academy=World.new()
	arena.add_child(arena.academy)
	arena.academy.build_room(arena,stage)
	arena.hud.set_map_geometry(arena.academy.map_geometry())
	arena.player.position=Layout.SPAWN
	arena.player._clear_motion_state()
	arena.player.reset_physics_interpolation()
	arena.player.rules.guard=arena.player.rules.max_guard
	arena.pan_skills.reset()
	if arena.wanxiang != null:arena.wanxiang.clear()
	room_clock=0
	clear_delay=0
	wave_timer=0
	escort_progress=0
	escort_hp=100
	bonus=route=="contract"
	room_reward="skill" if route=="skill" else "item"
	exploration.build(stage)
	if arena.hub!=null:arena.hub.checkpoint()
	if stage==4:
		phase="rest"
		show_rest()
		return
	if stage==2 and route=="escort":
		target=arena._model("brawler/env_lamp")
		arena.actors.add_child(target)
		target.position=Layout.SPAWN
		var halo: Node3D=arena._ring(3,0.025,Color("6bf0ba"))
		target.add_child(halo)
		halo.position.y=0.06
	waves_left=2 if stage in [1,2,5,6] else 1
	if stage==7: waves_left=0
	# Rebuild static bodies outside the physics flush before enemies query them.
	await get_tree().physics_frame
	if not is_inside_tree() or phase=="ended": return
	if stage==7:
		spawn_enemy("scout",Vector3(0,0,0),"boss",2100)
	else:
		spawn_wave()
	phase="combat"
	arena.choosing=false
	arena.hud.show_toast("第 %d / 8 区 · %s" % [stage+1,TITLES[stage]])
	arena._update_hud()

func spawn_wave() -> void:
	waves_left-=1
	wave_timer=14
	var count:=2 if stage==0 else 3
	if stage==6 or bonus: count=4
	for i in range(count):
		var points := [Vector3(-9,0,5),Vector3(9,0,5),Vector3(0,0,-12),Vector3(19,0,-4)]
		var kind: String="gunner" if i%2==1 and stage>0 else "scout"
		var role: String="charger" if i==0 and stage>=1 else kind
		spawn_enemy(kind,points[i],role,100+stage*17)
	if stage==3:
		spawn_enemy("scout",Vector3(0,0,-5),"charger",480)
	if stage==2 and route=="device" and room_clock<1:
		spawn_enemy("gunner",Vector3(0,0,-7),"device",280)
	total_room_enemies=maxi(total_room_enemies,living())

func spawn_enemy(kind: String, point: Vector3, role: String, hp: float) -> Dictionary:
	var record: Dictionary=arena._spawn_npc(kind,point,{"role":role,"max_hp":hp,"hp":hp})
	record["name"]={"scout":"游击斥候","gunner":"换位投手","charger":"冲锋队长","boss":"澄庭镇守机","device":"增援核心","pylon":"供能电柱"}.get(role,role)
	return record

func on_kill(enemy: Dictionary) -> void:
	coins+=8 if enemy.get("role","") not in ["boss","device","pylon"] else 20
	banked_xp+=12 if stage==0 else 18
	arena._spawn_orb(enemy["node"].position,6)
	if enemy.get("role","")=="charger" and float(enemy["max_hp"])>=400:
		arena.loot_pickups.spawn_for_enemy(enemy)
	if enemy.get("role","")=="device":
		waves_left=0
		arena.hud.show_toast("增援核心已摧毁 · 清理剩余敌人即可开门")
	if enemy.get("role","")=="pylon":
		for record: Dictionary in arena.enemy_records:
			if record.get("role","")=="boss" and record["alive"]:
				record["node"].stagger=2.5
	if enemy.get("role","")=="boss":
		finish(true)

func clear_room() -> void:
	phase="reward"
	arena._suspend_input()
	arena.pan_skills.clear()
	for bullet: Dictionary in arena.bullets: bullet["node"].queue_free()
	arena.bullets.clear()
	for orb: Dictionary in arena.orbs:
		banked_xp+=int(orb["value"])
		orb["node"].queue_free()
	arena.orbs.clear()
	for drop: Dictionary in arena.loot_pickups.drops:
		for i in range(int(drop.get("count",1))):
			var result: Dictionary=arena.growth.acquire_item(drop["id"])
			banked_xp+=int(result.get("xp",0))
		drop["node"].queue_free()
	arena.loot_pickups.drops.clear()
	arena.passive_items.refresh()
	arena.artifact_display.refresh()
	banked_xp+=25
	flushing=true
	arena.grant_xp(banked_xp)
	flushing=false
	banked_xp=0
	coins+=20
	arena.hud.show_toast("区域清理完成 · +20 灵币 · 选择成长后继续")

func show_room_reward() -> void:
	if arena.hero_id=="pan" and arena.growth.shield_form.is_empty():
		phase="form"
		_show("飞盾演化 · 选择本局打法","选择后本局固定；后续飞盾升阶会保留形态。训练场可自由试配。",arena.growth.Forms.options())
		return
	if stage==3:
		phase="awakening"
		_show("破境觉醒",arena.growth.HeroCatalog.HEROES[arena.hero_id]["name"]+" · 本局选择一个分支。",arena.growth.HeroCatalog.awakenings(arena.hero_id))
		return
	phase="item"
	var options: Array=[]
	var ids: Array=arena.growth.item_choices(arena.rng)
	if stage==0:
		ids={"orbit":["artifact_rime_needle","artifact_tide_pearl","artifact_gravity_core"],"ricochet":["artifact_splinter_prism","artifact_ricochet_stone","artifact_ember_seed"],"lattice":["artifact_tide_pearl","artifact_charge_pin","artifact_conduction_ring"]}.get(arena.growth.shield_form,["artifact_ember_seed","artifact_tide_pearl","artifact_venom_fang"])
	if room_reward=="skill":
		ids=arena.growth.SKILL_IDS.duplicate()
		ids.shuffle()
	for id: String in ids:
		if arena.growth.rank(id)>=3: continue
		options.append([id,arena.growth.NAMES[id],arena.growth.describe_for_hero(id,arena.growth.rank(id)+1)+arena.growth.synergy_hint(id)])
		if options.size()==3: break
	if options.is_empty():
		if bonus: coins+=50
		coins+=25
		prepare_exit()
		return
	_show("战利品 · 三选一","灵币 %d · 已获得的奇物会升阶。未选奖励留在本区域。" % coins,options)

func show_route() -> void:
	if phase!="explore" or stage>=7 or exploration.challenge_active or arena.player.position.distance_to(Layout.EXIT)>=Layout.EXIT_REACH:return
	phase="route"
	var next:=stage+1
	match next:
		1: _show("前方分岔","选择下一处区域的奖励。",[["item","奇物回廊","两轮敌人 · 奖励奇物三选一"],["skill","战技回廊","两轮敌人 · 奖励技能强化三选一"]])
		2: _show("工坊求援","两条路线通向相同的精英据点。",[["device","摧毁增援核心","优先摧毁装置，可取消后续一轮增援。"],["escort","护送灵灯","靠近灵灯推进，保护它到达北侧出口。"]])
		5: _show("越过侧庭","已提前展示风险与回报。",[["safe","稳步前进","标准敌人阵容 · 常规战利品"],["contract","增援契约","每轮额外一名敌人 · 胜利额外获得 50 灵币"]])
		_: _show("下一站 · "+TITLES[next],"灵币 %d · 当前生命 %d / %d" % [coins,arena.player.rules.hp,arena.player.rules.max_hp],[["continue","继续前进", "精英后获得觉醒；最后击败镇守机即可通关。"]])

func prepare_exit() -> void:
	phase="explore"
	allowed.clear();generation+=1
	arena.choosing=false
	arena._suspend_input()
	if is_instance_valid(modal):modal.hide();modal.queue_free()
	modal=null
	arena.academy.set_exit_ready(true)
	arena.hud.show_toast("北门传送阵已激活 · 可探索外庭，或前往北门按交互键继续")
	arena._update_hud()

func show_rest() -> void:
	_show("旅人营地","灵币 %d · 生命 %d / %d。治疗与强化共用灵币，可购买后继续。" % [coins,arena.player.rules.hp,arena.player.rules.max_hp],[
		["heal","修复伤势 · 45 灵币","恢复最大生命的 40%，不能超过上限。"],
		["upgrade","奇物锻造 · 60 灵币","把已持有且未满阶的一件奇物提升一阶。"],
		["leave","离开营地","保留灵币，前往下一处区域。"]])

func _show(title: String, detail: String, options: Array) -> void:
	options=options.duplicate(true)
	if phase=="route":options.append(["explore","暂不离开","返回庭院，继续探索或整理构筑。"] )
	arena.choosing=true
	arena._suspend_input()
	arena.hud._choice.hide()
	arena.hud._sync_choice_previews()
	generation+=1
	allowed.clear()
	if is_instance_valid(modal):
		modal.hide()
		modal.queue_free()
	var data: Dictionary=arena.hud._modal("ChapterChoice",860,440)
	modal=data["overlay"]
	var col: VBoxContainer=data["column"]
	arena.hud._label(col,"失控澄庭  /  第一章 · %d / 8" % [stage+1],14,arena.hud.GOLD)
	arena.hud._label(col,title,32,arena.hud.PAPER)
	arena.hud._paragraph(col,detail,17,arena.hud.MUTED)
	var row: HBoxContainer=arena.hud._hbox(col,16)
	row.size_flags_vertical=Control.SIZE_EXPAND_FILL
	for option: Array in options:
		var id:=str(option[0])
		allowed.append(id)
		var panel: PanelContainer=arena.hud._panel(row,arena.hud.PANEL_LIGHT,arena.hud.BORDER,16)
		panel.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		var box: VBoxContainer=arena.hud._vbox(panel,12)
		if id in arena.growth.ITEM_IDS:
			var preview = preload("res://ui/artifact_preview.gd").new()
			preview.custom_minimum_size = Vector2(180,120)
			box.add_child(preview)
			preview.configure(id)
			preview.set_active(true)
		if phase=="form":
			var icon=arena.hud.CombatIcon.new()
			icon.icon_id=arena.growth.Forms.DATA[id].icon
			icon.custom_minimum_size=Vector2(72,72)
			icon.size_flags_horizontal=Control.SIZE_SHRINK_CENTER
			box.add_child(icon)
		arena.hud._paragraph(box,str(option[1]),21,arena.hud.GOLD)
		var description: Label=arena.hud._paragraph(box,str(option[2]),16,arena.hud.PAPER)
		description.size_flags_vertical=Control.SIZE_EXPAND_FILL
		var token:=generation
		arena.hud._button(box,"选择  →",func(): choose(id,token),true)

func choose(id: String, token: int) -> void:
	if token!=generation or id not in allowed or phase=="ended" and id!="restart": return
	allowed.clear()
	generation+=1
	modal.hide()
	if phase=="ended":
		arena.restart_game()
		return
	if phase=="form":
		if not arena.growth.select_shield_form(id):return
		arena.pan_skills.clear()
		arena._update_hud()
		show_room_reward()
	elif phase=="item":
		if id in arena.growth.ITEM_IDS:
			arena.growth.acquire_item(id)
		else:
			arena.growth.skill_levels[id]=mini(3,arena.growth.rank(id)+1)
			arena.growth.apply_stats()
		arena.passive_items.refresh()
		arena.artifact_display.refresh()
		if bonus: coins+=50
		prepare_exit()
	elif phase=="awakening":
		awakening=id
		prepare_exit()
	elif phase=="route":
		if id=="explore":
			prepare_exit()
		else:enter_room(stage+1,id)
	elif phase=="rest":
		if id=="heal" and coins>=45 and arena.player.rules.hp<arena.player.rules.max_hp:
			coins-=45
			arena.player.rules.hp=minf(arena.player.rules.max_hp,arena.player.rules.hp+arena.player.rules.max_hp*0.4)
		elif id=="upgrade" and coins>=60:
			var choices: Array=[]
			for item: String in arena.growth.ITEM_IDS:
				if arena.growth.rank(item)>0 and arena.growth.rank(item)<3:
					choices.append([item,arena.growth.NAMES[item],arena.growth.describe_for_hero(item,arena.growth.rank(item)+1)])
			if not choices.is_empty():
				phase="forge"
				_show("选择要锻造的奇物","确认后消耗 60 灵币。",choices)
				return
		elif id=="leave":
			prepare_exit()
			return
		show_rest()
	elif phase=="forge":
		if coins>=60:
			coins-=60
			arena.growth.acquire_item(id)
			arena.passive_items.refresh()
		phase="rest"
		show_rest()

func boss_phase() -> void:
	spawn_enemy("gunner",Vector3(-7,0,-4),"pylon",160)
	spawn_enemy("gunner",Vector3(7,0,-4),"pylon",160)
	arena.hud.show_toast("镇守机过载！摧毁电柱解除减伤，或诱导冲撞电柱使它失衡。")

func check_pylon_collision(boss: Node3D) -> void:
	for enemy: Dictionary in arena.enemy_records:
		if enemy["alive"] and enemy.get("role","")=="pylon" and enemy["node"].position.distance_to(boss.position)<1.6:
			arena._damage_enemy(enemy,1000)
			boss.rush_time=0
			boss.stagger=2.5

func shield_return_hit(enemy: Dictionary, damage: float) -> void:
	if awakening.is_empty(): return
	var center: Vector3=enemy["node"].position
	for other: Dictionary in arena.enemy_records:
		if not other["alive"] or other["id"]==enemy["id"]: continue
		var actor: Node3D=other["node"]
		if actor.position.distance_to(center)>3.5 or not arena._clear_path(center,actor.position): continue
		if awakening=="echo":
			arena.combat_vfx.storm_strike(actor.position,0.5,true)
			arena._damage_enemy(other,damage*0.55,arena.wanxiang.context("awakening_echo",["physical"]))
			break
		elif other.get("role","") not in ["boss","device","pylon"]:
			var destination: Vector3=actor.position.move_toward(center,1.6)
			if not actor.test_move(actor.global_transform,destination-actor.position):
				actor.position=destination
				actor.reset_physics_interpolation()

func finish(won: bool, reason: String="") -> void:
	if phase=="ended": return
	if exploration!=null:exploration.cancel_modal()
	phase="ended"
	arena.combat_text.clear()
	if arena.hub!=null:arena.hub.end_run()
	arena.completed=true
	arena.death_timer=-1
	arena._suspend_input()
	arena.pan_skills.clear.call_deferred()
	boss_panel.hide()
	_show("首章通关 · 失控澄庭" if won else "本次冒险结束",("镇守机已击败。" if won else "下次尝试格挡、绕侧和利用敌人的攻击破绽。")+"\n"+reason+"\n到达 %d / 8 区 · 击败 %d · 用时 %d:%02d · 灵币 %d" % [stage+1,arena.kills,int(arena.elapsed)/60,int(arena.elapsed)%60,coins],[["restart","返回出发界面","重新开始时，本局等级、奇物和觉醒全部重置。"]])

func hud_state() -> Dictionary:
	var text: String="清理敌人 %d · 增援 %d 轮" % [living(),waves_left]
	if route=="escort": text="靠近灵灯推进 %d%% · 灵灯生命 %d · 剩余敌人 %d" % [escort_progress*100,escort_hp,living()]
	if route=="device": text="优先摧毁增援核心，然后清理敌人 · 剩余 %d" % living()
	if phase in ["explore","route"]:text="本区已完成 · 北门已激活"
	if exploration!=null:text+="\n"+exploration.hint()
	if stage==7: text="躲开红色预警，趁冲锋后的破绽输出；过载后摧毁电柱。"
	return {"status":"失控澄庭 · %d/8" % [stage+1],"objective_title":TITLES[maxi(0,stage)],"objective_detail":text+"\n灵币 %d · 待结算灵尘 %d" % [coins,banked_xp],"objective_progress":stage,"objective_total":8}

func _cleanup() -> void:
	if arena.combat_text!=null:arena.combat_text.clear()
	if exploration!=null:exploration.clear()
	for list: Array in [arena.enemy_records,arena.bullets,arena.orbs,arena.totems,arena.caches]:
		for record: Dictionary in list:
			if is_instance_valid(record.get("node")): record["node"].queue_free()
		list.clear()
	for child in arena.loot_pickups.get_children(): child.queue_free()
	arena.loot_pickups.drops.clear()
	if is_instance_valid(target): target.queue_free()
	target=null
	arena.artifact_display.hide()
