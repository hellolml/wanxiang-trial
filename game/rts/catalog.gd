extends RefCounted
## RTS content is separate from the hero-adventure balance tables.
const BUILDINGS = {
	"hq": {"name":"万象枢纽", "cost":0, "hp":2600.0, "radius":3.7, "time":1.0, "power":35, "vision":23.0, "desc":"指挥中心与备用卸矿点。摧毁对方枢纽获胜。"},
	"relay": {"name":"灵能塔", "cost":180, "hp":650.0, "radius":2.0, "time":12.0, "power":80, "vision":16.0, "desc":"提供 80 电力。断电会减慢生产与研究。"},
	"refinery": {"name":"晶矿精炼站", "cost":300, "hp":1000.0, "radius":2.8, "time":18.0, "power":-10, "vision":17.0, "desc":"采矿车就近卸矿；前置精炼站缩短运输路线。"},
	"barracks": {"name":"行者营地", "cost":240, "hp":1000.0, "radius":2.6, "time":16.0, "power":-15, "vision":17.0, "desc":"训练盾卫、游侠和指挥官。"},
	"factory": {"name":"机巧工厂", "cost":440, "hp":1350.0, "radius":3.1, "time":24.0, "power":-30, "vision":18.0, "requires":"barracks", "desc":"生产采矿车、战车与远程攻城炮。"},
	"turret": {"name":"雷晶防御塔", "cost":230, "hp":800.0, "radius":1.6, "time":16.0, "power":-15, "vision":20.0, "range":15.0, "damage":30.0, "cooldown":1.2, "desc":"自动攻击进入视野的敌人；断电停止开火。"},
	"lab": {"name":"万象研究院", "cost":380, "hp":950.0, "radius":2.7, "time":22.0, "power":-25, "vision":17.0, "requires":"factory", "desc":"研究最多三枚全军符印，使武器产生组合反应。"}
}
const UNITS = {
	"miner": {"name":"采矿车", "cost":150, "hp":250.0, "radius":.85, "time":10.0, "speed":5.2, "pop":2, "vision":15.0, "range":0.0, "damage":0.0, "cooldown":1.0, "producer":"factory", "desc":"右键晶矿采集，满载后自动返回卸矿。"},
	"guard": {"name":"盾卫", "cost":80, "hp":210.0, "radius":.6, "time":6.0, "speed":5.3, "pop":1, "vision":16.0, "range":2.1, "damage":22.0, "cooldown":.9, "producer":"barracks", "desc":"廉价前排，承受伤害并保护远程部队。"},
	"ranger": {"name":"游侠", "cost":110, "hp":120.0, "radius":.55, "time":8.0, "speed":5.7, "pop":1, "vision":20.0, "range":10.5, "damage":19.0, "cooldown":1.1, "producer":"barracks", "desc":"远程输出，适合在盾卫后方集火。"},
	"tank": {"name":"御雷战车", "cost":240, "hp":550.0, "radius":1.05, "time":16.0, "speed":4.4, "pop":3, "vision":19.0, "range":12.0, "damage":45.0, "cooldown":1.7, "producer":"factory", "desc":"装甲主力，对建筑有 25% 伤害加成。"},
	"siege": {"name":"破阵重炮", "cost":300, "hp":240.0, "radius":.95, "time":20.0, "speed":3.6, "pop":3, "vision":19.0, "range":21.0, "damage":65.0, "cooldown":3.4, "producer":"factory", "desc":"远程范围炮击，依赖前排或游侠提供视野。"},
	"commander": {"name":"磐 · 指挥官", "cost":320, "hp":680.0, "radius":.8, "time":24.0, "speed":5.5, "pop":4, "vision":22.0, "range":9.0, "damage":32.0, "cooldown":1.25, "producer":"barracks", "desc":"每方最多一名。选中后按 Q 为附近友军施加护盾。"}
}
const MODULES = {
	"water": {"name":"潮汐符印", "color":"59d6df", "desc":"命中附着潮湿。与雷组合传导，与冰组合冻结。"},
	"shock": {"name":"雷鸣符印", "color":"a491ff", "desc":"命中额外电伤；潮湿目标向附近敌人传导闪电。"},
	"frost": {"name":"凝霜符印", "color":"a9e7ff", "desc":"减速；潮湿目标冻结，后续直接命中触发碎冰。"},
	"ember": {"name":"烬火符印", "color":"ffae66", "desc":"持续灼烧；冰火相遇触发热冲击范围伤害。"},
	"split": {"name":"分形符印", "color":"94e2a3", "desc":"直接攻击分出一次副击，优先打击邻近目标。"},
	"echo": {"name":"回响符印", "color":"e7bcf6", "desc":"直接攻击 0.6 秒后追加回响。副击不再分裂或回响。"}
}
const BUILD_ORDER = ["relay", "refinery", "barracks", "factory", "turret", "lab"]
const UNIT_ORDER = ["miner", "guard", "ranger", "tank", "siege", "commander"]
const MODULE_ORDER = ["water", "shock", "frost", "ember", "split", "echo"]
const WORLD = Vector2(128, 96)
const CELL = 2.0
const POP_CAP = 60
const TECH_COST = 220
const TECH_TIME = 15.0

const SQUAD_COLORS=["53bfc2","de7266","ddbb62","a48cdd","69a7e2","94ba63","d887b5","bdc9d6"]
static func squad_color(squad: int) -> Color:
	return Color(SQUAD_COLORS[squad]) if squad<SQUAD_COLORS.size() else Color.from_hsv(fmod(squad*.61803398875,.999),.55,.85)
