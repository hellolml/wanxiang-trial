extends HBoxContainer
const C=preload("res://rts/catalog.gd")
const UI=preload("res://rts/hud.gd")
var models=preload("res://rts/models.gd").new()
var ui=UI.new()
var stage: Node3D
var camera: Camera3D
var holder: SubViewportContainer
var viewport: SubViewport
var model: Node3D
var heading:=.28
var zoom:=4.3
var dragging:=false
var movement:=false
var firing:=false
var clock:=0.0
var kind:="guard"
var team:=0
var title: Label
var description: Label
var statistics: Label
var unit_buttons: Dictionary={}
const NOTES={
	"guard":"铜金盔甲 · 鸢形盾 · 长柄叶刃枪\n守住阵线，为后排争取输出空间。",
	"ranger":"轻装皮甲 · 反曲弓 · 背负箭囊\n保持距离侦察与射击，避免单独接战。",
	"commander":"青玉巨盾 · 军官肩甲 · 红色披巾\n随军指挥，以护阵保护身边的盟友。",
	"miner":"全包覆驾驶舱 · 螺旋钻头 · 晶矿货斗\n自动采集与卸矿，是军团发展的后勤核心。",
	"tank":"分段履带 · 铸造炮塔 · 液压复进炮\n装甲主力，用持续炮火摧毁敌方防线。",
	"siege":"长身重炮 · 蓄能线圈 · 后置弹仓\n借助前排视野，远距离轰击密集目标。"
}

func _ready() -> void:
	add_theme_constant_override("separation",22)
	var left:=VBoxContainer.new();left.custom_minimum_size.x=265;left.add_theme_constant_override("separation",12);add_child(left)
	ui.label(left,"军团序列 / 06",14,Color("8faebc"))
	for unit_kind in ["guard","ranger","commander","miner","tank","siege"]:
		var b: Button=ui.button(left,C.UNITS[unit_kind].name,func():show_unit(unit_kind))
		b.custom_minimum_size.y=51;unit_buttons[unit_kind]=b
	var color_label:=ui.label(left,"军团标识",14,Color("8faebc"));color_label.custom_minimum_size.y=24
	var colors:=HBoxContainer.new();left.add_child(colors)
	for i in range(8):
		var b:=Button.new();b.custom_minimum_size=Vector2(27,27);b.tooltip_text="第 %d 队"%(i+1);b.add_theme_stylebox_override("normal",ui.style(C.squad_color(i),Color("e4d6ad")));colors.add_child(b)
		b.pressed.connect(func():team=i;show_unit(kind))
	var right:=VBoxContainer.new();right.size_flags_horizontal=Control.SIZE_EXPAND_FILL;right.size_flags_vertical=Control.SIZE_EXPAND_FILL;right.add_theme_constant_override("separation",10);add_child(right)
	holder=SubViewportContainer.new();holder.name="UnitStage";holder.custom_minimum_size=Vector2(600,320);holder.size_flags_vertical=Control.SIZE_EXPAND_FILL;holder.stretch=true;right.add_child(holder)
	viewport=SubViewport.new();viewport.size=Vector2i(1100,620);viewport.own_world_3d=true;viewport.msaa_3d=Viewport.MSAA_2X;viewport.mesh_lod_threshold=.6;viewport.render_target_update_mode=SubViewport.UPDATE_ALWAYS;holder.add_child(viewport)
	holder.gui_input.connect(stage_input)
	stage=Node3D.new();viewport.add_child(stage)
	var ground:=MeshInstance3D.new();var plane:=PlaneMesh.new();plane.size=Vector2(200,200);ground.mesh=plane
	var material:=StandardMaterial3D.new();material.albedo_color=Color("384955");material.roughness=.86;ground.material_override=material;stage.add_child(ground)
	var env:=WorldEnvironment.new();var e:=Environment.new();e.background_mode=Environment.BG_COLOR;e.background_color=Color("20313f");e.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR;e.ambient_light_color=Color("b2c4df");e.ambient_light_energy=.4;e.tonemap_mode=Environment.TONE_MAPPER_FILMIC;env.environment=e;stage.add_child(env)
	var light:=DirectionalLight3D.new();light.rotation_degrees=Vector3(-48,-32,0);light.light_color=Color("ffe5b9");light.light_energy=1.05;light.shadow_enabled=true;stage.add_child(light)
	var fill:=DirectionalLight3D.new();fill.rotation_degrees=Vector3(-20,145,0);fill.light_color=Color("8db9ee");fill.light_energy=.45;stage.add_child(fill)
	camera=Camera3D.new();camera.projection=Camera3D.PROJECTION_ORTHOGONAL;camera.position=Vector3(3.5,2.9,5);stage.add_child(camera);camera.current=true
	var toolbar:=HBoxContainer.new();toolbar.add_theme_constant_override("separation",10);right.add_child(toolbar)
	ui.button(toolbar,"列阵",func():movement=false;firing=false)
	ui.button(toolbar,"行军",func():movement=true;firing=false)
	ui.button(toolbar,"攻击",func():movement=false;firing=true;clock=0)
	ui.button(toolbar,"重置视角",func():heading=.28;zoom=4.3;update_camera())
	var hint: Label=ui.label(toolbar,"拖动旋转 · 滚轮缩放",14,Color("93b5c5"));hint.size_flags_horizontal=Control.SIZE_EXPAND_FILL;hint.horizontal_alignment=HORIZONTAL_ALIGNMENT_RIGHT
	title=ui.label(right,"",26,Color("e5c58b"));statistics=ui.label(right,"",15,Color("a8cfcd"));description=ui.label(right,"",16);description.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	show_unit(kind)

func show_unit(value: String) -> void:
	kind=value
	if model:model.queue_free()
	model=models.make(kind,team,true);stage.add_child(model);model.rotation.y=heading
	for mesh in model.find_children("*","MeshInstance3D",true,false):mesh.lod_bias=1.0
	title.text=C.UNITS[kind].name
	statistics.text="生命 %d    晶矿 %d    人口 %d    射程 %.1f"%[C.UNITS[kind].hp,C.UNITS[kind].cost,C.UNITS[kind].pop,C.UNITS[kind].range]
	description.text=NOTES[kind]
	for key in unit_buttons:unit_buttons[key].modulate=Color("f5d291") if key==kind else Color.WHITE
	zoom=4.2 if kind in ["guard","ranger","commander"] else 5.0;update_camera()

func update_camera() -> void:
	camera.size=zoom;camera.look_at(Vector3(0,1.15 if kind in ["guard","ranger","commander"] else .85,0))

func stage_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		if event.button_index==MOUSE_BUTTON_LEFT:dragging=event.pressed
		elif event.pressed and event.button_index in [MOUSE_BUTTON_WHEEL_UP,MOUSE_BUTTON_WHEEL_DOWN]:
			zoom=clampf(zoom+(-.3 if event.button_index==MOUSE_BUTTON_WHEEL_UP else .3),2.6,7);update_camera()
	if event is InputEventMouseMotion and dragging:heading+=event.relative.x*.012

func _process(dt: float) -> void:
	if not model:return
	model.rotation.y=heading;model.pose(dt,movement,1)
	if firing:
		clock-=dt
		if clock<=0:model.fire();clock=1.7

func _exit_tree() -> void:ui.free()
