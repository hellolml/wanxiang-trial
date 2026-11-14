extends Node
## Optional, single-use room events. Rewards commit only from the active menu token.
const Growth=preload("res://combat/growth_rules.gd")
const Layout=preload("res://adventure/chapter_layout.gd")
var arena
var chapter
var sites: Array[Dictionary]=[]
var modal: Control
var feedback: Label
var current: Dictionary={}
var allowed: Array[String]=[]
var generation:=0
var challenge_active:=false
var challenge_progress:=0.0
var challenge_enemies: Array[Dictionary]=[]
var challenge_site: Dictionary={}
func build(stage: int) -> void:
	if stage in [4,7]:return
	# Rotating assignments creates distinct routes while checkpoint reload stays stable.
	var specs: Array=[ ["supply","旅人补给","env_chest","8dddcb"],["altar","献血祭坛","env_obelisk","e88686"],["shop","流动商人","npc_courtyard_gunner","e4c48b"],["trial","守印试炼","env_totem","b6a0ed"] ]
	for i in range(specs.size()):
		var spec: Array=specs[i]
		var node: Node3D=arena._model("brawler/"+spec[2]);arena.academy.add_child(node)
		node.position=Layout.site_position(i,stage)
		var ring: Node3D=arena._ring(2.5,0.045,Color(spec[3]));node.add_child(ring);ring.position.y=0.06
		var label: Label3D=arena._label3d(spec[1],Color(spec[3]),28);node.add_child(label);label.position.y=2.4
		sites.append({"id":spec[0],"name":spec[1],"node":node,"at":node.position,"ring":ring,"label":label,"used":false,"offers":[]})
func markers() -> Array:
	var result: Array=[]
	for site in sites:
		if not site.used:result.append(site.at)
	if chapter.phase in ["explore","route"]:result.append(Layout.EXIT)
	return result
func hint() -> String:
	var events:=InputMap.action_get_events("interact")
	var key: String=OS.get_keycode_string(events[0].physical_keycode) if not events.is_empty() else "F"
	if arena.mobile_enabled:key="交互"
	if chapter.stage!=7 and arena.player.position.distance_to(Layout.EXIT)<Layout.EXIT_REACH:
		return "按 %s · 选择下一区路线" % key if chapter.phase in ["explore","route"] else "北门未激活 · 先完成本区目标"
	if challenge_active:return "守印进度 %d%% · 留在印记 4 米内，击败试炼守卫" % (challenge_progress*100)
	for site in sites:
		if not site.used and arena.player.position.distance_to(site.at)<3:
			return "按 %s · %s" % [key,site.name]
	var remaining:=0
	for site in sites:
		if not site.used:remaining+=1
	return "外庭事件 %d / %d · 东西通道可通行" % [remaining,sites.size()] if chapter.phase!="explore" else "外庭可继续探索 · 青色北门传送阵已激活"
func interact() -> bool:
	if not arena.is_simulating() or not arena.player.rules.alive:return false
	if chapter.stage!=7 and arena.player.position.distance_to(Layout.EXIT)<Layout.EXIT_REACH:
		if chapter.phase!="explore":
			arena.hud.show_toast("北门尚未激活 · 请先完成本区目标并领取奖励")
			return true
		if challenge_active:
			arena.hud.show_toast("守印挑战进行中，请先完成试炼")
			return true
		chapter.show_route()
		return true
	for site in sites:
		if not site.used and arena.player.position.distance_to(site.at)<3:
			if challenge_active:
				arena.hud.show_toast("先完成守印挑战，再使用其他事件")
				return true
			open_site(site)
			return true
	arena.hud.show_toast("靠近小地图上的金色事件标记，再按交互键")
	return false
func open_site(site: Dictionary) -> void:
	current=site
	var options: Array=[]
	var detail: String=""
	match str(site.id):
		"supply":
			detail="补给只能领取一次：现在恢复生命，或把灵币留给商人？"
			options=[["heal","恢复 35% 最大生命"],["coins","获得 35 灵币"]]
		"altar":
			detail="献出 20% 最大生命，选择一件奇物或提升其等级。生命不足无法交易。"
			options=item_options(site)
		"shop":
			detail="每件 45 灵币 · 本区域限购一件 · 当前灵币 %d" % chapter.coins
			options=item_options(site)
		"trial":
			if site.get("won",false):
				detail="守印成功！选择一件奇物作为奖励。"
				options=item_options(site)
			else:
				detail="启动后出现三名守卫。站在印记 4 米内累计 20 秒，并击败全部试炼守卫，获得奇物与 30 灵币。"
				options=[["challenge","启动守印挑战"]]
	show_options(site.name,detail,options)
func item_options(site: Dictionary) -> Array:
	if site.offers.is_empty():
		var ids: Array=arena.growth.item_choices(arena.rng)
		for id in ids:
			if arena.growth.rank(id)<3:site.offers.append(id)
			if site.offers.size()==3:break
	var result: Array=[]
	for id in site.offers:
		if arena.growth.rank(id)<3:result.append([id,Growth.BASE_NAMES[id]+" · Lv.%d" % (arena.growth.rank(id)+1)])
	if result.is_empty():result.append(["coins","全部已满阶 · 领取 25 灵币"])
	return result
func show_options(title: String, detail: String, options: Array) -> void:
	cancel_modal()
	arena.choosing=true;arena._suspend_input()
	generation+=1;allowed.clear()
	var data: Dictionary=arena.hud._modal("ExplorationChoice",850,440);modal=data.overlay
	var col: VBoxContainer=data.column
	arena.hud._label(col,title,32,arena.hud.GOLD)
	feedback=arena.hud._paragraph(col,detail,18,arena.hud.PAPER)
	for option in options:
		var id: String=option[0];allowed.append(id)
		var text: String=option[1]
		if id in Growth.ITEM_IDS:text+="\n"+arena.growth.describe_for_hero(id,arena.growth.rank(id)+1)+arena.growth.synergy_hint(id)
		arena.hud._button(col,text,choose.bind(id,generation),true)
	allowed.append("cancel")
	arena.hud._button(col,"暂时离开",choose.bind("cancel",generation))
func choose(id: String, token: int) -> void:
	if token!=generation or id not in allowed or current.is_empty() or chapter.phase=="ended":return
	if id=="cancel":cancel_modal();return
	if current.used:return
	if current.id=="shop" and chapter.coins<45:feedback.text="灵币不足，需要 45 灵币";return
	var cost: float=arena.player.rules.max_hp*0.2
	if current.id=="altar" and arena.player.rules.hp<=cost:feedback.text="生命不足，祭坛不会接受本次献祭";return
	if id=="heal" and arena.player.rules.hp>=arena.player.rules.max_hp:feedback.text="生命已满，可选择灵币补给";return
	if id=="challenge":
		cancel_modal();start_challenge(current);return
	if current.id=="shop":chapter.coins-=45
	if current.id=="altar":arena.player.rules.hp-=cost
	if id in Growth.ITEM_IDS:arena.growth.acquire_item(id)
	elif id=="heal":arena.player.rules.hp=minf(arena.player.rules.max_hp,arena.player.rules.hp+arena.player.rules.max_hp*0.35)
	elif id=="coins":chapter.coins+=35 if current.id=="supply" else 25
	current.used=true;current.ring.hide();current.label.text=current.name+" · 已完成"
	arena.passive_items.refresh();arena.artifact_display.refresh()
	cancel_modal();arena._update_hud()
func start_challenge(site: Dictionary) -> void:
	challenge_site=site;challenge_active=true;challenge_progress=0;challenge_enemies.clear()
	site.label.text="守印试炼 · 进行中"
	for i in range(3):
		var at: Vector3=site.at+Vector3(cos(i*TAU/3),0,sin(i*TAU/3))*5
		var kind: String="gunner" if i==2 else "scout"
		challenge_enemies.append(chapter.spawn_enemy(kind,at,"charger" if i==0 else kind,120+chapter.stage*18))
	arena.hud.show_toast("守住印记：累计 20 秒，击败三名守卫")
func _physics_process(delta: float) -> void:
	if not challenge_active or not arena.is_simulating() or not arena.player.rules.alive:return
	if arena.player.position.distance_to(challenge_site.at)<4:challenge_progress=minf(1,challenge_progress+delta/20)
	var defeated:=true
	for enemy in challenge_enemies:defeated=defeated and not enemy.alive
	if challenge_progress>=1 and defeated:
		challenge_active=false;challenge_site["won"]=true;chapter.coins+=30
		challenge_site.label.text="守印成功 · 交互领取奇物"
		arena.hud.show_toast("守印成功 · +30 灵币 · 回到印记领取奇物")
func cancel_modal() -> void:
	if is_instance_valid(modal):modal.hide();modal.queue_free()
	modal=null;allowed.clear();generation+=1
	if arena!=null:arena.choosing=false
func clear() -> void:
	# World owns models; replacing the room frees them after the physics tick.
	if is_instance_valid(modal):modal.hide();modal.queue_free()
	modal=null;allowed.clear();generation+=1
	sites.clear();current={};challenge_active=false;challenge_site={};challenge_enemies.clear()
