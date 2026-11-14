extends SceneTree
const Simulation=preload("res://rts/simulation.gd")
const Orders=preload("res://rts/orders.gd")
var count:=0
var failures: Array[String]=[]
func check(ok: bool, text: String) -> void:
	count+=1
	if not ok:failures.append(text);push_error("FAIL: "+text)
func _initialize() -> void:call_deferred("run")
func run() -> void:
	var sim=Simulation.new();sim.setup();sim.ai_enabled=false
	var source=load("res://rts/network.gd").new();source.sim=sim;source.match_id=18;source.snapshot_sequence=10
	var guest_hq:=14;var guest_guard:=21;var host_guard:=8
	check(sim.entities[guest_hq].team==1 and sim.entities[guest_guard].kind=="guard","fixture identities")
	var hp: float=sim.entities[host_guard].hp
	var credits: float=sim.credits[1]
	check(Orders.execute(sim,1,"order",{"ids":[host_guard],"order":"move","pos":Vector2(50,50)})!="","reject enemy ownership")
	check(Orders.execute(sim,1,"produce",{"id":4,"kind":"guard"})!="","reject enemy production")
	check(Orders.execute(sim,1,"cancel",{"id":4})!="","reject enemy queue cancellation")
	check(Orders.execute(sim,1,"build",{"kind":"relay","pos":Vector2(INF,4)})!="","reject infinite coordinate")
	check(Orders.execute(sim,1,"build",{"kind":"relay","pos":Vector2(-1,4)})!="","reject out-of-map coordinate")
	check(Orders.execute(sim,1,"build",{"kind":"hq","pos":Vector2(20,30)})!="","reject unbuildable headquarters")
	check(Orders.execute(sim,1,"produce",{"id":17,"kind":"invalid"})!="","reject invalid catalog item")
	check(Orders.execute(sim,1,"research",{"kind":"invalid"})!="","reject missing research prerequisites")
	check(Orders.execute(sim,1,"order",{"ids":"bad","order":"move"})!="","reject malformed unit list")
	check(Orders.execute(sim,1,"order",{"ids":[guest_guard],"order":"teleport"})!="","reject unknown order")
	check(Orders.execute(sim,1,"order",{"ids":[guest_guard],"order":"attack","target":host_guard})!="","reject attack on hidden enemy")
	check(Orders.execute(sim,1,"order",{"ids":[guest_guard],"order":"gather","ore":-1})!="","reject invalid ore node")
	check(sim.credits[1]==credits and sim.entities[host_guard].hp==hp,"rejected commands do not alter money or enemy health")
	var own_snapshot: Dictionary=source.snapshot(1)
	check(own_snapshot.entities.size()==13 and own_snapshot.entities.has(guest_hq),"snapshot includes own army only at start")
	check(not own_snapshot.entities.has(1) and not own_snapshot.entities.has(host_guard),"hidden enemies absent from packet")
	check(own_snapshot.credits is float and own_snapshot.visible==sim.visible[1],"snapshot sends one team's economy and fog")
	# Open vision around an enemy production building, but hide its queue and orders.
	sim.entities[guest_guard].pos=Vector2(40,70);sim.update_fog();sim.queue_unit(0,4,"guard")
	sim.entities[host_guard].target=guest_guard
	sim.emit({"type":"shot","team":0,"from":Vector2(1,1),"pos":Vector2(40,70)})
	sim.emit({"type":"research","team":0,"kind":"shock"})
	own_snapshot=source.snapshot(1)
	check(own_snapshot.entities.has(4),"scouted enemy building enters snapshot")
	check(own_snapshot.entities[4].queue.is_empty() and own_snapshot.entities[4].rally==own_snapshot.entities[4].pos,"enemy production and rally are private")
	check(own_snapshot.events.size()==1 and own_snapshot.events[0].from==Vector2(40,70),"VFX cannot disclose unscouted source or enemy research")
	var client=root.get_node("RTSNetwork")
	client.is_host=false;client.local_team=1;client.phase="playing";client.match_id=18;client.sim=Simulation.new();client.sim.setup();client.sim.ai_enabled=false
	var packet:=var_to_bytes(own_snapshot).compress(FileAccess.COMPRESSION_DEFLATE)
	client._receive(packet)
	check(client.received_sequence==10 and client.sim.entities.has(4),"initial snapshot applies")
	var event_count: int=client.sim.events.size()
	client._receive(packet)
	check(client.sim.events.size()==event_count,"duplicate snapshot does not replay VFX")
	# Reordered chunks, a missing chunk and late obsolete snapshots.
	source.snapshot_sequence=12;sim.now=30
	packet=var_to_bytes(source.snapshot(1)).compress(FileAccess.COMPRESSION_DEFLATE)
	var parts:=ceili(packet.size()/1000.0)
	client.world_chunk(18,12,parts-1,parts,packet.slice((parts-1)*1000,parts*1000))
	check(client.received_sequence==10,"partial snapshot leaves prior state intact")
	for i in range(parts-2,-1,-1):client.world_chunk(18,12,i,parts,packet.slice(i*1000,(i+1)*1000))
	check(client.received_sequence==12 and client.sim.now==30,"out-of-order chunks reconstruct latest snapshot")
	check(client.sim.events.size()==event_count,"events are not replayed in consecutive snapshots")
	own_snapshot.sequence=11;own_snapshot.now=1
	client._receive(var_to_bytes(own_snapshot).compress(FileAccess.COMPRESSION_DEFLATE))
	check(client.sim.now==30,"late state cannot rewind simulation")
	own_snapshot.sequence=13;own_snapshot.epoch=17
	client._receive(var_to_bytes(own_snapshot).compress(FileAccess.COMPRESSION_DEFLATE))
	check(client.received_sequence==12,"old match epoch cannot overwrite current match")
	sim.winner=0
	check(Orders.execute(sim,1,"produce",{"id":17,"kind":"guard"})!="","finished match rejects spending")
	source.free();client.leave()
	print("RTS_NETWORK_RULES checks=",count," failures=",failures)
	quit(0 if failures.is_empty() else 1)
