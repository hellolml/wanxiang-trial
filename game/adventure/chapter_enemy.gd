extends "res://actors/npc_agent.gd"
## Chapter combat: deliberate recovery, flank movement, telegraphed rush and boss phases.
var role := "scout"
var recovery := 0.0
var rush_time := 0.0
var rush_warning := 0.0
var rush_direction := Vector3.ZERO
var rush_hit := false
var rush_marker: Node3D
var special_cd := 2.0
var phase_two := false
var blast_time := 0.0
var blast_center := Vector3.ZERO
var blast_marker: Node3D
var stagger := 0.0
var nav_clock := 0.0
var nav_direction := Vector3.ZERO

func _ready() -> void:
	super._ready()
	role = str(record.get("role",kind))
	if role in ["boss","charger"]:
		visual.scale = Vector3.ONE * (2.0 if role=="boss" else 1.35)
	if role in ["device","pylon"]:
		for child in visual.get_children():
			visual.remove_child(child)
			child.queue_free()
		animation = null
		visual.add_child(arena._model("brawler/env_totem"))
		visual.scale = Vector3.ONE*1.6
	if role=="boss":
		for child in visual.get_children():
			visual.remove_child(child)
			child.queue_free()
		animation=null
		visual.scale=Vector3.ONE*1.6
		visual.add_child(arena._model("brawler/env_totem"))
		for side in [-1,1]:
			var armor: Node3D=arena._model("brawler/shield_pan")
			visual.add_child(armor)
			armor.position=Vector3(side*0.62,1.0,0)
			armor.rotation.z=side*0.3
			armor.scale=Vector3.ONE*1.3
		var crown: Node3D=arena._ring(0.65,0.065,Color("ffb94f"))
		visual.add_child(crown)
		crown.position.y=1.8
		_collider.shape.radius=0.7
		_collider.shape.height=2.5
		_collider.position.y=1.3

func _physics_process(delta: float) -> void:
	if not _host_ready(): return
	if not bool(record.get("alive",true)):
		if not _dead: on_defeated()
		if animation != null: animation.active = arena.is_simulating()
		if arena.is_simulating():
			_death_elapsed += delta
			if _death_elapsed>0.65: visible=false
		return
	if not _world_running() or not arena.player.rules.alive:
		velocity=Vector3.ZERO
		if animation != null: animation.active=false
		return
	if arena.get("wanxiang") != null and arena.wanxiang.frozen(record):
		velocity=Vector3.ZERO
		return
	if animation != null: animation.active=true
	if role in ["device","pylon"]: return
	_clock+=delta
	_attack_cd=maxf(0,_attack_cd-delta)
	special_cd=maxf(0,special_cd-delta)
	if stagger>0:
		stagger-=delta
		velocity=Vector3.ZERO
		_play_motion("idle")
		return
	if recovery>0:
		recovery-=delta
		velocity=Vector3.ZERO
		_play_motion("idle")
		return
	if role=="boss" and not phase_two and float(record["hp"])<=float(record["max_hp"])*0.5:
		phase_two=true
		arena.adventure.boss_phase()
	if blast_time>0:
		blast_time-=delta
		if blast_time<=0:
			if is_instance_valid(blast_marker): blast_marker.queue_free()
			arena.combat_vfx.storm_strike(blast_center,2.7,true)
			if arena.player.position.distance_to(blast_center)<2.7:
				arena._handle_player_hit(arena.player.receive_hit(65,blast_center))
			recovery=0.6
		return
	if rush_warning>0:
		rush_warning=maxf(0.0,rush_warning-delta)
		if rush_warning<=0:
			if is_instance_valid(rush_marker): rush_marker.queue_free()
			rush_time=0.65
			rush_hit=false
		return
	if rush_time>0:
		rush_time=maxf(0.0,rush_time-delta)
		velocity=rush_direction*14.0
		move_and_slide()
		global_position.y=0
		_sync_record()
		if not rush_hit and arena.player.position.distance_to(position)<1.35:
			rush_hit=true
			arena._handle_player_hit(arena.player.receive_hit(70 if role=="boss" else 42,position))
		if get_slide_collision_count()>0:
			rush_time=0
			stagger=1.6
		if role=="boss": arena.adventure.check_pylon_collision(self)
		if rush_time<=0: recovery=1.0
		return
	if _windup>0:
		_update_windup(delta)
		if _windup<=0: recovery=0.45
		_sync_record()
		return
	var offset: Vector3=arena.player.position-position
	offset.y=0
	var distance := offset.length()
	var sight := _line_clear(position,arena.player.position)
	if role in ["charger","boss"] and special_cd<=0 and sight:
		special_cd=4.0 if role=="boss" else 3.8
		if role=="boss" and phase_two and int(_clock)%2==0:
			blast_center=arena.player.position
			blast_time=1.05
			blast_marker=arena._ring(2.7,0.07,Color("ff6655"))
			arena.effects.add_child(blast_marker)
			blast_marker.position=blast_center+Vector3.UP*0.09
		else:
			rush_direction=offset.normalized()
			rush_warning=0.85
			_face(rush_direction)
			rush_marker=arena._beam(position+Vector3.UP*0.08,position+rush_direction*9+Vector3.UP*0.08,Color("ff6655"),0.28)
			arena.effects.add_child(rush_marker)
		return
	var desired:=Vector3.ZERO
	var tangent:=Vector3(-offset.z,0,offset.x).normalized()*_avoid_side
	if kind=="scout":
		if sight and distance<=1.5 and _attack_cd<=0:
			_begin_attack(offset)
		elif sight and distance<2.8 and _attack_cd>0:
			desired=(tangent*0.8-offset.normalized()*0.25).normalized()
		else:
			desired=_navigate(arena.player.position,delta)
	else:
		if sight and distance>=4.2 and distance<=7 and _attack_cd<=0:
			_begin_attack(offset)
		elif sight and distance<4.2:
			desired=(-offset.normalized()+tangent*0.5).normalized()
		elif sight and distance<=7:
			desired=tangent
		else:
			desired=_navigate(arena.player.position,delta)
	if _windup<=0:
		_state="chase"
		velocity=_steer(desired)*(3.2 if kind=="scout" else 2.5)
		move_and_slide()
		position.y=0
		if velocity.length()>0.1:
			_face(velocity,delta)
			_play_motion("run")
	_sync_record()

func _navigate(target: Vector3, delta: float) -> Vector3:
	nav_clock-=delta
	if nav_clock<=0:
		nav_clock=0.15
		nav_direction=arena.academy.walk_direction(position,target)
	return nav_direction

func on_defeated() -> void:
	if is_instance_valid(rush_marker): rush_marker.queue_free()
	if is_instance_valid(blast_marker): blast_marker.queue_free()
	super.on_defeated()
