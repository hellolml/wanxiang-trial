extends SceneTree
## Synthetic full-population server load, without graphics or network transport.
const Sim=preload("res://rts/simulation.gd")
func _initialize() -> void:call_deferred("run")
func stats(values: Array) -> Dictionary:
	values.sort()
	return {"median":values[values.size()/2],"p95":values[int(values.size()*.95)],"max":values[-1]}
func run() -> void:
	var roster: Array=[]
	for i in range(32):roster.append({"squad":i%8,"name":"Player %02d"%i})
	var sim=Sim.new();sim.setup(false,roster)
	for owner in range(32):
		sim.modules[owner]=["water","shock","echo"]
		for i in range(45):sim.spawn("ranger",owner,sim.homes[owner]+Vector2(-16+(i%9)*3,-19+int(i/9)*2))
	sim.recalculate()
	assert(sim.population.all(func(pop):return pop==60))
	var start_entities: int=sim.entities.size()
	for owner in range(32):
		var ids: Array=[]
		for e in sim.entities.values():
			if e.team==owner and not e.building and e.kind!="miner":ids.append(e.id)
		var opponent: int=(owner+1)%8
		var goal: Vector2=sim.homes[owner].lerp(sim.homes[opponent],.6)
		sim.issue(owner,ids,"attack_move",goal)
	var net=root.get_node("RTSNetwork");net.sim=sim
	var ticks: Array=[];var packets: Array=[];var sizes: Array=[]
	for tick in range(240):
		var begin:=Time.get_ticks_usec();sim.tick(.1);ticks.append((Time.get_ticks_usec()-begin)/1000.0)
		if tick%2==0:
			net.wire_cache.clear();net.snapshot_sequence+=1;begin=Time.get_ticks_usec()
			var bytes:=0
			for owner in range(32):bytes+=net.pack_snapshot(owner).size()
			packets.append((Time.get_ticks_usec()-begin)/1000.0);sizes.append(bytes)
	var report: Dictionary={"fixture":"32 players, 60 population each, 1,856 initial entities, moving/attacking with water+shock+echo; CPU only, not a frame rate or WAN test","seconds_simulated":sim.now,"initial_entities":start_entities,"final_entities":sim.entities.size(),"simulation_tick_ms":stats(ticks),"all_32_snapshot_pack_ms":stats(packets),"all_32_snapshot_bytes":stats(sizes),"reactions":sim.reaction_count}
	var file:=FileAccess.open("/Users/mingliaoli/code/wanxiang-trial/work/rts-v024/benchmark32.json",FileAccess.WRITE);file.store_string(JSON.stringify(report,"  "));file.close()
	print("RTS32_BENCHMARK ",JSON.stringify(report));net.sim=null;quit()
