extends RefCounted
## The same command gate is used by local play and the authoritative host.
const C=preload("res://rts/catalog.gd")

static func execute(sim, team: int, action: String, data: Dictionary) -> String:
	if team<0 or team>=sim.player_count or sim.winner!=-1 or sim.eliminated[team]:return "对局已结束"
	if data.size()>8:return "指令格式无效"
	var ids: Variant=data.get("ids",[])
	if not ids is Array or ids.size()>128:return "选择单位过多"
	var owned: Array=[]
	for id in ids:
		if not id is int:return "单位编号无效"
		if not sim.entities.has(id):continue # A unit may die while its order is in flight.
		if sim.entities[id].team!=team:return "只能指挥自己的单位"
		if id not in owned:owned.append(id)
	var pos: Variant=data.get("pos",Vector2.ZERO)
	if not pos is Vector2 or not pos.is_finite():return "目标位置无效"
	if pos.x<0 or pos.y<0 or pos.x>sim.world.x or pos.y>sim.world.y:return "目标超出战场"
	var kind: Variant=data.get("kind","")
	var id: Variant=data.get("id",0)
	if not kind is String or kind.length()>32 or not id is int:return "指令格式无效"
	match action:
		"build":return sim.build(team,kind,pos)
		"produce":return sim.queue_unit(team,id,kind)
		"research":return sim.start_research(team,kind)
		"cancel":return "" if sim.cancel_queue(team,id) else "请选择有生产任务的己方建筑"
		"ability":return "" if sim.ability(team,owned) else "请选中指挥官，且护阵需要冷却就绪"
		"order":
			if owned.is_empty():return "请先选择己方部队"
			var order: Variant=data.get("order","")
			var target: Variant=data.get("target",0)
			var ore_id: Variant=data.get("ore",-1)
			if order not in ["move","attack_move","attack","gather","stop"] or not target is int or not ore_id is int:return "未知指令"
			if order=="attack" and (not sim.entities.has(target) or sim.allied(sim.entities[target].team,team) or not sim.is_visible(team,sim.entities[target].pos)):return "目标已离开视野"
			if order=="gather" and (ore_id<0 or ore_id>=sim.ore.size() or not sim.is_visible(team,sim.ore[ore_id].pos)):return "请先侦察矿区"
			sim.issue(team,owned,order,pos,target,ore_id)
			return ""
		_:return "未知指令"
