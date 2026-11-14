extends SceneTree
## Controller isolation plus real Godot solid-body/LOS queries, without OS input.
const NPC = preload("res://actors/npc_agent.gd")
var checks := 0
var failures: Array[String] = []

class FakeRules extends RefCounted:
	var alive := true
	var hp := 1000.0
class FakePlayer extends Node3D:
	var rules := FakeRules.new()
	var received: Array[Dictionary] = []
	func receive_hit(amount: float, origin: Vector3) -> Dictionary:
		if not rules.alive: return {"hp_damage":0.0,"killed":false}
		received.append({"amount":amount,"origin":origin})
		rules.hp = maxf(0.0,rules.hp-amount)
		rules.alive = rules.hp>0.0
		return {"hp_damage":amount,"killed":not rules.alive}
class FakeArena extends Node3D:
	var player := FakePlayer.new()
	var running := true
	var bots_active := true
	var blocked := false
	var packets: Array[Dictionary] = []
	var projectiles: Array[Dictionary] = []
	var rewards := 0
	func _ready() -> void: add_child(player)
	func is_simulating() -> bool: return running
	func get_play_bounds() -> Rect2: return Rect2(-30,-30,60,60)
	func _clear_path(from: Vector3,to: Vector3) -> bool:
		if blocked: return false
		var ray := PhysicsRayQueryParameters3D.create(from+Vector3.UP*.8,to+Vector3.UP*.8,1)
		return get_world_3d().direct_space_state.intersect_ray(ray).is_empty()
	func _handle_player_hit(packet: Dictionary) -> void: packets.append(packet)
	func _spawn_projectile(origin: Vector3,direction: Vector3,damage: float=28.0,speed: float=7.0) -> void:
		projectiles.append({"origin":origin,"direction":direction,"damage":damage,"speed":speed})

func _initialize() -> void: call_deferred("_run")
func _check(condition: bool,message: String) -> void:
	checks += 1
	if not condition: failures.append(message)
func _near(actual: float,expected: float,message: String) -> void:
	_check(absf(actual-expected)<0.0001,"%s (%.4f expected %.4f)" % [message,actual,expected])
func _host() -> FakeArena:
	var host := FakeArena.new()
	root.add_child(host)
	return host
func _npc(host: FakeArena,kind: String,spawn: Vector3=Vector3.ZERO) -> CharacterBody3D:
	var npc := NPC.new()
	var record := {"id":"test_"+kind,"npc_kind":kind,"spawn":spawn,"position":spawn,"hp":140.0 if kind=="scout" else 120.0,"max_hp":140.0 if kind=="scout" else 120.0,"alive":true}
	npc.setup(host,record)
	host.add_child(npc)
	npc.set_physics_process(false)
	return npc
func _ticks(npc: CharacterBody3D,duration: float) -> void:
	var remaining := duration
	while remaining>0.000001:
		var step := minf(1.0/60.0,remaining)
		npc._physics_process(step)
		remaining-=step
func _dispose(host: FakeArena) -> void:
	root.remove_child(host)
	host.queue_free()

func _run() -> void:
	var host := _host()
	host.player.position = Vector3(20,0,20)
	var npc := _npc(host,"scout")
	_check(npc.record["node"]==npc and npc.record["kind"]=="npc" and npc.kind=="scout","setup binds the shared NPC record")
	_check(npc.collision_mask==1 and npc.collision_layer==4,"NPC body collides with the solid-world layer")
	_check(npc.physics_interpolation_mode==Node.PHYSICS_INTERPOLATION_MODE_ON,"NPC moving body enables interpolation")
	_ticks(npc,1.0)
	_check(npc.global_position.length()>0.5 and npc.snapshot()["state"]=="patrol","unalerted scout patrols around its spawn")
	_check(host.player.received.is_empty(),"patrol cannot damage an out-of-range player")
	_check(npc.record["position"].is_equal_approx(npc.global_position),"record positions track the CharacterBody")
	_dispose(host)

	host = _host()
	host.player.position=Vector3(5,0,0)
	npc=_npc(host,"scout")
	_ticks(npc,0.8)
	_check(npc.global_position.x>1.5 and npc.snapshot()["state"]=="chase","scout recognizes and pursues a visible player within nine metres")
	_near(npc.velocity.length(),2.5,"scout chase speed is 2.5 metres per second")
	_check(npc.facing.x>0.9,"visual facing follows chase direction")
	_dispose(host)

	host=_host()
	host.player.position=Vector3(1.2,0,0)
	npc=_npc(host,"scout")
	npc._physics_process(1.0/60.0)
	_check(npc.snapshot()["state"]=="windup" and npc._warning.visible,"scout displays a directional melee warning")
	_near(npc.snapshot()["windup"],0.45,"scout warning starts with a full 0.45 seconds")
	_ticks(npc,0.4)
	_check(host.player.received.is_empty(),"melee cannot land before the warning completes")
	_ticks(npc,0.06)
	_check(host.player.received.size()==1 and host.packets.size()==1,"melee releases one receive_hit and one arena callback")
	_near(host.player.received[0]["amount"],22.0,"scout damage is a fixed 22 without hero bonuses")
	_check(not npc._warning.visible,"warning is removed after the attack")
	_ticks(npc,0.95)
	_check(host.player.received.size()==1,"scout cooldown prevents an immediate second attack")
	_ticks(npc,0.8)
	_check(host.player.received.size()==2,"scout can attack again after its 1.6 second cycle")
	_dispose(host)

	host=_host()
	host.player.position=Vector3(1.2,0,0)
	npc=_npc(host,"scout")
	npc._physics_process(0.016)
	host.player.position=Vector3(-1.2,0,0)
	_ticks(npc,0.5)
	_check(host.player.received.is_empty(),"sidestepping behind a locked melee warning avoids the strike")
	_dispose(host)

	host=_host()
	host.player.position=Vector3(1.2,0,0)
	npc=_npc(host,"scout")
	npc._physics_process(0.016)
	host.blocked=true
	_ticks(npc,0.5)
	_check(host.player.received.is_empty(),"a wall appearing during warning prevents melee damage")
	_dispose(host)

	host=_host()
	host.player.position=Vector3(6,0,0)
	npc=_npc(host,"gunner")
	npc._physics_process(0.016)
	_check(npc.snapshot()["state"]=="windup" and npc._warning.visible,"gunner displays its aim line before firing")
	_near(npc.snapshot()["windup"],0.5,"gunner warning lasts half a second")
	_ticks(npc,0.45)
	_check(host.projectiles.is_empty(),"gunner never fires early")
	_ticks(npc,0.06)
	_check(host.projectiles.size()==1,"gunner releases exactly one projectile after warning")
	_near(host.projectiles[0]["damage"],18.0,"gunner passes 18 damage to the arena projectile")
	_near(host.projectiles[0]["speed"],5.0,"gunner passes 5 metres per second projectile speed")
	_check(host.projectiles[0]["direction"].x>0.99,"gunner projectile follows its telegraphed aim")
	_ticks(npc,1.0)
	_check(host.projectiles.size()==1,"gunner cooldown prevents duplicate shots")
	_dispose(host)

	host=_host()
	host.player.position=Vector3(2,0,0)
	npc=_npc(host,"gunner")
	_ticks(npc,0.6)
	_check(npc.global_position.x < -0.8 and host.projectiles.is_empty(),"gunner retreats when the player is too close")
	_near(npc.velocity.length(),2.0,"gunner movement speed is 2 metres per second")
	_dispose(host)

	host=_host()
	host.player.position=Vector3(9,0,0)
	npc=_npc(host,"gunner")
	_ticks(npc,0.6)
	_check(npc.global_position.x>0.8,"gunner approaches a player beyond its preferred firing distance")
	_dispose(host)

	# Modals, disabled enemy AI and dead players freeze the whole pending attack.
	for gate in ["modal","bots","player"]:
		host=_host()
		host.player.position=Vector3(1.2,0,0)
		npc=_npc(host,"scout")
		npc._physics_process(0.016)
		var state: Dictionary=npc.snapshot()
		if gate=="modal": host.running=false
		elif gate=="bots": host.bots_active=false
		else: host.player.rules.alive=false
		_ticks(npc,2.0)
		_near(npc.snapshot()["windup"],state["windup"],gate+" freezes warning time")
		_near(npc.snapshot()["attack_cd"],state["attack_cd"],gate+" freezes attack cooldown")
		_check(npc.global_position.is_equal_approx(state["position"]),gate+" freezes NPC movement")
		_check(host.player.received.is_empty(),gate+" prevents delayed damage")
		if npc.animation!=null: _check(not npc.animation.active,gate+" freezes skeletal animation")
		_dispose(host)

	# Root notification and physics observation must share the same death transition.
	host=_host()
	host.player.position=Vector3(1.2,0,0)
	npc=_npc(host,"scout",Vector3(0,0,0))
	npc._physics_process(0.016)
	npc.record["alive"]=false
	npc.on_defeated()
	_check(npc.visible and not npc._warning.visible,"defeat preserves a short death pose while cancelling the telegraph")
	_check(npc.collision_layer==0 and npc.collision_mask==0,"defeated body cannot block movement")
	_ticks(npc,0.3)
	var death_left: float=npc.snapshot()["respawn_left"]
	npc.on_defeated()
	_near(npc.snapshot()["respawn_left"],death_left,"duplicate death notifications cannot restart the respawn timer")
	_ticks(npc,0.4)
	_check(not npc.visible and not npc.record["alive"],"NPC hides after the 0.65 second death display")
	_check(host.player.received.is_empty() and host.rewards==0,"defeat cannot release delayed damage or generate rewards")
	host.running=false
	death_left=npc.snapshot()["respawn_left"]
	_ticks(npc,2.0)
	_near(npc.snapshot()["respawn_left"],death_left,"modal pause freezes NPC respawn countdown")
	host.running=true
	npc.global_position=Vector3(10,0,10)
	_ticks(npc,7.31)
	_check(npc.visible and npc.record["alive"],"NPC revives eight simulation seconds after defeat")
	_near(npc.record["hp"],140.0,"revive restores the per-record maximum HP")
	_check(npc.global_position.is_equal_approx(npc.spawn_position),"revive teleports to the original spawn")
	_check(npc.velocity.is_zero_approx() and npc.snapshot()["windup"]==0.0,"revive clears movement and old warnings")
	_check(npc.snapshot()["respawns"]==1,"automatic respawn happens exactly once")
	_check(npc.collision_layer==4 and npc.collision_mask==1,"revive restores solid-world collision settings")
	_dispose(host)

	host=_host()
	host.player.position=Vector3(6,0,0)
	npc=_npc(host,"gunner")
	npc._physics_process(0.016)
	npc.record["alive"]=false
	_ticks(npc,1.0)
	_check(host.projectiles.is_empty(),"shared-record death detection cancels a pending gunner projectile without an explicit callback")
	_dispose(host)

	# Disabling live enemy AI must not freeze corpses, death playback or respawn.
	host=_host()
	host.player.position=Vector3(1.2,0,0)
	npc=_npc(host,"scout")
	host.bots_active=false
	npc.record["alive"]=false
	npc.on_defeated()
	_check(npc.animation!=null and npc.animation.active,"defeat plays its animation even when live enemy AI is paused")
	_ticks(npc,0.7)
	_check(not npc.visible and not npc.record["alive"],"paused enemy AI still allows the corpse to disappear after 0.65 seconds")
	_near(npc.snapshot()["respawn_left"],7.3,"paused enemy AI still advances the eight-second respawn clock")
	_ticks(npc,7.31)
	_check(npc.record["alive"] and npc.visible and npc.snapshot()["respawns"]==1,"NPC respawns once after eight battle-simulation seconds with AI paused")
	var revived_position: Vector3=npc.global_position
	_ticks(npc,1.0)
	_check(npc.global_position.is_equal_approx(revived_position) and npc.velocity.is_zero_approx() and host.player.received.is_empty(),"revived NPC stays motionless and cannot attack until AI resumes")
	_check(npc.animation!=null and not npc.animation.active,"revived idle skeleton remains paused with live enemy AI")
	_dispose(host)

	# Real PhysicsServer capsule probes and sliding around a finite stone obstacle.
	host=_host()
	host.player.position=Vector3(3,0,0)
	var wall:=StaticBody3D.new()
	wall.collision_layer=1
	wall.collision_mask=0
	var collision:=CollisionShape3D.new()
	var box:=BoxShape3D.new()
	box.size=Vector3(0.8,2,1.8)
	collision.shape=box
	wall.add_child(collision)
	host.add_child(wall)
	wall.position=Vector3(0,1,0)
	npc=_npc(host,"scout",Vector3(-2.5,0,0))
	await physics_frame
	await physics_frame
	_check(not host._clear_path(npc.global_position,host.player.global_position),"real wall blocks NPC line of sight")
	npc._alert_remaining=4.0
	npc._last_seen=host.player.global_position
	var crossed_solid:=false
	for i in range(240):
		npc._physics_process(1.0/60.0)
		# Capsule-vs-box clearance has rounded corners, not an expanded rectangle.
		var separation:=Vector2(maxf(absf(npc.global_position.x)-0.4,0.0),maxf(absf(npc.global_position.z)-0.9,0.0))
		if separation.length()<0.33:
			crossed_solid=true
	_check(not crossed_solid,"CharacterBody and capsule probes do not tunnel through a solid wall")
	_check(npc.global_position.x>0.5,"local steering can route around a finite wall while pursuing last seen position")
	_dispose(host)

	# Final assets must be the authored rigs once the model import has completed.
	for kind in ["scout","gunner"]:
		host=_host()
		host.player.position=Vector3(20,0,20)
		npc=_npc(host,kind)
		_check(npc.snapshot()["real_model"] and npc.animation!=null,kind+" loads the authored model and AnimationPlayer")
		if npc.animation!=null:
			_check(npc.animation.callback_mode_process==AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_PHYSICS,kind+" skeleton uses the physics clock")
			for motion in ["idle","run","attack","hurt","death"]:
				_check(npc.animation.has_animation(motion),kind+" provides the authored "+motion+" animation")
		_dispose(host)
	await process_frame
	if failures.is_empty():
		print("PASS: %d NPC agent checks" % checks)
		quit(0)
	else:
		for failure in failures: printerr("FAIL: ",failure)
		printerr("FAILED: %d of %d NPC checks" % [failures.size(),checks])
		quit(1)
