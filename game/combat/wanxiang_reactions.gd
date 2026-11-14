extends Node3D
## One bounded event graph for skills, passive items, elements and secondary damage.
const C=preload("res://combat/wanxiang_catalog.gd")
const ELEMENTS=["ember","frost","shock","poison","water"]
const ELEMENT_ITEMS={"ember":"artifact_ember_seed","frost":"artifact_rime_needle","shock":"artifact_storm_cell","poison":"artifact_venom_fang","water":"artifact_tide_pearl"}
const PALETTE={"ember":Color("ff9563"),"frost":Color("a1deff"),"shock":Color("ffe388"),"poison":Color("b4de72"),"water":Color("73ded8"),"wind":Color("d1e6bc"),"physical":Color("e4cda0")}
const MAX_QUEUE=128
const MAX_FIELDS=16
const MAX_ROOT_HITS=32
const MAX_DEPTH=3
var arena
var clock =0.0
var sequence =0
var roots: Dictionary={}
var pending: Array[Dictionary]=[]
var fields: Array[Dictionary]=[]
var bolts: Array[Dictionary]=[]
var cooldowns: Dictionary={}
var gate_until: Dictionary={}
var reaction_counts: Dictionary={}
var recent: Array[String]=[]
var total_reactions =0
var capped_events =0
var last_skill =""
var last_skill_at =-100.0
var capacitor =0
var secondary_used: int = 0
var secondary_window: float = 0
var _tick =0.0
var _room_id =0
var _vfx_budget =0
var _vfx_reset_at=0.0

func context(source: String, tags: Array=[], secondary:=false, parent: Dictionary={}) -> Dictionary:
 var c =parent.duplicate(true)
 if not c.has("root"):
  sequence+=1;c["root"]=sequence;roots[sequence]={"at":clock,"hits":0}
 c["source"]=source;c["tags"]=tags.duplicate();c["secondary"]=secondary
 c["origin"]=parent.get("origin",parent.get("source",source))
 c["depth"]=int(parent.get("depth",-1))+1
 return c
func _level(suffix: String) -> int: return arena.player.rules.artifact_level("artifact_"+suffix)
func _gate(key: String, interval: float) -> bool:
 if float(gate_until.get(key,-100.0))>clock:return false
 gate_until[key]=clock+interval;return true
func _alive(e: Dictionary) -> bool: return bool(e.get("alive",false)) and is_instance_valid(e.get("node"))
func _states(e: Dictionary) -> Dictionary:
 if not e.has("elements"):e["elements"]={}
 return e["elements"]
func frozen(e: Dictionary) -> bool: return float(e.get("frozen_until",0))>clock
func _at(e: Dictionary) -> Vector3: return e.node.position
func _near(at: Vector3, radius: float, except_id: String="") -> Array[Dictionary]:
 var result: Array[Dictionary]=[]
 for e: Dictionary in arena.enemy_records:
  if _alive(e) and str(e.id)!=except_id and _at(e).distance_to(at)<=radius and arena._clear_path(at,_at(e)):result.append(e)
 result.sort_custom(func(a,b):return _at(a).distance_squared_to(at)<_at(b).distance_squared_to(at))
 return result
func accept(c: Dictionary) -> bool:
 if c.is_empty():return true
 if c.get("secondary",false):
  if clock-secondary_window>=1:secondary_window=clock;secondary_used=0
  if secondary_used>=120:capped_events+=1;return false
  secondary_used+=1
 var id:int=int(c.get("root",0))
 if int(c.get("depth",0))>MAX_DEPTH or not roots.has(id):capped_events+=1;return false
 if int(roots[id].hits)>=MAX_ROOT_HITS:capped_events+=1;return false
 roots[id].hits+=1;return true
func augment(c: Dictionary) -> Dictionary:
 if c.is_empty():c=context("skill_attack",["physical"])
 if not c.get("secondary",false):
  for element in ELEMENTS:
   if arena.player.rules.has_artifact(ELEMENT_ITEMS[element]) and element not in c.tags:c.tags.append(element)
 return c
func on_hit(e: Dictionary, raw_damage: float, c: Dictionary, killed: bool) -> void:
 var tags: Array=c.get("tags",[])
 var states =_states(e)
 # Actual physical damage shatters an existing freeze, independent of who froze it.
 if "physical" in tags and frozen(e) and _gate("shatter:"+str(e.id),.6):
  e["frozen_until"]=0.0
  _announce("shatter","碎冰",_at(e),"frost")
  _area(_at(e),2.7,raw_damage*.65+12,["frost"],c,"shatter")
 for element in tags:
  if element in ELEMENTS:_apply_element(e,element,raw_damage,c)
 if not c.get("secondary",false):
  var others =_near(_at(e),4.8,str(e.id))
  var n =_level("splinter_prism")
  if n>0 and _gate("split",.7):
   for other in others.slice(0,n):_enqueue(other,raw_damage*(.25+n*.1),tags,c,"split",.08,_at(e))
  n=_level("ricochet_stone")
  if n>0 and not others.is_empty() and _at(others[0]).distance_to(_at(e))<=3.0+n and _gate("ricochet",.7):
   _enqueue(others[0],raw_damage*(.3+n*.1),tags,c,"ricochet",.14,_at(e))
  n=_level("echo_mirror")
  if n>0 and not killed and _gate("echo",1.2):_enqueue(e,raw_damage*(.3+n*.15),tags,c,"echo",.7,_at(e))
  n=_level("gravity_core")
  if n>0 and _gate("gravity",2.4-n*.3):_pull(_at(e),3+n*.5)
 if killed:
  var n =_level("blood_pact")
  if n>0:arena.player.rules.hp=minf(arena.player.rules.max_hp,arena.player.rules.hp+2+n*2)
  n=_level("powder_keg")
  if n>0:_area(_at(e),2+n*.3,18+n*9,["ember"],c,"detonate")
  n=_level("spore_garden")
  if n>0 and float(states.get("poison",0))>clock:_field(_at(e),2.0,4.0,5+n*3,"poison",c)
  n=_level("frost_heart")
  if n>0 and (float(states.get("frost",0))>clock or frozen(e)):_area(_at(e),3,12+n*8,["frost"],c,"ice_shards")

func _apply_element(e: Dictionary, element: String, damage: float, c: Dictionary) -> void:
 var states =_states(e)
 # A reaction consumes both ingredients; leftover elements survive for later hits.
 if float(e.get("reaction_ready",0))<=clock:
  for recipe in C.REACTIONS:
   var other: String=recipe.b if recipe.a==element else recipe.a if recipe.b==element else ""
   if other.is_empty() or float(states.get(other,0))<=clock:continue
   states.erase(other);states.erase(element);e["reaction_ready"]=clock+.45
   _react(e,recipe,damage,c);return
 var rank:int=arena.player.rules.artifact_level(ELEMENT_ITEMS[element])
 states[element]=clock+3.0+maxi(1,rank)
 # Visual marks use the label already attached to the enemy, no permanent particles.
 if _alive(e) and e.label.visible:e.label.text="%s  %d  %s" % [e.get("name","守卫"),int(e.hp),_state_text(states)]
func _state_text(states: Dictionary) -> String:
 var text =""
 for k in states:
  if float(states[k])>clock:text+={"ember":"炎","frost":"霜","shock":"雷","poison":"毒","water":"湿"}.get(k,"")
 return text
func _react(e: Dictionary, recipe: Dictionary, damage: float, c: Dictionary) -> void:
 var rank =maxi(arena.player.rules.artifact_level(ELEMENT_ITEMS[recipe.a]),arena.player.rules.artifact_level(ELEMENT_ITEMS[recipe.b]))
 var power:float=(12+minf(damage,100)*.55)*(1+rank*.15)
 var at =_at(e)
 _announce(recipe.id,recipe.name,at,recipe.a)
 match recipe.id:
  "freeze":
   e["frozen_until"]=clock+(.2 if e.get("role","")=="boss" else 1.4)
   _enqueue(e,power*.5,[],c,"freeze",.03,at)
  "thermal":_enqueue(e,power*1.8,[],c,"thermal",.03,at)
  "steam":_area(at,3,power,[],c,"steam")
  "overload":_area(at,3,power*1.2,[],c,"overload")
  "wildfire":_area(at,2.8,power,["ember"],c,"wildfire")
  "superconduct":_area(at,2.8,power*.8,["frost"],c,"superconduct")
  "conduction":
   for other in _near(at,4,str(e.id)).slice(0,3):_enqueue(other,power,["shock"],c,"conduction",.08,at)
  "ion":_area(at,3.2,power*.7,["poison"],c,"ion")
  "bloom":_field(at,2.3,4,power*.25,"poison",c)
 var n =_level("barrier_core")
 if n>0 and _gate("barrier",.8):arena.player.rules.gain_temporary_shield(3+n*3,4)
 n=_level("storm_capacitor")
 if n>0:
  capacitor+=1
  if capacitor>=7-n and _gate("capacitor",1):
   capacitor=0;_area(arena.player.position,5,12+n*9,["shock"],c,"capacitor")
func _announce(id: String, title: String, at: Vector3, element: String) -> void:
 reaction_counts[id]=int(reaction_counts.get(id,0))+1;total_reactions+=1
 if recent.is_empty() or recent.back()!=title:
  recent.append(title)
  if recent.size()>4:recent.pop_front()
 if _vfx_budget<6 and _gate("announce:"+id,.18):
  arena._float_text(title,at+Vector3.UP*2.1,PALETTE[element]);_vfx_budget+=1
  arena.combat_vfx.burst(at+Vector3.UP*.5,PALETTE[element],1.5)
func _enqueue(e: Dictionary, damage: float, tags: Array, parent: Dictionary, source: String, delay: float, from: Vector3) -> void:
 if not _alive(e):return
 if pending.size()>=MAX_QUEUE or int(parent.get("depth",0))>=MAX_DEPTH:capped_events+=1;return
 pending.append({"enemy":e,"damage":damage,"context":context(source,tags,true,parent),"at":clock+delay,"from":from})
func _area(at: Vector3, radius: float, damage: float, tags: Array, c: Dictionary, source: String) -> void:
 _flash(at,radius,PALETTE.get(str(tags[0]) if not tags.is_empty() else "physical",Color.WHITE))
 for e in _near(at,radius):_enqueue(e,damage,tags,c,source,.05,at)
func _flash(at: Vector3, radius: float, color: Color) -> void:
 if _vfx_budget>=18:return
 _vfx_budget+=1
 var ring: Node3D=arena._ring(radius,.045,color)
 add_child(ring);ring.position=at+Vector3.UP*.09
 var tween =ring.create_tween();tween.tween_property(ring,"scale",Vector3.ONE*1.12,.32);tween.tween_callback(ring.queue_free)
func _pull(at: Vector3, radius: float) -> void:
 _flash(at,radius,PALETTE.wind)
 for e in _near(at,radius):
  if e.get("role","") in ["boss","device","pylon"]:continue
  var actor: Node3D=e.node
  if actor is CharacterBody3D:
   var motion =actor.position.direction_to(at)*minf(.7,actor.position.distance_to(at))
   if not actor.test_move(actor.global_transform,motion):actor.position+=motion;actor.reset_physics_interpolation()

func on_cast(id: String, at: Vector3) -> void:
 if not arena.is_simulating():return
 var n =_level("hourglass")
 if n>0 and last_skill!=id and not last_skill.is_empty() and clock-last_skill_at<4 and _gate("hourglass",1):
  for key in cooldowns:cooldowns[key]=maxf(0,float(cooldowns[key])-(.3+n*.2))
 if id=="skill_dash":
  if _level("dash_ember")>0:_field(at,1.8,3,5+_level("dash_ember")*4,"ember",context(id))
  # Skill-to-skill: a spell cast within two seconds of a dash emits a second ring.
  gate_until["dash_combo"]=clock+2
 last_skill=id;last_skill_at=clock
func on_block() -> void:
 var n =_level("ward_bell")
 if n>0 and _gate("ward",2.5-n*.3):_area(arena.player.position,3,9+n*6,["shock"],context("skill_block"),"ward")
func cast(slot: int) -> bool:
 if not arena.is_simulating() or not arena.player.rules.alive or slot<0 or slot>1:return false
 var id: String=arena.growth.spell_slots[slot]
 if float(cooldowns.get(id,0))>0 or arena.player.dash_time>0:return false
 var rank:int=arena.growth.rank(id)
 var origin: Vector3=arena.player.position
 var at: Vector3=arena.mouse_ground_point();at.y=0
 var delta =at-origin
 if delta.length()>7:at=origin+delta.normalized()*7
 if id in ["skill_tide_pool","skill_gale_vortex"] and (not arena._clear_path(origin,at) or not arena.pan_skills._valid_storm_center(at)):return false
 cooldowns[id]=C.spell_cooldown(id,rank)
 _spell(id,origin,at,C.spell_damage(id,rank),false)
 if float(gate_until.get("dash_combo",0))>clock:
  gate_until.erase("dash_combo")
  _area(origin,3.5,C.spell_damage(id,rank)*.4,[C.SPELLS[id].element],context(id),"dash_weave")
  _announce("dash_weave","踏步织法",origin,"wind")
 var n =_level("relay_spindle")
 if n>0 and _gate("relay",5.0-n):
  for t in arena.totems:
   if t.alive and t.node.position.distance_to(origin)<=8:
    _spell(id,t.node.position,at,C.spell_damage(id,rank)*(.35+n*.1),true)
    _announce("relay","图腾共鸣",t.node.position,"shock");break
 on_cast(id,origin)
 arena.player.play_motion("attack",true);arena._sound("deploy")
 return true
func _spell(id: String, origin: Vector3, at: Vector3, damage: float, replica: bool) -> void:
 var c =context(id,[C.SPELLS[id].element],replica)
 match id:
  "skill_ember_orb":
   if bolts.size()>=12:return
   var node: Node3D=arena._ring(.27,.12,PALETTE.ember)
   add_child(node);node.position=origin+Vector3.UP*.8
   bolts.append({"node":node,"dir":arena.player.aim,"damage":damage,"left":10.0,"context":c,"hits":[],"field_hits":[]})
  "skill_frost_nova":
   _field(origin,3.2,3.2,damage*.25,"frost",c)
   for e in _near(origin,3.2):arena._damage_enemy(e,damage,c.duplicate(true))
   _flash(origin,3.2,PALETTE.frost)
  "skill_tide_pool":_field(at,3.1,5.0,damage,"water",c)
  "skill_gale_vortex":_field(at,3.5,4.0,damage,"wind",c)
func _field(at: Vector3, radius: float, duration: float, damage: float, element: String, parent: Dictionary) -> void:
 if fields.size()>=MAX_FIELDS:return
 var c =context(parent.get("source","field"),[element],bool(parent.get("secondary",false)),parent)
 var node =Node3D.new();add_child(node);node.position=at+Vector3.UP*.10
 node.add_child(arena._ring(radius,.035,PALETTE[element]))
 node.add_child(arena._ring(radius*.82,.018,PALETTE[element]))
 for i in range(5):
  var shard: Node3D=arena._beam(Vector3(0,0,-.10),Vector3(0,.25,.10),PALETTE[element],.05)
  node.add_child(shard);shard.position=Vector3(cos(i*TAU/5),.03,sin(i*TAU/5))*radius*.88
 fields.append({"node":node,"at":at,"radius":radius,"until":clock+duration,"pulse":clock,"damage":damage,"element":element,"context":c})
func _physics_process(delta: float) -> void:
 if arena==null or not is_instance_valid(arena.player):return
 var room:int=arena.academy.get_instance_id()
 if room!=_room_id:clear();_room_id=room
 if not arena.player.rules.alive:
  if not pending.is_empty() or not fields.is_empty() or not bolts.is_empty():clear()
  return
 if not arena.is_simulating():return
 clock+=delta
 if clock>=_vfx_reset_at:_vfx_budget=0;_vfx_reset_at=clock+.1
 for key in cooldowns:cooldowns[key]=maxf(0,float(cooldowns[key])-delta)
 for key in roots.keys():
  if clock-float(roots[key].at)>8:roots.erase(key)
 for key in gate_until.keys():
  if float(gate_until[key])<clock-1:gate_until.erase(key)
 var batch: Array[Dictionary]=[]
 for i in range(pending.size()-1,-1,-1):
  if batch.size()>=32:break
  if float(pending[i].at)<=clock:batch.push_front(pending[i]);pending.remove_at(i)
 for ev in batch:
  if _alive(ev.enemy) and arena._clear_path(ev.from,_at(ev.enemy)):
   if _vfx_budget<6:
    arena._lightning(ev.from+Vector3.UP*.7,_at(ev.enemy)+Vector3.UP*.7)
    _vfx_budget+=1
   arena._damage_enemy(ev.enemy,ev.damage,ev.context)
 _update_bolts(delta)
 for i in range(fields.size()-1,-1,-1):
  var f: Dictionary=fields[i]
  if clock>=float(f.until):f.node.queue_free();fields.remove_at(i);continue
  f.node.rotation.y+=delta*(.45 if f.element=="wind" else .12)
  if clock<float(f.pulse):continue
  f.pulse=clock+.7
  if f.element=="wind":_pull(f.at,f.radius)
  for e in _near(f.at,f.radius):
   var c: Dictionary=f.context.duplicate(true)
   # Pulses are separate roots so a long-lived area never exhausts its birth event.
   c=context(c.source,c.tags,c.secondary)
   if f.element=="wind":
    for tag in _states(e):
     if float(e.elements[tag])>clock:
      for other in _near(_at(e),3,str(e.id)).slice(0,3):_enqueue(other,f.damage,[tag],c,"swirl",.05,_at(e))
      _announce("swirl","扩散",_at(e),tag);break
   arena._damage_enemy(e,float(f.damage),c)
 _tick+=delta
 if _tick>=1:
  _tick=fmod(_tick,1.0)
  for e in arena.enemy_records:
   if not _alive(e):continue
   var states =_states(e)
   var damage =0.0
   for tag in ["ember","poison"]:
    if float(states.get(tag,0))>clock:damage+=5+arena.player.rules.artifact_level(ELEMENT_ITEMS[tag])*2
   if damage>0:arena._damage_enemy(e,damage,context("dot",[],true))
func _update_bolts(delta: float) -> void:
 for i in range(bolts.size()-1,-1,-1):
  var b: Dictionary=bolts[i]
  var from: Vector3=b.node.position
  var to: Vector3=from+b.dir*minf(14*delta,b.left)
  var wall =get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(from,to,1))
  if not wall.is_empty():to=wall.position
  b.node.position=to;b.left-=from.distance_to(to)
  for f in fields:
   var nearest =Geometry2D.get_closest_point_to_segment(Vector2(f.at.x,f.at.z),Vector2(from.x,from.z),Vector2(to.x,to.z))
   if nearest.distance_to(Vector2(f.at.x,f.at.z))<=float(f.radius) and f.element in ELEMENTS and f.element not in b.context.tags:
    b.context.tags.append(f.element)
    _flash(to,.45,PALETTE[f.element])
  for e in arena.enemy_records:
   if not _alive(e) or e.id in b.hits:continue
   if arena.pan_skills._segment_visible(from,to,_at(e),.65):
    b.hits.append(e.id);arena._damage_enemy(e,b.damage,b.context.duplicate(true))
  if b.left<=.001 or not wall.is_empty():
   _field(to*Vector3(1,0,1),2.1,3,b.damage*.2,"ember",b.context)
   b.node.queue_free();bolts.remove_at(i)
func snapshot() -> Dictionary:
 return {"reactions":total_reactions,"recent":recent.duplicate(),"counts":reaction_counts.duplicate(),"queued":pending.size(),"fields":fields.size(),"capped":capped_events}
func clear() -> void:
 for f in fields:
  if is_instance_valid(f.node):f.node.queue_free()
 for b in bolts:
  if is_instance_valid(b.node):b.node.queue_free()
 fields.clear();bolts.clear();pending.clear();roots.clear();gate_until.clear();cooldowns.clear()
 _vfx_budget=0;_vfx_reset_at=0.0
 capacitor=0;last_skill="";last_skill_at=-100
 for e in arena.enemy_records:
  e.erase("elements");e.erase("frozen_until");e.erase("reaction_ready")
