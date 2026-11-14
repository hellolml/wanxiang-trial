extends Node3D
## One bounded, simulation-clock-driven form per cast. All hits use the shared
## elemental graph, visibility checks and damage accounting.
const IDS := ["orbit", "ricochet", "lattice"]
const DATA := {
	"orbit": {"name":"环卫飞盾", "style":"近身游走", "color":Color("70e4c9"), "icon":"form_orbit", "cooldown":1.3,
		"detail":"飞盾在身边 2.7 米处环绕 4 秒。每次擦过造成飞盾伤害的 55%，同一目标间隔至少 0.55 秒。",
		"tradeoff":"放弃远程往返命中；需要靠近敌人并调整走位。", "pair":"搭配霜针减速、潮汐珠附湿，贴身持续触发反应。"},
	"ricochet": {"name":"逐星飞盾", "style":"群敌弹射", "color":Color("f6cf7b"), "icon":"form_ricochet", "cooldown":1.1,
		"detail":"命中后寻找 6 米内的下一个可见敌人，最多命中 5 个不同目标，每次造成飞盾伤害的 90%。",
		"tradeoff":"同一目标只命中一次；孤立目标收益较低，墙体阻断弹射。", "pair":"搭配分光棱镜与引力核，让聚集敌人承受更多衍生伤害。"},
	"lattice": {"name":"织雷飞盾", "style":"装置阵地", "color":Color("94bfff"), "icon":"form_lattice", "cooldown":1.5,
		"detail":"在瞄准落点驻留 5 秒，每 0.65 秒脉冲。连接 7 米内至多 4 座可见图腾，电网造成飞盾伤害的 45%并附雷。",
		"tradeoff":"飞盾固定在落点；无图腾时只覆盖 1.3 米，离开阵地的敌人不会受击。", "pair":"先布置图腾，再用涌泉或潮汐珠附湿，形成感电阵地。"},
}
var host
var arena
var active: Dictionary = {}

static func options() -> Array:
	var result: Array=[]
	for id in IDS:
		var d: Dictionary=DATA[id]
		result.append([id,d.name+" · "+d.style,d.detail+"\n\n"+d.tradeoff+"\n\n"+d.pair])
	return result

func clear() -> void:
	if not active.is_empty() and is_instance_valid(active.get("node")):
		active.node.queue_free()
	active.clear()

func cast(id: String) -> bool:
	if id not in IDS or not active.is_empty():return false
	if not host._can_cast(DATA[id].name,host.shield_throw_cd):return false
	var origin: Vector3=arena.player.position
	var direction: Vector3=arena.player.aim.normalized()
	var at: Vector3=origin
	if id=="lattice":
		at=arena.mouse_ground_point()*Vector3(1,0,1)
		at=origin+(at-origin).limit_length(host._value("shield_throw_range"))
		if not arena._clear_path(origin,at) or not host._valid_storm_center(at):
			host._hint("电网需要可见空地；冷却与电荷已保留。")
			return false
	elif direction.length_squared()<0.01:return false
	var packet: Dictionary=host._take_charge()
	var node:=Node3D.new()
	node.name="ShieldForm_"+id
	node.physics_interpolation_mode=Node.PHYSICS_INTERPOLATION_MODE_ON
	add_child(node)
	node.position=at+Vector3.UP*host.HEIGHT
	if id=="orbit":node.position+=direction*2.7
	var model: Node3D=host.SHIELD_MODEL.instantiate()
	node.add_child(model)
	model.scale=Vector3.ONE*.8
	model.rotation.x=deg_to_rad(-28)
	node.add_child(host._ring(.56,.035,DATA[id].color))
	node.reset_physics_interpolation()
	active={"id":id,"node":node,"age":0.0,"duration":4.0 if id=="orbit" else 5.0 if id=="lattice" else 3.0,
		"direction":direction,"angle":atan2(direction.z,direction.x),"trail":node.position,"trail_clock":0.0,
		"center":at,"pulse":0.2,"hits":[],"hit_after":{},"distance":0.0,"target":{},
		"packet":packet,"visited":[],"damage":host._value("shield_throw_damage")+float(packet.get("charge_used",0))*host._value("shield_throw_charge_factor"),
		"range":host._value("shield_throw_range"),"context":arena.wanxiang.context("form_"+id,["physical"])}
	host.shield_throw_cd=host._value("shield_throw_cooldown")*float(DATA[id].cooldown)
	arena.wanxiang.on_cast("skill_shield_throw",origin)
	host._begin_cast_motion()
	arena.combat_vfx.shield_cast(origin,direction,false)
	arena._sound("deploy" if id=="lattice" else "attack")
	return true

func tick(delta: float) -> void:
	# Swept paths are sub-stepped so a slow frame cannot skip an orbit or bounce.
	var left:=maxf(0.0,delta)
	while left>0.000001 and not active.is_empty():
		var step:=minf(left,1.0/60.0)
		left-=step
		active.age+=step
		if active.age>=active.duration:
			clear();break
		match active.id:
			"orbit":_orbit(step)
			"ricochet":_ricochet(step)
			"lattice":_lattice(step)

func _hit(e: Dictionary, multiplier: float, tags: Array, shared_root:=false) -> void:
	var c: Dictionary=active.context.duplicate(true) if shared_root else arena.wanxiang.context("form_"+str(active.id),tags)
	var damage: float=active.damage*multiplier
	arena._damage_enemy(e,damage,c)
	# Preserve the chapter's existing return-hit awakening on the new carriers.
	if arena.adventure!=null:arena.adventure.shield_return_hit(e,damage)

func _trail(from: Vector3, to: Vector3, delta: float) -> void:
	active.node.rotation.y+=delta*12.0
	active.trail_clock+=delta
	if active.trail_clock>=0.08:
		arena.combat_vfx.shield_trail(active.trail,to,active.id=="ricochet")
		active.trail=to;active.trail_clock=0.0
	for candidate: Dictionary in arena._candidates():
		if candidate.kind=="conductor" and host._segment_visible(from,to,candidate.position,.75):
			host._chain(active,candidate,to,arena.player.aim)

func _orbit(delta: float) -> void:
	var from: Vector3=active.node.position
	active.angle+=delta*4.8
	var to: Vector3=arena.player.position+Vector3.UP*host.HEIGHT+Vector3(cos(active.angle),0,sin(active.angle))*2.7
	active.node.position=to
	var visible: bool=arena._clear_path(arena.player.position,to*Vector3(1,0,1))
	active.node.visible=visible
	if not visible:
		active.trail=to
		return
	_trail(from,to,delta)
	for e: Dictionary in arena.enemy_records:
		if e.alive and float(active.hit_after.get(e.id,0))<=active.age and host._segment_visible(from,to,e.node.position,.8):
			active.hit_after[e.id]=active.age+.55
			_hit(e,.55,["physical"])

func _next_target(at: Vector3) -> Dictionary:
	var found: Dictionary={}
	var nearest:=36.0
	for e: Dictionary in arena.enemy_records:
		if not e.alive or e.id in active.hits:continue
		var distance: float=at.distance_squared_to(e.node.position+Vector3.UP*host.HEIGHT)
		if distance<nearest and arena._clear_path(at*Vector3(1,0,1),e.node.position):
			found=e;nearest=distance
	return found

func _ricochet(delta: float) -> void:
	var from: Vector3=active.node.position
	var target: Dictionary=active.target
	if not target.is_empty():
		if not target.alive:
			active.target=_next_target(from);target=active.target
			if target.is_empty():clear();return
		active.direction=(target.node.position+Vector3.UP*host.HEIGHT-from).normalized()
	var distance:=18.0*delta
	if not target.is_empty():distance=minf(distance,from.distance_to(target.node.position+Vector3.UP*host.HEIGHT))
	var to: Vector3=from+active.direction*distance
	var wall:=get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(from,to,1))
	if not wall.is_empty():clear();return
	active.node.position=to
	active.distance+=distance
	_trail(from,to,delta)
	var hit: Dictionary={}
	var nearest:=INF
	for e: Dictionary in arena.enemy_records:
		if e.alive and e.id not in active.hits and host._segment_visible(from,to,e.node.position,.72):
			var d: float=from.distance_squared_to(e.node.position)
			if d<nearest:hit=e;nearest=d
	if not hit.is_empty():
		active.hits.append(hit.id)
		_hit(hit,.9,["physical"],true)
		if active.hits.size()>=5:clear();return
		active.target=_next_target(to)
		if active.target.is_empty():clear();return
	elif active.hits.is_empty() and active.distance>=active.range:clear()

func _lattice(delta: float) -> void:
	active.node.rotation.y+=delta*2
	if active.age<active.pulse:return
	active.pulse+=.65
	var center: Vector3=active.center
	var ends: Array[Vector3]=[]
	for t: Dictionary in arena.totems:
		if is_instance_valid(t.node) and bool(t.get("alive",false)) and float(t.get("hp",0))>0 and center.distance_to(t.node.position)<=7 and arena._clear_path(center,t.node.position):
			ends.append(t.node.position)
			if ends.size()>=4:break
	arena.combat_vfx.lattice_pulse(center,ends)
	for e: Dictionary in arena.enemy_records:
		if not e.alive:continue
		var covered: bool=center.distance_to(e.node.position)<=1.3 and arena._clear_path(center,e.node.position)
		for point in ends:
			covered=covered or host._segment_visible(center,point,e.node.position,.7)
		if covered:_hit(e,.45,["shock"])
	for candidate: Dictionary in arena._candidates():
		if candidate.kind=="conductor" and candidate.position in ends:
			host._chain(active,candidate,center,arena.player.aim)
