extends SceneTree
var arena
var controls
var checks:=0
var failures: Array[String]=[]
func _initialize() -> void:call_deferred("run")
func check(ok: bool, label: String) -> void:
	checks+=1
	if not ok:failures.append(label);push_error(label)
func frames(n:=3) -> void:
	for i in range(n):await physics_frame
func touch(index: int, at: Vector2, pressed: bool, canceled:=false) -> void:
	var e:=InputEventScreenTouch.new();e.index=index;e.position=at;e.pressed=pressed;e.canceled=canceled
	root.push_input(e,true)
func drag(index: int, at: Vector2) -> void:
	var e:=InputEventScreenDrag.new();e.index=index;e.position=at
	root.push_input(e,true)
func run() -> void:
	arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);arena.sfx.clear()
	controls=arena.mobile_controls
	check(arena.mobile_enabled and controls!=null,"mobile boot creates touch controls")
	check(not quit_on_go_back and not auto_accept_quit,"Android system back must not invoke the engine default quit")
	check(not controls.active() and arena.hub.page=="lobby","lobby blocks gameplay touches")
	check(Engine.max_fps==30 and root.msaa_3d==0,"mobile defaults use 30fps without MSAA")
	for dimensions in [Vector2(1440,900),Vector2(1600,900),Vector2(2000,900),Vector2(1800,900)]:
		controls.forced_safe=Rect2(Vector2(48,0),dimensions-Vector2(96,32));controls.layout()
		for id in controls.BUTTONS:
			var p: Vector2=controls.centers[id];var r: float=controls.radii[id]
			check(controls.safe.encloses(Rect2(p-Vector2.ONE*r,Vector2.ONE*r*2)),"control stays inside cutout safe area: "+id+str(dimensions))
		for i in range(controls.BUTTONS.size()):
			for j in range(i+1,controls.BUTTONS.size()):
				var a: String=controls.BUTTONS[i];var b: String=controls.BUTTONS[j]
				check(controls.centers[a].distance_to(controls.centers[b])>controls.radii[a]+controls.radii[b],"touch targets don't overlap: "+a+"/"+b)
	controls.forced_safe=Rect2();controls.layout()
	arena.start_game();arena.bots_active=false
	await frames()
	check(controls.active(),"training enables touch controls")
	var origin: Vector3=arena.player.position
	touch(4,controls.joystick,true);drag(4,controls.joystick+Vector2(90,0))
	await frames(10)
	check((arena.player.position-origin).dot(arena.screen_movement(Vector2.RIGHT))>0.25,"joystick actually moves player in screen direction")
	touch(9,controls.centers.attack,true);await frames(2)
	check(arena.player.attack_held and arena.player.attack_cd>0,"second finger holds real attack while moving")
	touch(9,controls.centers.attack,false)
	check(not arena.player.attack_held and controls.move_vector.length()>.8,"attack release preserves movement finger")
	touch(4,controls.joystick,false)
	check(controls.move_vector.is_zero_approx(),"movement stops on its finger release")
	arena.player.attack_time=0
	touch(10,controls.centers.block,true);drag(10,controls.centers.block+Vector2(-70,0));await frames()
	check(arena.player.blocking and arena.player.aim.dot(arena.screen_movement(Vector2.LEFT))>.9,"guard drag turns real character toward screen direction")
	touch(10,controls.centers.block,false,true);await frames()
	check(not Input.is_action_pressed("block") and not arena.player.blocking,"OS touch cancellation releases guard")
	touch(11,controls.centers.shield_throw,true)
	check(arena.pan_skills.shield_throw_cd==0,"skill does not fire on finger down")
	drag(11,controls.centers.shield_throw+Vector2(80,0))
	touch(11,controls.centers.shield_throw+Vector2(80,0),false)
	check(arena.pan_skills.shield_throw_cd>0,"drag release casts real hero skill")
	check(arena.player.aim.dot(arena.screen_movement(Vector2.RIGHT))>.9,"skill uses dragged aim on release")
	var spell: String=arena.growth.spell_slots[0]
	touch(12,controls.centers.arcane_a,true)
	drag(12,controls.centers.arcane_a+Vector2(260,0))
	touch(12,controls.centers.arcane_a+Vector2(260,0),false)
	check(float(arena.wanxiang.cooldowns.get(spell,0))==0,"dragging out cancels spell without spending cooldown")
	touch(12,controls.centers.arcane_a,true);touch(12,controls.centers.arcane_a,false)
	check(float(arena.wanxiang.cooldowns.get(spell,0))>0,"tap casts secret spell with assisted aim")
	touch(13,controls.centers.overview,true);arena._process(.1)
	check(arena.overview,"hold map shows overview")
	touch(13,controls.centers.overview,false);arena._process(.1)
	check(not arena.overview,"release map restores camera")
	touch(14,controls.joystick,true);drag(14,controls.joystick+Vector2(60,0))
	touch(15,controls.centers.attack,true)
	tarena_pause()
	check(controls.fingers.is_empty() and controls.move_vector.is_zero_approx() and not arena.player.attack_held,"pause cancels every finger and held attack")
	var position: Vector3=arena.player.position
	touch(16,controls.joystick,true);drag(16,controls.joystick+Vector2(80,0));await frames()
	check(arena.player.position.is_equal_approx(position) and controls.fingers.is_empty(),"menu touches never leak into gameplay")
	arena.hub.close()
	tarena_pause_background()
	check(arena.app_suspended and arena.hub.page=="pause" and not arena.is_simulating(),"background pauses simulation")
	arena._notification(Node.NOTIFICATION_APPLICATION_RESUMED)
	check(not arena.app_suspended and not arena.is_simulating(),"return from background waits for manual resume")
	arena.mobile_back();check(arena.is_simulating(),"Android back closes pause menu")
	arena.hub.settings();arena.mobile_back();check(arena.hub.page=="pause","back from settings returns to pause")
	arena.hub.close()
	# The action buttons preserve all three hero kits.
	for hero in ["pan","xian","deng"]:
		arena.running=false;arena.select_hero(hero);arena.running=true
		arena.pan_skills.reset();arena.player.dash_time=0;arena.player.attack_time=0
		touch(21,controls.centers.shield_throw,true);touch(21,controls.centers.shield_throw,false)
		check(arena.pan_skills.shield_throw_cd>0,"mobile active skill for "+hero)
	# Real adventure event interaction opens the existing event menu.
	arena.running=false;arena.start_adventure();await frames(6);arena.bots_active=false
	arena.player.position=arena.adventure.exploration.sites[0].at
	arena.player.reset_physics_interpolation()
	touch(22,controls.centers.interact,true);touch(22,controls.centers.interact,false)
	check(arena.choosing and is_instance_valid(arena.adventure.exploration.modal),"touch interaction opens adventure event")
	check(not arena.hud._root.get_node("CombatMedallions").visible,"desktop skill bar replaced on phone")
	arena.queue_free();await process_frame
	print("MOBILE_CONTROLS checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
func tarena_pause() -> void:arena.hub.pause_menu()
func tarena_pause_background() -> void:arena._notification(Node.NOTIFICATION_APPLICATION_PAUSED)
