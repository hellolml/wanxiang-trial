extends SceneTree
const C=preload("res://rts/catalog.gd")
var host
var failures: Array[String]=[]
var count:=0
func check(ok: bool, label: String) -> void:
	count+=1
	if not ok:failures.append(label);push_error(label)
func frames(n: int) -> void:
	for i in range(n):await process_frame
func first(kind: String, team:=0) -> Dictionary:
	for e in host.sim.entities.values():
		if e.kind==kind and e.team==team:return e
	return {}
func mouse(pos: Vector2, button: int, pressed: bool) -> void:
	var event:=InputEventMouseButton.new();event.button_index=button;event.position=pos;event.global_position=pos;event.pressed=pressed
	root.push_input(event,true)
func click(pos: Vector2, button:=MOUSE_BUTTON_LEFT) -> void:
	var motion:=InputEventMouseMotion.new();motion.position=pos;motion.global_position=pos
	root.push_input(motion,true)
	mouse(pos,button,true);mouse(pos,button,false)
func key(code: int, ctrl:=false) -> void:
	var event:=InputEventKey.new();event.keycode=code;event.physical_keycode=code;event.pressed=true;event.ctrl_pressed=ctrl
	root.push_input(event,true)
	event=event.duplicate();event.pressed=false;root.push_input(event,true)
func _initialize() -> void:call_deferred("run")
func run() -> void:
	root.mode=Window.MODE_WINDOWED;root.size=Vector2i(1440,900)
	host=load("res://rts/match.tscn").instantiate();root.add_child(host)
	await frames(5)
	host.sim.ai_enabled=false
	check(host.views.size()==host.sim.entities.size(),"runtime creates all battle views")
	var enemy=first("hq",1)
	check(not host.views[enemy.id].visible,"unscouted enemy models hidden")
	check(host.sim.credits[0]==900,"fresh resources in runtime")
	var hero=first("commander")
	var hero_screen: Vector2=host.camera.unproject_position(Vector3(hero.pos.x,1,hero.pos.y))
	click(hero_screen)
	check(hero.id in host.selected,"real mouse click selects commander")
	key(KEY_1,true);host.selected.clear();key(KEY_1)
	check(hero.id in host.selected,"ctrl group save and recall")
	key(KEY_Q)
	check(hero.shield==100 and hero.ability>host.sim.now,"Q invokes actual hero ability")
	var move_pos:=Vector2(43,62)
	click(host.camera.unproject_position(Vector3(move_pos.x,0,move_pos.y)),MOUSE_BUTTON_RIGHT)
	check(hero.order=="move" and hero.destination.distance_to(move_pos)<.1,"right click issues a movement order")
	key(KEY_A)
	check(host.attack_mode,"attack move key armed")
	click(host.camera.unproject_position(Vector3(48,0,62)))
	check(hero.order=="attack_move" and not host.attack_mode,"attack move click commits order")
	key(KEY_S);check(hero.order=="stop","stop key holds position")
	# Real button click must be consumed by UI, not select/move the world behind it.
	var ui: Button=host.hud.buttons.factory
	click(ui.get_global_rect().get_center())
	check(host.place_kind=="factory","construction UI button begins placement")
	check(hero.id in host.selected and hero.order=="stop","UI click preserves army selection and orders")
	key(KEY_ESCAPE);check(host.place_kind=="" and not host.paused,"Escape cancels placement before pausing")
	key(KEY_ESCAPE);check(host.paused and host.hud.paused_panel.visible,"Escape pauses and opens panel")
	var time_before: float=host.sim.now
	await frames(8)
	check(host.sim.now==time_before,"pause freezes the simulation")
	key(KEY_ESCAPE);check(not host.paused,"Escape resumes")
	# Shift-free box selects mobile units but not buildings.
	var screens: Array=[]
	for e in host.sim.entities.values():
		if e.team==0 and not e.building and e.kind!="miner":screens.append(host.camera.unproject_position(Vector3(e.pos.x,1,e.pos.y)))
	var bounds:=Rect2(screens[0],Vector2.ZERO)
	for p in screens:bounds=bounds.expand(p)
	bounds=bounds.grow(8)
	mouse(bounds.position,MOUSE_BUTTON_LEFT,true);mouse(bounds.end,MOUSE_BUTTON_LEFT,false)
	check(host.selected.size()>=5,"box selection selects army")
	var has_building:=false
	for id in host.selected:
		if host.sim.entities[id].building:has_building=true
	check(not has_building,"box selection excludes buildings")
	# Minimap click changes camera and is consumed by UI.
	var before: Vector2=host.focus
	click(host.hud.minimap.get_global_rect().position+host.hud.minimap.size*Vector2(.75,.4))
	check(host.focus.distance_to(before)>20,"minimap click moves camera")
	check(not host.dragging,"minimap interaction does not start selection")
	key(KEY_H);check(host.focus.distance_to(Vector2(32,68))<.1,"home key returns to base")
	var zoom_before: float=host.zoom
	click(Vector2(800,400),MOUSE_BUTTON_WHEEL_UP)
	check(host.zoom<zoom_before,"wheel zoom works")
	host.hud.tab="生产";host.hud.rebuild_catalog();await frames(3)
	click(host.hud.buttons.ranger.get_global_rect().get_center())
	check(first("barracks").queue==["ranger"],"production button queues a real unit")
	# Result screen opens from real HQ loss, cannot resume, can restart with clean economy.
	host.sim.damage(enemy,99999,0,"test");host.sim.tick(.1)
	await frames(3)
	check(host.finished and host.paused and host.hud.paused_panel.visible,"victory displays result overlay")
	check(not host.hud.resume_button.visible,"finished battle cannot resume")
	host.queue_free();await frames(2)
	host=load("res://rts/match.tscn").instantiate();root.add_child(host);await frames(3)
	check(host.sim.winner==-1 and host.sim.credits[0]==900 and host.selected.is_empty(),"new match resets all battle state")
	host.queue_free();await frames(2)
	print("RTS_MATCH checks=",count," failures=",failures)
	quit(0 if failures.is_empty() else 1)
