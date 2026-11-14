extends SceneTree
class ControlledArena:
	extends "res://arena.gd"
	var cursor:=Vector3(0,0,3)
	func mouse_ground_point() -> Vector3:return cursor
var a
var checks:=0
var failures: Array[String]=[]
func _initialize() -> void:call_deferred("run")
func check(ok: bool, message: String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func near(value: float, expected: float, message: String) -> void:
	check(absf(value-expected)<.001,message+" actual="+str(value))
func prepare(form: String) -> void:
	a.pan_skills.reset();a.wanxiang.clear();a.player.rules.reset()
	a.growth.level=1;a.growth.skill_levels.skill_shield_throw=1;a.growth.shield_form=""
	a.growth.apply_stats();a.player._clear_motion_state()
	a.player.position=Vector3(0,0,6);a.player.aim=Vector3.FORWARD
	a.menu_open=false;a.choosing=false;a.completed=false
	a.cursor=Vector3(0,0,3)
	for e in a.enemy_records:
		e.alive=false;e.node.hide();e.erase("elements");e.erase("frozen_until");e.erase("reaction_ready")
	for t in a.totems:t.node.queue_free()
	a.totems.clear()
	if not form.is_empty():a.growth.select_shield_form(form)
	a.damage_report=preload("res://combat/damage_report.gd").new()
func target(index: int, at: Vector3) -> Dictionary:
	var e: Dictionary=a.enemy_records[index]
	e.alive=true;e.node.show();e.node.position=at;e.position=at;e.hp=1000.0;e.max_hp=1000.0
	return e
func ticks(seconds: float) -> void:
	var remaining:=seconds
	while remaining>.000001:
		var step:=minf(remaining,1.0/60.0);remaining-=step
		a.pan_skills._physics_process(step);a.wanxiang._physics_process(step);a.combat_vfx._physics_process(step)
func run() -> void:
	a=ControlledArena.new();root.add_child(a);a.sfx.clear()
	a.start_game();a.bots_active=false
	for node in [a,a.player,a.pan_skills,a.passive_items,a.wanxiang,a.combat_vfx]:node.set_physics_process(false)
	for e in a.enemy_records:e.node.set_physics_process(false)
	await physics_frame;await physics_frame
	prepare("")
	check(not a.growth.select_shield_form("invalid"),"unknown form rejected")
	check(a.growth.select_shield_form("orbit"),"choose first form")
	check(not a.growth.select_shield_form("lattice"),"adventure cannot replace chosen form")
	check(a.growth.select_shield_form("lattice",true),"training allows deliberate replacement")
	a.growth.set_hero("xian")
	check(a.growth.shield_form.is_empty() and not a.growth.select_shield_form("orbit",true),"other heroes cannot inherit shield forms")
	a.growth.set_hero("pan")
	prepare("orbit")
	var e:=target(0,Vector3(0,0,3.3))
	check(a.pan_skills.cast_shield(),"orbit casts")
	near(a.pan_skills.shield_throw_cd,7.8,"orbit has a cooldown tradeoff")
	check(not a.pan_skills.cast_shield(),"second cast cannot duplicate active shield")
	ticks(.1)
	near(e.hp,980.2,"orbit damage is 55 percent of base")
	ticks(.2);near(e.hp,980.2,"one crossing cannot produce repeated frame hits")
	ticks(1.3);check(e.hp<980.2,"returning orbit can hit on a later lap")
	var age: float=a.pan_skills.forms.active.age
	a.menu_open=true;ticks(2)
	near(a.pan_skills.forms.active.age,age,"pause freezes active form")
	check(not a.pan_skills.cast_shield(),"menu cannot cast form")
	a.menu_open=false
	a.player.position=Vector3(1,0,6);ticks(.02)
	near(Vector2(a.pan_skills.forms.active.node.position.x-1,a.pan_skills.forms.active.node.position.z-6).length(),2.7,"orbit follows player")
	ticks(5);check(a.pan_skills.forms.active.is_empty(),"orbit expires and removes state")
	prepare("orbit")
	a.player.position=Vector3(-3.5,0,1);a.player.aim=Vector3.LEFT
	e=target(0,Vector3(-6.2,0,1))
	check(not a._clear_path(a.player.position,e.node.position),"real wall fixture blocks line of sight")
	a.pan_skills.cast_shield();ticks(4.5)
	near(e.hp,1000,"orbit cannot damage beyond cover")
	prepare("ricochet")
	var enemies: Array=[]
	for i in range(6):enemies.append(target(i,Vector3(0 if i==0 else (-2 if i%2==0 else 2),0,3-i*.8)))
	check(a.pan_skills.cast_shield(),"ricochet casts")
	ticks(3.5)
	var hit_count:=0
	for enemy in enemies:
		if enemy.hp<1000:
			hit_count+=1;near(enemy.hp,967.6,"ricochet hits each unique target once")
	check(hit_count==5,"ricochet obeys five-target hard cap")
	check(a.pan_skills.forms.active.is_empty(),"ricochet clears after last target")
	prepare("ricochet");e=target(0,Vector3(0,0,3))
	a.pan_skills.cast_shield();ticks(3.5)
	near(e.hp,967.6,"isolated enemy is never a repeat bounce target")
	prepare("ricochet")
	a.player.position=Vector3(-3.5,0,1);a.player.aim=Vector3.LEFT
	e=target(0,Vector3(-6.5,0,1));a.pan_skills.cast_shield();ticks(3.5)
	near(e.hp,1000,"ricochet does not travel through walls")
	prepare("lattice")
	e=target(0,Vector3(2,0,3))
	check(a.place_totem(Vector3(4,0,3)),"real totem deploy succeeds")
	check(a.pan_skills.cast_shield(),"lattice casts on visible empty ground")
	ticks(.21);near(e.hp,983.8,"beam reaches target outside anchor radius")
	check(float(e.elements.get("shock",0))>0,"lattice applies innate shock")
	near(a.damage_report.total,16.2,"damage report records actual beam damage")
	a._destroy_totem(a.totems[0]);ticks(.7)
	near(e.hp,983.8,"destroyed totem disconnects beam immediately")
	prepare("lattice")
	e=target(0,Vector3(0,0,3))
	a.place_totem(Vector3(4,0,3));a.place_totem(Vector3(-4,0,3))
	a.pan_skills.cast_shield();ticks(.21)
	near(e.hp,983.8,"overlapping beams and center do not double hit per pulse")
	prepare("lattice");e=target(0,Vector3(0,0,3))
	a.pan_skills.cast_shield();a.pan_skills._physics_process(6.0)
	near(e.hp,870.4,"slow-frame catch-up delivers eight pulses exactly")
	check(a.pan_skills.forms.active.is_empty(),"lattice lifetime remains finite")
	prepare("lattice")
	a.player.rules.equip_artifact("artifact_charge_pin");a.player.rules.charge=40
	a.player.position=Vector3(-3.5,0,1);a.cursor=Vector3(-6.5,0,1)
	check(not a.pan_skills.cast_shield(),"invalid lattice target rejected")
	near(a.player.rules.charge,40,"invalid target preserves charge")
	near(a.pan_skills.shield_throw_cd,0,"invalid target preserves cooldown")
	prepare("lattice");e=target(0,Vector3(0,0,3))
	a.player.rules.equip_artifact("artifact_tide_pearl")
	a.pan_skills.cast_shield();ticks(1)
	check(a.wanxiang.total_reactions>0,"lattice and water artifact produce real elemental reactions")
	prepare("orbit")
	a.player.rules.equip_artifact("artifact_charge_pin");a.player.rules.charge=40
	a.pan_skills.cast_shield();near(a.player.rules.charge,0,"form consumes stored charge once")
	ticks(.1);a.player.rules.alive=false;ticks(.1)
	check(a.pan_skills.forms.active.is_empty(),"death cancels active form")
	check(not a.pan_skills.cast_shield(),"dead players cannot cast forms")
	prepare("ricochet")
	e=target(0,Vector3(0,0,3));e.hp=10
	a.pan_skills.cast_shield();ticks(.4)
	near(a.damage_report.total,10,"overkill is excluded from damage contribution")
	# Source lineage follows secondary events, rather than labeling all hits as attacks.
	var parent: Dictionary=a.wanxiang.context("form_ricochet",["physical"])
	var child: Dictionary=a.wanxiang.context("split",["physical"],true,parent)
	a.damage_report.record(5,child)
	check(a.damage_report.recent[0]=="逐星飞盾 → 分光衍射","report exposes the actual trigger origin")
	near(a.damage_report.secondary,5,"secondary contribution accumulates separately")
	var saved: Dictionary=a.damage_report.snapshot()
	var restored=preload("res://combat/damage_report.gd").new();restored.restore(saved)
	near(restored.total,a.damage_report.total,"damage report survives save round-trip")
	# A real checkpoint reload must restore the form, UI and report, while old
	# checkpoints without the optional fields retain the original returning shield.
	a.hub.store.path="user://form_checkpoint_test.json";a.hub.active_slot="2"
	a.start_adventure();await physics_frame;await physics_frame;await physics_frame
	a.hub.checkpoint()
	var expected_form: String=a.growth.shield_form
	var expected_total: float=a.damage_report.total
	a.free();await process_frame
	a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	a.hub.store=preload("res://meta/profile_store.gd").new("user://form_checkpoint_test.json")
	a.hub.load_slot("2")
	for i in range(8):await physics_frame
	check(a.growth.shield_form==expected_form,"real checkpoint restores chosen form")
	near(a.damage_report.total,expected_total,"real checkpoint restores actual damage contribution")
	check(a.hud._skill_cooldowns.shield_throw_cd.title_label.text=="逐星飞盾","restored form appears in HUD")
	var legacy: Dictionary=a.hub.store.data.slots["2"].duplicate(true)
	legacy.erase("shield_form");legacy.erase("damage_report")
	check(a.hub.store.valid_slot(legacy),"older checkpoints remain accepted")
	a.free();await process_frame
	DirAccess.remove_absolute("user://form_checkpoint_test.json")
	print("SHIELD_FORMS_TEST checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
