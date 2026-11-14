extends RefCounted
## Shared vocabulary for combat, rewards, codex and real model paths.
const NEW_ITEMS = {
  "artifact_ember_seed": {
    "name": "烬火种",
    "glyph": "火",
    "element": "ember",
    "hint": "命中附加灼烧；遇湿润汽化、遇毒引燃、遇霜热裂。",
    "color": "ff9463"
  },
  "artifact_rime_needle": {
    "name": "霜棘针",
    "glyph": "霜",
    "element": "frost",
    "hint": "命中附加寒霜；遇湿润冻结，冻结目标可被物理攻击击碎。",
    "color": "9bdcf5"
  },
  "artifact_storm_cell": {
    "name": "鸣雷芯",
    "glyph": "雷",
    "element": "shock",
    "hint": "命中附加感电；潮湿目标电流扩散，火雷相遇过载。",
    "color": "e8ce70"
  },
  "artifact_venom_fang": {
    "name": "蚀毒牙",
    "glyph": "毒",
    "element": "poison",
    "hint": "命中施毒并持续侵蚀；火焰引爆毒素，水让毒素生长。",
    "color": "b5de78"
  },
  "artifact_tide_pearl": {
    "name": "潮汐珠",
    "glyph": "潮",
    "element": "water",
    "hint": "命中留下湿润；与雷形成连锁电击，与霜形成冻结。",
    "color": "73d7d5"
  },
  "artifact_gravity_core": {
    "name": "引力核",
    "glyph": "引",
    "element": "shape",
    "hint": "命中每隔一段时间牵引附近普通敌人，聚怪便于范围反应。",
    "color": "b59aee"
  },
  "artifact_splinter_prism": {
    "name": "分光棱镜",
    "glyph": "分",
    "element": "shape",
    "hint": "直接命中时射向额外目标，复制本次元素；分裂不能继续分裂。",
    "color": "a6e4e0"
  },
  "artifact_ricochet_stone": {
    "name": "折返石",
    "glyph": "折",
    "element": "shape",
    "hint": "直接命中会向邻近敌人弹射一次，继承元素。",
    "color": "e7be89"
  },
  "artifact_echo_mirror": {
    "name": "迟响镜",
    "glyph": "镜",
    "element": "trigger",
    "hint": "直接命中后延迟重演半威力的伤害和元素，可接上后来施加的状态。",
    "color": "ceabe5"
  },
  "artifact_powder_keg": {
    "name": "爆鸣罐",
    "glyph": "爆",
    "element": "trigger",
    "hint": "击杀引发带火的小爆炸，附近带毒、带雷敌人会发生后续反应。",
    "color": "e4a16d"
  },
  "artifact_spore_garden": {
    "name": "寄生芽",
    "glyph": "芽",
    "element": "trigger",
    "hint": "中毒敌人死亡留下毒潭，后续水、火、风技能继续利用它。",
    "color": "a4c771"
  },
  "artifact_frost_heart": {
    "name": "碎冰心",
    "glyph": "碎",
    "element": "trigger",
    "hint": "霜冻目标死亡时散出冰片，为附近敌人附加寒霜。",
    "color": "b1e7f4"
  },
  "artifact_storm_capacitor": {
    "name": "万象蓄能器",
    "glyph": "蓄",
    "element": "trigger",
    "hint": "累计数次元素反应，自动向附近敌人释放感电脉冲。",
    "color": "ebd683"
  },
  "artifact_blood_pact": {
    "name": "生息契",
    "glyph": "生",
    "element": "sustain",
    "hint": "每次击杀恢复生命；持续伤害与连锁击杀也可触发。",
    "color": "d68c89"
  },
  "artifact_barrier_core": {
    "name": "琉璃护心",
    "glyph": "护",
    "element": "sustain",
    "hint": "元素反应产生短暂护盾；连续反应补充护盾并刷新持续时间。",
    "color": "88d6c6"
  },
  "artifact_hourglass": {
    "name": "交织沙漏",
    "glyph": "时",
    "element": "trigger",
    "hint": "交替使用不同技能可缩短两种秘术的剩余冷却。",
    "color": "e7cc90"
  },
  "artifact_relay_spindle": {
    "name": "共鸣轴",
    "glyph": "继",
    "element": "shape",
    "hint": "秘术在最近的己方图腾处重现一次半威力施放；复制不会再复制。",
    "color": "9dbabf"
  },
  "artifact_dash_ember": {
    "name": "焰行履",
    "glyph": "履",
    "element": "trigger",
    "hint": "位移起点留下火域；可与潮汐、寒霜及剧毒继续反应。",
    "color": "e5a176"
  },
  "artifact_ward_bell": {
    "name": "守鸣铃",
    "glyph": "铃",
    "element": "trigger",
    "hint": "成功格挡发出感电环，能引爆近身敌人已有的元素。",
    "color": "e5ce8a"
  }
}
const SPELLS = {
  "skill_ember_orb": {
    "name": "流火星",
    "glyph": "炎",
    "element": "ember",
    "color": "ff9463",
    "hint": "向前投射穿透火球，爆燃并留下火域；穿过元素领域会携带该领域元素。"
  },
  "skill_frost_nova": {
    "name": "霜环",
    "glyph": "霜",
    "element": "frost",
    "color": "9bdcf5",
    "hint": "自身周围爆发寒霜并留下冰域；先潮湿再霜环可冻结敌人。"
  },
  "skill_tide_pool": {
    "name": "涌泉",
    "glyph": "潮",
    "element": "water",
    "color": "73d7d5",
    "hint": "鼠标位置召唤持续潮汐领域；作为湿润底材，接雷、霜、火、毒均有反应。"
  },
  "skill_gale_vortex": {
    "name": "卷岚",
    "glyph": "岚",
    "element": "wind",
    "color": "c4e4bc",
    "hint": "鼠标位置召唤牵引旋风，将敌人已有的火、霜、雷、毒、水向邻近敌人扩散。"
  }
}
const ITEM_IDS = [
  "artifact_orbit_blades",
  "artifact_storm_sprite",
  "artifact_charge_pin",
  "artifact_conduction_ring",
  "artifact_echo_coil",
  "artifact_ember_seed",
  "artifact_rime_needle",
  "artifact_storm_cell",
  "artifact_venom_fang",
  "artifact_tide_pearl",
  "artifact_gravity_core",
  "artifact_splinter_prism",
  "artifact_ricochet_stone",
  "artifact_echo_mirror",
  "artifact_powder_keg",
  "artifact_spore_garden",
  "artifact_frost_heart",
  "artifact_storm_capacitor",
  "artifact_blood_pact",
  "artifact_barrier_core",
  "artifact_hourglass",
  "artifact_relay_spindle",
  "artifact_dash_ember",
  "artifact_ward_bell"
]
const SPELL_IDS = [
  "skill_ember_orb",
  "skill_frost_nova",
  "skill_tide_pool",
  "skill_gale_vortex"
]
const NAMES = {
  "artifact_orbit_blades": "星环刃",
  "artifact_storm_sprite": "巡雷灵",
  "artifact_charge_pin": "蓄雷钉",
  "artifact_conduction_ring": "导流环",
  "artifact_echo_coil": "回响线圈",
  "skill_attack": "近身挥盾",
  "skill_block": "架盾反击",
  "skill_dash": "盾冲",
  "skill_totem": "导体图腾",
  "skill_shield_throw": "回旋飞盾",
  "skill_storm": "雷暴领域",
  "artifact_ember_seed": "烬火种",
  "artifact_rime_needle": "霜棘针",
  "artifact_storm_cell": "鸣雷芯",
  "artifact_venom_fang": "蚀毒牙",
  "artifact_tide_pearl": "潮汐珠",
  "artifact_gravity_core": "引力核",
  "artifact_splinter_prism": "分光棱镜",
  "artifact_ricochet_stone": "折返石",
  "artifact_echo_mirror": "迟响镜",
  "artifact_powder_keg": "爆鸣罐",
  "artifact_spore_garden": "寄生芽",
  "artifact_frost_heart": "碎冰心",
  "artifact_storm_capacitor": "万象蓄能器",
  "artifact_blood_pact": "生息契",
  "artifact_barrier_core": "琉璃护心",
  "artifact_hourglass": "交织沙漏",
  "artifact_relay_spindle": "共鸣轴",
  "artifact_dash_ember": "焰行履",
  "artifact_ward_bell": "守鸣铃",
  "skill_ember_orb": "流火星",
  "skill_frost_nova": "霜环",
  "skill_tide_pool": "涌泉",
  "skill_gale_vortex": "卷岚"
}
const HINTS = {
  "artifact_orbit_blades": "自动环绕攻击。靠近敌人，让旋转飞刃持续切入。",
  "artifact_storm_sprite": "自动索敌。有蓄雷钉时命中补充电荷；导流环让电击再跳一个目标。",
  "artifact_charge_pin": "Q 格挡储能，松盾放电；1 / 2 也可消耗电荷增伤。",
  "artifact_conduction_ring": "E 图腾接力传电；也能让巡雷灵追加一次电击。",
  "artifact_echo_coil": "自己的电弧经过图腾返还临时护盾，和蓄雷钉、导流环组合。",
  "skill_attack": "鼠标左键近身攻击，可按住连续挥盾。",
  "skill_block": "按住 Q 抵挡正面攻击；右键调整瞄准方向。",
  "skill_dash": "空格冲刺，优先沿移动方向。",
  "skill_totem": "E 在鼠标附近部署图腾，供电弧传导。",
  "skill_shield_throw": "1 沿朝向掷出飞盾，往返各命中一次。",
  "skill_storm": "2 在鼠标附近召唤雷暴，可覆盖多个敌人。",
  "artifact_ember_seed": "命中附加灼烧；遇湿润汽化、遇毒引燃、遇霜热裂。",
  "artifact_rime_needle": "命中附加寒霜；遇湿润冻结，冻结目标可被物理攻击击碎。",
  "artifact_storm_cell": "命中附加感电；潮湿目标电流扩散，火雷相遇过载。",
  "artifact_venom_fang": "命中施毒并持续侵蚀；火焰引爆毒素，水让毒素生长。",
  "artifact_tide_pearl": "命中留下湿润；与雷形成连锁电击，与霜形成冻结。",
  "artifact_gravity_core": "命中每隔一段时间牵引附近普通敌人，聚怪便于范围反应。",
  "artifact_splinter_prism": "直接命中时射向额外目标，复制本次元素；分裂不能继续分裂。",
  "artifact_ricochet_stone": "直接命中会向邻近敌人弹射一次，继承元素。",
  "artifact_echo_mirror": "直接命中后延迟重演半威力的伤害和元素，可接上后来施加的状态。",
  "artifact_powder_keg": "击杀引发带火的小爆炸，附近带毒、带雷敌人会发生后续反应。",
  "artifact_spore_garden": "中毒敌人死亡留下毒潭，后续水、火、风技能继续利用它。",
  "artifact_frost_heart": "霜冻目标死亡时散出冰片，为附近敌人附加寒霜。",
  "artifact_storm_capacitor": "累计数次元素反应，自动向附近敌人释放感电脉冲。",
  "artifact_blood_pact": "每次击杀恢复生命；持续伤害与连锁击杀也可触发。",
  "artifact_barrier_core": "元素反应产生短暂护盾；连续反应补充护盾并刷新持续时间。",
  "artifact_hourglass": "交替使用不同技能可缩短两种秘术的剩余冷却。",
  "artifact_relay_spindle": "秘术在最近的己方图腾处重现一次半威力施放；复制不会再复制。",
  "artifact_dash_ember": "位移起点留下火域；可与潮汐、寒霜及剧毒继续反应。",
  "artifact_ward_bell": "成功格挡发出感电环，能引爆近身敌人已有的元素。",
  "skill_ember_orb": "向前投射穿透火球，爆燃并留下火域；穿过元素领域会携带该领域元素。",
  "skill_frost_nova": "自身周围爆发寒霜并留下冰域；先潮湿再霜环可冻结敌人。",
  "skill_tide_pool": "鼠标位置召唤持续潮汐领域；作为湿润底材，接雷、霜、火、毒均有反应。",
  "skill_gale_vortex": "鼠标位置召唤牵引旋风，将敌人已有的火、霜、雷、毒、水向邻近敌人扩散。"
}
const REACTIONS = [
  {
    "id": "steam",
    "name": "汽化",
    "a": "ember",
    "b": "water",
    "hint": "消耗火与水，向周围爆发蒸汽伤害。"
  },
  {
    "id": "thermal",
    "name": "热裂",
    "a": "ember",
    "b": "frost",
    "hint": "消耗火与霜，造成更强的单体破裂伤害。"
  },
  {
    "id": "wildfire",
    "name": "毒燃",
    "a": "ember",
    "b": "poison",
    "hint": "消耗火与毒，爆发火焰并灼烧邻近敌人。"
  },
  {
    "id": "overload",
    "name": "过载",
    "a": "ember",
    "b": "shock",
    "hint": "消耗火与雷，爆炸并牵动一片战场。"
  },
  {
    "id": "freeze",
    "name": "冻结",
    "a": "frost",
    "b": "water",
    "hint": "消耗霜与水，短暂冻住普通敌人；物理命中可碎冰，Boss 仅受短暂影响。"
  },
  {
    "id": "conduction",
    "name": "潮电",
    "a": "shock",
    "b": "water",
    "hint": "消耗雷与水，电流跳向邻近敌人并施加感电。"
  },
  {
    "id": "superconduct",
    "name": "超导",
    "a": "frost",
    "b": "shock",
    "hint": "消耗霜与雷，冰雷爆破为邻近敌人铺上寒霜。"
  },
  {
    "id": "bloom",
    "name": "毒沼",
    "a": "poison",
    "b": "water",
    "hint": "消耗毒与水，生成持续毒潭。"
  },
  {
    "id": "ion",
    "name": "蚀电",
    "a": "poison",
    "b": "shock",
    "hint": "消耗毒与雷，向邻近敌人传播毒素。"
  }
]

static func model_path(id: String) -> String:
 return "res://assets/models/%s/%s.glb" % ["masterwork" if id == "artifact_orbit_blades" else "wanxiang" if id in NEW_ITEMS else "refined",id]
static func icon_path(id: String) -> String:
 return "res://assets/ui/%s/model-icons/%s.png" % ["masterwork-v014" if id in ["shield_pan","artifact_orbit_blades"] else "polish-v013",id]
static func color(id: String) -> Color:
 return Color(NEW_ITEMS.get(id,SPELLS.get(id,{})).get("color","b8d9d5"))
static func describe(id: String, rank: int) -> String:
 var n := clampi(rank,1,3)
 if id in NEW_ITEMS:
  return "Lv.%d · %s\n%s" % [n,NEW_ITEMS[id].name,NEW_ITEMS[id].hint]+"\n"+rank_detail(id,n)
 if id in SPELLS:
  return "%s · Lv.%d\n%s\n伤害 %d · 冷却 %.1f 秒" % [SPELLS[id].name,n,SPELLS[id].hint,spell_damage(id,n),spell_cooldown(id,n)]
 return ""
static func rank_detail(id: String, n: int) -> String:
 if NEW_ITEMS[id].element in ["ember","frost","shock","poison","water"]:
  return "元素持续 %.1f 秒 · 反应威力 +%d%%" % [3.0+n,n*15]
 match id:
  "artifact_splinter_prism": return "额外 %d 目标 · 每发 %d%% 伤害 · 0.7 秒间隔" % [n,25+n*10]
  "artifact_ricochet_stone": return "弹射距离 %.1f 米 · %d%% 伤害 · 0.7 秒间隔" % [3.0+n,n*10+30]
  "artifact_echo_mirror": return "延迟 0.7 秒 · 重演 %d%% 伤害 · 1.2 秒间隔" % [30+n*15]
  "artifact_gravity_core": return "牵引 %.1f 米范围 · %.1f 秒间隔" % [3.0+n*.5,2.4-n*.3]
  "artifact_powder_keg": return "爆炸半径 %.1f 米 · %d 伤害" % [2.0+n*.3,18+n*9]
  "artifact_spore_garden": return "毒潭 4 秒 · 每秒 %d 伤害" % [5+n*3]
  "artifact_frost_heart": return "冰片半径 3 米 · %d 伤害" % [12+n*8]
  "artifact_storm_capacitor": return "每 %d 次反应释放 %d 伤害脉冲" % [7-n,12+n*9]
  "artifact_blood_pact": return "每次击杀恢复 %d 生命" % [2+n*2]
  "artifact_barrier_core": return "每次反应 +%d 护盾 · 持续 4 秒 · 0.8 秒间隔" % [3+n*3]
  "artifact_hourglass": return "交替施放减冷却 %.1f 秒 · 1 秒间隔" % [.3+n*.2]
  "artifact_relay_spindle": return "图腾重现 %d%% 威力 · %.1f 秒间隔" % [35+n*10,5.0-n]
  "artifact_dash_ember": return "火域持续 3 秒 · 每秒 %d 伤害" % [5+n*4]
  "artifact_ward_bell": return "格挡反震 %d 伤害 · %.1f 秒间隔" % [9+n*6,2.5-n*.3]
 return ""
static func spell_damage(id: String, rank: int) -> float:
 return {"skill_ember_orb":40.0,"skill_frost_nova":26.0,"skill_tide_pool":8.0,"skill_gale_vortex":9.0}[id]*(1.0+.3*(clampi(rank,1,3)-1))
static func spell_cooldown(id: String, rank: int) -> float:
 return {"skill_ember_orb":6.0,"skill_frost_nova":9.0,"skill_tide_pool":10.0,"skill_gale_vortex":12.0}[id]-(clampi(rank,1,3)-1)*.7
