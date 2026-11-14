extends Node3D
const C=preload("res://rts/catalog.gd")
const Simulation=preload("res://rts/simulation.gd")
const Orders=preload("res://rts/orders.gd")
const Models=preload("res://rts/models.gd")
var sim=Simulation.new()
var network
var online:=false
var local_team:=0
var last_network_phase:=""
var models=Models.new()
var hud
var camera: Camera3D
var views: Dictionary={}
var ores: Array=[]
var selected: Array=[]
var groups: Dictionary={}
var focus:=Vector2(32,68)
var zoom:=57.0
var dragging:=false
var drag_start:=Vector2.ZERO
var panning:=false
var attack_mode:=false
var move_mode:=false
var place_kind:=""
var paused:=false
var accumulator:=0.0
var hud_clock:=0.0
var visual_time:=0.0
var fog_clock:=0.0
var fog_image: Image
var fog_texture: ImageTexture
var effects: Array=[]
var placement_preview: Node3D
var preview_kind:=""
var finished:=false
var elimination_shown:=false
var sounds: Dictionary={}
var sound_gate:=0.0
var fx_window:=0.0
var fx_shots:=0
var fx_reactions:=0

func _ready() -> void:
	if DisplayServer.get_name()!="headless":DisplayServer.window_set_title("万象试炼 · 万象军团 v0.25")
	physics_interpolation_mode=Node.PHYSICS_INTERPOLATION_MODE_OFF
	get_viewport().mesh_lod_threshold=2.5
	network=get_node("/root/RTSNetwork")
	online=network.in_battle()
	local_team=network.local_team if online else 0
	var easy: bool=get_tree().root.get_meta("rts_practice",false)
	sim.setup(easy,network.battle_roster if online else [])
	focus=sim.home_focus(local_team)
	if online:
		network.attach(sim)
		network.command_result.connect(_command_result)
	add_child(models.terrain(sim))
	lighting()
	camera=Camera3D.new();camera.projection=Camera3D.PROJECTION_ORTHOGONAL;camera.near=.1;camera.far=240;add_child(camera);camera.make_current();update_camera()
	fog_setup()
	for rock in sim.ore:
		var view: Node3D=models.ore_model();add_child(view);view.position=Vector3(rock.pos.x,.04,rock.pos.y);ores.append(view)
	hud=preload("res://rts/hud.gd").new();add_child(hud);hud.setup(self)
	for kind in ["hit","lightning","deploy"]:
		var path: String="res://assets/audio/"+kind+".wav"
		if ResourceLoader.exists(path):
			var player:=AudioStreamPlayer.new();player.stream=load(path);player.volume_db=-20;player.max_polyphony=3;add_child(player);sounds[kind]=player
	var settings: Dictionary=preload("res://meta/profile_store.gd").new().data.settings
	get_viewport().scaling_3d_scale=float(settings.get("resolution_scale",.85))
	Engine.max_fps=int(settings.get("fps",60))
	AudioServer.set_bus_mute(0,bool(settings.get("mute",false)))
	AudioServer.set_bus_volume_db(0,linear_to_db(maxf(.001,float(settings.get("volume",70))/100)))
	sync_views(1);update_fog_texture()
	hud.message("等待全部玩家加载，随后同步开战。你属于第 %d 队"%(sim.alliances[local_team]+1) if online else "三座桥梁，两支军团。先建工厂、训练部队，再侦察推进。")

func lighting() -> void:
	var world:=WorldEnvironment.new();var env:=Environment.new()
	env.background_mode=Environment.BG_COLOR;env.background_color=Color("101f2c")
	env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR;env.ambient_light_color=Color("d8e5e1");env.ambient_light_energy=.32
	env.tonemap_mode=Environment.TONE_MAPPER_FILMIC
	world.environment=env;add_child(world)
	var sun:=DirectionalLight3D.new();sun.rotation_degrees=Vector3(-55,-25,0);sun.light_color=Color("fff0d2");sun.light_energy=.42
	sun.shadow_enabled=true;sun.directional_shadow_max_distance=150;sun.directional_shadow_mode=DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS;add_child(sun)

func fog_setup() -> void:
	fog_image=Image.create(sim.grid_size.x,sim.grid_size.y,false,Image.FORMAT_RGBA8);fog_texture=ImageTexture.create_from_image(fog_image)
	var plane:=PlaneMesh.new();plane.size=sim.world
	var instance:=MeshInstance3D.new();instance.mesh=plane;instance.position=Vector3(sim.world.x*.5,.035,sim.world.y*.5);instance.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var shader:=Shader.new();shader.code="""shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never;
uniform sampler2D fog_map: filter_linear, repeat_disable;
uniform vec2 map_size;
varying vec2 world_uv;
void vertex(){world_uv=(MODEL_MATRIX*vec4(VERTEX,1.)).xz/map_size;}
void fragment(){ALBEDO=vec3(.018,.041,.069);ALPHA=texture(fog_map,world_uv).a;}
"""
	var material:=ShaderMaterial.new();material.shader=shader;material.set_shader_parameter("fog_map",fog_texture);material.set_shader_parameter("map_size",sim.world);instance.material_override=material;add_child(instance)

func update_fog_texture() -> void:
	for y in range(sim.grid_size.y):
		for x in range(sim.grid_size.x):
			var i: int=y*sim.grid_size.x+x
			var alpha:=0.0 if sim.visible[local_team][i]!=0 else .57 if sim.explored[local_team][i]!=0 else .94
			fog_image.set_pixel(x,y,Color(0,0,0,alpha))
	fog_texture.update(fog_image)
	for i in range(ores.size()):
		var c: Vector2i=sim.cell(sim.ore[i].pos)
		ores[i].visible=sim.explored[local_team][c.y*sim.grid_size.x+c.x]!=0 and sim.ore[i].amount>0

func update_camera() -> void:
	focus=focus.clamp(Vector2(4,4),sim.world-Vector2(4,4))
	camera.size=zoom
	camera.position=Vector3(focus.x,55,focus.y+40)
	camera.look_at(Vector3(focus.x,0,focus.y))

func ground_point(screen: Vector2) -> Vector2:
	var origin:=camera.project_ray_origin(screen)
	var dir:=camera.project_ray_normal(screen)
	if absf(dir.y)<.001:return focus
	var p:=origin+dir*(-origin.y/dir.y)
	return Vector2(p.x,p.z)

func _process(dt: float) -> void:
	visual_time+=dt
	if not online and not paused and sim.winner==-1:
		# Fixed 10 Hz simulation, smooth render poses. Limit catch-up after focus stalls.
		accumulator=minf(accumulator+dt,.3)
		while accumulator>=.1:
			sim.tick(.1);accumulator-=.1
		consume_events()
	if online:
		consume_events()
		if last_network_phase!=network.phase:
			last_network_phase=network.phase
			if network.phase=="playing":hud.message("%d 人对战开始 · 你属于第 %d 队 · 队友共享视野"%[sim.player_count,sim.alliances[local_team]+1])
	if sim.winner!=-1 and not finished:
		finished=true;paused=true;cancel_intent()
		var prefix: String=("胜利" if sim.winner==sim.alliances[local_team] else "对局结束" if sim.winner==sim.draw_id() else "战败")+" · "+network.result_reason if online else ""
		hud.show_pause(prefix+"\n用时 %02d:%02d · 采矿 %d"%[int(sim.now)/60,int(sim.now)%60,sim.mined[local_team]] if online else ("胜利 · 敌方枢纽已摧毁" if sim.winner==sim.alliances[local_team] else "平局 · 双方枢纽同时被摧毁" if sim.winner==sim.draw_id() else "战败 · 我方枢纽已失守")+"\n用时 %02d:%02d · 采矿 %d · 组合反应 %d 次"%[int(sim.now)/60,int(sim.now)%60,sim.mined[local_team],sim.reaction_count])
	if online and sim.eliminated[local_team] and sim.winner==-1 and not elimination_shown:
		elimination_shown=true;paused=true;cancel_intent();hud.show_pause("你的枢纽已失守或你已退出战斗\n可以查看军团战况、观看队友视野或返回大厅。")
	if not paused:
		var motion:=Vector2.ZERO
		if Input.is_physical_key_pressed(KEY_UP):motion.y-=1
		if Input.is_physical_key_pressed(KEY_DOWN):motion.y+=1
		if Input.is_physical_key_pressed(KEY_LEFT):motion.x-=1
		if Input.is_physical_key_pressed(KEY_RIGHT):motion.x+=1
		if motion.length_squared()>0:focus+=motion.normalized()*dt*zoom*.65;update_camera()
	sync_views(dt)
	for i in range(effects.size()-1,-1,-1):
		if visual_time-effects[i].at>effects[i].duration:effects.remove_at(i)
	hud.overlay.queue_redraw()
	hud_clock-=dt;fog_clock-=dt
	if hud_clock<=0:hud.refresh();hud_clock=.15
	if fog_clock<=0:update_fog_texture();fog_clock=.3
	update_placement()

func sync_views(dt: float) -> void:
	for id in views.keys():
		if not sim.entities.has(id):views[id].queue_free();views.erase(id)
	for e in sim.entities.values():
		if online and sim.player_count>2 and (not sim.is_visible(local_team,e.pos) or e.pos.distance_to(focus)>zoom*1.5):
			if views.has(e.id):views[e.id].visible=false
			continue
		var detailed: bool=zoom<35.0
		if views.has(e.id) and views[e.id].has_meta("legion_asset") and bool(views[e.id].get_meta("detailed"))!=detailed:
			views[e.id].queue_free();views.erase(e.id)
		if not views.has(e.id):
			var view: Node3D=models.make(e.kind,sim.alliances[e.team],detailed);add_child(view);views[e.id]=view;view.position=Vector3(e.pos.x,0,e.pos.y)
			if not e.building:view.rotation.y=e.heading
		var view: Node3D=views[e.id]
		view.visible=e.team==local_team or sim.is_visible(local_team,e.pos)
		if view.has_meta("legion_asset"):
			var moving: bool=view.position.distance_to(Vector3(e.pos.x,0,e.pos.y))>.035
			if moving:view.set_meta("last_motion",visual_time)
			view.pose(dt,visual_time-float(view.get_meta("last_motion",-1))<.22,clampf(e.get("carry",60.0)/60.0,0,1) if e.team==local_team else 1.0)
		elif view.has_meta("animator"):
			if view.position.distance_to(Vector3(e.pos.x,0,e.pos.y))>.08:view.set_meta("last_motion",visual_time)
			var animator: AnimationPlayer=view.get_meta("animator")
			var clips: Dictionary=view.get_meta("clips")
			var state: String="run" if visual_time-float(view.get_meta("last_motion",-1))<.22 else "idle"
			if clips.has(state) and animator.current_animation!=clips[state]:animator.play(clips[state],.15)
		view.position=view.position.lerp(Vector3(e.pos.x,0,e.pos.y),minf(1,dt*16))
		if not e.building:view.rotation.y=lerp_angle(view.rotation.y,e.heading,minf(1,dt*12))
		else:view.scale.y=.15+.85*e.progress
	selected=selected.filter(func(id):return sim.entities.has(id))

func update_placement() -> void:
	if place_kind!=preview_kind:
		if is_instance_valid(placement_preview):placement_preview.queue_free()
		preview_kind=place_kind
		if place_kind!="":
			placement_preview=models.make(place_kind,sim.alliances[local_team]);add_child(placement_preview)
			for child in placement_preview.get_children():
				if child is GeometryInstance3D:child.transparency=.5;child.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	if place_kind!="" and is_instance_valid(placement_preview):
		var p:=ground_point(get_viewport().get_mouse_position());placement_preview.position=Vector3(p.x,.08,p.y)
		placement_preview.visible=not paused and not pointer_over_ui()

func pointer_over_ui() -> bool:
	return get_viewport().gui_get_hovered_control()!=null

func _input(event: InputEvent) -> void:
	# Always finish a drag, including releases over the command panel.
	if event is InputEventMouseButton and not event.pressed:
		if event.button_index==MOUSE_BUTTON_LEFT and dragging:
			finish_selection(event.position,event.shift_pressed)
			dragging=false;get_viewport().set_input_as_handled()
		elif event.button_index==MOUSE_BUTTON_MIDDLE:panning=false
	if event is InputEventMouseMotion and panning and not paused:
		focus-=Vector2(event.relative.x,event.relative.y*1.3)*zoom/get_viewport().get_visible_rect().size.y;update_camera();get_viewport().set_input_as_handled()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode==KEY_ESCAPE:
			if hud.roster_panel.visible:hud.toggle_roster()
			elif dragging or attack_mode or move_mode or place_kind!="":cancel_intent()
			else:toggle_pause()
			get_viewport().set_input_as_handled();return
		if event.keycode==KEY_TAB:hud.toggle_roster();get_viewport().set_input_as_handled();return
		if paused:return
		if event.keycode==KEY_H:focus=sim.home_focus(local_team);update_camera()
		elif event.keycode==KEY_A:begin_order("attack_move")
		elif event.keycode==KEY_M:begin_order("move")
		elif event.keycode==KEY_F2:select_army()
		elif event.keycode==KEY_S and not selected.is_empty():stop_selected()
		elif event.keycode==KEY_Q:cast_ability()
		elif event.keycode>=KEY_1 and event.keycode<=KEY_5:
			var number:=int(event.keycode-KEY_1+1)
			if event.ctrl_pressed or event.meta_pressed:
				groups[number]=selected.duplicate();hud.message("编队 %d 已保存（%d 个单位）"%[number,selected.size()])
			elif groups.has(number):selected=groups[number].filter(func(id):return sim.entities.has(id));hud.refresh()
		get_viewport().set_input_as_handled()
	if paused or not (event is InputEventMouseButton) or not event.pressed:return
	var p:=ground_point(event.position)
	if event.button_index==MOUSE_BUTTON_WHEEL_UP:zoom=clampf(zoom-4,24,100);update_camera()
	elif event.button_index==MOUSE_BUTTON_WHEEL_DOWN:zoom=clampf(zoom+4,24,100);update_camera()
	elif event.button_index==MOUSE_BUTTON_MIDDLE:panning=true
	elif event.button_index==MOUSE_BUTTON_RIGHT or (event.button_index==MOUSE_BUTTON_LEFT and event.ctrl_pressed):
		if place_kind!="" or attack_mode or move_mode:cancel_intent();return
		context_order(p,event.position)
	elif event.button_index==MOUSE_BUTTON_LEFT:
		if place_kind!="":
			var result: String=perform_command("build",{"kind":place_kind,"pos":p})
			hud.message("开始建造"+C.BUILDINGS[place_kind].name if result=="" else result)
			if result=="" and not event.shift_pressed:place_kind=""
		elif attack_mode or move_mode:
			commit_ground_order(p,"attack_move" if attack_mode else "move")
		elif event.double_click:
			var id:=pick_entity(event.position,local_team)
			if id!=0:
				var kind: String=sim.entities[id].kind;selected.clear()
				for e in sim.entities.values():
					if e.team==local_team and e.kind==kind and on_screen(e.pos):selected.append(e.id)
		else:dragging=true;drag_start=event.position
	get_viewport().set_input_as_handled()

func pick_entity(screen: Vector2, team := -1) -> int:
	var best:=0;var score:=INF
	for e in sim.entities.values():
		if team==-2 and sim.allied(e.team,local_team):continue
		if team>=0 and e.team!=team:continue
		if e.team!=local_team and not sim.is_visible(local_team,e.pos):continue
		var pos:=Vector3(e.pos.x,1 if not e.building else 1.8,e.pos.y)
		var projected:=camera.unproject_position(pos)
		var radius:=maxf(15,e.radius*get_viewport().get_visible_rect().size.y/zoom)
		var d:=projected.distance_to(screen)/radius
		if d<1.4 and d<score:score=d;best=e.id
	return best

func on_screen(pos: Vector2) -> bool:
	var p:=camera.unproject_position(Vector3(pos.x,0,pos.y))
	return Rect2(Vector2(0,58),get_viewport().get_visible_rect().size-Vector2(278,235)).has_point(p)

func finish_selection(end: Vector2, additive: bool) -> void:
	if paused:return
	var result: Array=[]
	if drag_start.distance_to(end)<7:
		var id:=pick_entity(end,local_team)
		if id!=0:result.append(id)
	else:
		var rect:=Rect2(drag_start,end-drag_start).abs()
		for e in sim.entities.values():
			if e.team==local_team and not e.building and rect.has_point(camera.unproject_position(Vector3(e.pos.x,1,e.pos.y))):result.append(e.id)
	if not additive:selected.clear()
	for id in result:
		if id in selected and result.size()==1 and additive:selected.erase(id)
		elif id not in selected:selected.append(id)
	hud.refresh()

func select_army() -> void:
	if paused or sim.winner!=-1:return
	selected.clear()
	for e in sim.entities.values():
		if e.team==local_team and not e.building and e.kind!="miner":selected.append(e.id)
	cancel_intent()
	hud.refresh()
	hud.message("已选中 %d 个战斗单位 · 右键指挥，或按 M 后左键移动"%selected.size())

func begin_order(order: String) -> void:
	if paused or sim.winner!=-1:return
	if selected.is_empty():
		hud.message("请先左键选择 / 框选部队，或按 F2 选择全军")
		return
	place_kind="";dragging=false
	attack_mode=order=="attack_move";move_mode=order=="move"
	hud.message("左键选择进攻位置，右键取消" if attack_mode else "左键选择移动位置，右键取消")

func commit_ground_order(p: Vector2, order: String) -> void:
	if paused or sim.winner!=-1:return
	if selected.is_empty():
		hud.message("尚未选中单位 · 左键框选或按 F2 后再下令")
		return
	if not issue_order(selected,order,p):return
	attack_mode=false;move_mode=false
	command_marker(p)
	hud.message("已下达进攻移动，部队沿途主动交战" if order=="attack_move" else "已下达移动 / 集结指令")

func context_order(p: Vector2, screen: Vector2 = Vector2(-1,-1)) -> void:
	if paused or sim.winner!=-1:return
	if selected.is_empty():
		hud.message("尚未选中单位 · 左键框选或按 F2 后再下令")
		return
	if online and network.phase!="playing":hud.message("等待双方进入战场");return
	var enemy:=pick_entity(screen,-2) if screen.x>=0 else 0
	if enemy!=0:
		if not issue_order(selected,"attack",sim.entities[enemy].pos,enemy):return
		command_marker(p,Color("fb8d6d"));hud.message("已下达集火指令");return
	for i in range(sim.ore.size()):
		if sim.ore[i].amount>0 and p.distance_to(sim.ore[i].pos)<3.5 and sim.is_visible(local_team,sim.ore[i].pos):
			var miners: Array=[];var others: Array=[]
			for id in selected:
				if not sim.entities.has(id):continue
				if sim.entities[id].kind=="miner":miners.append(id)
				else:others.append(id)
			if not miners.is_empty():issue_order(miners,"gather",p,0,i)
			if not others.is_empty():issue_order(others,"move",p)
			command_marker(p)
			hud.message("采矿车开始采集；其他单位前往矿区" if not miners.is_empty() else "部队前往矿区")
			return
	commit_ground_order(p,"move")

func stop_selected() -> void:
	if selected.is_empty():hud.message("请先选中部队，或按 F2 选择全军");return
	if not issue_order(selected,"stop",focus):return
	attack_mode=false;move_mode=false;hud.message("部队停驻，射程内自动还击")

func cast_ability() -> void:
	var reason:=perform_command("ability",{"ids":selected})
	hud.message("护阵指令已下达" if reason=="" else reason)

func producer_for(kind: String) -> int:
	var producer: String=C.UNITS[kind].producer
	for id in selected:
		if sim.entities.has(id) and sim.entities[id].kind==producer and sim.entities[id].progress>=1:return id
	var best:=0;var count:=6
	for e in sim.entities.values():
		if e.team==local_team and e.kind==producer and e.progress>=1 and e.queue.size()<count:best=e.id;count=e.queue.size()
	return best

func cancel_production() -> void:
	if selected.size()==1:
		var reason:=perform_command("cancel",{"id":selected[0]})
		hud.message("取消生产指令已下达" if reason=="" else reason)
	else:hud.message("请先选择有生产任务的建筑")

func cancel_intent() -> void:
	place_kind="";attack_mode=false;move_mode=false;dragging=false;panning=false

func toggle_pause() -> void:
	if sim.winner!=-1:return
	paused=not paused;cancel_intent();hud.show_pause()

func restart() -> void:
	if online:return
	get_tree().reload_current_scene()

func leave() -> void:
	if online:network.leave()
	get_tree().change_scene_to_file("res://scenes/main.tscn")

func command_marker(p: Vector2, color:=Color("89efd0")) -> void:
	if effects.size()<100:effects.append({"pos":p,"color":color,"at":visual_time,"duration":.7,"type":"command","radius":30})

func consume_events() -> void:
	if visual_time>=fx_window:
		fx_window=visual_time+.1;fx_shots=0;fx_reactions=0
	for event in sim.events:
		if event.type=="research":
			if event.team==local_team:hud.message(C.MODULES[event.kind].name+"研究完成，全军立即生效")
			continue
		if event.type=="raid":continue # Do not reveal unseen enemy movement.
		if not event.has("pos") or not sim.is_visible(local_team,event.pos):continue
		if event.type=="shot":
			var source_id: int=event.get("unit",0)
			if views.has(source_id) and views[source_id].has_meta("legion_asset") and views[source_id].visible:views[source_id].fire()
			if fx_shots>=12:continue
			fx_shots+=1
		else:
			if fx_reactions>=6:continue
			fx_reactions+=1
		var color: Color={"chain":Color("b39bff"),"freeze":Color("a3eaff"),"thermal":Color("ffad67"),"destroy":Color("ffbd79"),"shield":Color("8fe6db"),"echo":Color("eabcf4")}.get(event.type,Color("eed495") if event.team==local_team else Color("ff8b72"))
		var fx: Dictionary=event.duplicate();fx.color=color;fx.at=visual_time;fx.duration=.24 if event.type=="shot" else .48
		fx.radius_world={"shield":10.0,"thermal":4.2,"freeze":1.4,"echo":.7,"shatter":1.5}.get(event.type,1.8)
		if effects.size()<100:effects.append(fx)
		if visual_time>=sound_gate:
			var sound: String="lightning" if event.type=="chain" else "deploy" if event.type in ["destroy","shield"] else "hit"
			if sounds.has(sound):sounds[sound].play();sound_gate=visual_time+.12
	sim.events.clear()

func perform_command(action: String, data: Dictionary) -> String:
	if paused or sim.winner!=-1 or sim.eliminated[local_team]:return "当前无法下令或你已淘汰"
	return network.submit(action,data) if online else Orders.execute(sim,local_team,action,data)

func issue_order(ids: Array, order: String, pos: Vector2, target:=0, ore_id:=-1) -> bool:
	var reason:=perform_command("order",{"ids":ids.duplicate(),"order":order,"pos":pos.clamp(Vector2.ZERO,sim.world),"target":target,"ore":ore_id})
	if reason!="":hud.message(reason)
	return reason==""

func surrender() -> void:
	if online and sim.winner==-1:network.submit("surrender")

func _command_result(_number: int, reason: String) -> void:
	if reason!="" and is_instance_valid(hud):hud.message(reason)
