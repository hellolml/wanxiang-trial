extends SceneTree
const C=preload("res://combat/wanxiang_catalog.gd")
var arena
var s
var failures: Array[String]=[]
var checks:=0
func check(ok: bool, message: String) -> void:
 checks+=1
 if not ok:failures.append(message);push_error(message)
func _initialize() -> void:call_deferred("run")
func frames(n: int) -> void:
 for i in range(n):await physics_frame
func clean() -> void:
 s.clear()
 arena.pending_rewards.clear();arena.choosing=false;arena.hud._choice.hide();arena.growth.xp=0;arena.growth.level=1;arena.growth.level_cap=1
 for id in C.ITEM_IDS:arena.player.rules.set_artifact_level(id,0)
 arena.passive_items.refresh()
 for e in arena.enemy_records:e.alive=true;e.hp=10000.0;e.max_hp=10000.0
func hit(e: Dictionary,tags: Array,amount:=10.0) -> void:
 arena._damage_enemy(e,amount,s.context("test",tags))
func run() -> void:
 arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);arena.sfx.clear();arena.start_game();arena.bots_active=false
 await frames(3)
 s=arena.wanxiang
 for e in arena.enemy_records:
  e.node.set_physics_process(false);e.node.hide()
 arena.enemy_records.clear()
 for at in [Vector3(0,0,8),Vector3(1.3,0,8),Vector3(-1.3,0,8)]:arena._spawn_enemy(at)
 clean()
 var e: Dictionary=arena.enemy_records[0]
 check(C.ITEM_IDS.size()==24,"24 actual equipment IDs")
 for id in C.ITEM_IDS:
  check(arena.player.rules.set_artifact_level(id,2),"equip and rank "+id)
  check(ResourceLoader.exists(C.model_path(id),"PackedScene"),"real model "+id)
 for id in C.SPELL_IDS:check(arena.growth.rank(id)==1,"fair starting spell "+id)
 for recipe in C.REACTIONS:
  clean();var old:int=int(s.reaction_counts.get(recipe.id,0));var before:float=e.hp
  hit(e,[recipe.a]);hit(e,[recipe.b]);await frames(12)
  check(int(s.reaction_counts.get(recipe.id,0))>old,"reaction executes: "+recipe.id)
  check(e.hp<before-19,"ingredients cause real damage: "+recipe.id)
 clean();hit(e,["water"]);hit(e,["frost"])
 check(s.frozen(e),"water/frost freezes live target")
 hit(e,["physical"]);await frames(6)
 check(not s.frozen(e) and int(s.reaction_counts.get("shatter",0))>0,"physical follow-up consumes freeze into shatter")
 # Split inherits water, meets the fire already on another target.
 clean();arena.player.rules.set_artifact_level("artifact_splinter_prism",2);arena.player.rules.set_artifact_level("artifact_tide_pearl",1)
 var other: Dictionary=arena.enemy_records[1]
 other.elements={"ember":s.clock+4}
 var before:float=other.hp;var steam:int=int(s.reaction_counts.get("steam",0))
 hit(e,["physical"],30);await frames(20)
 check(other.hp<before,"split actually damages secondary target")
 check(int(s.reaction_counts.get("steam",0))>steam,"split carries element into reaction on another target")
 clean();arena.player.rules.set_artifact_level("artifact_echo_mirror",1)
 hit(e,["water"],20);e.elements={"ember":s.clock+4};steam=int(s.reaction_counts.get("steam",0));await frames(50)
 check(int(s.reaction_counts.get("steam",0))>steam,"delayed echo reacts with later-applied state")
 clean();arena.player.rules.set_artifact_level("artifact_barrier_core",2);arena.player.rules.shield=0
 hit(e,["water"]);hit(e,["shock"])
 check(arena.player.rules.shield>0,"reaction grants expiring shield")
 await frames(260)
 check(arena.player.rules.shield==0,"reaction shield expires")
 clean();arena.player.rules.hp=200;arena.player.rules.set_artifact_level("artifact_blood_pact",1);arena.player.rules.set_artifact_level("artifact_powder_keg",1)
 other.elements={"poison":s.clock+4};e.hp=1
 hit(e,["physical"],30);await frames(20)
 check(arena.player.rules.hp>200,"kill sustains player")
 check(int(s.reaction_counts.get("wildfire",0))>0,"kill explosion reacts with existing poison")
 clean();arena.player.position=Vector3(0,0,12);arena.player.aim=Vector3.FORWARD
 s._spell("skill_tide_pool",arena.player.position,Vector3(0,0,10),8,false)
 s._spell("skill_ember_orb",arena.player.position,Vector3(0,0,8),40,false)
 steam=int(s.reaction_counts.get("steam",0));await frames(55)
 check(int(s.reaction_counts.get("steam",0))>steam,"projectile picks up field element to react")
 clean();e.elements={"ember":s.clock+4}
 s._spell("skill_gale_vortex",arena.player.position,Vector3(0,0,8),9,false);await frames(20)
 check(int(s.reaction_counts.get("swirl",0))>0,"wind spreads existing elements")
 clean();s.on_cast("skill_dash",arena.player.position);check(s.cast(0),"new skill casts through actual input handler")
 check(int(s.reaction_counts.get("dash_weave",0))>0,"dash and spell produce extra ring")
 check(not s.cast(0),"repeated cast obeys cooldown")
 var remaining:float=s.cooldowns.get(arena.growth.spell_slots[0],-1)
 arena.menu_open=true;await frames(15)
 check(is_equal_approx(s.cooldowns.get(arena.growth.spell_slots[0],-1),remaining),"pause stops cooldown and combat graph")
 arena.menu_open=false
 clean();arena.player.rules.set_artifact_level("artifact_relay_spindle",1)
 arena.place_totem(Vector3(0,0,10));s.cast(1)
 check(int(s.reaction_counts.get("relay",0))>0,"totem replays a secret spell")
 clean();arena.player.rules.set_artifact_level("artifact_hourglass",2)
 s.cooldowns["skill_ember_orb"]=5.0;s.on_cast("skill_attack",arena.player.position);s.on_cast("skill_totem",arena.player.position)
 check(s.cooldowns["skill_ember_orb"]<5,"alternating skill types shortens spell cooldown")
 clean();arena.player.position=Vector3(0,0,9);arena.player.rules.set_artifact_level("artifact_ward_bell",1);before=other.hp
 s.on_block();await frames(10)
 check(other.hp<before and other.elements.has("shock"),"block trigger damages nearby enemies with lightning")
 clean();arena.player.rules.set_artifact_level("artifact_dash_ember",2);s.on_cast("skill_dash",arena.player.position)
 check(s.fields.size()==1 and s.fields[0].element=="ember","dash leaves a real elemental field")
 clean();arena.player.rules.set_artifact_level("artifact_spore_garden",2);e.elements={"poison":s.clock+4};e.hp=1
 hit(e,["physical"])
 check(s.fields.size()==1 and s.fields[0].element=="poison","poisoned death spawns persistent poison field")
 clean();arena.player.rules.set_artifact_level("artifact_frost_heart",2);e.elements={"frost":s.clock+4};e.hp=1;before=other.hp
 hit(e,["physical"]);await frames(10)
 check(other.hp<before and other.elements.has("frost"),"frozen death shards damage and spread frost")
 clean();arena.player.rules.set_artifact_level("artifact_storm_capacitor",3)
 for j in range(4):
  s.clock+=.5;hit(e,["water"]);hit(e,["shock"])
 check(s.pending.any(func(ev):return ev.context.source=="capacitor"),"multiple reactions discharge capacitor")
 clean()
 var offers: Array=arena.growth.item_choices(arena.rng)
 check(offers.size()==3 and offers[0]!=offers[1] and offers[1]!=offers[2],"discovery offers remain unique")
 check(not arena.growth.synergy_hint(offers[0]).is_empty(),"discovery prioritizes a partner for current spells")
 # Equipping and swapping secrets never resets their own cooldowns.
 arena.growth.spell_slots.assign(["skill_tide_pool","skill_gale_vortex"])
 arena.hud.configure_spells(arena.growth.spell_slots,arena.growth.skill_levels)
 check(arena.hud._skill_cooldowns.arcane_a_cd.title_label.text=="涌泉" and arena.hud._skill_cooldowns.arcane_b_cd.title_label.text=="卷岚","secret slots use actual equipped names")
 arena.growth.spell_slots.reverse();arena.hud.configure_spells(arena.growth.spell_slots,arena.growth.skill_levels)
 check(arena.hud._skill_cooldowns.arcane_a_cd.level_label!=arena.hud._skill_cooldowns.arcane_b_cd.level_label,"swapping spells preserves separate level labels")
 clean()
 var mobile: Dictionary=arena._spawn_npc("scout",Vector3(2,0,8));mobile.hp=10000;mobile.node.set_physics_process(false)
 arena.player.rules.set_artifact_level("artifact_gravity_core",2)
 var original: Vector3=mobile.node.position
 hit(e,["physical"])
 check(mobile.node.position.distance_to(e.node.position)<original.distance_to(e.node.position),"gravity moves a real NPC through collision-checked motion")
 s.clear();hit(mobile,["water"]);hit(mobile,["frost"]);original=mobile.node.position
 mobile.node.set_physics_process(true);await frames(8)
 check(mobile.node.position.is_equal_approx(original),"frozen NPC stops real locomotion")
 mobile.node.set_physics_process(false)
 # Worst-case setup is bounded; every queued child has provenance.
 clean()
 for id in C.ITEM_IDS:arena.player.rules.set_artifact_level(id,3)
 var root_cause: Dictionary=s.context("stress",["physical","ember","water","frost","poison","shock"])
 for j in range(100):arena._damage_enemy(e,1,root_cause.duplicate(true))
 check(s.pending.size()<=s.MAX_QUEUE,"chain queue cap")
 await frames(90)
 check(s.fields.size()<=s.MAX_FIELDS,"persistent field cap")
 check(s.capped_events>0,"event caps exercised under stress")
 s.clear();check(s.pending.is_empty() and s.fields.is_empty() and s.bolts.is_empty(),"room clear disposes pending combat")
 arena.queue_free();await process_frame
 print("WANXIANG_TEST checks=%d failures=%s" % [checks,failures]);quit(0 if failures.is_empty() else 1)
