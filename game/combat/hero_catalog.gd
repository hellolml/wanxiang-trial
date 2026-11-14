extends RefCounted
const HEROES := {
	"pan":{"name":"磐 · 盾卫","model":"char_pan","color":"ffbd45","role":"近战 / 反击","summary":"迎击储能，飞盾回旋。利用格挡与导体网络打出雷电反击。","signature":"Q 架盾反击\n1 回旋飞盾\n2 雷暴领域"},
	"xian":{"name":"弦 · 游侠","model":"char_xian","color":"7cddc4","role":"远程 / 穿透","summary":"保持距离，用猎印放大伤害，再以穿透箭和连矢打穿敌阵。","signature":"E 猎印信标\n1 追风连矢\n2 流星箭雨"},
	"deng":{"name":"灯 · 机巧师","model":"char_deng","color":"f3a36b","role":"装置 / 区域","summary":"部署自动炮台，用磁核弹清理密集敌人，过载时集中爆发。","signature":"E 机巧炮台\n1 磁核弹\n2 机巧过载"},
}
const KITS := {
	"xian":{"skill_attack":"穿云箭","skill_block":"风障","skill_dash":"疾风步","skill_totem":"猎印信标","skill_shield_throw":"追风连矢","skill_storm":"流星箭雨"},
	"deng":{"skill_attack":"脉冲弹","skill_block":"磁盾","skill_dash":"推进滑步","skill_totem":"机巧炮台","skill_shield_throw":"磁核弹","skill_storm":"机巧过载"},
}
static func description(hero: String, id: String, rank: int) -> String:
	var n:=clampi(rank-1,0,2)
	if hero=="xian":
		match id:
			"skill_attack":return "%d 伤害 · %.2f 秒间隔\n射程 11 米 · 每箭最多穿透 2 个目标" % [[28,38,50][n],[0.52,0.46,0.40][n]]
			"skill_totem":return "信标标记附近 3 米敌人，受到伤害 +25%%\n持续 %d 秒 · %.1f 秒冷却 · 可作导体" % [[12,16,20][n],[8.0,7.0,6.0][n]]
			"skill_shield_throw":return "%d 支穿透箭 · 每支 %d 伤害\n射程 12 米 · %.1f 秒冷却，可消耗电荷增伤" % [[3,4,5][n],[28,37,48][n],[6.0,5.2,4.4][n]]
			"skill_storm":return "%d 波箭雨 · 每波 %d 伤害\n半径 %.1f 米 · %d 秒冷却" % [[3,4,5][n],[22,30,40][n],[3.0,3.5,4.0][n],[14,12,10][n]]
	if hero=="deng":
		match id:
			"skill_attack":return "%d 伤害 · %.2f 秒间隔\n射程 8 米 · 命中造成 1 米溅射" % [[32,43,56][n],[0.70,0.62,0.54][n]]
			"skill_totem":return "炮台自动射击：%d 伤害 / 0.9 秒\n射程 7 米 · 最多 %d 座 · %d 秒冷却" % [[14,20,27][n],[2,3,4][n],[8,7,6][n]]
			"skill_shield_throw":return "%d 爆炸伤害 · 半径 %.1f 米\n射程 9 米 · %d 秒冷却，可消耗电荷增伤" % [[70,95,120][n],[2.4,2.8,3.2][n],[7,6,5][n]]
			"skill_storm":return "过载 %d 秒：普攻间隔 ×0.6、伤害 +35%%\n炮台射击间隔 0.4 秒 · %d 秒冷却" % [[8,10,12][n],[16,14,12][n]]
	if id=="skill_dash":return "位移命中 %d 伤害 · %.1f 秒冷却\n优先沿移动方向" % [[55,75,100][n],[3.4,2.9,2.4][n]]
	if id=="skill_block":return "正面防御 %d° · 耐力 %d\n完美防御窗口 %.2f 秒；蓄雷钉可储能" % [[120,145,170][n],[100,120,140][n],[0.35,0.45,0.55][n]]
	return ""

static func apply(hero: String, config: Dictionary, ranks: Dictionary) -> void:
	if hero=="pan":return
	var n:int=int(ranks["skill_attack"])-1
	config["player"]["move_speed"]=5.8 if hero=="xian" else 4.8
	config["player"]["attack_damage"]=[28,38,50][n] if hero=="xian" else [32,43,56][n]
	config["player"]["attack_cooldown"]=[0.52,0.46,0.40][n] if hero=="xian" else [0.70,0.62,0.54][n]
	config["player"]["attack_range"]=11 if hero=="xian" else 8
	config["player"]["attack_duration"]=0.18
	config["totem"]["cooldown"]=[8,7,6][int(ranks["skill_totem"])-1]
	if hero=="xian":config["skills"]["storm_damage"]=[22,30,40][int(ranks["skill_storm"])-1]

static func awakenings(hero: String) -> Array:
	if hero=="xian":return [["vortex","贯云","普攻和追风连矢额外穿透 2 个目标，适合狭窄通道。"],["echo","裂星","箭矢命中后，对附近另一个敌人追加 40% 伤害，不递归触发。"]]
	if hero=="deng":return [["vortex","并联火控","炮台每次射击会额外攻击附近第二个目标，造成 60% 伤害。"],["echo","引力磁核","磁核弹爆炸后拉拢附近普通敌人，为炮台创造集中输出机会。"]]
	return [["vortex","回流涡旋","飞盾回程或演化形态命中时，把周围敌人拉向命中点。"],["echo","裂光回响","飞盾回程或演化形态命中时，对附近另一敌人发出电击；每目标间隔 0.55 秒。"]]
