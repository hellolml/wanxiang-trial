extends SceneTree
var room
var host_mode:=false
var success:=false
func _initialize() -> void:call_deferred("run")
func run() -> void:
	room=load("res://meta/room_session.gd").new()
	room.name="NetworkRoom"
	root.add_child(room)
	host_mode="--host" in OS.get_cmdline_user_args()
	room.changed.connect(changed)
	if host_mode:room.host(27983)
	else:room.join("127.0.0.1",27983)
	await create_timer(8).timeout
	print("ROOM_TEST ","host" if host_mode else "client"," success=",success)
	room.leave();room.queue_free();await process_frame
	quit(0 if success else 1)
func changed() -> void:
	if room.members.size()!=2:return
	if host_mode:
		for id in room.members:
			if id!=1 and room.members[id].ready:success=true
	else:
		var id: int=room.multiplayer.get_unique_id()
		if room.members.get(id,{}).get("ready",false):success=true
		else:room.toggle_ready()
