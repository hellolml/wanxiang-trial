extends CanvasLayer
## Each finger owns one control until release; UI transitions cancel all ownership.
const Platform=preload("res://mobile/platform.gd")
const FONT=preload("res://assets/fonts/NotoSansCJKsc-Regular.otf")
const GOLD=Color("e5c48b")
const JADE=Color("85e3d2")
const BUTTONS=["attack","dash","block","totem","shield_throw","storm","arcane_a","arcane_b","interact","overview","builds","menu"]
const KEYS={"attack":"attack_cd","dash":"dash_cd","block":"guard","totem":"totem_cd","shield_throw":"shield_throw_cd","storm":"storm_cd","arcane_a":"arcane_a_cd","arcane_b":"arcane_b_cd"}
const TITLES={"attack":"攻击","dash":"闪避","block":"防御","totem":"部署","shield_throw":"技能一","storm":"技能二","arcane_a":"秘术一","arcane_b":"秘术二","interact":"交互","overview":"全景","builds":"构筑","menu":"暂停"}
var arena
var surface: Control
var fingers: Dictionary={}
var centers: Dictionary={}
var radii: Dictionary={}
var move_vector:=Vector2.ZERO
var aim_vector:=Vector2.ZERO
var aim_distance:=6.0
var joystick:=Vector2.ZERO
var stick_tip:=Vector2.ZERO
var stick_radius:=96.0
var map_held:=false
var safe:=Rect2()
var forced_safe:=Rect2()
var cast_target:=Vector3.ZERO
var casting:=false
var icons: Dictionary={}
var _refresh:=0.0

func _ready() -> void:
	layer=21
	surface=Control.new()
	surface.name="AndroidTouchControls"
	surface.mouse_filter=Control.MOUSE_FILTER_IGNORE
	surface.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(surface)
	surface.draw.connect(_draw)
	get_viewport().size_changed.connect(layout)
	layout()

func layout() -> void:
	release_all()
	safe=forced_safe if forced_safe.has_area() else Platform.safe_rect(get_viewport())
	joystick=Vector2(safe.position.x+166,safe.end.y-174)
	stick_tip=joystick
	var x:=safe.end.x;var y:=safe.end.y
	centers={"attack":Vector2(x-135,y-137),"dash":Vector2(x-307,y-99),"block":Vector2(x-132,y-326),
		"totem":Vector2(x-477,y-110),"shield_throw":Vector2(x-465,y-274),"storm":Vector2(x-307,y-279),
		"arcane_a":Vector2(x-468,y-433),"arcane_b":Vector2(x-305,y-442),"interact":Vector2(x-643,y-111),
		"overview":Vector2(x-303,safe.position.y+65),"builds":Vector2(x-181,safe.position.y+65),"menu":Vector2(x-64,safe.position.y+65)}
	for id in BUTTONS:radii[id]=82.0 if id=="attack" else 62.0 if id in KEYS else 49.0
	# Menus, rewards and the native HUD share the same cutout-safe content rectangle.
	var root: Control=arena.hud._root
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var full:=get_viewport().get_visible_rect()
	root.offset_left=safe.position.x;root.offset_top=safe.position.y
	root.offset_right=safe.end.x-full.end.x;root.offset_bottom=safe.end.y-full.end.y
	for node in root.find_children("*","Control",true,false):
		if node.has_meta("mobile_full_bleed"):Platform.bleed_background(node)
	surface.queue_redraw()

func active() -> bool:
	return is_instance_valid(arena) and arena.is_simulating() and arena.player.rules.alive

func _process(delta: float) -> void:
	var live:=active()
	surface.visible=live
	if not live and not fingers.is_empty():release_all()
	_refresh+=delta
	if _refresh>=0.075:
		_refresh=0
		surface.queue_redraw()

func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		if handle_touch(event.index,event.position,event.pressed,event.canceled):get_viewport().set_input_as_handled()
	elif event is InputEventScreenDrag:
		if handle_drag(event.index,event.position):get_viewport().set_input_as_handled()

func handle_touch(index: int, at: Vector2, pressed: bool, canceled:=false) -> bool:
	if not pressed or canceled:
		if not fingers.has(index):return false
		var held: Dictionary=fingers[index]
		# Capture this finger's aim before removing ownership; never cast on OS cancellation.
		_update_aim(held,at)
		if active() and not canceled and held.action in ["totem","shield_throw","storm","arcane_a","arcane_b"] and not _cancel_cast(held,at):
			cast_target=aim_point();casting=true
			perform(held.action)
			casting=false
		fingers.erase(index)
		_release(held.action,canceled)
		_refresh_aim()
		surface.queue_redraw()
		return true
	if not active():return false
	var action:=""
	if at.distance_to(joystick)<=stick_radius+42:action="move"
	else:
		for id in BUTTONS:
			if at.distance_to(centers[id])<=float(radii[id]):action=id;break
	if action.is_empty():return false
	for held in fingers.values():
		if held.action==action:return true
	fingers[index]={"action":action,"origin":at,"at":at}
	match action:
		"move":_move(at)
		"attack":
			arena.player.attack_held=true
			arena.player.try_attack()
		"block":Input.action_press("block")
		"overview":map_held=true
		"dash","interact","builds","menu":perform(action)
	surface.queue_redraw()
	return true

func handle_drag(index: int, at: Vector2) -> bool:
	if not fingers.has(index):return false
	if not active():release_all();return true
	fingers[index].at=at
	if fingers[index].action=="move":_move(at)
	else:_update_aim(fingers[index],at)
	surface.queue_redraw()
	return true

func _move(at: Vector2) -> void:
	var offset: Vector2=(at-joystick).limit_length(stick_radius)
	stick_tip=joystick+offset
	move_vector=offset/stick_radius
	if move_vector.length()<0.14:move_vector=Vector2.ZERO

func _cancel_cast(held: Dictionary, at: Vector2) -> bool:
	return held.action in ["totem","shield_throw","storm","arcane_a","arcane_b"] and at.distance_to(held.origin)>230

func _update_aim(held: Dictionary, at: Vector2) -> void:
	if held.action not in KEYS or held.action=="dash":return
	var drag: Vector2=at-held.origin
	aim_vector=drag.normalized() if drag.length()>18 else Vector2.ZERO
	aim_distance=clampf(drag.length()/110.0*7.0,1.5,7.0)

func _refresh_aim() -> void:
	aim_vector=Vector2.ZERO
	for held in fingers.values():
		if held.action in KEYS and held.action!="dash":_update_aim(held,held.at)

func aiming() -> bool:
	return not aim_vector.is_zero_approx() or Input.is_action_pressed("block")

func aim_point() -> Vector3:
	if casting:return cast_target
	var origin: Vector3=arena.player.position
	if not aim_vector.is_zero_approx():return origin+arena.screen_movement(aim_vector)*aim_distance
	var closest:=12.0
	var found:=false
	var point: Vector3=origin+arena.player.aim*5.0
	for enemy: Dictionary in arena.enemy_records:
		if not enemy.get("alive",false) or not is_instance_valid(enemy.get("node")):continue
		var target: Vector3=enemy.node.position
		var distance:=origin.distance_to(target)
		if distance<closest and arena._clear_path(origin,target):
			point=target;closest=distance;found=true
	if not found and not move_vector.is_zero_approx():point=origin+arena.screen_movement(move_vector.normalized())*5.0
	return point

func perform(action: String) -> void:
	if not active():return
	if action in ["totem","shield_throw","storm","arcane_a","arcane_b"]:arena.player.aim_at_cursor()
	match action:
		"dash":arena.player.try_dash()
		"totem":arena.player.try_totem()
		"shield_throw":arena.pan_skills.cast_shield()
		"storm":arena.pan_skills.cast_storm()
		"arcane_a":arena.wanxiang.cast(0)
		"arcane_b":arena.wanxiang.cast(1)
		"interact":
			if arena.adventure!=null:arena.adventure.exploration.interact()
			else:arena._open_nearby_cache()
		"builds":arena.hub.wanxiang_page()
		"menu":arena._toggle_menu()

func _release(action: String, canceled: bool) -> void:
	match action:
		"move":move_vector=Vector2.ZERO;stick_tip=joystick
		"attack":arena.player.attack_held=false
		"block":
			Input.action_release("block")
			if canceled:arena.player.blocking=false
		"overview":map_held=false

func release_all() -> void:
	for held in fingers.values():_release(held.action,true)
	fingers.clear()
	move_vector=Vector2.ZERO;aim_vector=Vector2.ZERO;map_held=false
	stick_tip=joystick
	if is_instance_valid(surface):surface.queue_redraw()

func _exit_tree() -> void:
	release_all()

func _text(at: Vector2, caption: String, size: int, color: Color) -> void:
	var width:=FONT.get_string_size(caption,HORIZONTAL_ALIGNMENT_LEFT,-1,size).x
	surface.draw_string(FONT,at-Vector2(width/2,0),caption,HORIZONTAL_ALIGNMENT_LEFT,-1,size,color)

func _draw() -> void:
	if not active():return
	for icon in icons.values():icon.hide()
	surface.draw_circle(joystick,stick_radius,Color("10283688"))
	surface.draw_arc(joystick,stick_radius,0,TAU,64,Color("aac3bd99"),2,true)
	surface.draw_arc(joystick,stick_radius*.62,0,TAU,48,Color("7caea955"),1,true)
	surface.draw_circle(stick_tip,40,Color("70b7b3aa"))
	surface.draw_arc(stick_tip,40,0,TAU,48,JADE,2,true)
	_text(joystick+Vector2(0,stick_radius+33),"移动",22,Color("d3e2dc"))
	for id in BUTTONS:
		var at: Vector2=centers[id];var radius: float=radii[id]
		var pressed:=false;var cancel:=false
		for held in fingers.values():
			if held.action==id:pressed=true;cancel=_cancel_cast(held,held.at)
		var edge:=Color("f08070") if cancel else JADE if pressed else GOLD
		surface.draw_circle(at,radius,Color("204a51dc") if pressed else Color("0e2533cf"))
		surface.draw_arc(at,radius,0,TAU,56,edge,3 if pressed else 2,true)
		surface.draw_arc(at,radius-5,0,TAU,48,Color(edge,.24),1,true)
		if id in KEYS:
			var entry: Dictionary=arena.hud._skill_cooldowns[KEYS[id]]
			var icon_id: String=str(entry.icon.get_child(0).icon_id)
			if not icons.has(icon_id):
				var icon=arena.hud.CombatIcon.new();icon.icon_id=icon_id;surface.add_child(icon);icons[icon_id]=icon
			var icon: Control=icons[icon_id]
			icon.show()
			icon.position=at-Vector2(29,38);icon.size=Vector2(58,58)
			_text(at+Vector2(0,radius-13),entry.title_label.text,18,Color("f1e9d5"))
			var cooldown: String=entry.label.text
			if not cooldown.is_empty():
				_text(at+Vector2(0,-radius-8),cooldown,21,GOLD)
		else:_text(at+Vector2(0,8),TITLES[id],22,edge)
	for held in fingers.values():
		if held.action in ["totem","shield_throw","storm","arcane_a","arcane_b"]:
			_text(Vector2(safe.get_center().x,safe.end.y-40),"取消施法" if _cancel_cast(held,held.at) else "拖动瞄准 · 松手释放 · 拉远取消",23,JADE)
