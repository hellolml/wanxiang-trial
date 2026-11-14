extends SceneTree
var net
var role:="host"
var scenario:="guest_drop"
var port:=27985
var count:=0
var failures: Array[String]=[]
func check(ok: bool, text: String) -> void:
	count+=1
	if not ok:failures.append(text);push_error("FAIL: "+text)
func wait_until(condition: Callable, seconds:=10.0) -> bool:
	var deadline:=Time.get_ticks_msec()+int(seconds*1000)
	while Time.get_ticks_msec()<deadline:
		if condition.call():return true
		await create_timer(.04).timeout
	return condition.call()
func finish() -> void:
	net.leave()
	if current_scene:current_scene.queue_free()
	await process_frame;await process_frame
	print("RTS_NETWORK_EDGE scenario=",scenario," role=",role," checks=",count," failures=",failures)
	quit(0 if failures.is_empty() else 1)
func _initialize() -> void:call_deferred("run")
func run() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--role="):role=arg.get_slice("=",1)
		if arg.begins_with("--scenario="):scenario=arg.get_slice("=",1)
		if arg.begins_with("--port="):port=int(arg.get_slice("=",1))
	net=root.get_node("RTSNetwork")
	if scenario=="unreachable":
		net.join("127.0.0.1",port)
		check(await wait_until(func():return net.phase=="offline",12),"unreachable host exits connecting state")
		check("超时" in net.status or "失败" in net.status,"connection error shown")
		await finish();return
	if role=="host":
		check(net.host(port,2,2)==OK,"server opens port")
		print("HOST_READY")
		if scenario=="version":
			await create_timer(3).timeout
			check(net.phase=="lobby" and net.members.size()==1,"version mismatch does not occupy a seat")
			check(not net.can_start(),"mismatched client cannot start battle")
		elif scenario=="full":
			check(await wait_until(func():return net.members.size()==2),"first guest occupies seat")
			await create_timer(4).timeout
			check(net.members.size()==2 and net.phase=="lobby","third peer does not disturb room")
		else:
			check(await wait_until(func():return net.can_start()),"guest ready")
			net.start_match()
			check(await wait_until(func():return net.phase=="playing",15),"battle starts")
			if scenario=="host_drop":
				await create_timer(.6).timeout
				net.leave()
			elif scenario=="load_timeout":
				# Exercise the deadline branch after both peers have rendered the initial state.
				await create_timer(.7).timeout
				net.phase="loading";net.deadline=net.clock()+.1
				check(await wait_until(func():return net.phase=="ended"),"loading deadline aborts cleanly")
				check(current_scene.sim.winner==2,"loading timeout gives interrupted result")
			else:
				check(await wait_until(func():return net.phase=="ended"),"guest disconnect ends host battle")
				check(current_scene.sim.winner==0,"remaining player wins on guest disconnect")
				check("离线" in net.result_reason,"disconnect reason reaches result")
				current_scene.leave()
				check(await wait_until(func():return current_scene!=null and current_scene.scene_file_path=="res://scenes/main.tscn"),"can leave disconnected match")
				check(net.host(port,2,2)==OK,"can create a new room on same port")
	elif scenario=="version":
		net.multiplayer.connected_to_server.disconnect(net._connected)
		net.multiplayer.connected_to_server.connect(func():net.register.rpc_id(1,"older-version"))
		net.join("127.0.0.1",port)
		check(await wait_until(func():return net.phase=="offline"),"mismatched protocol rejected")
		check("版本不同" in net.status,"version mismatch explanation retained")
	elif scenario=="full":
		net.join("127.0.0.1",port)
		if role=="extra":
			check(await wait_until(func():return net.phase=="offline"),"third player rejected")
			check("房间已满" in net.status,"full-room explanation shown")
		else:
			check(await wait_until(func():return net.members.size()==2),"first guest joins")
			print("GUEST_READY")
			await create_timer(3).timeout
			check(net.phase=="lobby" and net.members.size()==2,"first guest stays connected")
			await create_timer(2).timeout
	else:
		net.join("127.0.0.1",port)
		check(await wait_until(func():return net.members.size()==2),"guest joins")
		net.toggle_ready()
		check(await wait_until(func():return net.phase=="playing",15),"guest loads battle")
		if scenario=="guest_drop":
			await create_timer(.6).timeout
			net.leave()
		else:
			check(await wait_until(func():return net.phase=="ended"),"server loss produces result instead of frozen battle")
			check(current_scene.sim.winner==2,"server loss reported as interruption")
			check(await wait_until(func():return current_scene.finished),"interrupted battle shows exit menu")
	await finish()
