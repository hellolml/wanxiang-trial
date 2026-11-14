extends RefCounted
## Match-local progression. World schedules choices; this state validates offers and ranks.
const LEVEL_CAP := 20
const RANK_CAP := 3
const Catalog=preload("res://combat/wanxiang_catalog.gd")
const ITEM_IDS = Catalog.ITEM_IDS
const SKILL_IDS := ["skill_attack", "skill_block", "skill_dash", "skill_totem", "skill_shield_throw", "skill_storm"] + Catalog.SPELL_IDS
const BASE_NAMES = Catalog.NAMES
const BASE_HINTS = Catalog.HINTS
const HeroCatalog=preload("res://combat/hero_catalog.gd")
const Forms=preload("res://combat/shield_forms.gd")
var hero_id := "pan"
var shield_form := ""
var NAMES: Dictionary=BASE_NAMES.duplicate()
var HINTS: Dictionary=BASE_HINTS.duplicate()
var combat
var base_config: Dictionary
var level_cap := LEVEL_CAP
var level := 1
var xp := 0
var skill_levels: Dictionary = {}
var offered: Array[String] = []
var choices_taken := 0
var spell_slots: Array[String] = ["skill_ember_orb","skill_frost_nova"]

func _init(combat_state) -> void:
	combat = combat_state
	base_config = combat.config.duplicate(true)
	for id in SKILL_IDS:
		skill_levels[id] = 1

func set_hero(id: String) -> void:
	if id!=hero_id:shield_form=""
	hero_id=id
	NAMES=BASE_NAMES.duplicate()
	HINTS=BASE_HINTS.duplicate()
	if HeroCatalog.KITS.has(id):
		NAMES.merge(HeroCatalog.KITS[id],true)
		for key in HeroCatalog.KITS[id]:
			HINTS[key]={"skill_attack":"左键射击；按住左键持续攻击，保持移动与瞄准。","skill_block":"按住 Q 防御正面攻击；蓄雷钉可将格挡转为电荷。","skill_dash":"Space 位移，优先沿移动方向。","skill_totem":"E 在鼠标空地部署装置；仍可作为电弧导体。","skill_shield_throw":"按 1 沿朝向发射；右键可精确瞄准。","skill_storm":"按 2 进入过载，配合普攻与炮台集中爆发。" if id=="deng" else "鼠标选择空地，按 2 召唤多波箭雨。"}[key]
	apply_stats()

func describe_for_hero(id: String, at_rank: int) -> String:
	if id=="skill_shield_throw" and hero_id=="pan" and not shield_form.is_empty():
		var n:=clampi(at_rank-1,0,2)
		return Forms.DATA[shield_form].name+" · 基础威力 %d\n%.1f 秒冷却 · 保留当前形态" % [[36,48,62][n],[6.0,5.2,4.4][n]*float(Forms.DATA[shield_form].cooldown)]
	if id in Catalog.SPELL_IDS: return Catalog.describe(id,at_rank)
	if hero_id!="pan" and id in SKILL_IDS:return HeroCatalog.description(hero_id,id,at_rank)
	return describe(id,at_rank)

static func threshold(target_level: int) -> int:
	# Total XP: Lv.2=30, Lv.3=70, Lv.4=120; each following level costs 10 more.
	var steps := clampi(target_level - 1, 0, LEVEL_CAP - 1)
	return 20 * steps + 5 * steps * (steps + 1)

func grant_xp(amount: int) -> Array[int]:
	var gained: Array[int] = []
	if amount <= 0 or level >= level_cap:
		return gained
	xp = mini(threshold(level_cap), xp + mini(amount, threshold(level_cap)))
	while level < level_cap and xp >= threshold(level + 1):
		level += 1
		gained.append(level)
	if not gained.is_empty():
		apply_stats()
	return gained

func rank(id: String) -> int:
	return combat.artifact_level(id) if id in ITEM_IDS else int(skill_levels.get(id, 0))

func damage_multiplier() -> float:
	return 1.0 + 0.04 * (level - 1)

func make_offer(rng: RandomNumberGenerator) -> Array[Dictionary]:
	# Reopening a modal never rerolls it. Later queued levels generate after selection.
	if not offered.is_empty():
		return _offer_data()
	if choices_taken == 0 and combat.snapshot()["artifacts"].is_empty():
		offered.assign(["artifact_orbit_blades", "artifact_storm_sprite", "artifact_charge_pin"])
		return _offer_data()
	var new_items: Array[String] = []
	var owned_items: Array[String] = []
	var skills: Array[String] = []
	for id in ITEM_IDS:
		if rank(id) == 0:
			new_items.append(id)
		elif rank(id) < RANK_CAP:
			owned_items.append(id)
	for id in SKILL_IDS:
		if rank(id) < RANK_CAP:
			skills.append(id)
	var remaining: Array[String] = []
	remaining.append_array(new_items)
	remaining.append_array(owned_items)
	remaining.append_array(skills)
	# A new discovery, an owned upgrade, and a skill whenever those pools exist.
	for pool in [new_items, owned_items, skills]:
		if not pool.is_empty():
			var id: String = pool[rng.randi_range(0, pool.size() - 1)]
			offered.append(id)
			remaining.erase(id)
	while offered.size() < 3 and not remaining.is_empty():
		var index := rng.randi_range(0, remaining.size() - 1)
		offered.append(remaining[index])
		remaining.remove_at(index)
	return _offer_data()

func _offer_data() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	for id in offered:
		result.append(option(id))
	return result

func choose(id: String) -> bool:
	# Only a live offer can spend a level reward; duplicates/stale events do nothing.
	if id not in offered or id not in ITEM_IDS + SKILL_IDS or rank(id) >= RANK_CAP:
		return false
	if id in ITEM_IDS:
		combat.set_artifact_level(id, rank(id) + 1)
	else:
		skill_levels[id] = rank(id) + 1
	offered.clear()
	choices_taken += 1
	apply_stats()
	return true

func acquire_item(id: String) -> Dictionary:
	# Ground loot is separate from level rewards; never clear/spend a queued offer.
	if id not in ITEM_IDS:
		return {"success":false}
	var current := rank(id)
	if current >= RANK_CAP:
		return {"success":true, "outcome":"maxed", "rank":current, "xp":30}
	combat.set_artifact_level(id, current + 1)
	apply_stats()
	return {"success":true, "outcome":"new" if current==0 else "upgrade", "rank":current+1, "xp":0}

func option(id: String) -> Dictionary:
	var current := rank(id)
	var next_rank := mini(RANK_CAP, current + 1)
	return {
		"id":id, "name":NAMES.get(id, id), "kind":"item" if id in ITEM_IDS else "skill",
		"level":current, "next_level":next_rank, "icon_id":id,
		"asset_id":id if id in ITEM_IDS else "",
		"description":describe_for_hero(id, next_rank) if current == 0 else describe_for_hero(id, current) + "\n↓\n" + describe_for_hero(id, next_rank),
		"hint":HINTS.get(id, "") + synergy_hint(id),
	}

static func describe(id: String, at_rank: int) -> String:
	if id in Catalog.NEW_ITEMS or id in Catalog.SPELL_IDS: return Catalog.describe(id,at_rank)
	var n := clampi(at_rank - 1, 0, 2)
	match id:
		"artifact_orbit_blades": return "%d 枚环刃 · %d 伤害\n环绕半径 %.1f 米" % [[3,4,5][n], [18,26,34][n], [1.8,2.1,2.4][n]]
		"artifact_storm_sprite": return "每 %.1f 秒电击 · %d 伤害\n索敌 %.1f 米 · 命中充能 %d" % [[2.0,1.6,1.2][n], [16,24,32][n], [6.0,6.5,7.0][n], [2,3,4][n]]
		"artifact_charge_pin": return "电荷上限 %d\n松盾伤害：基础 + 电荷 × %.2f" % [[60,85,110][n], [0.5,0.65,0.8][n]]
		"artifact_conduction_ring": return "图腾传电 %.1f 米 · 最多 %d 跳\n每跳保留 %d%% 伤害" % [[3.0,3.6,4.2][n], [3,4,5][n], [80,85,90][n]]
		"artifact_echo_coil": return "每导体返盾 %d · 持续 %d 秒\n每条电弧 / 每秒上限 %d / %d" % [[6,9,12][n], [4,5,6][n], [12,18,24][n], [24,36,48][n]]
		"skill_attack": return "%d 伤害 · %.2f 秒间隔\n攻击距离 %.1f 米" % [[45,60,78][n], [0.62,0.54,0.46][n], [2.3,2.5,2.7][n]]
		"skill_block": return "格挡耐力 %d · 正面角度 %d°\n完美格挡窗口 %.2f 秒" % [[100,120,140][n], [120,145,170][n], [0.35,0.45,0.55][n]]
		"skill_dash": return "%d 伤害 · %.1f 秒冷却" % [[55,75,100][n], [3.4,2.9,2.4][n]]
		"skill_totem": return "最多 %d 座 · %d 生命\n持续 %d 秒 · %.1f 秒冷却" % [[2,3,4][n], [60,90,120][n], [12,16,20][n], [3.0,2.6,2.2][n]]
		"skill_shield_throw": return "往返各 %d 伤害 · %.1f 秒冷却\n飞行距离 %d 米" % [[36,48,62][n], [6.0,5.2,4.4][n], [8,9,10][n]]
		"skill_storm": return "%d 次落雷 · 每次 %d 伤害\n半径 %.1f 米 · %d 秒冷却" % [[3,4,5][n], [24,32,40][n], [3.0,3.5,4.0][n], [14,12,10][n]]
	return ""

func apply_stats() -> void:
	# Rebuild from immutable baselines: repeated refreshes cannot stack bonuses.
	var config: Dictionary = base_config.duplicate(true)
	var p: Dictionary = config["player"]
	var r: Dictionary = config["rules"]
	var t: Dictionary = config["totem"]
	var s: Dictionary = config["skills"]
	var n := rank("skill_attack") - 1
	p["attack_damage"] = [45.0,60.0,78.0][n]
	p["attack_cooldown"] = [0.62,0.54,0.46][n]
	p["attack_range"] = [2.3,2.5,2.7][n]
	n = rank("skill_block") - 1
	r["max_guard"] = [100.0,120.0,140.0][n]
	p["block_angle_degrees"] = [120.0,145.0,170.0][n]
	p["perfect_block_window"] = [0.35,0.45,0.55][n]
	n = rank("skill_dash") - 1
	p["dash_damage"] = [55.0,75.0,100.0][n]
	p["dash_cooldown"] = [3.4,2.9,2.4][n]
	n = rank("skill_totem") - 1
	t["max_count"] = [2,3,4][n]
	t["max_hp"] = [60.0,90.0,120.0][n]
	t["duration"] = [12.0,16.0,20.0][n]
	t["cooldown"] = [3.0,2.6,2.2][n]
	n = rank("skill_shield_throw") - 1
	s["shield_throw_damage"] = [36.0,48.0,62.0][n]
	s["shield_throw_cooldown"] = [6.0,5.2,4.4][n]
	s["shield_throw_range"] = [8.0,9.0,10.0][n]
	n = rank("skill_storm") - 1
	s["storm_damage"] = [24.0,32.0,40.0][n]
	s["storm_cooldown"] = [14.0,12.0,10.0][n]
	s["storm_radius"] = [3.0,3.5,4.0][n]
	s["storm_pulses"] = [3,4,5][n]
	s["storm_duration"] = [3.0,3.6,4.2][n]
	n = maxi(0, rank("artifact_charge_pin") - 1)
	r["charge_cap"] = [60.0,85.0,110.0][n]
	r["arc_charge_factor"] = [0.5,0.65,0.8][n]
	n = maxi(0, rank("artifact_conduction_ring") - 1)
	r["chain_range"] = [3.0,3.6,4.2][n]
	r["chain_max_hops"] = [3,4,5][n]
	r["chain_damage_multiplier"] = [0.8,0.85,0.9][n]
	n = maxi(0, rank("artifact_echo_coil") - 1)
	r["echo_shield_per_conductor"] = [6.0,9.0,12.0][n]
	r["echo_shield_per_root"] = [12.0,18.0,24.0][n]
	r["echo_shield_per_second"] = [24.0,36.0,48.0][n]
	r["shield_duration"] = [4.0,5.0,6.0][n]
	r["max_hp"] = float(base_config["rules"]["max_hp"]) + (level - 1) * float(base_config.get("progression", {}).get("hp_per_level",60.0))
	HeroCatalog.apply(hero_id,config,skill_levels)
	var health_gain := maxf(0.0, float(r["max_hp"]) - combat.max_hp)
	var guard_gain := maxf(0.0, float(r["max_guard"]) - combat.max_guard)
	combat.config = config
	combat.rules = config["rules"]
	combat.max_hp = float(r["max_hp"])
	combat.max_guard = float(r["max_guard"])
	combat.max_charge = float(r["charge_cap"])
	combat.max_shield = combat.max_hp * float(r["shield_max_hp_ratio"])
	if combat.alive:
		combat.hp = minf(combat.max_hp, combat.hp + health_gain)
		combat.guard = minf(combat.max_guard, combat.guard + guard_gain)
	combat.charge = minf(combat.charge, combat.max_charge)
	combat.shield = minf(combat.shield, combat.max_shield)

func snapshot() -> Dictionary:
	var catalog: Dictionary = {}
	for id in ITEM_IDS + SKILL_IDS:
		catalog[id] = describe_for_hero(id, maxi(1, rank(id)))
	return {
		"level":level, "level_cap":level_cap, "xp":xp, "xp_next":threshold(mini(level_cap, level+1)),
		"xp_in_level":xp-threshold(level) if level < level_cap else 1,
		"xp_to_next":threshold(level+1)-threshold(level) if level < level_cap else 1,
		"skill_levels":skill_levels.duplicate(), "artifact_levels":combat.artifact_levels(),
		"hero_damage_bonus":roundi((damage_multiplier()-1.0)*100.0), "upgrade_catalog":catalog,
		"shield_form":shield_form,
	}

func select_shield_form(id: String, training:=false) -> bool:
	if hero_id!="pan" or id not in Forms.IDS or (not shield_form.is_empty() and not training):return false
	shield_form=id
	return true

func synergy_hint(id: String) -> String:
	if id not in Catalog.NEW_ITEMS:return ""
	var element: String=Catalog.NEW_ITEMS[id].element
	for recipe in Catalog.REACTIONS:
		var other: String=recipe.b if recipe.a==element else recipe.a if recipe.b==element else ""
		if other.is_empty():continue
		for owned in Catalog.NEW_ITEMS:
			if rank(owned)>0 and Catalog.NEW_ITEMS[owned].element==other:
				return "\n已有 "+Catalog.NAMES[owned]+" → 可触发【"+recipe.name+"】"
	for spell in spell_slots:
		for recipe in Catalog.REACTIONS:
			if (recipe.a==element and recipe.b==Catalog.SPELLS[spell].element) or (recipe.b==element and recipe.a==Catalog.SPELLS[spell].element):
				return "\n已带 "+Catalog.NAMES[spell]+" → 可触发【"+recipe.name+"】"
	return ""

func item_choices(rng: RandomNumberGenerator) -> Array:
	var fresh: Array=[]
	var upgrades: Array=[]
	var partners: Array=[]
	for id in ITEM_IDS:
		if rank(id)>=RANK_CAP:continue
		if rank(id)>0:upgrades.append(id)
		else:
			fresh.append(id)
			if not synergy_hint(id).is_empty():partners.append(id)
	var result: Array=[]
	for pool in [partners,fresh,upgrades]:
		var remaining: Array=pool.filter(func(id):return id not in result)
		if not remaining.is_empty():result.append(remaining[rng.randi_range(0,remaining.size()-1)])
	var rest: Array=(fresh+upgrades).filter(func(id):return id not in result)
	while result.size()<3 and not rest.is_empty():
		var index:=rng.randi_range(0,rest.size()-1)
		result.append(rest[index]);rest.remove_at(index)
	return result
