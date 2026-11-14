extends SceneTree
var a
var checks:=0
var failures: Array[String]=[]
func _initialize() -> void:call_deferred("run")
func check(ok: bool, message: String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func run() -> void:
	a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	a.hub.store.path="user://pc_controls_test.json"
	a.start_game();a.bots_active=false
	for node in [a,a.player,a.pan_skills,a.passive_items,a.wanxiang]:node.set_physics_process(false)
	await physics_frame
	a.hub.update_setting("screen_relative_movement",true)
	Input.action_press("forward")
	var direction: Vector3=a.player.movement_direction()
	var start: Vector2=a.camera.unproject_position(a.player.position)
	var end: Vector2=a.camera.unproject_position(a.player.position+direction)
	check(absf(end.x-start.x)<.01 and end.y<start.y,"forward maps to screen up")
	a.player.dash_cd=0;a.player.try_dash()
	check(a.player.dash_direction.dot(direction)>.9999,"dash uses the same movement frame")
	a.player._clear_motion_state()
	a.hub.update_setting("screen_relative_movement",false)
	Input.action_press("forward")
	check(a.player.movement_direction()==Vector3.FORWARD,"legacy movement remains available")
	var store=preload("res://meta/profile_store.gd").new("user://pc_controls_test.json")
	check(not store.data.settings.screen_relative_movement,"movement preference persists")
	Input.action_release("forward")
	a.pan_skills.reset();a.pan_skills.shield_throw_cd=.08
	check(a.action_buffer.request(a,"shield_throw"),"near-ready input is accepted")
	check(a.pan_skills._shield.is_empty(),"buffer does not bypass cooldown")
	a.pan_skills._physics_process(.09);a.action_buffer.tick(a,.09)
	check(not a.pan_skills._shield.is_empty() and a.action_buffer.action.is_empty(),"buffer executes exactly once when ready")
	var cd: float=a.pan_skills.shield_throw_cd
	a.action_buffer.tick(a,.01);check(a.pan_skills.shield_throw_cd==cd,"consumed input never repeats")
	a.pan_skills.reset();a.pan_skills.shield_throw_cd=2
	check(not a.action_buffer.request(a,"shield_throw") and a.action_buffer.action.is_empty(),"long cooldown cannot create a delayed surprise cast")
	a.pan_skills.shield_throw_cd=.1;a.action_buffer.request(a,"shield_throw")
	a._suspend_input();a.pan_skills.shield_throw_cd=0;a.action_buffer.tick(a,.02)
	check(a.pan_skills._shield.is_empty(),"modal cancels queued action")
	a.player.dash_cd=.1;a.action_buffer.request(a,"dash")
	a.player.rules.alive=false;a.action_buffer.tick(a,.05)
	check(a.action_buffer.action.is_empty(),"death cancels queued action")
	a.player.rules.alive=true;a.player.dash_cd=.1
	a.action_buffer.request(a,"dash");a.action_buffer.tick(a,.2)
	check(a.action_buffer.action.is_empty() and a.player.dash_time==0,"expired input cannot fire")
	a.pan_skills.shield_throw_cd=.1;a.action_buffer.request(a,"shield_throw")
	a.pan_skills.storm_cd=.1;a.action_buffer.request(a,"storm")
	check(a.action_buffer.action=="storm","most recent intentional action replaces the old one")
	a.action_buffer.clear();a.menu_open=true
	check(not a.action_buffer.request(a,"dash"),"menu rejects new inputs")
	a.menu_open=false;a.pan_skills.reset();a.player.dash_time=.1
	check(a.action_buffer.request(a,"shield_throw"),"cast near dash end can be buffered")
	a.player.dash_time=0;a.action_buffer.tick(a,.1)
	check(not a.pan_skills._shield.is_empty(),"buffer links dash into shield")
	# UI form changes do not reset cooldowns; the selected form is reflected in HUD.
	a.growth.select_shield_form("orbit",true);a._update_hud()
	check(a.hud._skill_cooldowns.shield_throw_cd.title_label.text=="环卫飞盾","HUD identifies the actual form")
	var expected: float=a.pan_skills.shield_throw_cd
	a.growth.select_shield_form("lattice",true);a.pan_skills.clear();a._update_hud()
	check(a.pan_skills.shield_throw_cd==expected,"training form replacement cannot reset cooldown")
	check(a.hud._skill_cooldowns.shield_throw_cd.icon.get_child(0).icon_id=="form_lattice","HUD form has its own icon")
	a.hub.settings_tab="操作";a.hub.settings();await process_frame
	a.hub.wanxiang_view.show(a.hub,"飞盾演化")
	await process_frame
	a.free();await process_frame
	DirAccess.remove_absolute("user://pc_controls_test.json")
	print("PC_CONTROLS_TEST checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
