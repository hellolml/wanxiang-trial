extends Node3D
## Reuse bounded labels and combine a target's burst damage into one readable
## number. This only presents feedback; damage/reaction scheduling is untouched.
const LIMIT:=32
const MERGE_WINDOW:=.16
var arena
var active: Array[Dictionary]=[]
var free_labels: Array[Label3D]=[]
var pending: Dictionary={}
var allocated:=0
var clock:=0.0
var flash_at:=0.0

func _ready() -> void:
	physics_interpolation_mode=Node.PHYSICS_INTERPOLATION_MODE_OFF

func damage(enemy: Dictionary, amount: float, secondary: bool) -> void:
	var id: String=str(enemy.id)
	var entry: Dictionary=pending.get(id,{"amount":0.0,"at":clock+MERGE_WINDOW,"position":enemy.node.position+Vector3.UP*2.65})
	entry.amount+=amount;entry.position=enemy.node.position+Vector3.UP*2.65
	pending[id]=entry
	if clock>=flash_at and not secondary:
		flash_at=clock+.055
		arena.combat_vfx.burst(enemy.node.position+Vector3.UP*.9,arena.GOLD,1.0 if amount>=50 else .6)

func emit_text(text: String, at: Vector3, color: Color) -> void:
	var label: Label3D
	if not free_labels.is_empty():label=free_labels.pop_back()
	elif allocated<LIMIT:
		label=arena._label3d("",color,30)
		add_child(label);allocated+=1
	else:return
	label.text=text;label.modulate=color;label.position=at;label.show()
	active.append({"node":label,"position":at,"age":0.0})

func _physics_process(delta: float) -> void:
	if not is_instance_valid(arena) or not arena.is_simulating():return
	clock+=maxf(0,delta)
	for i in range(active.size()-1,-1,-1):
		var e: Dictionary=active[i]
		e.age+=delta
		if e.age>=.8:
			e.node.hide();free_labels.append(e.node);active.remove_at(i)
		else:
			e.node.position=e.position+Vector3.UP*float(e.age)*.85
			e.node.modulate.a=minf(1.0,(.8-float(e.age))/.3)
	for id in pending.keys():
		var e: Dictionary=pending[id]
		if clock<e.at:continue
		emit_text(str(roundi(e.amount)),e.position,arena.GOLD)
		pending.erase(id)

func clear() -> void:
	for e in active:
		e.node.hide();free_labels.append(e.node)
	active.clear();pending.clear();flash_at=0.0
