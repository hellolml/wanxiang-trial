extends SceneTree
var net
var battle
var role:="host"
var port:=27984
var count:=0
var failures: Array[String]=[]
var acks: Array=[]
var native:=false
var shot_dir:=""
func check(ok: bool, label: String) -> void:
	count+=1
	if not ok:failures.append(label);push_error("FAIL: "+label)
func wait_until(condition: Callable, seconds:=8.0) -> bool:
	var deadline:=Time.get_ticks_msec()+int(seconds*1000)
	while Time.get_ticks_msec()<deadline:
		if condition.call():return true
		await create_timer(.04,true,false,true).timeout
	return condition.call()
func first(kind: String, team: int) -> int:
	for e in battle.sim.entities.values():
		if e.kind==kind and e.team==team:return e.id
	return 0
func quantity(kind: String, team: int) -> int:
	var n:=0
	for e in battle.sim.entities.values():
		if e.kind==kind and e.team==team:n+=1
	return n
func click(pos: Vector2, button:=MOUSE_BUTTON_LEFT) -> void:
	var motion:=InputEventMouseMotion.new();motion.position=pos;motion.global_position=pos
	root.push_input(motion.xformed_by(root.get_final_transform()),false)
	for pressed in [true,false]:
		var event:=InputEventMouseButton.new();event.button_index=button;event.pressed=pressed;event.position=pos;event.global_position=pos
		root.push_input(event.xformed_by(root.get_final_transform()),false)
func finish() -> void:
	if battle and is_instance_valid(battle):battle.queue_free()
	net.leave();await process_frame;await process_frame
	print("RTS_NETWORK role=",role," checks=",count," failures=",failures)
	quit(0 if failures.is_empty() else 1)
func _initialize() -> void:call_deferred("run")
func run() -> void:
	root.set_meta("legacy_rts_entry",true) # This suite verifies the preserved Godot RTS.
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--role="):role=arg.get_slice("=",1)
		if arg.begins_with("--port="):port=int(arg.get_slice("=",1))
		if arg.begins_with("--shots="):shot_dir=arg.trim_prefix("--shots=")
	native=DisplayServer.get_name()!="headless"
	root.mode=Window.MODE_WINDOWED;root.size=Vector2i(1280,800)
	net=root.get_node("RTSNetwork")
	net.command_result.connect(func(number,reason):acks.append({"number":number,"reason":reason}))
	var arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena
	await process_frame;await process_frame
	arena.hub.rooms()
	root.mode=Window.MODE_WINDOWED;root.size=Vector2i(1280,800)
	if native:DisplayServer.window_set_position(Vector2i(20,50) if role=="host" else Vector2i(160,90))
	arena.hub.overlay.find_child("RoomPort",true,false).value=port
	if role=="host":
		arena.hub.overlay.find_child("HostRoom",true,false).pressed.emit()
		check(net.is_host and net.phase=="lobby","host UI creates persistent room")
		check(not net.can_start(),"host cannot start without opponent")
		print("HOST_READY");
		check(await wait_until(func():return net.can_start(),15),"guest joins and readies over ENet")
		if not net.can_start():await finish();return
		await create_timer(1,true,false,true).timeout
		check(not arena.hub.room_start.disabled and "2 / 32" in arena.hub.room_detail.text and arena.hub.room_cards[1].state.text=="已准备","room UI updates roster count and enables real start button")
		if native and shot_dir!="":
			DisplayServer.window_move_to_foreground()
			await create_timer(.3,true,false,true).timeout
			RenderingServer.force_draw()
			root.get_texture().get_image().save_png(shot_dir+"/room.png")
		arena.hub.overlay.find_child("StartOnline",true,false).pressed.emit()
	else:
		arena.hub.overlay.find_child("RoomAddress",true,false).text="127.0.0.1"
		arena.hub.overlay.find_child("JoinRoom",true,false).pressed.emit()
		check(await wait_until(func():return net.members.size()==2),"join UI receives room roster")
		check(not net.can_start(),"guest cannot start match")
		arena.hub.overlay.find_child("ReadyRoom",true,false).pressed.emit()
	check(await wait_until(func():return net.phase=="playing",20),"both load actual battle before synchronized start")
	if net.phase!="playing":await finish();return
	battle=current_scene
	check(battle.scene_file_path=="res://rts/match.tscn" and battle.network==net,"session survives scene replacement")
	var team: int=0 if role=="host" else 1
	check(battle.online and battle.local_team==team and not battle.sim.ai_enabled,"correct human side with AI disabled")
	check(battle.focus.distance_to(Vector2(32,68) if team==0 else Vector2(96,28))<.1,"camera starts at own base")
	if role=="guest":
		check(battle.sim.entities.values().all(func(e):return e.team==1),"hidden host army not transmitted")
		check(not battle.sim.is_visible(1,Vector2(20,70)),"guest fog hides enemy headquarters")
		check(battle.sim.visible[0].count(1)==0,"opponent visibility not transmitted")
	else:Engine.time_scale=4
	var commander:=first("commander",team)
	battle.selected=[commander];battle.cast_ability()
	check(await wait_until(func():return battle.sim.entities[commander].ability>battle.sim.now),"commander ability accepted and replicated")
	var guard:=first("guard",team)
	var before: Vector2=battle.sim.entities[guard].pos
	var goal:=before+Vector2(14,-4)*(1 if team==0 else -1)
	battle.selected=[guard]
	click(battle.camera.unproject_position(Vector3(goal.x,0,goal.y)),MOUSE_BUTTON_RIGHT)
	check(await wait_until(func():return battle.sim.entities[guard].pos.distance_to(before)>3),"real right click moves this peer's unit")
	check(battle.views[guard].position.distance_to(Vector3(before.x,0,before.y))>1,"replicated movement reaches rendered model")
	battle.stop_selected()
	check(await wait_until(func():return battle.sim.entities[guard].order=="stop"),"stop command replicated")
	var paused_time: float=battle.sim.now
	battle.toggle_pause()
	check(await wait_until(func():return battle.sim.now>paused_time+.8),"online menu does not pause host simulation")
	battle.toggle_pause()
	var barracks:=first("barracks",team)
	battle.selected=[barracks];battle.context_order(goal)
	check(await wait_until(func():return battle.sim.entities[barracks].rally.distance_to(goal)<1),"production rally command replicated")
	battle.hud.tab="生产";battle.hud.rebuild_catalog()
	var initial_guards:=quantity("guard",team)
	battle.hud.activate("guard")
	if role=="guest":
		# Replay the exact sequence: it must not buy another unit.
		net.command.rpc_id(1,net.match_id,net.sequence,"produce",{"id":barracks,"kind":"guard"})
	check(await wait_until(func():return quantity("guard",team)==initial_guards+1,12),"production completes on both peers exactly once")
	check(quantity("guard",team)==initial_guards+1,"duplicate command does not duplicate production")
	battle.hud.activate("ranger")
	check(await wait_until(func():return not battle.sim.entities[barracks].queue.is_empty()),"second production command queues")
	battle.cancel_production()
	check(await wait_until(func():return battle.sim.entities[barracks].queue.is_empty()),"cancel and refund replicated")
	if role=="guest":
		net.submit("order",{"ids":[1],"order":"move","pos":Vector2(50,50)})
		check(await wait_until(func():return acks.any(func(a):return a.reason=="只能指挥自己的单位")),"host rejects command to opponent-owned entity")
		net.submit("build",{"kind":"relay","pos":Vector2(NAN,30)})
		check(await wait_until(func():return acks.any(func(a):return a.reason=="目标位置无效")),"host rejects nonfinite positions")
		net.submit("produce",{"kind":"bogus","id":barracks})
		check(await wait_until(func():return acks.any(func(a):return a.reason=="生产设施不可用")),"host rejects unknown unit type")
	# Build using the same placement command as the construction panel.
	var site:=Vector2.ZERO
	for x in range(6,122,2):
		for y in range(6,90,2):
			var pos:=Vector2(x,y)
			if battle.sim.can_build(team,"factory",pos)=="":site=pos;break
		if site!=Vector2.ZERO:break
	check(site!=Vector2.ZERO,"valid factory site exists")
	check(battle.perform_command("build",{"kind":"factory","pos":site})=="","construction command sent")
	check(await wait_until(func():return first("factory",team)!=0),"new building replicated")
	check(await wait_until(func():return battle.sim.has_building(team,"factory"),15),"construction completion replicated")
	check(battle.sim.mined[team]>0,"mining income replicated")
	check(await wait_until(func():return battle.sim.credits[team]>=380,10),"miners fund technology building")
	site=Vector2.ZERO
	for x in range(6,122,2):
		for y in range(6,90,2):
			var pos:=Vector2(x,y)
			if battle.sim.can_build(team,"lab",pos)=="":site=pos;break
		if site!=Vector2.ZERO:break
	check(battle.perform_command("build",{"kind":"lab","pos":site})=="","research facility order sent")
	check(await wait_until(func():return battle.sim.has_building(team,"lab"),15),"research facility built")
	check(await wait_until(func():return battle.sim.credits[team]>=220,12),"mining funds research")
	battle.hud.tab="万象";battle.hud.rebuild_catalog();battle.hud.activate("shock")
	check(await wait_until(func():return "shock" in battle.sim.modules[team],15),"completed army-wide technology replicated")
	battle.select_army();battle.commit_ground_order(Vector2(64,48),"attack_move")
	check(await wait_until(func():
		for e in battle.sim.entities.values():
			if e.team==team and not e.building and e.kind!="miner" and e.pos.distance_to(Vector2(64,48))<18:return true
		return false,18),"armies can advance across map online")
	if role=="guest":
		check(await wait_until(func():return battle.sim.entities.values().any(func(e):return e.team==0),12),"scouted enemy appears in guest snapshot")
		check(battle.sim.entities.values().filter(func(e):return e.team==0).all(func(e):return e.queue.is_empty() and e.target==0),"enemy private orders and production remain hidden")
	check(await wait_until(func():return battle.sim.entities.values().any(func(e):return not e.building and e.hp<e.max_hp),12),"real combat damage reaches peer")
	if native and shot_dir!="":
		battle.focus=Vector2(64,48);battle.update_camera()
		await create_timer(.4,true,false,true).timeout
		root.get_texture().get_image().save_png(shot_dir+"/"+role+"-battle.png")
	if role=="guest":
		await create_timer(2,true,false,true).timeout
		battle.toggle_pause();battle.hud.paused_panel.find_child("Surrender",true,false).pressed.emit()
	check(await wait_until(func():return net.phase=="ended",15),"surrender ends synchronized match")
	check(battle.sim.winner==0,"both peers agree on winning team")
	check(await wait_until(func():return battle.finished and battle.hud.paused_panel.visible),"both peers show result overlay")
	check(not battle.hud.resume_button.visible,"finished match cannot resume")
	if role=="host":await create_timer(.7,true,false,true).timeout
	battle.leave();battle=null
	check(await wait_until(func():return current_scene!=null and current_scene.scene_file_path=="res://scenes/main.tscn"),"leave returns to working main lobby")
	check(net.phase=="offline","return closes network session")
	current_scene.queue_free();await process_frame
	await finish()
