extends "res://combat/pan_skills.gd"
## Shared lifecycle for all kits. Damage stays in arena; visual bolts use swept hits.
var shots: Array[Dictionary]=[]
var overdrive:=0.0

func _physics_process(delta: float) -> void:
	super._physics_process(delta)
	if arena==null or not arena.is_simulating() or not arena.player.rules.alive:return
	overdrive=maxf(0,overdrive-delta)
	_update_shots(delta)
	_update_devices(delta)

func basic_attack() -> void:
	var p: Dictionary=arena.player.rules.config.player
	var power: float=float(p.attack_damage)*(1.35 if overdrive>0 else 1.0)
	if overdrive>0:arena.player.attack_cd*=0.6
	_launch(arena.player.position+Vector3.UP*0.8,arena.player.aim,power,float(p.attack_range),2 if arena.hero_id=="xian" else 1,0 if arena.hero_id=="xian" else 1.0,{})
	arena._sound("attack")

func cast_shield() -> bool:
	if arena.hero_id=="pan":return super.cast_shield()
	if not _can_cast(arena.growth.NAMES["skill_shield_throw"],shield_throw_cd):return false
	var n:int=arena.growth.rank("skill_shield_throw")-1
	var packet:=_take_charge()
	if arena.hero_id=="xian":
		var count:int=[3,4,5][n]
		for i in range(count):
			var direction: Vector3=arena.player.aim.rotated(Vector3.UP,deg_to_rad((i-(count-1)*0.5)*9.0))
			_launch(arena.player.position+Vector3.UP*0.8,direction,[28,37,48][n]+float(packet.get("charge_used",0))*0.18,12,2,0,packet,false,"skill_shield_throw")
		shield_throw_cd=[6.0,5.2,4.4][n]
	else:
		_launch(arena.player.position+Vector3.UP*0.8,arena.player.aim,[70,95,120][n]+float(packet.get("charge_used",0))*0.4,9,1,[2.4,2.8,3.2][n],packet,true,"skill_shield_throw")
		shield_throw_cd=[7,6,5][n]
	if arena.wanxiang != null:arena.wanxiang.on_cast("skill_shield_throw",arena.player.position)
	_begin_cast_motion()
	arena._sound("attack")
	return true

func cast_storm() -> bool:
	if arena.hero_id=="xian" and not _can_cast("流星箭雨",storm_cd):return false
	if arena.hero_id!="deng":return super.cast_storm()
	if not _can_cast("机巧过载",storm_cd):return false
	var n:int=arena.growth.rank("skill_storm")-1
	overdrive=[8,10,12][n]
	if arena.wanxiang != null:arena.wanxiang.on_cast("skill_storm",arena.player.position)
	arena.player.attack_cd*=0.6
	for device: Dictionary in arena.totems:
		device["fire_cd"]=minf(0.15,float(device.get("fire_cd",0)))
	storm_cd=[16,14,12][n]
	var packet:=_take_charge()
	# Stored charge can be released through the overload pulse as well as projectiles.
	if float(packet.get("charge_used",0))>0:
		_explode(arena.player.position,3,20+float(packet["charge_used"])*0.4,"","skill_storm")
	arena.combat_vfx.burst(arena.player.position+Vector3.UP,Color("ffa648"),2.2)
	arena.hud.show_toast("机巧过载 · 普攻与炮台进入加速状态")
	_begin_cast_motion()
	return true

func _storm_pulse(storm: Dictionary) -> void:
	if arena.hero_id!="xian":
		super._storm_pulse(storm)
		return
	var center: Vector3=storm["center"]
	for enemy: Dictionary in arena.enemy_records:
		if enemy["alive"] and enemy["node"].position.distance_to(center)<=_storm_value(storm,"storm_radius") and arena._clear_path(center,enemy["node"].position):
			arena._damage_enemy(enemy,float(storm["damage"]),arena.wanxiang.context("skill_storm",["physical"]))
	for i in range(9):
		var point:=center+Vector3(cos(i*2.4),0,sin(i*2.4))*(0.3+(i%3)*0.8)
		_spark_line(point+Vector3(0.8,5,0),point+Vector3.UP*0.1,Color("9dffe0"),0.045,0.22)
		arena.combat_vfx.burst(point,Color("e5cb79"),0.4)
	for candidate: Dictionary in arena._candidates():
		if candidate["kind"]=="conductor" and center.distance_to(candidate["position"])<=_storm_value(storm,"storm_radius"):
			_chain(storm,candidate,center,arena.player.aim)
	arena._sound("attack")

func _launch(origin: Vector3, direction: Vector3, damage: float, distance: float, pierce: int, splash: float, packet: Dictionary, magnet:=false, source:="skill_attack") -> void:
	if shots.size()>=128:return
	var node:=Node3D.new()
	add_child(node)
	node.position=origin
	node.physics_interpolation_mode=Node.PHYSICS_INTERPOLATION_MODE_ON
	node.reset_physics_interpolation()
	if arena.hero_id=="xian":
		node.add_child(arena._beam(-direction*0.32,direction*0.3,Color("ffe19a"),0.04))
		var head:=MeshInstance3D.new()
		var cone:=CylinderMesh.new()
		cone.top_radius=0
		cone.bottom_radius=0.11
		cone.height=0.22
		cone.radial_segments=4
		head.mesh=cone
		head.material_override=arena._material(Color("78edd0"),true)
		node.add_child(head)
		head.position=direction*0.32
		head.rotation=Vector3(PI/2,atan2(direction.x,direction.z),0)
	else:
		var core:=MeshInstance3D.new()
		var sphere:=SphereMesh.new()
		sphere.radius=0.23 if magnet else 0.12
		sphere.height=sphere.radius*2
		core.mesh=sphere
		core.material_override=arena._material(Color("88e5ff"),true)
		node.add_child(core)
		node.add_child(arena._ring(0.3 if magnet else 0.16,0.03,Color("ffbc57")))
	var bonus:=2 if arena.hero_id=="xian" and _awakening()=="vortex" else 0
	shots.append({"node":node,"source":source,"direction":direction.normalized(),"damage":damage,"left":distance,"pierce":pierce+bonus,"hits":[],"splash":splash,"packet":packet,"visited":[],"magnet":magnet,"speed":10.0 if magnet else 20.0})

func _update_shots(delta: float) -> void:
	for i in range(shots.size()-1,-1,-1):
		var shot: Dictionary=shots[i]
		var node: Node3D=shot["node"]
		var from:=node.position
		var distance:=minf(float(shot["left"]),float(shot["speed"])*delta)
		var to: Vector3=from+shot["direction"]*distance
		var wall:=get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(from,to,1))
		if not wall.is_empty():to=wall["position"]
		node.position=to
		shot["left"]=float(shot["left"])-distance
		var remove:=not wall.is_empty() or float(shot["left"])<=0
		for enemy: Dictionary in arena.enemy_records:
			if not enemy["alive"] or enemy["id"] in shot["hits"]:continue
			if not _segment_visible(from,to,enemy["node"].position,0.6):continue
			shot["hits"].append(enemy["id"])
			arena._damage_enemy(enemy,float(shot["damage"]),arena.wanxiang.context(shot.source,["physical"]))
			var center: Vector3=enemy["node"].position
			if float(shot["splash"])>0:
				_explode(center,float(shot["splash"]),float(shot["damage"]),str(enemy["id"]),shot.source)
				if shot["magnet"] and _awakening()=="echo":_pull(center,float(shot["splash"])+1)
			elif _awakening()=="echo":
				for other: Dictionary in arena.enemy_records:
					if other["alive"] and other["id"]!=enemy["id"] and other["node"].position.distance_to(center)<3 and arena._clear_path(center,other["node"].position):
						_spark_line(center+Vector3.UP,other["node"].position+Vector3.UP,Color("fff3b0"),0.045,0.2)
						arena._damage_enemy(other,float(shot["damage"])*0.4,arena.wanxiang.context("awakening_echo",["physical"]))
						break
			if shot["hits"].size()>=int(shot["pierce"]):
				remove=true
				break
		for candidate: Dictionary in arena._candidates():
			if candidate["kind"]=="conductor" and _segment_visible(from,to,candidate["position"],0.6):_chain(shot,candidate,to,shot["direction"])
		if remove:
			if shot["magnet"] and shot["hits"].is_empty():
				_explode(to,float(shot["splash"]),float(shot["damage"]),"",shot.source)
				if _awakening()=="echo":_pull(to,float(shot["splash"])+1)
			node.queue_free()
			shots.remove_at(i)

func _explode(center: Vector3, radius: float, damage: float, except_id: String, source:="skill_shield_throw") -> void:
	arena.combat_vfx.burst(center+Vector3.UP*0.5,Color("ffaa56"),radius)
	for enemy: Dictionary in arena.enemy_records:
		if enemy["alive"] and enemy["id"]!=except_id and enemy["node"].position.distance_to(center)<=radius and arena._clear_path(center,enemy["node"].position):
			arena._damage_enemy(enemy,damage,arena.wanxiang.context(source,["physical"]))

func _pull(center: Vector3, radius: float) -> void:
	for enemy: Dictionary in arena.enemy_records:
		if not enemy["alive"] or enemy.get("role","") in ["boss","pylon","device"]:continue
		var actor: Node3D=enemy["node"]
		if not actor is CharacterBody3D or actor.position.distance_to(center)>radius:continue
		var motion: Vector3=actor.position.direction_to(center)*minf(1.8,actor.position.distance_to(center))
		if not actor.test_move(actor.global_transform,motion):
			actor.position+=motion
			actor.reset_physics_interpolation()

func _update_devices(delta: float) -> void:
	if arena.hero_id=="pan":return
	for device: Dictionary in arena.totems:
		if not device["alive"]:continue
		var at: Vector3=device["node"].position
		if arena.hero_id=="xian":
			for enemy: Dictionary in arena.enemy_records:
				if enemy["alive"] and enemy["node"].position.distance_to(at)<3 and arena._clear_path(at,enemy["node"].position):
					enemy["mark_until"]=arena.elapsed+0.35
		else:
			device["fire_cd"]=float(device.get("fire_cd",0))-delta
			if device["fire_cd"]>0:continue
			var candidates: Array=[]
			for enemy: Dictionary in arena.enemy_records:
				if enemy["alive"] and enemy["node"].position.distance_to(at)<7 and arena._clear_path(at,enemy["node"].position):candidates.append(enemy)
			candidates.sort_custom(func(a,b):return a["node"].position.distance_squared_to(at)<b["node"].position.distance_squared_to(at))
			if candidates.is_empty():continue
			var direction: Vector3=candidates[0]["node"].position-at
			device["node"].rotation.y=atan2(-direction.x,-direction.z)
			device["fire_cd"]=0.4 if overdrive>0 else 0.9
			var amount: float=[14,20,27][arena.growth.rank("skill_totem")-1]
			for j in range(mini(candidates.size(),2 if _awakening()=="vortex" else 1)):
				var enemy: Dictionary=candidates[j]
				_spark_line(at+Vector3.UP*1.3,enemy["node"].position+Vector3.UP*0.8,Color("ffd785"),0.065,0.12)
				arena._damage_enemy(enemy,amount*(1 if j==0 else 0.6),arena.wanxiang.context("skill_totem",["physical"]))
	for enemy: Dictionary in arena.enemy_records:
		if arena.hero_id!="xian":break
		if not enemy.has("mark_visual") and float(enemy.get("mark_until",0))>arena.elapsed:
			var ring: Node3D=arena._ring(0.65,0.035,Color("7cfad4"))
			enemy["node"].add_child(ring)
			ring.position.y=0.09
			enemy["mark_visual"]=ring
		if is_instance_valid(enemy.get("mark_visual")):
			enemy["mark_visual"].visible=enemy["alive"] and float(enemy.get("mark_until",0))>arena.elapsed

func decorate_device(device: Dictionary) -> void:
	var node: Node3D=device["node"]
	if arena.hero_id=="deng":
		var cannon: Node3D=arena._beam(Vector3(0,1.2,0),Vector3(0,1.2,-0.7),Color("f7ba56"),0.16)
		node.add_child(cannon)
	else:
		var ring: Node3D=arena._ring(3,0.025,Color("76e5ba"))
		node.add_child(ring)
		ring.position.y=0.035

func _awakening() -> String:
	return str(arena.adventure.awakening) if arena.adventure!=null else ""

func snapshot() -> Dictionary:
	var data:=super.snapshot()
	data["overdrive"]=overdrive
	return data

func clear() -> void:
	super.clear()
	shots.clear()
	overdrive=0
