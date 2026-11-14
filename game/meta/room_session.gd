extends Node
signal changed
var members: Dictionary={}
var status:="未连接"
var port:=27180
var deadline:=0.0
func _ready() -> void:
	multiplayer.peer_connected.connect(_connected)
	multiplayer.peer_disconnected.connect(_disconnected)
	multiplayer.connected_to_server.connect(_joined)
	multiplayer.connection_failed.connect(func(): leave("连接失败：检查地址、端口与主机状态"))
	multiplayer.server_disconnected.connect(func(): leave("房主已离开，房间已关闭"))
func host(at_port: int) -> Error:
	leave()
	var peer:=ENetMultiplayerPeer.new()
	var error:=peer.create_server(at_port,3)
	if error!=OK:
		status="创建失败：端口可能被占用"
		changed.emit()
		return error
	multiplayer.multiplayer_peer=peer
	port=at_port
	members={1:{"name":"房主","ready":true}}
	status="局域网房间已创建"
	changed.emit()
	return OK
func join(address: String, at_port: int) -> Error:
	leave()
	var peer:=ENetMultiplayerPeer.new()
	var error:=peer.create_client(address.strip_edges(),at_port)
	if error!=OK:
		status="地址或端口无效"
		changed.emit()
		return error
	multiplayer.multiplayer_peer=peer
	port=at_port
	status="连接中…"
	deadline=Time.get_ticks_msec()/1000.0+10
	changed.emit()
	return OK
func leave(message: String="未连接") -> void:
	if multiplayer.multiplayer_peer:multiplayer.multiplayer_peer.close()
	multiplayer.multiplayer_peer=OfflineMultiplayerPeer.new()
	members.clear()
	deadline=0
	status=message
	changed.emit()
func _process(_delta: float) -> void:
	if deadline>0 and Time.get_ticks_msec()/1000.0>deadline:leave("连接超时：请检查局域网地址")
func _joined() -> void:
	deadline=0
	status="已加入局域网房间"
	changed.emit()
func _connected(id: int) -> void:
	if not multiplayer.is_server():return
	members[id]={"name":"行者 %d" % id,"ready":false}
	publish()
func _disconnected(id: int) -> void:
	if multiplayer.is_server():
		members.erase(id)
		publish()
func publish() -> void:
	changed.emit()
	if members.size()>1:sync_members.rpc(members)
@rpc("authority","call_remote","reliable")
func sync_members(value: Dictionary) -> void:
	members=value
	changed.emit()
@rpc("any_peer","call_remote","reliable")
func set_ready(value: bool) -> void:
	if not multiplayer.is_server():return
	var sender:=multiplayer.get_remote_sender_id()
	if members.has(sender):
		members[sender].ready=value
		publish()
func toggle_ready() -> void:
	var id:=multiplayer.get_unique_id()
	if not members.has(id):return
	if multiplayer.is_server():
		members[id].ready=not members[id].ready
		publish()
	else:set_ready.rpc_id(1,not members[id].ready)
func _exit_tree() -> void:
	if multiplayer.multiplayer_peer:multiplayer.multiplayer_peer.close()
