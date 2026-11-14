extends Control
## A modal-only turntable. Hiding it stops rendering immediately and discards
## its isolated world; reopening reconstructs the real imported asset.

const MODEL_PATHS := {
	"hero_pan":"res://assets/models/hair-v017/char_pan.glb",
	"hero_xian":"res://assets/models/hair-v017/char_xian.glb",
	"hero_deng":"res://assets/models/hair-v017/char_deng.glb",
	"artifact_charge_pin": "res://assets/models/refined/artifact_charge_pin.glb",
	"artifact_conduction_ring": "res://assets/models/refined/artifact_conduction_ring.glb",
	"artifact_echo_coil": "res://assets/models/refined/artifact_echo_coil.glb",
	"artifact_orbit_blades": "res://assets/models/masterwork/artifact_orbit_blades.glb",
	"artifact_storm_sprite": "res://assets/models/refined/artifact_storm_sprite.glb",
}

var cinematic := false
const C=preload("res://combat/wanxiang_catalog.gd")
var _artifact_id := ""
var _glyph := "象"
var _active := false
var _retry_remaining := 0.0
var _fallback: Label
var _viewport_container: SubViewportContainer
var _viewport: SubViewport
var _turntable: Node3D
var _model: Node3D


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	clip_contents = true
	set_process(false)
	var background := Panel.new()
	background.mouse_filter = Control.MOUSE_FILTER_IGNORE
	background.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var style := StyleBoxFlat.new()
	style.bg_color = Color("18294f")
	style.border_color = Color("416a9c")
	style.set_border_width_all(2)
	style.set_corner_radius_all(14)
	background.add_theme_stylebox_override("panel", style)
	add_child(background)
	background.visible=not cinematic
	_fallback = Label.new()
	_fallback.text = _glyph
	_fallback.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_fallback.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_fallback.add_theme_font_size_override("font_size", 68)
	_fallback.add_theme_color_override("font_color", Color("ffbd45"))
	_fallback.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_fallback.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(_fallback)
	visibility_changed.connect(_sync_rendering)
	_sync_rendering()


func configure(artifact_id: String, fallback_glyph := "象") -> void:
	var changed := _artifact_id != artifact_id
	_artifact_id = artifact_id
	_glyph = fallback_glyph
	if is_instance_valid(_fallback):
		_fallback.text = _glyph
	if changed:
		_release_stage()
	if is_node_ready():
		_sync_rendering()


func set_active(enabled: bool) -> void:
	_active = enabled
	if is_node_ready():
		_sync_rendering()


func has_model() -> bool:
	return is_instance_valid(_model)


func _sync_rendering() -> void:
	if not _active or not is_visible_in_tree():
		set_process(false)
		_release_stage()
		return
	if not is_instance_valid(_viewport):
		_build_stage()
	_try_load_model()
	set_process(true)


func _build_stage() -> void:
	_viewport_container = SubViewportContainer.new()
	_viewport_container.name = "ArtifactTurntable"
	_viewport_container.hide()
	_viewport_container.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_viewport_container.stretch = true
	_viewport_container.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_viewport_container.offset_left = 5
	_viewport_container.offset_top = 5
	_viewport_container.offset_right = -5
	_viewport_container.offset_bottom = -5
	add_child(_viewport_container)
	_viewport = SubViewport.new()
	_viewport.name = "ArtifactWorld"
	_viewport.size = Vector2i(320, 280)
	_viewport.own_world_3d = true
	_viewport.transparent_bg = true
	_viewport.gui_disable_input = true
	_viewport.physics_object_picking = false
	_viewport.msaa_3d = Viewport.MSAA_4X
	_viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	_viewport_container.add_child(_viewport)
	var stage := Node3D.new()
	stage.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	_viewport.add_child(stage)
	var world_environment := WorldEnvironment.new()
	var environment := Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color(0,0,0,0) if cinematic else Color("18294f")
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("d6e4ff")
	environment.ambient_light_energy = 0.30
	environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	world_environment.environment = environment
	stage.add_child(world_environment)
	var camera := Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.keep_aspect = Camera3D.KEEP_HEIGHT
	camera.size = 1.50
	camera.near = 0.05
	camera.far = 12.0
	stage.add_child(camera)
	camera.position = Vector3(1.7, 1.35, -2.8)
	camera.look_at(Vector3(0, 0.58, 0), Vector3.UP)
	camera.current = true
	var key_light:=DirectionalLight3D.new()
	key_light.rotation_degrees=Vector3(-38,-26,0)
	key_light.light_color=Color("fff0d8")
	key_light.light_energy=.8
	key_light.shadow_enabled=true
	stage.add_child(key_light)
	_add_light(stage, Vector3(-2.4, 3.5, -3.0), Color("fff1d7"), 1.1)
	_add_light(stage, Vector3(2.8, 1.9, 1.8), Color("b6deff"), 1.05)
	var pedestal := MeshInstance3D.new()
	var cylinder := CylinderMesh.new()
	cylinder.top_radius = 0.52
	cylinder.bottom_radius = 0.55
	cylinder.height = 0.023
	cylinder.radial_segments = 48
	pedestal.mesh = cylinder
	pedestal.position.y = -0.012
	var material := StandardMaterial3D.new()
	material.albedo_color = Color("36575c") if cinematic else Color("294772")
	material.roughness = 0.88
	pedestal.material_override = material
	stage.add_child(pedestal)
	_turntable = Node3D.new()
	_turntable.name = "ArtifactModel"
	stage.add_child(_turntable)


func _add_light(parent: Node3D, light_position: Vector3, color: Color, energy: float) -> void:
	var light := OmniLight3D.new()
	light.position = light_position
	light.light_color = color
	light.light_energy = energy
	light.omni_range = 8.0
	light.shadow_enabled = false
	parent.add_child(light)


func _try_load_model() -> void:
	if has_model() or not is_instance_valid(_turntable):
		return
	_retry_remaining = 0.75
	var path := str(MODEL_PATHS.get(_artifact_id, C.model_path(_artifact_id) if _artifact_id in C.NEW_ITEMS else ""))
	if path.is_empty() or not ResourceLoader.exists(path, "PackedScene"):
		_viewport_container.hide()
		return
	var packed := load(path) as PackedScene
	if packed == null:
		return
	var instance := packed.instantiate()
	if not instance is Node3D:
		instance.queue_free()
		return
	_model = instance as Node3D
	_turntable.add_child(_model)
	if _artifact_id.begins_with("hero_"):
		_model.scale=Vector3.ONE*0.53
		for animation_player:AnimationPlayer in _model.find_children("*","AnimationPlayer",true,false):
			for clip in animation_player.get_animation_list():
				if String(clip).replace("|","/").get_file().to_lower()=="idle":
					animation_player.play(clip)
					break
	_fallback.hide()
	_viewport_container.show()
	_viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS


func _process(delta: float) -> void:
	if not _active or not is_visible_in_tree():
		_sync_rendering()
		return
	if has_model():
		_turntable.rotation.y = fmod(_turntable.rotation.y + minf(delta, 0.1) * 0.28, TAU)
	else:
		_retry_remaining -= delta
		if _retry_remaining <= 0.0:
			_try_load_model()


func _release_stage() -> void:
	if is_instance_valid(_viewport):
		_viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	if is_instance_valid(_viewport_container):
		remove_child(_viewport_container)
		_viewport_container.queue_free()
	_viewport_container = null
	_viewport = null
	_turntable = null
	_model = null
	_retry_remaining = 0.0
	if is_instance_valid(_fallback):
		_fallback.show()


func _exit_tree() -> void:
	set_process(false)
	if is_instance_valid(_viewport):
		_viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
