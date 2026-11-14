extends Node3D
## Local vertical slice. World owns authoritative geometry; CombatRules owns resources.
const PlayerScript = preload("res://actors/shield_guard.gd")
const HUDScript = preload("res://ui/slice_hud.gd")
const RulesScript = preload("res://combat/combat_rules.gd")
const AcademyScript = preload("res://world/academy_world.gd")
const ChapterLayout = preload("res://adventure/chapter_layout.gd")
const PanSkillsScript = preload("res://combat/hero_skills.gd")
const HeroCatalog = preload("res://combat/hero_catalog.gd")
const ArtifactDisplayScript = preload("res://world/artifact_display.gd")
const CombatVFXScript = preload("res://vfx/combat_vfx.gd")
const GrowthScript = preload("res://combat/growth_rules.gd")
const PassiveItemsScript = preload("res://combat/passive_items.gd")
const NPCScript = preload("res://actors/npc_agent.gd")
const LootScript = preload("res://world/loot_pickups.gd")
const MobilePlatform = preload("res://mobile/platform.gd")
var mobile_enabled:=MobilePlatform.enabled()
var mobile_controls
var app_suspended:=false
const CAMERA_OFFSET := Vector3(14, 20, 20)
const ITEMS := ["artifact_charge_pin", "artifact_conduction_ring", "artifact_echo_coil"]
const GOLD := Color("f0b85b")
const CYAN := Color("7eddd1")
const RED := Color("f57f60")

var hub
var menu_open := false
var hero_id := "pan"
var hero_selector
var adventure
var player
var hud
var camera: Camera3D
var actors := Node3D.new()
var effects := Node3D.new()
var enemy_records: Array[Dictionary] = []
var totems: Array[Dictionary] = []
var bullets: Array[Dictionary] = []
var orbs: Array[Dictionary] = []
var asset_cache: Dictionary = {}
var sfx: Dictionary = {}
var running := false
var choosing := false
var help_open := false
var completed := false
var trial_finished := false
var bots_active := true
var elapsed := 0.0
var xp := 0
var level := 1
var pending_rewards: Array[int] = []
var kills := 0
var blocks := 0
var arc_hits := 0
var conductor_visits := 0
var shield_earned := 0.0
var death_timer := -1.0
var deaths := 0
var next_id := 1
var hud_timer := 0.0
var aim_marker: Node3D
var smoke_mode := false
var capture_path := ""
var quiet_capture := false
var rng := RandomNumberGenerator.new()
var world_font := preload("res://assets/fonts/NotoSansCJKsc-Regular.otf")
var academy: Node3D
var caches: Array[Dictionary] = []
var camera_zoom := 16.0
var overview := false
var pan_skills: Node3D
var artifact_display: Node3D
var combat_vfx: Node3D
var passive_items: Node3D
var growth
var wanxiang
var loot_pickups: Node3D
var orb_clock := 0.0
var dash_effect_origin := Vector3.ZERO
var action_buffer=preload("res://combat/action_buffer.gd").new()
var damage_report=preload("res://combat/damage_report.gd").new()
var screen_relative_movement:=true
var sound_gates: Dictionary={}
var combat_text

func _ready() -> void:
	MobilePlatform.configure(get_window())
	if DisplayServer.get_name() != "headless":
		DisplayServer.window_set_title("万象试炼 · 万象军团 v0.29" if OS.has_feature("macos") and not MobilePlatform.enabled() else "万象试炼 · 万象军团 v0.25")
	rng.seed = 2709
	for argument in OS.get_cmdline_user_args():
		if argument == "--smoke-test":
			smoke_mode = true
		if argument.begins_with("--capture="):
			capture_path = argument.trim_prefix("--capture=")
		if argument == "--quit-after-capture":
			quiet_capture = true
	_configure_inputs()
	_build_environment()
	add_child(actors)
	add_child(effects)
	effects.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	player = PlayerScript.new()
	player.name = "Pan"
	player.arena = self
	actors.add_child(player)
	player.position = get_spawn_position()
	player.reset_physics_interpolation()
	growth = GrowthScript.new(player.rules)
	player.block_indicator = _arc_mesh(1.12, 0.09, 120.0, CYAN)
	player.add_child(player.block_indicator)
	player.block_indicator.position.y = 0.06
	player.block_indicator.visible = false
	var feet := _ring(0.52, 0.04, Color("74aaa0"))
	player.add_child(feet)
	feet.position.y = 0.025
	_build_camera()
	aim_marker = _ring(0.18, 0.022, GOLD)
	add_child(aim_marker)
	aim_marker.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	hud = HUDScript.new()
	add_child(hud)
	hud.set_map_geometry(academy.map_geometry())
	hud.start_requested.connect(request_hero_selection.bind("training"))
	hud.adventure_requested.connect(request_hero_selection.bind("adventure"))
	hud.restart_requested.connect(restart_game)
	hud.upgrade_selected.connect(_equip_reward)
	hud.training_toggled.connect(_toggle_training)
	hud.help_toggled.connect(_toggle_menu)
	combat_vfx = CombatVFXScript.new()
	combat_vfx.arena = self
	add_child(combat_vfx)
	combat_text=preload("res://vfx/combat_text.gd").new()
	combat_text.arena=self
	add_child(combat_text)
	pan_skills = PanSkillsScript.new()
	pan_skills.arena = self
	add_child(pan_skills)
	wanxiang = preload("res://combat/wanxiang_reactions.gd").new()
	wanxiang.arena = self
	add_child(wanxiang)
	hud.build_requested.connect(func(): hub.wanxiang_page())
	passive_items = PassiveItemsScript.new()
	passive_items.arena = self
	add_child(passive_items)
	loot_pickups = LootScript.new()
	loot_pickups.arena = self
	add_child(loot_pickups)
	_load_audio()
	_spawn_roster()
	_spawn_npc_roster()
	_spawn_initial_orbs()
	_spawn_caches()
	artifact_display = ArtifactDisplayScript.new()
	add_child(artifact_display)
	artifact_display.build(self)
	_update_hud()
	hub=preload("res://ui/game_hub.gd").new()
	hub.name="GameHub"
	add_child(hub)
	hub.setup(self)
	if mobile_enabled:
		hud.configure_mobile()
		mobile_controls=preload("res://mobile/touch_controls.gd").new()
		mobile_controls.arena=self
		add_child(mobile_controls)
	if smoke_mode:
		_run_smoke.call_deferred()
	elif not capture_path.is_empty():
		_capture_when_ready.call_deferred()

func _configure_inputs() -> void:
	for action in {"arcane_a":KEY_3,"arcane_b":KEY_4,"builds":KEY_B}:
		if not InputMap.has_action(action):InputMap.add_action(action)
		var key := InputEventKey.new();key.physical_keycode={"arcane_a":KEY_3,"arcane_b":KEY_4,"builds":KEY_B}[action]
		InputMap.action_add_event(action,key)
	var keys := {"left":[KEY_A,KEY_LEFT], "right":[KEY_D,KEY_RIGHT], "forward":[KEY_W,KEY_UP], "back":[KEY_S,KEY_DOWN], "block":[KEY_Q], "dash":[KEY_SPACE], "totem":[KEY_E], "help":[KEY_ESCAPE], "restart":[KEY_R], "interact":[KEY_F], "overview":[KEY_TAB], "shield_throw":[KEY_1], "storm":[KEY_2]}
	for action in keys:
		if not InputMap.has_action(action):
			InputMap.add_action(action)
		for key in keys[action]:
			var event := InputEventKey.new()
			event.physical_keycode = key
			if not InputMap.action_has_event(action, event):
				InputMap.action_add_event(action, event)
	if not InputMap.has_action("mouse_aim"):
		InputMap.add_action("mouse_aim")
	var aim_button := InputEventMouseButton.new()
	aim_button.button_index = MOUSE_BUTTON_RIGHT
	if not InputMap.action_has_event("mouse_aim", aim_button):
		InputMap.action_add_event("mouse_aim", aim_button)

func _input(event: InputEvent) -> void:
	if mobile_enabled:return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed and player != null:
		player.attack_held = false

func _unhandled_input(event: InputEvent) -> void:
	if mobile_enabled and event is InputEventMouse:return
	if event.is_action_pressed("builds") and not choosing:
		if hub.page == "wanxiang":hub.close()
		else:hub.wanxiang_page()
		return
	if is_simulating() and wanxiang != null:
		if event.is_action_pressed("arcane_a"):wanxiang.cast(0);return
		if event.is_action_pressed("arcane_b"):wanxiang.cast(1);return
	if event.is_action_pressed("help") and running:
		_toggle_menu()
		return
	if event.is_action_pressed("restart") and not menu_open and (completed or running):
		restart_game()
		return
	if not is_simulating():
		return
	if event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			camera_zoom = maxf(12.0, camera_zoom - 1.5)
			return
		if event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			camera_zoom = minf(28.0, camera_zoom + 1.5)
			return
	if event.is_action_pressed("interact"):
		if adventure!=null and adventure.exploration!=null:adventure.exploration.interact()
		else:_open_nearby_cache()
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		player.attack_held = true
		action_buffer.request(self,"attack")
	elif event.is_action_pressed("dash"):
		action_buffer.request(self,"dash")
	elif event.is_action_pressed("totem"):
		action_buffer.request(self,"totem")
	elif event.is_action_pressed("shield_throw"):
		action_buffer.request(self,"shield_throw")
	elif event.is_action_pressed("storm"):
		action_buffer.request(self,"storm")

func is_simulating() -> bool:
	return running and not app_suspended and not menu_open and not choosing and not help_open and not completed and not smoke_mode and (adventure == null or adventure.phase in ["combat","explore"])

func request_hero_selection(mode: String) -> void:
	if running or is_instance_valid(hero_selector): return
	if hub!=null:hub.close()
	hero_selector=preload("res://ui/hero_select.gd").new()
	add_child(hero_selector)
	hero_selector.open(self,mode)

func select_hero(id: String) -> bool:
	if running or not HeroCatalog.HEROES.has(id): return false
	hero_id=id
	player.set_hero(id)
	growth.set_hero(id)
	player.rules.hp=player.rules.max_hp
	player.rules.guard=player.rules.max_guard
	hud.configure_hero(id,growth.NAMES)
	return true

func start_adventure() -> void:
	if hub!=null:hub.close()
	if adventure != null: return
	adventure = preload("res://adventure/chapter_run.gd").new()
	add_child(adventure)
	adventure.begin(self)

func start_game() -> void:
	if hub!=null:hub.close()
	running = true
	hud.hide_intro()
	hud.show_toast("收集灵尘升级 · 击败巡庭斥候 / 焰弹投手，拾取掉落的真实奇物")
	_sound("pickup")

func restart_game() -> void:
	get_tree().reload_current_scene()

func _toggle_training() -> void:
	if completed:
		completed = false
		bots_active = true
		hud.show_toast("继续自由训练 · 可用右上角按钮暂停守卫射击")
		_update_hud()
		return
	bots_active = not bots_active
	hud.show_toast("敌人行动已恢复" if bots_active else "敌人行动已暂停，可以自由探索与搭配道具")
	_update_hud()

func _toggle_menu() -> void:
	if is_instance_valid(hero_selector):
		hero_selector.back()
		return
	if not running:
		if hub.page!="lobby":hub.lobby()
		return
	if choosing or completed:return
	if help_open:_toggle_help()
	elif menu_open:hub.close()
	else:hub.pause_menu()

func _toggle_help() -> void:
	if choosing or completed:
		return
	help_open = not help_open
	if help_open:
		_suspend_input()
	hud.show_help(help_open)
	_update_hud()

func _suspend_input() -> void:
	action_buffer.clear()
	if mobile_controls!=null:mobile_controls.release_all()
	# Modal UI must not leave held inputs armed or release a stored arc at its cursor.
	player.attack_held = false
	player.blocking = false
	player.block_time = 0.0
	player.velocity = Vector3.ZERO
	if player.block_indicator != null:
		player.block_indicator.visible = false

func _process(delta: float) -> void:
	if player == null:
		return
	# Render-time tracking uses the same interpolated position shown on screen.
	# Reading the raw 60-Hz body position here made the camera chase a staircase.
	var render_position: Vector3 = player.get_global_transform_interpolated().origin
	overview = (Input.is_action_pressed("overview") or (mobile_controls!=null and mobile_controls.map_held)) and running and not menu_open and not choosing and not help_open
	var focus := camera_focus(render_position,overview)
	var offset_scale:=maxf(1.,get_play_bounds().size.length()*.65/CAMERA_OFFSET.length()) if overview else 1.
	var target_position := focus + CAMERA_OFFSET*offset_scale
	camera.global_position = camera.global_position.lerp(target_position, 1.0 - exp(-9.0 * delta))
	camera.size = lerpf(camera.size, overview_zoom() if overview else camera_zoom, 1.0 - exp(-10.0 * delta))
	var ground := mouse_ground_point()
	aim_marker.position = ground + Vector3.UP * 0.035
	aim_marker.visible = running and not menu_open and not choosing and not help_open and (not mobile_enabled or (mobile_controls!=null and mobile_controls.aiming()))
	hud_timer += delta
	if hud_timer >= 0.075:
		hud_timer = 0.0
		_update_hud()

func _physics_process(delta: float) -> void:
	action_buffer.tick(self,delta)
	if not is_simulating():
		return
	elapsed += delta
	_update_orb_visuals(delta)
	if death_timer >= 0.0:
		death_timer -= delta
		if death_timer <= 0.0:
			death_timer = -1.0
			player.respawn()
			hud.show_toast("重新入场 · 已保留等级与奇物")
	_update_enemies(delta)
	_update_projectiles(delta)
	_update_totems(delta)
	_collect_orbs()
	_update_cache_prompts()
	if adventure == null and not choosing and not pending_rewards.is_empty() and death_timer < 0.0:
		_show_next_upgrade()
	if adventure == null and not choosing and not trial_finished and player.rules.alive and death_timer < 0.0 and _growth_objective_complete():
		_finish_trial()

func mouse_ground_point() -> Vector3:
	if mobile_controls!=null:return mobile_controls.aim_point()
	if camera == null:
		return Vector3.ZERO
	var mouse := get_viewport().get_mouse_position()
	var intersection: Variant = Plane(Vector3.UP, 0.0).intersects_ray(camera.project_ray_origin(mouse), camera.project_ray_normal(mouse))
	if intersection is Vector3:
		var bounds := get_play_bounds()
		return Vector3(clampf(intersection.x, bounds.position.x, bounds.end.x), 0, clampf(intersection.z, bounds.position.y, bounds.end.y))
	return player.position + player.aim * 4.0

func _notification(what: int) -> void:
	if not mobile_enabled or hub==null:return
	if what in [NOTIFICATION_APPLICATION_PAUSED,NOTIFICATION_APPLICATION_FOCUS_OUT]:
		app_suspended=true
		_suspend_input()
		# Keep the existing room-start checkpoint; mid-room snapshots would duplicate loot.
		hub.store.save()
		if running and not choosing and not menu_open and not help_open and not completed:hub.pause_menu()
	elif what in [NOTIFICATION_APPLICATION_RESUMED,NOTIFICATION_APPLICATION_FOCUS_IN]:
		app_suspended=false
	elif what==NOTIFICATION_WM_GO_BACK_REQUEST:
		mobile_back()

func mobile_back() -> void:
	_suspend_input()
	if choosing:
		hud.show_toast("请先完成当前选择")
	elif is_instance_valid(hero_selector):hero_selector.back()
	elif help_open:_toggle_help()
	elif running:
		if hub.page=="pause":hub.close()
		else:hub.pause_menu()
	elif hub.page!="lobby":hub.lobby()
	else:hub.confirm("退出万象试炼？","冒险已完成的区域存档保存在本机。",func():get_tree().quit())

func get_play_bounds() -> Rect2:
	return ChapterLayout.BOUNDS if adventure != null else AcademyScript.PLAY_BOUNDS

func get_spawn_position() -> Vector3:
	return ChapterLayout.SPAWN if adventure != null else AcademyScript.SPAWN

func camera_focus(at:Vector3,full_map:bool=false) -> Vector3:
	var bounds:=get_play_bounds()
	if full_map:return Vector3(bounds.get_center().x,0,bounds.get_center().y)
	var inset:=bounds.grow(-4.)
	return Vector3(clampf(at.x,inset.position.x,inset.end.x),at.y,clampf(at.z,inset.position.y,inset.end.y))

func overview_zoom() -> float:
	var extent:=get_play_bounds().size
	var aspect:=get_viewport().get_visible_rect().size.aspect()
	var right:=camera.global_basis.x;var up:=camera.global_basis.y
	var horizontal:=absf(right.x)*extent.x+absf(right.z)*extent.y
	var vertical:=absf(up.x)*extent.x+absf(up.z)*extent.y+8.
	return maxf(vertical,horizontal/maxf(aspect,.5))*1.28

func _build_camera() -> void:
	camera = Camera3D.new()
	camera.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = camera_zoom
	camera.near = 0.5
	camera.far = 160
	add_child(camera)
	camera.position = player.position + CAMERA_OFFSET
	camera.look_at(player.position)
	camera.current = true

func _material(color: Color, glow := false) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = 0.86
	if glow:
		material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		material.emission_enabled = true
		material.emission = color
	if color.a < 0.99:
		material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	return material

func _box(size: Vector3, color: Color) -> MeshInstance3D:
	var mesh := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = size
	mesh.mesh = box
	mesh.material_override = _material(color)
	return mesh

func _model(asset: String, fallback_size := Vector3.ONE, color := Color("52716b")) -> Node3D:
	var path := "res://assets/models/" + asset + ".glb"
	if ResourceLoader.exists(path):
		if not asset_cache.has(path):
			asset_cache[path] = load(path)
		return asset_cache[path].instantiate()
	var substitute := Node3D.new()
	var box := _box(fallback_size, color)
	box.position.y = fallback_size.y * 0.5
	substitute.add_child(box)
	return substitute

func _build_environment() -> void:
	academy = AcademyScript.new()
	add_child(academy)
	academy.build(self)

func _solid(center: Vector3, size: Vector3, asset: String, color: Color) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.collision_layer = 1
	body.collision_mask = 0
	add_child(body)
	body.position = center
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = size
	shape.shape = box
	body.add_child(shape)
	var mesh := _box(size,color)
	body.add_child(mesh)
	if not asset.is_empty():
		mesh.visible = false
		var model := _model(asset,size,color)
		body.add_child(model)
		model.position.y = -size.y*0.5
	return body

func _ring(radius: float, thickness: float, color: Color) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	var mesh := TorusMesh.new()
	mesh.inner_radius = maxf(0.01, radius - thickness)
	mesh.outer_radius = radius + thickness
	mesh.rings = 48
	mesh.ring_segments = 6
	instance.mesh = mesh
	instance.material_override = _material(color, true)
	return instance

func _arc_mesh(radius: float, thickness: float, degrees: float, color: Color) -> MeshInstance3D:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in range(20):
		var a := deg_to_rad(-degrees*0.5 + degrees*i/20.0)
		var b := deg_to_rad(-degrees*0.5 + degrees*(i+1)/20.0)
		var p0 := Vector3(sin(a),0,-cos(a)) * (radius-thickness)
		var p1 := Vector3(sin(a),0,-cos(a)) * (radius+thickness)
		var p2 := Vector3(sin(b),0,-cos(b)) * (radius+thickness)
		var p3 := Vector3(sin(b),0,-cos(b)) * (radius-thickness)
		for p in [p0,p2,p1,p0,p3,p2]:
			surface.add_vertex(p)
	var instance := MeshInstance3D.new()
	instance.mesh = surface.commit()
	var material := _material(color,true)
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	instance.material_override = material
	return instance

func _label3d(text: String, color: Color, size := 30) -> Label3D:
	var label := Label3D.new()
	label.text = text
	label.font = world_font
	label.font_size = size
	label.outline_size = 4
	label.modulate = color
	label.outline_modulate = Color("20332f")
	label.pixel_size = 0.0125
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.no_depth_test = false
	return label

func _spawn_roster() -> void:
	for position in [Vector3(0,0,-3.5),Vector3(-7,0,-2),Vector3(7,0,1.5),Vector3(-23,0,-9),Vector3(23,0,-9),Vector3(0,0,-20)]:
		_spawn_enemy(position)

func _spawn_npc_roster() -> void:
	for spec in [
		["scout",Vector3(-6.5,0,7)], ["gunner",Vector3(6.5,0,7)],
		["scout",Vector3(-20,0,-3)], ["gunner",Vector3(20,0,-3)],
	]:
		_spawn_npc(str(spec[0]), spec[1])

func _spawn_npc(kind: String, at: Vector3, extra: Dictionary = {}) -> Dictionary:
	var max_health := 140.0 if kind == "scout" else 120.0
	var npc_name := "巡庭斥候" if kind == "scout" else "焰弹投手"
	var record: Dictionary = {"id":"npc_%d" % next_id,"kind":"npc","npc_kind":kind,"name":npc_name,
		"position":at,"spawn":at,"hp":max_health,"max_hp":max_health,"alive":true,"timer":1.0,"respawn":0.0,"flash":0.0}
	next_id += 1
	record.merge(extra,true)
	var actor = preload("res://adventure/chapter_enemy.gd").new() if adventure != null else NPCScript.new()
	actor.setup(self, record)
	actors.add_child(actor)
	var marker := _ring(0.53, 0.028, Color("ef7359") if kind=="scout" else Color("c695ff"))
	actor.add_child(marker)
	marker.position.y = 0.04
	var label := _label3d("%s  %d" % [npc_name,int(max_health)],Color("ffe3cf"),21)
	actor.add_child(label)
	label.position.y = 2.08
	record["label"] = label
	label.hide()
	var health:=preload("res://ui/enemy_health.gd").new()
	health.record=record
	actor.add_child(health)
	enemy_records.append(record)
	return record

func _spawn_enemy(position: Vector3) -> void:
	var node := _model("brawler/env_target_dummy", Vector3(0.75,1.8,0.75), RED)
	actors.add_child(node)
	node.position = position
	node.reset_physics_interpolation()
	var indicator := _ring(0.58,0.035,RED)
	node.add_child(indicator)
	indicator.position.y = 0.04
	var label := _label3d("守卫  180",Color("ffe3cf"),23)
	node.add_child(label)
	label.position.y = 2.05
	enemy_records.append({"id":"enemy_%d" % next_id,"node":node,"position":position,"spawn":position,"hp":float(player.rules.config.combat.dummy_max_hp),"alive":true,"timer":1.0+enemy_records.size()*0.75,"respawn":0.0,"label":label,"flash":0.0})
	next_id += 1

func _spawn_initial_orbs() -> void:
	for position in [Vector3(-2.5,0,7),Vector3(3,0,5),Vector3(-3,0,-1),Vector3(3,0,-4),Vector3(-8,0,3),Vector3(8,0,-3),Vector3(-19,0,1),Vector3(19,0,1),Vector3(-23,0,8),Vector3(23,0,8)]:
		_spawn_orb(position,20)

func _spawn_orb(position: Vector3, value: int) -> void:
	if value <= 0 or not position.is_finite():
		return
	# NPCs respawn indefinitely. Nearby crystals combine, with a bounded fallback
	# to the nearest existing stack instead of allocating unbounded world models.
	var nearest: Dictionary = {}
	var nearest_distance := INF
	for orb in orbs:
		var distance: float = orb["node"].position.distance_to(position)
		if distance < 1.1 and _clear_path(position,orb["node"].position):
			orb["value"] = int(orb["value"]) + value
			return
		if distance < nearest_distance:
			nearest = orb
			nearest_distance = distance
	if orbs.size() >= 64 and not nearest.is_empty():
		nearest["value"] = int(nearest["value"]) + value
		return
	var node := Node3D.new()
	node.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_ON
	actors.add_child(node)
	node.position = position
	var gem := _model("brawler/pickup_spirit_shard")
	gem.name = "SpiritShardModel"
	gem.scale = Vector3.ONE * 0.8
	gem.position.y = 0.42
	node.add_child(gem)
	node.reset_physics_interpolation()
	var ring := _ring(0.32,0.018,GOLD)
	node.add_child(ring)
	ring.position.y = 0.045
	orbs.append({"node":node,"visual":gem,"value":value,"phase":rng.randf()*TAU})

func _update_orb_visuals(delta: float) -> void:
	orb_clock += delta
	for orb in orbs:
		if is_instance_valid(orb["visual"]):
			orb["visual"].rotation.y += delta
			orb["visual"].position.y = 0.42 + sin(orb_clock * 2.5 + float(orb["phase"])) * 0.1

func _spawn_caches() -> void:
	for position: Vector3 in AcademyScript.CHESTS:
		var node := _model("brawler/env_chest")
		node.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
		actors.add_child(node)
		node.position = position
		academy._collision(position+Vector3.UP*0.45,Vector3(1.45,0.9,1.05),"ReserveChest")
		var label := _label3d("F · 领取灵尘", GOLD, 24)
		node.add_child(label)
		label.position.y = 1.7
		label.visible = false
		var beacon := _ring(0.85, 0.025, GOLD)
		node.add_child(beacon)
		beacon.position.y = 0.07
		caches.append({"node":node,"position":position,"opened":false,"label":label,"beacon":beacon})

func _update_cache_prompts() -> void:
	for cache in caches:
		cache["label"].visible = not cache["opened"] and player.rules.alive and player.position.distance_to(cache["position"]) < 2.25

func _open_nearby_cache() -> bool:
	if not is_simulating() or not player.rules.alive:
		return false
	for cache in caches:
		if not cache["opened"] and player.position.distance_to(cache["position"]) < 2.25:
			cache["opened"] = true
			cache["beacon"].hide()
			cache["label"].hide()
			grant_xp(40)
			_float_text("+40 灵尘", cache["position"]+Vector3.UP*1.2, GOLD)
			hud.show_toast("已取得学苑储备 · 灵尘 +40")
			_sound("pickup")
			return true
	return false

func _collect_orbs() -> void:
	if not player.rules.alive:
		return
	for i in range(orbs.size()-1,-1,-1):
		var node: Node3D = orbs[i]["node"]
		var diff: Vector3 = node.position - player.position
		diff.y = 0
		if diff.length() < 0.95 and _clear_path(player.position,node.position):
			var value := int(orbs[i]["value"])
			_float_text("+%d 灵尘" % value,node.position+Vector3.UP*0.8,GOLD)
			grant_xp(value)
			node.queue_free()
			orbs.remove_at(i)
			_sound("pickup")

func grant_xp(amount: int) -> void:
	if adventure != null and not adventure.flushing:
		adventure.banked_xp += amount
		return
	var gained: Array[int] = growth.grant_xp(amount)
	xp = growth.xp
	level = growth.level
	pending_rewards.append_array(gained)
	if not gained.is_empty():
		combat_vfx.burst(player.position + Vector3.UP, CYAN, 1.25)

func _show_next_upgrade() -> void:
	if pending_rewards.is_empty() or choosing or not player.rules.alive:
		return
	if adventure != null and growth.offered.is_empty():
		var available: Array = []
		for id in growth.SKILL_IDS:
			if growth.rank(id) < 3: available.append(id)
		available.shuffle()
		if available.is_empty():
			pending_rewards.clear()
			return
		growth.offered.assign(available.slice(0,3))
	var options: Array = growth.make_offer(rng)
	if options.is_empty():
		pending_rewards.clear()
		hud.show_toast("道具与战技已全部满级 · 角色升级仍增加生命和伤害")
		return
	choosing = true
	_suspend_input()
	hud.show_upgrade_choice(options, level)
	if adventure != null:
		hud._choice_description.text = "清房成长：每级生命 +20 · 全伤害 +4%\n选择一项战技强化；奇物通过区域战利品获得。"

func _equip_reward(id: String) -> void:
	if not choosing or pending_rewards.is_empty() or not player.rules.alive or not growth.choose(id):
		return
	pending_rewards.pop_front()
	choosing = false
	passive_items.refresh()
	# The sector shown under the actor must match upgraded block geometry.
	if player.block_indicator != null:
		player.block_indicator.queue_free()
	player.block_indicator = _arc_mesh(1.12, 0.09, float(player.rules.config.player.block_angle_degrees), CYAN)
	player.add_child(player.block_indicator)
	player.block_indicator.position.y = 0.06
	player.block_indicator.visible = false
	_sound("pickup")
	hud.show_toast("%s  Lv.%d · %s" % [growth.NAMES[id], growth.rank(id), growth.HINTS[id]])
	_pulse(player.position,CYAN,1.1)
	_update_hud()
	# Drain multiple earned levels without an unpaused attack tick between dialogs.
	_show_next_upgrade()

func acquire_drop(id: String) -> Dictionary:
	if not is_simulating() or not player.rules.alive:
		return {"success":false}
	var result: Dictionary = growth.acquire_item(id)
	if not bool(result.get("success",false)):
		return result
	if int(result["xp"]) > 0:
		grant_xp(int(result["xp"]))
	passive_items.refresh()
	artifact_display.refresh()
	_sound("pickup")
	combat_vfx.burst(player.position + Vector3.UP * 0.8,CYAN,1.15)
	var message: String = "%s 已满级 · 转化 +%d 灵尘" % [growth.NAMES[id],result["xp"]] if result["outcome"]=="maxed" else "%s %s · Lv.%d" % ["获得" if result["outcome"]=="new" else "强化",growth.NAMES[id],result["rank"]]
	hud.show_toast(message)
	_update_hud()
	return result

func _growth_objective_complete() -> bool:
	var upgraded_item := false
	var upgraded_skill := false
	for id in growth.ITEM_IDS:
		upgraded_item = upgraded_item or growth.rank(id) >= 2
	for id in growth.SKILL_IDS:
		upgraded_skill = upgraded_skill or growth.rank(id) >= 2
	return level >= 8 and kills >= 5 and upgraded_item and upgraded_skill

func _update_enemies(delta: float) -> void:
	for enemy in enemy_records:
		if enemy.get("kind","") == "npc":
			continue # Mobile NPCs own AI and respawn; this loop is for training dummies.
		if not bool(enemy["alive"]):
			enemy["respawn"] = float(enemy["respawn"]) - delta
			if float(enemy["respawn"]) <= 0.0:
				enemy.erase("elements");enemy.erase("frozen_until");enemy.erase("reaction_ready")
				enemy["alive"] = true
				enemy["hp"] = float(player.rules.config.combat.dummy_max_hp)
				enemy["node"].visible = true
				enemy["timer"] = 1.4
				enemy["label"].text = "守卫  %d" % int(enemy["hp"])
			continue
		if wanxiang != null and wanxiang.frozen(enemy):continue
		var direction: Vector3 = player.position - enemy["node"].position
		direction.y = 0
		enemy["node"].rotation.y = atan2(-direction.x,-direction.z)
		enemy["timer"] = float(enemy["timer"]) - delta
		if bots_active and player.rules.alive and direction.length() < 13.0 and float(enemy["timer"]) <= 0.0:
			enemy["timer"] = float(player.rules.config.combat.bot_fire_interval)
			if _clear_path(enemy["node"].position,player.position):
				var origin: Vector3 = enemy["node"].position + Vector3.UP*0.8
				_spawn_projectile(origin,direction.normalized())
				_pulse(enemy["node"].position,Color("ce7457"),0.5)

func _spawn_projectile(origin: Vector3, direction: Vector3, damage: float = -1.0, speed: float = -1.0) -> void:
	var node := MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = 0.115
	sphere.height = 0.23
	node.mesh = sphere
	node.material_override = _material(RED,true)
	actors.add_child(node)
	node.position = origin
	node.reset_physics_interpolation()
	bullets.append({"node":node,"direction":direction,"origin":origin,"ttl":3.0,
		"damage":damage if damage>=0 else float(player.rules.config.combat.bot_projectile_damage),
		"speed":speed if speed>=0 else float(player.rules.config.combat.bot_projectile_speed)})

func _update_projectiles(delta: float) -> void:
	for i in range(bullets.size()-1,-1,-1):
		var bullet: Dictionary = bullets[i]
		var node: Node3D = bullet["node"]
		var old := node.position
		var next: Vector3 = old + bullet["direction"] * float(bullet.get("speed",player.rules.config.combat.bot_projectile_speed))*delta
		bullet["ttl"] = float(bullet["ttl"])-delta
		var hit_distance := INF
		var kind := ""
		var hit_totem: Dictionary = {}
		var query := PhysicsRayQueryParameters3D.create(old,next,1)
		var wall := get_world_3d().direct_space_state.intersect_ray(query)
		if not wall.is_empty():
			hit_distance = old.distance_to(wall["position"])
			kind = "wall"
		if player.rules.alive:
			var distance := _segment_target(old,next,player.position,0.46)
			if distance >= 0.0 and distance < hit_distance:
				hit_distance = distance
				kind = "player"
		for totem in totems:
			if not bool(totem["alive"]):
				continue
			var distance := _segment_target(old,next,totem["node"].position,0.3)
			if distance >= 0.0 and distance < hit_distance:
				hit_distance = distance
				kind = "totem"
				hit_totem = totem
		if kind == "player":
			var result: Dictionary = player.receive_hit(float(bullet.get("damage",player.rules.config.combat.bot_projectile_damage)),bullet["origin"])
			_handle_player_hit(result)
		elif kind == "totem":
			hit_totem["hp"] = float(hit_totem["hp"]) - float(bullet.get("damage",player.rules.config.combat.bot_projectile_damage))
			_pulse(hit_totem["node"].position,RED,0.4)
			if float(hit_totem["hp"]) <= 0:
				_destroy_totem(hit_totem)
		if not kind.is_empty() or float(bullet["ttl"]) <= 0.0:
			node.queue_free()
			bullets.remove_at(i)
		else:
			node.position = next

func _segment_target(a: Vector3, b: Vector3, target: Vector3, radius: float) -> float:
	var av := Vector2(a.x,a.z)
	var bv := Vector2(b.x,b.z)
	var point := Vector2(target.x,target.z)
	var closest := Geometry2D.get_closest_point_to_segment(point,av,bv)
	if closest.distance_to(point) <= radius:
		return av.distance_to(closest)
	return -1.0

func _handle_player_hit(result: Dictionary) -> void:
	if float(result["blocked"]) > 0:
		blocks += 1
		if wanxiang != null:wanxiang.on_block()
		if adventure == null: grant_xp(3)
		var label := "完美格挡" if bool(result["perfect_block"]) else "格挡"
		_float_text(label,player.position+Vector3.UP*1.7,CYAN)
		combat_vfx.block_hit(player.position, player.aim, bool(result["perfect_block"]))
		_sound("block")
	if float(result["hp_damage"]) > 0:
		_float_text("−%d" % int(result["hp_damage"]),player.position+Vector3.UP*1.6,RED)
		_sound("hurt")
	if bool(result["guard_broken"]):
		hud.show_toast("格挡耐力耗尽！松开 Q，拉开距离恢复耐力。")
	if bool(result["killed"]):
		combat_text.clear()
		action_buffer.clear()
		pan_skills.reset()
		combat_vfx.reset()
		deaths += 1
		if adventure != null:
			adventure.finish(false)
			return
		death_timer = 3.0
		hud.show_toast("3 秒后重新入场 · 等级与奇物保留")
		for totem in totems:
			_destroy_totem(totem)

func perform_melee() -> void:
	if wanxiang != null:wanxiang.on_cast("skill_attack",player.position)
	if hero_id != "pan":
		pan_skills.basic_attack()
		return
	var swing := _arc_mesh(float(player.rules.config.player.attack_range),0.12,float(player.rules.config.player.attack_angle_degrees),GOLD)
	effects.add_child(swing)
	swing.position = player.position + Vector3.UP*0.18
	swing.rotation.y = player.visual.rotation.y
	_expire(swing,0.18)
	_sound("attack")
	for enemy in enemy_records:
		if not bool(enemy["alive"]):
			continue
		var difference: Vector3 = enemy["node"].position-player.position
		if difference.length() <= float(player.rules.config.player.attack_range) and difference.normalized().dot(player.aim) >= cos(deg_to_rad(float(player.rules.config.player.attack_angle_degrees)*0.5)) and _clear_path(player.position,enemy["node"].position):
			_damage_enemy(enemy,float(player.rules.config.player.attack_damage))

func check_dash_hits(guard: Node3D) -> void:
	if guard.position.distance_to(dash_effect_origin) >= 0.4:
		combat_vfx.dash_trail(dash_effect_origin, guard.position)
		dash_effect_origin = guard.position
	for enemy in enemy_records:
		if bool(enemy["alive"]) and enemy["id"] not in guard.dash_hit_ids and enemy["node"].position.distance_to(guard.position) < 1.2:
			guard.dash_hit_ids.append(enemy["id"])
			_damage_enemy(enemy,float(player.rules.config.player.get("dash_damage",55.0)),wanxiang.context("skill_dash",["physical"]))

func dash_started() -> void:
	if wanxiang != null:wanxiang.on_cast("skill_dash",player.position)
	dash_effect_origin = player.position
	combat_vfx.burst(player.position + Vector3.UP * 0.3, GOLD, 0.65)
	_sound("dash")

func _damage_enemy(enemy: Dictionary, damage: float, cause: Dictionary = {}) -> void:
	if adventure != null and adventure.phase == "ended": return
	if not bool(enemy["alive"]) or not is_finite(damage) or damage <= 0.0:
		return
	if wanxiang != null:
		cause = wanxiang.augment(cause)
		if not wanxiang.accept(cause):return
	var raw_damage := damage
	if adventure != null and enemy.get("role","") == "boss":
		for other in enemy_records:
			if other["alive"] and other.get("role","") == "pylon":
				damage *= 0.5
				break
	if float(enemy.get("mark_until",0)) > elapsed: damage *= 1.25
	damage *= growth.damage_multiplier()
	var effective_damage:=minf(float(enemy["hp"]),damage)
	damage_report.record(effective_damage,cause)
	enemy["hp"] = maxf(0.0,float(enemy["hp"])-damage)
	combat_text.damage(enemy,effective_damage,bool(cause.get("secondary",false)))
	if enemy["label"].visible:enemy["label"].text = "%s  %d" % [enemy.get("name","守卫"),int(enemy["hp"])]
	_sound("hit")
	if float(enemy["hp"]) <= 0.0:
		kills += 1
		enemy["alive"] = false
		if enemy.get("kind","") == "npc":
			enemy["node"].on_defeated()
			if adventure == null: loot_pickups.spawn_for_enemy(enemy)
		else:
			enemy["node"].visible = false
		enemy["respawn"] = 8.0 if enemy.get("kind","")=="npc" else float(player.rules.config.combat.dummy_respawn_delay)
		if wanxiang != null:wanxiang.on_hit(enemy,raw_damage,cause,true)
		if adventure != null:
			adventure.on_kill(enemy)
			return
		grant_xp(35)
		_spawn_orb(enemy["node"].position,10)
	elif wanxiang != null:wanxiang.on_hit(enemy,raw_damage,cause,false)

func place_totem(at: Variant = null) -> bool:
	var position: Vector3 = at if at is Vector3 else mouse_ground_point()
	var difference: Vector3 = position-player.position
	if difference.length() > float(player.rules.config.totem.deploy_range):
		position = player.position+difference.normalized()*float(player.rules.config.totem.deploy_range)
	position.y = 0.0
	if not _clear_path(player.position,position) or not _valid_deploy(position):
		hud.show_toast("这里无法布置图腾，请选一处空地。")
		return false
	var living: Array[Dictionary] = []
	for record in totems:
		if bool(record["alive"]):
			living.append(record)
	if living.size() >= int(player.rules.config.totem.max_count):
		_destroy_totem(living[0])
	var node := _model("brawler/env_totem",Vector3(0.5,1.6,0.5),CYAN)
	actors.add_child(node)
	node.position = position
	node.reset_physics_interpolation()
	var circle := _ring(0.5,0.035,CYAN)
	node.add_child(circle)
	circle.position.y = 0.05
	var radius := _ring(float(player.rules.config.rules.chain_range),0.012,Color(0.4,0.8,0.75,0.2))
	node.add_child(radius)
	radius.position.y = 0.03
	var label := _label3d("导体",CYAN,20)
	node.add_child(label)
	label.position.y = 1.9
	label.text = growth.NAMES["skill_totem"]
	totems.append({"id":"totem_%d" % next_id,"node":node,"position":position,"kind":"conductor","alive":true,"hp":float(player.rules.config.totem.max_hp),"ttl":float(player.rules.config.totem.duration)})
	if hero_id != "pan": pan_skills.decorate_device(totems.back())
	next_id += 1
	_sound("deploy")
	combat_vfx.totem_cast(position)
	if wanxiang != null:wanxiang.on_cast("skill_totem",position)
	return true

func _valid_deploy(position: Vector3) -> bool:
	if not get_play_bounds().grow(-0.3).has_point(Vector2(position.x, position.z)):
		return false
	var shape := SphereShape3D.new()
	shape.radius = 0.4
	var parameters := PhysicsShapeQueryParameters3D.new()
	parameters.shape = shape
	parameters.transform.origin = position + Vector3.UP*0.6
	parameters.collision_mask = 1
	if not get_world_3d().direct_space_state.intersect_shape(parameters,1).is_empty():
		return false
	for existing in totems:
		if bool(existing["alive"]) and existing["node"].position.distance_to(position) < 0.75:
			return false
	for enemy in enemy_records:
		if bool(enemy["alive"]) and enemy["node"].position.distance_to(position) < 0.75:
			return false
	return true

func _update_totems(delta: float) -> void:
	for totem in totems:
		if not bool(totem["alive"]):
			continue
		totem["ttl"] = float(totem["ttl"])-delta
		if float(totem["ttl"]) <= 0.0:
			_destroy_totem(totem)
	for i in range(totems.size()-1,-1,-1):
		if not bool(totems[i]["alive"]):
			totems.remove_at(i)

func _destroy_totem(totem: Dictionary) -> void:
	if not bool(totem["alive"]):
		return
	totem["alive"] = false
	if is_instance_valid(totem["node"]):
		_pulse(totem["node"].position,Color("729181"),0.7)
		totem["node"].queue_free()

func _candidates() -> Array:
	var candidates: Array = []
	for totem in totems:
		if bool(totem["alive"]):
			candidates.append({"id":totem["id"],"position":totem["node"].position,"kind":"conductor","alive":true})
	for enemy in enemy_records:
		if bool(enemy["alive"]):
			candidates.append({"id":enemy["id"],"position":enemy["node"].position,"kind":"enemy","alive":true})
	return candidates

func _clear_path(from: Vector3, to: Vector3) -> bool:
	if from.distance_squared_to(to) < 0.0001:
		return true
	var query := PhysicsRayQueryParameters3D.create(from+Vector3.UP*0.8,to+Vector3.UP*0.8,1)
	return get_world_3d().direct_space_state.intersect_ray(query).is_empty()

func release_lightning() -> void:
	var candidates := _candidates()
	var valid: Array = []
	for candidate in candidates:
		var difference: Vector3 = candidate["position"]-player.position
		if difference.length() <= float(player.rules.config.player.arc_target_range) and difference.normalized().dot(player.aim) >= 0.82 and _clear_path(player.position,candidate["position"]):
			valid.append(candidate)
	valid.sort_custom(func(a:Dictionary,b:Dictionary) -> bool:
		var da: Vector3 = a["position"]-player.position
		var db: Vector3 = b["position"]-player.position
		var score_a: float = (1.0-da.normalized().dot(player.aim))*15.0 + da.length()*0.1
		var score_b: float = (1.0-db.normalized().dot(player.aim))*15.0 + db.length()*0.1
		return score_a < score_b if not is_equal_approx(score_a,score_b) else str(a["id"]) < str(b["id"])
	)
	var result: Dictionary = player.rules.release_charge(not valid.is_empty())
	if not bool(result["success"]):
		if str(result["reason"]) == "no_target":
			hud.show_toast("电荷已保留：面向 8 米内的敌人或图腾，再次松盾。")
		return
	var first: Dictionary = valid[0]
	emit_skill_arc(first, result, player.position + Vector3.UP * 1.0, player.aim)

func emit_skill_arc(first: Dictionary, packet: Dictionary, origin: Vector3, direction: Vector3) -> Dictionary:
	# Q and active skills share one bounded route and the same echo reward limits.
	var report := {"visited":[], "damage_hits":0, "echo_shield":0.0}
	var already_visited: Array = packet.get("visited", [])
	if not player.rules.alive or first.is_empty() or first.get("id") in already_visited or not bool(packet.get("success", false)):
		return report
	var candidates := _candidates()
	var route: Array = [first]
	var current: Dictionary = first
	var visited: Array = already_visited.duplicate()
	visited.append(first["id"])
	if player.rules.has_artifact(ITEMS[1]) and first["kind"] == "conductor":
		for hop in range(int(player.rules.config.rules.chain_max_hops)):
			var visible: Array = []
			for candidate in candidates:
				if candidate["id"] not in visited and _clear_path(current["position"],candidate["position"]):
					visible.append(candidate)
			var selected: Array = RulesScript.select_chain(current["position"],direction,visible,float(player.rules.config.rules.chain_range),1,visited)
			if selected.is_empty():
				break
			for candidate in visible:
				if candidate["id"] == selected[0]:
					current = candidate
					break
			route.append(current)
			visited.append(current["id"])
			if current["kind"] == "enemy":
				break
	var last_position: Vector3 = origin
	var damage := float(packet["damage"])
	var total_echo := 0.0
	for target in route:
		report["visited"].append(target["id"])
		var position: Vector3 = target["position"]+Vector3.UP*0.9
		_lightning(last_position,position)
		last_position = position
		if target["kind"] == "conductor":
			conductor_visits += 1
			var reward: Dictionary = player.rules.on_conductor_visited(str(packet["root_id"]))
			var earned := float(reward["shield_gained"])
			shield_earned += earned
			total_echo += earned
			_pulse(target["position"],CYAN,0.8)
		else:
			for enemy in enemy_records:
				if enemy["id"] == target["id"]:
					_damage_enemy(enemy,damage,wanxiang.context("arc",["physical"]))
					arc_hits += 1
					report["damage_hits"] += 1
		damage *= float(player.rules.config.rules.chain_damage_multiplier)
	if total_echo > 0.0:
		_float_text("+%d 护盾" % int(total_echo),player.position+Vector3.UP*2.5,CYAN)
	_sound("lightning")
	if route.size() > 1:
		hud.show_toast("电弧传导 × %d%s" % [route.size()-1," · 回响返盾" if total_echo > 0.0 else ""])
	report["echo_shield"] = total_echo
	return report

func _beam(from: Vector3, to: Vector3, color: Color, thickness: float) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = thickness
	mesh.bottom_radius = thickness
	mesh.height = maxf(0.001,from.distance_to(to))
	mesh.radial_segments = 6
	node.mesh = mesh
	node.material_override = _material(color,true)
	node.position = (from+to)*0.5
	var direction := to-from
	if direction.length_squared() > 0.000001:
		node.quaternion = Quaternion(Vector3.UP,direction.normalized())
	return node

func _lightning(from: Vector3, to: Vector3) -> void:
	combat_vfx.arc(from, to, true)

func _pulse(position: Vector3, color: Color, radius: float) -> void:
	var ring := _ring(radius,0.025,color)
	effects.add_child(ring)
	ring.position = position+Vector3.UP*0.05
	ring.scale = Vector3.ONE*0.3
	var tween := create_tween()
	tween.tween_property(ring,"scale",Vector3.ONE*1.5,0.32)
	tween.tween_callback(ring.queue_free)

func _float_text(text: String, position: Vector3, color: Color) -> void:
	if combat_text!=null:combat_text.emit_text(text,position,color)

func _expire(node: Node, lifetime: float) -> void:
	var reference: WeakRef=weakref(node)
	var timer := get_tree().create_timer(lifetime)
	timer.timeout.connect(func():
		var live: Node=reference.get_ref()
		if live!=null:live.queue_free()
	)

func _update_hud() -> void:
	if hud == null:
		return
	var state: Dictionary = player.rules.snapshot()
	if pan_skills != null:
		state.merge(pan_skills.snapshot(), true)
	if artifact_display != null:
		artifact_display.refresh()
	state.merge(growth.snapshot(), true)
	if wanxiang != null:
		state["arcane_a_cd"]=wanxiang.cooldowns.get(growth.spell_slots[0],0)
		state["arcane_b_cd"]=wanxiang.cooldowns.get(growth.spell_slots[1],0)
		state["reaction_count"]=wanxiang.total_reactions
		state["reaction_recent"]=" → ".join(wanxiang.recent)
	state.merge({"elapsed":elapsed,"kills":kills,"blocks":blocks,"chain_hits":conductor_visits,"attack_cd":player.attack_cd,"dash_cd":player.dash_cd,"totem_cd":player.totem_cd,"status":"重新入场 %d" % ceili(death_timer) if death_timer>0 else "成长试炼","guarding":player.blocking,"training":not bots_active},true)
	if growth.choices_taken == 0:
		state.merge({"objective_title":"选择第一件奇物","objective_detail":"收集灵尘结晶升级；击败巡庭斥候 / 焰弹投手，还会掉落奇物。","objective_progress":xp,"objective_total":30},true)
	else:
		var item_ready := false
		var skill_ready := false
		for id in growth.ITEM_IDS:
			item_ready = item_ready or growth.rank(id) >= 2
		for id in growth.SKILL_IDS:
			skill_ready = skill_ready or growth.rank(id) >= 2
		var progress := mini(kills,5) + (1 if level>=8 else 0) + (1 if item_ready else 0) + (1 if skill_ready else 0)
		state.merge({"objective_title":"打造你的成长流派","objective_detail":"升到 8 级、击败 5 次守卫，再将一件道具与一个技能升至 2 级。","objective_progress":progress,"objective_total":8},true)
	if trial_finished:
		state.merge({"objective_title":"自由成长 · 角色最高 20 级","objective_detail":"继续升级强化搭配；按 R 重新开局，所有成长清零。","objective_progress":8,"objective_total":8},true)
	if adventure != null: state.merge(adventure.hud_state(),true)
	if float(state.get("overdrive",0))>0:state["status"]="机巧过载 · %.1f 秒" % float(state["overdrive"])
	hud.update_state(state)
	var enemies: Array = []
	var unopened: Array = []
	if adventure!=null and adventure.exploration!=null:unopened.append_array(adventure.exploration.markers())
	for enemy in enemy_records:
		if enemy["alive"]:
			enemies.append(enemy["node"].position)
	for cache in caches:
		if not cache["opened"]:
			unopened.append(cache["position"])
	hud.update_map_markers(player.position, player.aim, enemies, unopened)

func _finish_trial() -> void:
	completed = true
	trial_finished = true
	_suspend_input()
	_sound("pickup")
	hud.show_summary({"elapsed":elapsed,"kills":kills,"blocks":blocks,"chain_hits":conductor_visits,"shield_earned":shield_earned,"deaths":deaths})

func _load_audio() -> void:
	for sound in ["attack","hit","block","hurt","dash","deploy","lightning","pickup"]:
		var path: String = "res://assets/audio/" + sound + ".wav"
		if ResourceLoader.exists(path):
			var audio := AudioStreamPlayer.new()
			audio.stream = load(path)
			audio.volume_db = -15.0
			audio.max_polyphony=4
			add_child(audio)
			sfx[sound] = audio

func _sound(sound: String) -> void:
	if sfx.has(sound) and not smoke_mode:
		var now:=Time.get_ticks_msec()
		if now<int(sound_gates.get(sound,0)):return
		sound_gates[sound]=now+55
		sfx[sound].play()

func _capture_when_ready(delay := 1.0) -> void:
	await get_tree().create_timer(delay).timeout
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	var code := image.save_png(capture_path)
	print("CAPTURE_RESULT ",code," ",capture_path)
	if quiet_capture:
		get_tree().quit(code)

func _run_smoke() -> void:
	await get_tree().physics_frame
	await get_tree().physics_frame
	var failures: Array[String] = []
	for id in ITEMS:
		player.rules.equip_artifact(id,true)
	player.position = Vector3(0,0,4)
	player.aim = Vector3.FORWARD
	var before: Dictionary = player.rules.snapshot()
	player.blocking = true
	_handle_player_hit(player.receive_hit(55.0,Vector3(0,0,-5)))
	if player.rules.charge != 55.0:
		failures.append("front block did not charge")
	if not place_totem(Vector3(0,0,1)):
		failures.append("first totem placement failed")
	if not place_totem(Vector3(0,0,-1)):
		failures.append("second totem placement failed")
	await get_tree().physics_frame
	release_lightning()
	if conductor_visits != 2:
		failures.append("expected two distinct conductor visits, got %d" % conductor_visits)
	if player.rules.shield != 12.0:
		failures.append("echo did not return exactly 12 shield")
	if arc_hits != 1:
		failures.append("chain did not terminate at enemy")
	if player.rules.guard != float(before["guard"])-55.0:
		failures.append("echo changed guard stamina")
	if player.rules.charge != 0.0:
		failures.append("charge not consumed")
	player.rules.advance(4.1,false)
	if player.rules.shield != 0.0:
		failures.append("temporary shield did not expire")
	if place_totem(Vector3(-5,0,1)):
		failures.append("totem deployed inside a wall")
	grant_xp(120)
	if level != 4 or pending_rewards.size() != 3:
		failures.append("experience did not queue three growth choices")
	var model_count := 0
	for asset in ["brawler/char_pan","brawler/shield_pan","brawler/env_pavilion","brawler/env_gate","brawler/env_balustrade","brawler/env_planter","brawler/env_tree","brawler/env_obelisk","brawler/env_chest","brawler/env_totem","brawler/env_lamp","brawler/env_cover_block","brawler/env_bush","brawler/env_target_dummy","brawler/artifact_charge_pin","brawler/artifact_conduction_ring","brawler/artifact_echo_coil","brawler/artifact_orbit_blades","brawler/artifact_storm_sprite","brawler/pickup_spirit_shard","brawler/npc_courtyard_scout","brawler/npc_courtyard_gunner"]:
		if ResourceLoader.exists("res://assets/models/"+asset+".glb"):
			model_count += 1
	if model_count != 22:
		failures.append("brawler Blender models missing")
	if player.animation == null or player.animation.get_animation_list().size() < 10:
		failures.append("guardian animation import incomplete")
	var report := {"passed":failures.is_empty(),"failures":failures,"conductor_visits":conductor_visits,"arc_hits":arc_hits,"model_count":model_count,"animations":Array(player.animation.get_animation_list()) if player.animation != null else []}
	print("ARENA_SMOKE ",JSON.stringify(report))
	if not capture_path.is_empty() and DisplayServer.get_name() != "headless":
		for enemy in enemy_records:
			enemy["timer"] = 10.0
		hud.hide_intro()
		running = true
		pending_rewards.clear()
		player.play_motion("block_loop",true)
		await get_tree().create_timer(1.0).timeout
		player.rules.apply_incoming_damage(55.0,true,true)
		release_lightning()
		hud.show_toast("电弧经过 2 个导体 · 回响获得 12 点临时护盾")
		_update_hud()
		await _capture_when_ready(0.05)
	else:
		get_tree().quit(0 if failures.is_empty() else 1)

func screen_movement(input: Vector2) -> Vector3:
	if camera==null:return Vector3(input.x,0,input.y)
	var right:=Vector3(camera.global_basis.x.x,0,camera.global_basis.x.z).normalized()
	var back:=Vector3(camera.global_basis.z.x,0,camera.global_basis.z.z).normalized()
	return (right*input.x+back*input.y).normalized()*input.length()
