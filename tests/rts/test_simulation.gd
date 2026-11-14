extends SceneTree
const Sim=preload("res://rts/simulation.gd")
const C=preload("res://rts/catalog.gd")
var count:=0
var failures: Array[String]=[]
func check(ok: bool, label: String) -> void:
	count+=1
	if not ok:failures.append(label);push_error(label)
func fresh():
	var sim=Sim.new();sim.setup();sim.ai_enabled=false;return sim
func advance(sim, seconds: float) -> void:
	for i in range(ceili(seconds*10)):sim.tick(.1)
func first(sim, kind: String, team:=0) -> Dictionary:
	for e in sim.entities.values():
		if e.kind==kind and e.team==team:return e
	return {}
func _initialize() -> void:call_deferred("run")
func run() -> void:
	var sim=fresh()
	check(sim.credits[0]==sim.credits[1] and sim.population[0]==sim.population[1],"equal starting economy and population")
	for kind in C.UNIT_ORDER:
		var counts: Array=[0,0]
		for e in sim.entities.values():
			if e.kind==kind:counts[e.team]+=1
		check(counts[0]==counts[1],"equal initial "+kind)
	check(not sim.is_visible(0,Vector2(108,26)),"enemy base hidden by fog")
	var miner=first(sim,"miner")
	check(miner.order=="gather","miners begin with harvesting orders")
	var initial_ore: float=sim.ore[0].amount
	advance(sim,60)
	check(sim.mined[0]>600 and sim.mined[1]>600,"both economies physically harvest and deliver")
	check(sim.ore[0].amount<initial_ore,"ore is finite")
	check(is_equal_approx(sim.credits[0],900+sim.mined[0]),"resource balance equals deposited cargo")
	var credits_before: float=sim.credits[0]
	check(sim.build(0,"factory",Vector2(64,34))!="","cannot build in river or fog")
	check(sim.credits[0]==credits_before,"invalid placement does not spend resources")
	check(sim.build(0,"factory",Vector2(20,70))!="","cannot overlap an existing building")
	check(sim.build(0,"lab",Vector2(39,72))!="","prerequisites enforced")
	var p:=Vector2(39,72)
	check(sim.build(0,"factory",p)=="","factory placed in friendly territory")
	var factory=first(sim,"factory")
	check(sim.credits[0]==credits_before-C.BUILDINGS.factory.cost,"valid construction charged once")
	check(sim.queue_unit(0,factory.id,"tank")!="","unfinished factory cannot produce")
	advance(sim,25)
	check(factory.progress>=1,"construction finishes over time")
	check(sim.queue_unit(0,factory.id,"tank")=="","finished factory produces tank")
	check(sim.queue_unit(0,factory.id,"siege")=="","queue accepts another unit")
	advance(sim,2)
	var front_progress: float=factory.job
	var refund_before: float=sim.credits[0]
	check(sim.cancel_queue(0,factory.id),"cancel last queue entry")
	check(factory.queue==["tank"] and factory.job==front_progress,"cancel does not reset front item")
	check(sim.credits[0]==refund_before+C.UNITS.siege.cost,"queue refund is exact")
	advance(sim,16)
	check(not first(sim,"tank").is_empty(),"production creates physical unit")
	check(sim.population[0]<=C.POP_CAP,"population stays within cap")
	var barracks=first(sim,"barracks")
	check(sim.queue_unit(0,barracks.id,"commander")!="","unique hero rule")
	check(sim.queue_unit(1,barracks.id,"guard")!="","cannot use enemy production")
	var fighter=first(sim,"ranger")
	sim.issue(0,[fighter.id],"attack",Vector2(108,26),first(sim,"hq",1).id)
	check(fighter.order!="attack","cannot order attack on unseen enemy")
	# Long move across the river must cross a bridge, never water or buildings.
	fighter.pos=Vector2(45,34);sim.issue(0,[fighter.id],"move",Vector2(86,34))
	var entered_water:=false
	for i in range(300):
		sim.tick(.1)
		if Sim.terrain_blocked(fighter.pos):entered_water=true
	check(not entered_water,"pathing never crosses impassable river")
	check(fighter.pos.distance_to(Vector2(86,34))<3,"route reaches opposite bank through bridge")
	# Power shortage changes actual production throughput.
	var powered_sim=fresh();var low=fresh()
	var b1=first(powered_sim,"barracks");var b2=first(low,"barracks")
	low.spawn("factory",0,Vector2(38,76),true);low.spawn("lab",0,Vector2(39,62),true)
	low.spawn("turret",0,Vector2(26,55),true)
	var relay=first(low,"relay");low.damage(relay,10000,1,"test");low.recalculate()
	check(not low.powered(0),"losing power plant causes real shortage")
	powered_sim.queue_unit(0,b1.id,"guard");low.queue_unit(0,b2.id,"guard")
	advance(powered_sim,2);advance(low,2)
	check(absf(b2.job/b1.job-.35)<.001,"shortage slows production to 35 percent")
	# Research must complete, requires lab, consumes a slot and money.
	var tech=fresh()
	check(tech.start_research(0,"water")!="","research unavailable without lab")
	tech.spawn("lab",0,Vector2(38,76),true)
	check(tech.start_research(0,"water")=="","research starts with lab")
	check(tech.start_research(0,"shock")!="","no concurrent research")
	advance(tech,16)
	check("water" in tech.modules[0],"tech granted only after research time")
	check(tech.start_research(0,"water")!="","no duplicate modules")
	tech.start_research(0,"shock");advance(tech,16)
	tech.start_research(0,"echo");advance(tech,16)
	check(tech.modules[0].size()==3 and tech.start_research(0,"split")!="","three module slots are enforced")
	# Element interactions alter real enemy HP and crowd control, bounded secondary queue.
	var reaction=fresh();reaction.modules[0]=["water","shock","echo"]
	var attacker=first(reaction,"ranger");attacker.pos=Vector2(45,48)
	var enemy=reaction.spawn("tank",1,Vector2(50,48));var second=reaction.spawn("tank",1,Vector2(52,49))
	reaction.update_fog();var second_hp: float=second.hp
	reaction.strike(attacker,enemy)
	check(second.hp<second_hp,"wet plus shock chains to another enemy")
	check(reaction.pending.size()==1,"one direct hit schedules one echo")
	var before_echo: float=enemy.hp
	attacker.order="stop";attacker.cooldown=10;enemy.order="stop";enemy.cooldown=10;second.cooldown=10
	advance(reaction,.7)
	check(enemy.hp<before_echo,"delayed echo causes actual damage")
	check(reaction.pending.is_empty(),"echo does not recursively schedule echoes")
	reaction.modules[0]=["water","frost"]
	reaction.strike(attacker,enemy)
	check(enemy.freeze>reaction.now,"wet frost freezes target")
	var frozen_pos: Vector2=enemy.pos;reaction.move(enemy,Vector2(80,48),.5)
	check(enemy.pos==frozen_pos,"frozen units cannot move")
	reaction.modules[0]=["ember","frost"];enemy.reaction=0;enemy.freeze=0
	var count_before: int=reaction.reaction_count
	reaction.strike(attacker,enemy)
	check(reaction.reaction_count>count_before and enemy.burn>reaction.now,"ice fire thermal reaction and ongoing burn")
	reaction.modules[0]=["water","frost","ember"];enemy.reaction=0
	count_before=reaction.reaction_count
	reaction.strike(attacker,enemy)
	check(reaction.reaction_count>count_before and enemy.cold==0,"triple water ice fire resolves thermal priority without suppressing reactions")
	var commander=first(reaction,"commander");attacker.pos=commander.pos+Vector2(2,0)
	check(reaction.ability(0,[commander.id]) and attacker.shield==100,"commander shields nearby friendly units")
	check(not reaction.ability(0,[commander.id]),"ability cooldown prevents repeated casts")
	advance(reaction,9)
	check(attacker.shield==0,"shield expires")
	# Population reservations prevent overproduction; zero funds cannot produce/build/research.
	var capped=fresh();capped.credits[0]=99999
	for i in range(15):capped.spawn("tank",0,Vector2(25+i,52))
	capped.recalculate()
	check(capped.queue_unit(0,first(capped,"barracks").id,"commander")!="","population/hero restrictions cannot be bypassed")
	capped.credits[0]=0
	check(capped.queue_unit(0,first(capped,"barracks").id,"ranger")!="","no free units without resources")
	# Victory is from destroyed HQ, and prevents further simulation/orders.
	var victory=fresh();victory.damage(first(victory,"hq",1),99999,0,"direct");victory.tick(.1)
	check(victory.winner==0,"destroying opponent HQ wins")
	var final_time: float=victory.now;victory.tick(1)
	check(victory.now==final_time,"simulation stops after outcome")
	var defeat=fresh();defeat.damage(first(defeat,"hq"),99999,1,"direct");defeat.tick(.1)
	check(defeat.winner==1,"losing own HQ loses")
	var draw=fresh();draw.damage(first(draw,"hq"),99999,1,"direct");draw.damage(first(draw,"hq",1),99999,0,"direct");draw.tick(.1)
	check(draw.winner==2,"simultaneous HQ destruction is a draw")
	# Real AI economy and attack: no scripted free spawn or special damage is used.
	var ai=Sim.new();ai.setup()
	advance(ai,200)
	check(ai.raids>=2 or (ai.raids>=1 and ai.winner==1),"AI raids repeatedly or wins during its first raid")
	check(ai.mined[1]>1000 and ai.credits[1]>=0,"AI funds its development through deposits")
	check(ai.has_building(1,"factory"),"AI expands its own base")
	var advanced:=false
	for e in ai.entities.values():
		if e.team==1 and not e.building and e.kind!="miner" and e.pos.x<70:advanced=true
	check(advanced or ai.winner==1,"AI army crosses river and advances")
	print("RTS_SIMULATION checks=",count," failures=",failures)
	quit(0 if failures.is_empty() else 1)
