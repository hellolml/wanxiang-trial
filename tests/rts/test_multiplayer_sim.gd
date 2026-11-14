extends SceneTree
const Sim=preload("res://rts/simulation.gd")
const Orders=preload("res://rts/orders.gd")
var count:=0
var failures: Array[String]=[]
func check(ok: bool, text: String):
	count+=1
	if not ok:failures.append(text);push_error("FAIL: "+text)
func roster(groups:=8) -> Array:
	var result: Array=[]
	for i in range(32):result.append({"squad":i%groups,"name":"玩家 %02d"%(i+1)})
	return result
func first(sim,kind: String,owner: int) -> Dictionary:
	for e in sim.entities.values():
		if e.kind==kind and e.team==owner:return e
	return {}
func _initialize():call_deferred("run")
func run():
	var sim=Sim.new();sim.setup(false,roster())
	check(sim.player_count==32 and sim.entities.size()==416,"32 independent starting armies")
	check(sim.world==Vector2(512,256) and sim.grid_size==Vector2i(256,128),"32-player map and fog dimensions expand")
	var homes: Dictionary={}
	for player in range(32):
		check(sim.credits[player]==900 and sim.population[player]==15,"equal economy for player %d"%player)
		homes[sim.homes[player]]=true
		check(sim.ore[player*3].pos.distance_to(sim.homes[player])<30,"each player has equal local ore")
	check(homes.size()==32,"all players have distinct bases")
	check(sim.allied(0,8) and not sim.allied(0,1),"ownership is separate from alliance")
	check(sim.is_visible(0,sim.homes[8]),"allied bases share vision")
	check(not sim.is_visible(0,sim.homes[1]),"enemy base starts hidden")
	var ally=first(sim,"guard",8);var unit=first(sim,"guard",0)
	check(Orders.execute(sim,0,"order",{"ids":[ally.id],"order":"move","pos":Vector2(50,50)})!="","cannot steal an ally's units")
	ally.pos=unit.pos+Vector2(1,0);sim.update_fog()
	var hp: float=ally.hp;sim.damage(ally,100,0,"test")
	check(ally.hp==hp,"allied damage prevented")
	check(Orders.execute(sim,0,"order",{"ids":[unit.id],"order":"attack","target":ally.id})!="","cannot force attack ally")
	var hero=first(sim,"commander",0);ally.pos=hero.pos+Vector2(1,0)
	sim.ability(0,[hero.id]);check(ally.shield==100,"hero shields allied players")
	# Every player can move and expand; no special-casing for owners 2..31.
	var starts: Dictionary={}
	for player in range(32):
		var guard=first(sim,"guard",player);starts[player]=guard.pos
		check(Orders.execute(sim,player,"order",{"ids":[guard.id],"order":"move","pos":sim.homes[player]+Vector2(23,-12)})=="","player %d can issue movement"%player)
	for i in range(80):sim.tick(.1);sim.events.clear()
	for player in range(32):
		check(first(sim,"guard",player).pos.distance_to(starts[player])>3,"player %d physically moves"%player)
		check(Orders.execute(sim,player,"build",{"kind":"factory","pos":sim.homes[player]+Vector2(19,2)})=="","player %d can build factory"%player)
	for i in range(250):sim.tick(.1);sim.events.clear()
	for player in range(32):
		check(sim.has_building(player,"factory") and sim.mined[player]>0,"player %d construction and harvest complete"%player)
		check(Orders.execute(sim,player,"produce",{"kind":"tank","id":first(sim,"factory",player).id})=="","player %d can produce a tank"%player)
	for i in range(170):sim.tick(.1);sim.events.clear()
	for player in range(32):check(not first(sim,"tank",player).is_empty(),"player %d tank completed"%player)
	# Removing one HQ removes only that player's forces; allies continue.
	sim.eliminate_player(8)
	check(sim.eliminated[8] and not sim.eliminated[0] and sim.winner==-1,"single ally elimination does not end team match")
	check(not sim.entities.values().any(func(e):return e.team==8),"eliminated army does not continue fighting")
	check(Orders.execute(sim,8,"research",{"kind":"shock"})!="","eliminated player cannot spend or command")
	for player in range(32):
		if sim.alliances[player]!=0:sim.eliminate_player(player)
	check(sim.winner==0,"last living alliance wins")
	var ffa=Sim.new();ffa.setup(false,roster(32))
	for player in range(31):ffa.eliminate_player(player)
	check(ffa.winner==31,"player 32 can win free-for-all")
	var teams=Sim.new();teams.setup(false,roster(2))
	check(teams.alliances.count(0)==16 and teams.alliances.count(1)==16,"16 versus 16 configuration")
	for player in range(32):
		if player%2==1:teams.eliminate_player(player)
	check(teams.winner==0,"16 versus 16 winner is alliance")
	print("RTS_MULTIPLAYER_SIM checks=",count," failures=",failures)
	quit(0 if failures.is_empty() else 1)
