extends Control
## A lightweight waiting/error scene; the previous 3D arena has been freed.
var runtime
var detail: Label
var retry_button: Button
var back_button: Button

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var background:=ColorRect.new();background.color=Color("101e29");background.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);add_child(background)
	var center:=CenterContainer.new();center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);add_child(center)
	var column:=VBoxContainer.new();column.custom_minimum_size=Vector2(650,0);column.add_theme_constant_override("separation",24);center.add_child(column)
	var font=preload("res://assets/fonts/NotoSansCJKsc-Regular.otf")
	var title:=Label.new();title.text="万象军团";title.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;title.add_theme_font_override("font",font);title.add_theme_font_size_override("font_size",42);title.add_theme_color_override("font_color",Color("ecd9ae"));column.add_child(title)
	detail=Label.new();detail.name="RuntimeStatus";detail.custom_minimum_size=Vector2(650,90);detail.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;detail.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART;detail.add_theme_font_override("font",font);detail.add_theme_font_size_override("font_size",22);column.add_child(detail)
	var hint:=Label.new();hint.text="新版战场将在独立游戏窗口中打开。\n在战场中选择“返回大厅”即可回到万象试炼。";hint.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;hint.add_theme_font_override("font",font);hint.add_theme_font_size_override("font_size",16);hint.modulate=Color("9eafb9");column.add_child(hint)
	var actions:=HBoxContainer.new();actions.alignment=BoxContainer.ALIGNMENT_CENTER;actions.add_theme_constant_override("separation",20);column.add_child(actions)
	retry_button=Button.new();retry_button.name="RetryRuntime";retry_button.text="重新启动";retry_button.custom_minimum_size=Vector2(210,54);retry_button.add_theme_font_override("font",font);actions.add_child(retry_button)
	back_button=Button.new();back_button.name="ReturnLobby";back_button.text="返回大厅";back_button.custom_minimum_size=Vector2(210,54);back_button.add_theme_font_override("font",font);actions.add_child(back_button)
	runtime=get_node("/root/ThreeRuntime");runtime.state_changed.connect(_state_changed);retry_button.pressed.connect(runtime.retry);back_button.pressed.connect(runtime.return_from_error)
	runtime.enter_bridge();_state_changed(runtime.state,runtime.message)

func _state_changed(state: String, message: String) -> void:
	detail.text=message if not message.is_empty() else "战场运行中"
	retry_button.visible=state=="error";back_button.visible=state=="error"

func _exit_tree() -> void:
	if runtime!=null and runtime.state_changed.is_connected(_state_changed):runtime.state_changed.disconnect(_state_changed)
