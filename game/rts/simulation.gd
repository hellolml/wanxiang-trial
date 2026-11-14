extends RefCounted
const C = preload("res://rts/catalog.gd")
var entities: Dictionary = {}
var ore: Array = []
var credits: Array = [900.0, 900.0]
var modules: Array = [[], []]
var research: Array = [{}, {}]
var power: Array = [Vector2.ZERO, Vector2.ZERO]
var population: Array = [0, 0]
var visible: Array = [PackedByteArray(), PackedByteArray()]
var explored: Array = [PackedByteArray(), PackedByteArray()]
var events: Array = []
var pending: Array = []
var now := 0.0
var winner := -1
var next_id := 1
var nav := AStarGrid2D.new()
var fog_clock := 0.0
var ai_clock := 0.0
var raid_clock := 70.0
var raids := 0
var ai_enabled := true
var practice := false
var reaction_count := 0
var mined: Array = [0.0, 0.0]
var losses: Array = [0, 0]
var rng := RandomNumberGenerator.new()
# Entity.team remains the owning player; alliances describe friendly squads.
var player_count:=2
var alliances: Array=[0,1]
var names: Array=["玩家 1","玩家 2"]
var eliminated: Array=[false,false]
var homes: Array=[Vector2(20,70),Vector2(108,26)]
var world:=C.WORLD
var grid_size:=Vector2i(64,48)
var spatial: Dictionary={}
var spatial_active:=false
var path_budget:=32
var building_counts: Array=[]
var depots: Array=[]


func setup(easy := false, players: Array=[]) -> void:
	practice=easy;raid_clock=150.0 if easy else 85.0;rng.seed=22017
	entities.clear();ore.clear();events.clear();pending.clear();next_id=1;now=0;winner=-1
	player_count=maxi(2,players.size());ai_enabled=players.is_empty()
	alliances.clear();names.clear();eliminated.clear();homes.clear()
	credits.clear();modules.clear();research.clear();power.clear();population.clear()
	visible.clear();explored.clear();mined.clear();losses.clear()
	for i in range(player_count):
		alliances.append(int(players[i].get("squad",i)) if i<players.size() else i)
		names.append(str(players[i].get("name","玩家 %d"%(i+1))) if i<players.size() else "玩家 %d"%(i+1))
		eliminated.append(false);homes.append(Vector2.ZERO)
		credits.append(900.0);modules.append([]);research.append({});power.append(Vector2.ZERO);population.append(0)
		visible.append(PackedByteArray());explored.append(PackedByteArray());mined.append(0.0);losses.append(0)
	world=C.WORLD
	if player_count>2:
		var columns:=2 if player_count<=4 else 4 if player_count<=16 else 8
		world=Vector2(columns*64,maxi(2,ceili(player_count/float(columns)))*64)
		var order: Array=range(player_count)
		order.sort_custom(func(a,b):return alliances[a]<alliances[b] if alliances[a]!=alliances[b] else a<b)
		for index in range(order.size()):homes[order[index]]=Vector2(index%columns*64+32,int(index/columns)*64+30)
	else:homes=[Vector2(20,70),Vector2(108,26)]
	grid_size=Vector2i(world/C.CELL)
	nav.region=Rect2i(Vector2i.ZERO,grid_size);nav.cell_size=Vector2.ONE*C.CELL;nav.offset=Vector2.ONE
	nav.diagonal_mode=AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES;nav.update()
	for x in range(grid_size.x):
		for y in range(grid_size.y):nav.set_point_solid(Vector2i(x,y),blocked(Vector2(x*2+1,y*2+1)))
	for side in range(player_count):
		visible[side].resize(grid_size.x*grid_size.y);visible[side].fill(0)
		explored[side].resize(grid_size.x*grid_size.y);explored[side].fill(0)
	if player_count==2:
		for p in [Vector2(10,86),Vector2(37,83),Vector2(17,40),Vector2(49,49),Vector2(118,10),Vector2(91,13),Vector2(111,56),Vector2(79,47)]:ore.append({"pos":p,"amount":6000.0,"max":6000.0})
	else:
		for p in homes:
			for offset in [Vector2(-16,22),Vector2(17,22),Vector2(0,-23)]:ore.append({"pos":p+offset,"amount":6000.0,"max":6000.0})
	for team in range(player_count):
		var p: Vector2=homes[team]
		var flip: float=-1.0 if player_count==2 and team==1 else 1.0
		spawn("hq",team,p,true);spawn("relay",team,p+Vector2(-9,-5)*flip,true)
		spawn("refinery",team,p+Vector2(0,10)*flip,true);spawn("barracks",team,p+Vector2(10,0)*flip,true)
		for i in range(3):
			var e:=spawn("miner",team,p+Vector2(-6+i*3,6)*flip)
			e.ore=team*(4 if player_count==2 else 3);e.order="gather"
		for i in range(3):spawn("guard",team,p+Vector2(8+i*2,-7)*flip)
		for i in range(2):spawn("ranger",team,p+Vector2(8+i*2,-10)*flip)
		spawn("commander",team,p+Vector2(4,-6)*flip)
	recalculate();update_fog()

func allied(a: int, b: int) -> bool:
	return a>=0 and b>=0 and a<player_count and b<player_count and alliances[a]==alliances[b]

func draw_id() -> int:return maxi(player_count,int(alliances.max())+1)

func home_focus(player: int) -> Vector2:
	if player_count==2:return Vector2(32,68) if player==0 else Vector2(96,28)
	return homes[player]+Vector2(7,0)

func blocked(p: Vector2) -> bool:
	if player_count==2:return terrain_blocked(p)
	return p.x<2 or p.y<2 or p.x>world.x-2 or p.y>world.y-2

func eliminate_player(player: int) -> void:
	if player<0 or player>=player_count or eliminated[player]:return
	eliminated[player]=true;research[player]={}
	for e in entities.values():
		if e.team!=player:continue
		if e.building:block_building(e,false)
		entities.erase(e.id)
	recalculate();update_fog();check_victory()

func check_victory() -> void:
	var hq: Array=[];hq.resize(player_count);hq.fill(false)
	for e in entities.values():
		if e.kind=="hq":hq[e.team]=true
	var alive: Dictionary={}
	for player in range(player_count):
		if not hq[player] and not eliminated[player]:
			eliminated[player]=true;research[player]={}
			for e in entities.values():
				if e.team==player:
					if e.building:block_building(e,false)
					entities.erase(e.id)
		if not eliminated[player]:alive[alliances[player]]=true
	if alive.size()==1:winner=int(alive.keys()[0])
	elif alive.is_empty():winner=draw_id()

func rebuild_spatial() -> void:
	spatial.clear()
	for e in entities.values():
		var key:=Vector2i(floori(e.pos.x/12),floori(e.pos.y/12))
		if not spatial.has(key):spatial[key]=[]
		spatial[key].append(e)

func nearby(pos: Vector2, radius: float) -> Array:
	if not spatial_active:return entities.values()
	var result: Array=[]
	for x in range(floori((pos.x-radius)/12),floori((pos.x+radius)/12)+1):
		for y in range(floori((pos.y-radius)/12),floori((pos.y+radius)/12)+1):
			for e in spatial.get(Vector2i(x,y),[]):
				if entities.has(e.id):result.append(e)
	return result

static func terrain_blocked(p: Vector2) -> bool:
	if p.x < 2 or p.y < 2 or p.x > 126 or p.y > 94: return true
	if p.x > 60 and p.x < 68:
		return not (absf(p.y-20)<8 or absf(p.y-48)<8 or absf(p.y-76)<8)
	return false

func definition(e: Dictionary) -> Dictionary:
	return C.BUILDINGS[e.kind] if e.building else C.UNITS[e.kind]

func cell(p: Vector2) -> Vector2i:
	return Vector2i(clampi(int(p.x/2),0,grid_size.x-1),clampi(int(p.y/2),0,grid_size.y-1))

func free_position(p: Vector2, around := 8) -> Vector2:
	var c := cell(p)
	if not nav.is_point_solid(c): return p.clamp(Vector2(2,2),world-Vector2(2,2))
	for r in range(1, around+1):
		for x in range(-r,r+1):
			for y in range(-r,r+1):
				if abs(x)!=r and abs(y)!=r: continue
				var q := c + Vector2i(x,y)
				if nav.is_in_boundsv(q) and not nav.is_point_solid(q): return nav.get_point_position(q)
	return p

func spawn(kind: String, team: int, pos: Vector2, complete := false) -> Dictionary:
	var building: bool = C.BUILDINGS.has(kind)
	var d: Dictionary = C.BUILDINGS[kind] if building else C.UNITS[kind]
	if not building: pos = free_position(pos)
	var e := {"id":next_id,"kind":kind,"team":team,"pos":pos,"building":building,"hp":float(d.hp) if complete or not building else float(d.hp)*.1,"max_hp":float(d.hp),"radius":float(d.radius),"progress":1.0 if complete or not building else 0.0,"queue":[],"job":0.0,"rally":free_position(pos+Vector2(0,6)),"order":"idle","destination":pos,"target":0,"path":PackedVector2Array(),"path_goal":Vector2(-100,-100),"repath":0.0,"scan":float(next_id%6)*.1,"cooldown":0.0,"ore":-1,"carry":0.0,"shield":0.0,"shield_until":0.0,"ability":0.0,"wet":0.0,"cold":0.0,"freeze":0.0,"burn":0.0,"burn_team":-1,"reaction":0.0,"heading":0.0}
	next_id += 1
	entities[e.id] = e
	if building: block_building(e,true)
	return e

func block_building(e: Dictionary, blocked: bool) -> void:
	var center := cell(e.pos)
	var r := ceili(float(e.radius)/2)+1
	for x in range(center.x-r,center.x+r+1):
		for y in range(center.y-r,center.y+r+1):
			var c := Vector2i(x,y)
			if not nav.is_in_boundsv(c): continue
			var p := nav.get_point_position(c)
			if p.distance_to(e.pos) < float(e.radius)+.5:
				nav.set_point_solid(c,blocked or self.blocked(p))

func has_building(team: int, kind: String) -> bool:
	for e in entities.values():
		if e.team==team and e.kind==kind and e.progress>=1.0: return true
	return false

func recalculate() -> void:
	power.resize(player_count);power.fill(Vector2.ZERO);population.resize(player_count);population.fill(0)
	building_counts.clear();depots.clear()
	for i in range(player_count):building_counts.append({});depots.append([])
	for e in entities.values():
		if e.building:
			if e.progress>=1:
				building_counts[e.team][e.kind]=true
				if e.kind in ["hq","refinery"]:depots[e.team].append(e)
				var p: float = definition(e).get("power",0)
				if p>=0: power[e.team].x+=p
				else: power[e.team].y-=p
			for kind in e.queue: population[e.team]+=C.UNITS[kind].pop
		else: population[e.team]+=definition(e).pop

func powered(team: int) -> bool:
	return power[team].x >= power[team].y

func can_build(team: int, kind: String, pos: Vector2) -> String:
	if winner!=-1 or eliminated[team]: return "对局已结束或你已淘汰"
	if not C.BUILDINGS.has(kind) or kind=="hq": return "无法建造此建筑"
	var d: Dictionary = C.BUILDINGS[kind]
	if credits[team]<d.cost: return "晶矿不足"
	if d.has("requires") and not has_building(team,d.requires): return "需要先建造"+C.BUILDINGS[d.requires].name
	if pos.x<d.radius+2 or pos.y<d.radius+2 or pos.x>world.x-d.radius-2 or pos.y>world.y-d.radius-2: return "超出战场"
	if not is_visible(team,pos): return "需要先侦察这片区域"
	var connected := false
	for e in entities.values():
		if e.building:
			if pos.distance_to(e.pos)<float(d.radius)+e.radius+1.5: return "建筑之间需要留出通路"
			if e.team==team and e.progress>=1 and pos.distance_to(e.pos)<=19: connected=true
		elif pos.distance_to(e.pos)<float(d.radius)+e.radius: return "先让部队离开建造位置"
	if not connected: return "需要在己方建筑 19 米内扩建"
	for rock in ore:
		if pos.distance_to(rock.pos)<float(d.radius)+2.7: return "不能覆盖晶矿"
	for x in range(-ceili(d.radius),ceili(d.radius)+1):
		for y in range(-ceili(d.radius),ceili(d.radius)+1):
			if blocked(pos+Vector2(x,y)): return "不能建在河道或边界上"
	return ""

func build(team: int, kind: String, pos: Vector2) -> String:
	var reason := can_build(team,kind,pos)
	if not reason.is_empty(): return reason
	credits[team]-=C.BUILDINGS[kind].cost
	spawn(kind,team,pos)
	return ""

func queue_unit(team: int, building_id: int, kind: String) -> String:
	if winner!=-1 or eliminated[team] or not entities.has(building_id) or not C.UNITS.has(kind): return "生产设施不可用"
	var e: Dictionary = entities[building_id]
	var d: Dictionary = C.UNITS[kind]
	if e.team!=team or not e.building or e.progress<1 or e.kind!=d.producer: return "请选择已建成的"+C.BUILDINGS[d.producer].name
	if e.queue.size()>=5: return "生产队列已满（5）"
	if credits[team]<d.cost: return "晶矿不足"
	if population[team]+d.pop>C.POP_CAP: return "军团人口已满"
	if kind=="commander":
		for u in entities.values():
			if u.team==team and (u.kind==kind or kind in u.queue): return "每方只能拥有一名指挥官"
	credits[team]-=d.cost
	e.queue.append(kind)
	recalculate()
	return ""

func cancel_queue(team: int, id: int) -> bool:
	if not entities.has(id): return false
	var e: Dictionary = entities[id]
	if e.team!=team or e.queue.is_empty(): return false
	var kind: String = e.queue.pop_back()
	credits[team]+=C.UNITS[kind].cost
	if e.queue.is_empty(): e.job=0.0
	recalculate()
	return true

func start_research(team: int, kind: String) -> String:
	if winner!=-1 or eliminated[team]:return "对局已结束或你已淘汰"
	if not has_building(team,"lab"): return "需要已建成的万象研究院"
	if not C.MODULES.has(kind): return "未知符印"
	if kind in modules[team]: return "已经拥有该符印"
	if modules[team].size()>=3: return "本局三个符印槽位已满"
	if not research[team].is_empty(): return "正在研究其他符印"
	if credits[team]<C.TECH_COST: return "晶矿不足"
	credits[team]-=C.TECH_COST
	research[team]={"kind":kind,"progress":0.0}
	return ""

func issue(team: int, ids: Array, order: String, pos: Vector2, target := 0, ore_id := -1) -> void:
	if winner!=-1: return
	if order=="attack" and (not entities.has(target) or allied(entities[target].team,team) or not is_visible(team,entities[target].pos)): return
	var index := 0
	var width := ceili(sqrt(maxi(ids.size(),1)))
	for id in ids:
		if not entities.has(id): continue
		var e: Dictionary=entities[id]
		if e.team!=team: continue
		if e.building:
			if order=="move": e.rally=free_position(pos)
			continue
		if order=="gather" and (e.kind!="miner" or ore_id<0 or ore_id>=ore.size()): continue
		var offset := Vector2(index%width-(width-1)*.5,index/width)*1.65 if ids.size()>1 else Vector2.ZERO
		e.order=order; e.destination=free_position(pos+offset); e.target=target
		e.path=PackedVector2Array(); e.path_goal=Vector2(-100,-100); e.repath=0.0
		if order=="gather": e.ore=ore_id
		index+=1

func ability(team: int, ids: Array) -> bool:
	for id in ids:
		if not entities.has(id): continue
		var e: Dictionary=entities[id]
		if e.team!=team or e.kind!="commander" or e.ability>now: continue
		e.ability=now+22
		for ally in entities.values():
			if allied(ally.team,team) and not ally.building and ally.pos.distance_to(e.pos)<10:
				ally.shield=100.0; ally.shield_until=now+8
		emit({"type":"shield","pos":e.pos,"team":team})
		return true
	return false

func is_visible(team: int, p: Vector2) -> bool:
	var c:=cell(p)
	return visible[team][c.y*grid_size.x+c.x]!=0

func update_fog() -> void:
	var squad_entities: Dictionary={};var leaders: Dictionary={}
	for t in range(player_count):
		var squad: int=alliances[t]
		if not squad_entities.has(squad):squad_entities[squad]=[];leaders[squad]=t
	for e in entities.values():squad_entities[alliances[e.team]].append(e)
	for squad in squad_entities:
		var fog:=PackedByteArray();fog.resize(grid_size.x*grid_size.y);fog.fill(0)
		var history: PackedByteArray=explored[leaders[squad]]
		for e in squad_entities[squad]:
			var r: float=definition(e).vision if e.progress>=1 else 6.0
			var pos: Vector2=e.pos
			for y in range(maxi(0,ceili((pos.y-r-1)/2)),mini(grid_size.y,floori((pos.y+r-1)/2)+1)):
				var dy: float=y*2+1-pos.y
				var half_width:=sqrt(maxf(0,r*r-dy*dy))
				var left:=maxi(0,ceili((pos.x-half_width-1)/2))
				var right:=mini(grid_size.x-1,floori((pos.x+half_width-1)/2))
				for index in range(y*grid_size.x+left,y*grid_size.x+right+1):fog[index]=1;history[index]=1
		for t in range(player_count):
			if alliances[t]==squad:visible[t]=fog;explored[t]=history

func tick(dt: float) -> void:
	if winner!=-1: return
	now+=dt
	path_budget=32;rebuild_spatial();spatial_active=true
	fog_clock-=dt
	if fog_clock<=0: update_fog(); fog_clock=.3
	recalculate()
	for t in range(player_count):
		if not research[t].is_empty() and has_building(t,"lab"):
			research[t].progress+=dt*(1.0 if powered(t) else .35)/C.TECH_TIME
			if research[t].progress>=1:
				modules[t].append(research[t].kind)
				emit({"type":"research","team":t,"kind":research[t].kind})
				research[t]={}
	for e in entities.values():
		if not entities.has(e.id): continue
		if e.shield_until<=now: e.shield=0.0
		if e.burn>now:
			damage(e,dt*7,e.burn_team,"burn")
			if not entities.has(e.id): continue
		if e.progress<1:
			var advance:=minf(dt/float(definition(e).time),1.0-float(e.progress))
			e.progress+=advance; e.hp=minf(e.max_hp,e.hp+e.max_hp*.9*advance)
			continue
		if e.building:
			if not e.queue.is_empty():
				var kind: String=e.queue[0]
				e.job+=dt*(1.0 if powered(e.team) else .35)/float(C.UNITS[kind].time)
				if e.job>=1:
					e.queue.pop_front();e.job=0.0
					var u:=spawn(kind,e.team,free_position(e.pos+Vector2(0,e.radius+2)))
					u.order="move";u.destination=e.rally
					if kind=="miner": u.order="gather";u.ore=nearest_ore(u.pos)
			if e.kind=="turret" and powered(e.team): combat(e,dt)
		elif e.kind=="miner":
			if e.order=="gather": mining(e,dt)
			elif e.order=="move" or e.order=="attack_move": move(e,e.destination,dt)
		else: combat(e,dt)
	for i in range(pending.size()-1,-1,-1):
		if pending[i].at<=now:
			var p: Dictionary=pending[i]; pending.remove_at(i)
			if entities.has(p.target): damage(entities[p.target],p.damage,p.team,"echo")
	if ai_enabled:
		ai_clock-=dt
		if ai_clock<=0: ai_clock=2.0; ai_step()
	spatial_active=false
	check_victory()

func nearest_ore(pos: Vector2) -> int:
	var best := -1; var distance := INF
	for i in range(ore.size()):
		if ore[i].amount>0 and pos.distance_squared_to(ore[i].pos)<distance:
			distance=pos.distance_squared_to(ore[i].pos);best=i
	return best

func approach(e: Dictionary, target_pos: Vector2, radius: float) -> Vector2:
	var dir: Vector2=(e.pos-target_pos).normalized()
	if dir.length_squared()<.01: dir=Vector2.DOWN
	return free_position(target_pos+dir*(radius+1.8))

func mining(e: Dictionary, dt: float) -> void:
	if e.carry>=60 or (e.carry>0 and (e.ore<0 or ore[e.ore].amount<=0)):
		var depot: Dictionary={}; var distance:=INF
		for b in depots[e.team]:
			if entities.has(b.id) and b.team==e.team and b.kind in ["hq","refinery"] and b.progress>=1 and e.pos.distance_squared_to(b.pos)<distance:
				depot=b;distance=e.pos.distance_squared_to(b.pos)
		if depot.is_empty(): return
		if e.pos.distance_to(depot.pos)<depot.radius+3.0:
			credits[e.team]+=e.carry;mined[e.team]+=e.carry;e.carry=0.0
		else: move(e,approach(e,depot.pos,depot.radius),dt)
		return
	if e.ore<0 or ore[e.ore].amount<=0: e.ore=nearest_ore(e.pos)
	if e.ore<0: e.order="idle";return
	var rock: Dictionary=ore[e.ore]
	if e.pos.distance_to(rock.pos)<3.5:
		var amount:=minf(dt*17,minf(60-e.carry,rock.amount))
		e.carry+=amount;rock.amount-=amount
	else: move(e,approach(e,rock.pos,1.0),dt)

func move(e: Dictionary, goal: Vector2, dt: float) -> void:
	if e.freeze>now: return
	if e.pos.distance_to(goal)<.45: return
	e.repath-=dt
	if e.path_goal.distance_to(goal)>2.5 or (e.path.is_empty() and e.repath<=0):
		if spatial_active and player_count>2:
			if path_budget<=0:return
			path_budget-=1
		goal=free_position(goal)
		# A valid building placement can cover the center of a coarse navigation
		# cell while the unit itself is outside the building. AStar rejects a solid
		# start cell, so walk out via the nearest free cell before following its path.
		var start_blocked := nav.is_point_solid(cell(e.pos))
		var start: Vector2 = free_position(e.pos) if start_blocked else e.pos
		e.path=nav.get_point_path(cell(start),cell(goal),true)
		if e.path.size()>1 and not start_blocked: e.path.remove_at(0)
		if not e.path.is_empty() and e.path[-1].distance_to(goal)>0.1 and cell(e.path[-1])==cell(goal):e.path.append(goal)
		e.path_goal=goal;e.repath=1.0
	var speed: float=definition(e).get("speed",0.0)*(.55 if e.cold>now else 1.0)
	var budget:=speed*dt
	while budget>0 and not e.path.is_empty():
		var waypoint: Vector2=e.path[0]
		if nav.is_point_solid(cell(waypoint)):
			e.path=PackedVector2Array();e.repath=0;break
		var delta: Vector2=waypoint-e.pos
		if delta.length()<=budget:
			e.pos=waypoint;budget-=delta.length();e.path.remove_at(0)
		else:
			e.pos+=delta.normalized()*budget;budget=0
		if delta.length_squared()>.01: e.heading=atan2(delta.x,delta.y)
	# Small local separation keeps formations readable without letting units cross terrain.
	for other in nearby(e.pos,4):
		if other.id==e.id or other.building: continue
		var delta: Vector2=e.pos-other.pos
		var distance:=delta.length()
		var minimum: float=(e.radius+other.radius)*.72
		if distance<minimum and distance>.02:
			var candidate: Vector2=e.pos+delta/distance*(minimum-distance)*.2
			if not nav.is_point_solid(cell(candidate)): e.pos=candidate

func acquire(e: Dictionary) -> int:
	var best:=0;var distance:=INF
	var radius: float=definition(e).get("range",0)+5
	for enemy in nearby(e.pos,radius+5):
		if allied(enemy.team,e.team) or not is_visible(e.team,enemy.pos): continue
		var gap: float=e.pos.distance_to(enemy.pos)-enemy.radius
		if gap<radius and gap<distance: best=enemy.id;distance=gap
	return best

func combat(e: Dictionary, dt: float) -> void:
	if e.freeze>now: return
	var d:=definition(e)
	e.cooldown-=dt;e.scan-=dt
	if e.order=="move":
		move(e,e.destination,dt)
		if e.pos.distance_to(e.destination)<.65: e.order="idle"
		return
	if e.target!=0 and (not entities.has(e.target) or not is_visible(e.team,entities[e.target].pos)):
		e.target=0
		if e.order=="attack": e.order="attack_move"
	if e.order!="attack" and e.scan<=0:
		e.target=acquire(e);e.scan=.6
	if e.target!=0:
		var target: Dictionary=entities[e.target]
		var gap: float=e.pos.distance_to(target.pos)-target.radius
		if gap<=float(d.get("range",0)):
			e.heading=atan2(target.pos.x-e.pos.x,target.pos.y-e.pos.y)
			if e.cooldown<=0:
				e.cooldown=d.cooldown
				strike(e,target)
		elif not e.building and e.order!="stop": move(e,approach(e,target.pos,target.radius),dt)
	elif not e.building and e.order=="attack_move": move(e,e.destination,dt)

func strike(e: Dictionary, target: Dictionary) -> void:
	var amount: float=definition(e).damage
	if e.kind=="tank" and target.building: amount*=1.25
	var pos: Vector2=target.pos
	var target_id: int=target.id
	emit({"type":"shot","unit":e.id,"from":e.pos,"pos":pos,"team":e.team,"kind":e.kind})
	damage(target,amount,e.team,"direct")
	if e.kind=="siege": splash(pos,3.5,amount*.38,e.team,target_id,"splash")
	if not entities.has(target_id): return
	var mods: Array=modules[e.team]
	if target.freeze>now:
		target.freeze=0;damage(target,amount*.25,e.team,"shatter")
	if "water" in mods: target.wet=now+3
	if "frost" in mods:
		target.cold=now+2.8
		if target.wet>now and target.reaction<=now and "ember" not in mods:
			target.freeze=now+1.1;target.reaction=now+2.5
			reaction_count+=1;emit({"type":"freeze","pos":pos,"team":e.team})
	if "ember" in mods:
		target.burn=now+3;target.burn_team=e.team
		if target.cold>now and target.reaction<=now:
			target.reaction=now+2.5;target.cold=0;target.freeze=0
			splash(pos,4.2,24,e.team,0,"thermal")
			reaction_count+=1;emit({"type":"thermal","pos":pos,"team":e.team})
	if "shock" in mods:
		damage(target,5,e.team,"shock")
		if target.wet>now:
			var count:=0
			for other in nearby(pos,7):
				if not allied(other.team,e.team) and other.id!=target_id and other.pos.distance_to(pos)<6 and is_visible(e.team,other.pos):
					damage(other,14,e.team,"chain");count+=1
					emit({"type":"chain","from":pos,"pos":other.pos,"team":e.team})
					if count>=2: break
			if count>0: reaction_count+=1
	if "split" in mods:
		for other in nearby(pos,6):
			if not allied(other.team,e.team) and other.id!=target_id and other.pos.distance_to(pos)<5 and is_visible(e.team,other.pos):
				damage(other,amount*.3,e.team,"split");break
	if "echo" in mods and pending.size()<128:
		pending.append({"at":now+.6,"target":target_id,"damage":amount*.3,"team":e.team})

func splash(pos: Vector2, radius: float, amount: float, team: int, exclude: int, source: String) -> void:
	for e in nearby(pos,radius+5):
		if e.id!=exclude and not allied(e.team,team) and e.pos.distance_to(pos)<radius+e.radius: damage(e,amount,team,source)

func damage(e: Dictionary, amount: float, team: int, source: String) -> void:
	if not entities.has(e.id) or allied(e.team,team): return
	var absorbed:=minf(amount,e.shield);e.shield-=absorbed;amount-=absorbed
	e.hp-=amount
	if e.hp<=0:
		if e.building: block_building(e,false)
		entities.erase(e.id);losses[e.team]+=1
		emit({"type":"destroy","pos":e.pos,"team":e.team,"building":e.building})
	elif source in ["echo","shatter"]: emit({"type":source,"pos":e.pos,"team":team})

func emit(event: Dictionary) -> void:
	# Visual messages are capped; gameplay damage and economy never depend on this queue.
	if events.size()<100: events.append(event)

func ai_step() -> void:
	var team:=1
	if not has_building(team,"hq"): return
	var desired: Array=["factory","relay","lab","turret"]
	if not powered(team): desired.push_front("relay")
	for kind in desired:
		var exists:=false
		for e in entities.values():
			if e.team==team and e.kind==kind and (kind!="relay" or powered(team)): exists=true
		if exists: continue
		for i in range(24):
			var angle:=i*2.399963
			var pos:=Vector2(108,26)+Vector2(cos(angle),sin(angle))*(13+(i%3)*4)
			if build(team,kind,pos).is_empty(): break
		break
	for b in entities.values():
		if b.team!=team or b.progress<1 or not b.queue.is_empty(): continue
		if b.kind=="barracks": queue_unit(team,b.id,"ranger" if raids%2==0 else "guard")
		elif b.kind=="factory": queue_unit(team,b.id,"siege" if int(now)%3==0 else "tank")
	if modules[team].size()<3 and research[team].is_empty(): start_research(team,["water","shock","echo"][modules[team].size()])
	for e in entities.values():
		if e.team==team and e.kind=="commander" and e.ability<=now and acquire(e)!=0:ability(team,[e.id])
	if now>=raid_clock:
		var ids: Array=[]
		for e in entities.values():
			if e.team==team and not e.building and e.kind!="miner": ids.append(e.id)
		issue(team,ids,"attack_move",Vector2(20,70))
		ability(team,ids)
		raids+=1;raid_clock=now+(95 if practice else 55)
		emit({"type":"raid","team":1})
