extends SceneTree
const Sim=preload("res://rts/simulation.gd")
var host
var count:=0
var failures: Array[String]=[]
func check(ok: bool, text: String) -> void:
	count+=1
	if not ok:failures.append(text);push_error(text)
func frames(n: int) -> void:
	for i in range(n):await process_frame
func first(kind: String) -> Dictionary:
	for e in host.sim.entities.values():
		if e.kind==kind and e.team==0:return e
	return {}
func input_button(pos: Vector2, button: int, down: bool, ctrl:=false) -> void:
	var event:=InputEventMouseButton.new();event.position=pos;event.global_position=pos;event.button_index=button;event.pressed=down;event.ctrl_pressed=ctrl
	# Feed native window coordinates so the viewport must apply canvas stretching.
	var native: InputEvent=event.xformed_by(root.get_final_transform())
	root.push_input(native,false)
func click(pos: Vector2, button:=MOUSE_BUTTON_LEFT, ctrl:=false) -> void:
	var motion:=InputEventMouseMotion.new();motion.position=pos;motion.global_position=pos
	root.push_input(motion.xformed_by(root.get_final_transform()),false)
	input_button(pos,button,true,ctrl);input_button(pos,button,false,ctrl)
func key(code: int) -> void:
	var event:=InputEventKey.new();event.keycode=code;event.physical_keycode=code;event.pressed=true;root.push_input(event)
	event=event.duplicate();event.pressed=false;root.push_input(event)
func _initialize() -> void:call_deferred("run")
func run() -> void:
	# The player can legally construct beside a unit without overlapping it, yet
	# the cell's center falls inside the new footprint. This failed in v0.22.
	var sim=Sim.new();sim.setup();sim.ai_enabled=false
	var unit: Dictionary=sim.entities[8];unit.pos=Vector2(42.01,72);sim.update_fog()
	check(sim.build(0,"factory",Vector2(46.4,72))=="","regression placement is legal")
	check(sim.nav.is_point_solid(sim.cell(unit.pos)),"construction actually covers the starting navigation cell")
	var start: Vector2=unit.pos
	sim.issue(0,[unit.id],"move",Vector2(49,56))
	sim.tick(.1)
	check(unit.pos.distance_to(start)>0 and unit.pos.distance_to(start)<1,"unit walks out of blocked cell without teleporting")
	for i in range(100):sim.tick(.1)
	check(unit.pos.distance_to(Vector2(49,56))<1,"unit reaches target after escaping new construction")
	# True moving-unit regression, not just an assertion on the stored command.
	for size in [Vector2i(1280,800),Vector2i(1920,1200)]:
		root.mode=Window.MODE_WINDOWED;root.size=size
		host=load("res://rts/match.tscn").instantiate();root.add_child(host)
		host.sim.ai_enabled=false
		await frames(10)
		var hero=first("commander")
		click(host.camera.unproject_position(Vector3(hero.pos.x,1,hero.pos.y)))
		check(hero.id in host.selected,"select commander through scaled native coordinates at "+str(size))
		start=hero.pos
		var target:=Vector2(43,59)
		click(host.camera.unproject_position(Vector3(target.x,0,target.y)),MOUSE_BUTTON_RIGHT)
		await create_timer(1.2).timeout
		check(hero.pos.distance_to(start)>3,"normal right click produces real displacement at "+str(size))
		check(host.views[hero.id].position.distance_to(Vector3(start.x,0,start.y))>3,"rendered model follows the moving simulation")
		host.queue_free();await frames(3)
	root.size=Vector2i(1440,900)
	host=load("res://rts/match.tscn").instantiate();root.add_child(host);host.sim.ai_enabled=false;await frames(10)
	click(host.hud.root.find_child("SelectArmy",true,false).get_global_rect().get_center())
	check(host.selected.size()==6,"select-army UI selects all six initial fighters")
	var selected_miner:=false
	for id in host.selected:
		if host.sim.entities[id].kind=="miner":selected_miner=true
	check(not selected_miner,"select army leaves economy units working")
	var hero=first("commander");start=hero.pos
	click(host.hud.root.find_child("MoveArmy",true,false).get_global_rect().get_center())
	check(host.move_mode,"explicit move button arms left-click movement")
	click(host.camera.unproject_position(Vector3(42,0,59)))
	check(not host.move_mode and hero.order=="move","left-click commits movement, preserving selection")
	await create_timer(1.2).timeout
	check(hero.pos.distance_to(start)>3,"move button causes actual army movement")
	host.selected=[hero.id];start=hero.pos
	click(host.camera.unproject_position(Vector3(34,0,53)),MOUSE_BUTTON_LEFT,true)
	check(hero.order=="move" and hero.id in host.selected,"Mac control-click issues orders instead of clearing selection")
	await create_timer(1.2).timeout
	check(hero.pos.distance_to(start)>3,"control-click moves unit in simulation")
	var miner=first("miner")
	host.selected=[hero.id,miner.id]
	var ore_pos: Vector2=host.sim.ore[0].pos
	start=hero.pos
	host.context_order(ore_pos)
	check(miner.order=="gather" and miner.ore==0,"resource order sends miner to gather")
	check(hero.order=="move" and hero.destination.distance_to(ore_pos)<2,"same resource order moves combat unit instead of discarding its command")
	await create_timer(1.2).timeout
	check(hero.pos.distance_to(start)>3,"combat unit actually travels after right-clicking ore")
	host.selected=[hero.id]
	var target:=Vector2(40,55)
	var point: Vector2=host.hud.minimap.get_global_rect().position+target/Vector2(128,96)*host.hud.minimap.size
	var focus: Vector2=host.focus
	start=hero.pos
	click(point,MOUSE_BUTTON_RIGHT)
	check(hero.destination.distance_to(target)<.01 and hero.order=="move","right-click minimap commits world movement")
	check(host.focus==focus and not host.dragging,"minimap orders do not pan camera or begin selection")
	await create_timer(1.2).timeout
	check(hero.pos.distance_to(start)>3,"minimap order causes real unit displacement")
	key(KEY_A);click(point)
	check(hero.order=="attack_move" and not host.attack_mode,"attack move can be committed on minimap")
	key(KEY_M);key(KEY_ESCAPE)
	check(not host.move_mode and not host.paused,"Escape cancels move targeting without opening pause")
	host.selected.clear();click(Vector2(800,350),MOUSE_BUTTON_RIGHT)
	check(host.hud.notice.text.contains("尚未选中"),"unselected orders explain how to select units")
	key(KEY_F2);check(host.selected.size()==6,"F2 selects all combat units")
	host.toggle_pause();focus=host.focus
	host.hud.minimap._gui_input(make_map_click())
	check(host.focus==focus,"paused minimap does not accept orders or camera movement")
	host.queue_free();await frames(3)
	print("RTS_COMMANDS checks=",count," failures=",failures)
	quit(0 if failures.is_empty() else 1)
func make_map_click() -> InputEventMouseButton:
	var event:=InputEventMouseButton.new();event.button_index=MOUSE_BUTTON_LEFT;event.pressed=true;event.position=Vector2(100,80);return event
