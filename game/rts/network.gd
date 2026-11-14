extends Node
## Persistent ENet session. Only the host advances combat and the economy.
signal changed
signal battle_prepared
signal command_result(sequence: int, reason: String)
const PROTOCOL="wanxiang-rts-0.24-32"
const Orders=preload("res://rts/orders.gd")
const MAX_PLAYERS=32
var capacity:=32
var squad_count:=8
var battle_roster: Array=[]
var auto_scene:=true
var last_heard: Dictionary={}
var disconnected_players: Array=[]
var disconnect_dirty:=false
var command_counts: Dictionary={}
var snapshot_clock:=0.0
var tick_usec_max:=0
var snapshot_usec_max:=0
var sent_bytes:=0
var members: Dictionary={}
var status:="未连接 · 创建房间或输入房主 IP"
var port:=27180
var phase:="offline"
var local_team:=0
var is_host:=false
var match_id:=0
var sim
var result_reason:=""
var deadline:=0.0
var loaded: Dictionary={}
var handshakes: Dictionary={}
var last_seen:=0.0
var ping_clock:=0.0
var latency_ms:=0
var sequence:=0
var snapshot_sequence:=0
var received_sequence:=-1
var last_commands: Dictionary={}
var rate: Dictionary={}
var ore_memory: Dictionary={}
var wire_cache: Dictionary={}
var accumulator:=0.0
var last_snapshot: Dictionary={}
var chunks: Dictionary={}
var event_sequence:=0
var received_event:=0
var last_state_at:=0.0

func _ready() -> void:
	multiplayer.allow_object_decoding=false
	multiplayer.server_relay=false
	multiplayer.peer_connected.connect(_peer_connected)
	multiplayer.peer_disconnected.connect(_peer_disconnected)
	multiplayer.connected_to_server.connect(_connected)
	multiplayer.connection_failed.connect(func():leave("连接失败：检查房主 IP、端口和防火墙"))
	multiplayer.server_disconnected.connect(_server_lost)

func clock() -> float:return Time.get_ticks_msec()/1000.0
func in_battle() -> bool:return phase in ["loading","playing","ended"]
func connected() -> bool:return phase!="offline" and multiplayer.multiplayer_peer.get_connection_status()==MultiplayerPeer.CONNECTION_CONNECTED
func guest_ids() -> Array:
	return members.keys().filter(func(id):return id!=1)

func peer_ready(id: int) -> bool:
	if not connected() or id not in multiplayer.get_peers():return false
	if multiplayer.multiplayer_peer is ENetMultiplayerPeer:
		var peer: ENetPacketPeer=multiplayer.multiplayer_peer.get_peer(id)
		return peer!=null and peer.get_state()==ENetPacketPeer.STATE_CONNECTED
	return false

func guest_id() -> int:
	var ids:=guest_ids();return int(ids[0]) if not ids.is_empty() else 0

func squad_size(squad: int, except_id:=0) -> int:
	var count:=0
	for id in members:
		if id!=except_id and int(members[id].squad)==squad:count+=1
	return count

func free_slot() -> int:
	for slot in range(capacity):
		if not members.values().any(func(member):return member.slot==slot):return slot
	return -1

func available_squad() -> int:
	var chosen:=0
	for squad in range(squad_count):
		if squad_size(squad)<squad_size(chosen):chosen=squad
	return chosen

func choose_squad(squad: int, member_id:=0) -> void:
	if phase!="lobby" or squad<0 or squad>=squad_count:return
	var id:=multiplayer.get_unique_id() if member_id==0 else member_id
	if is_host:_change_squad(id,squad)
	elif id==multiplayer.get_unique_id():request_squad.rpc_id(1,squad)

@rpc("any_peer","call_remote","reliable",0)
func request_squad(squad: int) -> void:
	if is_host:_change_squad(multiplayer.get_remote_sender_id(),squad)

func _change_squad(id: int, squad: int) -> void:
	if phase!="lobby" or not members.has(id) or squad<0 or squad>=squad_count:return
	if squad_size(squad,id)>=ceili(capacity/float(squad_count)):
		status="该队已满，请选择其他队伍";publish_lobby();return
	members[id].squad=squad;members[id].ready=id==1
	status="队伍已调整 · 更换队伍的玩家需要重新准备";publish_lobby()

func host(at_port: int, seats:=32, squads:=8) -> Error:
	leave()
	if at_port<1024 or at_port>65535:return ERR_INVALID_PARAMETER
	var peer:=ENetMultiplayerPeer.new()
	capacity=clampi(seats,2,MAX_PLAYERS);squad_count=clampi(squads,2,capacity)
	var error:=peer.create_server(at_port,MAX_PLAYERS+1,3)
	if error!=OK:
		status="创建失败：端口可能被占用";changed.emit();return error
	multiplayer.multiplayer_peer=peer
	is_host=true;local_team=0;port=at_port;phase="lobby"
	members={1:{"name":"房主 · 玩家 01","ready":true,"team":0,"slot":0,"squad":0}}
	status="房间已创建 · 最多 %d 人 · 等待玩家加入"%capacity;changed.emit()
	return OK

func join(address: String, at_port: int) -> Error:
	leave()
	if address.strip_edges().is_empty() or at_port<1024 or at_port>65535:
		status="请输入有效的 IP 和端口";changed.emit();return ERR_INVALID_PARAMETER
	var peer:=ENetMultiplayerPeer.new()
	var error:=peer.create_client(address.strip_edges(),at_port,3)
	if error!=OK:
		status="地址或端口无效";changed.emit();return error
	multiplayer.multiplayer_peer=peer
	is_host=false;local_team=1;port=at_port;phase="connecting";deadline=clock()+10
	status="连接中…";changed.emit()
	return OK

func leave(message:="未连接 · 创建房间或输入房主 IP") -> void:
	if multiplayer.multiplayer_peer:multiplayer.multiplayer_peer.close()
	multiplayer.multiplayer_peer=OfflineMultiplayerPeer.new()
	phase="offline";battle_roster.clear();last_heard.clear();disconnected_players.clear();members.clear();loaded.clear();handshakes.clear();last_commands.clear();rate.clear()
	sim=null;deadline=0;last_seen=0;ping_clock=0;latency_ms=0;sequence=0;received_sequence=-1
	last_snapshot.clear();chunks.clear();last_state_at=0;result_reason="";status=message;changed.emit()

func _connected() -> void:
	last_seen=clock();register.rpc_id(1,PROTOCOL)

func _peer_connected(id: int) -> void:
	if is_host:handshakes[id]=clock()+8

@rpc("any_peer","call_remote","reliable",0)
func register(version: String) -> void:
	if not is_host:return
	var sender:=multiplayer.get_remote_sender_id()
	if not handshakes.has(sender):return
	handshakes.erase(sender)
	if version!=PROTOCOL:
		_reject(sender,"版本不同：所有玩家都需要 v0.24 或 v0.25 联机版");return
	if phase!="lobby" or members.size()>=capacity:
		_reject(sender,"房间已满或战斗已经开始");return
	var slot:=free_slot()
	members[sender]={"name":"玩家 %02d"%(slot+1),"ready":false,"team":slot,"slot":slot,"squad":available_squad()}
	last_heard[sender]=clock();status="玩家已加入 · %d / %d 人，全部准备后由房主开始"%[members.size(),capacity];publish_lobby()

@rpc("authority","call_remote","reliable",0)
func rejected(reason: String) -> void:leave(reason)

func _reject(id: int, reason: String) -> void:
	rejected.rpc_id(id,reason)
	await get_tree().create_timer(.5).timeout
	if is_host and connected() and not members.has(id) and id in multiplayer.get_peers():multiplayer.multiplayer_peer.disconnect_peer(id)

func publish_lobby() -> void:
	changed.emit()
	for id in guest_ids():
		if peer_ready(id):lobby_state.rpc_id(id,members,status,capacity,squad_count)

@rpc("authority","call_remote","reliable",0)
func lobby_state(value: Dictionary, text: String, seats: int, squads: int) -> void:
	if phase not in ["connecting","lobby"]:return
	members=value;capacity=seats;squad_count=squads;phase="lobby";deadline=0;status=text;last_seen=clock();changed.emit()

func toggle_ready() -> void:
	if phase!="lobby":return
	var id:=multiplayer.get_unique_id()
	if not members.has(id):return
	if is_host:
		members[id].ready=not members[id].ready;publish_lobby()
	else:ready_state.rpc_id(1,not members[id].ready)

@rpc("any_peer","call_remote","reliable",0)
func ready_state(value: bool) -> void:
	var id:=multiplayer.get_remote_sender_id()
	if not is_host or phase!="lobby" or not members.has(id):return
	members[id].ready=value;last_heard[id]=clock();publish_lobby()

func can_start() -> bool:
	if not is_host or phase!="lobby" or members.size()<2:return false
	var squads: Dictionary={}
	for member in members.values():
		if not member.ready:return false
		squads[member.squad]=true
	return squads.size()>=2

func start_match() -> void:
	if not can_start():return
	match_id+=1
	var ids:=members.keys();ids.sort_custom(func(a,b):return members[a].slot<members[b].slot)
	var roster: Array=[];var squad_ids: Array=[]
	for id in ids:
		if members[id].squad not in squad_ids:squad_ids.append(members[id].squad)
	squad_ids.sort()
	for id in ids:
		members[id].team=roster.size()
		roster.append({"peer":id,"name":members[id].name,"squad":members[id].squad,"display_squad":members[id].squad})
	for id in guest_ids():prepare_battle.rpc_id(id,match_id,roster)
	_prepare(match_id,roster)

@rpc("authority","call_remote","reliable",0)
func prepare_battle(epoch: int, roster: Array) -> void:
	if phase=="lobby" and roster.size()>=2 and roster.size()<=MAX_PLAYERS:_prepare(epoch,roster)

func _prepare(epoch: int, roster: Array) -> void:
	match_id=epoch;battle_roster=roster;phase="loading";deadline=clock()+60;last_seen=clock();loaded.clear()
	for index in range(roster.size()):
		if int(roster[index].peer)==multiplayer.get_unique_id():local_team=index
		if members.has(roster[index].peer):members[roster[index].peer].team=index
	sim=null;result_reason="";snapshot_sequence=0;received_sequence=-1;sequence=0
	last_commands.clear();rate.clear();last_snapshot.clear();chunks.clear();ore_memory.clear();accumulator=0
	disconnected_players.clear();disconnect_dirty=false;command_counts.clear();snapshot_clock=0;tick_usec_max=0;snapshot_usec_max=0;sent_bytes=0
	event_sequence=0;received_event=0;last_state_at=0
	for id in guest_ids():last_heard[id]=clock()
	status="等待 %d 位玩家加载战场…"%roster.size();changed.emit()
	battle_prepared.emit()
	if auto_scene:get_tree().change_scene_to_file.call_deferred("res://rts/match.tscn")

func attach(battle_sim) -> void:
	sim=battle_sim;sim.ai_enabled=false
	if phase=="ended":sim.winner=sim.draw_id();return
	if is_host:
		for player in disconnected_players:sim.eliminate_player(player)
		loaded[1]=true;_try_begin()
	else:
		# Never retain setup's omniscient enemy state on a client.
		sim.entities.clear()
		for team in range(sim.player_count):sim.visible[team].fill(0);sim.explored[team].fill(0)
		battle_loaded.rpc_id(1,match_id)

@rpc("any_peer","call_remote","reliable",0)
func battle_loaded(epoch: int) -> void:
	var id:=multiplayer.get_remote_sender_id()
	if not is_host or phase!="loading" or epoch!=match_id or not members.has(id):return
	loaded[id]=true;last_heard[id]=clock();_try_begin()

func _try_begin() -> void:
	if phase!="loading" or sim==null or not loaded.has(1):return
	for id in members:
		if not loaded.has(id):return
	if sim.winner!=-1:_abort("剩余玩家不足两支队伍，本局未开始");return
	phase="playing";deadline=0;status="%d 人对战进行中"%battle_roster.size();last_seen=clock()
	for id in guest_ids():last_heard[id]=clock()
	publish_state(true);changed.emit()

func submit(action: String, data: Dictionary={}) -> String:
	if phase!="playing" or sim==null:return "等待所有玩家进入战场"
	if not is_host and last_state_at>0 and clock()-last_state_at>2:return "战场同步延迟，正在等待房主"
	sequence+=1
	if is_host:return _apply(1,action,data)
	command.rpc_id(1,match_id,sequence,action,data)
	return ""

@rpc("any_peer","call_remote","reliable",0)
func command(epoch: int, number: int, action: String, data: Dictionary) -> void:
	var id:=multiplayer.get_remote_sender_id()
	if not is_host or phase!="playing" or epoch!=match_id or not members.has(id):return
	if number<=int(last_commands.get(id,0)):return
	last_commands[id]=number;last_heard[id]=clock()
	command_counts[members[id].team]=int(command_counts.get(members[id].team,0))+1
	var bucket: Dictionary=rate.get(id,{"at":clock(),"count":0})
	if clock()-bucket.at>=1:bucket={"at":clock(),"count":0}
	bucket.count+=1;rate[id]=bucket
	var reason: String="指令过于频繁，请稍后再试" if bucket.count>40 else _apply(id,action,data)
	command_ack.rpc_id(id,match_id,number,reason)

func _apply(id: int, action: String, data: Dictionary) -> String:
	if not members.has(id) or sim==null:return "未加入对局"
	var team: int=members[id].team
	if sim.eliminated[team]:return "你已淘汰，可继续观看队友战斗"
	if action=="surrender":
		sim.eliminate_player(team)
		result_reason=sim.names[team]+"已认输"
		if sim.winner!=-1:finish(sim.winner,"第 %d 队赢得胜利"%(sim.winner+1))
		else:publish_state(true)
		return ""
	return Orders.execute(sim,team,action,data)

@rpc("authority","call_remote","reliable",0)
func command_ack(epoch: int, number: int, reason: String) -> void:
	if epoch==match_id:command_result.emit(number,reason)

func _process(dt: float) -> void:
	if phase=="offline":return
	if is_host and disconnect_dirty:
		disconnect_dirty=false;_process_departures()
	if not is_host and phase=="playing" and last_state_at>0 and clock()-last_state_at>15:
		_abort("战场同步超时，本局已中断");return
	if deadline>0 and clock()>deadline:
		if in_battle():_abort("战场加载超时，本局已中断")
		else:leave("连接超时：检查 IP、端口以及双方是否使用 v0.24 / v0.25")
		return
	if is_host:
		for id in handshakes.keys():
			if clock()>handshakes[id]:
				multiplayer.multiplayer_peer.disconnect_peer(id);handshakes.erase(id)
	if connected():
		ping_clock-=dt
		if not is_host and members.has(multiplayer.get_unique_id()) and ping_clock<=0:
			ping_clock=1;ping.rpc_id(1,Time.get_ticks_msec())
		if is_host:
			for id in guest_ids():
				if phase!="loading" and clock()-float(last_heard.get(id,clock()))>15:
					_peer_disconnected(id)
					if connected():multiplayer.multiplayer_peer.disconnect_peer(id)
		elif last_seen>0 and phase!="loading" and clock()-last_seen>15:
			_server_lost();return
	if is_host and phase=="playing" and sim!=null:
		accumulator=minf(accumulator+dt,.3)
		while accumulator>=.1:
			var started:=Time.get_ticks_usec()
			sim.tick(.1);accumulator-=.1;snapshot_clock+=.1
			tick_usec_max=maxi(tick_usec_max,Time.get_ticks_usec()-started)
			if sim.winner!=-1:
				finish(sim.winner,"本局平局" if sim.winner==sim.draw_id() else "第 %d 队赢得胜利"%(sim.winner+1));break
			if snapshot_clock>=(.2 if battle_roster.size()>8 else .1):
				snapshot_clock=0;publish_state()

@rpc("any_peer","call_remote","unreliable",2)
func ping(stamp: int) -> void:
	var id:=multiplayer.get_remote_sender_id()
	if is_host and members.has(id):last_heard[id]=clock();pong.rpc_id(id,stamp)

@rpc("authority","call_remote","unreliable",2)
func pong(stamp: int) -> void:
	last_seen=clock();latency_ms=clampi(Time.get_ticks_msec()-stamp,0,9999)

func snapshot(team: int, compact:=false) -> Dictionary:
	var entities: Dictionary={}
	var rows: Array=[]
	for e in sim.entities.values():
		if e.team!=team and not sim.is_visible(team,e.pos):continue
		if compact:
			rows.append([e.id,e.kind,e.team,e.pos,e.hp,e.progress,e.heading,e.shield,[e.queue,e.job,e.rally,e.order,e.destination,e.target,e.ore,e.carry,e.ability] if e.team==team else []])
			continue
		var copy: Dictionary=e.duplicate(true)
		copy.path=PackedVector2Array();copy.path_goal=Vector2.ZERO;copy.repath=0;copy.scan=0
		if e.team!=team:
			copy.queue=[];copy.job=0;copy.order="idle";copy.destination=e.pos;copy.target=0
			copy.rally=e.pos;copy.ore=-1;copy.carry=0;copy.ability=0
		entities[e.id]=copy
	var memory_key: int=sim.alliances[team]
	if not ore_memory.has(memory_key):
		ore_memory[memory_key]=[]
		for rock in sim.ore:ore_memory[memory_key].append({"pos":rock.pos,"max":rock.max,"amount":rock.max})
	for i in range(sim.ore.size()):
		if sim.is_visible(team,sim.ore[i].pos):ore_memory[memory_key][i]=sim.ore[i].duplicate()
	var events: Array=[]
	for event in sim.events:
		if not event.has("serial"):
			event_sequence+=1;event.serial=event_sequence
		if event.type=="research":
			if event.team==team:events.append(event.duplicate())
		elif event.has("pos") and sim.is_visible(team,event.pos):
			var copy: Dictionary=event.duplicate()
			if copy.has("from") and not sim.is_visible(team,copy.from):copy.from=copy.pos
			events.append(copy)
	return {"epoch":match_id,"sequence":snapshot_sequence,"now":sim.now,"winner":sim.winner,"reason":result_reason,"eliminated":sim.eliminated.duplicate(),"entities":rows if compact else entities,"ore":ore_memory[memory_key].duplicate(true),"credits":sim.credits[team],"power":sim.power[team],"population":sim.population[team],"modules":sim.modules[team].duplicate(),"research":sim.research[team].duplicate(),"visible":sim.visible[team].duplicate(),"explored":sim.explored[team].duplicate(),"mined":sim.mined[team],"losses":sim.losses[team],"events":events}

func publish_state(reliable:=false) -> void:
	if not connected() or sim==null:return
	var started:=Time.get_ticks_usec()
	snapshot_sequence+=1;wire_cache.clear()
	for id in guest_ids():
		if not peer_ready(id):continue
		var team: int=members[id].team
		var packet:=pack_snapshot(team)
		sent_bytes+=packet.size()
		if reliable:important_state.rpc_id(id,packet)
		else:
			# Keep datagrams below the ENet MTU; a lost chunk drops only this snapshot.
			var count:=ceili(packet.size()/1000.0)
			for index in range(count):world_chunk.rpc_id(id,match_id,snapshot_sequence,index,count,packet.slice(index*1000,(index+1)*1000))
	snapshot_usec_max=maxi(snapshot_usec_max,Time.get_ticks_usec()-started)

@rpc("authority","call_remote","unreliable",1)
func world_chunk(epoch: int, number: int, index: int, count: int, packet: PackedByteArray) -> void:
	if epoch!=match_id or number<=received_sequence or count<1 or count>256 or index<0 or index>=count or packet.size()>1000:return
	for old in chunks.keys():
		if old<number-2:chunks.erase(old)
	if not chunks.has(number):chunks[number]={}
	chunks[number][index]=packet
	if chunks[number].size()!=count:return
	var joined:=PackedByteArray()
	for i in range(count):joined.append_array(chunks[number][i])
	chunks.erase(number);_receive(joined)

@rpc("authority","call_remote","reliable",0)
func important_state(packet: PackedByteArray) -> void:_receive(packet)

func _receive(packet: PackedByteArray) -> void:
	if not in_battle() or is_host or sim==null or packet.size()>262144:return
	var bytes:=packet.decompress_dynamic(2097152,FileAccess.COMPRESSION_DEFLATE)
	var value: Variant=bytes_to_var(bytes)
	if value is Dictionary and value.has("shared"):
		var common: Variant=bytes_to_var(value.shared.decompress_dynamic(2097152,FileAccess.COMPRESSION_DEFLATE))
		if not common is Dictionary:return
		for row in common.entities:
			if value.private.has(row[0]):row[8]=value.private[row[0]]
		for key in value.economy:common[key]=value.economy[key]
		common.events.append_array(value.research_events)
		common.events.sort_custom(func(a,b):return a.serial<b.serial)
		value=common
	if not value is Dictionary or value.get("epoch",-1)!=match_id or int(value.get("sequence",-1))<=received_sequence:return
	received_sequence=value.sequence;last_seen=clock();last_state_at=last_seen;deadline=0;last_snapshot=value
	if value.entities is Array:value.entities=decode_entities(value.entities)
	sim.entities=value.entities;sim.ore=value.ore;sim.now=value.now;sim.winner=value.winner
	sim.eliminated=value.get("eliminated",sim.eliminated)
	for key in ["credits","power","population","modules","research","visible","explored","mined","losses"]:sim.get(key)[local_team]=value[key]
	for event in value.events:
		if int(event.get("serial",0))>received_event:
			received_event=event.serial;sim.events.append(event)
	result_reason=value.reason
	phase="playing" if sim.winner==-1 else "ended"
	status="%d 人对战进行中"%battle_roster.size() if sim.winner==-1 else result_reason

func finish(winner: int, reason: String) -> void:
	if sim==null:return
	sim.winner=winner;result_reason=reason;phase="ended";deadline=0;status=reason
	if is_host:publish_state(true)
	changed.emit()

func _peer_disconnected(id: int) -> void:
	handshakes.erase(id);last_heard.erase(id)
	if not is_host or not members.has(id):return
	var owner: int=members[id].team
	members.erase(id)
	if in_battle():disconnected_players.append(owner)
	disconnect_dirty=true

func _process_departures() -> void:
	# ENet's peer table has finished changing before we notify remaining peers.
	if in_battle() and sim!=null and sim.winner==-1:
		for owner in disconnected_players:
			if not sim.eliminated[owner]:
				sim.eliminate_player(owner)
				result_reason="%s 已离线，其军团退出战场"%sim.names[owner]
		if sim.winner!=-1:finish(sim.winner,result_reason)
		else:publish_state(true)
		if phase=="loading":_try_begin()
	elif phase=="lobby":status="一位玩家已离开 · %d / %d 人"%[members.size(),capacity];publish_lobby()

func _server_lost() -> void:
	if in_battle():_abort("房主连接中断，本局已结束")
	else:leave("房主已离开，房间已关闭")

func _abort(reason: String) -> void:
	if sim!=null and (sim.winner==-1 or phase=="loading"):finish(sim.draw_id(),reason)
	if sim==null:result_reason=reason
	if is_host and connected():
		for id in guest_ids():match_aborted.rpc_id(id,reason)
	multiplayer.multiplayer_peer.close();multiplayer.multiplayer_peer=OfflineMultiplayerPeer.new()
	members.clear();deadline=0;phase="ended";status=reason;changed.emit()

@rpc("authority","call_remote","reliable",0)
func match_aborted(reason: String) -> void:_abort(reason)

func decode_entities(rows: Array) -> Dictionary:
	var result: Dictionary={}
	var catalog=preload("res://rts/catalog.gd")
	for row in rows:
		var building: bool=catalog.BUILDINGS.has(row[1])
		var def: Dictionary=catalog.BUILDINGS[row[1]] if building else catalog.UNITS[row[1]]
		var e: Dictionary={"id":row[0],"kind":row[1],"team":row[2],"pos":row[3],"hp":row[4],"progress":row[5],"heading":row[6],"shield":row[7],"building":building,"max_hp":float(def.hp),"radius":float(def.radius),"queue":[],"job":0.0,"rally":row[3],"order":"idle","destination":row[3],"target":0,"ore":-1,"carry":0.0,"ability":0.0}
		var private: Array=row[8]
		if not private.is_empty():
			var keys: Array=["queue","job","rally","order","destination","target","ore","carry","ability"]
			for i in range(keys.size()):e[keys[i]]=private[i]
		result[e.id]=e
	return result

func pack_snapshot(team: int) -> PackedByteArray:
	# Shared vision lets allies reuse one compressed world state. Only the small
	# private orders/economy envelope differs for each recipient.
	var squad: int=sim.alliances[team]
	if not wire_cache.has(squad):
		var common:=snapshot(team,true)
		for row in common.entities:row[8]=[]
		for key in ["credits","power","population","modules","research","mined","losses"]:common.erase(key)
		common.events=common.events.filter(func(event):return event.type!="research")
		wire_cache[squad]=var_to_bytes(common).compress(FileAccess.COMPRESSION_DEFLATE)
	var private: Dictionary={}
	for e in sim.entities.values():
		if e.team==team:private[e.id]=[e.queue,e.job,e.rally,e.order,e.destination,e.target,e.ore,e.carry,e.ability]
	var economy: Dictionary={}
	for key in ["credits","power","population","modules","research","mined","losses"]:economy[key]=sim.get(key)[team]
	var research_events: Array=[]
	for event in sim.events:
		if event.type=="research" and event.team==team:research_events.append(event)
	return var_to_bytes({"shared":wire_cache[squad],"private":private,"economy":economy,"research_events":research_events}).compress(FileAccess.COMPRESSION_DEFLATE)
