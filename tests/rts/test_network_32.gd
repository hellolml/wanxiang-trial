extends SceneTree
const Sim=preload("res://rts/simulation.gd")
var net
var role:="guest"
var index:=0
var port:=27990
var count:=0
var failures: Array[String]=[]
var replies: Array=[]
var owner:=0
var started:=0.0
var output:=""
var shots:=""
var native:=false
func check(ok: bool,text: String) -> void:
	count+=1
	if not ok:failures.append(text);push_error("FAIL: "+text)
func wait_until(condition: Callable,seconds:=25.0) -> bool:
	var until:=Time.get_ticks_msec()+int(seconds*1000)
	while Time.get_ticks_msec()<until:
		if condition.call():return true
		await create_timer(.08,true,false,true).timeout
	return condition.call()
func first(kind: String,who: int) -> int:
	for e in net.sim.entities.values():
		if e.team==who and e.kind==kind:return e.id
	return 0
func quantity(kind: String,who: int) -> int:
	var total:=0
	for e in net.sim.entities.values():
		if e.team==who and e.kind==kind:total+=1
	return total
func loaded() -> void:
	var sim=Sim.new();sim.setup(false,net.battle_roster);net.attach(sim)
func finish() -> void:
	var report: Dictionary={"role":role,"index":index,"owner":owner,"checks":count,"failures":failures}
	if net.sim!=null:
		report.entities=net.sim.entities.size();report.simulated_seconds=net.sim.now
		if role=="host":
			report.tick_ms_max=net.tick_usec_max/1000.0;report.snapshot_ms_max=net.snapshot_usec_max/1000.0
			report.commands=net.command_counts;report.members=net.members.size();report.sent_bytes=net.sent_bytes;report.battle_wall_seconds=net.clock()-started
	if output!="":
		var f:=FileAccess.open(output,FileAccess.WRITE);f.store_string(JSON.stringify(report,"  "));f.close()
	print("RTS_NETWORK_32 ",JSON.stringify(report))
	net.leave();
	if current_scene:current_scene.queue_free()
	await process_frame;await process_frame;quit(0 if failures.is_empty() else 1)
func _initialize():call_deferred("run")
func run():
	root.set_meta("legacy_rts_entry",true) # This suite verifies the preserved Godot RTS.
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--role="):role=arg.get_slice("=",1)
		if arg.begins_with("--index="):index=int(arg.get_slice("=",1))
		if arg.begins_with("--port="):port=int(arg.get_slice("=",1))
		if arg.begins_with("--output="):output=arg.trim_prefix("--output=")
		if arg.begins_with("--shots="):shots=arg.trim_prefix("--shots=")
	Engine.max_fps=60 if role=="host" else 20;Engine.physics_ticks_per_second=20
	native=DisplayServer.get_name()!="headless"
	net=root.get_node("RTSNetwork");net.auto_scene=native
	if not native:net.battle_prepared.connect(loaded)
	else:
		var arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena
		await process_frame;await process_frame;arena.hub.rooms()
	net.command_result.connect(func(_sequence,reason):
		replies.append(reason)
		if reason!="":print("ACK ",owner," ",reason))
	if role=="host":
		check(net.host(port)==OK and net.capacity==32,"default room really has 32 seats")
		print("HOST_READY")
		check(await wait_until(func():return net.members.size()==32 and net.can_start(),70),"31 independent clients join and ready")
		if net.members.size()!=32:await finish();return
		var squads: Dictionary={};var slots: Dictionary={}
		for member in net.members.values():squads[member.squad]=int(squads.get(member.squad,0))+1;slots[member.slot]=true
		check(squads.size()==8 and squads.values().all(func(n):return n==4),"all eight teams contain four players")
		check(slots.size()==32,"all 32 slots are unique")
		print("HOST_FULL")
		await create_timer(3,true,false,true).timeout
		check(net.members.size()==32,"33rd connection cannot displace a player")
		if native:
			check(current_scene.hub.room_cards.size()==32 and not current_scene.hub.room_start.disabled,"native room displays 32 players and enables start")
			DisplayServer.window_move_to_foreground();await create_timer(.3,true,false,true).timeout;RenderingServer.force_draw()
			root.get_texture().get_image().save_png(shots+"/32-player-room.png")
		net.start_match()
	else:
		net.join("127.0.0.1",port)
		if role=="extra":
			check(await wait_until(func():return net.phase=="offline",15),"33rd player is rejected")
			check("房间已满" in net.status,"33rd player receives full-room explanation")
			await finish();return
		check(await wait_until(func():return net.phase=="lobby" and net.members.has(net.multiplayer.get_unique_id()),25),"client admitted")
		if net.phase!="lobby":await finish();return
		net.toggle_ready()
	check(await wait_until(func():return net.phase=="playing",80),"all 32 cross the load barrier")
	if net.phase!="playing":await finish();return
	owner=net.local_team;started=net.clock()
	if role=="host":Engine.time_scale=2
	check(net.sim.player_count==32 and net.battle_roster.size()==32,"battle roster contains 32 players")
	check(net.sim.world==Vector2(512,256),"expanded battlefield reaches client")
	var own_hq:=first("hq",owner);var ally: int=(owner+8)%32
	check(own_hq>0 and first("hq",ally)>0,"own and allied headquarters are synchronized")
	check(net.sim.is_visible(owner,net.sim.homes[ally]),"allied shared vision reaches client")
	if role!="host":check(net.sim.entities.values().all(func(e):return net.sim.allied(e.team,owner)),"unscouted opponents are absent")
	var guard:=first("guard",owner);var start_pos: Vector2=net.sim.entities[guard].pos
	var goal: Vector2=net.sim.homes[owner]+Vector2(23,-12)
	check(net.submit("order",{"ids":[guard],"order":"move","pos":goal})=="","client sends owned movement")
	check(net.submit("ability",{"ids":[first("commander",owner)]})=="","client sends hero ability")
	check(net.submit("produce",{"id":first("barracks",owner),"kind":"guard"})=="","client queues production")
	check(net.submit("build",{"kind":"factory","pos":net.sim.homes[owner]+Vector2(19,2)})=="","client places a factory")
	check(await wait_until(func():return net.sim.entities.has(guard) and net.sim.entities[guard].pos.distance_to(start_pos)>3,12),"client's army physically moves")
	var rejected: String=net.submit("order",{"ids":[first("hq",ally)],"order":"move","pos":goal})
	check(rejected=="只能指挥自己的单位" if role=="host" else await wait_until(func():return "只能指挥自己的单位" in replies,6),"shared vision does not grant allied unit ownership")
	check(await wait_until(func():return quantity("guard",owner)==4,12),"client receives completed production")
	check(await wait_until(func():return net.sim.has_building(owner,"factory"),20),"client receives completed construction")
	check(net.sim.mined[owner]>0,"client receives real mining income")
	check(net.sim.credits[owner]>=0,"client economy remains valid")
	# Everyone orders one fighter toward the nearest opponent and receives the same battle.
	var enemy:=-1;var distance:=INF
	for other in range(32):
		if net.sim.allied(owner,other):continue
		var d: float=net.sim.homes[owner].distance_to(net.sim.homes[other])
		if d<distance:enemy=other;distance=d
	var target: Vector2=net.sim.homes[owner].lerp(net.sim.homes[enemy],.6)
	net.submit("order",{"ids":[guard],"order":"attack_move","pos":target})
	if role=="host":
		check(await wait_until(func():return net.sim.eliminated[31],30),"one dropped peer is eliminated individually")
		check(net.sim.winner==-1 and not net.sim.eliminated[0],"one dropout does not end the 32-player match")
		check(await wait_until(func():return net.members.size()==31,3),"remaining 31 players stay in session")
		if native:
			check(current_scene.sim==net.sim and current_scene.sim.player_count==32,"native battlefield renders authoritative 32-player state")
			current_scene.hud.toggle_roster();await create_timer(.3,true,false,true).timeout;RenderingServer.force_draw()
			check(current_scene.hud.roster_labels.size()==32,"native scoreboard has all 32 players")
			root.get_texture().get_image().save_png(shots+"/32-player-scoreboard.png")
			current_scene.hud.toggle_roster();current_scene.focus=net.sim.homes[0]+Vector2(0,25);current_scene.update_camera()
			await create_timer(.3,true,false,true).timeout;RenderingServer.force_draw()
			root.get_texture().get_image().save_png(shots+"/32-player-battle.png")
	elif owner==31:
		check(await wait_until(func():return net.sim.now>=50,30),"last seat can stay in full game")
		await finish();return
	else:
		check(await wait_until(func():return net.sim.now>=55,30),"client continues after another peer drops")
		check(net.sim.eliminated[31] and net.phase=="playing","dropout replicated without ending battle")
	if net.sim.alliances[owner]!=0:
		check(await wait_until(func():return net.sim.now>=70,20),"losing teams reach surrender checkpoint")
		net.submit("surrender")
	check(await wait_until(func():return net.phase=="ended",30),"all remaining clients receive final result")
	check(net.sim.winner==0,"all clients agree on victorious alliance")
	if role=="host":await create_timer(1,true,false,true).timeout
	await finish()
