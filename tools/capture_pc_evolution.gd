extends SceneTree
## Real Compatibility-renderer captures. Only inspection positioning, health and
## AI scheduling are controlled here; models, forms, reactions and UI are shipped.
class CaptureArena:
	extends "res://arena.gd"
	var cursor:=Vector3(0,0,1)
	func mouse_ground_point() -> Vector3:return cursor
var out:="/Users/mingliaoli/code/wanxiang-trial/work/pc-v021"
var a
var report: Dictionary={}
func _initialize() -> void:call_deferred("run")
func shot(name: String, settle:=.18) -> void:
	await create_timer(settle).timeout
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out.path_join(name+".png"))
func locate(at: Vector3) -> void:
	a.player.position=at;a.player.reset_physics_interpolation()
	a.camera.position=at+a.CAMERA_OFFSET;a.camera_zoom=17
func actors() -> void:
	for e in a.enemy_records:
		e.alive=false;e.node.hide()
	for i in range(6):
		var point:=Vector3(cos(i*TAU/6),0,sin(i*TAU/6))*2.7+Vector3(0,0,3)
		var e: Dictionary=a.adventure.spawn_enemy("scout" if i%2==0 else "gunner",point,"scout" if i%2==0 else "gunner",2000)
		e.node.set_physics_process(false)
func run() -> void:
	a=CaptureArena.new();root.add_child(a);a.sfx.clear()
	a.hub.store.path=out.path_join("capture-profile.json")
	root.mode=Window.MODE_WINDOWED
	await create_timer(.7).timeout
	root.size=Vector2i(1440,900)
	await create_timer(.5).timeout
	Engine.max_fps=60
	a.start_adventure();await physics_frame;await physics_frame;await physics_frame
	a.adventure.set_physics_process(false);a.set_physics_process(false)
	for e in a.enemy_records:e.node.set_physics_process(false)
	a.adventure.show_room_reward()
	await shot("01-first-evolution",1.0)
	a.adventure.choose("orbit",a.adventure.generation)
	a.adventure.choose(a.adventure.allowed[0],a.adventure.generation)
	a.adventure.phase="combat"
	a.choosing=false;locate(Vector3(0,0,3));actors()
	a.hud._toast.hide();a.player.aim=Vector3.FORWARD
	a.pan_skills.cast_shield()
	await shot("02-orbit",1.0)
	a.hub.wanxiang_view.show(a.hub,"飞盾演化")
	await shot("03-forms-panel",.5)
	a.hub.close();a.pan_skills.reset();a.growth.shield_form="ricochet"
	a.player.aim=Vector3.FORWARD
	a.pan_skills.cast_shield()
	await shot("04-ricochet",.28)
	a.pan_skills.reset();a.wanxiang.clear();a.growth.shield_form="lattice"
	locate(Vector3(0,0,6));a.cursor=Vector3(0,0,1)
	a.place_totem(Vector3(-4,0,3));a.place_totem(Vector3(4,0,3))
	a.growth.acquire_item("artifact_tide_pearl")
	a.growth.acquire_item("artifact_splinter_prism")
	a.growth.spell_slots.assign(["skill_tide_pool","skill_gale_vortex"])
	a.hud.configure_spells(a.growth.spell_slots,a.growth.skill_levels)
	a.pan_skills.cast_shield();a.wanxiang.cast(0)
	await shot("05-lattice",1.7)
	a.hub.wanxiang_view.show(a.hub,"战报")
	await shot("06-contributions",.5)
	report["damage"]=a.damage_report.snapshot()
	report["eight_enemies"]=await stress(8,5)
	report["stress"]=await stress(24,8)
	report["image_size"]=str(Image.load_from_file(out.path_join("05-lattice.png")).get_size())
	report["static_batch"]={"sources":a.academy.get_node("StaticPropBatches").source_count,"batches":a.academy.get_node("StaticPropBatches").batch_count}
	await shot("07-stress",.03)
	var file:=FileAccess.open(out.path_join("capture-report.json"),FileAccess.WRITE)
	file.store_string(JSON.stringify(report,"  "));file.close()
	a.queue_free();await process_frame;quit()

func stress(count: int, seconds: int) -> Dictionary:
	# Synthetic load uses live AI, elevated HP and shortened spell cooldowns.
	a.hub.close();a.set_physics_process(true);a.pan_skills.reset();a.wanxiang.clear()
	for e in a.enemy_records:e.alive=false;e.node.hide();e.node.set_physics_process(false)
	for t in a.totems:t.node.queue_free()
	a.totems.clear()
	locate(Vector3(0,0,6));a.cursor=Vector3(0,0,1)
	a.place_totem(Vector3(-4,0,3));a.place_totem(Vector3(4,0,3))
	for i in range(count):
		var point:=Vector3(cos(i*TAU/count),0,sin(i*TAU/count))*(4+i%3)+Vector3(0,0,3)
		a.adventure.spawn_enemy("scout" if i%2==0 else "gunner",point,"scout" if i%2==0 else "gunner",100000)
	for id in ["artifact_tide_pearl","artifact_storm_cell","artifact_rime_needle","artifact_splinter_prism","artifact_echo_mirror","artifact_gravity_core","artifact_storm_sprite","artifact_orbit_blades"]:
		a.player.rules.set_artifact_level(id,3)
	a.growth.apply_stats();a.passive_items.refresh()
	a.player.rules.hp=100000;a.player.rules.max_hp=100000
	a.player.attack_held=true;a.pan_skills.cast_shield()
	await create_timer(2).timeout
	var times: Array[float]=[]
	var previous:=Time.get_ticks_usec();var until:=previous+seconds*1000000
	var next_cast:=previous
	while Time.get_ticks_usec()<until:
		await process_frame
		var now:=Time.get_ticks_usec()
		times.append(float(now-previous)/1000.0);previous=now
		if now>=next_cast:
			next_cast=now+1500000
			a.wanxiang.cooldowns.clear();a.wanxiang.cast(0);a.wanxiang.cast(1)
			a.pan_skills.storm_cd=0;a.pan_skills.cast_storm()
			if a.pan_skills.forms.active.is_empty():a.pan_skills.shield_throw_cd=0;a.pan_skills.cast_shield()
	times.sort()
	return {"enemies":count,"scenario":"Live AI, eight rank-3 artifacts, repeated fields, 60fps cap; elevated HP and shortened cooldowns","samples":times.size(),"median_ms":times[times.size()/2],"p95_ms":times[int(times.size()*.95)],"max_ms":times.back(),"draw_calls":Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME),"process_ms":Performance.get_monitor(Performance.TIME_PROCESS)*1000,"physics_ms":Performance.get_monitor(Performance.TIME_PHYSICS_PROCESS)*1000,"vfx":a.combat_vfx.get_stats(),"text_labels":a.combat_text.allocated,"reaction_count":a.wanxiang.total_reactions,"root_count":a.wanxiang.roots.size(),"pending":a.wanxiang.pending.size()}
