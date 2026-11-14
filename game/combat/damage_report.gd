extends RefCounted
const Catalog=preload("res://combat/wanxiang_catalog.gd")
const Forms=preload("res://combat/shield_forms.gd")
var sources: Dictionary={}
var recent: Array[String]=[]
var total:=0.0
var secondary:=0.0
var hits:=0
var _last_chain:=""

func label(id: String) -> String:
	if id.begins_with("form_") and id.trim_prefix("form_") in Forms.IDS:return Forms.DATA[id.trim_prefix("form_")].name
	if id in Catalog.NAMES:return Catalog.NAMES[id]
	for reaction in Catalog.REACTIONS:
		if id==reaction.id:return reaction.name
	return {"split":"分光衍射","ricochet":"折跃弹射","echo":"迟响重演","shatter":"碎冰","detonate":"火药殉爆","ice_shards":"寒心冰片","dot":"元素持续伤害","swirl":"元素扩散","dash_weave":"踏步织法","arc":"导体电弧","capacitor":"雷能释放","awakening_echo":"觉醒回响"}.get(id,"其他命中")

func record(amount: float, context: Dictionary) -> void:
	if not is_finite(amount) or amount<=0:return
	var id:=str(context.get("source","skill_attack"))
	var entry: Dictionary=sources.get(id,{"damage":0.0,"hits":0})
	entry.damage+=amount;entry.hits+=1;sources[id]=entry
	total+=amount;hits+=1
	if context.get("secondary",false):secondary+=amount
	var origin:=str(context.get("origin",id))
	var chain:=label(origin)+" → "+label(id)
	if origin!=id and chain!=_last_chain:
		_last_chain=chain
		recent.push_front(chain)
		if recent.size()>5:recent.pop_back()

func rows() -> Array:
	var result: Array=[]
	for id in sources:result.append({"id":id,"name":label(id),"damage":sources[id].damage,"hits":sources[id].hits})
	result.sort_custom(func(a,b):return a.damage>b.damage)
	return result

func snapshot() -> Dictionary:
	return {"sources":sources.duplicate(true),"recent":recent.duplicate(),"total":total,"secondary":secondary,"hits":hits}

func restore(value: Variant) -> void:
	if not value is Dictionary:return
	var restored: Variant=value.get("sources",{})
	if not restored is Dictionary:return
	sources.clear();total=0;secondary=0;hits=0;recent.clear();_last_chain=""
	for id in restored:
		var entry: Variant=restored[id]
		if not id is String or not entry is Dictionary or sources.size()>=64:continue
		var damage: Variant=entry.get("damage",0)
		var count: Variant=entry.get("hits",0)
		if not (damage is float or damage is int) or not (count is float or count is int):continue
		if not is_finite(float(damage)) or not is_finite(float(count)) or damage<0:continue
		sources[id]={"damage":minf(damage,1e12),"hits":clampi(int(count),0,100000000)}
		total+=sources[id].damage;hits+=sources[id].hits
	var saved: Variant=value.get("secondary",0)
	if (saved is float or saved is int) and is_finite(float(saved)):secondary=clampf(saved,0,total)
	var chains: Variant=value.get("recent",[])
	if chains is Array:
		for chain in chains.slice(0,5):
			if chain is String and chain.length()<=120:recent.append(chain)
